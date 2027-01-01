
/* ============================================================
   Caja Miramelindo. La app no decide nada sobre el dinero:
   cada acción se manda al servidor, que valida y guarda.
   Sin configuración de servidor, funciona en modo demostración.
   ============================================================ */
const CFG = window.CAJA_CONFIG || null;
const TZ='America/Guayaquil', TOL_EF=200, TOL_TC=100, TOL_TR=100;
const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=c=>(c<0?'−':'')+'$'+(Math.abs(c)/100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g,',');
const cents=v=>{const t=String(v).trim().replace(',','.'); if(!/^\d+(\.\d{1,2})?$/.test(t)) return NaN; return Math.round(parseFloat(t)*100)};
const DEN=[[10000,'$100'],[5000,'$50'],[2000,'$20'],[1000,'$10'],[500,'$5'],[100,'$1'],[50,'50¢'],[25,'25¢'],[10,'10¢'],[5,'5¢'],[1,'1¢']];
const CONCEPTOS=['Gas','Colas y bebidas','Carrera o transporte','Insumos de cocina','Personal extra','Adelanto a trabajador','Proveedor','Mantenimiento','Otro'];
const PIDE_DETALLE=['Personal extra','Adelanto a trabajador','Proveedor','Otro'];
const COD={Efectivo:'ef',Tarjeta:'tc',Transferencia:'tr'};
const FORMAS=['Efectivo','Tarjeta','Transferencia'];
const MOTIVOS=['Huésped hospedado, se factura al salir','Cliente sin datos para la factura','Venta pequeña','Anticipo o reserva','Grupo o agencia, se factura después','Otro'];
const fmtDia=new Intl.DateTimeFormat('en-CA',{timeZone:TZ});
const hora=iso=>new Intl.DateTimeFormat('es-EC',{timeZone:TZ,hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(iso));
const diaLargo=f=>{const s=new Intl.DateTimeFormat('es-EC',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long'}).format(new Date(f+'T12:00:00Z'));return s.charAt(0).toUpperCase()+s.slice(1)};
const diaCorto=f=>new Intl.DateTimeFormat('es-EC',{timeZone:'UTC',weekday:'short',day:'2-digit',month:'2-digit'}).format(new Date(f+'T12:00:00Z'));
const masDias=(f,n)=>new Date(new Date(f+'T12:00:00Z').getTime()+n*864e5).toISOString().slice(0,10);
const fallo=(codigo,error)=>({ok:false,codigo,error});
// El PIN de caja es de 2 números (sirve para saber quién anota); el de administración, de 4.
const largoPin=p=>p&&p.rol==='admin'?4:2;

/* ---------- conexión con el servidor ---------- */
function remoto(){
  const llave=()=>{try{return localStorage.getItem('caja-llave')||''}catch(e){return ''}};
  const rpc=async(fn,args)=>{
    try{
      const r=await fetch(CFG.url+'/rest/v1/rpc/'+fn,{method:'POST',
        headers:{'Content-Type':'application/json',apikey:CFG.anon,Authorization:'Bearer '+CFG.anon},
        body:JSON.stringify({p_llave:llave(),...args})});
      const j=await r.json().catch(()=>null);
      if(!r.ok||!j||typeof j.ok!=='boolean') return fallo('servidor','El servidor no respondió bien. Intenta de nuevo.');
      return j;
    }catch(e){ return fallo('red','No hay conexión. Revisa el internet e intenta de nuevo.'); }
  };
  return {
    estado:()=>rpc('caja_estado',{}),
    crearLlave:v=>rpc('caja_crear_llave',{p_llave_nueva:v}),
    verificar:(p,pin)=>rpc('caja_verificar',{p_persona:p,p_pin:pin}),
    crearPin:(p,nuevo,adm,admPin)=>rpc('caja_crear_pin',{p_persona:p,p_pin_nuevo:nuevo,p_admin:adm??null,p_admin_pin:admPin??null}),
    abrir:(p,pin,den)=>rpc('caja_abrir',{p_persona:p,p_pin:pin,p_den:den}),
    mov:(p,pin,d)=>rpc('caja_mov',{p_persona:p,p_pin:pin,p_datos:d}),
    anular:(p,pin,id,motivo)=>rpc('caja_anular',{p_persona:p,p_pin:pin,p_mov:id,p_motivo:motivo}),
    facturado:(p,pin,id,nota)=>rpc('caja_facturado',{p_persona:p,p_pin:pin,p_mov:id,p_nota:nota||''}),
    cerrar:(p,pin,den,lote,retiro,recibe)=>rpc('caja_cerrar',{p_persona:p,p_pin:pin,p_den:den,p_lote_c:lote,p_retiro_c:retiro,p_recibe:recibe??null}),
    admin:(p,pin,desde,hasta)=>rpc('caja_admin',{p_persona:p,p_pin:pin,p_desde:desde,p_hasta:hasta}),
    contifico:(p,pin,desde,hasta)=>rpc('caja_contifico',{p_persona:p,p_pin:pin,p_desde:desde,p_hasta:hasta}),
    correcciones:(p,pin,desde,hasta)=>rpc('caja_correcciones',{p_persona:p,p_pin:pin,p_desde:desde,p_hasta:hasta}),
    revision:(p,pin,fecha)=>rpc('caja_revision',{p_persona:p,p_pin:pin,p_fecha:fecha}),
    corregir:(p,pin,fecha,items)=>rpc('caja_corregir',{p_persona:p,p_pin:pin,p_fecha:fecha,p_items:items}),
    deshacer:(p,pin,id,motivo)=>rpc('caja_deshacer',{p_persona:p,p_pin:pin,p_ajuste:id,p_motivo:motivo}),
    guardarLlave:v=>{try{localStorage.setItem('caja-llave',v);return true}catch(e){return false}}
  };
}

/* ---------- modo demostración: las mismas reglas, con datos de ejemplo en este navegador ---------- */
function demo(){
  const KEY='caja-demo-v5', pinDe=x=>x.rol==='admin'?'1234':'12';
  const PERS=[{id:1,nombre:'Manuel',rol:'cajero',recibe:true},{id:2,nombre:'Israel',rol:'cajero',recibe:false},{id:3,nombre:'Anselmo',rol:'cajero',recibe:false},{id:4,nombre:'Juan',rol:'cajero',recibe:true},{id:5,nombre:'Francisco',rol:'admin',recibe:true},{id:6,nombre:'Mariana',rol:'cajero',recibe:false},{id:7,nombre:'María',rol:'cajero',recibe:false},{id:8,nombre:'Carla',rol:'cajero',recibe:false},{id:9,nombre:'Karina',rol:'cajero',recibe:false},{id:10,nombre:'Patricia',rol:'cajero',recibe:true}];
  const nom=id=>(PERS.find(p=>p.id===id)||{}).nombre;
  const s2=(l,f)=>l.filter(x=>x.forma===f).reduce((a,x)=>a+x.monto_c,0);
  let S;
  const ahora=()=>new Date(Date.now()+(S.offset||0)*864e5);
  const hoy=()=>fmtDia.format(new Date(ahora().getTime()-4*3600e3));
  const aLas=(f,h,m)=>new Date(f+'T'+String(h+5).padStart(2,'0')+':'+String(m).padStart(2,'0')+':00Z').toISOString();
  const total=den=>{let t=0; for(const k in (den||{})){const n=den[k]; if(!DEN.some(d=>String(d[0])===String(k))||!Number.isInteger(n)||n<0) return null; t+=n*Number(k);} return t;};
  const guardar=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}};
  const semilla=()=>{
    S={offset:0,seq:100,jornadas:[],movs:[],contifico:{},ajustes:[]};
    const h=hoy(), a=masDias(h,-1);
    // Anteayer faltó facturar $45.00 de lo que se cobró con tarjeta; esa factura se hizo ayer.
    const b=masDias(h,-2);
    S.jornadas.push({id:3,fecha:b,quedo_antes_c:1000,abierta_por:'Israel',abierta_at:aLas(b,7,0),apertura_c:1000,cerrada_por:'Israel',cerrada_at:aLas(b,18,30),cierre_c:1000,lote_c:18000,tardio:false});
    S.contifico[b]={contifico:{ef:0,tc:13500,tr:5000},cargado_at:aLas(a,4,30),cobros:[['06598','Tarjeta',8500],['06599','Tarjeta',5000],['06600','Transferencia',5000]],
      areas:{Hospedaje:{caja_c:8500,otras_c:0},Restaurante:{caja_c:5000,otras_c:0},Spa:{caja_c:5000,otras_c:0}}};
    S.jornadas.push({id:1,fecha:a,quedo_antes_c:1000,abierta_por:'Israel',abierta_at:aLas(a,7,5),apertura_c:1000,cerrada_por:'Manuel',cerrada_at:aLas(a,18,40),cierre_c:20900,lote_c:25856,tardio:false});
    const c=(id,jid,f,hh,mm,forma,fact,monto,por,det,mot)=>({id,jid,tipo:'cobro',forma,facturado:fact,monto_c:monto,por,hora:aLas(f,hh,mm),detalle:det||'',motivo:mot||null});
    S.movs.push(
      c(17,3,b,11,20,'Transferencia',true,5000,'Israel'),
      c(1,1,a,8,20,'Efectivo',true,4500,'Israel'), c(3,1,a,12,40,'Efectivo',true,2350,'Manuel'),
      c(4,1,a,14,10,'Tarjeta',false,13600,'Manuel','Almuerzo mesa 4, turistas alemanes','Cliente sin datos para la factura'),
      c(5,1,a,15,0,'Efectivo',true,7000,'Manuel'), c(6,1,a,16,15,'Efectivo',true,9500,'Manuel'),
      c(7,1,a,17,30,'Efectivo',false,4700,'Israel','Cena, pareja de EE. UU.','Cliente sin datos para la factura'),
      {id:8,jid:1,tipo:'pago',concepto:'Gas',detalle:'',monto_c:1200,por:'Manuel',hora:aLas(a,9,30),recibo:true},
      {id:9,jid:1,tipo:'pago',concepto:'Colas y bebidas',detalle:'',monto_c:1900,por:'Israel',hora:aLas(a,11,15),recibo:true},
      {id:10,jid:1,tipo:'entrega',recibe:'Manuel',monto_c:19000,por:'Manuel',hora:aLas(a,18,41),al_cierre:true,detalle:''});
    // Contífico se carga a las 4:30 de la madrugada siguiente. El de ayer trae una transferencia que nadie anotó y otra que se anotó como efectivo.
    S.contifico[a]={contifico:{ef:16350,tc:16756,tr:12500},cargado_at:aLas(h,4,30),
      cobros:[['06601','Efectivo',4500],['06602','Tarjeta',12256],['06603','Efectivo',2350],['06604','Transferencia',7000],['06605','Efectivo',9500],['06606','Transferencia',5500],['06607','Tarjeta',4500]],
      areas:{Hospedaje:{caja_c:16756,otras_c:0},Restaurante:{caja_c:21850,otras_c:12000},Spa:{caja_c:4500,otras_c:0},Tienda:{caja_c:2500,otras_c:0}}};
    S.contifico[h]={contifico:{ef:18500,tc:4800,tr:7700},cargado_at:aLas(masDias(h,1),4,30),
      areas:{Hospedaje:{caja_c:12000,otras_c:0},Restaurante:{caja_c:14200,otras_c:0},Spa:{caja_c:4800,otras_c:0}}};
    S.jornadas.push({id:2,fecha:h,quedo_antes_c:1900,abierta_por:'Israel',abierta_at:aLas(h,7,12),apertura_c:1900,cerrada_at:null});
    S.movs.push(
      c(11,2,h,8,45,'Efectivo',true,6500,'Israel'), c(13,2,h,13,10,'Efectivo',true,12000,'Anselmo'),
      {id:14,jid:2,tipo:'pago',concepto:'Gas',detalle:'',monto_c:1200,por:'Anselmo',hora:aLas(h,9,40),recibo:true},
      {id:15,jid:2,tipo:'pago',concepto:'Personal extra',detalle:'Elsa, día extra',monto_c:2000,por:'Israel',hora:aLas(h,11,5),recibo:false},
      {id:16,jid:2,tipo:'entrega',recibe:'Manuel',monto_c:15000,por:'Manuel',hora:aLas(h,14,20),al_cierre:false,detalle:''});
  };
  try{const t=localStorage.getItem(KEY); if(t) S=JSON.parse(t);}catch(e){}
  if(!S||!S.jornadas) semilla();
  const ultima=()=>S.jornadas[S.jornadas.length-1];
  const abierta=()=>{const j=ultima(); return j&&!j.cerrada_at?j:null};
  const vivos=jid=>S.movs.filter(m=>m.jid===jid&&!m.anulado);
  const quedo=j=>j.cerrada_at? j.cierre_c - vivos(j.id).filter(m=>m.tipo==='entrega'&&m.al_cierre).reduce((a,m)=>a+m.monto_c,0) : null;
  const fechaDe=jid=>S.jornadas.find(j=>j.id===jid).fecha;
  const sinFacturar=m=>m.tipo==='cobro'&&!m.facturado&&!m.anulado&&!m.fact_desp;
  const pendientes=()=>S.movs.filter(sinFacturar).sort((a,b)=>a.hora<b.hora?-1:1).map(m=>({id:m.id,fecha:fechaDe(m.jid),hora:m.hora,monto_c:m.monto_c,forma:m.forma,motivo:m.motivo,detalle:m.detalle,por:m.por}));
  const auth=(p,pin,adm)=>{const x=PERS.find(q=>q.id===p); if(!x) return fallo('persona','Persona no válida.'); if(pin!==pinDe(x)) return fallo('pin','PIN incorrecto.'); if(adm&&x.rol!=='admin') return fallo('rol','Solo administración puede hacer esto.'); return null;};
  const api={
    async estado(){
      const j=ultima(), h=hoy(); let estado='nueva';
      if(j) estado=!j.cerrada_at?(j.fecha<h?'atrasada':'abierta'):(j.fecha>=h?'cerradaHoy':'cerrada');
      const movs=(j&&estado!=='cerrada')? S.movs.filter(m=>m.jid===j.id).sort((a,b)=>a.hora<b.hora?1:-1).map(m=>({...m,anulado:m.anulado||null,facturado_despues:!!m.fact_desp})) : [];
      return {ok:true,hoy:h,estado,modo:'todos',movs,pendientes:pendientes(),
        jornada:j?{id:j.id,fecha:j.fecha,abierta_por:j.abierta_por,abierta_at:j.abierta_at,apertura_c:j.apertura_c,cerrada_por:j.cerrada_por||null,cerrada_at:j.cerrada_at||null,quedo_c:quedo(j)}:null,
        personas:PERS.map(p=>({...p,tiene_pin:true}))};
    },
    async verificar(p,pin){ return auth(p,pin)||{ok:true,rol:PERS.find(q=>q.id===p).rol}; },
    async crearPin(p,nuevo,adm,admPin){ const e=auth(adm,admPin,true); if(e) return e; const n=largoPin(PERS.find(q=>q.id===p)); if(!new RegExp('^\\d{'+n+'}$').test(nuevo||'')) return fallo('pin_formato','El PIN tiene que ser de '+n+' números.'); return {ok:true,demo:true}; },
    async abrir(p,pin,den){
      const e=auth(p,pin); if(e) return e; const t=total(den); if(t===null) return fallo('conteo','El conteo no es válido. Revisa las cantidades.');
      const u=ultima(), h=hoy();
      if(u&&!u.cerrada_at) return fallo('abierta','Ya hay una caja abierta. Hay que cerrarla antes de abrir otra.');
      if(u&&u.fecha>=h) return fallo('ya_cerrada','La caja de hoy ya se cerró. Mañana se abre de nuevo.');
      S.jornadas.push({id:++S.seq,fecha:h,quedo_antes_c:u?quedo(u):null,abierta_por:nom(p),abierta_at:ahora().toISOString(),apertura_c:t,cerrada_at:null}); guardar();
      return {ok:true,apertura_c:t};
    },
    async mov(p,pin,d){
      const e=auth(p,pin); if(e) return e; const j=abierta();
      if(!j) return fallo('cerrada','La caja no está abierta.');
      if(j.fecha<hoy()) return fallo('atrasada','Primero hay que cerrar la caja anterior.');
      if(!Number.isInteger(d.monto_c)||d.monto_c<=0) return fallo('monto','El monto no es válido.');
      const m={id:++S.seq,jid:j.id,tipo:d.tipo,monto_c:d.monto_c,por:nom(p),hora:ahora().toISOString(),detalle:(d.detalle||'').trim(),al_cierre:false};
      if(d.tipo==='cobro'){ if(!FORMAS.includes(d.forma)) return fallo('forma','Indica cómo pagó el cliente.'); if(typeof d.facturado!=='boolean') return fallo('facturado','Indica si el cobro tiene factura.');
        if(!d.facturado){ if(!d.motivo) return fallo('motivo','Indica por qué no hay factura.'); if(!m.detalle) return fallo('detalle','Escribe qué se cobró y a quién.'); }
        Object.assign(m,{forma:d.forma,facturado:d.facturado,motivo:d.facturado?null:d.motivo}); }
      else if(d.tipo==='pago'){ if(!d.concepto) return fallo('concepto','Elige qué se pagó.'); if(PIDE_DETALLE.includes(d.concepto)&&!m.detalle) return fallo('detalle','Escribe a quién o para qué fue el pago.'); if(typeof d.recibo!=='boolean') return fallo('recibo','Indica si te dieron recibo.');
        Object.assign(m,{concepto:d.concepto,recibo:d.recibo}); }
      else if(d.tipo==='entrega'){ const r=PERS.find(q=>q.id===d.recibe&&q.recibe); if(!r) return fallo('recibe','Indica quién recibe la plata.'); m.recibe=r.nombre; }
      else if(d.tipo==='aporte'){ const r=PERS.find(q=>q.id===d.pone&&q.recibe); if(!r) return fallo('pone','Indica quién puso la plata.'); m.recibe=r.nombre; }
      else return fallo('tipo','Tipo de movimiento no válido.');
      S.movs.push(m); guardar(); return {ok:true,id:m.id};
    },
    async anular(p,pin,id,motivo){
      const e=auth(p,pin); if(e) return e; if(!(motivo||'').trim()) return fallo('motivo','Escribe por qué se anula.');
      const m=S.movs.find(x=>x.id===id); if(!m) return fallo('mov','Ese movimiento no existe.');
      const j=S.jornadas.find(x=>x.id===m.jid); if(j.cerrada_at) return fallo('cerrada','Esa caja ya se cerró. Lo corrige administración.');
      if(m.anulado) return fallo('ya','Ese movimiento ya estaba anulado.');
      m.anulado={por:nom(p),motivo:motivo.trim(),hora:ahora().toISOString()}; guardar(); return {ok:true};
    },
    async facturado(p,pin,id,nota){
      const e=auth(p,pin); if(e) return e; const m=S.movs.find(x=>x.id===id);
      if(!m||m.tipo!=='cobro') return fallo('mov','Ese cobro no existe.');
      if(m.facturado||m.fact_desp) return fallo('ya','Ese cobro ya estaba marcado como facturado.');
      if(m.anulado) return fallo('anulado','Ese cobro está anulado.');
      m.fact_desp={por:nom(p),fecha:hoy(),nota:(nota||'').trim()}; guardar(); return {ok:true};
    },
    async cerrar(p,pin,den,lote,retiro,recibe){
      const e=auth(p,pin); if(e) return e; const j=abierta(); if(!j) return fallo('cerrada','No hay ninguna caja abierta.');
      const t=total(den); if(t===null) return fallo('conteo','El conteo no es válido. Revisa las cantidades.');
      const tardio=j.fecha<hoy(); retiro=retiro||0;
      if(lote==null&&!tardio) return fallo('lote','Escribe el total del lote. Si no hubo tarjeta, pon 0.');
      if(retiro>t) return fallo('retiro','No puedes sacar más de lo que contaste.');
      if(retiro>0){ const r=PERS.find(q=>q.id===recibe&&q.recibe); if(!r) return fallo('recibe','Indica quién recibe la plata que sale.');
        S.movs.push({id:++S.seq,jid:j.id,tipo:'entrega',recibe:r.nombre,monto_c:retiro,por:nom(p),hora:ahora().toISOString(),al_cierre:true,detalle:''}); }
      Object.assign(j,{cerrada_por:nom(p),cerrada_at:ahora().toISOString(),cierre_c:t,lote_c:lote,tardio}); guardar();
      return {ok:true,quedo_c:t-retiro,tardio};
    },
    async admin(p,pin,desde,hasta){
      const e=auth(p,pin,true); if(e) return e;
      const s=(ms,f)=>ms.filter(f).reduce((a,m)=>a+m.monto_c,0);
      const js=S.jornadas.filter(j=>j.fecha>=desde&&j.fecha<=hasta);
      const dias=js.map(j=>{const v=vivos(j.id), co=(forma,fa)=>s(v,m=>m.tipo==='cobro'&&m.forma===forma&&m.facturado===fa);
        return {id:j.id,fecha:j.fecha,abierta_por:j.abierta_por,abierta_at:j.abierta_at,apertura_c:j.apertura_c,quedo_antes_c:j.quedo_antes_c,
          cerrada:!!j.cerrada_at,cerrada_por:j.cerrada_por||null,cerrada_at:j.cerrada_at||null,cierre_c:j.cierre_c??null,lote_c:j.lote_c??null,tardio:!!j.tardio,
          ag:{ef_f:co('Efectivo',true),ef_s:co('Efectivo',false),tc_f:co('Tarjeta',true),tc_s:co('Tarjeta',false),tr_f:co('Transferencia',true),tr_s:co('Transferencia',false),
            n_s:v.filter(m=>m.tipo==='cobro'&&!m.facturado).length,n_cobros:v.filter(m=>m.tipo==='cobro').length,
            pagos:s(v,m=>m.tipo==='pago'),pagos_sin_recibo:v.filter(m=>m.tipo==='pago'&&!m.recibo).length,aportes:s(v,m=>m.tipo==='aporte'),
            ent_dia:s(v,m=>m.tipo==='entrega'&&!m.al_cierre),ent_cierre:s(v,m=>m.tipo==='entrega'&&m.al_cierre)},
          anulados:S.movs.filter(m=>m.jid===j.id&&m.anulado).length,contifico:(S.contifico[j.fecha]||{}).contifico||null,
          pend:{n:v.filter(sinFacturar).length,c:s(v,sinFacturar)},
          reg:Object.fromEntries([['ef','Efectivo'],['tc','Tarjeta'],['tr','Transferencia']].map(([k,f])=>[k,s(S.movs,m=>!m.anulado&&m.fact_desp&&m.fact_desp.fecha===j.fecha&&m.forma===f)]))};}).sort((a,b)=>a.fecha<b.fecha?1:-1);
      const ids=new Set(js.map(j=>j.id));
      const sin=pendientes().reverse();
      const ent={}; S.movs.filter(m=>ids.has(m.jid)&&(m.tipo==='entrega'||m.tipo==='aporte')&&!m.anulado).forEach(m=>{ const e=ent[m.recibe]||(ent[m.recibe]={monto_c:0,puso_c:0}); e[m.tipo==='entrega'?'monto_c':'puso_c']+=m.monto_c; });
      return {ok:true,hoy:hoy(),modo:'todos',dias,sin_factura:sin,entregas:Object.keys(ent).sort().map(k=>({recibe:k,...ent[k]}))};
    },
    async contifico(p,pin,desde,hasta){
      const e=auth(p,pin,true); if(e) return e; const t=ahora().toISOString();
      return {ok:true,dias:Object.keys(S.contifico).filter(f=>f>=desde&&f<=hasta).sort().reverse().map(f=>{ const c=S.contifico[f];
        return {fecha:f,cargado_at:c.cargado_at<t?c.cargado_at:t,contifico:c.contifico,areas:c.areas,sin_clasificar:[],mixto_c:0,por_cobrar_c:0,sin_autorizar_c:0}; })};
    },
    async correcciones(p,pin,desde,hasta){
      const e=auth(p,pin,true); if(e) return e; const dias={};
      for(const a of S.ajustes) if(a.fecha>=desde&&a.fecha<=hasta){ const d=dias[a.fecha]||(dias[a.fecha]={suma:{ef:0,tc:0,tr:0},lista:[]}); d.lista.push(a);
        if(!a.deshecha&&a.tipo!=='factura'){ if(a.forma) d.suma[COD[a.forma]]+=a.monto_c; if(a.forma_antes) d.suma[COD[a.forma_antes]]-=a.monto_antes_c; } }
      return {ok:true,dias};
    },
    async revision(p,pin,fecha){
      const e=auth(p,pin,true); if(e) return e; const j=S.jornadas.find(x=>x.fecha===fecha), viva=a=>!a.deshecha;
      const cj=[...vivos(j.id).filter(m=>m.tipo==='cobro'&&m.facturado).map(m=>{const a=S.ajustes.find(x=>viva(x)&&x.mov===m.id); return a&&a.tipo==='quita'?null:{mov:m.id,ajuste:a?a.id:null,forma:a?a.forma:m.forma,monto_c:a?a.monto_c:m.monto_c,hora:m.hora,por:m.por,detalle:m.detalle||'',editable:!a};}).filter(Boolean),
        ...S.movs.filter(m=>!m.anulado&&m.fact_desp&&m.fact_desp.fecha===fecha).map(m=>({mov:m.id,ajuste:null,forma:m.forma,monto_c:m.monto_c,hora:m.hora,por:m.por,detalle:m.detalle,editable:false})),
        ...S.ajustes.filter(a=>viva(a)&&a.fecha===fecha&&a.tipo==='agrega').map(a=>({mov:null,ajuste:a.id,forma:a.forma,monto_c:a.monto_c,editable:false}))];
      const ct=((S.contifico[fecha]||{}).cobros||[]).map(([factura,forma,monto_c])=>({factura,forma,monto_c,marcada:null})), dif={};
      for(const f of FORMAS) dif[f]=s2(cj,f)-s2(ct,f);
      for(const c of [...cj]){ const i=ct.findIndex(x=>x.forma===c.forma&&x.monto_c===c.monto_c); if(i>=0){ ct.splice(i,1); cj.splice(cj.indexOf(c),1); } }
      return {ok:true,fecha,dif,caja:cj,contifico:ct,pendientes:pendientes().filter(m=>m.fecha<=fecha).map(m=>({...m,mov:m.id}))};
    },
    async corregir(p,pin,fecha,items){
      const e=auth(p,pin,true); if(e) return e;
      for(const i of items){ const m=S.movs.find(x=>x.id===i.mov); if(i.tipo==='factura') m.fact_desp={por:nom(p),fecha,nota:i.factura};
        S.ajustes.push({id:++S.seq,fecha,tipo:i.tipo,mov:i.mov??null,forma_antes:m?m.forma:null,monto_antes_c:m?m.monto_c:null,forma:i.tipo==='quita'?null:(i.forma||m.forma),monto_c:i.tipo==='quita'?null:(i.monto_c||m.monto_c),factura:i.factura||'',motivo:i.motivo,por:nom(p),at:ahora().toISOString(),deshecha:null}); }
      guardar(); return {ok:true,guardadas:items.length};
    },
    async deshacer(p,pin,id,motivo){
      const e=auth(p,pin,true); if(e) return e; const a=S.ajustes.find(x=>x.id===id); a.deshecha={por:nom(p),motivo,at:ahora().toISOString()}; guardar(); return {ok:true};
    },
    demoReset(){ semilla(); guardar(); },
    demoDia(){ S.offset=(S.offset||0)+1; guardar(); }
  };
  return api;
}

const API = CFG ? remoto() : demo();

/* ---------- estado de la pantalla ---------- */
let E=null, vista='caja', flow=null, ADM=null, errGlobal='', faltaLlave=false, pinEdit=null;
// Quien está anotando: pone su PIN una vez y queda en memoria hasta que cambie de persona, se cierre la caja o se recargue la página.
let TURNO=null, ULTIMO=null, IRFIN=null, NK=0, NOCIERRA=false;
// La hoja: filas que se están escribiendo y todavía no se guardan. Viven aquí (no en la pantalla) para que
// ningún repintado ni cambio de pantalla las borre. "ent" = entradas, "sal" = salidas.
const VACIAS=3, HOJA={ent:[],sal:[]}, AVISO={ent:{ok:'',err:''},sal:{ok:'',err:''}};
const filaNueva=g=>g==='ent'?{k:++NK,det:'',ef:'',tc:'',tr:'',sinf:false,mot:'',mal:false,ocupada:false}:{k:++NK,det:'',monto:'',recibo:false,mal:false,ocupada:false};
const filaVacia=(g,f)=>g==='ent'? !(f.det.trim()||f.ef.trim()||f.tc.trim()||f.tr.trim()||f.sinf) : !(f.det.trim()||f.monto.trim()||f.recibo);
const colMonto=f=>['ef','tc','tr'].find(c=>f[c].trim())||'ef';   // la columna donde se escribió el monto
function ajustarHoja(){ for(const g of ['ent','sal']){ const h=HOJA[g]; while(h.length<VACIAS||!filaVacia(g,h[h.length-1])) h.push(filaNueva(g)); } }
const hayBorradores=()=>['ent','sal'].some(g=>HOJA[g].some(f=>!filaVacia(g,f)));
function limpiarHoja(){ HOJA.ent=[]; HOJA.sal=[]; AVISO.ent={ok:'',err:''}; AVISO.sal={ok:'',err:''}; }
// La tarjeta se anota una sola vez, con el lote, al cerrar. Solo un cobro sin factura lleva su monto en tarjeta (y ya va dentro del lote).
const pideTc=f=>E.modo!=='todos'||f.sinf;
const celda=(g,k,c)=>document.querySelector(`#vista [data-g="${g}"][data-k="${k}"][data-c="${c}"]`);
const colEn=(g,k,c)=>celda(g,k,c)?c:'ef';   // en Entradas no todas las filas tienen Tarjeta
function enfocar(g,k,c){ const el=celda(g,k,c); if(el&&!el.disabled){ el.focus(); if(el.select&&el.type==='text') el.select(); } return el; }
const quitaTildes=t=>t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
// Adivina la categoría de un pago por lo que se escribió. Si no reconoce nada, queda en "Otro".
function conceptoDe(texto){
  const t=quitaTildes(texto);
  if(/\bgas\b/.test(t)) return 'Gas';
  if(/adelanto|anticipo/.test(t)) return 'Adelanto a trabajador';
  if(/carrera|taxi|transporte|flete|pasaje|gasolina|combustible/.test(t)) return 'Carrera o transporte';
  if(/cola|bebida|cerveza|gaseosa|jugo|botellon|agua/.test(t)) return 'Colas y bebidas';
  if(/dia extra|extra|jornal|ayudante/.test(t)) return 'Personal extra';
  if(/lavander|arreglo|repara|manten|plomer|electric|foco|ferreter/.test(t)) return 'Mantenimiento';
  if(/pollo|carne|verdura|fruta|\bajo\b|cebolla|papa|queso|leche|huevo|\bpan\b|arroz|aceite|mercado|legumbre|pescado|trucha|tomate|limon|insumo/.test(t)) return 'Insumos de cocina';
  if(/proveedor/.test(t)) return 'Proveedor';
  return 'Otro';
}
const persona=id=>E.personas.find(p=>p.id===id);
const receptores=()=>E.personas.filter(p=>p.recibe);

async function refrescar(){
  const r=await API.estado();
  if(r.ok){ E=r; errGlobal=''; faltaLlave=false; }
  else if(r.codigo==='llave'){ faltaLlave=true; }
  else if(r.codigo==='sin_llave'){ faltaLlave='crear'; }
  else { errGlobal=r.error; }
  pintar();
}

function pintar(){
  $('#demoBar').hidden=!!CFG;
  $('#tab-caja').setAttribute('aria-selected',vista==='caja'); $('#tab-admin').setAttribute('aria-selected',vista==='admin');
  let h;
  if(faltaLlave) h=htmlLlave();
  else if(!E) h=`<div class="panel"><p class="${errGlobal?'aviso bad':'muted'}">${esc(errGlobal||'Cargando la caja…')}</p>${errGlobal?'<button class="btn" data-act="reintentar">Reintentar</button>':''}</div>`;
  else {
    $('#fechaHoy').textContent=diaLargo(E.hoy);
    if(!hayBorradores()) NOCIERRA=false;
    h=(errGlobal?`<p class="aviso bad">${esc(errGlobal)}</p>`:'')+(NOCIERRA&&!flow&&vista==='caja'?'<p class="aviso bad">Hay filas escritas sin guardar en la lista. Guárdalas con Enter, o bórralas con Esc, antes de cerrar la caja.</p>':'')+(flow?htmlFlow():(vista==='admin'?htmlAdmin():htmlCaja()));
  }
  const a=document.activeElement, fo=a&&a.dataset&&a.dataset.g?{g:a.dataset.g,k:a.dataset.k,c:a.dataset.c,s:a.type==='text'?a.selectionStart:null,e:a.type==='text'?a.selectionEnd:null}:null;
  const sc={}; const pid=x=>x.closest('.panel').id; document.querySelectorAll('.filas').forEach(x=>{sc[pid(x)]={top:x.scrollTop,fin:x.scrollHeight-x.scrollTop-x.clientHeight<8};});
  $('#vista').innerHTML=h;
  document.querySelectorAll('.filas').forEach(x=>{const a=sc[pid(x)]; if(!a||a.fin||IRFIN===pid(x)) x.scrollTop=x.scrollHeight; else x.scrollTop=a.top;}); IRFIN=null;
  if(fo){ const el=celda(fo.g,fo.k,fo.c); if(el&&!el.disabled){ el.focus({preventScroll:true}); if(fo.s!=null) try{el.setSelectionRange(fo.s,fo.e);}catch(_){} } }
  if(flow&&(flow.paso==='conteo'||flow.paso==='cierre')) recalc();
  const f=$('#vista [data-foco]'); if(f) f.focus();
}

function htmlLlave(){
  if(faltaLlave==='crear') return `<div class="panel estrecho"><h2>Crear la clave del local</h2>
    <p>Es la primera vez que se abre la caja. Crea la <b>clave del local</b>: una sola para todo el hotel. Se escribe una vez en cada equipo que vaya a usar la caja.</p>
    <p class="muted small">Mínimo 8 letras o números. Guárdala bien y dásela solo a quien deba autorizar un equipo.</p>
    <div class="campo"><label for="f-ll1">Clave del local</label><input type="password" id="f-ll1" autocomplete="off" data-foco></div>
    <div class="campo"><label for="f-ll2">Repítela</label><input type="password" id="f-ll2" autocomplete="off"></div>
    <p class="err" id="errLlave"></p><button class="btn pri" data-act="okLlaveNueva">Crear la clave</button></div>`;
  return `<div class="panel"><h2>Autorizar este equipo</h2>
    <p>Este equipo todavía no está autorizado para usar la caja. Escribe la clave del local. Se pide una sola vez.</p>
    <div class="campo"><label for="f-llave">Clave del local</label><input type="password" id="f-llave" autocomplete="off" data-foco></div>
    <p class="err" id="errLlave"></p><button class="btn pri" data-act="okLlave">Autorizar</button></div>`;
}

/* ---------- pantalla del cajero ---------- */
function htmlCaja(){
  const j=E.jornada, todos=E.modo==='todos'; let h='';
  if(E.estado==='abierta'){
    h+=`<div class="panel"><div class="estado"><span class="pill on">Caja abierta</span><span>A cargo hoy: <b>${esc(j.abierta_por)}</b></span><span class="muted small">abrió a las ${hora(j.abierta_at)}</span></div>
      ${TURNO?`<div class="fila" id="turno"><span>Anotando ahora: <b>${esc(TURNO.p.nombre)}</b></span><button class="btn sm" data-act="turnoSalir">Cambiar de persona</button></div>`
             :`<button class="btn pri big" data-act="flow" data-tipo="turno">Empezar a anotar<span>Te pide tu PIN una sola vez</span></button>`}
      ${htmlCajon()}
      <div class="acciones">
        <button class="btn big" data-act="flow" data-tipo="aporte">Ingreso<span>Entra plata de administración</span></button>
        <button class="btn big" data-act="flow" data-tipo="entrega">Entrega<span>Sale plata para administración</span></button>
        <button class="btn big ${TURNO?'pri':''}" data-act="flow" data-tipo="cerrar">Cerrar caja<span>Al terminar el día</span></button>
      </div></div>`+htmlPend()+htmlMovs(true);
  } else if(E.estado==='atrasada'){
    h+=`<div class="panel"><div class="estado"><span class="pill late">Falta cerrar</span><span>A cargo ese día: <b>${esc(j.abierta_por)}</b></span></div>
      <p class="aviso bad">La caja del ${esc(diaLargo(j.fecha).toLowerCase())} no se cerró. Ciérrala primero: cuenta lo que hay ahora en el cajón.</p>
      ${htmlCajon()}
      <button class="btn pri big" data-act="flow" data-tipo="cerrar">Cerrar la caja de ese día<span>Después abres la de hoy con el mismo conteo</span></button></div>`+htmlPend()+htmlMovs(false);
  } else if(E.estado==='cerradaHoy'){
    h+=`<div class="panel"><div class="estado"><span class="pill off">Caja cerrada</span><span>A cargo hoy: <b>${esc(j.abierta_por)}</b></span><span class="muted small">la cerró ${esc(j.cerrada_por)} a las ${hora(j.cerrada_at)}</span></div>
      <p>Quedaron <b class="num">${money(j.quedo_c)}</b> en el cajón para mañana.</p>
      <p class="muted small">Mañana se abre de nuevo.</p></div>`+htmlPend()+htmlMovs(false);
  } else {
    h+=`<div class="panel"><div class="estado"><span class="pill off">Caja cerrada</span></div>
      <p>Para empezar el día, cuenta el efectivo que hay en el cajón.</p>
      <button class="btn pri big" data-act="flow" data-tipo="abrir">Abrir caja<span>Contar el cajón</span></button></div>`+htmlPend();
  }
  return h;
}
// Cobros anotados sin factura que siguen pendientes, de hoy o de días anteriores.
function htmlPend(){
  const P=E.pendientes||[]; if(!P.length) return '';
  return `<div class="panel" id="pendientes"><div class="fila"><h2>Pendientes de facturar</h2><b class="num tot">${money(P.reduce((a,m)=>a+m.monto_c,0))}</b></div>
    <p class="muted small">Cobros que se anotaron sin factura. Cuando hagas la factura en Contífico, toca "Ya se facturó". No se vuelve a anotar el cobro.</p>
    <div>${P.map(m=>`<div class="mov f"><span class="muted num small">${esc(diaCorto(m.fecha))}</span><span class="q">${esc(m.detalle)}</span><span class="m num q">${money(m.monto_c)}</span>
      <span class="d">${esc(m.forma)} · ${esc((m.motivo||'').toLowerCase())} · anotó ${esc(m.por)} · <button class="btn link" data-act="flow" data-tipo="facturado" data-id="${m.id}">Ya se facturó</button></span></div>`).join('')}</div></div>`;
}
// Lo que debería haber en el cajón según lo anotado: con lo que se abrió, más el efectivo que entró (ventas y lo que puso administración), menos lo que salió.
function cajon(){
  const j=E.jornada; if(!j||j.apertura_c==null||E.modo!=='todos') return null;
  const v=E.movs.filter(m=>!m.anulado), s=f=>v.filter(f).reduce((a,m)=>a+m.monto_c,0);
  const ef=s(m=>m.tipo==='cobro'&&m.forma==='Efectivo'), ad=s(m=>m.tipo==='aporte'), pg=s(m=>m.tipo==='pago'), en=s(m=>m.tipo==='entrega'&&!m.al_cierre);
  return {ap:j.apertura_c,ef,ad,pg,en,debe:j.apertura_c+ef+ad-pg-en};
}
function htmlCajon(){
  const c=cajon(); if(!c) return '';
  return `<div class="cajon" id="cajon"><dl class="mini num"><div><dt>Se abrió con</dt><dd>${money(c.ap)}</dd></div><div><dt>+ Efectivo que entró</dt><dd>${money(c.ef)}</dd></div>${c.ad?`<div><dt>+ De administración</dt><dd>${money(c.ad)}</dd></div>`:''}<div><dt>− Pagos</dt><dd>${money(c.pg)}</dd></div><div><dt>− Entregas</dt><dd>${money(c.en)}</dd></div></dl>
    <div class="fila"><span><b>Debería haber en el cajón</b></span><b class="num tot">${money(c.debe)}</b></div></div>`;
}
function tituloMov(m){
  if(m.tipo==='pago') return esc(m.detalle||m.concepto);
  if(m.tipo==='cobro') return 'Cobro en '+esc(m.forma.toLowerCase())+(m.detalle?' · '+esc(m.detalle):'');
  if(m.tipo==='aporte') return 'Puso '+esc(m.recibe)+(m.detalle?' · '+esc(m.detalle):'');
  return 'Entrega a '+esc(m.recibe)+(m.al_cierre?' (al cerrar)':'');
}
// Dos listas, como en la hoja de Excel: lo que entró y lo que salió, con sus totales al día.
// Cada lista es una tabla: arriba lo guardado, debajo filas vacías para seguir escribiendo.
function htmlMovs(editable){
  const viv=E.movs.filter(m=>!m.anulado), s=f=>viv.filter(f).reduce((a,m)=>a+m.monto_c,0);
  const orden=(a,b)=>a.hora<b.hora?-1:a.hora>b.hora?1:a.id-b.id;   // lo primero arriba, lo nuevo al final
  const entra=m=>m.tipo==='cobro'||m.tipo==='aporte';
  const ent=E.movs.filter(entra).sort(orden), sal=E.movs.filter(m=>!entra(m)).sort(orden);
  const ef=s(m=>m.tipo==='cobro'&&m.forma==='Efectivo'), tc=s(m=>m.tipo==='cobro'&&m.forma==='Tarjeta'), tr=s(m=>m.tipo==='cobro'&&m.forma==='Transferencia');
  const pg=s(m=>m.tipo==='pago'), en=s(m=>m.tipo==='entrega'), ad=s(m=>m.tipo==='aporte');
  const rapido=editable&&E.estado==='abierta'&&TURNO, todos=E.modo==='todos';
  const lote=todos?loteGuardado():null, tcv=lote!=null?lote:tc;   // ya cerrada: el lote es todo lo cobrado con tarjeta, no se suma a lo anotado
  if(rapido) ajustarHoja();
  const cls=m=>`hfila mov ${m.anulado?'nulo':''} ${ULTIMO&&ULTIMO.ids.includes(m.id)?'nueva':''}`;
  const anular=m=>!m.anulado&&editable?`<button class="btn link" data-act="flow" data-tipo="anular" data-id="${m.id}">Anular</button>`:'';
  const anulo=m=>m.anulado?` <span class="muted">· anuló ${esc(m.anulado.por)}: ${esc(m.anulado.motivo)}</span>`:'';
  const pie=(m,hay)=>` <span class="muted por">${hay?'· ':''}${esc(m.por)}</span>`+(hay?anulo(m):'');
  const nulo=m=>m.anulado?'<span class="tag nulo">Anulado</span> ':'';
  const det=(m,dentro,hay=true)=>`<span class="c-det" title="${esc(hora(m.hora))} · anotó ${esc(m.por)}"><span class="muted num h">${hora(m.hora)}</span>${dentro}${pie(m,hay)}</span>`;   // el title dice quién anotó aunque la casilla sea angosta
  const filaE=m=>{
    const cobro=m.tipo==='cobro', col=cobro?FORMAS.indexOf(m.forma):0;
    const tags=nulo(m)+(cobro?(!m.facturado&&!m.anulado?(m.facturado_despues?'<span class="tag cobro">Facturado después</span> ':'<span class="tag sinf">Sin factura</span> '):''):'<span class="tag aporte">Ingreso</span> ');
    const txt=cobro?esc(m.detalle||''):tituloMov(m), extra=cobro&&!m.facturado&&m.motivo?` <span class="muted">· ${esc(m.motivo.toLowerCase())}</span>`:'';
    // Un cobro con factura es una sola línea: hora, quién anotó y el monto. Lo demás (sin factura, ingreso, anulado, detalles antiguos) va en una segunda línea.
    const mas=tags||txt?`<span class="c-mas">${tags}<span class="q">${txt}</span>${extra}${anulo(m)}</span>`:'';
    return `<div class="${cls(m)}">${det(m,'',false)}${[0,1,2].map(i=>`<span class="n num ${i===col?'m':''}">${i===col?money(m.monto_c):''}</span>`).join('')}<span class="c-x">${anular(m)}</span>${mas}</div>`;
  };
  const filaS=m=>{
    const pago=m.tipo==='pago', tags=nulo(m)+(pago?'':'<span class="tag entrega">Entrega</span> ');
    const extra=pago&&m.detalle&&m.concepto!=='Otro'&&m.concepto.toLowerCase()!==m.detalle.trim().toLowerCase()?` <span class="muted">· ${esc(m.concepto.toLowerCase())}</span>`:'';
    return `<div class="${cls(m)}">${det(m,`${tags}<span class="q">${tituloMov(m)}</span>${extra}`)}<span class="n num m">${money(m.monto_c)}</span><span class="c-r">${pago?(m.recibo?'Sí':'<span class="no">No</span>'):''}</span><span class="c-x">${anular(m)}</span></div>`;
  };
  // Filas para escribir. Lo escrito está en HOJA; aquí solo se dibuja.
  const at=(g,f,i,c)=>`id="h-${g}-${i}-${c}" data-g="${g}" data-k="${f.k}" data-c="${c}" ${f.ocupada?'disabled':''}`;
  const txt=(g,f,i,c,ph,al,cl='',mas='')=>`<input type="text" class="${cl}" ${at(g,f,i,c)} value="${esc(f[c])}" placeholder="${ph}" aria-label="${al}" autocomplete="off" ${mas}>`;
  const num=(g,f,i,c,al)=>txt(g,f,i,c,'',al,'num n','inputmode="decimal"');
  const chk=(g,f,i,c,al)=>`<label class="chk"><input type="checkbox" ${at(g,f,i,c)} ${f[c]?'checked':''} aria-label="${al}"></label>`;
  const borrE=(f,i)=>{ const sinf=!todos||f.sinf;
    return `<div class="hfila borr ${f.mal?'mal':''} ${f.ocupada?'ocupada':''}" data-fila="ent" data-k="${f.k}">
      <span class="c-vac"></span>${num('ent',f,i,'ef','Efectivo')}${sinf?num('ent',f,i,'tc','Tarjeta'):'<span class="n alcierre" title="La tarjeta se anota una sola vez, con el lote, al cerrar la caja">al cierre</span>'}${num('ent',f,i,'tr','Transferencia')}
      ${todos?chk('ent',f,i,'sinf','No se hizo la factura'):'<span></span>'}
      ${sinf?`<div class="sf">${txt('ent',f,i,'det','Detalle: qué se cobró y a quién','Detalle: qué se cobró y a quién','','maxlength="200"')}<select ${at('ent',f,i,'mot')} aria-label="Por qué no hay factura"><option value="">¿Por qué no hay factura?</option>${MOTIVOS.map(o=>`<option ${o===f.mot?'selected':''}>${esc(o)}</option>`).join('')}</select></div>`:''}
    </div>`; };
  const borrS=(f,i)=>`<div class="hfila borr ${f.mal?'mal':''} ${f.ocupada?'ocupada':''}" data-fila="sal" data-k="${f.k}">
      ${txt('sal',f,i,'det','Qué se pagó o a quién','Qué se pagó o a quién','','maxlength="200"')}${num('sal',f,i,'monto','Cuánto se pagó')}
      ${chk('sal',f,i,'recibo','Hay recibo')}<span></span></div>`;
  const mini=pares=>`<dl class="mini num">${pares.map(([k,v])=>`<div><dt>${k}</dt><dd>${typeof v==='string'?`<span class="muted">${v}</span>`:money(v)}</dd></div>`).join('')}</dl>`;
  // Con la caja abierta y nadie anotando, la hoja igual se ve, con una fila que invita a empezar (pide el PIN).
  const invita=editable&&E.estado==='abierta'&&!TURNO;
  const hoja=(g,cab,filas,borr,vacio,que)=>(filas.length||rapido||invita)
    ? `<div class="hoja ${g}"><div class="filas"><div class="hfila cab">${cab}</div>${filas.join('')}${rapido?borr.join(''):''}${invita?`<button class="empezar" data-act="flow" data-tipo="turno" data-lista="${g}"><b>Toca aquí para anotar ${que}</b><span>Te pide tu PIN una sola vez</span></button>`:''}</div></div>`
    : `<p class="muted">${vacio}</p>`;
  const pieHoja=(g,l,ayuda)=>!rapido?'':`<div class="hoja-pie"><p class="err" id="q-err${l}">${esc(AVISO[g].err)}</p><p class="hecho" role="status" id="q-ok${l}">${esc(AVISO[g].ok)}</p><p class="muted small">${ayuda}</p></div>`;
  return `<div class="listas">
    <div class="panel" id="listaEntradas"><div class="fila"><h2>Entradas</h2><b class="num tot">${money(ef+tcv+tr+ad)}</b></div>
      ${mini([['Efectivo',ef],['Tarjeta',tcv||lote===0||!todos?tcv:E.jornada&&E.jornada.cerrada_at?'En el lote':'Al cerrar'],['Transferencia',tr],...(ad?[['De administración',ad]]:[])])}
      ${hoja('ent',`<span>Hora</span><span class="n">Efectivo</span><span class="n">Tarjeta</span><span class="n">Transf.</span><span class="c-x">${rapido&&todos?'Sin fact.':''}</span>`,ent.map(filaE),HOJA.ent.map(borrE),'Todavía no hay entradas.','una entrada')}
      ${pieHoja('ent','C','Escribe el monto en su columna y aprieta <b>Enter</b> (o pasa a otra fila): se guarda sola y baja a la siguiente.'+(todos?' La tarjeta no se anota aquí: va una sola vez, con el lote, al cerrar. Si no hay factura, marca <b>Sin fact.</b> y escribe el detalle.':''))}</div>
    <div class="panel" id="listaSalidas"><div class="fila"><h2>Salidas</h2><b class="num tot">${money(pg+en)}</b></div>
      ${mini([['Pagos',pg],['Entregas a administración',en]])}
      ${hoja('sal',`<span>Detalle</span><span class="n">Monto</span><span class="c-r">Recibo</span><span class="c-x"></span>`,sal.map(filaS),HOJA.sal.map(borrS),'Todavía no hay salidas.','una salida')}
      ${pieHoja('sal','P','Escribe qué se pagó y el monto, marca si hay recibo y aprieta <b>Enter</b> (o pasa a otra fila).')}</div>
  </div>`;
}

// El servidor no devuelve el lote a la pantalla de caja: se recuerda en este equipo el que se escribió al cerrar.
function loteGuardado(){ try{ const l=JSON.parse(localStorage.getItem('caja-lote')), j=E.jornada; return l&&j&&j.cerrada_at&&l.id===j.id&&l.at===j.cerrada_at?l.c:null; }catch(e){ return null; } }
function recordarLote(c){ try{ const j=E.jornada; if(c!=null&&j&&j.cerrada_at) localStorage.setItem('caja-lote',JSON.stringify({id:j.id,at:j.cerrada_at,c})); }catch(e){} }
const tarjetaAnotada=()=>E.movs.filter(m=>!m.anulado&&m.tipo==='cobro'&&m.forma==='Tarjeta').reduce((a,m)=>a+m.monto_c,0);
// Puede haber más de un cierre de lote en el día: se escribe cada uno y se guarda la suma.
function htmlLotes(d){ return d.lotes.map((v,i)=>`<div class="campo"><label for="f-lote${i||''}">${i?`Lote ${i+1}`:'Total que sale en el papel del cierre de lote'}</label><input class="monto num" type="text" inputmode="decimal" autocomplete="off" id="f-lote${i||''}" data-lote="${i}" placeholder="0.00" value="${esc(v)}"></div>`).join('')
  +(d.lotes.length>1?`<p class="fila"><span>Suma de los lotes</span><b class="num" id="sumaLotes">${sumaLotes(d)}</b></p>`:'')+(d.lotes.length<6?'<button type="button" class="btn sm" data-act="loteMas">+ Otro lote</button>':''); }
const sumaLotes=d=>{ const l=d.lotes.map(t=>t.trim()).filter(Boolean).map(cents); return l.every(n=>n>=0)?money(l.reduce((a,n)=>a+n,0)):'—'; };

