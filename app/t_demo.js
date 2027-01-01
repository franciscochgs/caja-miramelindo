// Pruebas de la app en modo demostración (sin servidor).
const { chromium } = require('playwright'); const fs=require('fs');
(async()=>{

  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:900,height:1000}}); await ctx.route(/fonts\.g/,r=>r.abort());
  const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push('PAGEERR '+e.message)); p.on('console',m=>{if(m.type()==='error'&&!/ERR_FAILED|net::/.test(m.text()))errs.push('CONSOLE '+m.text())});
  await p.goto('file://'+process.cwd()+'/index.html'); await p.waitForSelector('[data-tipo=cerrar]');
  const T=async()=> (await p.locator('#vista').innerText()).replace(/\s+/g,' ');
  let n=0, bad=0; const ok=(t,c)=>{n++; if(!c)bad++; console.log((c?'OK   ':'FALLA')+' '+t)};
  const pin=async(quien,d='12')=>{ if(await p.locator('[data-act=quienotra]').count() && !(await T()).includes(quien+', escribe tu PIN')) await p.click('[data-act=quienotra]'); if(await p.locator('[data-act=quien]').count()) await p.click(`[data-act=quien]:has-text("${quien}")`); for(const k of d) await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForTimeout(60);};
  const guardado=(campo,l)=>p.waitForFunction(([campo,l])=>document.querySelector(campo).value===''&&/Guardado/.test(document.querySelector('#q-ok'+l).textContent)&&!document.querySelector('.borr.ocupada'),[campo,l]);
  const EC=()=>p.locator('#q-errC').innerText(), EP=()=>p.locator('#q-errP').innerText();
  const foco=()=>p.evaluate(()=>document.activeElement.id);
  const chip=(g,t)=>p.click(`[data-grupo=${g}] .chip:has-text("${t}")`);
  ok('estado inicial: abierta, con barra de prototipo', /Caja abierta/.test(await T()) && await p.locator('#demoBar').isVisible());
  ok('se ve quién está a cargo hoy', /A cargo hoy: Israel/.test(await T()));
  const LE=async()=>(await p.locator('#listaEntradas').innerText()).replace(/\s+/g,' '), LS=async()=>(await p.locator('#listaSalidas').innerText()).replace(/\s+/g,' ');
  ok('lista de entradas con total y por forma de pago', /Entradas \$185\.00 Efectivo \$185\.00 Tarjeta Al cerrar Transferencia \$0\.00/.test(await LE()));
  ok('lista de salidas con pagos y entregas', /Salidas \$182\.00 Pagos \$32\.00 Entregas a administración \$150\.00/.test(await LS()));
  const CJ=async()=>(await p.locator('#cajon').innerText()).replace(/\s+/g,' ');
  ok('muestra cuánto debería haber en el cajón', /Se abrió con \$19\.00 \+ Efectivo que entró \$185\.00 − Pagos \$32\.00 − Entregas \$150\.00 Debería haber en el cajón \$22\.00/.test(await CJ()), await CJ());
  // empezar a anotar: PIN una sola vez
  ok('sin PIN no hay filas para escribir, pero cada lista invita a empezar', await p.locator('.borr').count()===0 && /Empezar a anotar/.test(await T()) && /Toca aquí para anotar una entrada/.test(await LE()) && /Toca aquí para anotar una salida/.test(await LS()));
  await p.click('.btn[data-tipo=turno]'); await p.click('[data-act=quien]:has-text("Israel")'); for(const k of '99') await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForTimeout(60);
  ok('el PIN de caja es de 2 números', await p.locator('#pinDots i').count()===2);
  ok('PIN malo rechazado', /PIN incorrecto/.test(await T()));
  for(const k of '12') await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForSelector('#h-ent-0-ef');
  ok('con el PIN una vez aparecen las filas vacías de las dos listas, con el cursor en Efectivo', /Anotando ahora: Israel/.test(await T()) && await p.locator('#listaEntradas .borr').count()===3 && await p.locator('#listaSalidas .borr').count()===3 && await foco()==='h-ent-0-ef');
  // entrada con factura: el monto en su columna y Enter
  await p.keyboard.press('Enter'); ok('Enter en una fila vacía no guarda nada: solo baja', await foco()==='h-ent-1-ef' && (await EC())==='' && await p.locator('#listaEntradas .mov').count()===2);
  ok('entradas: solo montos y la casilla; ninguna fila pide detalle ni motivo', await p.locator('#listaEntradas [data-c=det]').count()===0 && await p.locator('#listaEntradas select').count()===0 && await p.locator('#listaEntradas .borr').first().evaluate(e=>[...e.querySelectorAll('[data-c]')].map(x=>x.dataset.c).join())==='ef,tr,sinf' && /al cierre/.test(await p.locator('#listaEntradas .borr').first().innerText()) && await p.locator('#listaSalidas .borr [data-c=det]').count()===3);
  ok('un cobro con factura guardado es una sola línea: hora, quién y monto', await p.locator('#listaEntradas .mov .c-mas').count()===0 && /^08:45 Israel \$65\.00 Anular$/.test((await p.locator('#listaEntradas .mov').first().innerText()).replace(/\s+/g,' ')));
  await p.check('#h-ent-0-sinf'); await p.fill('#h-ent-0-det','mesa 2'); await p.press('#h-ent-0-det','Enter'); ok('entrada sin monto bloquea y marca la fila', /Escribe el monto en Efectivo, Tarjeta o Transferencia/.test(await EC()) && await p.locator('#listaEntradas .borr.mal').count()===1 && await foco()==='h-ent-0-ef');
  await p.fill('#h-ent-0-ef','12x'); await p.press('#h-ent-0-ef','Enter'); ok('monto mal escrito bloquea', /Revisa el monto en Efectivo/.test(await EC()) && await p.locator('#listaEntradas .mov').count()===2);
  await p.press('#h-ent-0-ef','Escape'); ok('Esc borra lo escrito en la fila', await p.inputValue('#h-ent-0-ef')==='' && await p.locator('#h-ent-0-det').count()===0 && !(await p.isChecked('#h-ent-0-sinf')) && (await EC())==='' && await p.locator('.borr.mal').count()===0);
  await p.fill('#h-sal-0-det','borrador'); await p.click('#h-ent-0-ef'); await p.keyboard.type('20'); await p.keyboard.press('Enter'); await p.keyboard.type('15,50'); await p.keyboard.press('Enter'); await guardado('#h-ent-0-ef','C');
  ok('dos entradas seguidas solo con el monto y Enter, sin pedir PIN', /Guardado: \$15\.50 en efectivo\./.test(await LE()) && /Entradas \$220\.50 Efectivo \$220\.50/.test(await LE()) && await p.locator('#listaEntradas .mov').count()===4 && await p.locator('#listaEntradas .mov.nueva').count()===1);
  ok('el efectivo que entra sube lo que debería haber', /Debería haber en el cajón \$57\.50/.test(await CJ()));
  ok('en cascada: lo primero arriba, lo nuevo al final, y las filas vacías debajo, en la misma tabla', (await p.locator('#listaEntradas .mov').first().innerText()).startsWith('08:45') && /15\.50/.test(await p.locator('#listaEntradas .mov').last().innerText()) && await p.locator('#listaEntradas .mov').last().evaluate(e=>e.classList.contains('nueva')&&e.nextElementSibling.classList.contains('borr')&&e.parentElement.firstElementChild.classList.contains('cab')));
  ok('cada monto queda en su columna', await p.locator('#listaEntradas .mov').last().evaluate(e=>[...e.children].map(c=>c.textContent.trim()).slice(1,4).join('|'))==='$15.50||');
  ok('la fila queda vacía y el cursor baja en la misma columna', await p.inputValue('#h-ent-0-ef')==='' && await foco()==='h-ent-0-ef' && await p.locator('#listaEntradas .borr').count()===3);
  ok('lo que se estaba escribiendo en la otra lista no se pierde, y avisa que esa fila no está guardada', await p.inputValue('#h-sal-0-det')==='borrador' && /Hay una fila sin guardar/.test(await EP())); await p.press('#h-sal-0-det','Escape');
  // el aviso de "fila sin guardar" es de esa fila: si se borra lo escrito, se va
  await p.fill('#h-ent-0-ef','7x'); await p.click('#h-ent-1-tr'); await p.waitForTimeout(30); ok('al dejar una fila mal escrita, avisa', /Hay una fila sin guardar/.test(await EC()));
  await p.fill('#h-ent-0-ef',''); ok('al borrar lo escrito, el aviso de Entradas se va', (await EC())==='' && await p.locator('.borr.mal').count()===0);
  await p.fill('#h-sal-0-det','x'); await p.click('#h-ent-0-ef'); await p.waitForTimeout(30); await p.fill('#h-sal-0-det',''); ok('y el de Salidas también', (await EP())==='');
  // entrada sin factura
  ok('con factura no pide motivo', await p.locator('#listaEntradas select').count()===0);
  await p.fill('#h-ent-0-tr','82.72'); await p.check('#h-ent-0-sinf');
  ok('sin factura: ahí sí aparece la casilla de tarjeta', await p.locator('#h-ent-0-tc').count()===1 && await p.locator('#h-ent-1-tc').count()===0 && await p.inputValue('#h-ent-0-tr')==='82.72');
  await p.fill('#h-ent-0-tr',''); await p.fill('#h-ent-0-tc','82.72'); await p.focus('#h-ent-0-det');
  ok('sin factura sí pide motivo, en la misma fila, y lleva ahí el cursor', await p.locator('#listaEntradas select').count()===1 && await foco()==='h-ent-0-det' && await p.inputValue('#h-ent-0-tc')==='82.72');
  await p.keyboard.type('algo'); await p.locator('#listaEntradas .borr .chk').first().click(); ok('al desmarcar Sin fact. desaparecen detalle, motivo y tarjeta, y no se guarda nada', await p.locator('#listaEntradas [data-c=det]').count()===0 && await foco()==='h-ent-0-ef' && await p.locator('#h-ent-0-tc').count()===0 && await p.locator('#listaEntradas .mov').count()===4);
  await p.check('#h-ent-0-sinf'); ok('al volver a marcar, el detalle empieza vacío', await p.inputValue('#h-ent-0-det')==='' && await p.inputValue('#h-ent-0-tc')===''); await p.fill('#h-ent-0-tc','82.72');
  await p.press('#h-ent-0-tc','Enter'); ok('sin detalle bloquea y lleva el cursor a Detalle', /qué se cobró y a quién/.test(await EC()) && await foco()==='h-ent-0-det' && await p.locator('#listaEntradas .mov').count()===4);
  ok('el monto no se pierde', await p.inputValue('#h-ent-0-tc')==='82.72');
  await p.keyboard.type('Almuerzo, familia francesa'); await p.keyboard.press('Enter'); ok('sin motivo bloquea', /Elige por qué no hay factura/.test(await EC()) && await foco()==='h-ent-0-mot' && await p.locator('#listaEntradas .mov').count()===4);
  await p.selectOption('#h-ent-0-mot',{label:'Cliente sin datos para la factura'}); await p.press('#h-ent-0-det','Enter');
  ok('Enter desde Detalle baja a Efectivo de la fila siguiente, que no tiene tarjeta', /^h-ent-[01]-ef$/.test(await foco())); await guardado('#h-ent-0-ef','C');
  ok('entrada sin factura guardada', /pendiente de facturar/.test(await LE()) && !(await p.isChecked('#h-ent-0-sinf')) && await p.locator('#listaEntradas select').count()===0);
  ok('aparece en Entradas, marcado Sin factura, y el total sube', /Sin factura/.test(await LE()) && /Entradas \$303\.22/.test(await LE()) && /Tarjeta \$82\.72/.test(await LE()));
  // pendientes de facturar: marcar "ya se facturó"
  const PE=async()=>(await p.locator('#pendientes').innerText()).replace(/\s+/g,' ');
  ok('lista de pendientes de facturar (2 de ayer + 1 de hoy)', /Pendientes de facturar \$265\.72/.test(await PE()) && await p.locator('#pendientes .mov').count()===3);
  await p.locator('#pendientes .mov:has-text("familia francesa") [data-tipo=facturado]').click(); await pin('Israel');
  ok('pide confirmar y explica que no anota plata', /no anota plata nueva/.test(await T()) && /\$82\.72/.test(await T()));
  await p.fill('#f-detalle','001-002-6500'); await p.click('[data-act=okFacturado]'); await p.waitForSelector('.aviso.ok'); await p.click('[data-act=fin]');
  ok('sale de pendientes y el total de entradas no cambia', /Pendientes de facturar \$183\.00/.test(await PE()) && /Entradas \$303\.22/.test(await LE()) && /Facturado después/.test(await LE()));
  // salida: qué, cuánto y un toque
  await p.fill('#h-sal-0-monto','45.50'); await p.press('#h-sal-0-monto','Enter'); ok('salida sin descripción bloquea', /qué se pagó/.test(await EP()) && await foco()==='h-sal-0-det');
  await p.keyboard.type('Pollos Don Luis'); await p.fill('#h-sal-0-monto',''); await p.press('#h-sal-0-det','Enter'); ok('salida sin monto bloquea', /cuánto se pagó/.test(await EP()) && await p.inputValue('#h-sal-0-det')==='Pollos Don Luis' && await foco()==='h-sal-0-monto');
  await p.keyboard.type('45.50'); await p.check('#h-sal-0-recibo'); await p.press('#h-sal-0-monto','Enter'); await guardado('#h-sal-0-monto','P');
  ok('salida guardada; el cursor vuelve a Detalle de la fila siguiente', /Guardado: Pollos Don Luis, \$45\.50, con recibo\./.test(await LS()) && await foco()==='h-sal-0-det' && !(await p.isChecked('#h-sal-0-recibo')));
  ok('aparece en Salidas con su categoría, su recibo y el total sube', /Pollos Don Luis · insumos de cocina · Israel \$45\.50 Sí/.test(await LS()) && /Salidas \$227\.50 Pagos \$77\.50/.test(await LS()));
  ok('un pago baja lo que debería haber; la tarjeta no lo cambia', /Debería haber en el cajón \$12\.00/.test(await CJ()));
  ok('categoría adivinada por lo escrito', JSON.stringify(await p.evaluate(()=>['GAS','carrera Paúl','adelanto Elsa','lavandería María','colas','algo raro'].map(conceptoDe)))===JSON.stringify(['Gas','Carrera o transporte','Adelanto a trabajador','Mantenimiento','Colas y bebidas','Otro']));
  // entrega y anular
  await p.click('[data-tipo=entrega]'); await pin('Manuel'); await p.fill('#f-monto','100'); await p.click('[data-act=okEntrega]'); await p.waitForSelector('.aviso.ok');
  ok('entrega guardada', /Entrega guardada: \$100.00 para Manuel/.test(await T())); await p.click('[data-act=fin]');
  ok('la entrega pide su propio PIN y sigue anotando quien estaba', /Entrega Entrega a Manuel · Manuel \$100\.00/.test(await LS()) && /Anotando ahora: Israel/.test(await T()));
  await p.locator('.mov:has-text("$100.00") [data-tipo=anular]').click(); await pin('Anselmo'); await p.click('[data-act=okAnular]'); ok('anular sin motivo bloquea', /por qué se anula/.test(await T()));
  await p.fill('#f-detalle','monto equivocado'); await p.click('[data-act=okAnular]'); await p.waitForSelector('.aviso.ok'); await p.click('[data-act=fin]');
  ok('anulado visible con quién y por qué, y no suma', /anuló Anselmo: monto equivocado/.test(await LS()) && /Entregas a administración \$150\.00/.test(await LS()));
  // ingreso de administración: entra al cajón y no es venta
  await p.click('[data-tipo=aporte]'); await pin('Manuel'); await p.click('[data-act=okAporte]'); ok('ingreso sin monto bloquea', /cuánto entra al cajón/.test(await T()));
  await p.fill('#f-monto','10'); await chip('recibe','Juan'); await p.click('[data-act=okAporte]'); await p.waitForSelector('.aviso.ok');
  ok('ingreso guardado con quién lo puso', /Ingreso guardado: \$10.00 que puso Juan/.test(await T())); await p.click('[data-act=fin]');
  ok('sale en Entradas como ingreso, aparte de las ventas', /De administración \$10\.00/.test(await LE()) && /Manuel \$10\.00 Anular Ingreso Puso Juan/.test(await LE()) && !/Puso Juan/.test(await LS()));
  ok('sube lo que debería haber en el cajón y se ve de dónde', /\+ De administración \$10\.00/.test(await CJ()) && /Debería haber en el cajón \$22\.00/.test(await CJ()), await CJ());
  // anular un cobro con factura, que no tiene detalle
  await p.locator('#listaEntradas .mov:has-text("$15.50") [data-tipo=anular]').click(); await pin('Israel'); ok('la pantalla de anular dice cuál es aunque no tenga detalle', /Vas a anular: Cobro en efectivo por \$15\.50/.test(await T()));
  await p.fill('#f-detalle','monto repetido'); await p.click('[data-act=okAnular]'); await p.waitForSelector('.aviso.ok'); await p.click('[data-act=fin]');
  ok('entrada anulada: se ve con quién y por qué', /Anulado · anuló Israel: monto repetido/.test(await LE()) && await p.locator('#listaEntradas .mov.nulo').count()===1 && /Efectivo \$205\.00/.test(await LE()));
  await p.click('#h-ent-0-ef'); await p.keyboard.type('15.50'); await p.keyboard.press('Enter'); await guardado('#h-ent-0-ef','C');
  await p.screenshot({path:'s1.png',fullPage:true});
  await p.click('[data-act=turnoSalir]'); ok('cambiar de persona quita las filas vacías hasta el siguiente PIN', await p.locator('.borr').count()===0 && /Empezar a anotar/.test(await T()));
  await p.click('#listaSalidas .empezar'); await pin('Israel'); await p.waitForSelector('#h-sal-0-det');
  ok('tocar la fila de Salidas pide el PIN y deja el cursor en Salidas', await foco()==='h-sal-0-det' && await p.locator('.hoja .empezar').count()===0 && /Anotando ahora: Israel/.test(await T()));
  await p.click('[data-act=turnoSalir]');
  // cierre
  await p.click('[data-tipo=cerrar]'); await pin('Manuel');
  await p.fill('#den-10000','1'); await p.fill('#den-2000','2'); await p.click('[data-act=den][data-v="100"][data-s="1"]'); await p.click('[data-act=den][data-v="25"][data-s="1"]');
  ok('total conteo 141.25', (await p.locator('#totConteo').innerText())==='$141.25');
  ok('cierre: conteo, lote y retiro en la misma pantalla', await p.locator('#den-10000,#f-lote,#f-monto').count()===3 && /Queda para mañana: \$141\.25/.test(await T()));
  ok('cierre: mientras cuenta no ve cuánto debería haber', !/Debería haber|Sobran|Faltan|Cuadra/.test((await p.locator('.cierre').innerText())));
  const rev='[data-act=okRevisar]';
  await p.fill('#den-5','1.5'); await p.click(rev); ok('cantidad con decimales bloquea', /no es válida/.test(await T())); await p.fill('#den-5','');
  await p.click(rev); ok('lote vacío bloquea y lleva a su casilla', /Escribe el total del lote/.test(await T()) && await foco()==='f-lote');
  await p.fill('#f-lote','abc'); await p.click(rev); ok('lote con letras bloquea', /El total del lote no es válido/.test(await T()));
  await p.fill('#f-lote','50'); await p.fill('#f-monto','0'); await p.click(rev); ok('si el lote es menor que lo anotado sin factura, pregunta si falta otro', /Anotaste \$82\.72 con tarjeta y el lote suma \$50\.00\. Revisa si falta otro lote/.test(await T()));
  await p.click('[data-act=editarCierre]'); await p.click('[data-act=loteMas]'); ok('otro lote: agrega su casilla y no borra el conteo', await foco()==='f-lote1' && await p.inputValue('#den-10000')==='1' && await p.inputValue('#f-lote')==='50');
  await p.fill('#f-lote1','x'); await p.click(rev); ok('segundo lote mal escrito bloquea', /El total del lote no es válido/.test(await T()) && await foco()==='f-lote1');
  await p.fill('#f-lote1','80,72'); ok('suma los lotes', /Suma de los lotes \$130\.72/.test(await T())); await p.click(rev); ok('el resumen dice cuántos lotes son', /Lote Datafast \$130\.72 · 2 lotes/.test(await T()) && await p.locator('#ojo-lote').count()===0);
  await p.click('[data-act=editarCierre]'); await p.fill('#f-lote1',''); await p.fill('#f-lote','130.72'); await p.fill('#f-monto','500'); await p.click(rev); ok('retiro mayor bloquea', /No puedes sacar más/.test(await T()) && await p.locator('[data-act=okCerrar]').count()===0);
  await p.fill('#f-monto','120'); ok('queda para mañana se calcula al escribir', /Queda para mañana: \$21\.25/.test(await T())); await chip('recibe','Francisco'); await p.click(rev);
  ok('al revisar no se pierde nada y se congela', await p.inputValue('#den-10000')==='1' && await p.inputValue('#den-2000')==='2' && await p.inputValue('#f-lote')==='130.72' && await p.inputValue('#f-monto')==='120' && await p.evaluate(()=>[...document.querySelectorAll('.cierre fieldset')].every(x=>x.disabled)) && /Caja abierta/.test(await p.evaluate(()=>API.estado().then(r=>r.estado==='abierta'?'Caja abierta':'no'))));
  await p.click('[data-act=editarCierre]'); ok('corregir algo: vuelve a dejar escribir, sin borrar', await p.inputValue('#den-10000')==='1' && await p.inputValue('#f-monto')==='120' && await p.locator('#revCierre').count()===0 && /Francisco/.test(await p.locator('.chip[aria-pressed=true]').innerText()));
  await p.press('#den-10000','Enter'); ok('Enter baja a la siguiente casilla', await foco()==='den-5000'); await p.press('#den-1','Enter'); ok('del último conteo pasa al lote', await foco()==='f-lote');
  await p.press('#f-monto','Enter'); ok('Enter en la última casilla revisa, no cierra', await p.locator('#revCierre').count()===1 && await foco()==='revCierre'); await p.keyboard.press('Enter'); ok('otro Enter no cierra la caja', await p.locator('[data-act=okCerrar]').count()===1);
  ok('resumen con quién recibe', /Queda para mañana \$21.25/.test(await T()) && /\$120\.00 · Francisco/.test(await T()));
  ok('al revisar ve la diferencia contra lo anotado', /Debería haber \$22\.00/.test(await T()) && /Sobran \$119\.25 frente a lo anotado/.test(await T())); await p.click('[data-act=okCerrar]'); await p.waitForSelector('.aviso.ok');
  ok('cerrada', /Caja cerrada. Quedan \$21.25/.test(await T())); await p.click('[data-act=fin]');
  ok('ya cerrada, en Entradas la tarjeta es el lote, sin sumar otra vez lo anotado', /Entradas \$361\.22 Efectivo \$220\.50 Tarjeta \$130\.72 Transferencia \$0\.00 De administración \$10\.00/.test(await LE()), await LE());
  ok('cerrada hoy: sin botones para anotar ni anular', /Quedaron \$21.25/.test(await T()) && await p.locator('[data-tipo=anular],.borr,[data-tipo=turno]').count()===0);
  // día siguiente
  await p.click('[data-act=demoDia]'); await p.waitForSelector('[data-tipo=abrir]');
  await p.click('[data-tipo=abrir]'); await pin('Israel'); await p.fill('#den-2000','1'); await p.click('[data-act=okConteo]'); await p.waitForSelector('.aviso.ok');
  ok('abierta con 20', /Caja abierta con \$20.00/.test(await T())); await p.click('[data-act=fin]');
  ok('quien abre queda anotando sin volver a poner el PIN', /Anotando ahora: Israel/.test(await T()) && await p.locator('.borr').count()===6);
  // administración
  await p.click('#tab-admin'); ok('administración pide PIN', /Entra con tu PIN/.test(await T()));
  await p.click('[data-act=admEntrar]'); ok('solo ofrece a quien es administración', /Francisco, escribe tu PIN/.test(await T()));
  for(const k of '1234') await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForSelector('ul.at');
  const A=await T();
  ok('admin: diferencia de apertura', /al abrir había \$20.00 y el día anterior quedaron \$21.25 \(faltan \$1.25\)/.test(A));
  ok('admin: tarjeta por lote: dice cuánto falta facturar y qué factura de otro día lo cubre', /faltan \$45\.00 por facturar en tarjeta\. El .{6,12} hay una factura por ese monto: confírmala abajo/.test(A) && /Contífico tiene \$45\.00 más en tarjeta que el lote/.test(A), A.slice(0,900));
  ok('admin: el lote no se compara con lo anotado', !/Datafast tiene|no están en el lote/.test(A) && !/Tarjeta anotada/.test(A));
  ok('admin: faltante de efectivo (ejemplo sembrado)', /faltan \$50.50 en efectivo frente a lo anotado/.test(A));
  ok('admin: pendientes de facturar por día; el que ya se marcó no sale', /2 cobro\(s\) sin factura por \$183.00/.test(A) && /Pendientes de facturar/.test(A) && !/Almuerzo, familia francesa/.test(A));
  ok('admin: entregas por persona', /Entregado a administración/.test(A) && /Francisco \$120.00/.test(A));
  ok('admin: quien puso plata sale en neto (recibió menos puso)', /Juan · recibió \$0\.00 · puso \$10\.00 −\$10\.00/.test(A) && /Puso administración \$10\.00/.test(A), A.slice(A.indexOf('Entregado'),A.indexOf('Entregado')+300));
  ok('admin: gestión de PIN', /PIN de cada persona/.test(A) && await p.locator('[data-act=pinEdit]').count()===10);
  await p.screenshot({path:'s2.png',fullPage:true});
  // Contífico: solo de días cerrados y con el día completo
  const dia=i=>p.locator('.dia').nth(i).innerText().then(t=>t.replace(/\s+/g,' '));
  ok('contífico: el día abierto no muestra nada', /Aparece cuando la caja de este día esté cerrada/.test(await dia(0)) && await p.locator('.dia').nth(0).locator('table').count()===0);
  ok('contífico: el día ya cerrado y cargado se compara', await p.locator('.dia').nth(1).locator('table').count()===2 && await p.locator('.dia').nth(0).locator('[data-act=revisar]').count()===0, await dia(1));
  ok('contífico: lo que falta anotar se ve por forma de pago', /Transf\. \$0\.00 \$125\.00 −\$125\.00 falta anotar/.test(await dia(2)) && /Efectivo \$233\.50 \$163\.50 \$70\.00 anotado de más/.test(await dia(2)), await dia(2));
  ok('contífico: avisa arriba la transferencia sin anotar', /Contífico tiene \$125\.00 facturados por transferencia que no se anotaron/.test(A));
  ok('contífico: áreas y agencias aparte, con su total', /Hospedaje \$167\.56 \$0\.00 Restaurante \$218\.50 \$120\.00 Spa \$45\.00 \$0\.00 Tienda \$25\.00 \$0\.00 Total \$456\.06 \$120\.00/.test(await dia(2)), await dia(2));
  // correcciones de un día cerrado
  const fx=async()=>p.evaluate(()=>{const S=JSON.parse(localStorage.getItem('caja-demo-v5')); return {movs:JSON.stringify(S.movs.filter(m=>m.jid===1)),n:S.ajustes.length};});
  const antes=await fx();
  await p.locator('.dia').nth(2).locator('[data-act=revisar]').click(); await p.waitForSelector('[data-sug]');
  ok('corregir: propone el cambio de forma de pago y la factura que falta, sin marcar', /Cambiar \$70\.00 de efectivo a transferencia, factura 06604/.test(await T()) && /Agregar \$55\.00 por transferencia, factura 06606/.test(await T()) && await p.locator('[data-sug]').count()===2 && await p.locator('[data-act=okCorregir]').isDisabled(), await T());
  ok('corregir: si sobra en otra forma de pago, avisa antes de agregar', /Antes de agregar: este día sobran \$70\.00 en efectivo\. Confirma/.test(await T()), await T());
  await p.click('[data-sug="0"]'); ok('corregir: el aviso se va cuando lo marcado ya explica lo que sobraba', await p.locator('#ojo-doble').count()===0);
  ok('corregir: muestra cómo queda antes de aprobar', /Transferencia −\$125\.00 −\$55\.00/.test(await T()) && /Aprobar 1 corrección/.test(await T()), await T());
  await p.click('[data-sug="1"]'); ok('corregir: con las dos cuadra', /Efectivo \$70\.00 \$0\.00 Tarjeta −\$45\.00 −\$45\.00 Transferencia −\$125\.00 \$0\.00/.test(await T()) && /la diferencia del cajón pasa de −\$50\.50 a \$19\.50/.test(await T()), await T());
  await p.click('[data-act=okCorregir]'); ok('corregir: pide el PIN de administración', /Francisco, escribe tu PIN/.test(await T()) && (await fx()).n===0);
  for(const k of '1234') await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForSelector('.ajs');
  ok('corregir: la tabla muestra lo corregido y lo anotado', /Efectivo \$163\.50 anotado \$233\.50 \$163\.50 \$0\.00 cuadra .*Transf\. \$125\.00 anotado \$0\.00 \$125\.00 \$0\.00 cuadra/.test(await dia(2)) && /aprobó Francisco/.test(await dia(2)), await dia(2));
  const desp=await fx(); ok('corregir: lo que anotó el cajero sigue igual', desp.movs===antes.movs && desp.n===2);
  await p.locator('.dia').nth(2).locator('[data-act=deshacer]').nth(1).click(); await p.click('[data-act=okDeshacer]'); ok('deshacer: pide el motivo', /Escribe por qué se deshace/.test(await T()));
  await p.fill('#f-detalle','Era de otro día'); await p.click('[data-act=okDeshacer]'); for(const k of '1234') await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForSelector('.ajs .nulo');
  ok('deshacer: queda tachada y deja de sumar', /Transf\. \$70\.00 anotado \$0\.00 \$125\.00 −\$55\.00 falta anotar/.test(await dia(2)) && /deshecha por Francisco: Era de otro día/.test(await dia(2)), await dia(2));
  // tarjeta que se facturó con fecha de otro día: se propone y vale con el PIN
  ok('otro día: el faltante propone la factura y no la da por hecha', /Faltan \$45\.00 por facturar en tarjeta, y el .{6,12} hay una factura en tarjeta por ese mismo monto: la 06607/.test(await dia(3)) && /Tarjeta \$180\.00 \$135\.00 \$45\.00 falta facturar/.test(await dia(3)) && /Tarjeta \$122\.56 lote \$258\.56 \$167\.56 −\$45\.00 facturado de más/.test(await dia(2)), await dia(3)+' ## '+await dia(2));
  ok('otro día: el total de arriba ya lo compensa', /^Falta facturar en tarjeta \$82\.72 /.test((await p.locator('#porFacturar').innerText()).replace(/\s+/g,' ')), await p.locator('#porFacturar').innerText());
  await p.locator('.dia').nth(3).locator('[data-act=cruce]').click(); ok('otro día: explica qué se confirma', /la factura 06607 del .* por \$45\.00 en tarjeta, es lo que faltó facturar/.test(await T())); await p.click('[data-act=okCorregir]');
  ok('otro día: pide el PIN', /Francisco, escribe tu PIN/.test(await T()) && (await fx()).n===2); for(const k of '1234') await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForSelector('ul.at');
  ok('otro día: el primero queda facturado y el segundo sin sobrante', /\$45\.00 con tarjeta de este día se facturaron el .{6,12} \(factura 06607\)/.test(await dia(3)) && /Tarjeta \$135\.00 lote \$180\.00 \$135\.00 \$0\.00 cuadra/.test(await dia(3)) && /Tarjeta \$167\.56 lote \$258\.56 \$167\.56 \$0\.00 cuadra/.test(await dia(2)) && /Factura 06607 por \$45\.00 en tarjeta: es del/.test(await dia(2)) && !/\$45\.00/.test(await p.locator('ul.at').innerText()), await dia(3)+' ## '+await dia(2));
  await p.locator('.dia').nth(2).locator('li:has-text("06607") [data-act=deshacer]').click(); await p.fill('#f-detalle','No era esa'); await p.click('[data-act=okDeshacer]'); for(const k of '1234') await p.click(`[data-act=tecla][data-k="${k}"]`); await p.waitForSelector('ul.at');
  ok('otro día: al deshacer vuelve a salir como estaba', /falta facturar/.test(await dia(3)) && await p.locator('.dia').nth(3).locator('[data-act=cruce]').count()===1, await dia(3));
  // a mano: quitar y cambiar un cobro que no coincide
  await p.locator('.dia').nth(1).locator('[data-act=revisar]').click(); await p.waitForSelector('[data-act=edAbrir]');
  const t0=await p.locator('[data-act=edAbrir]').count(); await p.locator('[data-act=edAbrir][data-modo=cambia]').first().click(); await p.click('[data-act=edOk]'); ok('a mano: hay que cambiar algo', /Cambia la forma de pago o el monto/.test(await T()));
  await p.fill('#ed-monto','1.25'); await p.click('[data-act=edOk]'); ok('a mano: pide el porqué', /Escribe por qué se corrige/.test(await T()));
  await p.fill('#ed-motivo','Se escribió mal'); await p.press('#ed-motivo','Enter'); ok('a mano: queda en la lista, marcada y sin aprobar', /a \$1\.25/.test(await T()) && /Se escribió mal/.test(await T()) && /Aprobar/.test(await T()) && await p.locator('[data-act=edAbrir]').count()===t0-2, await T());
  await p.click('[data-act=fin]'); ok('cancelar no guarda nada', (await fx()).n===3);
  await p.click('#tab-caja'); await p.click('#tab-admin'); ok('al salir de administración vuelve a pedir PIN', /Entra con tu PIN/.test(await T()));
  // jornada sin cerrar
  await p.click('#tab-caja'); await p.click('[data-act=demoDia]'); await p.waitForSelector('.pill.late'); ok('atrasada', /no se cerró/.test(await T()));
  await p.click('[data-tipo=cerrar]'); await pin('Anselmo'); await p.fill('#den-1000','3');
  await p.click('[data-act=okRevisar]'); ok('atrasada: sin papel del lote también se puede, y sin retiro dice Nada', /Lote Datafast Sin dato Sale ahora del cajón Nada/.test(await T())); await p.click('[data-act=okCerrar]'); await p.waitForSelector('[data-act=abrirMismo]');
  ok('ofrece abrir hoy', /Abrir la caja de hoy con \$30.00/.test(await T())); await p.click('[data-act=abrirMismo]'); await p.waitForSelector('.aviso.ok'); await p.click('[data-act=fin]');
  ok('hoy abierta por Anselmo', /A cargo hoy: Anselmo/.test(await T()));
  await p.reload(); await p.waitForSelector('.pill'); ok('recarga conserva estado y vuelve a pedir el PIN para anotar', /A cargo hoy: Anselmo/.test(await T()) && await p.locator('.borr').count()===0);
  // móvil
  const m=await ctx.newPage(); await m.setViewportSize({width:390,height:800}); await m.goto('file://'+process.cwd()+'/index.html'); await m.waitForSelector('[data-tipo=cerrar]');
  ok('móvil sin scroll horizontal', await m.evaluate(()=>document.documentElement.scrollWidth)<=390);
  await m.click('.btn[data-tipo=turno]'); await m.click('[data-act=quien]:has-text("Manuel")'); for(const k of '12') await m.click(`[data-act=tecla][data-k="${k}"]`); await m.waitForSelector('#h-ent-0-ef');
  const NM=n=>m.waitForFunction(n=>document.querySelectorAll('#listaEntradas .mov').length===n&&!document.querySelector('.borr.ocupada'),n), fm=()=>m.evaluate(()=>document.activeElement.id);
  for(let i=1;i<=14;i++){ await m.keyboard.type(String(i)); await m.keyboard.press('Enter'); } await NM(14);
  ok('14 montos seguidos, solo número y Enter: se guardan los 14 y en orden', (await m.locator('#listaEntradas .mov .m').allInnerTexts()).join()===Array.from({length:14},(_,i)=>'$'+(i+1)+'.00').join() && /Efectivo \$105\.00/.test((await m.locator('#listaEntradas').innerText()).replace(/\s+/g,' ')) && await fm()==='h-ent-0-ef');
  ok('lista larga: se queda mostrando lo último y la fila para anotar sigue a la vista', await m.evaluate(()=>{const f=document.querySelector('#listaEntradas .filas'), u=[...f.querySelectorAll('.mov')].pop().getBoundingClientRect(), c=f.getBoundingClientRect(), q=document.querySelector('#h-ent-0-ef').getBoundingClientRect(); return f.scrollHeight>f.clientHeight+20 && u.bottom<=c.bottom+1 && q.top>=c.top && q.bottom<=c.bottom+1 && q.top>=0 && q.bottom<=innerHeight;}));
  await m.fill('#h-ent-0-ef','10'); await m.fill('#h-ent-0-tr','20'); await m.press('#h-ent-0-tr','Enter'); await NM(16);
  ok('una fila con efectivo y transferencia guarda los dos cobros', /Guardado: \$10\.00 en efectivo y \$20\.00 en transferencia\./.test(await m.locator('#q-okC').innerText()) && await m.locator('#listaEntradas .mov.nueva').count()===2);
  await m.fill('#h-ent-0-tr','30'); await m.locator('#listaEntradas .borr').first().evaluate(e=>{const l=e.querySelector('label.chk'), W=e.ownerDocument.defaultView, d=new W.MouseEvent('mousedown',{bubbles:true,cancelable:true}); if(l.dispatchEvent(d)) e.ownerDocument.activeElement.blur();}); await m.waitForTimeout(80);
  ok('con el monto escrito, apretar el borde de "Sin fact." no guarda el cobro como facturado', await m.locator('#listaEntradas .mov').count()===16 && await m.inputValue('#h-ent-0-tr')==='30' && await fm()==='h-ent-0-tr');
  await m.press('#h-ent-0-tr','Escape'); await m.press('#h-ent-0-ef','ArrowDown'); ok('flecha abajo pasa a la fila siguiente, misma columna; flecha arriba vuelve', await fm()==='h-ent-1-ef' && (await m.press('#h-ent-1-ef','ArrowUp'), await fm())==='h-ent-0-ef');
  await m.fill('#h-ent-0-ef','5'); await m.press('#h-ent-0-ef','ArrowDown'); await NM(17);
  ok('al salir de una fila completa (sin Enter), se guarda sola y el cursor sigue donde estaba', /Guardado: \$5\.00 en efectivo\./.test(await m.locator('#q-okC').innerText()) && await fm()==='h-ent-0-ef' && await m.inputValue('#h-ent-0-ef')==='');
  await m.fill('#h-sal-0-det','pendiente de monto'); await m.click('[data-tipo=cerrar]');
  ok('no deja cerrar la caja con filas escritas sin guardar', /filas escritas sin guardar/.test(await m.locator('#vista').innerText()) && await m.locator('[data-act=quien],[data-act=tecla]').count()===0);
  await m.click('[data-tipo=entrega]'); await m.click('[data-act=fin]');
  ok('lo escrito sigue en su fila al volver de otra pantalla', await m.inputValue('#h-sal-0-det')==='pendiente de monto'); await m.press('#h-sal-0-det','Escape');
  await m.screenshot({path:'s6.png'});
  ok('móvil con las filas para anotar, sin scroll horizontal', await m.evaluate(()=>document.documentElement.scrollWidth)<=390); await m.screenshot({path:'s3.png',fullPage:true});
  console.log(errs.length?errs.join('\n'):'sin errores de consola'); console.log(`${n-bad} de ${n} pasan`); await b.close(); process.exit(bad||errs.length?1:0);
})().catch(e=>{console.error('ERROR',e);process.exit(2)});
