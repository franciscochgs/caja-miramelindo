/* ---------- pasos: quién, PIN, datos, listo ---------- */
const TIT={abrir:'Abrir caja',turno:'¿Quién va a anotar?',aporte:'Ingreso de administración',entrega:'Entrega a administración',cerrar:'Cerrar caja',anular:'Anular un movimiento',facturado:'Marcar como facturado',admin:'Administración',corregir:'Corregir un día cerrado',deshacer:'Deshacer una corrección'};
function iniciar(tipo,id){
  flow={tipo,paso:'quien',p:null,pin:'',d:{id:id?Number(id):null},err:''};
  if(tipo==='admin'){ const adm=E.personas.filter(p=>p.rol==='admin'); if(adm.length===1) elegir(adm[0].id); }
  else if(TURNO&&tipo!=='turno'&&persona(TURNO.p.id)) elegir(TURNO.p.id);   // ya sabemos quién anota: solo falta su PIN
  pintar();
}
function elegir(id){
  const f=flow; f.p=persona(id); f.pin=''; f.err='';
  if(!f.p.tiene_pin){
    if(f.p.rol==='admin'){ f.paso='pinNuevo'; }
    else { f.p=null; f.err='Esa persona todavía no tiene PIN. Se lo crea administración.'; f.paso='quien'; }
  } else f.paso='pin';
}
function htmlDen(f){ return `<div class="dens">${DEN.map(([v,l])=>`<div class="den"><b>${l}</b><button class="btn" data-act="den" data-v="${v}" data-s="-1" aria-label="Uno menos de ${l}">−</button><input type="number" inputmode="numeric" min="0" step="1" id="den-${v}" data-den="${v}" value="${(f.d.den&&f.d.den[v])||''}" placeholder="0"><button class="btn" data-act="den" data-v="${v}" data-s="1" aria-label="Uno más de ${l}">+</button><span class="sub num" id="sub-${v}"></span></div>`).join('')}</div>`; }
function htmlFlow(){
  const f=flow; let c='';
  const chips=(grupo,ops,sel,valor=o=>o,texto=o=>o)=>`<div class="chips" data-grupo="${grupo}">${ops.map(o=>`<button type="button" class="chip" data-act="chip" data-k="${esc(valor(o))}" aria-pressed="${String(sel)===String(valor(o))}">${esc(texto(o))}</button>`).join('')}</div>`;
  if(f.paso==='quien'){
    const lista=['admin','corregir','deshacer'].includes(f.tipo)?E.personas.filter(p=>p.rol==='admin'):E.personas;
    c=`<p><b>¿Quién eres?</b></p><div class="grid2">${lista.map(p=>`<button class="btn" data-act="quien" data-p="${p.id}">${esc(p.nombre)}</button>`).join('')}</div><p class="err">${esc(f.err)}</p>`;
  } else if(f.paso==='pin'){
    c=`<p style="text-align:center"><b>${esc(f.p.nombre)}, escribe tu PIN</b></p>
      <div class="pin" id="pinDots">${Array.from({length:largoPin(f.p)},(_,i)=>`<i class="${i<f.pin.length?'f':''}"></i>`).join('')}</div>
      <p class="err" style="text-align:center">${esc(f.err)}</p>
      <div class="teclas">${[1,2,3,4,5,6,7,8,9].map(n=>`<button class="btn" data-act="tecla" data-k="${n}">${n}</button>`).join('')}
        <button class="btn" data-act="quienotra" style="font-size:.85rem;font-family:var(--font-b)">No soy yo</button><button class="btn" data-act="tecla" data-k="0">0</button><button class="btn" data-act="tecla" data-k="x" aria-label="Borrar">⌫</button></div>`;
  } else if(f.paso==='pinNuevo'){
    c=`<p><b>${esc(f.p.nombre)}, todavía no tienes PIN.</b> Créalo ahora: 4 números que solo tú sepas. Con él vas a autorizar los PIN de los demás.</p>
      <div class="campo"><label for="f-pin1">PIN nuevo</label><input type="password" inputmode="numeric" maxlength="4" id="f-pin1" autocomplete="off" data-foco></div>
      <div class="campo"><label for="f-pin2">Repite el PIN</label><input type="password" inputmode="numeric" maxlength="4" id="f-pin2" autocomplete="off"></div>
      <p class="err">${esc(f.err)}</p><button class="btn pri" data-act="okPinNuevo">Crear mi PIN</button>`;
  } else if(f.paso==='aporte'){
    const rs=receptores(); if(f.d.recibe==null&&rs.length) f.d.recibe=rs[0].id;
    c=`<p class="muted">Efectivo que entra al cajón y no es una venta: lo pone administración (sencillo, cambio, respaldo).</p>
      <div class="campo"><label for="f-monto">¿Cuánto entra?</label><input class="monto num" type="text" inputmode="decimal" autocomplete="off" id="f-monto" placeholder="0.00" data-foco></div>
      <div class="campo"><span class="lbl">¿Quién lo puso?</span>${chips('recibe',rs,f.d.recibe,o=>o.id,o=>o.nombre)}</div>
      <p class="err">${esc(f.err)}</p><button class="btn pri" data-act="okAporte">Guardar ingreso</button>`;
  } else if(f.paso==='entrega'){
    const rs=receptores(); if(f.d.recibe==null&&rs.length) f.d.recibe=rs[0].id;
    c=`<p class="muted">Efectivo que sale del cajón y no es un pago: lo recibe administración.</p>
      <div class="campo"><label for="f-monto">¿Cuánto sale?</label><input class="monto num" type="text" inputmode="decimal" autocomplete="off" id="f-monto" placeholder="0.00" data-foco></div>
      <div class="campo"><span class="lbl">¿Quién lo recibe?</span>${chips('recibe',rs,f.d.recibe,o=>o.id,o=>o.nombre)}</div>
      <p class="err">${esc(f.err)}</p><button class="btn pri" data-act="okEntrega">Guardar entrega</button>`;
  } else if(f.paso==='conteo'){
    c=`<p><b>Cuenta todo el efectivo que hay en el cajón.</b> Pon cuántos billetes y monedas hay de cada uno.</p>
      ${htmlDen(f)}
      <div class="total"><span>Total contado</span><b class="num" id="totConteo">$0.00</b></div>
      <p class="err">${esc(f.err)}</p><button class="btn pri" data-act="okConteo">Abrir caja con este conteo</button>`;
  } else if(f.paso==='cierre'){
    // Una sola pantalla. Lo que debería haber sale solo al revisar, cuando ya contó: antes invitaría a acomodar el conteo.
    const rs=receptores(), d=f.d, cj=cajon(), dif=d.rev&&cj?d.conteo-cj.debe:null, no=d.rev?'disabled':''; if(d.recibe==null&&rs.length) d.recibe=rs[0].id;
    if(!d.lotes) d.lotes=['']; const tcAn=tarjetaAnotada();
    c=`<div class="cierre"><fieldset ${no}><h3>1. Cuenta el efectivo</h3><p class="muted small">Todo lo que hay en el cajón: cuántos billetes y monedas de cada uno.</p>${htmlDen(f)}
      <div class="total"><span>Total contado</span><b class="num" id="totConteo">$0.00</b></div></fieldset>
      <div class="lado"><fieldset ${no}><h3>2. Lote del Datafast</h3>
        <div id="lotes">${htmlLotes(d)}</div>
        <p class="muted small">Es todo lo cobrado con tarjeta en el día. Si no hubo ninguno, escribe 0.${d.tardio?' Si ya no tienes el papel de ese día, déjalo vacío.':''}</p></fieldset>
      <fieldset ${no}><h3>3. Lo que sacas del cajón</h3>
        <div class="campo"><label for="f-monto">¿Cuánto sacas ahora?</label><input class="monto num" type="text" inputmode="decimal" autocomplete="off" id="f-monto" placeholder="0.00" value="${esc(d.retTxt||'')}"></div>
        <div class="campo"><span class="lbl">¿Quién lo recibe?</span>${chips('recibe',rs,d.recibe,o=>o.id,o=>o.nombre)}</div>
        <p class="muted small">Si no sacas nada, déjalo vacío. Queda para mañana: <b class="num" id="quedaMan"></b></p></fieldset>
      ${d.rev?`<div class="rev" id="revCierre" tabindex="-1" data-foco><h3>Revisa antes de cerrar</h3><dl class="resumen num">${cj?`<dt>Debería haber</dt><dd>${money(cj.debe)}</dd>`:''}<dt>Efectivo contado</dt><dd>${money(d.conteo)}</dd><dt>Lote Datafast</dt><dd>${d.lote==null?'Sin dato':money(d.lote)+(d.lotes.length>1?` · ${d.lotes.length} lotes`:'')}</dd><dt>Sale ahora del cajón</dt><dd>${d.retiro>0?money(d.retiro)+' · '+esc(persona(d.recibe).nombre):'Nada'}</dd><dt>Queda para mañana</dt><dd>${money(d.conteo-d.retiro)}</dd></dl>
        ${dif==null?'':(dif===0?'<p class="aviso ok">Cuadra con lo anotado.</p>':`<p class="aviso warn">${dif>0?'Sobran':'Faltan'} ${money(Math.abs(dif))} frente a lo anotado. Revisa si falta anotar algo o vuelve a contar. Si cierras así, la diferencia queda registrada.</p>`)}
        ${d.lote!=null&&tcAn>d.lote+TOL_TC?`<p class="aviso warn" id="ojo-lote">Anotaste ${money(tcAn)} con tarjeta y el lote suma ${money(d.lote)}. Revisa si falta otro lote.</p>`:''}</div>`:''}
      <div class="bots2"><p class="err">${esc(f.err)}</p>${d.rev?'<button class="btn pri" data-act="okCerrar">Cerrar caja</button><button class="btn" data-act="editarCierre">Corregir algo</button>':'<button class="btn pri" data-act="okRevisar">Revisar</button>'}</div></div></div>`;
  } else if(f.paso==='anular'){
    const m=E.movs.find(x=>x.id===f.d.id);
    c=`<p>Vas a anular: <b>${tituloMov(m)}</b> por <b class="num">${money(m.monto_c)}</b>. No se borra: queda tachado y con tu nombre.</p>
      <div class="campo"><label for="f-detalle">¿Por qué se anula?</label><input type="text" id="f-detalle" autocomplete="off" maxlength="200" data-foco></div>
      <p class="err">${esc(f.err)}</p><button class="btn pri" data-act="okAnular">Anular</button>`;
  } else if(f.paso==='facturado'){
    const m=(E.pendientes||[]).find(x=>x.id===f.d.id);
    c=`<p>¿Ya se hizo en Contífico la factura de este cobro?</p>
      <dl class="resumen num"><dt>${esc(diaCorto(m.fecha))} · ${esc(m.forma)}</dt><dd>${money(m.monto_c)}</dd></dl><p class="muted">${esc(m.detalle)}</p>
      <div class="campo"><label for="f-detalle">Número de factura <span class="muted" style="font-weight:400">(opcional)</span></label><input type="text" id="f-detalle" autocomplete="off" maxlength="80" data-foco></div>
      <p class="muted small">Esto no anota plata nueva: solo quita el cobro de los pendientes.</p>
      <p class="err">${esc(f.err)}</p><button class="btn pri" data-act="okFacturado">Sí, ya se facturó</button>`;
  } else if(f.paso==='revision'){ c=htmlRevision(f);
  } else if(f.paso==='cruce'){ const i=f.d.items[0];
    c=`<p>Vas a confirmar que la factura <b>${esc(i.factura.slice(-5))}</b> del ${esc(diaCorto(f.d.fecha))}, por <b class="num">${money(i.monto_c)}</b> en tarjeta, es lo que faltó facturar el <b>${esc(diaCorto(f.d.de))}</b>.</p>
      <p class="muted small">El ${esc(diaCorto(f.d.de))} deja de tener ese faltante y el ${esc(diaCorto(f.d.fecha))} no lo cuenta como sobrante. No cambia nada en Contífico ni en lo anotado, y se puede deshacer.</p>
      <p class="err">${esc(f.err)}</p><button class="btn pri" data-act="okCorregir">Confirmar con mi PIN</button>`;
  } else if(f.paso==='deshacer'){
    c=`<p>Vas a deshacer: <b>${esc(textoAjuste(f.d.a))}</b>. No se borra: queda tachada, y el día vuelve a contar lo que anotó el cajero.</p>
      <div class="campo"><label for="f-detalle">¿Por qué se deshace?</label><input type="text" id="f-detalle" autocomplete="off" maxlength="200" data-foco></div>
      <p class="err">${esc(f.err)}</p><button class="btn pri" data-act="okDeshacer">Seguir con mi PIN</button>`;
  } else if(f.paso==='listo'){
    c=`<p class="aviso ok">${esc(f.d.msg)}</p>${f.d.abrirHoy!=null?`<p class="err">${esc(f.err)}</p><button class="btn pri" data-act="abrirMismo">Abrir la caja de hoy con ${money(f.d.abrirHoy)}</button>`:''}<button class="btn ${f.d.abrirHoy!=null?'':'pri'}" data-act="fin" data-foco>Listo</button>`;
  }
  return `<div class="panel estrecho ${f.paso==='cierre'?'ancho2':''}"><div class="fila"><h2>${TIT[f.tipo]}</h2>${f.paso!=='listo'?'<button class="btn link" data-act="fin">Cancelar</button>':''}</div>${c}</div>`;
}
let ENTRA='ent';   // desde qué lista se tocó "anotar": ahí va el cursor al entrar
function alEntrar(){ const g=ENTRA; ENTRA='ent'; const f=HOJA[g].find(x=>filaVacia(g,x))||HOJA[g][0]; if(f) enfocar(g,f.k,g==='ent'?'ef':'det'); }
async function trasPin(){
  const f=flow; f.err='';
  if(f.tipo==='admin'){ ADM={p:f.p,pin:f.pin,data:null}; flow=null; vista='admin'; pintar(); await cargarAdmin(); return; }
  if(f.tipo==='corregir'||f.tipo==='deshacer'){
    const r=f.tipo==='corregir'? await API.corregir(f.p.id,f.pin,f.d.fecha,f.d.items.filter(i=>i.sel).map(({tipo,mov,forma,monto_c,factura,motivo})=>({tipo,mov,forma,monto_c,factura,motivo}))) : await API.deshacer(f.p.id,f.pin,f.d.a.id,f.d.motivo);
    if(flow!==f) return; f.pin='';
    if(!r.ok){ f.err=r.error; f.paso=f.d.de?'cruce':f.tipo==='corregir'?'revision':'deshacer'; pintar(); return; }
    flow=null; await cargarAdmin(); const d=$('#dia-'+(f.d.de||f.d.fecha)); if(d&&d.scrollIntoView) d.scrollIntoView({block:'start'}); return; }
  if(f.tipo==='turno'){ TURNO={p:f.p,pin:f.pin}; ULTIMO=null; flow=null; pintar(); alEntrar(); return; }
  if(f.tipo==='abrir'||f.tipo==='cerrar'){ f.paso=f.tipo==='abrir'?'conteo':'cierre'; f.d.tardio=E.estado==='atrasada'; }
  else f.paso=f.tipo;
  pintar();
  if(f.paso==='cierre'&&window.matchMedia&&matchMedia('(hover:hover) and (pointer:fine)').matches){ const i=$('#vista [data-den]'); if(i) i.focus(); }   // con teclado, directo a contar; en el celular no se abre el teclado solo
}
function leerConteo(){ const den={}; let t=0, malo=false; document.querySelectorAll('[data-den]').forEach(i=>{ const txt=i.value.trim(); if(txt==='') return; const n=Number(txt); if(!Number.isInteger(n)||n<0||n>5000){malo=true;return;} if(n){den[i.dataset.den]=n; t+=n*Number(i.dataset.den);} }); return {den,t,malo}; }
function recalc(){ const {den,t}=leerConteo(); DEN.forEach(([v])=>{$('#sub-'+v).textContent=den[v]?money(den[v]*v):''}); $('#totConteo').textContent=money(t);
  const q=$('#quedaMan'); if(q){ const v=$('#f-monto').value.trim(), m=v===''?0:cents(v); q.textContent=m>=0&&m<=t?money(t-m):'—'; } }
function listo(msg,extra){ if(!flow){ pintar(); return; }   // si cancelaron mientras se guardaba, igual se muestra el estado al día
  flow.paso='listo'; flow.err=''; flow.d={msg,...(extra||{})}; pintar(); }
function avisa(msg){ if(flow) flow.err=msg; const e=$('#vista .err'); if(e) e.textContent=msg; }
// Ejecuta una acción contra el servidor con el botón bloqueado para que no se mande dos veces.
async function enviar(boton,accion){
  if(boton.disabled) return null; boton.disabled=true; avisa('');
  const r=await accion();
  boton.disabled=false;
  if(!r.ok){ avisa(r.error||'No se pudo guardar. Intenta de nuevo.'); return null; }
  return r;
}

// Lee una fila de la hoja. Devuelve los movimientos que hay que guardar, o qué falta y en qué casilla.
function leerFila(g,f){
  const det=f.det.trim(), mal='solo números, por ejemplo 12.50.';
  if(g==='sal'){
    if(!det) return {falta:'Escribe qué se pagó o a quién.',c:'det'};
    if(!f.monto.trim()) return {falta:'Escribe cuánto se pagó.',c:'monto'};
    const m=cents(f.monto); if(!(m>0)) return {falta:'Revisa el monto: '+mal,c:'monto'};
    return {movs:[{c:'monto',txt:`${det}, ${money(m)}, ${f.recibo?'con':'sin'} recibo`,datos:{tipo:'pago',monto_c:m,concepto:conceptoDe(det),detalle:det,recibo:!!f.recibo}}]};
  }
  const sinf=E.modo!=='todos'||f.sinf, ms=[];
  for(const [c,forma] of [['ef','Efectivo'],['tc','Tarjeta'],['tr','Transferencia']]){
    if(!f[c].trim()) continue; const m=cents(f[c]); if(!(m>0)) return {falta:`Revisa el monto en ${forma}: ${mal}`,c};
    ms.push({c,txt:`${money(m)} en ${forma.toLowerCase()}`,datos:{tipo:'cobro',monto_c:m,forma,facturado:!sinf,motivo:sinf?f.mot:null,detalle:sinf?det:''}});
  }
  if(!ms.length) return {falta:`Escribe el monto en Efectivo${sinf?', Tarjeta':''} o Transferencia.`,c:'ef'};
  if(sinf&&!det) return {falta:'Escribe en Detalle qué se cobró y a quién.',c:'det'};
  if(sinf&&!f.mot) return {falta:'Elige por qué no hay factura.',c:'mot'};
  return {movs:ms,sinf};
}
// Guarda una fila. "callado" = se salió de la fila sin Enter: si le falta algo no mueve el cursor, solo la marca.
// Las filas se envían de una en una y en el orden en que se escribieron (COLA), aunque se aprieten varios Enter seguidos.
let COLA=Promise.resolve();
const pintaCaja=()=>{ if(!flow&&vista==='caja') pintar(); };   // si hay otra pantalla abierta (PIN, entrega, cierre) no se le repinta encima
function guardarFila(g,k,callado){
  const f=HOJA[g].find(x=>x.k===k), t=TURNO; if(!f||f.ocupada||!t||!E||E.estado!=='abierta'||filaVacia(g,f)) return Promise.resolve(false);
  const v=leerFila(g,f);
  if(v.falta){ f.mal=true; AVISO[g]={ok:'',err:(callado?'Hay una fila sin guardar. ':'')+v.falta}; pintaCaja(); if(!callado) enfocar(g,k,v.c); return Promise.resolve(false); }
  f.ocupada=true; f.mal=false; AVISO[g]={ok:'',err:''}; pintaCaja();
  const tarea=COLA.then(()=>enviarFila(g,f,v,t)); COLA=tarea.catch(()=>{ f.ocupada=false; }); return tarea;
}
async function enviarFila(g,f,v,t){
  if(TURNO!==t){ f.ocupada=false; pintaCaja(); return false; }   // mientras esperaba su turno se perdió el PIN: la fila queda escrita
  const ids=[], hechos=[];
  for(const x of v.movs){
    const r=await API.mov(t.p.id,t.pin,x.datos);
    if(!r.ok){
      f.ocupada=false; f.mal=true; let global='';
      if(['pin','bloqueado','sin_pin','persona'].includes(r.codigo)){ TURNO=null; global='Hay que volver a poner el PIN para seguir anotando. Lo que escribiste sigue en su fila: cuando entres, aprieta Enter para guardarlo.'; }
      else if(['cerrada','atrasada'].includes(r.codigo)){ await refrescarSilencioso(); global=r.error; }
      else AVISO[g]={ok:hechos.length?'Guardado: '+hechos.join(' y ')+'.':'',err:(r.error||'No se pudo guardar. Intenta de nuevo.')+' La fila sigue ahí: aprieta Enter para reintentar.'};
      if(ids.length){ ULTIMO={ids}; await refrescarSilencioso(); }
      errGlobal=global; pintaCaja(); errGlobal=''; return false;
    }
    f[x.c]=''; ids.push(r.id); hechos.push(x.txt);
  }
  const i=HOJA[g].indexOf(f); if(i>=0) HOJA[g].splice(i,1);
  ULTIMO={ids}; AVISO[g]={ok:'Guardado: '+hechos.join(' y ')+(v.sinf?', pendiente de facturar':'')+'.',err:''};
  await refrescarSilencioso(); IRFIN=g==='ent'?'listaEntradas':'listaSalidas'; pintaCaja(); return true;
}

document.addEventListener('click',async ev=>{
  const b=ev.target.closest('[data-act]'); if(!b) return; const a=b.dataset.act, f=flow;
  if(a==='tab'){ vista=b.dataset.tab; flow=null; pinEdit=null; if(vista==='caja') ADM=null; pintar(); if(vista==='caja') refrescar(); }
  else if(a==='reintentar'){ refrescar(); }
  else if(a==='okLlaveNueva'){
    const v=$('#f-ll1').value.trim(), e=$('#errLlave');
    if(v.length<8){ e.textContent='La clave tiene que tener al menos 8 letras o números.'; return; }
    if(v!==$('#f-ll2').value.trim()){ e.textContent='Las dos claves no son iguales.'; return; }
    if(b.disabled) return; b.disabled=true; const r=await API.crearLlave(v); b.disabled=false;
    if(!r.ok&&r.codigo!=='ya'){ e.textContent=r.error; return; }
    if(r.ok) API.guardarLlave(v);
    faltaLlave=false; await refrescar();
  }
  else if(a==='okLlave'){ const v=$('#f-llave').value.trim(); if(!v){$('#errLlave').textContent='Escribe la clave.';return;} API.guardarLlave(v); const r=await API.estado(); if(!r.ok){ $('#errLlave').textContent=r.codigo==='llave'?'Esa clave no es correcta.':r.error; return; } E=r; faltaLlave=false; pintar(); }
  else if(a==='demoReset'){ API.demoReset(); flow=null; ADM=null; TURNO=null; ULTIMO=null; limpiarHoja(); vista='caja'; refrescar(); }
  else if(a==='demoDia'){ API.demoDia(); flow=null; ADM=null; TURNO=null; ULTIMO=null; limpiarHoja(); vista='caja'; refrescar(); }
  else if(a==='flow'){
    if(b.dataset.tipo==='cerrar'&&TURNO){ await COLA; if(hayBorradores()){ NOCIERRA=true; pintar(); return; } }   // espera lo que se esté guardando; el aviso se queda hasta que no haya filas a medias
    if(b.dataset.tipo==='turno') ENTRA=b.dataset.lista==='sal'?'sal':'ent';
    iniciar(b.dataset.tipo,b.dataset.id);
  }
  else if(a==='fin'){ flow=null; pintar(); }
  else if(a==='quien'){ elegir(Number(b.dataset.p)); pintar(); }
  else if(a==='quienotra'){ f.paso='quien'; f.err=''; pintar(); }
  else if(a==='tecla'){ tecla(b.dataset.k); }
  else if(a==='chip'){
    const g=b.parentElement.dataset.grupo, k=b.dataset.k;
    b.parentElement.querySelectorAll('.chip').forEach(x=>x.setAttribute('aria-pressed',x===b));
    if(g==='recibe') f.d.recibe=Number(k);
    else f.d[g]=k;
  }
  else if(a==='den'){ const i=$('#den-'+b.dataset.v); i.value=Math.max(0,(parseInt(i.value)||0)+Number(b.dataset.s))||''; recalc(); }
  else if(a==='okPinNuevo'){
    const p1=$('#f-pin1').value, p2=$('#f-pin2').value;
    if(!/^\d{4}$/.test(p1)) return avisa('El PIN tiene que ser de 4 números.');
    if(p1!==p2) return avisa('Los dos PIN no son iguales.');
    const r=await enviar(b,()=>API.crearPin(f.p.id,p1,null,null)); if(!r) return;
    f.p.tiene_pin=true; f.pin=p1; await trasPin();
  }
  else if(a==='turnoSalir'){ TURNO=null; ULTIMO=null; pintar(); }
  else if(a==='okAporte'){
    const m=cents($('#f-monto').value); if(!(m>0)) return avisa('Escribe cuánto entra al cajón.');
    if(f.d.recibe==null) return avisa('Indica quién puso la plata.');
    const r=await enviar(b,()=>API.mov(f.p.id,f.pin,{tipo:'aporte',monto_c:m,pone:f.d.recibe})); if(!r) return;
    await refrescarSilencioso(); listo(`Ingreso guardado: ${money(m)} que puso ${persona(f.d.recibe).nombre}.`);
  }
  else if(a==='okEntrega'){
    const m=cents($('#f-monto').value); if(!(m>0)) return avisa('Escribe cuánto sale del cajón.');
    if(f.d.recibe==null) return avisa('Indica quién recibe la plata.');
    const r=await enviar(b,()=>API.mov(f.p.id,f.pin,{tipo:'entrega',monto_c:m,recibe:f.d.recibe})); if(!r) return;
    await refrescarSilencioso(); listo(`Entrega guardada: ${money(m)} para ${persona(f.d.recibe).nombre}.`);
  }
  else if(a==='okConteo'){
    const {den,t,malo}=leerConteo(); if(malo) return avisa('Hay una cantidad que no es válida. Usa solo números enteros.');
    f.d.den=den; f.d.conteo=t;
    const r=await enviar(b,()=>API.abrir(f.p.id,f.pin,den)); if(!r) return; TURNO={p:f.p,pin:f.pin}; ULTIMO=null; await refrescarSilencioso(); listo(`Caja abierta con ${money(r.apertura_c)}.`);
  }
  else if(a==='okRevisar'){
    const falta=(msg,sel)=>{ avisa(msg); const i=$(sel); if(i) i.focus(); }, {den,t,malo}=leerConteo(), d=f.d, rt=$('#f-monto').value.trim(), ls=d.lotes.map(x=>x.trim()).filter(Boolean), cs=ls.map(cents), malL=d.lotes.findIndex(x=>x.trim()&&!(cents(x)>=0)), l=ls.length?cs.reduce((a,n)=>a+n,0):null, ret=rt===''?0:cents(rt);
    if(malo) return falta('Hay una cantidad que no es válida. Usa solo números enteros.','#vista [data-den]:invalid');
    if(l===null&&!d.tardio) return falta('Escribe el total del lote. Si no hubo tarjeta, pon 0.','#f-lote');
    if(malL>=0) return falta('El total del lote no es válido: solo números, por ejemplo 12.50.','#f-lote'+(malL||''));
    if(!(ret>=0)) return falta('Lo que sacas no es válido: solo números, por ejemplo 12.50.','#f-monto');
    if(ret>t) return falta(`No puedes sacar más de lo que contaste (${money(t)}).`,'#f-monto');
    if(ret>0&&d.recibe==null) return avisa('Indica quién recibe lo que sale.');
    Object.assign(d,{den,conteo:t,lote:l,retiro:ret,lotes:ls.length?ls:[''],retTxt:rt,rev:true}); f.err=''; pintar();
  }
  else if(a==='loteMas'){ f.d.lotes.push(''); $('#lotes').innerHTML=htmlLotes(f.d); const i=$('#f-lote'+(f.d.lotes.length-1)); if(i) i.focus(); }
  else if(a==='editarCierre'){ f.d.rev=false; f.err=''; pintar(); }
  else if(a==='okCerrar'){
    const d=f.d; const r=await enviar(b,()=>API.cerrar(f.p.id,f.pin,d.den,d.lote,d.retiro,d.retiro>0?d.recibe:null)); if(!r) return;
    TURNO=null; ULTIMO=null;
    await refrescarSilencioso(); recordarLote(d.lote);
    listo(`Caja cerrada. Quedan ${money(r.quedo_c)} en el cajón.`, r.tardio?{abrirHoy:r.quedo_c,den:d.den}:null);
  }
  else if(a==='abrirMismo'){
    const r=await enviar(b,()=>API.abrir(f.p.id,f.pin,f.d.den)); if(!r) return; TURNO={p:f.p,pin:f.pin};
    await refrescarSilencioso(); listo(`Caja de hoy abierta con ${money(r.apertura_c)}.`);
  }
  else if(a==='okAnular'){
    const mot=$('#f-detalle').value.trim(); if(!mot) return avisa('Escribe por qué se anula.');
    const r=await enviar(b,()=>API.anular(f.p.id,f.pin,f.d.id,mot)); if(!r) return;
    await refrescarSilencioso(); listo('Movimiento anulado.');
  }
  else if(a==='okFacturado'){
    const r=await enviar(b,()=>API.facturado(f.p.id,f.pin,f.d.id,$('#f-detalle').value.trim())); if(!r) return;
    await refrescarSilencioso(); listo('Listo: ese cobro ya no está pendiente de facturar.');
  }
  else if(a==='admEntrar'){ iniciar('admin'); }
  else if(a==='admSalir'){ ADM=null; pinEdit=null; pintar(); }
  else if(a==='admRecargar'){ await cargarAdmin(); }
  else if(a==='revisar'){ b.disabled=true; await abrirRevision(b.dataset.f); b.disabled=false; }
  else if(a==='cruce'){ const d=ADM.data.dias.find(x=>x.fecha===b.dataset.f), q=d.prop; flow={tipo:'corregir',paso:'cruce',p:null,pin:'',err:'',d:{fecha:q.en,de:d.fecha,items:[{sel:true,tipo:'agrega',mov:null,forma:'Tarjeta',monto_c:q.monto_c,factura:q.factura,motivo:motivoCruce(d.fecha)}]}}; pintar(); if(window.scrollTo) try{window.scrollTo(0,0);}catch(e){} }
  else if(a==='edAbrir'){ f.d.ed={mov:Number(b.dataset.mov),modo:b.dataset.modo,forma:b.dataset.forma,monto:(Number(b.dataset.monto)/100).toFixed(2),motivo:''}; f.err=''; pintar(); }
  else if(a==='edCerrar'){ f.d.ed=null; f.err=''; pintar(); }
  else if(a==='edOk'){ agregarManual(f); }
  else if(a==='ctAgregar'){ const x=f.d.r.contifico[Number(b.dataset.i)]; f.d.items.push({sel:true,tipo:'agrega',mov:null,forma:x.forma,monto_c:x.monto_c,factura:x.factura,motivo:'Está en Contífico y no se anotó en la caja.'}); pintar(); }
  else if(a==='okCorregir'){ if(!f.d.items.some(i=>i.sel)) return; f.p=ADM.p; f.pin=''; f.err=''; f.paso='pin'; pintar(); }
  else if(a==='deshacer'){ const d=ADM.data.dias.find(x=>x.fecha===b.dataset.f), x=d.corr.lista.find(y=>y.id===Number(b.dataset.id)); flow={tipo:'deshacer',paso:'deshacer',p:null,pin:'',d:{fecha:d.fecha,a:x},err:''}; pintar(); }
  else if(a==='okDeshacer'){ const m=$('#f-detalle').value.trim(); if(!m) return avisa('Escribe por qué se deshace.'); f.d.motivo=m; f.p=ADM.p; f.pin=''; f.err=''; f.paso='pin'; pintar(); }
  else if(a==='pinEdit'){ pinEdit={id:Number(b.dataset.p),err:'',ok:''}; pintar(); const i=$('#f-np1'); if(i) i.focus(); }
  else if(a==='pinCancel'){ pinEdit=null; pintar(); }
  else if(a==='pinGuardar'){
    const p1=$('#f-np1').value, p2=$('#f-np2').value, e=$('#errPin');
    const largo=largoPin(persona(pinEdit.id)); if(!new RegExp('^\\d{'+largo+'}$').test(p1)){ e.textContent='El PIN tiene que ser de '+largo+' números.'; return; }
    if(p1!==p2){ e.textContent='Los dos PIN no son iguales.'; return; }
    b.disabled=true; const r=await API.crearPin(pinEdit.id,p1,ADM.p.id,ADM.pin); b.disabled=false;
    if(!r.ok){ e.textContent=r.error; return; }
    const quien=persona(pinEdit.id); quien.tiene_pin=true; if(pinEdit.id===ADM.p.id) ADM.pin=p1;
    pinEdit={id:null,ok:r.demo?`En el prototipo el PIN no cambia: sigue siendo 1234.`:`PIN de ${quien.nombre} guardado.`}; pintar();
  }
});
async function refrescarSilencioso(){ const r=await API.estado(); if(r.ok) E=r; }
let verificando=false;
async function tecla(k){
  const f=flow; if(!f||f.paso!=='pin'||verificando) return;
  const largo=largoPin(f.p);
  if(k==='x') f.pin=f.pin.slice(0,-1); else if(f.pin.length<largo) f.pin+=k;
  f.err=''; pintar();
  if(f.pin.length===largo){
    verificando=true; const r=await API.verificar(f.p.id,f.pin); verificando=false;
    if(flow!==f) return;
    if(r.ok){ await trasPin(); return; }
    f.pin=''; f.err=r.codigo==='pin'?'PIN incorrecto. Intenta de nuevo.':r.error; pintar(); const d=$('#pinDots'); if(d) d.classList.add('shake');
  }
}
document.addEventListener('keydown',ev=>{
  if(flow&&flow.paso==='pin'){ if(/^\d$/.test(ev.key)) tecla(ev.key); else if(ev.key==='Backspace') tecla('x'); return; }
  const d=ev.target.dataset;
  if(d&&d.g){   // dentro de la hoja: Enter guarda la fila y baja, las flechas suben y bajan, Esc borra la fila
    const g=d.g, k=Number(d.k), h=HOJA[g], i=h.findIndex(x=>x.k===k), f=h[i]; if(!f) return;
    if(ev.key==='Enter'){ ev.preventDefault();
      if(filaVacia(g,f)){ if(h[i+1]) enfocar(g,h[i+1].k,g==='ent'?colEn(g,h[i+1].k,d.c):d.c); return; }
      if(leerFila(g,f).falta){ guardarFila(g,k); return; }
      ajustarHoja(); const sig=h[i+1], c=g==='sal'?'det':(['ef','tc','tr'].includes(d.c)?d.c:colMonto(f));   // entradas: baja en la misma columna, como en Excel; salidas: vuelve a Detalle
      if(!celda(g,sig.k,c)) pintar();
      enfocar(g,sig.k,g==='ent'?colEn(g,sig.k,c):c); guardarFila(g,k); return; }
    if((ev.key==='ArrowDown'||ev.key==='ArrowUp')&&ev.target.tagName==='INPUT'){ const o=h[i+(ev.key==='ArrowDown'?1:-1)]; if(o){ ev.preventDefault(); enfocar(g,o.k,celda(g,o.k,d.c)?d.c:colEn(g,o.k,colMonto(f))); } return; }
    if(ev.key==='Escape'){ ev.preventDefault(); Object.assign(f,filaNueva(g),{k:f.k}); NK--; AVISO[g]={ok:'',err:''}; pintar(); return; }
    return;
  }
  if(d&&(d.sug||d.ed)){ if(ev.key==='Enter'){ ev.preventDefault(); if(d.ed) $('[data-act=edOk]').click(); } return; }   // en la revisión, Enter no aprueba nada
  if(flow&&flow.paso==='cierre'&&ev.key==='Enter'&&ev.target.tagName==='INPUT'){   // Enter baja a la siguiente casilla; en la última, revisa. Nunca cierra.
    ev.preventDefault(); const l=[...document.querySelectorAll('.cierre input')], n=l[l.indexOf(ev.target)+1]; if(n){ n.focus(); n.select(); } else if(!flow.d.rev) $('[data-act=okRevisar]').click(); return; }
  if(ev.key==='Enter'&&ev.target.tagName==='INPUT'){ const p=ev.target.closest('.persona')?$('[data-act=pinGuardar]'):$('#vista .btn.pri'); if(p){ev.preventDefault(); p.click();} }
});
document.addEventListener('input',ev=>{
  const d=ev.target.dataset; if(d.den||(flow&&flow.paso==='cierre'&&ev.target.id==='f-monto')) return recalc();
  if(d.lote){ flow.d.lotes[Number(d.lote)]=ev.target.value; const q=$('#sumaLotes'); if(q) q.textContent=sumaLotes(flow.d); return; }
  if(d.sug){ flow.d.items[Number(d.sug)].sel=ev.target.checked; pintar(); const el=$(`#vista [data-sug="${d.sug}"]`); if(el) el.focus(); return; }
  if(d.ed){ flow.d.ed[d.ed]=ev.target.value; return; }
  if(!d.g) return;
  const g=d.g, h=HOJA[g], f=h.find(x=>x.k===Number(d.k)); if(!f) return;
  f[d.c]=ev.target.type==='checkbox'?ev.target.checked:ev.target.value;
  if(f.mal){ f.mal=false; const fila=ev.target.closest('.borr'); if(fila) fila.classList.remove('mal');
    if(!h.some(x=>x.mal)){ AVISO[g].err=''; const e=$(g==='ent'?'#q-errC':'#q-errP'); if(e) e.textContent=''; } }   // el aviso es de esa fila: se va con ella
  if(d.c==='sinf'){ if(!f.sinf){ f.mot=''; f.det=''; if(!pideTc(f)) f.tc=''; } pintar(); enfocar(g,f.k,f.sinf?'det':colMonto(f)); return; }
  if(!filaVacia(g,h[h.length-1])){ ajustarHoja(); pintar(); }   // siempre queda una fila vacía al final
});
// En Entradas, tocar la casilla "Sin fact." (o su borde) no es salir de la fila: sin esto, el cobro se guardaría como facturado antes de marcarla.
document.addEventListener('mousedown',ev=>{
  const t=ev.target, fila=t.closest&&t.closest('[data-fila="ent"]');
  if(fila&&fila.contains(document.activeElement)&&!t.matches('input[type=text],select,option')) ev.preventDefault();
});
// Al salir de una fila (clic o Tab a otra parte), si está completa se guarda sola.
document.addEventListener('focusout',ev=>{
  const d=ev.target.dataset; if(!d||!d.g) return; const g=d.g, k=Number(d.k);
  setTimeout(()=>{ const a=document.activeElement; if(a&&a.dataset&&a.dataset.g===g&&Number(a.dataset.k)===k) return; guardarFila(g,k,true); },0);
});
window.addEventListener('beforeunload',ev=>{ if(TURNO&&hayBorradores()){ ev.preventDefault(); ev.returnValue=''; } });
document.addEventListener('submit',ev=>ev.preventDefault());

/* ---------- administración ---------- */
async function cargarAdmin(){
  if(!ADM) return;
  const r=await API.admin(ADM.p.id,ADM.pin,masDias(E.hoy,-13),E.hoy);
  if(!ADM) return;
  if(!r.ok){ ADM.err=r.error; pintar(); return; }
  const c=await API.contifico(ADM.p.id,ADM.pin,masDias(E.hoy,-13),E.hoy);
  if(!ADM) return;
  const k=await API.correcciones(ADM.p.id,ADM.pin,masDias(E.hoy,-13),E.hoy);
  if(!ADM) return;
  unirContifico(r.dias,c); for(const d of r.dias) d.corr=k.ok?(k.dias[d.fecha]||{suma:{ef:0,tc:0,tr:0},lista:[]}):null;   // null: no se pudieron leer
  r.dias.forEach(d=>{ d.cruE=[]; d.cruS=[]; }); unirCruces(r.dias); await buscarCruces(r); if(!ADM) return;
  ADM.data=r; ADM.err=''; pintar();
}
// Primero cuenta y anota a mano quien cierra; la comparación viene después. Por eso lo de Contífico de un día no se usa
// para nada (ni cifras, ni diferencias, ni avisos) mientras su caja siga abierta, ni antes de que el día esté completo:
// el día termina a las 4 a. m. y se carga a las 4:30. Aquí es el único lugar donde entra a la pantalla.
const finDia=f=>new Date(masDias(f,1)+'T09:00:00Z').getTime();   // 4 a. m. de Ecuador
function unirContifico(dias,c){
  const por=c&&c.ok?Object.fromEntries(c.dias.map(x=>[x.fecha,x])):{};
  for(const d of dias){
    const x=por[d.fecha], lista=d.cerrada&&x&&new Date(x.cargado_at).getTime()>=finDia(d.fecha);
    d.ctf=lista?x:null; d.contifico=lista?x.contifico:null;
    d.ctfFalta=lista?'':!d.cerrada?'abierta':!(c&&c.ok)?'error':Date.now()>finDia(d.fecha)+2*3600e3?'atrasada':'espera';
  }
}
// Lo cobrado con tarjeta un día puede facturarse con fecha de otro: el primero sale con faltante y el segundo con sobrante.
// Cuando administración confirma que es la misma factura, queda como una corrección del día de la factura, y el motivo dice de qué día era.
const CRUCE=/^Consumo del (\d{4}-\d\d-\d\d), facturado este día/, motivoCruce=f=>`Consumo del ${f}, facturado este día.`;
const deQueDia=a=>a.tipo==='agrega'&&a.forma==='Tarjeta'?(CRUCE.exec(a.motivo)||[])[1]||null:null;
function unirCruces(dias){
  for(const d of dias) for(const a of (d.corr&&d.corr.lista)||[]){ const de=a.deshecha?null:deQueDia(a); if(!de) continue;
    d.cruE.push({de,monto_c:a.monto_c,factura:a.factura}); const o=dias.find(x=>x.fecha===de); if(o) o.cruS.push({en:d.fecha,monto_c:a.monto_c,factura:a.factura}); }
}
// Busca, en los 7 días siguientes a uno con faltante, una factura en tarjeta por ese mismo monto. Solo la propone: el monto puede coincidir por casualidad.
async function buscarCruces(r){
  const x=Object.fromEntries(r.dias.map(d=>[d.fecha,cuentas(d,r.modo)])), con=r.dias.filter(d=>d.corr&&x[d.fecha].falta!=null).sort((a,b)=>a.fecha<b.fecha?-1:1);
  const faltan=con.filter(d=>x[d.fecha].falta>TOL_TC), sig=d=>con.filter(o=>o.fecha>d.fecha&&o.fecha<=masDias(d.fecha,7));
  const ver=[...new Set(faltan.flatMap(d=>sig(d).map(o=>o.fecha)))], rev={};
  await Promise.all(ver.map(async f=>{ const q=ADM&&await API.revision(ADM.p.id,ADM.pin,f); if(q&&q.ok) rev[f]=q.contifico.filter(c=>c.forma==='Tarjeta'&&!c.marcada); }));
  const usada=new Set();
  for(const d of faltan){ const n=x[d.fecha].falta, op=sig(d).flatMap(o=>(rev[o.fecha]||[]).filter(c=>Math.abs(c.monto_c-n)<=1&&!usada.has(c.factura)).map(c=>({en:o.fecha,factura:c.factura,monto_c:c.monto_c,sobra:x[o.fecha].falta<=TOL_TC-c.monto_c})));
    d.prop=op.find(c=>c.sobra)||op[0]||null; if(d.prop) usada.add(d.prop.factura); }
}
// Las diferencias de cada día. Todo en centavos; null significa "todavía no se puede saber".
function cuentas(d,modo){
  const a=d.ag, todos=modo==='todos', c=d.contifico, reg=d.reg||{ef:0,tc:0,tr:0}, k=(d.corr&&d.corr.suma)||{ef:0,tc:0,tr:0}, pend=d.pend||{n:0,c:0};
  const suma=l=>(l||[]).reduce((t,c)=>t+c.monto_c,0), cruE=suma(d.cruE), cruS=suma(d.cruS), kTc=k.tc-cruE;
  const efAnot=a.ef_f+a.ef_s+k.ef, tcAnot=a.tc_f+a.tc_s+kTc, apo=a.aportes||0;   // k: lo que suman las correcciones aprobadas
  const difAp=d.quedo_antes_c==null?null:d.apertura_c-d.quedo_antes_c;
  const esperado=todos? d.apertura_c+efAnot+apo-a.pagos-a.ent_dia : (c? d.apertura_c+c.ef+a.ef_s+apo-a.pagos-a.ent_dia : null);
  const difCaja=d.cerrada&&esperado!=null? d.cierre_c-esperado : null;
  const efVsCont=todos&&c? c.ef-a.ef_f-reg.ef-k.ef : null;                       // facturado en Contífico que no se anotó (+) o anotado de más (−)
  const porLote=todos&&d.cerrada&&d.lote_c!=null&&!a.tc_f;   // la tarjeta se anotó solo con el lote (antes se anotaba cobro por cobro: esos días siguen por lo anotado)
  const tcVsLote=todos&&d.cerrada&&d.lote_c!=null&&(!porLote||a.tc_s>d.lote_c)? d.lote_c-tcAnot : null;   // lote contra lo anotado
  // Tarjeta cobrada que todavía no tiene factura (+) o facturada de más (−), sin contar lo que ya está en Pendientes.
  const falta=todos&&c&&(porLote||a.tc_f)? (porLote?d.lote_c:tcAnot)-a.tc_s+reg.tc+cruE-cruS-c.tc : null;
  const trVsCont=todos&&c? c.tr-a.tr_f-reg.tr-k.tr : null;                       // y con transferencia
  const tcSinExp=d.cerrada&&d.lote_c!=null&&c? d.lote_c-(c.tc-reg.tc)-a.tc_s : null;  // lote sin factura ni explicación
  return {k,efAnot,tcAnot,difAp,esperado,difCaja,efVsCont,tcVsLote,falta,porLote,trVsCont,tcSinExp,todos,sinFactura:a.ef_s+a.tc_s+a.tr_s,pend,entregas:a.ent_dia+a.ent_cierre,aportes:apo};
}
// Lo que falta en tarjeta puede estar facturado, pero con otra forma de pago: se dice cuando ese día Contífico tiene de más en otra.
const otraForma=x=>{ const o=[[x.efVsCont,TOL_EF,'efectivo'],[x.trVsCont,TOL_TR,'transferencia']].filter(([n,t])=>n>t).map(([n,,f])=>`${money(n)} más en ${f}`); return o.length?` Ese día Contífico tiene ${o.join(' y ')} que la caja: revisa si se facturó con otra forma de pago.`:''; };
function alertas(d,x,hoy){
  const f=diaCorto(d.fecha), at=[], ab=Math.abs;
  if(!d.cerrada&&d.fecha<hoy) at.push(`${f}: la caja no se cerró.`);
  if(d.tardio) at.push(`${f}: la caja se cerró al día siguiente.`);
  if(d.cerrada&&d.lote_c==null) at.push(`${f}: se cerró sin el lote Datafast.`);
  if(x.difAp) at.push(`${f}: al abrir había ${money(d.apertura_c)} y el día anterior quedaron ${money(d.quedo_antes_c)} (${x.difAp>0?'sobran':'faltan'} ${money(ab(x.difAp))}).`);
  if(x.difCaja!=null&&ab(x.difCaja)>TOL_EF) at.push(`${f}: ${x.difCaja>0?'sobran':'faltan'} ${money(ab(x.difCaja))} en efectivo frente a lo anotado.`);
  if(x.efVsCont!=null&&ab(x.efVsCont)>TOL_EF) at.push(x.efVsCont>0?`${f}: Contífico tiene ${money(x.efVsCont)} facturados en efectivo que no se anotaron en la caja.`:`${f}: se anotaron ${money(-x.efVsCont)} en efectivo "con factura" que Contífico no tiene.`);
  if(x.tcVsLote!=null&&ab(x.tcVsLote)>TOL_TC) at.push(x.tcVsLote>0?`${f}: el lote Datafast tiene ${money(x.tcVsLote)} más que los cobros con tarjeta anotados.`:`${f}: se anotaron ${money(-x.tcVsLote)} con tarjeta que no están en el lote Datafast.`);
  if(x.falta!=null&&ab(x.falta)>TOL_TC) at.push(x.falta>0?`${f}: faltan ${money(x.falta)} por facturar en tarjeta.${d.prop?` El ${diaCorto(d.prop.en)} hay una factura por ese monto: confírmala abajo.`:otraForma(x)}`:`${f}: Contífico tiene ${money(-x.falta)} más en tarjeta que ${x.porLote?'el lote':'lo anotado en la caja'}.`);
  if(x.trVsCont!=null&&ab(x.trVsCont)>TOL_TR) at.push(x.trVsCont>0?`${f}: Contífico tiene ${money(x.trVsCont)} facturados por transferencia que no se anotaron en la caja.`:`${f}: se anotaron ${money(-x.trVsCont)} por transferencia "con factura" que Contífico no tiene.`);
  if(d.ctfFalta==='atrasada') at.push(`${f}: no se cargaron los datos de Contífico.`);
  if(!x.todos&&x.tcSinExp!=null&&x.tcSinExp>TOL_TC) at.push(`${f}: el lote Datafast tiene ${money(x.tcSinExp)} sin factura ni explicación.`);
  if(x.pend.n) at.push(`${f}: ${x.pend.n} cobro(s) sin factura por ${money(x.pend.c)}. Hay que facturarlos.`);
  if(d.ag.pagos_sin_recibo) at.push(`${f}: ${d.ag.pagos_sin_recibo} pago(s) sin recibo.`);
  if(d.anulados) at.push(`${f}: ${d.anulados} movimiento(s) anulado(s).`);
  return at;
}
// Ventas por área y caja contra Contífico, solo de días cerrados (ver unirContifico).
function htmlContifico(d,x){
  const caja='<div class="cmp"><h4>Comparación con Contífico</h4>';
  if(!d.ctf) return caja+`<p class="muted small">${{abierta:'Aparece cuando la caja de este día esté cerrada.',error:'No se pudo leer. Toca Actualizar.',
    atrasada:'No se cargaron los datos de este día.',espera:'Los datos llegan a las 4:30 de la madrugada, cuando termina el día.'}[d.ctfFalta]}</p></div>`;
  const c=d.ctf, reg=d.reg||{ef:0,tc:0,tr:0}, A=c.areas||{}, suma=k=>Object.values(A).reduce((a,r)=>a+r[k],0), otras=Object.values(A).some(r=>r.otras_c);
  const areas=['Hospedaje','Restaurante','Spa','Tienda',...(A['Sin clasificar']?['Sin clasificar']:[])];
  const dif=(n,tol,tc)=>{ const mal=Math.abs(n)>tol; return `<td class="${mal?'bad':'ok'}"><b>${money(n)}</b><small>${!mal?'cuadra':tc?(n>0?'falta facturar':'facturado de más'):n<0?'falta anotar':'anotado de más'}</small></td>`; };
  const suT=l=>(l||[]).reduce((t,q)=>t+q.monto_c,0);
  const f=[['Efectivo',d.ag.ef_f+reg.ef+x.k.ef,c.contifico.ef,TOL_EF,x.k.ef],...(x.falta==null?[]:[['Tarjeta',x.falta+c.contifico.tc,c.contifico.tc,TOL_TC,x.porLote?x.falta+c.contifico.tc-d.lote_c:x.k.tc-suT(d.cruS),x.porLote?'lote':'']]),['Transf.',d.ag.tr_f+reg.tr+x.k.tr,c.contifico.tr,TOL_TR,x.k.tr]];
  const conK=(a,q,que)=>`<td>${money(a)}${q?`<small>${que||'anotado'} ${money(a-q)}</small>`:''}</td>`, corr=d.corr;
  const tot=i=>f.reduce((a,r)=>a+r[i],0);
  const notas=[x.falta==null?'Este día no tiene lote ni tarjeta anotada: la tarjeta no se compara.':'',
    ...(d.cruS||[]).map(q=>`${money(q.monto_c)} con tarjeta de este día se facturaron el ${diaCorto(q.en)} (factura ${q.factura.slice(-5)}).`),
    x.porLote&&d.ag.tc_s?`${money(d.ag.tc_s)} con tarjeta se anotaron sin factura: van aparte, en Pendientes de facturar.`:'',
    c.mixto_c?`${money(c.mixto_c)} se cobraron de otra forma en Contífico y no entran en la tabla.`:'',c.por_cobrar_c?`${money(c.por_cobrar_c)} facturados siguen por cobrar.`:'',
    c.sin_autorizar_c?`${money(c.sin_autorizar_c)} están en documentos que el SRI todavía no autoriza: salen en "Otras facturas" y no en la comparación.`:'',
    (c.sin_clasificar||[]).length?`Sin área asignada: ${c.sin_clasificar.join('; ')}.`:''].filter(Boolean);
  return caja+`<div class="dos">
    ${x.todos?`<table class="t-caja"><caption>Lo cobrado en la caja contra lo facturado</caption><thead><tr><th scope="col">Pago</th><th scope="col">Caja</th><th scope="col">Contífico</th><th scope="col">Diferencia</th></tr></thead>
      <tbody>${f.map(([n,a,b,t,q,que])=>`<tr><th scope="row">${n}</th>${conK(a,q,que)}<td>${money(b)}</td>${dif(a-b,t,n==='Tarjeta')}</tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><td>${money(tot(1))}</td><td>${money(tot(2))}</td><td>${money(tot(1)-tot(2))}</td></tr></tfoot></table>`:''}
    <table class="t-areas"><caption>Ventas por área, según las facturas</caption><thead><tr><th scope="col">Área</th><th scope="col">${otras?'Facturas de la caja':'Ventas'}</th>${otras?'<th scope="col">Otras facturas (agencias)</th>':''}</tr></thead>
      <tbody>${areas.map(n=>{const r=A[n]||{caja_c:0,otras_c:0}; return `<tr><th scope="row">${n}</th><td>${money(r.caja_c)}</td>${otras?`<td>${money(r.otras_c)}</td>`:''}</tr>`;}).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><td>${money(suma('caja_c'))}</td>${otras?`<td>${money(suma('otras_c'))}</td>`:''}</tr></tfoot></table></div>
    ${d.prop?`<div class="aviso warn cruce"><p>Faltan ${money(x.falta)} por facturar en tarjeta, y el ${esc(diaCorto(d.prop.en))} hay una factura en tarjeta por ${d.prop.monto_c===x.falta?'ese mismo monto':money(d.prop.monto_c)}: la ${esc(d.prop.factura.slice(-5))}.${d.prop.sobra?'':' Ese otro día no sobra tarjeta: confirma que no sea una venta de ese día.'}</p><button class="btn sm" data-act="cruce" data-f="${d.fecha}">Es la misma: confirmar</button></div>`:''}
    <p class="muted small">${notas.map(t=>esc(t)+'<br>').join('')}Datos de Contífico del ${esc(diaCorto(fmtDia.format(new Date(c.cargado_at))))} a las ${hora(c.cargado_at)}.</p>
    ${corr&&corr.lista.length?`<div><p class="lbl">Correcciones</p><ul class="ajs">${corr.lista.map(a=>`<li><span class="${a.deshecha?'nulo':''}">${esc(textoAjuste(a))}</span><span class="bots">${a.deshecha||a.tipo==='factura'?'':`<button class="btn link" data-act="deshacer" data-f="${d.fecha}" data-id="${a.id}">Deshacer</button>`}</span>
      <small>${deQueDia(a)?'':esc(a.motivo)+' · '}aprobó ${esc(a.por)} el ${esc(diaCorto(fmtDia.format(new Date(a.at))))} a las ${hora(a.at)}${a.deshecha?` · deshecha por ${esc(a.deshecha.por)}: ${esc(a.deshecha.motivo)}`:''}</small></li>`).join('')}</ul></div>`:''}
    ${corr&&x.todos?`<div><button class="btn sm" data-act="revisar" data-f="${d.fecha}">Revisar y corregir</button></div>`:''}</div>`;
}
/* ---------- correcciones de días cerrados ----------
   Lo que anotó el cajero no cambia: cada corrección se guarda al lado, con el valor anterior, y vale con el PIN de administración. */
function textoAjuste(a){
  const fac=a.factura?`, factura ${a.factura.slice(-5)}`:'', f=x=>x.toLowerCase();
  const de=deQueDia(a); if(de) return `Factura ${a.factura.slice(-5)} por ${money(a.monto_c)} en tarjeta: es del ${diaCorto(de)}`;
  if(a.tipo==='agrega') return `Agregar ${money(a.monto_c)} por ${f(a.forma)}${fac}`;
  if(a.tipo==='quita') return `Quitar ${money(a.monto_antes_c)} por ${f(a.forma_antes)}`;
  if(a.tipo==='factura') return `Marcar como facturado ${money(a.monto_c)} por ${f(a.forma)}${fac}`;
  return (a.forma===a.forma_antes?`Cambiar ${f(a.forma)} de ${money(a.monto_antes_c)} a ${money(a.monto_c)}`:a.monto_c===a.monto_antes_c?`Cambiar ${money(a.monto_c)} de ${f(a.forma_antes)} a ${f(a.forma)}`:`Cambiar ${money(a.monto_antes_c)} por ${f(a.forma_antes)} a ${money(a.monto_c)} por ${f(a.forma)}`)+fac;
}
const efecto=i=>{ const d={Efectivo:0,Tarjeta:0,Transferencia:0}; if(i.forma) d[i.forma]+=i.monto_c; if(i.forma_antes&&i.tipo!=='factura') d[i.forma_antes]-=i.monto_antes_c; return d; };
// Solo propone lo que se puede sostener: mismo monto en los dos lados, o una factura sin nada en la caja que pudiera ser ella,
// y siempre que a esa forma de pago le falte de verdad ese monto (si no, puede estar dentro de un total del día).
// Lo dudoso (montos parecidos, totales del día) no se propone: queda en la lista para que lo decida administración.
function sugerir(r){
  const items=[], dif={...r.dif}, avisos=r.avisos=[], usado=new Set(), cj=r.caja.filter(c=>c.editable), libres=new Set(cj);
  const total=d=>Object.values(d).reduce((a,x)=>a+Math.abs(x),0);
  let lote=r.loteDif;   // días anotados cobro por cobro: una corrección no puede alejar la tarjeta del lote, que es lo que de verdad se cobró
  const probar=i=>{ if(dif[i.forma]>TOL_TR-i.monto_c) return false; const e=efecto(i), n={}; for(const k in dif) n[k]=dif[k]+e[k]; if(total(n)>total(dif)) return false;
    if(lote!=null&&i.tipo==='cambia'&&e.Tarjeta){ if(Math.abs(lote-e.Tarjeta)>Math.abs(lote)+TOL_TC){ avisos.push(`La factura ${i.factura.slice(-5)} (${money(i.monto_c)}) está en Contífico por ${i.forma.toLowerCase()} y en la caja por ${i.forma_antes.toLowerCase()}, pero el lote Datafast coincide con la caja. Revisa la forma de pago en Contífico.`); return false; } lote-=e.Tarjeta; }
    Object.assign(dif,n); items.push({sel:false,...i}); return true; };
  const ct=r.contifico.map((x,i)=>({...x,i})).filter(x=>!x.marcada);
  for(const x of ct){ const p=r.pendientes.find(p=>p.forma===x.forma&&p.monto_c===x.monto_c&&!items.some(i=>i.mov===p.mov));
    if(p&&probar({tipo:'factura',mov:p.mov,forma:x.forma,monto_c:x.monto_c,forma_antes:p.forma,monto_antes_c:p.monto_c,factura:x.factura,motivo:`Se anotó sin factura el ${diaCorto(p.fecha)} (${p.detalle}) y ya la tiene.`})) usado.add(x.i); }
  for(const x of ct){ if(usado.has(x.i)||(r.porLote&&x.forma==='Tarjeta')) continue; const c=[...libres].find(c=>c.monto_c===x.monto_c&&c.forma!==x.forma&&!c.sin_autorizar);
    if(c&&probar({tipo:'cambia',mov:c.mov,forma:x.forma,monto_c:x.monto_c,forma_antes:c.forma,monto_antes_c:c.monto_c,factura:x.factura,motivo:`En Contífico la factura se pagó por ${x.forma.toLowerCase()}.`})){ usado.add(x.i); libres.delete(c); } }
  for(const x of ct){ if(usado.has(x.i)||x.forma==='Tarjeta'||[...libres].some(c=>c.forma===x.forma&&!c.sin_autorizar)) continue;
    if(probar({tipo:'agrega',mov:null,forma:x.forma,monto_c:x.monto_c,factura:x.factura,motivo:'Está en Contífico y no se anotó en la caja.'})) usado.add(x.i); }
  return items;
}
// Si al agregar un cobro sobra plata en otra forma de pago, puede ser ese mismo cobro anotado donde no era: agregarlo lo contaría dos veces.
function sobrantes(r,items){
  const ag=items.filter(i=>i.tipo==='agrega'), d={...r.dif}; if(!ag.length) return [];
  items.filter(i=>i.sel&&i.tipo!=='agrega').forEach(i=>{const e=efecto(i); for(const k in d) d[k]+=e[k];});
  return Object.keys(d).filter(k=>d[k]>TOL_TC&&ag.some(i=>i.forma!==k)).map(k=>`${money(d[k])} en ${k.toLowerCase()}`);
}
async function abrirRevision(fecha){
  const r=await API.revision(ADM.p.id,ADM.pin,fecha); if(!ADM) return;
  if(!r.ok){ errGlobal=r.error; pintar(); errGlobal=''; return; }
  const dia=ADM.data.dias.find(d=>d.fecha===fecha), x=cuentas(dia,ADM.data.modo);
  if(x.falta!=null) r.dif.Tarjeta=x.falta;   // con el lote y con lo que se facturó otro día
  r.porLote=x.porLote; r.loteDif=x.porLote?null:x.tcVsLote;
  flow={tipo:'corregir',paso:'revision',p:null,pin:'',err:'',d:{fecha,r,items:sugerir(r),ed:null}}; pintar(); if(window.scrollTo) try{window.scrollTo(0,0);}catch(e){}
}
function agregarManual(f){
  const e=f.d.ed, c=f.d.r.caja.find(x=>x.mov===e.mov), mot=e.motivo.trim(), m=e.modo==='quita'?null:cents(e.monto);
  if(e.modo!=='quita'&&!(m>0)) return avisa('Revisa el monto: solo números, por ejemplo 12.50.');
  if(e.modo!=='quita'&&m===c.monto_c&&e.forma===c.forma) return avisa('Cambia la forma de pago o el monto.');
  if(!mot) return avisa('Escribe por qué se corrige.');
  f.d.items=f.d.items.filter(i=>i.mov!==e.mov);
  f.d.items.push({sel:true,tipo:e.modo==='quita'?'quita':'cambia',mov:e.mov,forma:e.modo==='quita'?null:e.forma,monto_c:m,forma_antes:c.forma,monto_antes_c:c.monto_c,factura:'',motivo:mot});
  f.d.ed=null; f.err=''; pintar();
}
function htmlRevision(f){
  const {r,items,ed,fecha}=f.d, sel=items.filter(i=>i.sel), con={...r.dif}; sel.forEach(i=>{const e=efecto(i); for(const k in con) con[k]+=e[k];});
  const enLista=m=>items.some(i=>i.mov===m), facs=x=>items.some(i=>i.factura===x.factura&&i.forma===x.forma);
  const dia=ADM&&ADM.data&&ADM.data.dias.find(d=>d.fecha===fecha), x=dia?cuentas(dia,ADM.data.modo):null, dEf=con.Efectivo-r.dif.Efectivo - sel.filter(i=>i.tipo==='factura'&&i.forma==='Efectivo').reduce((a,i)=>a+i.monto_c,0);
  const sobra=sobrantes(r,items), cls=n=>Math.abs(n)>TOL_TC?'bad':'ok', cajaL=r.caja.filter(c=>!enLista(c.mov)||c.mov==null), ctL=r.contifico.map((c,i)=>({...c,i})).filter(c=>c.forma!=='Tarjeta'&&!facs(c)), tj=r.porLote?[]:r.contifico.filter(c=>c.forma==='Tarjeta'&&!facs(c));
  const edita=c=>`<form class="ed">${ed.modo==='quita'?'':`<div class="campo"><label for="ed-forma">Forma de pago</label><select id="ed-forma" data-ed="forma">${FORMAS.filter(o=>!r.porLote||o!=='Tarjeta').map(o=>`<option${o===ed.forma?' selected':''}>${o}</option>`).join('')}</select></div>
      <div class="campo"><label for="ed-monto">Monto correcto</label><input type="text" inputmode="decimal" id="ed-monto" data-ed="monto" autocomplete="off" value="${esc(ed.monto)}"></div>`}
      <div class="campo ancho"><label for="ed-motivo">¿Por qué?</label><input type="text" id="ed-motivo" data-ed="motivo" autocomplete="off" maxlength="200" value="${esc(ed.motivo)}"></div>
      <button type="button" class="btn sm pri" data-act="edOk">Añadir a la lista</button><button type="button" class="btn sm" data-act="edCerrar">Cancelar</button></form>`;
  return `<div class="corr bloque"><p><b>${esc(diaLargo(fecha))}.</b> Marca lo que quieras corregir y apruébalo con tu PIN. Lo que anotó el cajero no se borra.</p>
    <div class="cmp" style="border-top:0;padding-top:0"><table><caption>Diferencia con Contífico</caption><thead><tr><th scope="col">Pago</th><th scope="col">Ahora</th><th scope="col">Con lo marcado</th></tr></thead>
      <tbody>${FORMAS.map(k=>`<tr><th scope="row">${k}</th><td class="${cls(r.dif[k])}">${money(r.dif[k])}</td><td class="${cls(con[k])}"><b>${money(con[k])}</b></td></tr>`).join('')}</tbody></table></div>
    <div><h3>Correcciones propuestas</h3>${items.length?items.map((i,n)=>`<label class="chk sug"><input type="checkbox" data-sug="${n}" ${i.sel?'checked':''}><span>${esc(textoAjuste(i))}</span><small>${esc(i.motivo)}${i.tipo==='factura'?' No se puede deshacer.':''}</small></label>`).join(''):'<p class="muted">No hay ninguna segura. Revisa abajo lo que no coincide.</p>'}${r.avisos.map(t=>`<p class="aviso warn">${esc(t)}</p>`).join('')}
      ${r.porLote?'<p class="muted small">La tarjeta sale del lote y no se corrige. Si un cobro se anotó en otra forma y en realidad fue con tarjeta, quítalo: ya está dentro del lote.</p>':''}</div>
    ${sobra.length?`<p class="aviso warn" id="ojo-doble">Antes de agregar: este día sobran ${sobra.join(' y ')}. Confirma que ese cobro no se anotó ahí, porque se contaría dos veces.</p>`:''}
    ${dEf&&x&&x.difCaja!=null?`<p class="aviso warn">Cambia el efectivo del día: la diferencia del cajón pasa de ${money(x.difCaja)} a ${money(x.difCaja-dEf)}. El conteo del cierre sigue igual.</p>`:''}
    <p class="err">${esc(f.err)}</p>
    <button class="btn pri" data-act="okCorregir" ${sel.length?'':'disabled'}>${sel.length?`Aprobar ${sel.length} ${sel.length===1?'corrección':'correcciones'}`:'Marca al menos una'}</button>
    ${cajaL.length||ctL.length||tj.length?`<div><h3>Lo que no coincide</h3><p class="muted small">No lo propongo porque no es seguro. Compáralo con los comprobantes.</p>
      ${cajaL.length?`<p class="lbl">Anotado en la caja</p><ul class="ajs">${cajaL.map(c=>`<li><span>${money(c.monto_c)} · ${esc(c.forma.toLowerCase())}</span><span class="bots">${c.editable?`<button class="btn link" data-act="edAbrir" data-modo="cambia" data-mov="${c.mov}" data-forma="${c.forma}" data-monto="${c.monto_c}">Cambiar</button><button class="btn link" data-act="edAbrir" data-modo="quita" data-mov="${c.mov}" data-forma="${c.forma}" data-monto="${c.monto_c}">Quitar</button>`:''}</span>
        <small>${c.mov==null||c.ajuste?'Es una corrección ya aprobada.':`${hora(c.hora)} · anotó ${esc(c.por)}${c.detalle?' · '+esc(c.detalle):''}${c.sin_autorizar?' · en Contífico está en un documento que el SRI no ha autorizado':''}${!c.editable?' · se anotó sin factura y se marcó como facturado este día':''}`}</small>${ed&&ed.mov===c.mov&&c.editable?edita(c):''}</li>`).join('')}</ul>`:''}
      ${ctL.length||tj.length?`<p class="lbl" style="margin-top:12px">Facturado en Contífico</p><ul class="ajs">${ctL.map(c=>`<li><span>${money(c.monto_c)} · ${esc(c.forma.toLowerCase())} · factura ${esc(c.factura.slice(-5))}</span><span class="bots">${c.marcada?'':`<button class="btn link" data-act="ctAgregar" data-i="${c.i}">Agregar</button>`}</span>${c.marcada?`<small>Ya está en la caja: se anotó sin factura y se marcó como facturado el ${esc(diaCorto(c.marcada))}.</small>`:''}</li>`).join('')}
        ${tj.length?`<li><span>${money(tj.reduce((a,c)=>a+c.monto_c,0))} · tarjeta · ${tj.length} ${tj.length===1?'factura':'facturas'}</span><small>La tarjeta se suele anotar como un total del día: si no cuadra, cambia ese total.</small></li>`:''}</ul>`:''}</div>`:''}</div>`;
}
// Cuánto falta facturar en tarjeta en todos los días ya comparados. Lo facturado de más un día compensa lo que faltó otro.
function htmlPorFacturar(filas,D){
  const l=filas.filter(({x})=>x.falta!=null); if(!l.length) return '';
  const n=l.reduce((a,{x})=>a+x.falta,0), p=D.sin_factura.filter(m=>m.forma==='Tarjeta').reduce((a,m)=>a+m.monto_c,0), ult=diaCorto(l[0].d.fecha), pri=diaCorto(l[l.length-1].d.fecha);
  return `<div class="panel" id="porFacturar"><div class="fila"><h2>${n<-TOL_TC?'Facturado de más en tarjeta':'Falta facturar en tarjeta'}</h2><b class="num tot ${Math.abs(n)>TOL_TC?'bad':'ok'}">${money(n<-TOL_TC?-n:n)}</b></div>
    <p class="muted small">${l.length===1?`Solo el ${esc(ult)}`:`Suma del ${esc(pri)} al ${esc(ult)}`}: lo cobrado con tarjeta menos lo facturado con tarjeta en Contífico. Es un monto por revisar: una parte puede estar facturada con otra forma de pago.${l.length>1?' Lo facturado de más un día compensa lo que faltó otro.':''}${p?` Aparte, ${money(p)} con tarjeta están en Pendientes de facturar.`:''}</p></div>`;
}
function htmlAdmin(){
  if(!ADM) return `<div class="panel"><h2>Administración</h2><p>Aquí se ven las diferencias de cada día, los cobros sin factura y los PIN. Entra con tu PIN de administración.</p><button class="btn pri" data-act="admEntrar">Entrar</button></div>`;
  if(!ADM.data) return `<div class="panel"><p class="${ADM.err?'aviso bad':'muted'}">${esc(ADM.err||'Cargando…')}</p>${ADM.err?'<button class="btn" data-act="admRecargar">Reintentar</button>':''}</div>`;
  const D=ADM.data, filas=D.dias.map(d=>({d,x:cuentas(d,D.modo)}));
  const at=filas.flatMap(({d,x})=>alertas(d,x,D.hoy));
  const totEnt=D.entregas.reduce((a,e)=>a+e.monto_c-(e.puso_c||0),0), hayPuso=D.entregas.some(e=>e.puso_c);   // neto: lo que recibió administración menos lo que puso
  const v=(x,cls)=>x==null?'<b class="muted">Pendiente</b>':`<b class="num ${cls||''}">${money(x)}</b>`;
  const sem=(x,tol)=>x==null?'':(Math.abs(x)>tol?'bad':'ok');
  let h=`<div class="panel"><div class="fila"><h2>Lo que necesita tu atención</h2><span class="fila"><button class="btn sm" data-act="admRecargar">Actualizar</button><button class="btn sm" data-act="admSalir">Salir</button></span></div>
    <p class="muted small">Últimos 14 días. El cajero no ve esta pantalla ni las diferencias.</p>
    ${at.length?`<ul class="at">${at.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:'<p class="aviso ok">Nada pendiente.</p>'}</div>
    ${htmlPorFacturar(filas,D)}
    <div class="panel"><div class="fila"><h2>Entregado a administración</h2><b class="num" style="font-family:var(--font-d);font-size:1.4rem">${money(totEnt)}</b></div>
    ${hayPuso?'<p class="muted small">Neto: lo que cada uno recibió del cajón menos lo que puso.</p>':''}
    ${D.entregas.length?`<dl class="resumen num">${D.entregas.map(e=>`<dt>${esc(e.recibe)}${e.puso_c?` <span class="muted small">· recibió ${money(e.monto_c)} · puso ${money(e.puso_c)}</span>`:''}</dt><dd>${money(e.monto_c-(e.puso_c||0))}</dd>`).join('')}</dl>`:'<p class="muted">Sin entregas en estos días.</p>'}</div>
    <div class="panel"><h2>Pendientes de facturar</h2>${D.sin_factura.length?'<div>'+D.sin_factura.map(m=>`<div class="mov f"><span class="muted num small">${esc(diaCorto(m.fecha))}</span><span class="q">${esc(m.detalle)}</span><span class="m num q">${money(m.monto_c)}</span><span class="d">${esc(m.forma)} · ${esc(m.motivo||'')} · anotó ${esc(m.por)} a las ${hora(m.hora)}</span></div>`).join('')+'</div>':'<p class="muted">No hay cobros pendientes de facturar.</p>'}</div>`;
  h+=filas.map(({d,x})=>`<div class="panel dia" id="dia-${d.fecha}"><div class="fila"><h3>${esc(diaLargo(d.fecha))}</h3><span class="pill ${d.cerrada?'off':'on'}">${d.cerrada?'Cerrada por '+esc(d.cerrada_por):'Abierta'}</span></div>
      <div class="kv">
        <div><span>Abrió ${esc(d.abierta_por)} con</span>${v(d.apertura_c)}</div>
        <div><span>Efectivo anotado</span>${v(x.efAnot)}</div>
        <div><span>Pagos desde el cajón</span>${v(d.ag.pagos)}</div>
        ${x.aportes?`<div><span>Puso administración</span>${v(x.aportes)}</div>`:''}
        <div><span>Entregas a administración</span>${v(x.entregas)}</div>
        <div><span>Contado al cierre</span>${v(d.cierre_c)}</div>
        <div><span>Diferencia de efectivo</span>${v(x.difCaja,sem(x.difCaja,TOL_EF))}</div>
        <div><span>Pendiente de facturar</span>${v(x.pend.c,x.pend.c>0?'bad':'ok')}</div>
        <div><span>Lote Datafast</span>${v(d.lote_c)}</div>
        ${!x.todos||d.ag.tc_f?`<div><span>Tarjeta anotada</span>${v(x.tcAnot)}</div>`:''}
        ${x.todos?`<div><span>${x.falta<-TOL_TC?'Facturado de más en tarjeta':'Falta facturar en tarjeta'}</span>${v(x.falta==null?null:x.falta<-TOL_TC?-x.falta:x.falta,sem(x.falta,TOL_TC))}</div>`:`<div><span>Tarjeta sin explicar</span>${v(x.tcSinExp,sem(x.tcSinExp,TOL_TC))}</div>`}
      </div>${htmlContifico(d,x)}</div>`).join('');
  h+=`<div class="panel"><h2>PIN de cada persona</h2><p class="muted small">El PIN de caja es de 2 números y sirve para saber quién anotó. El de administración es de 4. Tú los creas o los cambias aquí; nadie más puede.</p>
    ${pinEdit&&pinEdit.ok?`<p class="aviso ok">${esc(pinEdit.ok)}</p>`:''}
    <div>${E.personas.map(p=>`<div class="persona"><span><b>${esc(p.nombre)}</b> <span class="muted small">· ${p.rol==='admin'?'administración':'caja'} · ${p.tiene_pin?'con PIN':'sin PIN'}</span></span>
      <button class="btn sm" data-act="pinEdit" data-p="${p.id}">${p.tiene_pin?'Cambiar PIN':'Crear PIN'}</button>
      ${pinEdit&&pinEdit.id===p.id?`<form><div class="campo"><label for="f-np1">PIN nuevo (${largoPin(p)} números)</label><input type="password" inputmode="numeric" maxlength="${largoPin(p)}" id="f-np1" autocomplete="off"></div><div class="campo"><label for="f-np2">Repítelo</label><input type="password" inputmode="numeric" maxlength="${largoPin(p)}" id="f-np2" autocomplete="off"></div><button type="button" class="btn sm pri" data-act="pinGuardar">Guardar</button><button type="button" class="btn sm" data-act="pinCancel">Cancelar</button><p class="err" id="errPin" style="grid-column:1 / -1"></p></form>`:''}
    </div>`).join('')}</div></div>`;
  return h;
}

/* ---------- arranque ---------- */
refrescar();
// Si hay otra pantalla usando la caja, esta se pone al día sola (cuando nadie está a mitad de un registro).
const escribiendo=()=>{const a=document.activeElement; return !!(a&&a.dataset&&a.dataset.g)};
setInterval(()=>{ if(!flow&&vista==='caja'&&!document.hidden&&!escribiendo()) refrescar(); }, 60000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&!flow&&vista==='caja'&&!escribiendo()) refrescar(); });
