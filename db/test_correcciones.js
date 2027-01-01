// Pruebas de las correcciones sobre un Postgres local. Necesita CONTIFICO_SQL=ruta de 01_contifico.sql
const { PGlite } = require('@electric-sql/pglite'); const fs = require('fs'); const path = require('path');
let pasan = 0, fallan = 0;
const ok = (n, c, x) => { if (c) { pasan++; console.log('OK    ' + n); } else { fallan++; console.log('FALLA ' + n + (x !== undefined ? '  -> ' + JSON.stringify(x) : '')); } };
if (!process.env.CONTIFICO_SQL) { console.error('Falta CONTIFICO_SQL'); process.exit(2); }
const L = 'LLAVE-TEST', D = '2026-12-10', sql = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
(async () => {
  const db = new PGlite(); await db.exec('create role anon; create role authenticated; create role service_role;');
  await db.exec(sql('caja_schema.sql')); await db.exec(fs.readFileSync(process.env.CONTIFICO_SQL, 'utf8'));
  const fns = async () => (await db.query(`select string_agg(p.proname || md5(p.prosrc), ',' order by p.proname) h from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'caja' or p.proname like 'caja_%'`)).rows[0].h;
  const q = async (s, a) => (await db.query(s, a)).rows, lanza = async s => { try { await db.exec(s); return ''; } catch (e) { return e.message; } };
  const antesFns = await fns(); await db.exec(sql('correcciones.sql')); const mid = await fns();
  ok('no cambia ninguna función que ya existía', antesFns.split(',').every(f => mid.includes(f)));
  await db.exec(`insert into caja.config values ('llave', jsonb_build_object('salt','s1','hash', caja._hash('s1','${L}')));
    update caja.personas set pin_salt='a', pin_hash=caja._hash('a', case when rol='admin' then '9090' else '11' end);
    insert into caja.jornadas (fecha, abierta_por, apertura_c, apertura_den, abierta_at) values ('2026-12-09', 2, 0, '{}', '2026-12-09 12:00+00'), ('${D}', 2, 1000, '{}', '2026-12-10 12:00+00');
    insert into caja.movimientos (jornada_id, tipo, monto_c, por, forma, facturado, motivo, detalle) values
      (1, 'cobro', 700, 2, 'Efectivo', false, 'Otro', 'pendiente de ayer'), (2, 'cobro', 5000, 2, 'Transferencia', true, null, ''), (2, 'cobro', 2000, 2, 'Efectivo', true, null, ''),
      (2, 'cobro', 900, 2, 'Efectivo', false, 'Otro', 'sin factura'), (2, 'cobro', 1234, 2, 'Efectivo', true, null, ''), (2, 'cobro', 4444, 2, 'Efectivo', true, null, '');
    insert into caja.movimientos (jornada_id, tipo, monto_c, por, concepto, recibo) values (2, 'pago', 300, 2, 'Gas', true);
    insert into caja.anulaciones (mov_id, por, motivo) values (6, 2, 'mal');`);
  const A = 5, C = 2;
  const rpc = async (fn, persona, pin, args) => { const a = { p_llave: L, p_persona: persona, p_pin: pin, ...args }, ks = Object.keys(a);
    return (await q(`select public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')}) r`, ks.map(k => a[k] !== null && typeof a[k] === 'object' ? JSON.stringify(a[k]) : a[k])))[0].r; };
  const rev = () => rpc('caja_revision', A, '9090', { p_fecha: D }), corr = (items, p = A, pin = '9090', f = D) => rpc('caja_corregir', p, pin, { p_fecha: f, p_items: items });
  const doc = (n, cobros, x = {}) => ({ tipo: 'FAC', numero: n, fecha: D, hora: '13:00', anulado: false, pos: true, saldo_c: 0, total_c: cobros.reduce((a, c) => a + c[1], 0), lineas: [{ categoria: '05_X', producto: 'x', total_c: cobros.reduce((a, c) => a + c[1], 0) }], cobros: cobros.map(([forma, monto_c]) => ({ fecha: D, forma, monto_c })), ...x });
  const docs = [doc('001-002-000000001', [['Tarjeta', 5000]]), doc('001-002-000000002', [['Efectivo', 2000]]), doc('001-002-000000003', [['Transferencia', 6100]]), doc('001-002-000000004', [['Efectivo', 700]]), doc('001-002-000000005', [['Efectivo', 900]]), doc('001-002-000000006', [['Efectivo', 4321]]), doc('001-020-000000009', [['Transferencia', 99999]], { pos: false })];
  const carga = async cuando => { await q(`select public.caja_contifico_api($1,$2,$2)`, [JSON.stringify(docs), D]); await db.query(`update caja.contifico_dia set cargado_at = $1 where fecha = $2`, [cuando, D]); };
  await carga('2026-12-11 02:00+00');

  let r = await rev(); ok('caja abierta: el servidor no entrega nada que revisar', r.codigo === 'abierta' && !r.contifico, r);
  r = await corr([{ tipo: 'agrega', forma: 'Transferencia', monto_c: 6100, factura: '001-002-000000003', motivo: 'x' }]); ok('caja abierta: no deja corregir', r.codigo === 'abierta', r);
  await db.exec(`update caja.jornadas set cerrada_por=2, cerrada_at='2026-12-11 01:00+00', cierre_c=5000, cierre_den='{}', lote_c=5000 where cerrada_at is null`);
  r = await rev(); ok('cerrada pero sin la carga de la madrugada: todavía no', r.codigo === 'sin_contifico', r);
  await carga('2026-12-11 09:30+00');
  const foto = async () => JSON.stringify(await q('select * from caja.movimientos order by id')) + JSON.stringify(await q('select * from caja.jornadas order by id')) + JSON.stringify(await q('select * from caja.anulaciones'));
  const F0 = await foto();
  for (const [n, p, pin, cod] of [['un cajero', C, '11', 'rol'], ['un PIN malo', A, '0000', 'pin']]) {
    ok(`${n} no revisa`, (await rpc('caja_revision', p, pin, { p_fecha: D })).codigo === cod); ok(`${n} no corrige`, (await corr([{ tipo: 'quita', mov: 3, motivo: 'x' }], p, pin)).codigo === cod);
    ok(`${n} no ve las correcciones`, (await rpc('caja_correcciones', p, pin, { p_desde: D, p_hasta: D })).codigo === cod); ok(`${n} no deshace`, (await rpc('caja_deshacer', p, pin, { p_ajuste: 1, p_motivo: 'x' })).codigo === cod); }
  ok('nada de eso guardó algo', (await q('select count(*)::int n from caja.ajustes'))[0].n === 0);

  r = await rev();
  ok('diferencia por forma de pago', r.dif.Efectivo === 2000 + 1234 - (2000 + 700 + 900 + 4321) && r.dif.Tarjeta === -5000 && r.dif.Transferencia === 5000 - 6100, r.dif);
  ok('lo de la caja sin pareja, sin anulados ni pendientes', JSON.stringify(r.caja.map(c => c.mov)) === '[2,5]', r.caja);
  ok('lo de Contífico sin pareja, sin agencias', r.contifico.length === 5 && !r.contifico.some(c => c.monto_c === 99999), r.contifico);
  ok('pendientes de ese día y de antes', JSON.stringify(r.pendientes.map(c => c.mov)) === '[4,1]', r.pendientes);

  const malos = [[{ tipo: 'agrega', forma: 'Transferencia', monto_c: 6200, factura: '001-002-000000003', motivo: 'x' }, 'agregar un monto que no es el de la factura'], [{ tipo: 'agrega', forma: 'Transferencia', monto_c: 99999, factura: '001-020-000000009', motivo: 'x' }, 'agregar una factura de agencia'],
    [{ tipo: 'agrega', forma: 'Transferencia', monto_c: 6100, factura: '001-002-000000003', motivo: ' ' }, 'sin motivo'], [{ tipo: 'cambia', mov: 2, forma: 'Transferencia', monto_c: 5000, motivo: 'x' }, 'un cambio igual a lo anotado'],
    [{ tipo: 'cambia', mov: 2, forma: 'Bitcoin', monto_c: 5000, motivo: 'x' }, 'una forma de pago inventada'], [{ tipo: 'cambia', mov: 2, forma: 'Tarjeta', monto_c: -5, motivo: 'x' }, 'un monto negativo'], [{ tipo: 'cambia', mov: 2, forma: 'Tarjeta', monto_c: 0, motivo: 'x' }, 'un monto en cero'],
    [{ tipo: 'quita', mov: 6, motivo: 'x' }, 'un cobro anulado'], [{ tipo: 'quita', mov: 7, motivo: 'x' }, 'un pago'], [{ tipo: 'quita', mov: 4, motivo: 'x' }, 'quitar uno sin factura'], [{ tipo: 'quita', mov: 1, motivo: 'x' }, 'quitar uno de otro día'],
    [{ tipo: 'quita', mov: 999, motivo: 'x' }, 'un cobro que no existe'], [{ tipo: 'factura', mov: 2, factura: '001-002-000000001', motivo: 'x' }, 'facturar lo ya facturado'], [{ tipo: 'factura', mov: 4, factura: '001-002-000000004', motivo: 'x' }, 'una factura de otro monto'], [{ tipo: 'borra', mov: 2, motivo: 'x' }, 'un tipo desconocido']];
  for (const [i, n] of malos) { r = await corr([i]); ok('rechaza ' + n, !r.ok && r.codigo === 'correccion', r); }
  r = await corr([{ tipo: 'quita', mov: 5, motivo: 'bien' }, { tipo: 'quita', mov: 999, motivo: 'mal' }]); ok('si una falla no se guarda ninguna', !r.ok && (await q('select count(*)::int n from caja.ajustes'))[0].n === 0, r);
  ok('sin lista o vacía: no', !(await corr([])).ok && !(await corr(null)).ok);

  r = await corr([{ tipo: 'cambia', mov: 2, forma: 'Tarjeta', monto_c: 5000, factura: '001-002-000000001', motivo: 'Fue con tarjeta' }, { tipo: 'agrega', forma: 'Transferencia', monto_c: 6100, factura: '001-002-000000003', motivo: 'Nadie la anotó' },
    { tipo: 'factura', mov: 1, factura: '001-002-000000004', motivo: 'Ya tiene' }, { tipo: 'factura', mov: 4, factura: '001-002-000000005', motivo: 'Ya tiene' }, { tipo: 'cambia', mov: 5, forma: 'Efectivo', monto_c: 4321, motivo: 'Dedazo' }]);
  ok('guarda cinco correcciones juntas', r.ok && r.guardadas === 5, r);
  r = await rev(); ok('y el día cuadra por forma de pago, sin nada suelto', Object.values(r.dif).every(x => x === 0) && !r.caja.length && !r.contifico.length, r);
  ok('lo anotado, lo anulado y el cierre siguen idénticos', await foto() === F0);
  r = (await rpc('caja_correcciones', A, '9090', { p_desde: D, p_hasta: D })).dias[D];
  ok('suma: lo que mueven las correcciones', r.suma.ef === 4321 - 1234 && r.suma.tc === 5000 && r.suma.tr === 6100 - 5000, r.suma);
  ok('rastro: valor anterior, nuevo, quién, cuándo y por qué', r.lista[0].forma_antes === 'Transferencia' && r.lista[0].forma === 'Tarjeta' && r.lista[0].monto_antes_c === 5000 && r.lista[0].por === 'Francisco' && !!r.lista[0].at && r.lista[0].motivo === 'Fue con tarjeta', r.lista[0]);
  // lo mismo que calcula la pantalla: caja_contifico (sin correcciones) + suma
  const cc = (await rpc('caja_contifico', A, '9090', { p_desde: D, p_hasta: D })).dias[0]; ok('coincide con la comparación que ya existe', cc.dif.ef + r.suma.ef === 0 && cc.dif.tc + r.suma.tc === 0 && cc.dif.tr + r.suma.tr === 0, [cc.dif, r.suma]);

  r = await corr([{ tipo: 'agrega', forma: 'Transferencia', monto_c: 6100, factura: '001-002-000000003', motivo: 'otra vez' }]); ok('enviar dos veces lo mismo no lo duplica', !r.ok, r);
  r = await corr([{ tipo: 'cambia', mov: 2, forma: 'Efectivo', monto_c: 5000, motivo: 'otra' }]); ok('un cobro ya corregido pide deshacer antes', !r.ok && /Deshazla/.test(r.error), r);
  r = await rpc('caja_deshacer', A, '9090', { p_ajuste: (await q(`select id from caja.ajustes where tipo='agrega'`))[0].id, p_motivo: '' }); ok('deshacer pide el motivo', r.codigo === 'motivo');
  const idA = (await q(`select id from caja.ajustes where tipo='agrega'`))[0].id, idF = (await q(`select id from caja.ajustes where tipo='factura' limit 1`))[0].id;
  r = await rpc('caja_deshacer', A, '9090', { p_ajuste: idA, p_motivo: 'Era de otro día' }); ok('deshace', r.ok); r = await rev(); ok('y vuelve la diferencia', r.dif.Transferencia === -6100 && r.contifico.length === 1, r);
  ok('no se deshace dos veces', (await rpc('caja_deshacer', A, '9090', { p_ajuste: idA, p_motivo: 'x' })).codigo === 'ya'); ok('marcar como facturado no se deshace', !(await rpc('caja_deshacer', A, '9090', { p_ajuste: idF, p_motivo: 'x' })).ok);
  r = await corr([{ tipo: 'agrega', forma: 'Transferencia', monto_c: 6100, factura: '001-002-000000003', motivo: 'sí era' }]); ok('después de deshacer se puede volver a agregar', r.ok, r);
  r = await corr([{ tipo: 'quita', mov: 3, motivo: 'Repetido' }]); ok('quita un cobro', r.ok && (await rev()).dif.Efectivo === -2000);
  for (const t of ['ajustes', 'ajustes_deshechos']) { ok(`${t}: no se puede cambiar`, /no se modifican ni se borran/.test(await lanza(`update caja.${t} set motivo='x'`))); ok(`${t}: no se puede borrar`, /no se modifican ni se borran/.test(await lanza(`delete from caja.${t}`))); }
  ok('lo anotado sigue idéntico al final', await foto() === F0);
  // permisos
  const pr = async (rol, f) => (await q(`select has_function_privilege($1, $2, 'execute') x`, [rol, f]))[0].x, pt = async t => (await q(`select has_table_privilege('anon', $1, 'select,insert') x`, [t]))[0].x;
  ok('la API llega solo a las cuatro funciones, nunca a las tablas ni a las internas', await pr('anon', 'public.caja_corregir(text,integer,text,date,jsonb)') && !(await pr('anon', 'caja._contifico_cobros(date)')) && !(await pr('anon', 'caja._cobros_dia(date)')) && !(await pt('caja.ajustes')) && !(await pt('caja.ajustes_deshechos')));
  // ya marcado con fecha de otro día
  await db.exec(`insert into caja.movimientos (jornada_id, tipo, monto_c, por, forma, facturado, motivo, detalle) values (2,'cobro',350,2,'Efectivo',false,'Otro','z'); insert into caja.facturaciones (mov_id, por, fecha) values ((select max(id) from caja.movimientos), 2, '2026-12-15')`);
  docs.push(doc('001-002-000000007', [['Efectivo', 350]])); await carga('2026-12-11 09:30+00'); r = await rev();
  ok('avisa si esa factura ya está en la caja con fecha de otro día', r.contifico.find(c => c.monto_c === 350).marcada === '2026-12-15', r.contifico);
  // deshacer la instalación
  await db.exec(sql('correcciones_quitar.sql')); ok('se puede quitar y todo lo demás queda igual', await fns() === antesFns);
  console.log(`\n${pasan} pruebas pasan, ${fallan} fallan`); process.exit(fallan ? 1 : 0);
})().catch(e => { console.error('ERROR', e); process.exit(2); });
