// Prueba de punta a punta: la app real hablando con la base real (Postgres local),
// por la misma ruta que usará en producción (/rest/v1/rpc/caja_*).
const { chromium } = require('playwright');
const { PGlite } = require('../db/node_modules/@electric-sql/pglite');
const fs = require('fs');

(async () => {
  const db = new PGlite();
  await db.exec(fs.readFileSync('../db/caja_schema.sql', 'utf8'));
  // Tablas y funciones de Contífico: el archivo 01_contifico.sql no está en este repositorio; se indica dónde está.
  if (!process.env.CONTIFICO_SQL) { console.error('Falta CONTIFICO_SQL=ruta de 01_contifico.sql'); process.exit(2); }
  await db.exec(fs.readFileSync(process.env.CONTIFICO_SQL, 'utf8'));
  if (!process.env.SIN_CORRECCIONES) await db.exec(fs.readFileSync('../db/correcciones.sql', 'utf8'));
  // Carga facturas inventadas de un día, como lo hace la función del servidor. "cuando": el momento de la carga.
  const contifico = async (fecha, docs, cuando) => {
    const ds = docs.map((d, i) => ({ tipo: d.tipo || 'FAC', numero: (d.pos === false ? '001-020-' : '001-002-') + fecha + '-' + i, fecha, hora: d.hora || '12:00', anulado: false, pos: d.pos !== false, saldo_c: 0,
      total_c: d.lineas.reduce((a, l) => a + l[2], 0), lineas: d.lineas.map(([categoria, producto, total_c]) => ({ categoria, producto, total_c })), cobros: (d.cobros || []).map(([forma, monto_c]) => ({ fecha, forma, monto_c })) }));
    const g = (await q1(`select public.caja_contifico_api($1, $2, $2) r`, [JSON.stringify(ds), fecha])).r; if (!g.ok) throw new Error(JSON.stringify(g));
    if (cuando) await db.query(`update caja.contifico_dia set cargado_at = ($1::date + $2::interval) at time zone 'America/Guayaquil' where fecha = $1`, [fecha, cuando]);
  };
  const fechaJ = async orden => (await q1(`select fecha::text f from caja.jornadas order by fecha ${orden} limit 1`)).f;
  const dia = async i => (await p.locator('.dia').nth(i).innerText()).replace(/\s+/g, ' ');
  const q1 = async (sql, a) => (await db.query(sql, a)).rows[0];
  const atrasar = () => db.exec(`alter table caja.jornadas disable trigger jornadas_guard; update caja.jornadas set fecha = fecha - 1; alter table caja.jornadas enable trigger jornadas_guard;`);

  const html = fs.readFileSync('index.html', 'utf8').replace('<head>', '<head>\n<script>window.CAJA_CONFIG={url:"https://caja.test",anon:"anon-key"}</script>');
  let sinRed = false; const llamadas = [];
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 900, height: 1000 } });
  await ctx.route(/fonts\.g/, r => r.abort());
  await ctx.route('https://caja.test/**', async route => {
    const req = route.request(); const u = new URL(req.url());
    if (process.env.DIST) { const f = u.pathname === '/' ? 'index.html' : u.pathname.slice(1); if (['index.html', 'app1.js', 'app2.js'].includes(f)) return route.fulfill({ contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html', body: fs.readFileSync(process.env.DIST + '/' + f, 'utf8') }); }
    if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html });
    const m = u.pathname.match(/^\/rest\/v1\/rpc\/(caja_[a-z_]+)$/);
    if (!m) return route.fulfill({ status: 404, body: '' });
    if (sinRed) return route.abort();
    if (req.headers()['apikey'] !== 'anon-key') return route.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"sin llave de API"}' });
    const args = JSON.parse(req.postData() || '{}'); llamadas.push(m[1]);
    const ks = Object.keys(args);
    try {
      const r = await db.query(`select public.${m[1]}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`,
        ks.map(k => (args[k] !== null && typeof args[k] === 'object') ? JSON.stringify(args[k]) : args[k]));
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(r.rows[0].r) });
    } catch (e) { return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message }) }); }
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to load resource/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  const T = async () => (await p.locator('#vista').innerText()).replace(/\s+/g, ' ');
  let n = 0, bad = 0; const ok = (t, c, x) => { n++; if (!c) bad++; console.log((c ? 'OK   ' : 'FALLA') + ' ' + t + (!c && x !== undefined ? '  -> ' + JSON.stringify(x) : '')); };
  const teclas = async d => { for (const k of d) await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForTimeout(150); };
  const pin = async (quien, d) => { if (await p.locator('[data-act=quienotra]').count() && !(await T()).includes(quien + ', escribe tu PIN')) await p.click('[data-act=quienotra]'); if (await p.locator('[data-act=quien]').count()) await p.click(`[data-act=quien]:has-text("${quien}")`); await teclas(d); };
  const turno = async (quien, d) => { if (await p.locator('[data-act=turnoSalir]').count()) await p.click('[data-act=turnoSalir]'); await p.click('.btn[data-tipo=turno]'); await pin(quien, d); await p.waitForSelector('#h-ent-0-ef'); };
  const guardado = (campo, l) => p.waitForFunction(([campo, l]) => document.querySelector(campo).value === '' && /Guardado/.test(document.querySelector('#q-ok' + l).textContent) && !document.querySelector('.borr.ocupada'), [campo, l]);
  const COL = { Efectivo: 'ef', Tarjeta: 'tc', Transferencia: 'tr' };
  const cobro = async (monto, forma, sinf) => { const c = '#h-ent-0-' + COL[forma]; if (sinf) await p.check('#h-ent-0-sinf'); await p.fill(c, monto); if (sinf) { await p.selectOption('#h-ent-0-mot', { label: sinf[0] }); await p.fill('#h-ent-0-det', sinf[1]); } await p.press(c, 'Enter'); await guardado('#h-ent-0-ef', 'C'); };
  const pago = async (que, monto, recibo) => { await p.fill('#h-sal-0-det', que); await p.fill('#h-sal-0-monto', monto); if (recibo === 'si') await p.check('#h-sal-0-recibo'); await p.press('#h-sal-0-monto', 'Enter'); await guardado('#h-sal-0-monto', 'P'); };
  const chip = (g, t) => p.click(`[data-grupo=${g}] .chip:has-text("${t}")`);
  const listo = async () => { await p.waitForSelector('.aviso.ok'); };
  const cerrado = () => p.waitForFunction(() => /Caja cerrada\./.test(document.querySelector('#vista').innerText));   // el resumen del cierre también tiene un aviso verde: hay que esperar el mensaje final

  // 1. equipo sin autorizar
  // 0. base recién instalada: el dueño crea la clave del local desde la app
  await p.goto('https://caja.test/'); await p.waitForSelector('#f-ll1');
  ok('primera vez: pide crear la clave del local', /Crear la clave del local/.test(await T()) && await p.locator('#demoBar').isHidden());
  await p.fill('#f-ll1', 'corta'); await p.fill('#f-ll2', 'corta'); await p.click('[data-act=okLlaveNueva]'); ok('clave corta: no', /al menos 8/.test(await T()));
  await p.fill('#f-ll1', 'clave-del-local'); await p.fill('#f-ll2', 'clave-del-lokal'); await p.click('[data-act=okLlaveNueva]'); ok('claves distintas: no', /no son iguales/.test(await T()));
  await p.fill('#f-ll2', 'clave-del-local'); await p.click('[data-act=okLlaveNueva]'); await p.waitForSelector('[data-tipo=abrir]');
  ok('clave creada: el equipo queda autorizado y la base la guarda sin texto claro', (await q1(`select valor->>'hash' h from caja.config where clave='llave'`)).h.length === 64 && !JSON.stringify((await db.query('select valor from caja.config')).rows).includes('clave-del-local'));
  await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForSelector('#f-llave');
  ok('equipo nuevo: pide la clave del local y no muestra nada', /Autorizar este equipo/.test(await T()) && await p.locator('#demoBar').isHidden());
  await p.fill('#f-llave', 'adivinando'); await p.click('[data-act=okLlave]'); await p.waitForTimeout(150);
  ok('clave equivocada: no entra', /no es correcta/.test(await T()));
  await p.fill('#f-llave', 'clave-del-local'); await p.click('[data-act=okLlave]'); await p.waitForSelector('[data-tipo=abrir]');
  ok('clave correcta: entra y ve la caja cerrada', /Para empezar el día/.test(await T()));
  await p.reload(); await p.waitForSelector('[data-tipo=abrir]'); ok('la clave se pide una sola vez', true);

  // 2. nadie tiene PIN: el cajero no puede, administración crea el suyo
  await p.click('[data-tipo=abrir]'); await p.click('[data-act=quien]:has-text("Israel")');
  ok('cajero sin PIN: no puede operar', /todavía no tiene PIN/.test(await T())); await p.click('[data-act=fin]');
  await p.click('#tab-admin'); await p.click('[data-act=admEntrar]'); await p.waitForSelector('#f-pin1');
  ok('administración sin PIN: lo crea en el primer ingreso', /todavía no tienes PIN/.test(await T()));
  await p.fill('#f-pin1', '9090'); await p.fill('#f-pin2', '9091'); await p.click('[data-act=okPinNuevo]'); ok('PIN repetido distinto: no', /no son iguales/.test(await T()));
  await p.fill('#f-pin2', '9090'); await p.click('[data-act=okPinNuevo]'); await p.waitForSelector('[data-act=pinEdit]');
  ok('entra a administración; todavía sin jornadas', /Nada pendiente/.test(await T()));
  for (const [quien, d] of [['Israel', '11'], ['Manuel', '22']]) {
    await p.click(`.persona:has-text("${quien}") [data-act=pinEdit]`); await p.fill('#f-np1', d); await p.fill('#f-np2', d); await p.click('[data-act=pinGuardar]'); await p.waitForFunction(q => document.querySelector('#vista').innerText.includes('PIN de ' + q + ' guardado'), quien);
  }
  ok('administración crea los PIN de Israel y Manuel', /PIN de Manuel guardado/.test(await T()) && (await q1(`select count(*)::int n from caja.personas where pin_hash is not null`)).n === 3);
  ok('los PIN no viajan ni se guardan en claro', (await db.query('select pin_hash from caja.personas where pin_hash is not null')).rows.every(x => /^[0-9a-f]{64}$/.test(x.pin_hash)));

  // 3. abrir
  await p.click('#tab-caja'); await p.waitForSelector('[data-tipo=abrir]');
  await p.click('[data-tipo=abrir]'); await pin('Israel', '00'); ok('PIN incorrecto (lo decide el servidor)', /PIN incorrecto/.test(await T()));
  await teclas('11'); await p.waitForSelector('#den-1000'); await p.fill('#den-1000', '1'); await p.fill('#den-500', '1'); await p.fill('#den-25', '2'); await p.click('[data-act=okConteo]'); await listo();
  ok('abre con $15.50', /Caja abierta con \$15.50/.test(await T()) && (await q1('select apertura_c from caja.jornadas')).apertura_c === 1550); await p.click('[data-act=fin]');

  // 4. movimientos
  ok('quien abrió queda anotando, sin volver a poner el PIN', /Anotando ahora: Israel/.test(await T()) && await p.locator('.borr').count() === 6);
  await cobro('20', 'Efectivo');
  await cobro('82,72', 'Tarjeta', ['Cliente sin datos para la factura', 'Almuerzo, familia francesa']);
  ok('hoja: el monto y Enter; la fila queda vacía y el cursor en la fila siguiente (en Efectivo: la tarjeta va al cierre)', await p.locator('#h-ent-0-tc').count() === 0 && await p.locator('#h-ent-0-det').count() === 0 && !(await p.isChecked('#h-ent-0-sinf')) && await p.evaluate(() => document.activeElement.id) === 'h-ent-0-ef');
  let r = (await db.query(`select m.tipo, m.monto_c, m.forma, m.facturado, m.motivo, m.detalle, pp.nombre por from caja.movimientos m join caja.personas pp on pp.id = m.por order by m.id`)).rows;
  ok('los dos cobros quedaron en la base (acepta coma decimal)', r.length === 2 && r[0].monto_c === 2000 && r[0].facturado === true && r[0].detalle === '' && r[0].motivo === null && r[1].monto_c === 8272 && r[1].facturado === false && r[1].detalle === 'Almuerzo, familia francesa' && r[0].por === 'Israel' && r[1].motivo === 'Cliente sin datos para la factura', r);
  await turno('Manuel', '22'); await p.fill('#h-sal-0-det', 'GAS'); await p.fill('#h-sal-0-monto', '12'); await p.check('#h-sal-0-recibo');
  await p.focus('#h-sal-0-monto'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await guardado('#h-sal-0-monto', 'P');
  ok('Enter dos veces seguidas: se guarda una sola vez', (await q1(`select count(*)::int n from caja.movimientos where tipo='pago'`)).n === 1);
  await pago('fundas', '1.50', 'no');
  r = (await db.query(`select m.concepto, m.detalle, m.recibo, pp.nombre por from caja.movimientos m join caja.personas pp on pp.id = m.por where m.tipo = 'pago' order by m.id`)).rows;
  ok('pagos en la base: lo escrito, la categoría adivinada, el recibo y quién anotó', r.length === 2 && r[0].concepto === 'Gas' && r[0].detalle === 'GAS' && r[0].recibo === true && r[1].concepto === 'Otro' && r[1].detalle === 'fundas' && r[1].recibo === false && r[1].por === 'Manuel', r);
  await p.click('[data-tipo=entrega]'); await pin('Manuel', '22'); await p.fill('#f-monto', '5'); await p.click('[data-act=okEntrega]'); await listo(); await p.click('[data-act=fin]');
  await p.locator('.mov:has-text("Entrega a Manuel") [data-tipo=anular]').click(); await pin('Manuel', '22'); await p.fill('#f-detalle', 'monto equivocado'); await p.click('[data-act=okAnular]'); await listo(); await p.click('[data-act=fin]');
  ok('la pantalla muestra los 5 movimientos, uno anulado', (await p.locator('#listaEntradas .mov, #listaSalidas .mov').count()) === 5 && /anuló Manuel: monto equivocado/.test(await T()) && /Entradas \$102\.72 Efectivo \$20\.00 Tarjeta \$82\.72/.test(await T()) && /Salidas \$13\.50 Pagos \$13\.50 Entregas a administración \$0\.00/.test(await T()) && /A cargo hoy: Israel/.test(await T()) && /Anotando ahora: Manuel/.test(await T()) && /Debería haber en el cajón \$22\.00/.test(await T()));
  ok('en la base la entrega sigue ahí, con su anulación aparte', (await q1(`select count(*)::int n from caja.movimientos`)).n === 5 && (await q1(`select count(*)::int n from caja.anulaciones`)).n === 1);
  // ingreso de administración: Manuel mete $3 al cajón
  await p.click('[data-tipo=aporte]'); await pin('Manuel', '22'); await p.fill('#f-monto', '3'); await p.click('[data-act=okAporte]'); await listo();
  ok('ingreso de administración guardado', /Ingreso guardado: \$3.00 que puso Manuel/.test(await T())); await p.click('[data-act=fin]');
  r = await q1(`select m.monto_c, pr.nombre puso, pp.nombre anoto from caja.movimientos m join caja.personas pr on pr.id = m.recibe join caja.personas pp on pp.id = m.por where m.tipo = 'aporte'`);
  ok('en la base: ingreso con quién lo puso', r && r.monto_c === 300 && r.puso === 'Manuel' && r.anoto === 'Manuel', r);
  ok('en pantalla: va en Entradas, no cuenta como venta por forma de pago y sube lo que debería haber', /Entradas \$105\.72 Efectivo \$20\.00 Tarjeta \$82\.72 Transferencia \$0\.00 De administración \$3\.00/.test(await T()) && /\+ De administración \$3\.00/.test(await T()) && /Debería haber en el cajón \$25\.00/.test(await T()), (await T()).slice(0, 600));

  // 5. sin internet: avisa y no pierde lo escrito
  await p.fill('#h-sal-0-det', 'gas'); await p.fill('#h-sal-0-monto', '7'); await p.check('#h-sal-0-recibo');
  sinRed = true; await p.press('#h-sal-0-monto', 'Enter'); await p.waitForTimeout(250);
  ok('sin internet: avisa, no dice "guardado", conserva lo escrito y marca la fila', /No hay conexión/.test(await T()) && /La fila sigue ahí/.test(await T()) && !/Guardado: gas/.test(await T()) && await p.inputValue('#h-sal-0-monto') === '7' && await p.inputValue('#h-sal-0-det') === 'gas' && await p.isChecked('#h-sal-0-recibo') && await p.locator('#listaSalidas .borr.mal').count() === 1 && (await q1(`select count(*)::int n from caja.movimientos where tipo='pago'`)).n === 2);
  sinRed = false; await p.press('#h-sal-0-monto', 'Enter'); await guardado('#h-sal-0-monto', 'P');
  ok('vuelve el internet: se guarda al reintentar', (await q1(`select count(*)::int n from caja.movimientos where tipo='pago'`)).n === 3);

  // 6. bloqueo por intentos
  await p.click('[data-act=turnoSalir]'); await p.click('.btn[data-tipo=turno]'); await p.click('[data-act=quien]:has-text("Manuel")');
  for (let i = 0; i < 5; i++) await teclas('00');
  await teclas('22');
  ok('5 PIN malos: bloqueado aunque después ponga el bueno', /Demasiados intentos/.test(await T())); await p.click('[data-act=fin]');
  await db.exec(`update caja.personas set bloqueado_hasta = null, intentos = 0`);
  ok('bloqueado: no queda nadie anotando', await p.locator('.borr').count() === 0 && await p.locator('.btn[data-tipo=turno]').count() === 1 && await p.locator('.hoja .empezar').count() === 2);
  // 6b. si a quien anota le cambian el PIN, la app deja de anotar con el viejo
  const h0 = await q1(`select pin_hash from caja.personas where nombre = 'Israel'`);
  await turno('Israel', '11'); await db.exec(`update caja.personas set pin_hash = 'otro' where nombre = 'Israel'`);
  await p.fill('#h-ent-0-ef', '9'); await p.press('#h-ent-0-ef', 'Enter'); await p.waitForSelector('[data-tipo=turno]');
  ok('PIN que ya no vale: no guarda, avisa y vuelve a pedirlo', /volver a poner el PIN/.test(await T()) && (await q1(`select count(*)::int n from caja.movimientos where monto_c = 900`)).n === 0 && await p.locator('.borr').count() === 0);
  await db.exec(`update caja.personas set pin_hash = '${h0.pin_hash}', intentos = 0, bloqueado_hasta = null where nombre = 'Israel'`);
  // 6c. lo que se escribió antes de perder el PIN sigue en su fila; y Enter en una fila vacía no dispara nada
  await turno('Israel', '11');
  ok('al volver a entrar, lo escrito sigue en su fila sin guardarse solo', await p.inputValue('#h-ent-0-ef') === '9' && await p.evaluate(() => document.activeElement.id) === 'h-ent-1-ef' && (await q1(`select count(*)::int n from caja.movimientos where monto_c = 900`)).n === 0);
  await p.press('#h-ent-0-ef', 'Escape'); const nAntes = (await q1(`select count(*)::int n from caja.movimientos`)).n;
  await p.press('#h-ent-0-ef', 'Enter'); await p.waitForTimeout(150);
  ok('Enter en una fila vacía no guarda ni abre el cierre', await p.locator('.borr').count() === 6 && await p.locator('[data-act=tecla],[data-act=okRevisar]').count() === 0 && (await q1(`select count(*)::int n from caja.movimientos`)).n === nAntes);
  // 6d. como en la hoja: cinco montos seguidos en la misma columna, solo número y Enter, sin esperar a que guarde
  await p.click('#h-ent-0-tr'); for (const v of ['1.11', '2.22', '3.33', '4.44', '5.55']) { await p.keyboard.type(v); await p.keyboard.press('Enter'); }
  await p.waitForFunction(() => document.querySelectorAll('#listaEntradas .mov').length === 8 && !document.querySelector('.borr.ocupada'));
  r = (await db.query(`select m.monto_c, m.forma, m.facturado, pp.nombre por from caja.movimientos m join caja.personas pp on pp.id = m.por where m.monto_c in (111,222,333,444,555) order by m.id`)).rows;
  ok('cinco Enter seguidos: se guardan los cinco, una vez cada uno y en el orden en que se escribieron', r.map(x => x.monto_c).join() === '111,222,333,444,555' && r.every(x => x.forma === 'Transferencia' && x.facturado && x.por === 'Israel') && await p.evaluate(() => document.activeElement.id) === 'h-ent-0-tr' && await p.inputValue('#h-ent-0-tr') === '', r);
  // 6e. una fila completa que se deja sin Enter (clic en otra lista) se guarda sola; y con una a medias no deja cerrar
  await p.fill('#h-ent-0-tr', '6.66'); await p.click('#h-sal-0-det'); await p.waitForFunction(() => document.querySelectorAll('#listaEntradas .mov').length === 9 && !document.querySelector('.borr.ocupada'));
  ok('fila completa sin Enter: se guarda sola al salir', (await q1(`select count(*)::int n from caja.movimientos where monto_c = 666 and forma = 'Transferencia'`)).n === 1);
  await p.fill('#h-sal-0-det', 'a medias'); await p.click('[data-tipo=cerrar]'); await p.waitForTimeout(150);
  ok('fila a medias: no deja cerrar y lo dice', /filas escritas sin guardar/.test(await T()) && await p.locator('[data-act=tecla],[data-act=okRevisar]').count() === 0);
  await p.press('#h-sal-0-det', 'Escape');
  ok('al borrar la fila a medias, el aviso se va', !/filas escritas sin guardar/.test(await T()));

  // 6f. marcar y desmarcar "Sin fact.": lo que se había escrito no viaja escondido en un cobro con factura
  await p.fill('#h-ent-0-tr', '7.77'); await p.check('#h-ent-0-sinf'); await p.fill('#h-ent-0-det', 'no debe guardarse'); await p.selectOption('#h-ent-0-mot', { label: 'Venta pequeña' }); await p.locator('#listaEntradas .borr .chk').first().click();
  await p.press('#h-ent-0-tr', 'Enter'); await guardado('#h-ent-0-tr', 'C');
  r = await q1(`select forma, facturado, motivo, detalle from caja.movimientos where monto_c = 777`);
  ok('desmarcado: queda con factura, sin detalle ni motivo', r && r.forma === 'Transferencia' && r.facturado === true && r.motivo === null && r.detalle === '', r);
  // 6g. los cobros con factura que ya tenían detalle (los de antes de este cambio) se siguen viendo
  await db.exec(`insert into caja.movimientos (jornada_id, tipo, monto_c, por, forma, facturado, detalle) select j.id, 'cobro', 888, 2, 'Transferencia', true, 'RESTAURANTE' from caja.jornadas j where cerrada_at is null`);
  await p.click('#tab-caja'); await p.waitForFunction(() => /RESTAURANTE/.test(document.querySelector('#listaEntradas').innerText));
  ok('los detalles anteriores no se pierden', await p.locator('#listaEntradas .mov:has-text("RESTAURANTE")').count() === 1);

  // 7. cierre. Esperado: 15.50 + 20 + 3 (ingreso de administración) - 12 - 1.50 - 7 = 18.00
  await p.click('[data-tipo=cerrar]'); await pin('Manuel', '22'); await p.waitForSelector('#den-1000');
  await p.fill('#den-1000', '1'); await p.fill('#den-500', '1'); await p.fill('#den-100', '3');
  await p.fill('#f-lote', '82.72'); await p.fill('#f-monto', '13'); await p.click('[data-act=okRevisar]');
  ok('revisar no cierra nada todavía', (await q1(`select cerrada_at from caja.jornadas order by id desc limit 1`)).cerrada_at === null);
  ok('al cerrar ve cuánto debería haber y que cuadra', /Debería haber \$18\.00/.test(await T()) && /Cuadra con lo anotado/.test(await T()));
  await p.click('[data-act=okCerrar]'); await cerrado();
  ok('cierra: quedan $5', /Quedan \$5.00/.test(await T())); await p.click('[data-act=fin]');
  r = await q1(`select cierre_c, lote_c, cierre_tardio, (select count(*)::int from caja.movimientos where al_cierre) ent from caja.jornadas`);
  ok('cierre en la base: conteo, lote y entrega al cerrar', r.cierre_c === 1800 && r.lote_c === 8272 && r.cierre_tardio === false && r.ent === 1, r);
  ok('caja cerrada: no hay botones para anotar', await p.locator('.borr,[data-tipo=turno],[data-tipo=anular]').count() === 0 && /Quedaron \$5.00/.test(await T()));

  // 8. día siguiente: abre con otra cantidad; administración lo ve
  await atrasar(); await p.reload(); await p.waitForSelector('[data-tipo=abrir]');
  await p.click('[data-tipo=abrir]'); await pin('Israel', '11'); await p.waitForSelector('#den-100'); await p.fill('#den-100', '4'); await p.click('[data-act=okConteo]'); await listo(); await p.click('[data-act=fin]');
  await contifico(await fechaJ('asc'), [
    { lineas: [['05_PLATOS', 'Trucha', 3500]], cobros: [['Efectivo', 3500]] }, { lineas: [['01_HOSPEDAJE', 'Habitación doble', 2000]], cobros: [['Efectivo', 2000]] },
    { lineas: [['15_SPA', 'Masaje', 4000], ['16_TIENDA', 'Chocolate', 1000]], cobros: [['Transferencia', 5000]] },
    { pos: false, lineas: [['AGENCIAS', 'Habitación grupo', 9000], ['AGENCIAS', 'Cena grupo', 6000]], cobros: [] }, { pos: false, lineas: [['ECUAGESA', 'Almuerzos', 77700]], cobros: [] },
    { lineas: [['15_SPA', 'Masaje', 4100]], tipo: 'NC' }], '1 day 4 hours 30 minutes');
  await contifico(await fechaJ('desc'), [{ lineas: [['15_SPA', 'Masaje', 31313]], cobros: [['Tarjeta', 31313]] }]);   // la de hoy, con la caja abierta
  await p.click('#tab-admin'); await p.click('[data-act=admEntrar]'); await teclas('9090'); await p.waitForSelector('ul.at');
  const A = await T();
  ok('admin: faltó $1 al abrir', /al abrir había \$4.00 y el día anterior quedaron \$5.00 \(faltan \$1.00\)/.test(A), A.slice(0, 400));
  ok('admin: Contífico tiene $35 en efectivo que nadie anotó', /Contífico tiene \$35.00 facturados en efectivo que no se anotaron/.test(A));
  ok('admin: áreas, con agencias aparte, la nota de crédito restada y el cliente aparte fuera de la suma', /Hospedaje \$20\.00 \$90\.00 Restaurante \$35\.00 \$60\.00 Spa −\$1\.00 \$0\.00 Tienda \$10\.00 \$0\.00 Total \$64\.00 \$150\.00/.test(await dia(1)) && !/777/.test(A), await dia(1));
  ok('admin: la caja abierta no muestra ninguna cifra de Contífico', /Aparece cuando la caja de este día esté cerrada/.test(await dia(0)) && !/313\.13/.test(A) && !/313\.13/.test(await p.evaluate(() => document.documentElement.outerHTML)));
  ok('admin: cobro sin factura pendiente', /1 cobro\(s\) sin factura por \$82.72/.test(A) && /Almuerzo, familia francesa/.test(A));
  ok('admin: pago sin recibo y anulación', /1 pago\(s\) sin recibo/.test(A) && /1 movimiento\(s\) anulado/.test(A));
  ok('admin: el efectivo anotado cuadra con lo contado (sin alerta de efectivo)', !/en efectivo frente a lo anotado/.test(A));
  ok('admin: Manuel recibió $13 y puso $3: neto $10', /Entregado a administración \$10\.00/.test(A) && /Manuel · recibió \$13\.00 · puso \$3\.00 \$10\.00/.test(A) && /Puso administración \$3\.00/.test(A), A.slice(A.indexOf('Entregado'), A.indexOf('Entregado') + 300));
  await p.screenshot({ path: 's4.png', fullPage: true });

  // 8b. correcciones: aprobar y deshacer contra la base de verdad
  if (process.env.SIN_CORRECCIONES) ok('sin la parte de correcciones en la base, Administración funciona igual y no muestra el botón', await p.locator('[data-act=revisar]').count() === 0 && await p.locator('.dia table').count() === 2);
  else {
    const fotoDb = async () => JSON.stringify((await db.query('select * from caja.movimientos order by id')).rows) + JSON.stringify((await db.query('select * from caja.jornadas order by id')).rows);
    const foto0 = await fotoDb();
    ok('corregir: el botón sale solo en el día cerrado', await p.locator('[data-act=revisar]').count() === 1 && await p.locator('.dia').nth(0).locator('[data-act=revisar]').count() === 0);
    await p.click('[data-act=revisar]'); await p.waitForSelector('[data-act=okCorregir]'); let C = await T();
    ok('corregir: con cobros sueltos de la misma forma no propone agregar a ciegas', await p.locator('[data-sug]').count() === 1 && /Agregar \$35\.00 por efectivo/.test(C) && /Lo que no coincide/.test(C) && !/Agregar \$50\.00/.test(C), C);
    ok('corregir: si no sobra en ninguna otra forma de pago, no avisa', await p.locator('#ojo-doble').count() === 0);
    await p.click('[data-sug="0"]'); C = await T(); ok('corregir: si toca efectivo, avisa cómo cambia la diferencia del cajón', /la diferencia del cajón pasa de \$0\.00 a −\$35\.00\. El conteo del cierre sigue igual/.test(C), C);
    await p.click('[data-sug="0"]'); ok('corregir: al desmarcar se va el aviso y no se puede aprobar', !/diferencia del cajón/.test(await T()) && await p.locator('[data-act=okCorregir]').isDisabled());
    const n0 = await p.locator('[data-act=ctAgregar]').count(); await p.locator('[data-act=ctAgregar]').first().click(); C = await T();
    ok('corregir: lo que se agrega a mano queda en la lista y no toca el cajón', /Aprobar 1 corrección/.test(C) && !/diferencia del cajón/.test(C) && await p.locator('[data-act=ctAgregar]').count() === n0 - 1, C);
    await p.click('[data-act=okCorregir]'); await teclas('1111'); await p.waitForFunction(() => /PIN incorrecto/.test(document.querySelector('#vista').innerText));
    ok('corregir: con otro PIN no guarda', (await q1('select count(*)::int n from caja.ajustes')).n === 0);
    await teclas('9090'); await p.waitForSelector('.ajs');
    r = await q1(`select a.tipo, a.monto_c, a.motivo, p.nombre from caja.ajustes a join caja.personas p on p.id = a.por`); ok('corregir: queda guardada con quién y por qué', r.tipo === 'agrega' && r.monto_c === 5000 && r.nombre === 'Francisco' && !!r.motivo, r);
    ok('corregir: el día cerrado y lo anotado siguen idénticos', await fotoDb() === foto0); ok('corregir: la tabla lo suma y dice lo anotado', /anotado \$/.test(await dia(1)), await dia(1));
    await p.click('[data-act=deshacer]'); await p.fill('#f-detalle', 'Era una prueba'); await p.click('[data-act=okDeshacer]'); await teclas('9090'); await p.waitForSelector('.ajs .nulo');
    ok('deshacer: vuelve a lo anotado', !/anotado \$\d/.test((await dia(1)).split('Correcciones')[0].split('Comparación con Contífico')[1]) && await fotoDb() === foto0, await dia(1));
  }

  // 9. un cajero no entra a administración ni llamando directo
  r = await p.evaluate(async () => (await fetch('/rest/v1/rpc/caja_admin', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: 'anon-key' }, body: JSON.stringify({ p_llave: localStorage.getItem('caja-llave'), p_persona: 2, p_pin: '11', p_desde: '2020-01-01', p_hasta: '2030-01-01' }) })).json());
  ok('un cajero no obtiene el resumen aunque llame directo al servidor', r.ok === false && r.codigo === 'rol', r);
  r = await p.evaluate(async () => (await fetch('/rest/v1/rpc/caja_estado', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: 'anon-key' }, body: JSON.stringify({ p_llave: 'otra' }) })).json());
  ok('sin la clave del local el servidor no entrega nada', r.ok === false && r.codigo === 'llave', r);

  // 10. se olvidaron de cerrar
  await p.click('#tab-caja'); await p.waitForSelector('[data-tipo=cerrar]');
  await atrasar(); await p.reload(); await p.waitForSelector('.pill.late');
  ok('caja de ayer sin cerrar: obliga a cerrar', /no se cerró/.test(await T()) && await p.locator('.borr,[data-tipo=turno]').count() === 0);
  await p.click('[data-tipo=cerrar]'); await pin('Israel', '11'); await p.waitForSelector('#den-100'); await p.fill('#den-100', '4');
  await p.click('[data-act=okRevisar]'); await p.click('[data-act=okCerrar]'); await p.waitForSelector('[data-act=abrirMismo]');
  await p.click('[data-act=abrirMismo]'); await p.waitForFunction(() => /Caja de hoy abierta/.test(document.querySelector('#vista').innerText)); await p.click('[data-act=fin]');
  r = (await db.query(`select cierre_tardio, lote_c, apertura_c, quedo_antes_c from caja.jornadas order by fecha`)).rows;
  ok('cierre tardío marcado y la de hoy abierta con el mismo conteo', r.length === 3 && r[1].cierre_tardio === true && r[1].lote_c === null && r[2].apertura_c === 400 && r[2].quedo_antes_c === 400 && /Caja abierta/.test(await T()), r);

  // 11. otra pantalla abierta se entera sola
  const p2 = await ctx.newPage(); await p2.goto('https://caja.test/'); await p2.waitForSelector('[data-tipo=cerrar]');
  ok('un segundo equipo ya autorizado en este navegador ve la misma caja', /Caja abierta/.test((await p2.locator('#vista').innerText())));
  await p2.setViewportSize({ width: 390, height: 800 }); await p2.reload(); await p2.waitForSelector('[data-tipo=cerrar]');
  ok('en celular no hay scroll horizontal', await p2.evaluate(() => document.documentElement.scrollWidth) <= 390);

  // 12. el caso real: hoy se cobra el hospedaje con tarjeta ($846.56) y la factura sale mañana con los consumos
  await p.bringToFront(); await p.reload(); await p.waitForSelector('[data-tipo=cerrar]');
  await turno('Israel', '11'); await cobro('846.56', 'Tarjeta', ['Huésped hospedado, se factura al salir', 'Hospedaje familia, hab. 4']);
  ok('hospedaje: entra hoy como tarjeta y queda en pendientes', /Tarjeta \$846\.56/.test(await T()) && /Pendientes de facturar \$929\.28/.test(await T()));
  await p.click('[data-tipo=cerrar]'); await pin('Israel', '11'); await p.waitForSelector('#den-100'); await p.fill('#den-100', '4');
  await p.fill('#f-lote', '846.56'); await p.click('[data-act=okRevisar]'); await p.click('[data-act=okCerrar]'); await cerrado(); await p.click('[data-act=fin]');
  await atrasar(); await p.reload(); await p.waitForSelector('[data-tipo=abrir]');
  ok('al día siguiente, antes de abrir, el pendiente está a la vista', /Hospedaje familia, hab\. 4/.test(await T()));
  await p.click('[data-tipo=abrir]'); await pin('Israel', '11'); await p.waitForSelector('#den-100'); await p.fill('#den-100', '4'); await p.click('[data-act=okConteo]'); await listo(); await p.click('[data-act=fin]');
  // Contífico tiene la factura única de hoy: 846.56 + 123.50, todo con tarjeta
  await contifico(await fechaJ('desc'), [{ lineas: [['01_HOSPEDAJE', 'Habitación', 84656], ['05_PLATOS', 'Cena', 12350]], cobros: [['Tarjeta', 97006]] }]);
  const entrarAdmin = async () => { await p.click('#tab-admin'); await p.click('[data-act=admEntrar]'); await teclas('9090'); await p.waitForSelector('ul.at'); return T(); };
  let A2 = await entrarAdmin();
  ok('con la caja abierta, administración no ve la diferencia con Contífico', !/Contífico tiene \$846\.56/.test(A2) && !/970\.06/.test(A2) && /Aparece cuando la caja de este día esté cerrada/.test(await dia(0)));
  ok('el servidor sí la tenía: la pantalla la retiene', (await q1(`select tarjeta_c from caja.contifico_dia where fecha = caja._hoy()`)).tarjeta_c === 97006);
  // se cierra: esa misma noche todavía no hay comparación; sale con la carga de la madrugada
  await p.click('#tab-caja'); await p.waitForSelector('[data-tipo=cerrar]');
  ok('la pantalla del cajero no trae nada de la comparación', !/970\.06|Comparación con Contífico|falta anotar/.test(await T()));
  await p.click('[data-tipo=cerrar]'); await pin('Israel', '11'); await p.waitForSelector('#den-100'); ok('ni mientras cuenta', !/Contífico/.test((await T()).split('Pendientes de facturar')[0]));
  await p.fill('#den-100', '4');
  await p.fill('#f-lote', '123.50'); await p.click('[data-act=okRevisar]'); ok('ni en el resumen del cierre', !/Contífico|970\.06/.test(await T())); await p.click('[data-act=okCerrar]'); await cerrado(); ok('ni al terminar', !/Contífico|970\.06/.test(await T())); await p.click('[data-act=fin]');
  A2 = await entrarAdmin();
  ok('recién cerrada: avisa cuándo llega, sin adelantar diferencias', /Los datos llegan a las 4:30 de la madrugada/.test(await dia(0)) && !/Contífico tiene \$846\.56/.test(A2), await dia(0));
  const cargado = c => db.query(`update caja.contifico_dia set cargado_at = (fecha + $1::interval) at time zone 'America/Guayaquil' where fecha = caja._hoy()`, [c]);
  await cargado('1 day 4 hours 30 minutes'); await p.click('[data-act=admRecargar]'); await p.waitForFunction(() => document.querySelector('.dia').querySelector('table')); A2 = await T();
  ok('si nadie marca la factura, administración ve los $846.56 facturados de más', /Contífico tiene \$846\.56 más en tarjeta que el lote/.test(A2) && /Tarjeta \$123\.50 \$970\.06 −\$846\.56 facturado de más/.test(await dia(0)), await dia(0));
  await p.click('#tab-caja'); await p.waitForSelector('#pendientes');
  await p.locator('#pendientes .mov:has-text("Hospedaje familia") [data-tipo=facturado]').click(); await pin('Israel', '11'); await p.fill('#f-detalle', '001-002-6500'); await p.click('[data-act=okFacturado]'); await listo(); await p.click('[data-act=fin]');
  r = (await db.query(`select f.nota, f.fecha = caja._hoy() hoy, m.monto_c from caja.facturaciones f join caja.movimientos m on m.id = f.mov_id`)).rows;
  ok('queda marcado en la base con el número de factura y la fecha de hoy', r.length === 1 && r[0].monto_c === 84656 && r[0].nota === '001-002-6500' && r[0].hoy === true, r);
  ok('sale de pendientes; el cobro no se anotó dos veces', /Pendientes de facturar \$82\.72/.test(await T()) && /Entradas \$123\.50 Efectivo \$0\.00 Tarjeta \$123\.50/.test(await T()) && (await q1(`select count(*)::int n from caja.movimientos where monto_c = 84656`)).n === 1);
  A2 = await entrarAdmin();
  ok('y administración ya no ve diferencia con Contífico por ese cobro', !/846\.56/.test(A2.split('Entregado a administración')[0]), A2.slice(0, 500));
  await p.screenshot({ path: 's5.png', fullPage: true });

  ok('la tabla queda en cero y da lo mismo que calcula el servidor', /Tarjeta \$970\.06 lote \$123\.50 \$970\.06 \$0\.00 cuadra/.test(await dia(0)), await dia(0));
  r = await p.evaluate(async () => (await fetch('/rest/v1/rpc/caja_contifico', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: 'anon-key' }, body: JSON.stringify({ p_llave: localStorage.getItem('caja-llave'), p_persona: 2, p_pin: '11', p_desde: '2026-12-01', p_hasta: '2026-12-31' }) })).json());
  ok('un cajero no obtiene lo de Contífico aunque llame directo al servidor', r.ok === false && r.codigo === 'rol', r);
  await db.exec(`alter function public.caja_contifico(text, integer, text, date, date) rename to caja_contifico_no`);
  await p.click('[data-act=admRecargar]'); await p.waitForFunction(() => /No se pudo leer/.test(document.querySelector('#vista').innerText)); A2 = await T();
  ok('si Contífico falla, el resto de Administración sigue', /Entregado a administración/.test(A2) && /Contado al cierre/.test(A2) && await p.locator('.dia table').count() === 0);
  await db.exec(`alter function public.caja_contifico_no(text, integer, text, date, date) rename to caja_contifico`);
  await p.click('#tab-caja');

  // 13. lo que falta un día se factura con fecha del siguiente: se cobran $383.40 con tarjeta en dos lotes, se facturan $300.00, y los $83.40 que faltaban salen al otro día
  const cierraDia = async lotes => { await p.click('[data-tipo=cerrar]'); await pin('Israel', '11'); await p.waitForSelector('#den-100'); await p.fill('#den-100', '4'); await p.fill('#f-lote', lotes[0]); for (let i = 1; i < lotes.length; i++) { await p.click('[data-act=loteMas]'); await p.fill('#f-lote' + i, lotes[i]); } await p.click('[data-act=okRevisar]'); await p.click('[data-act=okCerrar]'); await cerrado(); await p.click('[data-act=fin]'); };
  const abreDia = async () => { await atrasar(); await db.exec(`alter table caja.facturaciones disable trigger user; update caja.facturaciones set fecha = fecha - 1; alter table caja.facturaciones enable trigger user;`);   // lo ya facturado se va atrás con su día
    await p.reload(); await p.waitForSelector('[data-tipo=abrir]'); await p.click('[data-tipo=abrir]'); await pin('Israel', '11'); await p.waitForSelector('#den-100'); await p.fill('#den-100', '4'); await p.click('[data-act=okConteo]'); await listo(); await p.click('[data-act=fin]'); };
  await db.exec(`delete from caja.contifico_doc; delete from caja.contifico_dia`);
  await abreDia(); await cierraDia(['300', '83,40']);
  ok('dos lotes: la base guarda la suma', (await q1(`select lote_c from caja.jornadas order by fecha desc limit 1`)).lote_c === 38340);
  await abreDia(); await cierraDia(['50']);
  const [f31, f1] = (await db.query(`select fecha::text f from caja.jornadas order by fecha desc limit 2`)).rows.map(x => x.f).reverse(), noche = '1 day 4 hours 30 minutes';
  const cena = { lineas: [['05_PLATOS', 'Cena', 30000]], cobros: [['Tarjeta', 30000]] };
  await contifico(f31, [cena, { lineas: [['05_PLATOS', 'Almuerzo', 2000]], cobros: [['Transferencia', 2000]] }], noche); A2 = await entrarAdmin();
  ok('primer día: si Contífico tiene de más en otra forma de pago, lo dice y no lo da por no facturado', /faltan \$83\.40 por facturar en tarjeta\. Ese día Contífico tiene \$20\.00 más en transferencia que la caja: revisa si se facturó con otra forma de pago/.test(A2) && /Es un monto por revisar/.test(A2), A2.slice(0, 900));
  await db.exec(`delete from caja.contifico_doc; delete from caja.contifico_dia`); await contifico(f31, [cena], noche); await p.click('#tab-caja'); A2 = await entrarAdmin(); ok('primer día: sin nada de más en otra forma, no lo menciona', /faltan \$83\.40 por facturar en tarjeta\. (?!Ese día)/.test(A2), A2.slice(0, 900));
  ok('primer día: con el lote dice cuánto falta facturar; sin la factura no propone nada', /Tarjeta \$383\.40 \$300\.00 \$83\.40 falta facturar/.test(await dia(1)) && await p.locator('[data-act=cruce]').count() === 0, await dia(1));
  await contifico(f1, [{ lineas: [['05_PLATOS', 'Desayuno', 5000]], cobros: [['Tarjeta', 5000]] }, { lineas: [['01_HOSPEDAJE', 'Habitación', 8340]], cobros: [['Tarjeta', 8340]] }], noche);
  await p.click('[data-act=admRecargar]'); await p.waitForFunction(() => document.querySelectorAll('.dia')[0].querySelector('table'));
  ok('segundo día: sin confirmar sale como sobrante', /Tarjeta \$50\.00 \$133\.40 −\$83\.40 facturado de más/.test(await dia(0)), await dia(0));
  if (process.env.SIN_CORRECCIONES) ok('sin correcciones en la base no propone la factura de otro día', await p.locator('[data-act=cruce]').count() === 0);
  else {
    const foto = async () => JSON.stringify((await db.query('select * from caja.movimientos order by id')).rows) + JSON.stringify((await db.query('select * from caja.jornadas order by id')).rows) + JSON.stringify((await db.query('select * from caja.contifico_cobro order by 1,2,3')).rows), antes = await foto();
    ok('segundo día: propone la factura del mismo monto', await p.locator('.dia').nth(1).locator('[data-act=cruce]').count() === 1 && /ese mismo monto/.test(await dia(1)), await dia(1));
    const nA = (await q1('select count(*)::int n from caja.ajustes')).n;
    await p.click('[data-act=cruce]'); await p.click('[data-act=okCorregir]'); await teclas('1111'); await p.waitForFunction(() => /PIN incorrecto/.test(document.querySelector('#vista').innerText)); ok('con otro PIN no guarda', (await q1('select count(*)::int n from caja.ajustes')).n === nA);
    await teclas('9090'); await p.waitForSelector('ul.at'); r = await q1('select a.tipo, a.forma, a.monto_c, a.motivo, j.fecha::text f from caja.ajustes a join caja.jornadas j on j.id = a.jornada_id order by a.id desc limit 1');
    ok('confirmado: queda en la base con el día del consumo, sin cambiar funciones ni tablas', r.tipo === 'agrega' && r.forma === 'Tarjeta' && r.monto_c === 8340 && r.f === f1 && r.motivo === `Consumo del ${f31}, facturado este día.`, r);
    ok('confirmado: el primer día queda facturado y el segundo no lo cuenta como sobrante', /Tarjeta \$300\.00 lote \$383\.40 \$300\.00 \$0\.00 cuadra/.test(await dia(1)) && /se facturaron el/.test(await dia(1)) && /Tarjeta \$133\.40 lote \$50\.00 \$133\.40 \$0\.00 cuadra/.test(await dia(0)) && !/83\.40/.test(await p.locator('ul.at').innerText()), await dia(1) + ' ## ' + await dia(0));
    ok('confirmado: cajero, cierres y Contífico siguen idénticos', await foto() === antes);
    await p.locator('.dia').nth(0).locator('[data-act=revisar]').click(); await p.waitForSelector('[data-act=okCorregir]'); ok('en la revisión del segundo día la tarjeta ya cuadra y no propone tocarla', /Tarjeta \$0\.00 \$0\.00/.test(await T()) && await p.locator('[data-sug]').count() === 0 && /La tarjeta sale del lote y no se corrige/.test(await T()), await T()); await p.click('[data-act=fin]');
  }
  await p.click('#tab-caja');

  ok('la app nunca tocó las tablas: solo llamó funciones caja_*', llamadas.every(f => /^caja_(estado|crear_llave|verificar|crear_pin|abrir|mov|anular|facturado|cerrar|admin|contifico|correcciones|revision|corregir|deshacer)$/.test(f)), [...new Set(llamadas)]);
  console.log(errs.length ? errs.join('\n') : 'sin errores de consola'); console.log(`${n - bad} de ${n} pasan`);
  await b.close(); process.exit(bad || errs.length ? 1 : 0);
})().catch(e => { console.error('ERROR', e); process.exit(2); });
