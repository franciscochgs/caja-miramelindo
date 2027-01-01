-- Correcciones de administración sobre días YA CERRADOS. SOLO AGREGA tablas y funciones: no cambia ninguna que ya existe,
-- y nunca toca lo que anotó el cajero (movimientos sigue igual; la corrección se guarda al lado, con el valor anterior).
-- Necesita antes caja_schema.sql y las tablas caja.contifico_*. Para deshacerlo: db/correcciones_quitar.sql
-- Todo lo de aquí pide el PIN de administración. El conteo de efectivo y el lote no se corrigen.

create table caja.ajustes (
  id bigint generated always as identity primary key,
  jornada_id bigint not null references caja.jornadas,
  -- agrega: cobro facturado que nadie anotó. cambia: forma de pago o monto. quita: deja de sumar.
  -- factura: se anotó sin factura y sí la tiene (la marca va en caja.facturaciones; aquí queda el rastro).
  tipo text not null check (tipo in ('agrega','cambia','quita','factura')),
  mov_id bigint references caja.movimientos,
  forma_antes text check (forma_antes in ('Efectivo','Tarjeta','Transferencia')),
  monto_antes_c integer check (monto_antes_c > 0),
  forma text check (forma in ('Efectivo','Tarjeta','Transferencia')),
  monto_c integer check (monto_c > 0),
  factura text not null default '',
  motivo text not null check (btrim(motivo) <> ''),
  por smallint not null references caja.personas,
  at timestamptz not null default now(),
  check ((tipo = 'agrega') = (mov_id is null)),
  check ((tipo = 'agrega') = (monto_antes_c is null) and (monto_antes_c is null) = (forma_antes is null)),
  check ((tipo = 'quita') = (monto_c is null) and (monto_c is null) = (forma is null)),
  check (tipo not in ('agrega','factura') or factura <> '')
);
create index ajustes_jornada on caja.ajustes (jornada_id);
create index ajustes_mov on caja.ajustes (mov_id);

create table caja.ajustes_deshechos (
  ajuste_id bigint primary key references caja.ajustes,
  motivo text not null check (btrim(motivo) <> ''),
  por smallint not null references caja.personas,
  at timestamptz not null default now()
);
create trigger ajustes_fijos before update or delete on caja.ajustes for each row execute function caja._no_tocar();
create trigger ajustes_deshechos_fijos before update or delete on caja.ajustes_deshechos for each row execute function caja._no_tocar();

create function caja._ajuste_vigente(p_mov bigint) returns bigint language sql stable
security definer set search_path = caja, pg_temp as $$
  select a.id from caja.ajustes a where a.mov_id = p_mov and a.tipo in ('cambia','quita')
    and not exists (select 1 from caja.ajustes_deshechos d where d.ajuste_id = a.id) limit 1
$$;

-- Lo que Contífico cobró un día, factura por factura (mismas reglas que caja.contifico_dia).
create function caja._contifico_cobros(p_fecha date) returns table (factura text, n smallint, forma text, monto_c integer)
language sql stable security definer set search_path = caja, pg_temp as $$
  select c.numero, b.n, b.forma, b.monto_c from caja.contifico_cobro b join caja.contifico_doc c using (tipo, numero)
  where c.pos and not c.anulado and c.tipo = 'FAC' and b.forma in ('Efectivo','Tarjeta','Transferencia')
    and (case when b.fecha = c.fecha then c.dia else b.fecha end) = p_fecha
$$;

-- Los cobros con factura que cuentan para ese día en la caja, ya corregidos.
create function caja._cobros_dia(p_fecha date) returns table (mov_id bigint, ajuste_id bigint, forma text, monto_c integer)
language sql stable security definer set search_path = caja, pg_temp as $$
  select m.id, a.id, coalesce(a.forma, m.forma), coalesce(a.monto_c, m.monto_c)
  from caja.movimientos m join caja.jornadas j on j.id = m.jornada_id left join caja.ajustes a on a.id = caja._ajuste_vigente(m.id)
  where j.fecha = p_fecha and m.tipo = 'cobro' and m.facturado and a.tipo is distinct from 'quita'
    and not exists (select 1 from caja.anulaciones x where x.mov_id = m.id)
  union all
  select m.id, null, m.forma, m.monto_c from caja.facturaciones f join caja.movimientos m on m.id = f.mov_id
  where f.fecha = p_fecha and not exists (select 1 from caja.anulaciones x where x.mov_id = m.id)
  union all
  select null, a.id, a.forma, a.monto_c from caja.ajustes a join caja.jornadas j on j.id = a.jornada_id
  where j.fecha = p_fecha and a.tipo = 'agrega' and not exists (select 1 from caja.ajustes_deshechos d where d.ajuste_id = a.id)
$$;

-- Un día se puede revisar solo cerrado y con Contífico cargado después de que terminó (4 a. m. del día siguiente).
create function caja._revisable(p_fecha date) returns jsonb language plpgsql stable
security definer set search_path = caja, pg_temp as $$
begin
  if not exists (select 1 from caja.jornadas where fecha = p_fecha and cerrada_at is not null) then
    return caja._err('abierta', 'Ese día todavía no está cerrado.');
  end if;
  if not exists (select 1 from caja.contifico_dia where fecha = p_fecha
                 and cargado_at >= (p_fecha + 1 + time '04:00') at time zone 'America/Guayaquil') then
    return caja._err('sin_contifico', 'Todavía no están los datos completos de Contífico de ese día.');
  end if;
  return null;
end $$;

-- Lo que no coincide de un día: cobros de la caja y de Contífico sin pareja (misma forma y mismo monto). Solo lee.
create function public.caja_revision(p_llave text, p_persona integer, p_pin text, p_fecha date) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare e jsonb; v jsonb;
begin
  e := caja._auth(p_llave, p_persona, p_pin, true);
  if e is not null then return e; end if;
  e := caja._revisable(p_fecha);
  if e is not null then return e; end if;
  with c as materialized (select *, row_number() over (partition by forma, monto_c order by mov_id nulls first, ajuste_id) k from caja._cobros_dia(p_fecha)),
  f as materialized (select *, row_number() over (partition by forma, monto_c order by factura, n) k from caja._contifico_cobros(p_fecha)),
  x as materialized (select c.mov_id, c.ajuste_id, f.factura, coalesce(c.forma, f.forma) forma, coalesce(c.monto_c, f.monto_c) monto_c, c.k is not null en_caja, f.k is not null en_cont
        from c full join f on f.forma = c.forma and f.monto_c = c.monto_c and f.k = c.k)
  select jsonb_build_object('ok', true, 'fecha', p_fecha,
    'dif', (select jsonb_object_agg(o.forma, coalesce((select sum(monto_c) from c where c.forma = o.forma), 0) - coalesce((select sum(monto_c) from f where f.forma = o.forma), 0))
            from (values ('Efectivo'), ('Tarjeta'), ('Transferencia')) o(forma)),
    'caja', (select coalesce(jsonb_agg(jsonb_build_object('mov', x.mov_id, 'ajuste', x.ajuste_id, 'forma', x.forma, 'monto_c', x.monto_c,
               'hora', m.creado_at, 'por', p.nombre, 'detalle', coalesce(m.detalle, ''),
               'editable', x.ajuste_id is null and m.facturado,
               -- en Contífico existe, pero como documento que el SRI no ha autorizado
               'sin_autorizar', exists (select 1 from caja.contifico_cobro b join caja.contifico_doc d using (tipo, numero)
                  where d.dia = p_fecha and d.tipo = 'DNA' and not d.anulado and b.forma = x.forma and b.monto_c = x.monto_c)
               ) order by x.monto_c desc), '[]'::jsonb)
             from x left join caja.movimientos m on m.id = x.mov_id left join caja.personas p on p.id = m.por where not x.en_cont),
    'contifico', (select coalesce(jsonb_agg(jsonb_build_object('factura', x.factura, 'forma', x.forma, 'monto_c', x.monto_c,
               -- ya está en la caja: se anotó sin factura y se marcó como facturado, pero con fecha de otro día
               'marcada', (select min(q.fecha) from caja.facturaciones q join caja.movimientos m on m.id = q.mov_id join caja.jornadas j on j.id = m.jornada_id
                  where m.forma = x.forma and m.monto_c = x.monto_c and j.fecha <= p_fecha and q.fecha > p_fecha
                    and not exists (select 1 from caja.anulaciones a where a.mov_id = m.id))) order by x.monto_c desc, x.factura), '[]'::jsonb) from x where not x.en_caja),
    -- anotados sin factura, de ese día o de los 60 anteriores, que siguen pendientes
    'pendientes', (select coalesce(jsonb_agg(jsonb_build_object('mov', m.id, 'fecha', j.fecha, 'forma', m.forma, 'monto_c', m.monto_c, 'detalle', m.detalle) order by j.fecha desc, m.id), '[]'::jsonb)
             from caja.movimientos m join caja.jornadas j on j.id = m.jornada_id
             where m.tipo = 'cobro' and not m.facturado and j.fecha between p_fecha - 60 and p_fecha
               and not exists (select 1 from caja.anulaciones a where a.mov_id = m.id) and not exists (select 1 from caja.facturaciones q where q.mov_id = m.id))
  ) into v;
  return v;
end $$;

-- Guarda las correcciones que aprueba administración: todas o ninguna.
create function public.caja_corregir(p_llave text, p_persona integer, p_pin text, p_fecha date, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare e jsonb; i jsonb; v_j bigint; m caja.movimientos; v_tipo text; v_forma text; v_monto integer; v_fac text; v_mot text; v_mov bigint; v_n integer := 0;
begin
  e := caja._auth(p_llave, p_persona, p_pin, true);
  if e is not null then return e; end if;
  perform pg_advisory_xact_lock(727201);
  e := caja._revisable(p_fecha);
  if e is not null then return e; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    return caja._err('datos', 'No hay correcciones que guardar.');
  end if;
  select id into v_j from caja.jornadas where fecha = p_fecha;
  begin
    for i in select value from jsonb_array_elements(p_items) loop
      v_tipo := i->>'tipo'; v_forma := i->>'forma'; v_monto := caja._int(i->>'monto_c'); v_mov := caja._int(i->>'mov');
      v_fac := left(btrim(coalesce(i->>'factura', '')), 30); v_mot := left(btrim(coalesce(i->>'motivo', '')), 200);
      if v_mot = '' then raise exception using errcode = 'P0C01', message = 'Escribe por qué se corrige.'; end if;

      if v_tipo = 'agrega' then
        -- Solo se agrega lo que de verdad está facturado en Contífico ese día y no se anotó ya con otra corrección.
        if (select count(*) from caja._contifico_cobros(p_fecha) c where c.factura = v_fac and c.forma = v_forma and c.monto_c = v_monto)
           <= (select count(*) from caja.ajustes a where a.jornada_id = v_j and a.tipo = 'agrega' and a.factura = v_fac and a.forma = v_forma and a.monto_c = v_monto
                 and not exists (select 1 from caja.ajustes_deshechos d where d.ajuste_id = a.id)) then
          raise exception using errcode = 'P0C01', message = 'Esa factura ya está agregada o no es de ese día en Contífico.';
        end if;
        insert into caja.ajustes (jornada_id, tipo, forma, monto_c, factura, motivo, por) values (v_j, 'agrega', v_forma, v_monto, v_fac, v_mot, p_persona);

      elsif v_tipo in ('cambia','quita','factura') then
        select * into m from caja.movimientos where id = v_mov;
        if not found or m.tipo <> 'cobro' then raise exception using errcode = 'P0C01', message = 'Ese cobro no existe.'; end if;
        if exists (select 1 from caja.anulaciones where mov_id = m.id) then raise exception using errcode = 'P0C01', message = 'Ese cobro está anulado.'; end if;
        if v_tipo = 'factura' then
          if m.facturado or exists (select 1 from caja.facturaciones where mov_id = m.id) then raise exception using errcode = 'P0C01', message = 'Ese cobro ya tenía factura.'; end if;
          if (select fecha from caja.jornadas where id = m.jornada_id) > p_fecha then raise exception using errcode = 'P0C01', message = 'Ese cobro es de un día posterior.'; end if;
          if not exists (select 1 from caja._contifico_cobros(p_fecha) c where c.factura = v_fac and c.forma = m.forma and c.monto_c = m.monto_c) then
            raise exception using errcode = 'P0C01', message = 'Esa factura no coincide con el cobro.'; end if;
          insert into caja.facturaciones (mov_id, por, fecha, nota) values (m.id, p_persona, p_fecha, v_fac);
          insert into caja.ajustes (jornada_id, tipo, mov_id, forma_antes, monto_antes_c, forma, monto_c, factura, motivo, por)
            values (v_j, 'factura', m.id, m.forma, m.monto_c, m.forma, m.monto_c, v_fac, v_mot, p_persona);
        else
          if m.jornada_id <> v_j then raise exception using errcode = 'P0C01', message = 'Ese cobro es de otro día.'; end if;
          if not m.facturado then raise exception using errcode = 'P0C01', message = 'Ese cobro se anotó sin factura: primero marca que ya se facturó.'; end if;
          if caja._ajuste_vigente(m.id) is not null then raise exception using errcode = 'P0C01', message = 'Ese cobro ya tiene una corrección. Deshazla antes de hacer otra.'; end if;
          if v_tipo = 'cambia' then
            if v_forma is null or v_forma not in ('Efectivo','Tarjeta','Transferencia') or v_monto is null or v_monto <= 0 then raise exception using errcode = 'P0C01', message = 'Revisa la forma de pago y el monto.'; end if;
            if v_forma = m.forma and v_monto = m.monto_c then raise exception using errcode = 'P0C01', message = 'La corrección es igual a lo anotado.'; end if;
            insert into caja.ajustes (jornada_id, tipo, mov_id, forma_antes, monto_antes_c, forma, monto_c, factura, motivo, por)
              values (v_j, 'cambia', m.id, m.forma, m.monto_c, v_forma, v_monto, v_fac, v_mot, p_persona);
          else
            insert into caja.ajustes (jornada_id, tipo, mov_id, forma_antes, monto_antes_c, motivo, por) values (v_j, 'quita', m.id, m.forma, m.monto_c, v_mot, p_persona);
          end if;
        end if;
      else
        raise exception using errcode = 'P0C01', message = 'Tipo de corrección no válido.';
      end if;
      v_n := v_n + 1;
    end loop;
  exception when sqlstate 'P0C01' then
    return caja._err('correccion', sqlerrm || ' No se guardó ninguna corrección.');
  end;
  return jsonb_build_object('ok', true, 'guardadas', v_n);
end $$;

-- Deshace una corrección: no la borra, queda tachada con quién y por qué, y vuelve a contar lo anotado.
create function public.caja_deshacer(p_llave text, p_persona integer, p_pin text, p_ajuste bigint, p_motivo text) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare e jsonb; a caja.ajustes; v_mot text := left(btrim(coalesce(p_motivo, '')), 200);
begin
  e := caja._auth(p_llave, p_persona, p_pin, true);
  if e is not null then return e; end if;
  perform pg_advisory_xact_lock(727201);
  if v_mot = '' then return caja._err('motivo', 'Escribe por qué se deshace.'); end if;
  select * into a from caja.ajustes where id = p_ajuste;
  if not found then return caja._err('ajuste', 'Esa corrección no existe.'); end if;
  if a.tipo = 'factura' then return caja._err('ajuste', 'Marcar un cobro como facturado no se puede deshacer.'); end if;
  if exists (select 1 from caja.ajustes_deshechos where ajuste_id = a.id) then return caja._err('ya', 'Esa corrección ya estaba deshecha.'); end if;
  insert into caja.ajustes_deshechos (ajuste_id, motivo, por) values (a.id, v_mot, p_persona);
  return jsonb_build_object('ok', true);
end $$;

-- Correcciones de cada día y cuánto suman por forma de pago (las deshechas salen en la lista y no suman).
create function public.caja_correcciones(p_llave text, p_persona integer, p_pin text, p_desde date, p_hasta date) returns jsonb
language plpgsql security definer set search_path = caja, pg_temp as $$
declare e jsonb; v jsonb;
begin
  e := caja._auth(p_llave, p_persona, p_pin, true);
  if e is not null then return e; end if;
  select coalesce(jsonb_object_agg(s.fecha, s.d), '{}'::jsonb) into v from (
    select j.fecha, jsonb_build_object(
      'suma', jsonb_build_object(
        'ef', coalesce(sum(z.ef), 0), 'tc', coalesce(sum(z.tc), 0), 'tr', coalesce(sum(z.tr), 0)),
      'lista', jsonb_agg(jsonb_build_object('id', a.id, 'tipo', a.tipo, 'forma_antes', a.forma_antes, 'monto_antes_c', a.monto_antes_c, 'forma', a.forma, 'monto_c', a.monto_c,
        'factura', a.factura, 'motivo', a.motivo, 'por', p.nombre, 'at', a.at,
        'deshecha', case when d.ajuste_id is null then null else jsonb_build_object('por', pd.nombre, 'motivo', d.motivo, 'at', d.at) end) order by a.id)) d
    from caja.ajustes a join caja.jornadas j on j.id = a.jornada_id join caja.personas p on p.id = a.por
    left join caja.ajustes_deshechos d on d.ajuste_id = a.id left join caja.personas pd on pd.id = d.por
    cross join lateral (select
      sum(t.c) filter (where t.f = 'Efectivo') ef, sum(t.c) filter (where t.f = 'Tarjeta') tc, sum(t.c) filter (where t.f = 'Transferencia') tr
      from (values (a.forma, a.monto_c), (a.forma_antes, -a.monto_antes_c)) t(f, c) where d.ajuste_id is null and a.tipo <> 'factura') z
    where j.fecha between p_desde and p_hasta group by j.fecha) s;
  return jsonb_build_object('ok', true, 'dias', v);
end $$;

alter table caja.ajustes enable row level security;
alter table caja.ajustes_deshechos enable row level security;
revoke all on caja.ajustes, caja.ajustes_deshechos from public;
revoke all on function caja._ajuste_vigente(bigint), caja._contifico_cobros(date), caja._cobros_dia(date), caja._revisable(date) from public;
revoke all on function public.caja_revision(text, integer, text, date), public.caja_corregir(text, integer, text, date, jsonb),
  public.caja_deshacer(text, integer, text, bigint, text), public.caja_correcciones(text, integer, text, date, date) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.caja_revision(text, integer, text, date), public.caja_corregir(text, integer, text, date, jsonb),
      public.caja_deshacer(text, integer, text, bigint, text), public.caja_correcciones(text, integer, text, date, date) to anon;
  end if;
end $$;
