// Pruebas de la base de datos de la caja, sobre un Postgres local (PGlite).
const { PGlite } = require('@electric-sql/pglite');
const fs = require('fs');
const path = require('path');

let pasan = 0, fallan = 0;
const ok = (n, c, extra) => { if (c) { pasan++; console.log('OK    ' + n); } else { fallan++; console.log('FALLA ' + n + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); } };

async function nueva() {
  const db = new PGlite();
  await db.exec(fs.readFileSync(path.join(__dirname, 'caja_schema.sql'), 'utf8'));
  await db.exec(`insert into caja.config values ('llave', jsonb_build_object('salt','s1','hash', caja._hash('s1','LLAVE-TEST')))`);
  return db;
}
const L = 'LLAVE-TEST';
const rpc = async (db, fn, args) => {
  const ks = Object.keys(args);
  const sql = `select public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`;
  const r = await db.query(sql, ks.map(k => (args[k] !== null && typeof args[k] === 'object') ? JSON.stringify(args[k]) : args[k]));
  return r.rows[0].r;
};
// Mueve la jornada abierta N días al pasado (solo en pruebas: hay que apagar el candado).
const atrasar = async (db, dias) => {
  await db.exec(`alter table caja.jornadas disable trigger jornadas_guard;
    update caja.jornadas set fecha = fecha - ${dias};
    alter table caja.jornadas enable trigger jornadas_guard;`);
};
const lanza = async (db, sql) => { try { await db.exec(sql); return false; } catch (e) { return String(e.message); } };

(async () => {
  let db = await nueva();
  const P = {}; (await db.query('select id, nombre from caja.personas')).rows.forEach(r => P[r.nombre] = r.id);
  let r;

  // --- llave y arranque de PIN ---
  r = await rpc(db, 'caja_estado', { p_llave: 'mala' });
  ok('llave incorrecta: no deja ver nada', r.ok === false && r.codigo === 'llave', r);
  r = await rpc(db, 'caja_estado', { p_llave: L });
  ok('estado inicial: nueva, 10 personas (reciben: Manuel, Juan, Francisco, Patricia), modo todos', r.ok && r.estado === 'nueva' && r.personas.length === 10 && r.personas.filter(p => p.recibe).map(p => p.nombre).join() === 'Manuel,Juan,Francisco,Patricia' && r.modo === 'todos' && r.personas.every(p => !p.tiene_pin), r);
  r = await rpc(db, 'caja_verificar', { p_llave: L, p_persona: P.Israel, p_pin: '11' });
  ok('sin PIN todavía: avisa', r.codigo === 'sin_pin', r);
  r = await rpc(db, 'caja_crear_pin', { p_llave: L, p_persona: P.Israel, p_pin_nuevo: '11' });
  ok('un cajero no puede crearse el PIN solo', r.ok === false, r);
  r = await rpc(db, 'caja_crear_pin', { p_llave: L, p_persona: P.Francisco, p_pin_nuevo: '12' });
  ok('PIN de administración de 2 números: rechazado (es de 4)', r.codigo === 'pin_formato', r);
  r = await rpc(db, 'caja_crear_pin', { p_llave: L, p_persona: P.Francisco, p_pin_nuevo: '9090' });
  ok('arranque: el administrador crea su PIN', r.ok === true, r);
  r = await rpc(db, 'caja_crear_pin', { p_llave: L, p_persona: P.Francisco, p_pin_nuevo: '0000' });
  ok('después del arranque ya no se puede sin PIN de administración', r.ok === false, r);
  r = await rpc(db, 'caja_crear_pin', { p_llave: L, p_persona: P.Israel, p_pin_nuevo: '11', p_admin: P.Israel, p_admin_pin: '11' });
  ok('un cajero no puede autorizar PIN', r.ok === false, r);
  for (const [n, pin] of [['Israel', '11'], ['Manuel', '22'], ['Anselmo', '33']]) {
    r = await rpc(db, 'caja_crear_pin', { p_llave: L, p_persona: P[n], p_pin_nuevo: pin, p_admin: P.Francisco, p_admin_pin: '9090' });
    if (!r.ok) ok('crear PIN de ' + n, false, r);
  }
  r = await rpc(db, 'caja_crear_pin', { p_llave: L, p_persona: P.Juan, p_pin_nuevo: '4444', p_admin: P.Francisco, p_admin_pin: '9090' });
  ok('PIN de caja de 4 números: rechazado (son de 2)', r.codigo === 'pin_formato', r);
  r = await rpc(db, 'caja_verificar', { p_llave: L, p_persona: P.Israel, p_pin: '11' });
  ok('PIN correcto', r.ok === true && r.rol === 'cajero', r);
  const guardado = (await db.query('select pin_hash, pin_salt from caja.personas where id=$1', [P.Israel])).rows[0];
  ok('el PIN no se guarda en claro', /^[0-9a-f]{64}$/.test(guardado.pin_hash) && guardado.pin_hash !== '11');   // huella de 64 caracteres, nunca el PIN

  // --- bloqueo por intentos ---
  for (let i = 0; i < 4; i++) r = await rpc(db, 'caja_verificar', { p_llave: L, p_persona: P.Anselmo, p_pin: '0000' });
  ok('4 intentos malos: PIN incorrecto', r.codigo === 'pin', r);
  r = await rpc(db, 'caja_verificar', { p_llave: L, p_persona: P.Anselmo, p_pin: '0000' });
  r = await rpc(db, 'caja_verificar', { p_llave: L, p_persona: P.Anselmo, p_pin: '33' });
  ok('al quinto se bloquea, aunque después ponga el bueno', r.codigo === 'bloqueado', r);
  ok('los intentos fallidos quedan registrados', (await db.query(`select count(*)::int n from caja.eventos where accion='pin_incorrecto'`)).rows[0].n === 5);
  await db.exec(`update caja.personas set bloqueado_hasta = now() - interval '1 minute' where nombre='Anselmo'`);
  r = await rpc(db, 'caja_verificar', { p_llave: L, p_persona: P.Anselmo, p_pin: '33' });
  ok('pasado el tiempo, entra', r.ok === true, r);

  // --- abrir ---
  r = await rpc(db, 'caja_mov', { p_llave: L, p_persona: P.Israel, p_pin: '11', p_datos: { tipo: 'pago', monto_c: 500, concepto: 'Gas', recibo: true } });
  ok('sin caja abierta no se registra nada', r.codigo === 'cerrada', r);
  r = await rpc(db, 'caja_abrir', { p_llave: L, p_persona: P.Israel, p_pin: '0000', p_den: { 1000: 1 } });
  ok('abrir con PIN malo: no', r.codigo === 'pin', r);
  r = await rpc(db, 'caja_abrir', { p_llave: L, p_persona: P.Israel, p_pin: '11', p_den: { 777: 1 } });
  ok('conteo con billete inexistente: no', r.codigo === 'conteo', r);
  r = await rpc(db, 'caja_abrir', { p_llave: L, p_persona: P.Israel, p_pin: '11', p_den: { 1000: -1 } });
  ok('conteo negativo: no', r.codigo === 'conteo', r);
  r = await rpc(db, 'caja_abrir', { p_llave: L, p_persona: P.Israel, p_pin: '11', p_den: { 1000: 1, 500: 1, 25: 2 } });
  ok('abre con $15.50', r.ok && r.apertura_c === 1550, r);
  r = await rpc(db, 'caja_abrir', { p_llave: L, p_persona: P.Manuel, p_pin: '22', p_den: { 1000: 1 } });
  ok('no se abre dos veces', r.codigo === 'abierta', r);

  // --- movimientos ---
  const mov = (quien, pin, d) => rpc(db, 'caja_mov', { p_llave: L, p_persona: P[quien], p_pin: pin, p_datos: d });
  r = await mov('Israel', '11', { tipo: 'cobro', monto_c: 2000, forma: 'Efectivo', facturado: true });
  ok('cobro con factura en efectivo', r.ok, r);
  r = await mov('Israel', '11', { tipo: 'cobro', monto_c: 2000, forma: 'Efectivo' });
  ok('cobro sin decir si tiene factura: no', r.codigo === 'facturado', r);
  r = await mov('Israel', '11', { tipo: 'cobro', monto_c: 8272, forma: 'Tarjeta', facturado: false });
  ok('cobro sin factura y sin motivo: no', r.codigo === 'motivo', r);
  r = await mov('Israel', '11', { tipo: 'cobro', monto_c: 8272, forma: 'Tarjeta', facturado: false, motivo: 'Cliente sin datos para la factura' });
  ok('cobro sin factura y sin detalle: no', r.codigo === 'detalle', r);
  r = await mov('Israel', '11', { tipo: 'cobro', monto_c: 8272, forma: 'Tarjeta', facturado: false, motivo: 'Cliente sin datos para la factura', detalle: 'Almuerzo, familia francesa' });
  ok('cobro sin factura completo', r.ok, r);
  r = await mov('Israel', '11', { tipo: 'cobro', monto_c: 0, forma: 'Efectivo', facturado: true });
  ok('monto cero: no', r.codigo === 'monto', r);
  r = await mov('Israel', '11', { tipo: 'cobro', monto_c: 'abc', forma: 'Efectivo', facturado: true });
  ok('monto con letras: no', r.codigo === 'monto', r);
  r = await mov('Israel', '11', { tipo: 'cobro', monto_c: 1000, forma: 'Cheque', facturado: true });
  ok('forma de pago inventada: no', r.codigo === 'forma', r);
  r = await mov('Manuel', '22', { tipo: 'pago', monto_c: 1200, concepto: 'Gas', recibo: true });
  ok('pago de gas', r.ok, r);
  r = await mov('Manuel', '22', { tipo: 'pago', monto_c: 4550, concepto: 'Proveedor', recibo: true });
  ok('pago a proveedor sin decir a quién: no', r.codigo === 'detalle', r);
  r = await mov('Manuel', '22', { tipo: 'pago', monto_c: 4550, concepto: 'Proveedor', detalle: 'Pollos Don Luis' });
  ok('pago sin decir si hubo recibo: no', r.codigo === 'recibo', r);
  r = await mov('Manuel', '22', { tipo: 'pago', monto_c: 150, concepto: 'Otro', detalle: 'fundas', recibo: false });
  ok('pago sin recibo', r.ok, r);
  const idPago = r.id;
  r = await mov('Manuel', '22', { tipo: 'entrega', monto_c: 500, recibe: P.Israel });
  ok('entrega a quien no recibe entregas: no', r.codigo === 'recibe', r);
  r = await mov('Manuel', '22', { tipo: 'entrega', monto_c: 500, recibe: P.Manuel });
  ok('entrega a administración', r.ok, r);
  const idEnt = r.id;
  r = await mov('Manuel', '22', { tipo: 'aporte', monto_c: 300 });
  ok('ingreso de administración sin decir quién lo puso: no', r.codigo === 'pone', r);
  r = await mov('Manuel', '22', { tipo: 'aporte', monto_c: 300, pone: P.Israel });
  ok('ingreso puesto por alguien que no es de administración: no', r.codigo === 'pone', r);
  r = await mov('Israel', '11', { tipo: 'aporte', monto_c: 300, pone: P.Manuel });
  ok('ingreso de administración: entra al cajón sin ser venta', r.ok, r);
  r = (await db.query(`select m.tipo, m.monto_c, pr.nombre puso, pp.nombre anoto, m.forma, m.facturado from caja.movimientos m join caja.personas pr on pr.id = m.recibe join caja.personas pp on pp.id = m.por where m.tipo = 'aporte'`)).rows;
  ok('queda guardado con quién lo puso y quién lo anotó, sin forma de pago ni factura', r.length === 1 && r[0].monto_c === 300 && r[0].puso === 'Manuel' && r[0].anoto === 'Israel' && r[0].forma === null && r[0].facturado === null, r);
  ok('un ingreso sin persona no entra ni a la fuerza', /violates check constraint/.test(await lanza(db, `insert into caja.movimientos (jornada_id, tipo, monto_c, por) select id, 'aporte', 100, 1 from caja.jornadas limit 1`)));
  r = await mov('Manuel', '22', { tipo: 'regalo', monto_c: 500 });
  ok('tipo inventado: no', r.codigo === 'tipo', r);

  // --- anular ---
  r = await rpc(db, 'caja_anular', { p_llave: L, p_persona: P.Manuel, p_pin: '22', p_mov: idEnt, p_motivo: ' ' });
  ok('anular sin motivo: no', r.codigo === 'motivo', r);
  r = await rpc(db, 'caja_anular', { p_llave: L, p_persona: P.Manuel, p_pin: '22', p_mov: idEnt, p_motivo: 'monto equivocado' });
  ok('anular con motivo', r.ok, r);
  r = await rpc(db, 'caja_anular', { p_llave: L, p_persona: P.Manuel, p_pin: '22', p_mov: idEnt, p_motivo: 'otra vez' });
  ok('anular dos veces: no', r.codigo === 'ya', r);
  r = await rpc(db, 'caja_anular', { p_llave: L, p_persona: P.Manuel, p_pin: '22', p_mov: 99999, p_motivo: 'x' });
  ok('anular algo que no existe: no', r.codigo === 'mov', r);

  // --- historial inalterable (ni con acceso directo a la base) ---
  ok('no se puede borrar un movimiento', /no se modifican/.test(await lanza(db, 'delete from caja.movimientos')));
  ok('no se puede cambiar un monto', /no se modifican/.test(await lanza(db, 'update caja.movimientos set monto_c = 1')));
  ok('no se puede borrar una anulación', /no se modifican/.test(await lanza(db, 'delete from caja.anulaciones')));
  ok('no se puede cambiar el conteo de apertura', /apertura/.test(await lanza(db, 'update caja.jornadas set apertura_c = 0')));
  ok('no se puede borrar una jornada', /no se borran/.test(await lanza(db, 'delete from caja.jornadas')));

  // --- estado: lo que ve la pantalla ---
  r = await rpc(db, 'caja_estado', { p_llave: L });
  ok('estado abierta con 6 movimientos (1 anulado, 1 ingreso de administración)', r.estado === 'abierta' && r.movs.length === 6 && r.movs.filter(m => m.tipo === 'aporte' && m.recibe === 'Manuel').length === 1 && r.movs.filter(m => m.anulado).length === 1 && r.jornada.abierta_por === 'Israel', r.movs.length);
  ok('la pantalla recibe con cuánto se abrió (decisión del 25/12: el cajero ve cuánto debería haber) pero no el detalle de billetes', r.jornada.apertura_c === 1550 && !JSON.stringify(r.jornada).includes('apertura_den'), r.jornada);

  // --- cerrar ---
  const cerrar = (quien, pin, den, lote, retiro, recibe) => rpc(db, 'caja_cerrar', { p_llave: L, p_persona: P[quien], p_pin: pin, p_den: den, p_lote_c: lote, p_retiro_c: retiro, p_recibe: recibe });
  r = await cerrar('Manuel', '22', { 2000: 1 }, null, 0, null);
  ok('cerrar sin lote: no', r.codigo === 'lote', r);
  r = await cerrar('Manuel', '22', { 2000: 1 }, 8272, 5000, P.Manuel);
  ok('sacar más de lo contado: no', r.codigo === 'retiro', r);
  r = await cerrar('Manuel', '22', { 2000: 1 }, 8272, 1000, null);
  ok('sacar plata sin decir quién recibe: no', r.codigo === 'recibe', r);
  // esperado: 15.50 + 20.00 - 12.00 - 1.50 = 22.00
  r = await cerrar('Manuel', '22', { 2000: 1, 100: 2 }, 8272, 1200, P.Manuel);
  ok('cierra: cuenta $22, saca $12, quedan $10', r.ok && r.quedo_c === 1000 && r.tardio === false, r);
  r = await mov('Israel', '11', { tipo: 'pago', monto_c: 100, concepto: 'Gas', recibo: true });
  ok('con la caja cerrada no entra nada', r.codigo === 'cerrada', r);
  r = await rpc(db, 'caja_anular', { p_llave: L, p_persona: P.Manuel, p_pin: '22', p_mov: idPago, p_motivo: 'tarde' });
  ok('con la caja cerrada no se anula', r.codigo === 'cerrada', r);
  ok('una jornada cerrada no se puede tocar', /cerrada no se modifica/.test(await lanza(db, 'update caja.jornadas set cierre_c = 999999')));
  r = await rpc(db, 'caja_abrir', { p_llave: L, p_persona: P.Israel, p_pin: '11', p_den: { 1000: 1 } });
  ok('el mismo día no se vuelve a abrir', r.codigo === 'ya_cerrada', r);
  r = await rpc(db, 'caja_estado', { p_llave: L });
  ok('estado cerradaHoy con lo que quedó', r.estado === 'cerradaHoy' && r.jornada.quedo_c === 1000 && r.jornada.cerrada_por === 'Manuel', r.jornada);

  // --- día siguiente: diferencia de apertura ---
  await db.exec(`alter table caja.jornadas disable trigger jornadas_guard; update caja.jornadas set fecha = fecha - 1; alter table caja.jornadas enable trigger jornadas_guard;`);
  r = await rpc(db, 'caja_estado', { p_llave: L });
  ok('al día siguiente: cerrada, lista para abrir', r.estado === 'cerrada', r.estado);
  r = await rpc(db, 'caja_abrir', { p_llave: L, p_persona: P.Israel, p_pin: '11', p_den: { 500: 1, 100: 3 } });
  ok('abre con $8 (ayer quedaron $10)', r.ok && r.apertura_c === 800, r);
  const j2 = (await db.query('select quedo_antes_c, apertura_c from caja.jornadas order by fecha desc limit 1')).rows[0];
  ok('queda guardado lo que debía haber: $10', j2.quedo_antes_c === 1000 && j2.apertura_c === 800, j2);

  // --- jornada sin cerrar de un día anterior ---
  await mov('Israel', '11', { tipo: 'cobro', monto_c: 3000, forma: 'Efectivo', facturado: true });
  await atrasar(db, 1);
  r = await rpc(db, 'caja_estado', { p_llave: L });
  ok('caja de ayer sin cerrar: atrasada', r.estado === 'atrasada', r.estado);
  r = await mov('Israel', '11', { tipo: 'cobro', monto_c: 500, forma: 'Efectivo', facturado: true });
  ok('con la de ayer sin cerrar no se anota lo de hoy', r.codigo === 'atrasada', r);
  r = await rpc(db, 'caja_abrir', { p_llave: L, p_persona: P.Israel, p_pin: '11', p_den: { 500: 1 } });
  ok('ni se abre otra', r.codigo === 'abierta', r);
  r = await cerrar('Anselmo', '33', { 2000: 1, 1000: 1, 500: 1, 100: 3 }, null, 0, null);
  ok('cierre tardío: acepta no tener el lote', r.ok && r.tardio === true && r.quedo_c === 3800, r);
  r = await rpc(db, 'caja_abrir', { p_llave: L, p_persona: P.Anselmo, p_pin: '33', p_den: { 2000: 1, 1000: 1, 500: 1, 100: 3 } });
  ok('y se abre la de hoy con el mismo conteo', r.ok && r.apertura_c === 3800, r);

  // --- administración ---
  const hoy = (await db.query('select caja._hoy()::text h')).rows[0].h;
  r = await rpc(db, 'caja_admin', { p_llave: L, p_persona: P.Israel, p_pin: '11', p_desde: '2020-01-01', p_hasta: hoy });
  ok('un cajero no ve administración', r.codigo === 'rol', r);
  await db.exec(`insert into caja.contifico_dia (fecha, efectivo_c, tarjeta_c, transfer_c, n_cobros)
                 select min(fecha), 2000, 0, 0, 1 from caja.jornadas`);
  r = await rpc(db, 'caja_admin', { p_llave: L, p_persona: P.Francisco, p_pin: '9090', p_desde: '2020-01-01', p_hasta: hoy });
  ok('administración: 3 jornadas, la más reciente primero', r.ok && r.dias.length === 3 && r.dias[0].fecha === hoy, r.dias && r.dias.map(d => d.fecha));
  const d1 = r.dias[2];
  ok('día 1: sumas correctas (sin contar lo anulado)',
    d1.ag.ef_f === 2000 && d1.ag.tc_s === 8272 && d1.ag.n_s === 1 && d1.ag.n_cobros === 2 && d1.ag.pagos === 1350 && d1.ag.pagos_sin_recibo === 1 && d1.ag.aportes === 300 &&
    d1.ag.ent_dia === 0 && d1.ag.ent_cierre === 1200 && d1.anulados === 1 && d1.cierre_c === 2200 && d1.lote_c === 8272 &&
    d1.apertura_c === 1550 && d1.contifico.ef === 2000, d1);
  ok('día 2: guarda la diferencia de apertura y el cierre tardío', r.dias[1].quedo_antes_c === 1000 && r.dias[1].apertura_c === 800 && r.dias[1].tardio === true && r.dias[1].lote_c === null, r.dias[1]);
  ok('lista de cobros sin factura', r.sin_factura.length === 1 && r.sin_factura[0].monto_c === 8272 && r.sin_factura[0].por === 'Israel', r.sin_factura);
  ok('por persona de administración: lo que recibió (sin la anulada) y lo que puso', r.entregas.length === 1 && r.entregas[0].recibe === 'Manuel' && r.entregas[0].monto_c === 1200 && r.entregas[0].puso_c === 300, r.entregas);

  // --- cobro hoy, factura mañana (huésped que paga el hospedaje y pide una sola factura al salir) ---
  {
    const d2 = await nueva();
    const Q = {}; (await d2.query('select id, nombre from caja.personas')).rows.forEach(x => Q[x.nombre] = x.id);
    await rpc(d2, 'caja_crear_pin', { p_llave: L, p_persona: Q.Francisco, p_pin_nuevo: '9090' });
    await rpc(d2, 'caja_crear_pin', { p_llave: L, p_persona: Q.Israel, p_pin_nuevo: '11', p_admin: Q.Francisco, p_admin_pin: '9090' });
    const I = { p_llave: L, p_persona: Q.Israel, p_pin: '11' };
    await rpc(d2, 'caja_abrir', { ...I, p_den: { 1000: 1 } });
    let x = await rpc(d2, 'caja_mov', { ...I, p_datos: { tipo: 'cobro', monto_c: 84656, forma: 'Tarjeta', facturado: false, motivo: 'Huésped hospedado, se factura al salir', detalle: 'Hospedaje familia, hab. 4' } });
    const idH = x.id;
    x = await rpc(d2, 'caja_mov', { ...I, p_datos: { tipo: 'cobro', monto_c: 2000, forma: 'Efectivo', facturado: true } });
    const idF = x.id;
    let est = await rpc(d2, 'caja_estado', { p_llave: L });
    ok('la pantalla recibe con cuánto se abrió (para mostrar cuánto debería haber)', est.jornada.apertura_c === 1000, est.jornada);
    ok('hospedaje: queda en pendientes de facturar', est.pendientes.length === 1 && est.pendientes[0].monto_c === 84656 && est.pendientes[0].id === idH, est.pendientes);
    x = await rpc(d2, 'caja_facturado', { ...I, p_mov: idF });
    ok('no se puede marcar un cobro que ya tenía factura', x.codigo === 'ya', x);
    x = await rpc(d2, 'caja_facturado', { ...I, p_pin: '0000', p_mov: idH });
    ok('marcar facturado pide PIN', x.codigo === 'pin', x);
    await rpc(d2, 'caja_cerrar', { ...I, p_den: { 2000: 1, 1000: 1 }, p_lote_c: 84656, p_retiro_c: 0, p_recibe: null });
    await atrasar(d2, 1);
    await rpc(d2, 'caja_abrir', { ...I, p_den: { 2000: 1, 1000: 1 } });
    est = await rpc(d2, 'caja_estado', { p_llave: L });
    ok('al día siguiente el pendiente sigue a la vista', est.pendientes.length === 1 && est.movs.length === 0, est.pendientes);
    await rpc(d2, 'caja_mov', { ...I, p_datos: { tipo: 'cobro', monto_c: 12350, forma: 'Tarjeta', facturado: true } });
    x = await rpc(d2, 'caja_facturado', { ...I, p_mov: idH, p_nota: '001-002-6500' });
    ok('se marca como facturado', x.ok === true, x);
    x = await rpc(d2, 'caja_facturado', { ...I, p_mov: idH });
    ok('no se marca dos veces', x.codigo === 'ya', x);
    ok('la marca tampoco se puede borrar', /no se modifican/.test(await lanza(d2, 'delete from caja.facturaciones')));
    est = await rpc(d2, 'caja_estado', { p_llave: L });
    ok('ya no hay pendientes', est.pendientes.length === 0, est.pendientes);
    const h2 = (await d2.query('select caja._hoy()::text h')).rows[0].h;
    x = await rpc(d2, 'caja_admin', { p_llave: L, p_persona: Q.Francisco, p_pin: '9090', p_desde: '2020-01-01', p_hasta: h2 });
    const ayer = x.dias[1], hoyD = x.dias[0];
    ok('admin día 1: el cobro sigue contando como tarjeta sin factura de ese día, pero sin pendiente', ayer.ag.tc_s === 84656 && ayer.pend.n === 0 && ayer.reg.tc === 0, ayer);
    ok('admin día 2: $846.56 facturados hoy de un cobro anterior', hoyD.reg.tc === 84656 && hoyD.ag.tc_f === 12350 && hoyD.pend.n === 0, hoyD);
    ok('admin: lista de sin factura vacía', x.sin_factura.length === 0, x.sin_factura);
  }

  // --- la clave del local se crea una sola vez, desde la app ---
  {
    const d3 = new PGlite(); await d3.exec(fs.readFileSync(path.join(__dirname, 'caja_schema.sql'), 'utf8'));
    let x = await rpc(d3, 'caja_estado', { p_llave: '' });
    ok('base recién instalada: avisa que falta crear la clave del local', x.codigo === 'sin_llave', x);
    x = await rpc(d3, 'caja_crear_llave', { p_llave: '', p_llave_nueva: 'corta' });
    ok('clave del local corta: rechazada', x.codigo === 'llave_formato', x);
    x = await rpc(d3, 'caja_crear_llave', { p_llave: '', p_llave_nueva: '  miramelindo-2027  ' });
    ok('se crea la clave del local', x.ok === true, x);
    x = await rpc(d3, 'caja_crear_llave', { p_llave: '', p_llave_nueva: 'otra-clave-larga' });
    ok('no se puede crear una segunda vez', x.codigo === 'ya', x);
    x = await rpc(d3, 'caja_estado', { p_llave: 'otra-clave-larga' });
    ok('con otra clave no entra', x.codigo === 'llave', x);
    x = await rpc(d3, 'caja_estado', { p_llave: 'miramelindo-2027' });
    ok('con la clave creada sí entra', x.ok === true && x.estado === 'nueva', x);
    ok('la clave no queda guardada en claro', !JSON.stringify((await d3.query(`select valor from caja.config where clave = 'llave'`)).rows).includes('miramelindo'));
  }

  // --- modo "solo sin factura" ---
  await db.exec(`update caja.config set valor = '"sin_factura"' where clave = 'cobros_modo'`);
  r = await mov('Anselmo', '33', { tipo: 'cobro', monto_c: 700, forma: 'Efectivo', facturado: true, motivo: 'Venta pequeña', detalle: 'chocolates' });
  const ult = (await db.query('select facturado from caja.movimientos order by id desc limit 1')).rows[0];
  ok('en modo solo-sin-factura todo cobro anotado cuenta como sin factura', r.ok && ult.facturado === false, [r, ult]);

  // --- día de caja: la madrugada cuenta para el día anterior ---
  const z = (await db.query(`select (((timestamptz '2026-12-25 07:30:00+00') at time zone 'America/Guayaquil') - interval '4 hours')::date::text a,
                                    (((timestamptz '2026-12-25 09:30:00+00') at time zone 'America/Guayaquil') - interval '4 hours')::date::text b`)).rows[0];
  ok('2:30 a. m. sigue siendo el día anterior; 4:30 a. m. ya es el nuevo', z.a === '2026-12-24' && z.b === '2026-12-25', z);

  console.log(`\n${pasan} pruebas pasan, ${fallan} fallan`);
  process.exit(fallan ? 1 : 0);
})().catch(e => { console.error('ERROR', e); process.exit(2); });
