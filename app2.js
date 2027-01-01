/* ---------- pasos: quién, PIN, datos, listo ---------- */
const TIT={abrir:'Abrir caja',turno:'¿Quién va a anotar?',aporte:'Ingreso de administración',entrega:'Entrega a administración',cerrar:'Cerrar caja',anular:'Anular un movimiento',facturado:'Marcar como facturado',admin:'Administración'};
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
function htmlFlow(){
  const f=flow; let c='';
  const chips=(grupo,ops,sel,valor=o=>o,texto=o=>o)=>`<div class="chips" data-grupo="${grupo}">${ops.map(o=>`<button type="button" class="chip" data-act="chip" data-k="${esc(valor(o))}" aria-pressed="${String(sel)===String(valor(o))}">${esc(texto(o))}</button>`).join('')}</div>`;
  if(f.paso==='quien'){
    const lista=f.tipo==='admin'?E.personas.filter(p=>p.rol==='admin'):E.personas;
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
      <div style="display:flex;flex-direction:column;gap:8px">${DEN.map(([v,l])=>`<div class="den"><b>${l}</b><button class="btn" data-act="den" data-v="${v}" data-s="-1" aria-label="Uno menos de ${l}">−</button><input type="number" inputmode="numeric" min="0" step="1" id="den-${v}" data-den="${v}" value="${(f.d.den&&f.d.den[v])||''}" placeholder="0"><button class="btn" data-act="den" data-v="${v}" data-s="1" aria-label="Uno más de ${l}">+</button><span class="sub num" id="sub-${v}"></span></div>`).join('')}</div>
      <div class="total"><span>Total contado</span><b class="num" id="totConteo">$0.00</b></div>
      <p class="err">${esc(f.err)}</p><button class="btn pri" data-act="okConteo">${f.tipo==='abrir'?'Abrir caja con este conteo':'Seguir'}</button>`;
  } else if(f.paso==='lote'){
    c=`<p><b>Cierre de lote del Datafast.</b> Haz el cierre de lote en el datáfono y escribe el total que sale en el papel.</p>
      <div class="campo"><label for="f-lote">Total del lote</label><input class="monto num" type="text" inputmode="decimal" autocomplete="off" id="f-lote" placeholder="0.00" data-foco></div>
      <p class="muted small">Si no hubo ningún cobro con tarjeta, escribe 0.${f.d.tardio?' Si ya no tienes el papel de ese día, déjalo vacío.':''}</p>
      <p class="err">${esc(f.err)}</p><button class="btn pri" data-act="okLote">Seguir</button>`;
  } else if(f.paso==='retiro'){
    const rs=receptores(); if(f.d.recibe==null&&rs.length) f.d.recibe=rs[0].id;
    c=`<p>Contaste <b class="num">${money(f.d.conteo)}</b>.</p>
      <div class="campo"><label for="f-monto">¿Cuánto sacas ahora del cajón?</label><input class="monto num" type="text" inputmode="decimal" autocomplete="off" id="f-monto" placeholder="0.00" data-foco></div>
      <p class="muted small">Lo que no saques queda en el cajón para mañana. Si no sacas nada, déjalo en 0.</p>
      <div class="campo"><span class="lbl">¿Quién recibe lo que sale?</span>${chips('recibe',rs,f.d.recibe,o=>o.id,o=>o.nombre)}</div>
      <p class="err">${esc(f.err)}</p><button class="btn pri" data-act="okRetiro">Seguir</button>`;
  } else if(f.paso==='confirma'){
    const cj=cajon(), dif=cj?f.d.conteo-cj.debe:null;
    c=`<p><b>Revisa antes de cerrar.</b></p><dl class="resumen num">${cj?`<dt>Debería haber</dt><dd>${money(cj.debe)}</dd>`:''}<dt>Efectivo contado</dt><dd>${money(f.d.conteo)}</dd><dt>Lote Datafast</dt><dd>${f.d.lote==null?'Sin dato':money(f.d.lote)}</dd><dt>Sale ahora del cajón</dt><dd>${money(f.d.retiro)}${f.d.retiro>0?' · '+esc(persona(f.d.recibe).nombre):''}</dd><dt>Queda para mañana</dt><dd>${money(f.d.conteo-f.d.retiro)}</dd></dl>
      ${dif==null?'':(dif===0?'<p class="aviso ok">Cuadra con lo anotado.</p>':`<p class="aviso warn">${dif>0?'Sobran':'Faltan'} ${money(Math.abs(dif))} frente a lo anotado. Revisa si falta anotar algo o vuelve a contar. Si cierras así, la diferencia queda registrada.</p>`)}
      <p class="err">${esc(f.err)}</p><button class="btn pri" data-act="okCerrar">Cerrar caja</button><button class="btn" data-act="volverConteo">Volver a contar</button>`;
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
  } else if(f.paso==='listo'){
    c=`<p class="aviso ok">${esc(f.d.msg)}</p>${f.d.abrirHoy!=null?`<p class="err">${esc(f.err)}</p><button class="btn pri" data-act="abrirMismo">Abrir la caja de hoy con ${money(f.d.abrirHoy)}</button>`:''}<button class="btn ${f.d.abrirHoy!=null?'':'pri'}" data-act="fin" data-foco>Listo</button>`;
  }
  return `<div class="panel estrecho"><div class="fila"><h2>${TIT[f.tipo]}</h2>${f.paso!=='listo'?'<button class="btn link" data-act="fin">Cancelar</button>':''}</div>${c}</div>`;
}
let ENTRA='ent';   // desde qué lista se tocó "anotar": ahí va el cursor al entrar
function alEntrar(){ const g=ENTRA; ENTRA='ent'; const f=HOJA[g].find(x=>filaVacia(g,x))||HOJA[g][0]; if(f) enfocar(g,f.k,g==='ent'?'ef':'det'); }
async function trasPin(){
  const f=flow; f.err='';
  if(f.tipo==='admin'){ ADM={p:f.p,pin:f.pin,data:null}; flow=null; vista='admin'; pintar(); await cargarAdmin(); return; }
  if(f.tipo==='turno'){ TURNO={p:f.p,pin:f.pin}; ULTIMO=null; flow=null; pintar(); alEntrar(); return; }
  if(f.tipo==='abrir'||f.tipo==='cerrar'){ f.paso='conteo'; f.d.tardio=E.estado==='atrasada'; }
  else f.paso=f.tipo;
  pintar();
}
function leerConteo(){ const den={}; let t=0, malo=false; document.querySelectorAll('[data-den]').forEach(i=>{ const txt=i.value.trim(); if(txt==='') return; const n=Number(txt); if(!Number.isInteger(n)||n<0||n>5000){malo=true;return;} if(n){den[i.dataset.den]=n; t+=n*Number(i.dataset.den);} }); return {den,t,malo}; }
function recalc(){ const {den,t}=leerConteo(); DEN.forEach(([v])=>{$('#sub-'+v).textContent=den[v]?money(den[v]*v):''}); $('#totConteo').textContent=money(t); }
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
  if(!ms.length) return {falta:'Escribe el monto en Efectivo, Tarjeta o Transferencia.',c:'ef'};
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
    if(f.tipo==='abrir'){ const r=await enviar(b,()=>API.abrir(f.p.id,f.pin,den)); if(!r) return; TURNO={p:f.p,pin:f.pin}; ULTIMO=null; await refrescarSilencioso(); listo(`Caja abierta con ${money(r.apertura_c)}.`); }
    else { f.err=''; f.paso='lote'; pintar(); }
  }
  else if(a==='okLote'){
    const v=$('#f-lote').value.trim(); const l=v===''?null:cents(v);
    if(l===null&&!f.d.tardio) return avisa('Escribe el total del lote. Si no hubo tarjeta, pon 0.');
    if(l!==null&&!(l>=0)) return avisa('Ese número no es válido.');
    f.d.lote=l; f.err=''; f.paso='retiro'; pintar();
  }
  else if(a==='okRetiro'){
    const v=$('#f-monto').value.trim(); const r=v===''?0:cents(v);
    if(!(r>=0)) return avisa('Ese número no es válido.');
    if(r>f.d.conteo) return avisa(`No puedes sacar más de lo que contaste (${money(f.d.conteo)}).`);
    if(r>0&&f.d.recibe==null) return avisa('Indica quién recibe lo que sale.');
    f.d.retiro=r; f.err=''; f.paso='confirma'; pintar();
  }
  else if(a==='volverConteo'){ f.err=''; f.paso='conteo'; pintar(); }
  else if(a==='okCerrar'){
    const d=f.d; const r=await enviar(b,()=>API.cerrar(f.p.id,f.pin,d.den,d.lote,d.retiro,d.retiro>0?d.recibe:null)); if(!r) return;
    TURNO=null; ULTIMO=null;
    await refrescarSilencioso();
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
      if(filaVacia(g,f)){ if(h[i+1]) enfocar(g,h[i+1].k,d.c); return; }
      if(leerFila(g,f).falta){ guardarFila(g,k); return; }
      ajustarHoja(); const sig=h[i+1], c=g==='sal'?'det':(['ef','tc','tr'].includes(d.c)?d.c:colMonto(f));   // entradas: baja en la misma columna, como en Excel; salidas: vuelve a Detalle
      if(!celda(g,sig.k,c)) pintar();
      enfocar(g,sig.k,c); guardarFila(g,k); return; }
    if((ev.key==='ArrowDown'||ev.key==='ArrowUp')&&ev.target.tagName==='INPUT'){ const o=h[i+(ev.key==='ArrowDown'?1:-1)]; if(o){ ev.preventDefault(); enfocar(g,o.k,celda(g,o.k,d.c)?d.c:colMonto(f)); } return; }
    if(ev.key==='Escape'){ ev.preventDefault(); Object.assign(f,filaNueva(g),{k:f.k}); NK--; AVISO[g]={ok:'',err:''}; pintar(); return; }
    return;
  }
  if(ev.key==='Enter'&&ev.target.tagName==='INPUT'){ const p=ev.target.closest('.persona')?$('[data-act=pinGuardar]'):$('#vista .btn.pri'); if(p){ev.preventDefault(); p.click();} }
});
document.addEventListener('input',ev=>{
  const d=ev.target.dataset; if(d.den) return recalc();
  if(!d.g) return;
  const g=d.g, h=HOJA[g], f=h.find(x=>x.k===Number(d.k)); if(!f) return;
  f[d.c]=ev.target.type==='checkbox'?ev.target.checked:ev.target.value;
  if(f.mal){ f.mal=false; const fila=ev.target.closest('.borr'); if(fila) fila.classList.remove('mal');
    if(!h.some(x=>x.mal)){ AVISO[g].err=''; const e=$(g==='ent'?'#q-errC':'#q-errP'); if(e) e.textContent=''; } }   // el aviso es de esa fila: se va con ella
  if(d.c==='sinf'){ if(!f.sinf){ f.mot=''; f.det=''; } pintar(); enfocar(g,f.k,f.sinf?'det':colMonto(f)); return; }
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
  unirContifico(r.dias,c); ADM.data=r; ADM.err=''; pintar();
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
// Las diferencias de cada día. Todo en centavos; null significa "todavía no se puede saber".
function cuentas(d,modo){
  const a=d.ag, todos=modo==='todos', c=d.contifico, reg=d.reg||{ef:0,tc:0,tr:0}, pend=d.pend||{n:0,c:0};
  const efAnot=a.ef_f+a.ef_s, tcAnot=a.tc_f+a.tc_s, apo=a.aportes||0;
  const difAp=d.quedo_antes_c==null?null:d.apertura_c-d.quedo_antes_c;
  const esperado=todos? d.apertura_c+efAnot+apo-a.pagos-a.ent_dia : (c? d.apertura_c+c.ef+a.ef_s+apo-a.pagos-a.ent_dia : null);
  const difCaja=d.cerrada&&esperado!=null? d.cierre_c-esperado : null;
  const efVsCont=todos&&c? c.ef-a.ef_f-reg.ef : null;                       // facturado en Contífico que no se anotó (+) o anotado de más (−)
  const tcVsLote=todos&&d.cerrada&&d.lote_c!=null? d.lote_c-tcAnot : null;   // lote contra lo anotado
  const tcVsCont=todos&&c? c.tc-a.tc_f-reg.tc : null;                       // lo mismo que efVsCont, con tarjeta
  const trVsCont=todos&&c? c.tr-a.tr_f-reg.tr : null;                       // y con transferencia
  const tcSinExp=d.cerrada&&d.lote_c!=null&&c? d.lote_c-(c.tc-reg.tc)-a.tc_s : null;  // lote sin factura ni explicación
  return {efAnot,tcAnot,difAp,esperado,difCaja,efVsCont,tcVsLote,tcVsCont,trVsCont,tcSinExp,todos,sinFactura:a.ef_s+a.tc_s+a.tr_s,pend,entregas:a.ent_dia+a.ent_cierre,aportes:apo};
}
function alertas(d,x,hoy){
  const f=diaCorto(d.fecha), at=[], ab=Math.abs;
  if(!d.cerrada&&d.fecha<hoy) at.push(`${f}: la caja no se cerró.`);
  if(d.tardio) at.push(`${f}: la caja se cerró al día siguiente.`);
  if(d.cerrada&&d.lote_c==null) at.push(`${f}: se cerró sin el lote Datafast.`);
  if(x.difAp) at.push(`${f}: al abrir había ${money(d.apertura_c)} y el día anterior quedaron ${money(d.quedo_antes_c)} (${x.difAp>0?'sobran':'faltan'} ${money(ab(x.difAp))}).`);
  if(x.difCaja!=null&&ab(x.difCaja)>TOL_EF) at.push(`${f}: ${x.difCaja>0?'sobran':'faltan'} ${money(ab(x.difCaja))} en efectivo frente a lo anotado.`);
  if(x.efVsCont!=null&&ab(x.efVsCont)>TOL_EF) at.push(x.efVsCont>0?`${f}: Contífico tiene ${money(x.efVsCont)} facturados en efectivo que no se anotaron en la caja.`:`${f}: se anotaron ${money(-x.efVsCont)} en efectivo "con factura" que Contífico no tiene.`);
  if(x.tcVsLote!=null&&ab(x.tcVsLote)>TOL_TC) at.push(x.tcVsLote>0?`${f}: el lote Datafast tiene ${money(x.tcVsLote)} más que los cobros con tarjeta anotados.`:`${f}: se anotaron ${money(-x.tcVsLote)} con tarjeta que no están en el lote Datafast.`);
  if(x.tcVsCont!=null&&ab(x.tcVsCont)>TOL_TC) at.push(x.tcVsCont>0?`${f}: Contífico tiene ${money(x.tcVsCont)} facturados con tarjeta que no se anotaron en la caja.`:`${f}: se anotaron ${money(-x.tcVsCont)} con tarjeta "con factura" que Contífico no tiene.`);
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
  const dif=(n,tol)=>{ const mal=Math.abs(n)>tol; return `<td class="${mal?'bad':'ok'}"><b>${money(n)}</b><small>${!mal?'cuadra':n<0?'falta anotar':'anotado de más'}</small></td>`; };
  const f=[['Efectivo',d.ag.ef_f+reg.ef,c.contifico.ef,TOL_EF],['Tarjeta',d.ag.tc_f+reg.tc,c.contifico.tc,TOL_TC],['Transf.',d.ag.tr_f+reg.tr,c.contifico.tr,TOL_TR]];
  const tot=i=>f.reduce((a,r)=>a+r[i],0);
  const notas=[c.mixto_c?`${money(c.mixto_c)} se cobraron de otra forma en Contífico y no entran en la tabla.`:'',c.por_cobrar_c?`${money(c.por_cobrar_c)} facturados siguen por cobrar.`:'',
    c.sin_autorizar_c?`${money(c.sin_autorizar_c)} están en documentos que el SRI todavía no autoriza: salen en "Otras facturas" y no en la comparación.`:'',
    (c.sin_clasificar||[]).length?`Sin área asignada: ${c.sin_clasificar.join('; ')}.`:''].filter(Boolean);
  return caja+`<div class="dos">
    ${x.todos?`<table class="t-caja"><caption>Lo anotado con factura contra lo facturado</caption><thead><tr><th scope="col">Pago</th><th scope="col">Caja</th><th scope="col">Contífico</th><th scope="col">Diferencia</th></tr></thead>
      <tbody>${f.map(([n,a,b,t])=>`<tr><th scope="row">${n}</th><td>${money(a)}</td><td>${money(b)}</td>${dif(a-b,t)}</tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><td>${money(tot(1))}</td><td>${money(tot(2))}</td><td>${money(tot(1)-tot(2))}</td></tr></tfoot></table>`:''}
    <table class="t-areas"><caption>Ventas por área, según las facturas</caption><thead><tr><th scope="col">Área</th><th scope="col">${otras?'Facturas de la caja':'Ventas'}</th>${otras?'<th scope="col">Otras facturas (agencias)</th>':''}</tr></thead>
      <tbody>${areas.map(n=>{const r=A[n]||{caja_c:0,otras_c:0}; return `<tr><th scope="row">${n}</th><td>${money(r.caja_c)}</td>${otras?`<td>${money(r.otras_c)}</td>`:''}</tr>`;}).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><td>${money(suma('caja_c'))}</td>${otras?`<td>${money(suma('otras_c'))}</td>`:''}</tr></tfoot></table></div>
    <p class="muted small">${notas.map(t=>esc(t)+'<br>').join('')}Datos de Contífico del ${esc(diaCorto(fmtDia.format(new Date(c.cargado_at))))} a las ${hora(c.cargado_at)}.</p></div>`;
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
    <div class="panel"><div class="fila"><h2>Entregado a administración</h2><b class="num" style="font-family:var(--font-d);font-size:1.4rem">${money(totEnt)}</b></div>
    ${hayPuso?'<p class="muted small">Neto: lo que cada uno recibió del cajón menos lo que puso.</p>':''}
    ${D.entregas.length?`<dl class="resumen num">${D.entregas.map(e=>`<dt>${esc(e.recibe)}${e.puso_c?` <span class="muted small">· recibió ${money(e.monto_c)} · puso ${money(e.puso_c)}</span>`:''}</dt><dd>${money(e.monto_c-(e.puso_c||0))}</dd>`).join('')}</dl>`:'<p class="muted">Sin entregas en estos días.</p>'}</div>
    <div class="panel"><h2>Pendientes de facturar</h2>${D.sin_factura.length?'<div>'+D.sin_factura.map(m=>`<div class="mov f"><span class="muted num small">${esc(diaCorto(m.fecha))}</span><span class="q">${esc(m.detalle)}</span><span class="m num q">${money(m.monto_c)}</span><span class="d">${esc(m.forma)} · ${esc(m.motivo||'')} · anotó ${esc(m.por)} a las ${hora(m.hora)}</span></div>`).join('')+'</div>':'<p class="muted">No hay cobros pendientes de facturar.</p>'}</div>`;
  h+=filas.map(({d,x})=>`<div class="panel dia"><div class="fila"><h3>${esc(diaLargo(d.fecha))}</h3><span class="pill ${d.cerrada?'off':'on'}">${d.cerrada?'Cerrada por '+esc(d.cerrada_por):'Abierta'}</span></div>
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
        <div><span>Tarjeta anotada</span>${v(x.tcAnot)}</div>
        <div><span>Tarjeta sin explicar</span>${v(x.tcSinExp,sem(x.tcSinExp,TOL_TC))}</div>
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
