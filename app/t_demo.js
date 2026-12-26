// Pruebas de la app en modo demostración (sin servidor).
const { chromium } = require('playwright'); const fs=require('fs');
(async()=>{

  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:900,height:1000}}); await ctx.route(/fonts\.g/,r=>r.abort());
  const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push('PAGEERR '+e.message)); p.on('console',m=>{if(m.type()==='error'&&!/ERR_FAILED|net::/.test(m.text()))errs.push('CONSOLE '+m.text())});
  await p.goto('file://'+process.cwd()+'/index.html'); await p.waitForSelector('[data-tipo=cerrar]');
  const T=async()=> (await p.locator('#vista').innerText()).replace(/\s+/g,' ');
  let n=0, bad=0; const ok=(t,c)=>{n++; if(!c)bad++; console.log((c?'OK   ':'FALLA')+' '+t)};
  const pin=async(quien,d='12')=>{ if(await p.locator('[data-act=quienotra]').count() && !(await T()).includes(quien+', escribe tu PIN')) await p.click('[data-act=quienotra]'); if(await p.locator('[data-act=quien]').count()) await p.click(`[data-act=quien]:has-text("${quien}")`); for(const k of d) await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForTimeout(60);};
  const guardado=(campo,l)=>p.waitForFunction(([campo,l])=>document.querySelector(campo).value===''&&/Guardado/.test(document.querySelector('#q-ok'+l).textContent),[campo,l]);
  const foco=()=>p.evaluate(()=>document.activeElement.id);
  const chip=(g,t)=>p.click(`[data-grupo=${g}] .chip:has-text("${t}")`);
  ok('estado inicial: abierta, con barra de prototipo', /Caja abierta/.test(await T()) && await p.locator('#demoBar').isVisible());
  ok('se ve quién está a cargo hoy', /A cargo hoy: Israel/.test(await T()));
  const LE=async()=>(await p.locator('#listaEntradas').innerText()).replace(/\s+/g,' '), LS=async()=>(await p.locator('#listaSalidas').innerText()).replace(/\s+/g,' ');
  ok('lista de entradas con total y por forma de pago', /Entradas \$233\.00 Efectivo \$185\.00 Tarjeta \$48\.00 Transferencia \$0\.00/.test(await LE()));
  ok('lista de salidas con pagos y entregas', /Salidas \$182\.00 Pagos \$32\.00 Entregas a administración \$150\.00/.test(await LS()));
  const CJ=async()=>(await p.locator('#cajon').innerText()).replace(/\s+/g,' ');
  ok('muestra cuánto debería haber en el cajón', /Se abrió con \$19\.00 \+ Efectivo que entró \$185\.00 − Pagos \$32\.00 − Entregas \$150\.00 Debería haber en el cajón \$22\.00/.test(await CJ()), await CJ());
  // empezar a anotar: PIN una sola vez
  ok('sin PIN no hay filas para anotar', await p.locator('.rapida').count()===0 && /Empezar a anotar/.test(await T()));
  await p.click('[data-tipo=turno]'); await p.click('[data-act=quien]:has-text("Israel")'); for(const k of '99') await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForTimeout(60);
  ok('el PIN de caja es de 2 números', await p.locator('#pinDots i').count()===2);
  ok('PIN malo rechazado', /PIN incorrecto/.test(await T()));
  for(const k of '12') await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForSelector('#q-monto');
  ok('con el PIN una vez aparecen las dos filas para anotar', /Anotando ahora: Israel/.test(await T()) && await p.locator('.rapida').count()===2 && await foco()==='q-monto');
  // entrada con factura: monto y un toque
  await p.click('[data-act=qCobro][data-forma=Efectivo]'); ok('entrada sin monto bloquea', /Escribe cuánto entró/.test(await LE()));
  await p.fill('#q-que','borrador'); await p.fill('#q-monto','35,50'); await p.click('[data-act=qCobro][data-forma=Efectivo]'); await guardado('#q-monto','C');
  ok('entrada guardada con un dato y un toque, sin pedir PIN', /Guardado: \$35\.50 en efectivo\./.test(await LE()) && /Entradas \$268\.50 Efectivo \$220\.50/.test(await LE()) && await p.locator('#listaEntradas .mov.nueva').count()===1);
  ok('el efectivo que entra sube lo que debería haber', /Debería haber en el cajón \$57\.50/.test(await CJ()));
  ok('en cascada: lo primero arriba, lo nuevo al final, y la fila para anotar debajo de la lista', (await p.locator('#listaEntradas .mov').first().innerText()).startsWith('08:45') && /35\.50/.test(await p.locator('#listaEntradas .mov').last().innerText()) && await p.locator('#listaEntradas .mov').last().evaluate(e=>e.classList.contains('nueva')) && await p.locator('#listaEntradas .filas + form.rapida').count()===1);
  ok('la fila queda vacía y con el cursor listo', await p.inputValue('#q-monto')==='' && await foco()==='q-monto');
  ok('lo que se estaba escribiendo en la otra lista no se pierde', await p.inputValue('#q-que')==='borrador'); await p.fill('#q-que','');
  await p.fill('#q-monto','7'); await p.press('#q-monto','Enter');
  ok('Enter pasa a Efectivo sin guardar ni abrir otra pantalla', await p.evaluate(()=>document.activeElement.dataset.forma)==='Efectivo' && /Entradas \$268\.50/.test(await LE()) && await p.locator('.rapida').count()===2); await p.fill('#q-monto','');
  // entrada sin factura
  ok('con factura no pide motivo', await p.locator('#q-sinfBloque').isHidden());
  await p.fill('#q-monto','82.72'); await p.check('#q-sinf');
  ok('sin factura sí pide motivo', await p.locator('#q-sinfBloque').isVisible());
  await p.click('[data-act=qCobro][data-forma=Tarjeta]'); ok('sin motivo bloquea', /por qué no hay factura/.test(await LE()));
  ok('el monto no se pierde', await p.inputValue('#q-monto')==='82.72');
  await p.selectOption('#q-motivo',{label:'Cliente sin datos para la factura'}); await p.click('[data-act=qCobro][data-forma=Tarjeta]'); ok('sin detalle bloquea', /qué se cobró y a quién/.test(await LE()));
  await p.fill('#q-det','Almuerzo, familia francesa'); await p.click('[data-act=qCobro][data-forma=Tarjeta]'); await guardado('#q-monto','C');
  ok('entrada sin factura guardada', /pendiente de facturar/.test(await LE()) && !(await p.isChecked('#q-sinf')) && await p.locator('#q-sinfBloque').isHidden());
  ok('aparece en Entradas, marcado Sin factura, y el total sube', /Sin factura/.test(await LE()) && /Entradas \$351\.22/.test(await LE()) && /Tarjeta \$130\.72/.test(await LE()));
  // pendientes de facturar: marcar "ya se facturó"
  const PE=async()=>(await p.locator('#pendientes').innerText()).replace(/\s+/g,' ');
  ok('lista de pendientes de facturar (2 de ayer + 1 de hoy)', /Pendientes de facturar \$265\.72/.test(await PE()) && await p.locator('#pendientes .mov').count()===3);
  await p.locator('#pendientes .mov:has-text("familia francesa") [data-tipo=facturado]').click(); await pin('Israel');
  ok('pide confirmar y explica que no anota plata', /no anota plata nueva/.test(await T()) && /\$82\.72/.test(await T()));
  await p.fill('#f-detalle','001-002-6500'); await p.click('[data-act=okFacturado]'); await p.waitForSelector('.aviso.ok'); await p.click('[data-act=fin]');
  ok('sale de pendientes y el total de entradas no cambia', /Pendientes de facturar \$183\.00/.test(await PE()) && /Entradas \$351\.22/.test(await LE()) && /Facturado después/.test(await LE()));
  // salida: qué, cuánto y un toque
  await p.click('[data-act=qPago][data-recibo=si]'); ok('salida sin descripción bloquea', /qué se pagó/.test(await LS()));
  await p.fill('#q-que','Pollos Don Luis'); await p.click('[data-act=qPago][data-recibo=si]'); ok('salida sin monto bloquea', /cuánto se pagó/.test(await LS()) && await p.inputValue('#q-que')==='Pollos Don Luis');
  await p.fill('#q-pmonto','45.50'); await p.click('[data-act=qPago][data-recibo=si]'); await guardado('#q-pmonto','P');
  ok('salida guardada', /Guardado: Pollos Don Luis, \$45\.50, con recibo\./.test(await LS()) && await foco()==='q-que');
  ok('aparece en Salidas con su categoría y el total sube', /Pollos Don Luis/.test(await LS()) && /insumos de cocina · con recibo/.test(await LS()) && /Salidas \$227\.50 Pagos \$77\.50/.test(await LS()));
  ok('un pago baja lo que debería haber; la tarjeta no lo cambia', /Debería haber en el cajón \$12\.00/.test(await CJ()));
  ok('categoría adivinada por lo escrito', JSON.stringify(await p.evaluate(()=>['GAS','carrera Paúl','adelanto Elsa','lavandería María','colas','algo raro'].map(conceptoDe)))===JSON.stringify(['Gas','Carrera o transporte','Adelanto a trabajador','Mantenimiento','Colas y bebidas','Otro']));
  // entrega y anular
  await p.click('[data-tipo=entrega]'); await pin('Manuel'); await p.fill('#f-monto','100'); await p.click('[data-act=okEntrega]'); await p.waitForSelector('.aviso.ok');
  ok('entrega guardada', /Entrega guardada: \$100.00 para Manuel/.test(await T())); await p.click('[data-act=fin]');
  ok('la entrega pide su propio PIN y sigue anotando quien estaba', /Entrega Manuel/.test(await LS()) && /Anotando ahora: Israel/.test(await T()));
  await p.locator('.mov:has-text("$100.00") [data-tipo=anular]').click(); await pin('Anselmo'); await p.click('[data-act=okAnular]'); ok('anular sin motivo bloquea', /por qué se anula/.test(await T()));
  await p.fill('#f-detalle','monto equivocado'); await p.click('[data-act=okAnular]'); await p.waitForSelector('.aviso.ok'); await p.click('[data-act=fin]');
  ok('anulado visible con quién y por qué, y no suma', /anuló Anselmo: monto equivocado/.test(await LS()) && /Entregas a administración \$150\.00/.test(await LS()));
  // ingreso de administración: entra al cajón y no es venta
  await p.click('[data-tipo=aporte]'); await pin('Manuel'); await p.click('[data-act=okAporte]'); ok('ingreso sin monto bloquea', /cuánto entra al cajón/.test(await T()));
  await p.fill('#f-monto','10'); await chip('recibe','Juan'); await p.click('[data-act=okAporte]'); await p.waitForSelector('.aviso.ok');
  ok('ingreso guardado con quién lo puso', /Ingreso guardado: \$10.00 que puso Juan/.test(await T())); await p.click('[data-act=fin]');
  ok('sale en Entradas como ingreso, aparte de las ventas', /De administración \$10\.00/.test(await LE()) && /Puso Juan/.test(await LE()) && /Ingreso Manuel/.test(await LE()) && !/Puso Juan/.test(await LS()));
  ok('sube lo que debería haber en el cajón y se ve de dónde', /\+ De administración \$10\.00/.test(await CJ()) && /Debería haber en el cajón \$22\.00/.test(await CJ()), await CJ());
  await p.screenshot({path:'s1.png',fullPage:true});
  await p.click('[data-act=turnoSalir]'); ok('cambiar de persona quita las filas hasta el siguiente PIN', await p.locator('.rapida').count()===0 && /Empezar a anotar/.test(await T()));
  // cierre
  await p.click('[data-tipo=cerrar]'); await pin('Manuel');
  await p.fill('#den-10000','1'); await p.fill('#den-2000','2'); await p.click('[data-act=den][data-v="100"][data-s="1"]'); await p.click('[data-act=den][data-v="25"][data-s="1"]');
  ok('total conteo 141.25', (await p.locator('#totConteo').innerText())==='$141.25');
  await p.fill('#den-5','1.5'); await p.click('[data-act=okConteo]'); ok('cantidad con decimales bloquea', /no es válida/.test(await T())); await p.fill('#den-5','');
  await p.click('[data-act=okConteo]'); await p.click('[data-act=okLote]'); ok('lote vacío bloquea', /Escribe el total del lote/.test(await T()));
  await p.fill('#f-lote','130.72'); await p.click('[data-act=okLote]');
  await p.fill('#f-monto','500'); await p.click('[data-act=okRetiro]'); ok('retiro mayor bloquea', /No puedes sacar más/.test(await T()));
  await p.fill('#f-monto','120'); await chip('recibe','Francisco'); await p.click('[data-act=okRetiro]');
  ok('resumen con quién recibe', /Queda para mañana \$21.25/.test(await T()) && /\$120\.00 · Francisco/.test(await T()));
  ok('al cerrar ve la diferencia contra lo anotado', /Debería haber \$22\.00/.test(await T()) && /Sobran \$119\.25 frente a lo anotado/.test(await T())); await p.click('[data-act=okCerrar]'); await p.waitForSelector('.aviso.ok');
  ok('cerrada', /Caja cerrada. Quedan \$21.25/.test(await T())); await p.click('[data-act=fin]');
  ok('cerrada hoy: sin botones para anotar ni anular', /Quedaron \$21.25/.test(await T()) && await p.locator('[data-tipo=anular],.rapida,[data-tipo=turno]').count()===0);
  // día siguiente
  await p.click('[data-act=demoDia]'); await p.waitForSelector('[data-tipo=abrir]');
  await p.click('[data-tipo=abrir]'); await pin('Israel'); await p.fill('#den-2000','1'); await p.click('[data-act=okConteo]'); await p.waitForSelector('.aviso.ok');
  ok('abierta con 20', /Caja abierta con \$20.00/.test(await T())); await p.click('[data-act=fin]');
  ok('quien abre queda anotando sin volver a poner el PIN', /Anotando ahora: Israel/.test(await T()) && await p.locator('.rapida').count()===2);
  // administración
  await p.click('#tab-admin'); ok('administración pide PIN', /Entra con tu PIN/.test(await T()));
  await p.click('[data-act=admEntrar]'); ok('solo ofrece a quien es administración', /Francisco, escribe tu PIN/.test(await T()));
  for(const k of '1234') await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForSelector('ul.at');
  const A=await T();
  ok('admin: diferencia de apertura', /al abrir había \$20.00 y el día anterior quedaron \$21.25 \(faltan \$1.25\)/.test(A));
  ok('admin: lote contra tarjeta anotada (ejemplo sembrado)', /el lote Datafast tiene \$80.26 más que los cobros con tarjeta anotados/.test(A));
  ok('admin: sobrante de efectivo (ejemplo sembrado)', /sobran \$19.50 en efectivo frente a lo anotado/.test(A));
  ok('admin: pendientes de facturar por día; el que ya se marcó no sale', /2 cobro\(s\) sin factura por \$183.00/.test(A) && /Pendientes de facturar/.test(A) && !/Almuerzo, familia francesa/.test(A));
  ok('admin: entregas por persona', /Entregado a administración/.test(A) && /Francisco \$120.00/.test(A));
  ok('admin: quien puso plata sale en neto (recibió menos puso)', /Juan · recibió \$0\.00 · puso \$10\.00 −\$10\.00/.test(A) && /Puso administración \$10\.00/.test(A), A.slice(A.indexOf('Entregado'),A.indexOf('Entregado')+300));
  ok('admin: gestión de PIN', /PIN de cada persona/.test(A) && await p.locator('[data-act=pinEdit]').count()===10);
  await p.screenshot({path:'s2.png',fullPage:true});
  await p.click('#tab-caja'); await p.click('#tab-admin'); ok('al salir de administración vuelve a pedir PIN', /Entra con tu PIN/.test(await T()));
  // jornada sin cerrar
  await p.click('#tab-caja'); await p.click('[data-act=demoDia]'); await p.waitForSelector('.pill.late'); ok('atrasada', /no se cerró/.test(await T()));
  await p.click('[data-tipo=cerrar]'); await pin('Anselmo'); await p.fill('#den-1000','3'); await p.click('[data-act=okConteo]');
  await p.click('[data-act=okLote]'); await p.click('[data-act=okRetiro]'); await p.click('[data-act=okCerrar]'); await p.waitForSelector('[data-act=abrirMismo]');
  ok('ofrece abrir hoy', /Abrir la caja de hoy con \$30.00/.test(await T())); await p.click('[data-act=abrirMismo]'); await p.waitForSelector('.aviso.ok'); await p.click('[data-act=fin]');
  ok('hoy abierta por Anselmo', /A cargo hoy: Anselmo/.test(await T()));
  await p.reload(); await p.waitForSelector('.pill'); ok('recarga conserva estado y vuelve a pedir el PIN para anotar', /A cargo hoy: Anselmo/.test(await T()) && await p.locator('.rapida').count()===0);
  // móvil
  const m=await ctx.newPage(); await m.setViewportSize({width:390,height:800}); await m.goto('file://'+process.cwd()+'/index.html'); await m.waitForSelector('[data-tipo=cerrar]');
  ok('móvil sin scroll horizontal', await m.evaluate(()=>document.documentElement.scrollWidth)<=390);
  await m.click('[data-tipo=turno]'); await m.click('[data-act=quien]:has-text("Manuel")'); for(const k of '12') await m.click(`[data-act=tecla][data-k="${k}"]`); await m.waitForSelector('#q-monto');
  for(let i=1;i<=14;i++){ await m.fill('#q-monto',String(i)); await m.click('[data-act=qCobro][data-forma=Efectivo]'); await m.waitForFunction(n=>document.querySelectorAll('#listaEntradas .mov').length===n&&document.querySelector('#q-monto').value==='',i); }
  ok('lista larga: se queda mostrando lo último y la fila para anotar sigue a la vista', await m.evaluate(()=>{const f=document.querySelector('#listaEntradas .filas'), u=[...f.querySelectorAll('.mov')].pop().getBoundingClientRect(), c=f.getBoundingClientRect(), q=document.querySelector('#q-monto').getBoundingClientRect(); return f.scrollHeight>f.clientHeight+20 && f.scrollTop+f.clientHeight>=f.scrollHeight-2 && u.bottom<=c.bottom+1 && q.top>=0 && q.bottom<=innerHeight;}));
  await m.screenshot({path:'s6.png'});
  ok('móvil con las filas para anotar, sin scroll horizontal', await m.evaluate(()=>document.documentElement.scrollWidth)<=390); await m.screenshot({path:'s3.png',fullPage:true});
  console.log(errs.length?errs.join('\n'):'sin errores de consola'); console.log(`${n-bad} de ${n} pasan`); await b.close(); process.exit(bad||errs.length?1:0);
})().catch(e=>{console.error('ERROR',e);process.exit(2)});
