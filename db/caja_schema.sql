-- Caja Miramelindo — base de datos
-- Las tablas viven en el esquema "caja", que la API no expone.
-- La app solo puede llamar a las funciones public.caja_*, que validan todo.
-- El dinero va en centavos (enteros). La fecha de la jornada es la de Ecuador,
-- y el día de caja cambia a las 4 a. m. (lo de la madrugada cuenta para el día anterior).

create schema if not exists caja;

create table caja.config (
  clave text primary key,
  valor jsonb not null
);

create table caja.personas (
  id smallint generated always as identity primary key,
  nombre text not null unique,
  rol text not null default 'cajero' check (rol in ('cajero','admin')),
  recibe_entregas boolean not null default false,
  activo boolean not null default true,
  pin_salt text,
  pin_hash text,
  intentos smallint not null default 0,
  bloqueado_hasta timestamptz
);

create table caja.jornadas (
  id bigint generated always as identity primary key,
  fecha date not null unique,
  quedo_antes_c integer,
  abierta_por smallint not null references caja.personas,
  abierta_at timestamptz not null default now(),
  apertura_c integer not null check (apertura_c >= 0),
  apertura_den jsonb not null,
  cerrada_por smallint references caja.personas,
  cerrada_at timestamptz,
  cierre_c integer check (cierre_c >= 0),
  cierre_den jsonb,
  lote_c integer check (lote_c >= 0),
  cierre_tardio boolean
);

create table caja.movimientos (
  id bigint generated always as identity primary key,
  jornada_id bigint not null references caja.jornadas,
  -- cobro: venta que entra. pago: sale del cajón para pagar algo. entrega: sale para administración.
  -- aporte: plata que administración mete al cajón (sencillo, cambio, respaldo); no es una venta.
  tipo text not null check (tipo in ('cobro','pago','entrega','aporte')),
  monto_c integer not null check (monto_c > 0),
  por smallint not null references caja.personas,
  creado_at timestamptz not null default now(),
  forma text check (forma in ('Efectivo','Tarjeta','Transferencia')),
  facturado boolean,
  motivo text,
  concepto text,
  recibo boolean,
  detalle text not null default '',
  recibe smallint references caja.personas,   -- la persona de administración: quien recibe la entrega o quien puso el aporte
  al_cierre boolean not null default false,
  check (tipo <> 'cobro' or (forma is not null and facturado is not null)),
  check (tipo <> 'pago' or (concepto is not null and recibo is not null)),
  check (tipo not in ('entrega','aporte') or recibe is not null)
);
create index movimientos_jornada on caja.movimientos (jornada_id);

create table caja.anulaciones (
  mov_id bigint primary key references caja.movimientos,
  por smallint not null references caja.personas,
  motivo text not null,
  at timestamptz not null default now()
);

-- Cobros que se anotaron sin factura y se facturaron después (por ejemplo, un huésped que
-- paga el hospedaje hoy y pide una sola factura al salir). "fecha" es el día de caja en que se facturó.
create table caja.facturaciones (
  mov_id bigint primary key references caja.movimientos,
  por smallint not null references caja.personas,
  fecha date not null,
  nota text not null default '',
  at timestamptz not null default now()
);

-- Lo que Contífico tiene cobrado cada día (se carga desde fuera).
create table caja.contifico_dia (
  fecha date primary key,
  efectivo_c integer not null,
  tarjeta_c integer not null,
  transfer_c integer not null,
  n_cobros integer not null default 0,
  cargado_at timestamptz not null default now()
);

create table caja.eventos (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  persona smallint,
  accion text not null,
  detalle jsonb
);

-- ---------- historial inalterable ----------
create function caja._no_tocar() returns trigger language plpgsql as $$
begin
  raise exception 'Los registros de caja no se modifican ni se borran (%).', tg_table_name;
end $$;

create trigger movimientos_fijos before update or delete on caja.movimientos
  for each row execute function caja._no_tocar();
create trigger anulaciones_fijas before update or delete on caja.anulaciones
  for each row execute function caja._no_tocar();
create trigger eventos_fijos before update or delete on caja.eventos
  for each row execute function caja._no_tocar();
create trigger facturaciones_fijas before update or delete on caja.facturaciones
  for each row execute function caja._no_tocar();

create function caja._jornada_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las jornadas de caja no se borran.';
  end if;
  if old.cerrada_at is not null then
    raise exception 'Una jornada cerrada no se modifica.';
  end if;
  if new.fecha <> old.fecha or new.apertura_c <> old.apertura_c or new.abierta_por <> old.abierta_por
     or new.abierta_at <> old.abierta_at or new.apertura_den <> old.apertura_den
     or new.quedo_antes_c is distinct from old.quedo_antes_c then
    raise exception 'Los datos de apertura no se modifican.';
  end if;
  return new;
end $$;
create trigger jornadas_guard before update or delete on caja.jornadas
  for each row execute function caja._jornada_guard();

-- ---------- utilidades ----------
create function caja._hoy() returns date language sql stable as $$
  select ((now() at time zone 'America/Guayaquil') - interval '4 hours')::date
$$;

create function caja._err(p_codigo text, p_msg text) returns jsonb language sql immutable as $$
  select jsonb_build_object('ok', false, 'codigo', p_codigo, 'error', p_msg)
$$;

create function caja._hash(p_salt text, p_valor text) returns text language sql immutable as $$
  select encode(sha256(convert_to(p_salt || ':' || p_valor, 'UTF8')), 'hex')
$$;

create function caja._int(p text) returns integer language sql immutable as $$
  select case when p ~ '^[0-9]{1,8}$' then p::integer end
$$;

-- Suma un conteo por denominaciones. Devuelve null si el conteo no es válido.
create function caja._den_total(p_den jsonb) returns integer language plpgsql immutable as $$
declare k text; v text; n integer; total bigint := 0;
begin
  if p_den is null or jsonb_typeof(p_den) <> 'object' then return null; end if;
  for k, v in select key, value from jsonb_each_text(p_den) loop
    if k not in ('10000','5000','2000','1000','500','100','50','25','10','5','1') then return null; end if;
    n := caja._int(v);
    if n is null or n > 5000 then return null; end if;
    total := total + n::bigint * k::bigint;
  end loop;
  if total > 100000000 then return null; end if;
  return total::integer;
end $$;

create function caja._llave_ok(p_llave text) returns boolean language sql stable
security definer set search_path = caja, pg_temp as $$
  select coalesce((
    select caja._hash(valor->>'salt', coalesce(p_llave, '')) = valor->>'hash'
    from caja.config where clave = 'llave'), false)
$$;

-- Valida la llave del equipo y el PIN. Devuelve null si todo está bien, o el error.
-- Los intentos fallidos se guardan (por eso estas funciones devuelven el error en vez de lanzarlo).
create function caja._auth(p_llave text, p_persona integer, p_pin text, p_admin boolean default false)
returns jsonb language plpgsql security definer set search_path = caja, pg_temp as $$
declare p caja.personas;
begin
  if not caja._llave_ok(p_llave) then
    return caja._err('llave', 'Este equipo no está autorizado para usar la caja.');
  end if;
  select * into p from caja.personas where id = p_persona and activo for update;
  if not found then
    return caja._err('persona', 'Persona no válida.');
  end if;
  if p.bloqueado_hasta is not null and p.bloqueado_hasta > now() then
    return caja._err('bloqueado', 'Demasiados intentos. Espera 5 minutos y vuelve a intentar.');
  end if;
  if p.pin_hash is null then
    return caja._err('sin_pin', 'Todavía no tienes PIN. Pídele a administración que te lo cree.');
  end if;
  if p_pin is null or p.pin_hash <> caja._hash(p.pin_salt, p_pin) then
    if p.intentos + 1 >= 5 then
      update caja.personas set intentos = 0, bloqueado_hasta = now() + interval '5 minutes' where id = p.id;
    else
      update caja.personas set intentos = intentos + 1 where id = p.id;
    end if;
    insert into caja.eventos (persona, accion) values (p.id, 'pin_incorrecto');
    return caja._err('pin', 'PIN incorrecto.');
  end if;
  if p.intentos <> 0 or p.bloqueado_hasta is not null then
    update caja.personas set intentos = 0, bloqueado_hasta = null where id = p.id;
  end if;
  if p_admin and p.rol <> 'admin' then
    return caja._err('rol', 'Solo administración puede hacer esto.');
  end if;
  return null;
end $$;

-- Lo que quedó en el cajón al cerrar una jornada: lo contado menos lo que salió al cerrar.
create function caja._quedo(p_jornada bigint) returns integer language sql stable
security definer set search_path = caja, pg_temp as $$
  select j.cierre_c - coalesce((
    select sum(m.monto_c) from caja.movimientos m
    where m.jornada_id = j.id and m.tipo = 'entrega' and m.al_cierre
      and not exists (select 1 from caja.anulaciones a where a.mov_id = m.id)), 0)::integer
  from caja.jornadas j where j.id = p_jornada and j.cerrada_at is not null
$$;

create function caja._modo() returns text language sql stable
security definer set search_path = caja, pg_temp as $$
  select coalesce((select valor #>> '{}' from caja.config where clave = 'cobros_modo'), 'todos')
$$;

-- ---------- funciones que usa la app ----------

-- Estado de la caja y movimientos de la jornada actual. No pide PIN: es lo que muestra la pantalla.
create function public.caja_estado(p_llave text) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare j caja.jornadas; v_hoy date := caja._hoy(); v_estado text; v_movs jsonb := '[]'::jsonb; v_j jsonb := null; v_pend jsonb;
begin
  if not exists (select 1 from caja.config where clave = 'llave') then
    return caja._err('sin_llave', 'Todavía no se creó la clave del local.');
  end if;
  if not caja._llave_ok(p_llave) then
    return caja._err('llave', 'Este equipo no está autorizado para usar la caja.');
  end if;
  select * into j from caja.jornadas order by fecha desc limit 1;
  if not found then
    v_estado := 'nueva';
  elsif j.cerrada_at is null then
    v_estado := case when j.fecha < v_hoy then 'atrasada' else 'abierta' end;
  else
    v_estado := case when j.fecha >= v_hoy then 'cerradaHoy' else 'cerrada' end;
  end if;

  if v_estado in ('abierta','atrasada','cerradaHoy') then
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'tipo', m.tipo, 'monto_c', m.monto_c, 'por', pp.nombre, 'hora', m.creado_at,
        'forma', m.forma, 'facturado', m.facturado, 'motivo', m.motivo,
        'concepto', m.concepto, 'recibo', m.recibo, 'detalle', m.detalle,
        'recibe', pr.nombre, 'al_cierre', m.al_cierre,
        'anulado', case when a.mov_id is null then null
                        else jsonb_build_object('por', pa.nombre, 'motivo', a.motivo, 'hora', a.at) end,
        'facturado_despues', exists (select 1 from caja.facturaciones f where f.mov_id = m.id)
      ) order by m.creado_at desc, m.id desc), '[]'::jsonb)
    into v_movs
    from caja.movimientos m
    join caja.personas pp on pp.id = m.por
    left join caja.personas pr on pr.id = m.recibe
    left join caja.anulaciones a on a.mov_id = m.id
    left join caja.personas pa on pa.id = a.por
    where m.jornada_id = j.id;
  end if;

  if v_estado <> 'nueva' then
    v_j := jsonb_build_object(
      'id', j.id, 'fecha', j.fecha,
      'abierta_por', (select nombre from caja.personas where id = j.abierta_por),
      'abierta_at', j.abierta_at,
      'apertura_c', j.apertura_c,
      'cerrada_por', (select nombre from caja.personas where id = j.cerrada_por),
      'cerrada_at', j.cerrada_at,
      'quedo_c', caja._quedo(j.id));
  end if;

  -- Cobros sin factura que todavía nadie marcó como facturados (de cualquier día reciente).
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'fecha', jj.fecha, 'monto_c', m.monto_c, 'forma', m.forma,
      'motivo', m.motivo, 'detalle', m.detalle, 'por', p.nombre) order by m.creado_at), '[]'::jsonb)
  into v_pend
  from caja.movimientos m join caja.jornadas jj on jj.id = m.jornada_id join caja.personas p on p.id = m.por
  where m.tipo = 'cobro' and not m.facturado and jj.fecha >= v_hoy - 60
    and not exists (select 1 from caja.anulaciones a where a.mov_id = m.id)
    and not exists (select 1 from caja.facturaciones f where f.mov_id = m.id);

  return jsonb_build_object(
    'ok', true, 'hoy', v_hoy, 'estado', v_estado, 'modo', caja._modo(),
    'jornada', v_j, 'movs', v_movs, 'pendientes', v_pend,
    'personas', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'nombre', nombre, 'rol', rol, 'recibe', recibe_entregas, 'tiene_pin', pin_hash is not null
      ) order by id), '[]'::jsonb) from caja.personas where activo));
end $$;

-- Crea la clave del local la primera vez. Solo funciona mientras no exista ninguna; después, para
-- cambiarla hay que borrar esa fila de caja.config a mano (lo hace quien administra la base).
create function public.caja_crear_llave(p_llave text, p_llave_nueva text) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare v_salt text; v_nueva text := btrim(coalesce(p_llave_nueva, ''));
begin
  perform pg_advisory_xact_lock(727202);
  if exists (select 1 from caja.config where clave = 'llave') then
    return caja._err('ya', 'La clave del local ya está creada.');
  end if;
  if length(v_nueva) < 8 or length(v_nueva) > 72 then
    return caja._err('llave_formato', 'La clave del local tiene que tener al menos 8 letras o números.');
  end if;
  v_salt := gen_random_uuid()::text;
  insert into caja.config (clave, valor) values ('llave', jsonb_build_object('salt', v_salt, 'hash', caja._hash(v_salt, v_nueva)));
  insert into caja.eventos (accion) values ('llave_creada');
  return jsonb_build_object('ok', true);
end $$;

create function public.caja_verificar(p_llave text, p_persona integer, p_pin text) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare e jsonb;
begin
  e := caja._auth(p_llave, p_persona, p_pin);
  if e is not null then return e; end if;
  return jsonb_build_object('ok', true, 'rol', (select rol from caja.personas where id = p_persona));
end $$;

-- Crea o cambia el PIN de una persona. Lo autoriza administración con su propio PIN.
-- Única excepción: mientras ningún administrador tenga PIN, un administrador puede crear el suyo.
create function public.caja_crear_pin(p_llave text, p_persona integer, p_pin_nuevo text,
                                      p_admin integer default null, p_admin_pin text default null) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare e jsonb; p caja.personas; v_salt text; v_arranque boolean;
begin
  if not caja._llave_ok(p_llave) then
    return caja._err('llave', 'Este equipo no está autorizado para usar la caja.');
  end if;
  select * into p from caja.personas where id = p_persona and activo;
  if not found then return caja._err('persona', 'Persona no válida.'); end if;
  -- El PIN de caja sirve para saber quién anota: 2 números. El de administración protege las diferencias y los PIN: 4.
  if p.rol = 'admin' then
    if p_pin_nuevo is null or p_pin_nuevo !~ '^[0-9]{4}$' then
      return caja._err('pin_formato', 'El PIN de administración tiene que ser de 4 números.');
    end if;
  elsif p_pin_nuevo is null or p_pin_nuevo !~ '^[0-9]{2}$' then
    return caja._err('pin_formato', 'El PIN tiene que ser de 2 números.');
  end if;
  v_arranque := p.rol = 'admin' and not exists (
    select 1 from caja.personas where rol = 'admin' and activo and pin_hash is not null);
  if not v_arranque then
    e := caja._auth(p_llave, p_admin, p_admin_pin, true);
    if e is not null then return e; end if;
  end if;
  v_salt := gen_random_uuid()::text;
  update caja.personas set pin_salt = v_salt, pin_hash = caja._hash(v_salt, p_pin_nuevo),
         intentos = 0, bloqueado_hasta = null where id = p.id;
  insert into caja.eventos (persona, accion, detalle)
    values (coalesce(p_admin, p.id), 'pin_creado', jsonb_build_object('para', p.id));
  return jsonb_build_object('ok', true);
end $$;

create function public.caja_abrir(p_llave text, p_persona integer, p_pin text, p_den jsonb) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare e jsonb; v_hoy date := caja._hoy(); v_total integer; u caja.jornadas; v_antes integer; v_id bigint;
begin
  e := caja._auth(p_llave, p_persona, p_pin);
  if e is not null then return e; end if;
  perform pg_advisory_xact_lock(727201);
  v_total := caja._den_total(p_den);
  if v_total is null then return caja._err('conteo', 'El conteo no es válido. Revisa las cantidades.'); end if;
  select * into u from caja.jornadas order by fecha desc limit 1;
  if found then
    if u.cerrada_at is null then
      return caja._err('abierta', 'Ya hay una caja abierta. Hay que cerrarla antes de abrir otra.');
    end if;
    if u.fecha >= v_hoy then
      return caja._err('ya_cerrada', 'La caja de hoy ya se cerró. Mañana se abre de nuevo.');
    end if;
    v_antes := caja._quedo(u.id);
  end if;
  insert into caja.jornadas (fecha, quedo_antes_c, abierta_por, apertura_c, apertura_den)
    values (v_hoy, v_antes, p_persona, v_total, p_den) returning id into v_id;
  return jsonb_build_object('ok', true, 'jornada', v_id, 'apertura_c', v_total);
end $$;

-- Registra un cobro, un pago, una entrega o un aporte de administración en la caja abierta. Se guarda en el momento.
create function public.caja_mov(p_llave text, p_persona integer, p_pin text, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare e jsonb; j caja.jornadas; v_tipo text := p_datos->>'tipo'; v_monto integer := caja._int(p_datos->>'monto_c');
  v_detalle text := left(btrim(coalesce(p_datos->>'detalle', '')), 200);
  v_forma text; v_fact boolean; v_motivo text; v_concepto text; v_recibo boolean; v_recibe integer; v_id bigint;
begin
  e := caja._auth(p_llave, p_persona, p_pin);
  if e is not null then return e; end if;
  perform pg_advisory_xact_lock(727201);
  select * into j from caja.jornadas where cerrada_at is null order by fecha desc limit 1;
  if not found then return caja._err('cerrada', 'La caja no está abierta.'); end if;
  if j.fecha < caja._hoy() then
    return caja._err('atrasada', 'Primero hay que cerrar la caja del ' || to_char(j.fecha, 'DD/MM') || '.');
  end if;
  if v_monto is null or v_monto <= 0 or v_monto > 2000000 then
    return caja._err('monto', 'El monto no es válido.');
  end if;

  if v_tipo = 'cobro' then
    v_forma := p_datos->>'forma';
    if v_forma is null or v_forma not in ('Efectivo','Tarjeta','Transferencia') then
      return caja._err('forma', 'Indica cómo pagó el cliente.');
    end if;
    if caja._modo() = 'sin_factura' then
      v_fact := false;
    elsif jsonb_typeof(p_datos->'facturado') = 'boolean' then
      v_fact := (p_datos->>'facturado')::boolean;
    else
      return caja._err('facturado', 'Indica si el cobro tiene factura.');
    end if;
    if not v_fact then
      v_motivo := left(btrim(coalesce(p_datos->>'motivo', '')), 80);
      if v_motivo = '' then return caja._err('motivo', 'Indica por qué no hay factura.'); end if;
      if v_detalle = '' then return caja._err('detalle', 'Escribe qué se cobró y a quién.'); end if;
    end if;
    insert into caja.movimientos (jornada_id, tipo, monto_c, por, forma, facturado, motivo, detalle)
      values (j.id, 'cobro', v_monto, p_persona, v_forma, v_fact, v_motivo, v_detalle) returning id into v_id;

  elsif v_tipo = 'pago' then
    v_concepto := left(btrim(coalesce(p_datos->>'concepto', '')), 60);
    if v_concepto = '' then return caja._err('concepto', 'Elige qué se pagó.'); end if;
    if v_concepto in ('Personal extra','Adelanto a trabajador','Proveedor','Otro') and v_detalle = '' then
      return caja._err('detalle', 'Escribe a quién o para qué fue el pago.');
    end if;
    if jsonb_typeof(p_datos->'recibo') <> 'boolean' or p_datos->'recibo' is null then
      return caja._err('recibo', 'Indica si te dieron recibo.');
    end if;
    v_recibo := (p_datos->>'recibo')::boolean;
    insert into caja.movimientos (jornada_id, tipo, monto_c, por, concepto, recibo, detalle)
      values (j.id, 'pago', v_monto, p_persona, v_concepto, v_recibo, v_detalle) returning id into v_id;

  elsif v_tipo = 'entrega' then
    v_recibe := caja._int(p_datos->>'recibe');
    if v_recibe is null or not exists (
      select 1 from caja.personas where id = v_recibe and activo and recibe_entregas) then
      return caja._err('recibe', 'Indica quién recibe la plata.');
    end if;
    insert into caja.movimientos (jornada_id, tipo, monto_c, por, recibe, detalle)
      values (j.id, 'entrega', v_monto, p_persona, v_recibe, v_detalle) returning id into v_id;

  elsif v_tipo = 'aporte' then
    v_recibe := caja._int(p_datos->>'pone');
    if v_recibe is null or not exists (
      select 1 from caja.personas where id = v_recibe and activo and recibe_entregas) then
      return caja._err('pone', 'Indica quién puso la plata.');
    end if;
    insert into caja.movimientos (jornada_id, tipo, monto_c, por, recibe, detalle)
      values (j.id, 'aporte', v_monto, p_persona, v_recibe, v_detalle) returning id into v_id;

  else
    return caja._err('tipo', 'Tipo de movimiento no válido.');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- Anula un movimiento de la caja abierta. No lo borra: queda tachado, con quién y por qué.
create function public.caja_anular(p_llave text, p_persona integer, p_pin text, p_mov bigint, p_motivo text) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare e jsonb; v_motivo text := left(btrim(coalesce(p_motivo, '')), 200); v_cerrada timestamptz; v_al_cierre boolean;
begin
  e := caja._auth(p_llave, p_persona, p_pin);
  if e is not null then return e; end if;
  perform pg_advisory_xact_lock(727201);
  if v_motivo = '' then return caja._err('motivo', 'Escribe por qué se anula.'); end if;
  select j.cerrada_at, m.al_cierre into v_cerrada, v_al_cierre
    from caja.movimientos m join caja.jornadas j on j.id = m.jornada_id where m.id = p_mov;
  if not found then return caja._err('mov', 'Ese movimiento no existe.'); end if;
  if v_cerrada is not null then
    return caja._err('cerrada', 'Esa caja ya se cerró. Lo corrige administración.');
  end if;
  if exists (select 1 from caja.anulaciones where mov_id = p_mov) then
    return caja._err('ya', 'Ese movimiento ya estaba anulado.');
  end if;
  insert into caja.anulaciones (mov_id, por, motivo) values (p_mov, p_persona, v_motivo);
  return jsonb_build_object('ok', true);
end $$;

-- Marca como facturado un cobro que se anotó sin factura. No mueve plata: solo cierra el pendiente.
create function public.caja_facturado(p_llave text, p_persona integer, p_pin text, p_mov bigint, p_nota text default '') returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare e jsonb; m caja.movimientos;
begin
  e := caja._auth(p_llave, p_persona, p_pin);
  if e is not null then return e; end if;
  perform pg_advisory_xact_lock(727201);
  select * into m from caja.movimientos where id = p_mov;
  if not found or m.tipo <> 'cobro' then return caja._err('mov', 'Ese cobro no existe.'); end if;
  if m.facturado then return caja._err('ya', 'Ese cobro ya tenía factura.'); end if;
  if exists (select 1 from caja.anulaciones where mov_id = p_mov) then
    return caja._err('anulado', 'Ese cobro está anulado.');
  end if;
  if exists (select 1 from caja.facturaciones where mov_id = p_mov) then
    return caja._err('ya', 'Ese cobro ya estaba marcado como facturado.');
  end if;
  insert into caja.facturaciones (mov_id, por, fecha, nota)
    values (p_mov, p_persona, caja._hoy(), left(btrim(coalesce(p_nota, '')), 80));
  return jsonb_build_object('ok', true);
end $$;

-- Cierra la caja abierta: conteo, lote del Datafast y lo que sale del cajón al cerrar.
create function public.caja_cerrar(p_llave text, p_persona integer, p_pin text, p_den jsonb,
                                   p_lote_c integer, p_retiro_c integer, p_recibe integer default null) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare e jsonb; j caja.jornadas; v_total integer; v_tardio boolean; v_retiro integer := coalesce(p_retiro_c, 0);
begin
  e := caja._auth(p_llave, p_persona, p_pin);
  if e is not null then return e; end if;
  perform pg_advisory_xact_lock(727201);
  select * into j from caja.jornadas where cerrada_at is null order by fecha desc limit 1;
  if not found then return caja._err('cerrada', 'No hay ninguna caja abierta.'); end if;
  v_tardio := j.fecha < caja._hoy();
  v_total := caja._den_total(p_den);
  if v_total is null then return caja._err('conteo', 'El conteo no es válido. Revisa las cantidades.'); end if;
  if p_lote_c is null and not v_tardio then
    return caja._err('lote', 'Escribe el total del lote. Si no hubo tarjeta, pon 0.');
  end if;
  if p_lote_c is not null and (p_lote_c < 0 or p_lote_c > 100000000) then
    return caja._err('lote', 'El total del lote no es válido.');
  end if;
  if v_retiro < 0 then return caja._err('retiro', 'El monto que sale no es válido.'); end if;
  if v_retiro > v_total then
    return caja._err('retiro', 'No puedes sacar más de lo que contaste.');
  end if;
  if v_retiro > 0 then
    if p_recibe is null or not exists (
      select 1 from caja.personas where id = p_recibe and activo and recibe_entregas) then
      return caja._err('recibe', 'Indica quién recibe la plata que sale.');
    end if;
    insert into caja.movimientos (jornada_id, tipo, monto_c, por, recibe, al_cierre)
      values (j.id, 'entrega', v_retiro, p_persona, p_recibe, true);
  end if;
  update caja.jornadas set cerrada_por = p_persona, cerrada_at = now(), cierre_c = v_total,
         cierre_den = p_den, lote_c = p_lote_c, cierre_tardio = v_tardio where id = j.id;
  return jsonb_build_object('ok', true, 'quedo_c', v_total - v_retiro, 'tardio', v_tardio);
end $$;

-- Resumen para administración: una fila por jornada con sus sumas, lo que tiene Contífico
-- y la lista de cobros sin factura. Las diferencias se calculan en la app.
create function public.caja_admin(p_llave text, p_persona integer, p_pin text, p_desde date, p_hasta date) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare e jsonb; v_dias jsonb; v_sin jsonb; v_ent jsonb;
begin
  e := caja._auth(p_llave, p_persona, p_pin, true);
  if e is not null then return e; end if;

  select coalesce(jsonb_agg(d order by (d->>'fecha') desc), '[]'::jsonb) into v_dias from (
    select jsonb_build_object(
      'id', j.id, 'fecha', j.fecha,
      'abierta_por', pa.nombre, 'abierta_at', j.abierta_at,
      'apertura_c', j.apertura_c, 'quedo_antes_c', j.quedo_antes_c,
      'cerrada', j.cerrada_at is not null, 'cerrada_por', pc.nombre, 'cerrada_at', j.cerrada_at,
      'cierre_c', j.cierre_c, 'lote_c', j.lote_c, 'tardio', coalesce(j.cierre_tardio, false),
      'ag', (select jsonb_build_object(
          'ef_f', coalesce(sum(m.monto_c) filter (where m.tipo='cobro' and m.forma='Efectivo' and m.facturado), 0),
          'ef_s', coalesce(sum(m.monto_c) filter (where m.tipo='cobro' and m.forma='Efectivo' and not m.facturado), 0),
          'tc_f', coalesce(sum(m.monto_c) filter (where m.tipo='cobro' and m.forma='Tarjeta' and m.facturado), 0),
          'tc_s', coalesce(sum(m.monto_c) filter (where m.tipo='cobro' and m.forma='Tarjeta' and not m.facturado), 0),
          'tr_f', coalesce(sum(m.monto_c) filter (where m.tipo='cobro' and m.forma='Transferencia' and m.facturado), 0),
          'tr_s', coalesce(sum(m.monto_c) filter (where m.tipo='cobro' and m.forma='Transferencia' and not m.facturado), 0),
          'n_s', count(*) filter (where m.tipo='cobro' and not m.facturado),
          'n_cobros', count(*) filter (where m.tipo='cobro'),
          'pagos', coalesce(sum(m.monto_c) filter (where m.tipo='pago'), 0),
          'pagos_sin_recibo', count(*) filter (where m.tipo='pago' and not m.recibo),
          'aportes', coalesce(sum(m.monto_c) filter (where m.tipo='aporte'), 0),
          'ent_dia', coalesce(sum(m.monto_c) filter (where m.tipo='entrega' and not m.al_cierre), 0),
          'ent_cierre', coalesce(sum(m.monto_c) filter (where m.tipo='entrega' and m.al_cierre), 0))
        from caja.movimientos m
        where m.jornada_id = j.id and not exists (select 1 from caja.anulaciones a where a.mov_id = m.id)),
      'anulados', (select count(*) from caja.movimientos m join caja.anulaciones a on a.mov_id = m.id
                   where m.jornada_id = j.id),
      -- cobros de este día que siguen sin factura
      'pend', (select jsonb_build_object('n', count(*), 'c', coalesce(sum(m.monto_c), 0))
               from caja.movimientos m
               where m.jornada_id = j.id and m.tipo = 'cobro' and not m.facturado
                 and not exists (select 1 from caja.anulaciones a where a.mov_id = m.id)
                 and not exists (select 1 from caja.facturaciones f where f.mov_id = m.id)),
      -- cobros anotados sin factura (este día u otro anterior) que se facturaron este día
      'reg', (select jsonb_build_object(
                'ef', coalesce(sum(m.monto_c) filter (where m.forma = 'Efectivo'), 0),
                'tc', coalesce(sum(m.monto_c) filter (where m.forma = 'Tarjeta'), 0),
                'tr', coalesce(sum(m.monto_c) filter (where m.forma = 'Transferencia'), 0))
              from caja.facturaciones f join caja.movimientos m on m.id = f.mov_id
              where f.fecha = j.fecha and not exists (select 1 from caja.anulaciones a where a.mov_id = m.id)),
      'contifico', (select jsonb_build_object('ef', c.efectivo_c, 'tc', c.tarjeta_c, 'tr', c.transfer_c)
                    from caja.contifico_dia c where c.fecha = j.fecha)
    ) as d
    from caja.jornadas j
    join caja.personas pa on pa.id = j.abierta_por
    left join caja.personas pc on pc.id = j.cerrada_por
    where j.fecha between p_desde and p_hasta
  ) s;

  select coalesce(jsonb_agg(jsonb_build_object(
      'fecha', j.fecha, 'hora', m.creado_at, 'monto_c', m.monto_c, 'forma', m.forma,
      'motivo', m.motivo, 'detalle', m.detalle, 'por', p.nombre) order by m.creado_at desc), '[]'::jsonb)
  into v_sin
  from caja.movimientos m join caja.jornadas j on j.id = m.jornada_id join caja.personas p on p.id = m.por
  where m.tipo = 'cobro' and not m.facturado and j.fecha between p_desde - 60 and p_hasta
    and not exists (select 1 from caja.anulaciones a where a.mov_id = m.id)
    and not exists (select 1 from caja.facturaciones f where f.mov_id = m.id);

  -- Por cada persona de administración: lo que recibió del cajón y lo que puso en el cajón.
  select coalesce(jsonb_agg(jsonb_build_object('recibe', x.nombre, 'monto_c', x.total, 'puso_c', x.puso) order by x.nombre), '[]'::jsonb)
  into v_ent
  from (select pr.nombre,
               coalesce(sum(m.monto_c) filter (where m.tipo = 'entrega'), 0) as total,
               coalesce(sum(m.monto_c) filter (where m.tipo = 'aporte'), 0) as puso
        from caja.movimientos m join caja.jornadas j on j.id = m.jornada_id join caja.personas pr on pr.id = m.recibe
        where m.tipo in ('entrega','aporte') and j.fecha between p_desde and p_hasta
          and not exists (select 1 from caja.anulaciones a where a.mov_id = m.id)
        group by pr.nombre) x;

  return jsonb_build_object('ok', true, 'hoy', caja._hoy(), 'modo', caja._modo(),
                            'dias', v_dias, 'sin_factura', v_sin, 'entregas', v_ent);
end $$;

-- ---------- permisos ----------
-- Nadie llega a las tablas por la API. Solo se pueden ejecutar las funciones public.caja_*.
revoke all on schema caja from public;
revoke all on all tables in schema caja from public;
revoke all on all functions in schema caja from public;
revoke all on function public.caja_estado(text), public.caja_crear_llave(text, text), public.caja_verificar(text, integer, text),
  public.caja_crear_pin(text, integer, text, integer, text), public.caja_abrir(text, integer, text, jsonb),
  public.caja_mov(text, integer, text, jsonb), public.caja_anular(text, integer, text, bigint, text),
  public.caja_facturado(text, integer, text, bigint, text),
  public.caja_cerrar(text, integer, text, jsonb, integer, integer, integer),
  public.caja_admin(text, integer, text, date, date) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on schema caja from anon, authenticated;
    grant execute on function public.caja_estado(text), public.caja_crear_llave(text, text), public.caja_verificar(text, integer, text),
      public.caja_crear_pin(text, integer, text, integer, text), public.caja_abrir(text, integer, text, jsonb),
      public.caja_mov(text, integer, text, jsonb), public.caja_anular(text, integer, text, bigint, text),
  public.caja_facturado(text, integer, text, bigint, text),
      public.caja_cerrar(text, integer, text, jsonb, integer, integer, integer),
      public.caja_admin(text, integer, text, date, date) to anon, authenticated;
  end if;
end $$;

-- ---------- datos iniciales ----------
insert into caja.personas (nombre, rol, recibe_entregas) values
  ('Manuel', 'cajero', true),
  ('Israel', 'cajero', false),
  ('Anselmo', 'cajero', false),
  ('Juan', 'cajero', true),
  ('Francisco', 'admin', true),
  ('Mariana', 'cajero', false),
  ('María', 'cajero', false),
  ('Carla', 'cajero', false),
  ('Karina', 'cajero', false),
  ('Patricia', 'cajero', true);
insert into caja.config (clave, valor) values ('cobros_modo', '"todos"');
-- La clave del local la crea el dueño desde la app la primera vez que la abre (caja_crear_llave). A mano sería:
--   insert into caja.config values ('llave', jsonb_build_object('salt', <salt>, 'hash', caja._hash(<salt>, <llave>)));
