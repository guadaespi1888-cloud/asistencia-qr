'use strict';
{
/* ======= Configuración por defecto ======= */
const DEFAULT_URL='https://script.google.com/macros/s/AKfycbxW-WS7-LS1I1VXHfgzNT-RVkKdYZH5CzZ6MFM-xpKfPppALsGXXyOIyizdPBTkETDXlw/exec';
const SHEET_URL='https://docs.google.com/spreadsheets/d/14IF8p7FD8cjV7iMemjL0zQr7b9tYatDNXD5m2gdoa1E/edit';
const ALERTA_FALTAS=3;                       // inasistencias seguidas para avisar en Inicio
/* ========================================= */

/* ---------- utilidades ---------- */
const $=i=>document.getElementById(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const hoyStr=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const ahora=()=>{const d=new Date();return pad(d.getHours())+':'+pad(d.getMinutes())};
const fLarga=(f,o={weekday:'long',day:'numeric',month:'long'})=>new Date(f+'T12:00').toLocaleDateString('es-AR',o);
const fCorta=f=>f.slice(8)+'/'+f.slice(5,7)+'/'+f.slice(0,4);
const mesTxt=m=>{const t=fLarga(m+'-01',{month:'long',year:'numeric'});return t[0].toUpperCase()+t.slice(1)};
const cmp=(a,b)=>a.localeCompare(b,'es',{numeric:true});
const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const pct=(n,t)=>t?Math.round(n/t*1000)/10:null;
const pctTxt=v=>v==null?'–':String(v).replace('.',',')+'%';
const plural=(n,u,v)=>n+' '+(n===1?u:v);
const ico=n=>`<svg class="ico" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const PFX='ASIS:';
const ESTADOS=['Presente','Tarde','Justificado','Ausente'];
const LETRA={Presente:'P',Tarde:'T',Justificado:'J',Ausente:'A'};
const vino=e=>e==='Presente'||e==='Tarde';
const LS={get:(k,d)=>{try{return JSON.parse(localStorage.getItem('aq-'+k))??d}catch(e){return d}},
  set:(k,v)=>{try{localStorage.setItem('aq-'+k,JSON.stringify(v));return true}catch(e){return false}}};
/** Cambia el contenido solo si es distinto y conserva el foco del teclado. */
function html(el,s){
  if(el._h===s)return;el._h=s;
  const k=el.contains(document.activeElement)&&document.activeElement.dataset.k;
  el.innerHTML=s;if(k)el.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({preventScroll:true});
}
let ft;function flash(m,err){const f=$('flash');f.textContent=m;f.className='flash on'+(err?' err':'');clearTimeout(ft);ft=setTimeout(()=>f.className='flash',err?4500:2800)}

/* ---------- datos en memoria ----------
   alumnos: [{id,colegio,grado,nombre,desde}]      R[fecha][id]: registro de asistencia
   C['fecha|colegio|grado']: hora de cierre         cola: cambios que todavía no llegaron a la planilla */
const cfg={url:LS.get('url',DEFAULT_URL)||DEFAULT_URL,pin:LS.get('pin','')};
const ui={v:'inicio',esc:LS.get('esc',''),gra:LS.get('gra',''),fecha:hoyStr(),mes:hoyStr().slice(0,7),h:'stats',alu:'',anio:hoyStr().slice(0,4),modo:'auto',tarea:'asistencia',lee:false};
let hoy=ui.fecha;
let alumnos=LS.get('alumnos',[]),cursosExtra=LS.get('cursos',[]),bajas=[];
let rol=LS.get('rol','admin'),legado=LS.get('legado',false);
let R={},C={};
// Los pendientes de la versión anterior eran {id,fecha}: se conservan como "Presente".
const colaLeer=()=>LS.get('cola',[]).map(c=>c.tipo||c.estado?c:{id:c.id,fecha:c.fecha,estado:'Presente',hora:'',obs:'',ts:Date.now(),auto:true});
let cola=colaLeer();
function colaMod(fn){cola=fn(colaLeer());if(!LS.set('cola',cola))flash('No queda espacio en este dispositivo: el cambio podría perderse. Sincronizá cuanto antes.',true)}
const kc=(f,e,g)=>f+'|'+e+'|'+g;
const put=r=>{(R[r.fecha]||(R[r.fecha]={}))[r.id]=r};
const reg=(id,f)=>R[f]?.[id];
const alumno=id=>alumnos.find(a=>a.id===id);

/* ---------- almacenamiento local de registros (IndexedDB) ---------- */
const db={
  abrir(){return this.p||(this.p=new Promise((ok,mal)=>{const q=indexedDB.open('asistencia-qr',1);q.onupgradeneeded=()=>q.result.createObjectStore('kv');q.onsuccess=()=>ok(q.result);q.onerror=()=>mal(q.error)}))},
  async op(modo,fn){const d=await this.abrir();return new Promise((ok,mal)=>{const t=d.transaction('kv',modo),q=fn(t.objectStore('kv'));t.oncomplete=()=>ok(q.result);t.onerror=()=>mal(t.error)})},
  get(k){return this.op('readonly',s=>s.get(k)).catch(()=>undefined)},
  set(k,v){return this.op('readwrite',s=>s.put(v,k)).catch(()=>{})},
  clear(){return this.op('readwrite',s=>s.clear()).catch(()=>{})}
};
let gt;function guardarLocal(){clearTimeout(gt);gt=setTimeout(()=>{if(cfg.pin)db.set('datos',{R,C})},600)}

/* ---------- API ---------- */
let pinMal=false;
async function api(action,params={},c=cfg){
  if(!c.url||!c.pin)throw new Error('Falta ingresar el PIN');
  const ac=new AbortController(),t=setTimeout(()=>ac.abort(),40000);let j;
  try{
    const r=await fetch(c.url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,pin:c.pin,...params}),signal:ac.signal});
    j=await r.json();
  }catch(e){const x=new Error('No se pudo conectar. Revisá Internet e intentá de nuevo');x.red=true;throw x}
  finally{clearTimeout(t)}
  if(j.ok)return j.data;
  const m=j.error||'Error';
  if(/PIN incorrecto|Demasiados intentos/.test(m)&&c===cfg)pinMal=true;   // no seguir probando con un PIN que no sirve
  if(m==='Acción desconocida'){const x=new Error('Para usar esta función primero hay que actualizar el script de Google (ver instrucciones)');x.viejo=true;throw x}
  throw new Error(m);
}
// Las sincronizaciones van de a una, para que una lectura vieja no pise un guardado nuevo.
let turno=Promise.resolve();
const enSerie=fn=>{const p=turno.then(fn);turno=p.catch(()=>{});return p};

/* ---------- cursos ---------- */
const colegios=()=>[...new Set([...alumnos,...cursosExtra].map(a=>a.colegio))].sort(cmp);
const grados=e=>[...new Set([...alumnos,...cursosExtra].filter(a=>a.colegio===e).map(a=>a.grado))].sort(cmp);
const cursos=()=>colegios().flatMap(e=>grados(e).map(g=>({colegio:e,grado:g})));
const delCurso=(e,g)=>alumnos.filter(a=>a.colegio===e&&a.grado===g).sort((a,b)=>cmp(a.nombre,b.nombre));
const delGrado=()=>delCurso(ui.esc,ui.gra);
/** '3° A' → ['3°','A'] para informes y formularios */
const partes=g=>{const m=/^(.*\S)\s+(\S{1,9})$/.exec(g);return m?[m[1],m[2]]:[g,'']};

/* ---------- cálculo de asistencia ---------- */
/** Alumnos del curso en una fecha: los actuales que ya estaban, y los que tienen registro de ese día en ese curso. */
function listaDia(e,g,f){
  const d=R[f]||{},m=new Map();
  delCurso(e,g).forEach(a=>{const r=d[a.id];if(r?r.colegio===e&&r.grado===g:!(a.desde&&a.desde>f))m.set(a.id,a)});
  Object.values(d).forEach(r=>{if(r.colegio===e&&r.grado===g&&!m.has(r.id))m.set(r.id,{...(alumno(r.id)||{id:r.id,nombre:r.nombre}),colegio:e,grado:g})});
  return[...m.values()].sort((a,b)=>cmp(a.nombre,b.nombre));
}
const estado=(id,f)=>reg(id,f)?.estado||'Ausente';
const cierre=(e,g,f)=>C[kc(f,e,g)];
const tomada=(e,g,f)=>!!cierre(e,g,f)||Object.values(R[f]||{}).some(r=>r.colegio===e&&r.grado===g&&vino(r.estado));
/** Días de clase del curso (con asistencia tomada). El día de hoy cuenta en las estadísticas recién cuando se cierra. */
function dias(e,g,pref,conHoy){
  const s=new Set(Object.keys(R));Object.keys(C).forEach(k=>s.add(k.split('|')[0]));
  return[...s].filter(f=>f.startsWith(pref)&&tomada(e,g,f)&&(conHoy||f!==hoy||cierre(e,g,f))).sort();
}
function cuenta(e,g,f){
  const n={total:0,Presente:0,Tarde:0,Justificado:0,Ausente:0};
  listaDia(e,g,f).forEach(a=>{n.total++;n[estado(a.id,f)]++});
  n.vino=n.Presente+n.Tarde;n.pct=pct(n.vino,n.total);return n;
}
/** Historial de un alumno: días de su curso desde que ingresó más sus registros en cursos anteriores. */
function histAlumno(a,pref,ds=dias(a.colegio,a.grado,pref)){
  const m=new Map();
  ds.forEach(f=>{const r=reg(a.id,f);if(r)m.set(f,r);else if(!(a.desde&&a.desde>f))m.set(f,{fecha:f,estado:'Ausente',hora:'',obs:''})});
  Object.keys(R).forEach(f=>{const r=R[f][a.id];if(r&&f.startsWith(pref)&&!m.has(f)&&(r.colegio!==a.colegio||r.grado!==a.grado))m.set(f,r)});
  return[...m.values()].sort((x,y)=>x.fecha<y.fecha?-1:1);
}
function resumen(h){
  const n={total:h.length,Presente:0,Tarde:0,Justificado:0,Ausente:0,racha:0,rachaMax:0};
  h.forEach(r=>{n[r.estado]++;if(vino(r.estado))n.racha=0;else n.rachaMax=Math.max(n.rachaMax,++n.racha)});
  n.vino=n.Presente+n.Tarde;n.faltas=n.Ausente+n.Justificado;n.pct=pct(n.vino,n.total);return n;
}

/* ---------- sincronización ---------- */
function net(t,c){const n=$('net');n.textContent=t;n.className='net '+(c||'')}
function netAhora(){
  const n=cola.length;
  if(pinMal)net('Revisar PIN','mal');
  else if(!enLinea)net('Sin conexión'+(n?' · '+n+' por enviar':''),'mal');
  else if(n)net(n+' por enviar',legado?'mal':'');
  else net('Guardado ✓','ok');
}
let enLinea=true;
/** Reemplaza en memoria lo que vino de la planilla y vuelve a poner encima lo pendiente. */
function recibir(regs,cierres,esDelLote){
  for(const f in R)for(const id in R[f])if(esDelLote(R[f][id]))delete R[f][id];
  regs.forEach(put);
  for(const k in C){const[fecha,colegio,grado]=k.split('|');if(esDelLote({fecha,colegio,grado}))delete C[k]}
  cierres.forEach(c=>C[kc(c.fecha,c.colegio,c.grado)]=c.hora||'✓');
  aplicarCola();guardarLocal();
}
function aplicarCola(){
  cola.forEach(c=>{
    if(c.tipo==='cierre'){if(c.reabrir)delete C[kc(c.fecha,c.colegio,c.grado)];else C[kc(c.fecha,c.colegio,c.grado)]=c.hora;return}
    const a=alumno(c.id),v=reg(c.id,c.fecha);if(!a||(c.auto&&v&&vino(v.estado)&&!v.pend))return;
    put({...c,colegio:v?.colegio||a.colegio,grado:v?.grado||a.grado,nombre:a.nombre,pend:true});
  });
}
const deLegado=r=>{const a=alumno(r.id)||{};return{...r,estado:'Presente',obs:'',ts:0,colegio:a.colegio||'',grado:a.grado||'',nombre:a.nombre||''}};
async function cargar(callado){
  if(!cfg.pin||pinMal)return;
  if(!callado)net('Conectando…');
  await enSerie(async()=>{
    try{
      const mes=ui.fecha.slice(0,7);let d;
      try{d=await api('datos',{mes});legado=false}
      catch(e){
        if(!e.viejo)throw e;
        legado=true;const al=await api('alumnos');alumnos=al;
        d={alumnos:al,rol:'admin',cursos:cursosExtra,bajas:[],registros:(await api('registros',{mes})).map(deLegado),cierres:[]};
      }
      alumnos=d.alumnos;cursosExtra=d.cursos;bajas=d.bajas;rol=d.rol;enLinea=true;
      LS.set('alumnos',alumnos);LS.set('cursos',cursosExtra);LS.set('rol',rol);LS.set('legado',legado);
      recibir(d.registros,d.cierres,r=>r.fecha.startsWith(mes));
    }catch(e){if(e.red)enLinea=false;if(!callado||pinMal)flash(e.message,true)}
  });
  pintar();enviar();
}
/** Trae el año completo del curso, para historial y estadísticas. */
const anios=new Set();
async function cargarAnio(anio,forzar){
  const e=ui.esc,g=ui.gra,k=kc(anio,e,g);if(!g||!cfg.pin||pinMal||(anios.has(k)&&!forzar))return;
  anios.add(k);
  try{
    await enSerie(async()=>{
      let d;
      if(legado){
        const ult=anio===hoy.slice(0,4)?+hoy.slice(5,7):12,regs=[];
        for(let m=1;m<=ult;m++)regs.push(...(await api('registros',{mes:anio+'-'+pad(m)})).map(deLegado));
        d={registros:regs.filter(r=>r.colegio===e&&r.grado===g),cierres:[]};
      }else d=await api('historial',{anio,colegio:e,grado:g});
      recibir(d.registros,d.cierres,r=>r.fecha.startsWith(anio)&&r.colegio===e&&r.grado===g);
    });
    pintar();
  }catch(e){anios.delete(k);if(forzar)flash(e.message,true)}
}
let enviando=false,espera=0;
async function enviar(){
  if(enviando||!cola.length||!cfg.pin||pinMal||navigator.onLine===false){netAhora();return}
  enviando=true;
  try{await enSerie(async()=>{
    cola=colaLeer();
    // 1) asistencia
    for(;;){
      const lote=cola.filter(c=>!c.tipo&&(!legado||c.estado==='Presente'||(c.estado==='Ausente'&&!c.obs))).slice(0,200);
      if(!lote.length)break;
      const listo=c=>lote.some(l=>l.id===c.id&&l.fecha===c.fecha&&l.ts===c.ts);
      let r;
      if(legado)r=await enviarLegado(lote);
      else{
        try{r=await api('guardar',{cambios:lote})}catch(e){if(e.viejo){legado=true;LS.set('legado',true)}throw e}
      }
      colaMod(q=>q.filter(c=>!listo(c)));
      r.registros.forEach(x=>{if(!cola.some(c=>c.id===x.id&&c.fecha===x.fecha))put(x)});
      const mal=[...r.desconocidos,...r.rechazados];
      mal.forEach(k=>{const[f,id]=k.split('|');if(R[f])delete R[f][id]});
      if(mal.length)flash(plural(mal.length,'registro no se pudo','registros no se pudieron')+' guardar: el alumno ya no está en la planilla',true);
    }
    // 2) cierres del día, siempre después de los registros
    if(!legado)for(const c of cola.filter(c=>c.tipo==='cierre')){
      if(cola.some(x=>!x.tipo&&x.fecha===c.fecha))break;
      let r;
      try{r=await api('cerrar',c)}catch(e){if(e.red||pinMal)throw e;colaMod(q=>q.filter(x=>x.ts!==c.ts));delete C[kc(c.fecha,c.colegio,c.grado)];flash(e.message,true);continue}
      colaMod(q=>q.filter(x=>x.ts!==c.ts));
      r.quitados.forEach(id=>{if(R[c.fecha])delete R[c.fecha][id]});r.registros.forEach(put);
      if(r.cierre)C[kc(c.fecha,c.colegio,c.grado)]=r.cierre.hora;
    }
    enLinea=true;espera=0;guardarLocal();
  })}catch(e){if(e.red)enLinea=false;espera=Math.min(60,(espera||4)*2)}
  finally{enviando=false;pintar()}
}
/** Con el script anterior solo se pueden guardar presentes; lo demás queda pendiente en el dispositivo. */
async function enviarLegado(lote){
  const f=lote[0].fecha,ps=lote.filter(c=>c.fecha===f&&c.estado==='Presente'),out={registros:[],desconocidos:[],rechazados:[]};
  for(let i=lote.length-1;i>=0;i--)if(lote[i].fecha!==f)lote.splice(i,1);
  if(ps.length){const r=await api('marcar',{fecha:f,ids:ps.map(c=>c.id)});out.desconocidos=r.desconocidos.map(id=>f+'|'+id);
    ps.filter(c=>!r.desconocidos.includes(c.id)).forEach(c=>out.registros.push(deLegado({fecha:f,id:c.id,hora:r.nuevos.includes(c.id)?r.hora:reg(c.id,f)?.hora||r.hora})))}
  for(const c of lote.filter(c=>c.estado==='Ausente')){await api('desmarcar',{fecha:f,id:c.id});out.registros.push({...deLegado({fecha:f,id:c.id,hora:''}),estado:'Ausente'})}
  return out;
}
let tic=0;
setInterval(()=>{
  tic+=4;
  const h=hoyStr();                                    // la app quedó abierta de un día para el otro
  if(h!==hoy){const seguia=ui.fecha===hoy;hoy=h;if(seguia){ui.fecha=h;ui.mes=h.slice(0,7);cargar(true)}pintar()}
  if(cola.length&&(!espera||tic%espera===0))enviar();
  else if(tic%92===0&&!document.hidden&&['inicio','asistencia','escanear'].includes(ui.v))cargar(true);   // ver lo que marcan otros dispositivos
},4000);
addEventListener('online',()=>{espera=0;enLinea=true;cargar(true)});
addEventListener('offline',()=>{enLinea=false;netAhora()});
addEventListener('storage',e=>{if(e.key==='aq-cola'){cola=colaLeer();aplicarCola();pintar()}});

/* ---------- registrar ---------- */
const abierto=(e,g,f)=>!cierre(e,g,f);
/** Único punto por donde se cambia la asistencia: guarda en el dispositivo al instante y después en la planilla. */
function registrar(id,f,cambio,auto){
  const a=alumno(id),v=reg(id,f);if(!a)return;
  const est=cambio.estado||v?.estado||'Ausente';
  const hora=!vino(est)?'':cambio.hora||(v&&vino(v.estado)&&v.hora)||(f===hoy?ahora():'');
  const c={id,fecha:f,estado:est,hora,obs:(cambio.obs??v?.obs??'').slice(0,200),ts:Math.max(Date.now(),(v?.ts||0)+1),auto:!!auto};
  colaMod(q=>[...q.filter(x=>x.tipo||x.id!==id||x.fecha!==f),c]);
  put({...c,colegio:v?.colegio||a.colegio,grado:v?.grado||a.grado,nombre:a.nombre,pend:true});
  guardarLocal();pintar();enviar();
}
function cambiarEstado(id,f,est){
  const a=alumno(id),v=reg(id,f);if(!a){flash('Ese alumno ya no está en el curso',true);return false}
  if(!abierto(v?.colegio||a.colegio,v?.grado||a.grado,f)){flash('El día está cerrado. Tocá "Reabrir el día" para corregir.',true);return false}
  if(v?.estado===est)return true;
  registrar(id,f,{estado:est});return true;
}

/* ---------- sonido ---------- */
let actx;
const audio=()=>{try{actx=actx||new(window.AudioContext||window.webkitAudioContext)();if(actx.state!=='running')actx.resume()}catch(e){}};
addEventListener('pointerdown',audio,{passive:true});         // los celulares solo habilitan el sonido después de un toque
function beep(tipo){
  navigator.vibrate?.(tipo==='ok'?60:[60,60,60]);if(!LS.get('sonido',true))return;
  try{audio();const t0=actx.currentTime;
    ({ok:[[1200,0,.1]],ya:[[700,0,.08],[700,.13,.08]],mal:[[260,0,.28]]})[tipo].forEach(([f,d,l])=>{const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=f;g.gain.value=.12;o.connect(g).connect(actx.destination);o.start(t0+d);o.stop(t0+d+l)});
  }catch(e){}
}

/* ---------- escaneo ---------- */
const recientes=new Map(),ultimos=[];
let ultimo=null,resTimer;
const limite=a=>LS.get('tarde',{})[a.colegio+'|'+a.grado]||'';
function modoEstado(a){if(ui.modo!=='auto')return ui.modo;const l=limite(a);return l&&ui.fecha===hoy&&ahora()>=l?'Tarde':'Presente'}
function resultado(o){ultimo={...o,n:(ultimo?.n||0)+1};pintarUltimo()}
function marcarCodigo(raw,deCamara){
  const code=String(raw||'').trim(),id=code.startsWith(PFX)?code.slice(PFX.length):code;
  const t=Date.now(),previo=recientes.get(id)||0;
  if(deCamara){recientes.set(id,t);if(t-previo<4000)return}      // mientras el QR siga frente a la cámara no se repite
  else recientes.set(id,t);
  const a=alumno(id),f=ui.fecha;
  if(!a){resultado({tipo:'mal',codigo:code});beep('mal');return}
  const v=reg(id,f);
  if(!abierto(v?.colegio||a.colegio,v?.grado||a.grado,f)){resultado({tipo:'cerrado',id,f});beep('mal');return}
  if(v&&vino(v.estado)){resultado({tipo:'ya',id,f});if(!deCamara||t-previo>15000)beep('ya');return}
  registrar(id,f,{estado:modoEstado(a)},true);
  ultimos.unshift(id);if(ultimos.length>8)ultimos.pop();
  resultado({tipo:'ok',id,f});beep('ok');pintar();
}
function pintarUltimo(){
  const el=$('ultimo'),u=ultimo;
  if(!u){el.className='ultimo';html(el,'Acá aparece el alumno detectado.');return}
  let cls,s;
  if(u.tipo==='mal'){cls='Ausente';s=`<strong>QR no reconocido</strong><span>Este código no pertenece a ningún alumno cargado.</span><span class="note">Código: ${esc(u.codigo.slice(0,40))}</span>`}
  else{
    const a=alumno(u.id);if(!a){ultimo=null;return pintarUltimo()}
    const r=reg(u.id,u.f),e=r?.estado||'Ausente',otro=a.grado!==ui.gra||a.colegio!==ui.esc;cls=e;
    const txt={ok:'Asistencia registrada',ya:'Ya estaba registrado',cerrado:'El día de este curso está cerrado'}[u.tipo];
    s=`<span>${ico(u.tipo==='cerrado'?'candado':e)} ${txt}</span><strong>${esc(a.nombre)}</strong><span>${e}${r?.hora?' · '+esc(r.hora)+' h':''} · ${esc(a.grado)}${otro?' <b>(es de otro curso: quedó anotado en el suyo)</b>':''}</span>`+
      (u.tipo==='cerrado'?'':`<div class="acc">${ESTADOS.filter(x=>x!==e).map(x=>`<button class="chico" data-est="${x}">${x}</button>`).join('')}</div>`);
  }
  if(el._n!==u.n){el._n=u.n;el.classList.remove('nuevo');void el.offsetWidth}
  el.className='ultimo nuevo '+cls;html(el,s);
}
$('ultimo').onclick=e=>{const b=e.target.closest('[data-est]');if(b&&ultimo?.id)cambiarEstado(ultimo.id,ultimo.f,b.dataset.est)};
$('fCod').onsubmit=e=>{e.preventDefault();const v=$('cod').value;$('cod').value='';if(v.trim())marcarCodigo(v);$('cod').focus()};
$('modo').onclick=e=>{const b=e.target.closest('[data-modo]');if(b){ui.modo=b.dataset.modo;pintar()}};

/* ---------- cámara en vivo ---------- */
let stream=null,track=null,running=false,det=null,wake=null;
const video=$('video'),cv=$('cv'),cx=cv.getContext('2d',{willReadFrequently:true});
if('BarcodeDetector' in window){BarcodeDetector.getSupportedFormats?.().then(f=>{if(f.includes('qr_code'))det=new BarcodeDetector({formats:['qr_code']})}).catch(()=>{})}
const btnCam=t=>$('btnCam').querySelector('span').textContent=t;
async function startCam(){
  if(!alumnos.length)flash('Primero cargá alumnos en la sección Alumnos',true);
  $('btnCam').disabled=true;
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false});
    if(ui.v!=='escanear'){stopCam();return}                      // cambió de sección mientras se abría
    video.srcObject=stream;await video.play();
  }catch(e){
    stopCam();
    flash(e.name==='NotAllowedError'?'Falta el permiso de cámara: habilitalo en el candado de la barra de direcciones':e.name==='NotFoundError'?'Este equipo no tiene cámara. Podés usar una lectora USB o escribir el código':'No se pudo abrir la cámara. Cerrá otras aplicaciones que la estén usando',true);return;
  }finally{$('btnCam').disabled=false}
  track=stream.getVideoTracks()[0];track.onended=()=>stopCam();
  const cap=track.getCapabilities?.()||{};
  if(cap.zoom){const z=$('zoom');z.min=cap.zoom.min;z.max=cap.zoom.max;z.step=cap.zoom.step||.1;z.value=track.getSettings().zoom||cap.zoom.min;$('zoomBox').hidden=false}
  if(cap.torch)$('btnLuz').hidden=false;
  $('camMsg').hidden=true;btnCam('Apagar cámara');running=true;loop();
  if(innerWidth<=860)$('cam').scrollIntoView({block:'start'});     // en el celular, cámara y resultado quedan a la vista
  navigator.wakeLock?.request('screen').then(w=>{if(running)wake=w;else w.release()}).catch(()=>{});
}
function stopCam(){running=false;luz=false;ui.lee=false;if(ui.tarea==='quiz')pintar();stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;wake?.release().catch(()=>{});wake=null;$('camMsg').hidden=false;btnCam('Encender cámara');$('zoomBox').hidden=true;$('btnLuz').hidden=true;$('boxes').innerHTML=''}
$('btnCam').onclick=()=>running?stopCam():startCam();
$('zoom').oninput=e=>track?.applyConstraints({advanced:[{zoom:+e.target.value}]}).catch(()=>{});
let luz=false;$('btnLuz').onclick=()=>{luz=!luz;track?.applyConstraints({advanced:[{torch:luz}]}).catch(()=>{})};

let tile=0;
async function detectar(){
  const W=video.videoWidth,H=video.videoHeight;if(!W)return[];
  if(det){try{return(await det.detect(video)).map(r=>({v:r.rawValue,pts:r.cornerPoints}))}catch(e){}}
  if(typeof jsQR!=='function')return[];
  // jsQR lee un código por imagen: alterno entre el cuadro entero y recortes para encontrar varios
  const s=Math.min(1,1280/Math.max(W,H));const w=Math.round(W*s),h=Math.round(H*s);
  cv.width=w;cv.height=h;cx.drawImage(video,0,0,w,h);
  const zonas=[[0,0,w,h],[0,0,w*.6,h*.6],[w*.4,0,w*.6,h*.6],[0,h*.4,w*.6,h*.6],[w*.4,h*.4,w*.6,h*.6],[w*.2,h*.2,w*.6,h*.6],
    // franjas angostas: con varios QR juntos, aíslan de a uno
    [0,0,w*.4,h],[w*.3,0,w*.4,h],[w*.6,0,w*.4,h],[0,0,w,h*.4],[0,h*.3,w,h*.4],[0,h*.6,w,h*.4]];
  const out=[];
  for(const k of [0,1+(tile++%5),6+(tile%6)]){
    const [x,y,zw,zh]=zonas[k].map(Math.round);
    const r=jsQR(cx.getImageData(x,y,zw,zh).data,zw,zh,{inversionAttempts:'dontInvert'});
    if(r&&r.data)out.push({v:r.data,pts:[r.location.topLeftCorner,r.location.topRightCorner,r.location.bottomRightCorner,r.location.bottomLeftCorner].map(p=>({x:(p.x+x)/s,y:(p.y+y)/s}))});
  }
  return out;
}
function dibujar(res){
  const svg=$('boxes');const W=video.videoWidth,H=video.videoHeight;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.setAttribute('preserveAspectRatio','xMidYMid slice');
  svg.innerHTML=res.map(r=>{const id=r.v.startsWith(PFX)?r.v.slice(PFX.length):r.v;
    return `<polygon points="${r.pts.map(p=>p.x+','+p.y).join(' ')}" fill="none" stroke="${alumno(id)?'#4fe0c6':'#ff6a5c'}" stroke-width="${Math.max(4,W/200)}"/>`}).join('');
}
async function loop(){
  while(running){
    const t0=performance.now();
    if(ui.tarea==='quiz'){try{await leerRespuestas()}catch(e){console.error(e)}await new Promise(r=>setTimeout(r,60));continue}
    try{const res=await detectar();if(!running)break;dibujar(res);res.forEach(r=>marcarCodigo(r.v,true))}catch(e){console.error(e)}
    await new Promise(r=>setTimeout(r,Math.max(60,150-(performance.now()-t0))));
  }
}

/* ---------- cuestionario ----------
   Cada alumno gira su tarjeta: la letra que queda arriba es su respuesta. Se guarda solo en este dispositivo.
   quizzes: [{id,titulo,colegio,grado,fecha,abierto,i,preguntas:[{t,ok,r:{idAlumno:letra}}]}] */
let quizzes=LS.get('quizzes',[]),lector=null;const vistas=new Map();
const guardarQuiz=()=>{if(!LS.set('quizzes',quizzes))flash('No queda espacio en este dispositivo: borrá cuestionarios viejos',true)};
const quizDe=()=>quizzes.find(q=>q.abierto&&q.colegio===ui.esc&&q.grado===ui.gra);
const preg=q=>q.preguntas[q.i];
/** Letra que está arriba en la imagen, o null si la tarjeta está muy inclinada. p: esquinas del código en su propio sentido. */
function ladoArriba([si,sd,id,ii]){
  const ux=(si.x+sd.x-id.x-ii.x)/2,uy=(si.y+sd.y-id.y-ii.y)/2,g=(Math.atan2(ux,-uy)*180/Math.PI+360)%360;   // giro horario de la tarjeta
  const k=Math.round(g/90),desvio=Math.abs(g-k*90);
  return desvio>32?null:LETRAS[(4-k%4)%4];
}
function prepararLector(){
  return lector||(lector=(async()=>{
    if(!window.ZXingWASM)await Informes.script('lib/zxing_reader.js');
    await ZXingWASM.prepareZXingModule({overrides:{locateFile:f=>new URL('lib/'+f,document.baseURI).href},fireImmediately:true});return true;
  })().catch(e=>{console.warn('Lector múltiple no disponible',e);return false}));
}
async function detectarGiro(){
  const W=video.videoWidth,H=video.videoHeight;if(!W)return[];
  if(await prepararLector()){
    cv.width=W;cv.height=H;cx.drawImage(video,0,0,W,H);
    return(await ZXingWASM.readBarcodes(cx.getImageData(0,0,W,H),{formats:['QRCode'],tryHarder:true,tryRotate:true,tryInvert:false,maxNumberOfSymbols:80})).filter(r=>r.isValid&&r.text).map(r=>({v:r.text,pts:[r.position.topLeft,r.position.topRight,r.position.bottomRight,r.position.bottomLeft]}));
  }
  const d=det;det=null;try{return await detectar()}finally{det=d}          // jsQR también informa el sentido del código
}
async function leerRespuestas(){
  const res=await detectarGiro();if(!running||ui.tarea!=='quiz')return;
  const q=quizDe(),al=new Set(delGrado().map(a=>a.id)),W=video.videoWidth,H=video.videoHeight,s=[],t0=Date.now();let nuevas=0;
  for(const r of res){
    const id=r.v.startsWith(PFX)?r.v.slice(PFX.length):r.v,l=ladoArriba(r.pts),mio=al.has(id),c=r.pts.reduce((o,p)=>({x:o.x+p.x/4,y:o.y+p.y/4}),{x:0,y:0}),t=Math.hypot(r.pts[0].x-r.pts[1].x,r.pts[0].y-r.pts[1].y);
    s.push(`<polygon points="${r.pts.map(p=>p.x+','+p.y).join(' ')}" fill="${mio&&l?'#0e9a86cc':'none'}" stroke="${mio?l?'#4fe0c6':'#ffd34d':'#ff6a5c'}" stroke-width="${Math.max(3,W/300)}"/>${mio&&l?`<text x="${c.x}" y="${c.y}" fill="#fff" stroke="none" font-weight="800" font-size="${t*.8}" text-anchor="middle" dominant-baseline="central">${l}</text>`:''}`);
    if(!mio||!l||!q||!ui.lee)continue;
    const v=vistas.get(id);vistas.set(id,{l,t:t0});
    if(v?.l===l&&t0-v.t<3000&&preg(q).r[id]!==l){preg(q).r[id]=l;nuevas++}    // dos lecturas iguales: evita anotar mientras la está girando
  }
  const b=$('boxes');b.setAttribute('viewBox',`0 0 ${W} ${H}`);b.setAttribute('preserveAspectRatio','xMidYMid slice');b.innerHTML=s.join('');
  if(nuevas){guardarQuiz();beep('ok');pintar()}
}
const opLetra=v=>['–',...LETRAS].map((l,i)=>`<option value="${i?l:''}"${(v||'')===(i?l:'')?' selected':''}>${l}</option>`).join('');
function puntaje(q){const c=q.preguntas.filter(p=>p.ok);return id=>({b:c.filter(p=>p.r[id]===p.ok).length,t:c.length})}
/** Los alumnos actuales del curso más los que respondieron y ya no están. */
function alumnosQuiz(q){const m=new Map(delCurso(q.colegio,q.grado).map(a=>[a.id,a]));q.preguntas.forEach(p=>Object.keys(p.r).forEach(id=>{if(!m.has(id))m.set(id,alumno(id)||[...bajas].find(b=>b.id===id)||{id,nombre:'(alumno quitado)'})}));return[...m.values()].sort((a,b)=>cmp(a.nombre,b.nombre))}
function pQuiz(){
  const el=$('quiz'),q=quizDe(),al=delGrado(),foco=document.activeElement;
  $('hudT').textContent=al.length;$('hudN').textContent=q?al.filter(a=>preg(q).r[a.id]).length:0;
  if(el.contains(foco)&&(foco.matches('input')||foco.matches('select')))return;                    // no interrumpir a quien está escribiendo
  if(!al.length){html(el,vacio());return}
  if(!q){
    const l=quizzes.filter(x=>x.colegio===ui.esc&&x.grado===ui.gra);
    html(el,`<div class="card"><h2>Nuevo cuestionario</h2><form id="fQuiz"><label>Título<input id="qTit" maxlength="80" placeholder="Repaso de fracciones" required></label><button>Empezar con ${esc(ui.gra)}</button></form><p class="note">Hacés la pregunta y cada alumno levanta su tarjeta con la letra elegida hacia arriba. Al pasar la cámara por el curso se anotan todas.</p></div>
    ${l.length?`<div class="card"><h2>Cuestionarios de ${esc(ui.gra)}</h2><ul class="list">${l.map(x=>`<li><span>${esc(x.titulo)}<small>${fCorta(x.fecha)} · ${plural(x.preguntas.length,'pregunta','preguntas')}</small></span><span class="acciones"><button class="sec chico" data-q="ver" data-id="${esc(x.id)}">Resultados</button><button class="sec chico" data-q="abrir" data-id="${esc(x.id)}">Continuar</button><button class="peligro chico" data-q="borrar" data-id="${esc(x.id)}">Eliminar</button></span></li>`).join('')}</ul></div>`:''}`);return;
  }
  const p=preg(q),n=Object.fromEntries(LETRAS.map(l=>[l,al.filter(a=>p.r[a.id]===l).length])),max=Math.max(1,...Object.values(n)),faltan=al.filter(a=>!p.r[a.id]).length,ult=q.i===q.preguntas.length-1;
  html(el,`<div class="card"><div class="row nav"><button class="sec chico" data-q="ant" data-k="ant" ${q.i?'':'disabled'}>Anterior</button><h2>Pregunta ${q.i+1} de ${q.preguntas.length}</h2><button class="chico" data-q="sig" data-k="sig">${ult?'Nueva':'Siguiente'}</button></div>
    <button class="grande${ui.lee?' sec':''}" data-q="leer" data-k="leer" style="width:100%;margin-bottom:12px">${ui.lee?'Pausar la lectura':'Leer respuestas'}</button>
    <label>Pregunta (opcional)<input data-q="texto" maxlength="200" value="${esc(p.t)}" placeholder="¿Cuánto es 1/2 + 1/4?"></label>
    <div style="margin-top:12px"><span class="note">Respuesta correcta</span><div class="letras" role="group" aria-label="Respuesta correcta">${LETRAS.map(l=>`<button data-q="ok" data-l="${l}" data-k="ok${l}" aria-pressed="${p.ok===l}">${l}</button>`).join('')}<button data-q="ok" data-l="" data-k="ok" aria-pressed="${!p.ok}">Sin</button></div></div>
    <div class="barras">${LETRAS.map(l=>`<div class="${p.ok===l?'bien':''}"><span>${l}${p.ok===l?' ✓':''}</span><i style="width:${n[l]/max*100}%"></i><span>${n[l]}</span></div>`).join('')}</div>
    <p class="note">${faltan?plural(faltan,'alumno todavía no respondió','alumnos todavía no respondieron'):'Respondieron todos.'}</p>
    <div class="row" style="margin-top:12px"><button class="sec chico" data-q="vaciar">Borrar respuestas</button><button class="sec chico" data-q="ver" data-id="${esc(q.id)}">Resultados</button><button class="sec chico" data-q="fin">Terminar</button></div></div>
  <div class="card"><h2>${esc(q.titulo)}</h2><ul class="list">${al.map(a=>{const r=p.r[a.id];return`<li><span>${esc(a.nombre)}${r&&p.ok?`<small>${r===p.ok?'Correcta':'Incorrecta'}</small>`:''}</span><select data-q="mano" data-id="${esc(a.id)}" aria-label="Respuesta de ${esc(a.nombre)}">${opLetra(r)}</select></li>`}).join('')}</ul></div>`);
}
function informeQuiz(q){
  const[curso,div]=partes(q.grado),pts=puntaje(q),con=q.preguntas.some(p=>p.ok);
  return{titulo:q.titulo,datos:[['Establecimiento',q.colegio],['Curso',curso],['División',div||'–'],['Fecha',fCorta(q.fecha)]],
    cols:['Nombre y apellido',...q.preguntas.map((_,i)=>'P'+(i+1)),...(con?['Correctas','%']:[])],
    filas:[...(con?[['Respuesta correcta',...q.preguntas.map(p=>p.ok||'–'),'','']]:[]),...alumnosQuiz(q).map(a=>{const s=pts(a.id);return[a.nombre,...q.preguntas.map(p=>p.r[a.id]||'–'),...(con?[s.b,pct(s.b,s.t)]:[])]})],
    pie:q.preguntas.map((p,i)=>p.t?`P${i+1}: ${p.t}`:'').filter(Boolean).join('  |  '),archivo:`Cuestionario ${q.titulo} ${q.grado} ${q.fecha}`,horizontal:q.preguntas.length>8,sinColor:true};
}
function verQuiz(q){
  const i=informeQuiz(q);
  ventana(`<form method="dialog"><h2>${esc(q.titulo)}</h2><p class="note">${esc(q.grado)} · ${fCorta(q.fecha)}</p><div class="scroll" style="max-height:52vh"><table class="planilla"><tr>${i.cols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr>${i.filas.map((f,n)=>`<tr>${f.map((c,k)=>{const ok=k&&k<=q.preguntas.length&&q.preguntas[k-1].ok,al=ok&&i.filas[n][0]!=='Respuesta correcta'&&c!=='–';return`<td>${al?`<b class="${c===ok?'Presente':'Ausente'}">${esc(c)}</b>`:esc(typeof c==='number'?String(c).replace('.',','):c)}</td>`}).join('')}</tr>`).join('')}</table></div><div class="row"><button type="button" class="sec chico" data-inf="xlsx">Excel</button><button type="button" class="sec chico" data-inf="pdf">PDF</button><button type="button" class="sec chico" data-inf="csv">CSV</button><button class="chico" value="no">Listo</button></div></form>`);
  dlg.querySelectorAll('[data-inf]').forEach(b=>b.onclick=()=>conBoton(b,()=>Informes[b.dataset.inf](i)));
}
$('tareas').onclick=e=>{const b=e.target.closest('[data-tarea]');if(!b)return;ui.tarea=b.dataset.tarea;vistas.clear();$('boxes').innerHTML='';if(ui.tarea==='quiz')prepararLector();pintar()};
$('quiz').addEventListener('submit',e=>{e.preventDefault();const titulo=$('qTit').value.trim();if(!titulo)return;$('qTit').blur();
  quizzes.unshift({id:Date.now().toString(36),titulo,colegio:ui.esc,grado:ui.gra,fecha:hoy,abierto:true,i:0,preguntas:[{t:'',ok:'',r:{}}]});guardarQuiz();pintar()});
$('quiz').addEventListener('change',e=>{const d=e.target.dataset,q=quizDe();if(!q)return;
  if(d.q==='texto')preg(q).t=e.target.value.trim();
  if(d.q==='mano'){if(e.target.value)preg(q).r[d.id]=e.target.value;else delete preg(q).r[d.id];e.target.blur()}
  guardarQuiz();setTimeout(pintar,250)});
$('quiz').addEventListener('click',async e=>{
  const b=e.target.closest('button[data-q]');if(!b)return;const d=b.dataset,q=quizDe(),x=quizzes.find(z=>z.id===d.id);vistas.clear();
  if(d.q==='ver')return verQuiz(x);
  if(d.q==='leer'){ui.lee=!ui.lee;pintar();if(ui.lee&&!running)startCam();return}
  if(['ant','sig','fin','abrir'].includes(d.q))ui.lee=false;       // las tarjetas que siguen levantadas no cuentan para otra pregunta
  if(d.q==='abrir'){quizzes.forEach(z=>{if(z.colegio===x.colegio&&z.grado===x.grado)z.abierto=z===x})}
  else if(d.q==='borrar'){if(!await confirmar('Eliminar cuestionario',`Se borran "${x.titulo}" y sus respuestas de este dispositivo.`,'Eliminar',true))return;quizzes=quizzes.filter(z=>z!==x)}
  else if(!q)return;
  else if(d.q==='ant')q.i=Math.max(0,q.i-1);
  else if(d.q==='sig'){if(q.i===q.preguntas.length-1)q.preguntas.push({t:'',ok:'',r:{}});q.i++}
  else if(d.q==='ok')preg(q).ok=d.l;
  else if(d.q==='vaciar'){if(Object.keys(preg(q).r).length&&!await confirmar('Borrar respuestas',`Se borran las respuestas de la pregunta ${q.i+1}.`,'Borrar',true))return;preg(q).r={}}
  else if(d.q==='fin'){q.abierto=false;while(q.preguntas.length>1&&(p=>!p.t&&!p.ok&&!Object.keys(p.r).length)(q.preguntas.at(-1)))q.preguntas.pop();q.i=Math.min(q.i,q.preguntas.length-1);guardarQuiz();pintar();return verQuiz(q)}
  guardarQuiz();pintar();
});

/* ---------- gráficos ---------- */
const chip=e=>`<span class="chip ${e}">${ico(e)}${e}</span>`;
function apilada(n){
  const ley=ESTADOS.map(e=>`<span><i class="punto b-${e}"></i>${e} <b>${n[e]}</b></span>`).join('');
  return `<div class="apilada" role="img" aria-label="${ESTADOS.map(e=>n[e]+' '+e).join(', ')}">${ESTADOS.filter(e=>n[e]).map(e=>`<i class="b-${e}" style="flex:${n[e]} 1 0" data-tip="${e}: ${n[e]} (${pctTxt(pct(n[e],n.total))})"></i>`).join('')}</div><div class="leyenda">${ley}</div>`;
}
/** Gráfico de % de asistencia. pts=[{x:etiqueta, y:0-100|null, tip}] ; tipo 'linea' o 'columnas' */
function grafico(pts,tipo,titulo){
  const con=pts.filter(p=>p.y!=null);if(!con.length)return'<p class="note">Todavía no hay asistencia tomada en este período.</p>';
  const W=640,H=220,L=40,D=14,T=18,B=26,aw=W-L-D,ah=H-T-B,Y=v=>T+ah*(1-v/100),n=pts.length;
  const X=i=>tipo==='linea'?(n===1?L+aw/2:L+8+(aw-16)*i/(n-1)):L+aw*(i+.5)/n,paso=aw/n;
  let s=[0,25,50,75,100].map(v=>`<line class="eje" x1="${L}" x2="${W-D}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L-7}" y="${Y(v)+4}" text-anchor="end">${v}%</text>`).join('');
  const cada=Math.ceil(n/(tipo==='linea'?10:12));
  pts.forEach((p,i)=>{if(i%cada===0)s+=`<text x="${X(i)}" y="${H-6}" text-anchor="middle">${esc(p.x)}</text>`});
  if(tipo==='linea'){
    const l=pts.map((p,i)=>`${i?'L':'M'}${X(i).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('');
    if(n>1)s+=`<path class="area" d="${l}L${X(n-1)} ${Y(0)}L${X(0)} ${Y(0)}Z"/><path class="lin" d="${l}"/>`;
    pts.forEach((p,i)=>s+=`<rect class="hit" tabindex="0" x="${X(i)-paso/2}" y="${T}" width="${paso}" height="${ah}" data-tip="${esc(p.tip)}" aria-label="${esc(p.tip)}"/><circle class="dot" r="${i===n-1||n<16?4.5:0}" cx="${X(i)}" cy="${Y(p.y)}" pointer-events="none"/>`);
    s+=`<text class="v" x="${Math.min(X(n-1),W-D-4)}" y="${Y(pts[n-1].y)+(n>1&&pts[n-2].y>pts[n-1].y?20:-10)}" text-anchor="${n>1?'end':'middle'}">${pctTxt(pts[n-1].y)}</text>`;
  }else{
    const w=Math.min(24,paso-6);
    pts.forEach((p,i)=>{if(p.y==null)return;const y=Y(p.y),h=Y(0)-y,r=Math.min(4,h),x=X(i)-w/2;
      s+=`<rect class="hit" tabindex="0" x="${X(i)-paso/2}" y="${T}" width="${paso}" height="${ah}" data-tip="${esc(p.tip)}" aria-label="${esc(p.tip)}"/><path class="col" pointer-events="none" d="M${x} ${y+h}V${y+r}q0-${r} ${r}-${r}H${x+w-r}q${r} 0 ${r} ${r}V${y+h}Z"/><text class="v" x="${X(i)}" y="${y-6}" text-anchor="middle">${Math.round(p.y)}</text>`});
  }
  return `<svg class="graf" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(titulo)}">${s}</svg>`;
}
const ptDia=(e,g,f)=>{const n=cuenta(e,g,f);return{x:f.slice(8)+'/'+f.slice(5,7),y:n.pct,tip:`${fLarga(f)}\n${pctTxt(n.pct)} de asistencia\n${n.vino} de ${n.total} alumnos`}};
const tip=$('tip');
function verTip(el){if(!el){tip.hidden=true;return}tip.textContent=el.dataset.tip;tip.hidden=false;const b=el.getBoundingClientRect(),t=tip.getBoundingClientRect();
  tip.style.left=Math.max(8,Math.min(innerWidth-t.width-8,b.left+b.width/2-t.width/2))+'px';tip.style.top=(b.top-t.height-6<4?b.top+12:b.top-t.height-6)+'px'}
['pointerover','focusin'].forEach(n=>document.addEventListener(n,e=>verTip(e.target.closest?.('[data-tip]'))));
addEventListener('scroll',()=>verTip(null),{passive:true});

/* ---------- pantallas ---------- */
let pend=false;
function pintar(){if(pend)return;pend=true;queueMicrotask(()=>{pend=false;pintarYa()})}
function pintarYa(){
  document.body.classList.toggle('docente',rol==='docente');
  pintarBarra();netAhora();
  html($('avisos'),(legado?'<div class="aviso"><span><b>Falta actualizar el script de Google.</b> Mientras tanto se guardan los presentes como siempre; tardanzas, justificados, observaciones y cierres quedan esperando en este dispositivo.</span></div>':'')+
    (pinMal?'<div class="aviso"><span><b>El PIN no fue aceptado.</b> Lo que registres queda guardado en este dispositivo hasta que ingreses el PIN correcto.</span><button class="sec chico" data-cfg>Ingresar PIN</button></div>':'')+
    (ui.fecha!==hoy&&['escanear','asistencia'].includes(ui.v)?`<div class="aviso"><span>Estás viendo el <b>${fLarga(ui.fecha)}</b>, no el día de hoy.</span><button class="sec chico" data-hoy>Ir a hoy</button></div>`:''));
  ({inicio:pInicio,escanear:pEscanear,asistencia:pAsistencia,alumnos:pAlumnos,historial:pHistorial,ajustes:pAjustes})[ui.v]();
}
$('avisos').onclick=e=>{if(e.target.closest('[data-hoy]'))fijarFecha(hoy);if(e.target.closest('[data-cfg]'))pedirPin()};
function pintarBarra(){
  const cs=colegios();if(!cs.includes(ui.esc))ui.esc=cs[0]||'';
  html($('selEsc'),cs.length?cs.map(c=>`<option>${esc(c)}</option>`).join(''):'<option value="">Sin colegios</option>');$('selEsc').value=ui.esc;
  const gs=grados(ui.esc);if(!gs.includes(ui.gra))ui.gra=gs[0]||'';
  html($('selGra'),gs.length?gs.map(g=>`<option>${esc(g)}</option>`).join(''):'<option value="">Sin cursos</option>');$('selGra').value=ui.gra;
  $('fecha').max=hoy;if(document.activeElement!==$('fecha'))$('fecha').value=ui.fecha;
  LS.set('esc',ui.esc);LS.set('gra',ui.gra);
}
const vacio=()=>`<div class="card"><h2>Todavía no hay alumnos en este curso</h2><p class="note">Creá el curso y cargá la lista de alumnos para empezar a tomar asistencia.</p><div class="row" style="margin-top:14px"><button data-ir="alumnos">Cargar alumnos</button></div></div>`;
const situacion=(e,g,f)=>cierre(e,g,f)?`<span class="chip Presente">${ico('candado')}Cerrada</span>`:tomada(e,g,f)?'<span class="chip Tarde" style="padding-left:11px">En curso</span>':'<span class="chip gris">Sin tomar</span>';

function pInicio(){
  const e=ui.esc,g=ui.gra,f=ui.fecha,n=cuenta(e,g,f),el=$('ini');
  const cab=`<div class="titulo"><div><h1>${esc(g||'Asistencia')}</h1><p class="note">${esc(e)}${e?' · ':''}${fLarga(f,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</p></div><div class="row">${g?situacion(e,g,f):''}<button class="grande" data-ir="escanear">${ico('qr')}Tomar asistencia</button></div></div>`;
  if(!n.total){html(el,cab+vacio());return}
  const tile=(t,v,c,s)=>`<div class="tile"><span>${c?`<i class="punto b-${c}"></i>`:''}${t}</span><b>${v}</b>${s?`<small>${s}</small>`:''}</div>`;
  const hay=tomada(e,g,f);
  const ult=dias(e,g,'').filter(x=>x<=f).slice(-15),ds=dias(e,g,f.slice(0,4));
  const alertas=delGrado().map(a=>({a,r:resumen(histAlumno(a,f.slice(0,4),ds)).racha})).filter(x=>x.r>=ALERTA_FALTAS).sort((x,y)=>y.r-x.r);
  const otros=cursos();
  html(el,cab+`<div class="tiles">${tile('Alumnos',n.total)}${tile('Presentes',n.Presente,'Presente')}${tile('Llegadas tarde',n.Tarde,'Tarde')}${tile('Ausentes',hay?n.Ausente:'–','Ausente',hay?'':'sin tomar todavía')}${tile('Justificados',n.Justificado,'Justificado')}${tile('Asistencia',hay?pctTxt(n.pct):'–','','presentes + tarde')}</div>
  <div class="grid2"><div>
    ${hay?`<div class="card"><h2>El curso ese día</h2>${apilada(n)}</div>`:''}
    <div class="card"><h2>Evolución de la asistencia</h2>${grafico(ult.map(x=>ptDia(e,g,x)),'linea','Asistencia de los últimos días')}${ult.length?'<p class="note">Últimos días con asistencia tomada. El día de hoy se suma al cerrarlo.</p>':''}</div>
  </div><div>
    <div class="card"><h2>Inasistencias seguidas</h2>${alertas.length?`<ul class="list">${alertas.map(({a,r})=>`<li><span>${esc(a.nombre)}<small>${r} días sin venir</small></span><button class="sec chico" data-ver="${esc(a.id)}">Ver historial</button></li>`).join('')}</ul>`:`<p class="note">Ningún alumno acumula ${ALERTA_FALTAS} o más faltas seguidas.</p>`}</div>
    ${otros.length>1?`<div class="card"><h2>Todos los cursos</h2><ul class="list">${otros.map(c=>{const m=cuenta(c.colegio,c.grado,f);return`<li><span>${esc(c.grado)}<small>${esc(c.colegio)} · ${m.vino} de ${m.total}</small></span>${situacion(c.colegio,c.grado,f)}<button class="sec chico" data-curso="${esc(c.colegio)}|${esc(c.grado)}">Abrir</button></li>`}).join('')}</ul></div>`:''}
  </div></div>`);
}
function pEscanear(){
  const qz=ui.tarea==='quiz';document.body.classList.toggle('quiz',qz);
  document.querySelectorAll('[data-tarea]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tarea===ui.tarea));
  $('hudQ').textContent=qz?'respondieron':'presentes';if(qz)return pQuiz();
  const n=cuenta(ui.esc,ui.gra,ui.fecha);$('hudN').textContent=n.vino;$('hudT').textContent=n.total;
  document.querySelectorAll('[data-modo]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.modo===ui.modo));
  const l=limite({colegio:ui.esc,grado:ui.gra});
  $('modoTxt').textContent=ui.modo==='auto'?(l?`Tarde desde las ${l}`:'Presente (sin horario de tardanza)'):`Todos quedan como ${ui.modo}`;
  pintarUltimo();
  html($('lstUlt'),ultimos.map(id=>{const a=alumno(id),r=reg(id,ui.fecha);return a&&r?`<li><span>${esc(a.nombre)}<small>${esc(r.hora)} · ${esc(a.grado)}</small></span>${chip(r.estado)}</li>`:''}).join('')||'<li class="note">Todavía no escaneaste a nadie.</li>');
}
function pAsistencia(){
  const e=ui.esc,g=ui.gra,f=ui.fecha,lista=listaDia(e,g,f),n=cuenta(e,g,f),cer=cierre(e,g,f),q=norm($('buscaHoy').value);
  $('tHoy').textContent=(g?g+' · ':'')+fLarga(f);
  $('sHoy').textContent=cer?`Día cerrado${cer!=='✓'?' a las '+cer:''}. Los registros están protegidos.`:'Los cambios se guardan solos. Al terminar, cerrá el día.';
  html($('accHoy'),!lista.length?'':(cer?`<button class="sec" id="btnAbrir">Reabrir el día</button>`:`<button id="btnCerrar">${ico('candado')}Cerrar y guardar el día</button>`)+exportar('dia'));
  html($('resHoy'),lista.length?apilada(n):'');
  const filas=lista.filter(a=>!q||norm(a.nombre).includes(q)).map(a=>{const r=reg(a.id,f),est=r?.estado||'Ausente',i=esc(a.id),no=cer||!alumno(a.id)?'disabled':'';
    return`<tr><td>${esc(a.nombre)}${r?.pend?' <span class="pend">guardando…</span>':''}</td><td class="ce"><div class="est" role="group" aria-label="Estado de ${esc(a.nombre)}">${ESTADOS.map(x=>`<button class="${x}" data-k="${i}-${x}" data-id="${i}" data-est="${x}" aria-pressed="${x===est}" ${no}>${ico(x)}${x==='Justificado'?'Justif.':x}</button>`).join('')}</div></td><td class="hora">${esc(r?.hora||'–')}</td><td class="co"><input data-k="${i}-obs" data-obs="${i}" maxlength="200" aria-label="Observaciones de ${esc(a.nombre)}" placeholder="${no?'':'Agregar observación'}" value="${esc(r?.obs)}" ${no}></td></tr>`});
  if(document.activeElement?.dataset?.obs)return;               // no interrumpir a quien está escribiendo
  html($('tbHoy'),filas.join('')||`<tr><td colspan="4" class="note">${lista.length?'Nadie coincide con la búsqueda.':'No hay alumnos en este curso. Cargalos en la sección Alumnos.'}</td></tr>`);
}
function guardarObs(el){const id=el.dataset.obs,v=el.value.trim();if((reg(id,ui.fecha)?.obs||'')!==v)registrar(id,ui.fecha,{obs:v})}
let ot;
$('tbHoy').oninput=e=>{const o=e.target;if(o.dataset.obs){clearTimeout(ot);ot=setTimeout(()=>guardarObs(o),900)}};
$('tbHoy').onchange=e=>{if(e.target.dataset.obs){clearTimeout(ot);guardarObs(e.target)}};
$('tbHoy').addEventListener('focusout',()=>setTimeout(pintar,250));
$('tbHoy').onclick=e=>{const b=e.target.closest('[data-est]');if(b)cambiarEstado(b.dataset.id,ui.fecha,b.dataset.est)};
$('buscaHoy').oninput=pintar;
$('accHoy').onclick=async e=>{
  const cerrar=e.target.closest('#btnCerrar'),abrir=e.target.closest('#btnAbrir');if(!cerrar&&!abrir)return;
  const g=ui.gra,es=ui.esc,f=ui.fecha,n=cuenta(es,g,f);
  if(cerrar&&!await confirmar('Cerrar el día',`${g}, ${fLarga(f)}: ${plural(n.vino,'alumno asistió','alumnos asistieron')} (${n.Tarde} tarde) y ${plural(n.Ausente+n.Justificado,'faltó','faltaron')} (${n.Justificado} con justificación).`+(n.vino?'':' No hay ningún presente: ¿seguro que hubo clase?')+' Los que no tienen registro quedan como ausentes. Después podés reabrirlo si hace falta.','Cerrar y guardar'))return;
  const c={tipo:'cierre',fecha:f,colegio:es,grado:g,hora:ahora(),reabrir:!!abrir,ts:Date.now()};
  colaMod(q=>[...q.filter(x=>!(x.tipo&&x.fecha===f&&x.colegio===es&&x.grado===g)),c]);aplicarCola();guardarLocal();pintar();enviar();
  flash(abrir?'Día reabierto: ya podés corregir':'Día cerrado y guardado');
};

/* La tarjeta: el mismo código QR de siempre, con una letra en cada lado. La que queda arriba es la respuesta.
   Medidas en módulos (cuadraditos) del código; b es el borde que ocupan el margen blanco y la letra. */
const LETRAS=['A','B','C','D'];
function tarjetaQr(a){
  const q=qrcode(0,'M');q.addData(PFX+a.id);q.make();const n=q.getModuleCount(),b=n*.14,T=n+2*b,m=[];
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(q.isDark(i,j))m.push([j+b,i+b]);
  return{m,T,b,letras:LETRAS.map((l,k)=>({l,g:k*90}))};      // A arriba, B derecha, C abajo, D izquierda
}
function qrSvg(a){
  const{m,T,b,letras}=tarjetaQr(a);
  return `<svg class="marco" viewBox="0 0 ${T} ${T}" shape-rendering="crispEdges"><path d="${m.map(([x,y])=>`M${x.toFixed(2)} ${y.toFixed(2)}h1v1h-1z`).join('')}"/>${letras.map(({l,g})=>`<text x="${T/2}" y="${(b*.66).toFixed(2)}" font-size="${(b*.74).toFixed(2)}" font-family="Arial,sans-serif" font-weight="700" text-anchor="middle" transform="rotate(${g} ${T/2} ${T/2})">${l}</text>`).join('')}</svg>`;
}
const tarjeta=a=>`<div class="qr">${qrSvg(a)}<div>${esc(a.nombre)}</div><small>${esc(a.grado)} · ${esc(a.colegio)}</small></div>`;
async function qrPng(a){
  const{m,T,b,letras}=tarjetaQr(a),e=24,W=Math.round(T*e),H=W+110,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d'),o=Math.round(b*e);
  x.fillStyle='#fff';x.fillRect(0,0,W,H);x.fillStyle='#000';m.forEach(([i,j])=>x.fillRect(o+Math.round(i-b)*e,o+Math.round(j-b)*e,e,e));
  x.textAlign='center';x.font=`bold ${Math.round(b*.74*e)}px Arial,sans-serif`;
  letras.forEach(({l,g})=>{x.save();x.translate(W/2,W/2);x.rotate(g*Math.PI/180);x.fillText(l,0,-W/2+b*.66*e);x.restore()});
  x.font='bold 36px system-ui,sans-serif';x.fillText(a.nombre,W/2,W+36,W-30);x.font='26px system-ui,sans-serif';x.fillText(a.grado+' · '+a.colegio,W/2,W+78,W-30);
  return new Promise(r=>c.toBlob(r,'image/png'));
}
const archivoQr=a=>Informes.limpio('QR_'+a.grado+'_'+a.nombre+'_'+a.id.slice(0,4))+'.png';
function imprimir(l,grandes){const p=$('printArea');p.className=grandes?'grandes':'';p.innerHTML=l.map(tarjeta).join('');print()}
function pAlumnos(){
  const q=norm($('buscaAlu').value.trim()),l=q?alumnos.filter(a=>norm(a.nombre).includes(q)).sort((a,b)=>cmp(a.nombre,b.nombre)).slice(0,100):delGrado();
  $('sAlu').textContent=q?plural(l.length,'resultado','resultados')+' en todos los cursos':ui.gra?`${ui.gra} · ${ui.esc}: ${plural(l.length,'alumno','alumnos')}`:'';
  html($('lstAlu'),l.map(a=>`<li><span>${esc(a.nombre)}${q?`<small>${esc(a.grado)} · ${esc(a.colegio)}</small>`:''}</span><span class="acciones"><button class="sec chico" data-qr="${esc(a.id)}">${ico('qr')}QR</button><button class="sec chico admin" data-edit="${esc(a.id)}">Editar</button><button class="peligro chico admin" data-del="${esc(a.id)}">Quitar</button></span></li>`).join('')||`<li class="note">${q?'Nadie coincide con la búsqueda.':'Este curso todavía no tiene alumnos.'}</li>`);
  const op=opciones(ui.esc,ui.gra);if($('aCurso')._c!==ui.esc+ui.gra||$('aCurso')._n!==op.length){const cambio=$('aCurso')._c!==ui.esc+ui.gra,v=$('aCurso').value;$('aCurso').innerHTML=op||'<option value="">Primero creá un curso</option>';if(!cambio)$('aCurso').value=v;$('aCurso')._c=ui.esc+ui.gra;$('aCurso')._n=op.length}
  html($('lstCur'),cursos().map(c=>{const n=delCurso(c.colegio,c.grado).length,k=esc(JSON.stringify([c.colegio,c.grado]));return`<li><span>${esc(c.grado)}<small>${esc(c.colegio)} · ${plural(n,'alumno','alumnos')}</small></span><span class="acciones"><button class="sec chico" data-ren="${k}">Editar</button>${n?'':`<button class="peligro chico" data-delc="${k}">Eliminar</button>`}</span></li>`}).join('')||'<li class="note">Creá el primer curso acá abajo.</li>');
  html($('dlEsc'),colegios().map(c=>`<option value="${esc(c)}">`).join(''));if(!$('cEsc').value&&document.activeElement!==$('cEsc'))$('cEsc').value=ui.esc;
  $('cBajas').hidden=!bajas.length;
  html($('lstBajas'),bajas.map(a=>`<li><span>${esc(a.nombre)}<small>${esc(a.grado)} · ${a.baja?'quitado el '+fCorta(a.baja):''}</small></span><button class="sec chico" data-rest="${esc(a.id)}">Reincorporar</button></li>`).join(''));
}
const opciones=(e,g)=>cursos().map(c=>`<option value="${esc(JSON.stringify([c.colegio,c.grado]))}"${c.colegio===e&&c.grado===g?' selected':''}>${esc(c.grado)} · ${esc(c.colegio)}</option>`).join('');

/* ---------- ventanas ---------- */
const dlg=$('dlg');
/** Abre una ventana con formulario. Devuelve los datos ingresados, o null si se cancela. */
function ventana(h){dlg.innerHTML=h;dlg.returnValue='';dlg.showModal();return new Promise(ok=>{dlg.onclose=()=>ok(dlg.returnValue==='si'?Object.fromEntries(new FormData(dlg.querySelector('form'))):null)})}
const confirmar=(t,m,b,peligro)=>ventana(`<form method="dialog"><h2>${esc(t)}</h2><p>${esc(m)}</p><div class="row"><button class="sec" value="no" formnovalidate>Cancelar</button><button class="${peligro?'peligro':''}" value="si">${esc(b)}</button></div></form>`);
dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close('no')});
async function conBoton(b,fn){if(b)b.disabled=true;try{return await fn()}catch(e){flash(e.message,true)}finally{if(b)b.disabled=false}}
const guardarListas=()=>{LS.set('alumnos',alumnos);LS.set('cursos',cursosExtra);pintar()};

$('lstAlu').onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;const a=alumno(b.dataset.qr||b.dataset.edit||b.dataset.del);if(!a)return;
  if(b.dataset.qr){
    ventana(`<form method="dialog">${tarjeta(a)}<div class="row"><button class="sec" type="button" id="dPng">${ico('bajar')}Descargar</button><button class="sec" type="button" id="dImp">${ico('imprimir')}Imprimir</button><button value="no">Listo</button></div></form>`);
    $('dPng').onclick=async()=>Informes.bajar(await qrPng(a),archivoQr(a));$('dImp').onclick=()=>imprimir([a]);
  }else if(b.dataset.edit){
    const i=a.nombre.indexOf(','),ap=i<0?a.nombre:a.nombre.slice(0,i).trim(),no=i<0?'':a.nombre.slice(i+1).trim();
    const d=await ventana(`<form method="dialog"><h2>Editar alumno</h2><label>Apellido<input name="ap" maxlength="40" value="${esc(ap)}" required></label><label>Nombre<input name="no" maxlength="38" value="${esc(no)}"></label><label>Curso y división<select name="cu">${opciones(a.colegio,a.grado)}</select></label><p class="note">El código QR sigue siendo el mismo.</p><div class="row"><button class="sec" value="no" formnovalidate>Cancelar</button><button value="si">Guardar</button></div></form>`);
    if(!d)return;const[colegio,grado]=JSON.parse(d.cu),nombre=[d.ap.trim(),d.no.trim()].filter(Boolean).join(', ');
    if(!nombre)return flash('Falta el apellido',true);
    conBoton(b,async()=>{const n=await api('editarAlumno',{id:a.id,nombre,colegio,grado});alumnos=alumnos.map(x=>x.id===n.id?n:x);guardarListas();flash('Cambios guardados')});
  }else if(await confirmar('Quitar alumno',`¿Quitar a ${a.nombre} de ${a.grado}? Su historial se conserva y podés reincorporarlo cuando quieras.`,'Quitar',true))
    conBoton(b,async()=>{const r=await api('borrarAlumno',{id:a.id});alumnos=alumnos.filter(x=>x.id!==a.id);if(!legado)bajas=[...bajas,r];guardarListas();flash(a.nombre+' ya no está en el curso')});
};
$('lstBajas').onclick=e=>{const b=e.target.closest('[data-rest]');if(b)conBoton(b,async()=>{const a=await api('restaurarAlumno',{id:b.dataset.rest});alumnos=[...alumnos,a];bajas=bajas.filter(x=>x.id!==a.id);guardarListas();flash(a.nombre+' volvió a '+a.grado)})};
$('buscaAlu').oninput=pintar;
$('fAlu').onsubmit=async e=>{
  e.preventDefault();if(!$('aCurso').value)return flash('Primero creá un curso',true);
  const[colegio,grado]=JSON.parse($('aCurso').value),nombres=$('nombres').value.split('\n').map(s=>s.trim()).filter(Boolean);if(!nombres.length)return;
  const ya=new Set(delCurso(colegio,grado).map(a=>norm(a.nombre))),rep=nombres.filter(n=>{const k=norm(n),x=ya.has(k);ya.add(k);return x});
  if(rep.length&&!await confirmar('Nombres repetidos',`Ya hay alumnos con el mismo nombre en ${grado}: ${rep.slice(0,5).join('; ')}${rep.length>5?'…':''}. Si son personas distintas podés agregarlos igual: cada una tendrá su propio código.`,'Agregar igual'))return;
  conBoton($('btnAdd'),async()=>{const n=await api('agregar',{colegio,grado,nombres});alumnos=alumnos.concat(n);ui.esc=colegio;ui.gra=grado;$('nombres').value='';guardarListas();flash(plural(n.length,'alumno agregado','alumnos agregados'))});
};
$('fCur').onsubmit=e=>{
  e.preventDefault();const colegio=$('cEsc').value.trim(),grado=[$('cCur').value.trim(),$('cDiv').value.trim()].filter(Boolean).join(' ');
  conBoton(e.submitter,async()=>{let c={colegio,grado};
    if(cursos().some(x=>x.colegio===colegio&&norm(x.grado)===norm(grado)))throw new Error('Ese curso ya existe');
    if(!legado)c=await api('guardarCurso',c);           // con el script anterior el curso se crea al agregarle alumnos
    cursosExtra=[...cursosExtra,c];ui.esc=c.colegio;ui.gra=c.grado;$('cDiv').value='';guardarListas();flash('Curso '+c.grado+' creado. Ya podés agregarle alumnos.')});
};
$('lstCur').onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;const[colegio,grado]=JSON.parse(b.dataset.ren||b.dataset.delc);
  if(b.dataset.delc)return conBoton(b,async()=>{if(!legado)await api('borrarCurso',{colegio,grado});cursosExtra=cursosExtra.filter(c=>c.colegio!==colegio||c.grado!==grado);guardarListas();flash('Curso eliminado')});
  const[c,d]=partes(grado),r=await ventana(`<form method="dialog"><h2>Editar curso</h2><label>Colegio<input name="e" maxlength="80" value="${esc(colegio)}" required></label><div class="row"><label class="crece">Curso<input name="c" maxlength="20" value="${esc(c)}" required></label><label class="crece">División<input name="d" maxlength="9" value="${esc(d)}"></label></div><p class="note">Se cambia también en el historial.</p><div class="row"><button class="sec" value="no" formnovalidate>Cancelar</button><button value="si">Guardar</button></div></form>`);
  if(!r)return;
  if(cola.length)await enviar();if(cola.length)return flash('Esperá a que se guarde lo pendiente antes de cambiar un curso',true);
  conBoton(b,async()=>{const n=await api('renombrarCurso',{colegio,grado,nuevoColegio:r.e.trim(),nuevoGrado:[r.c.trim(),r.d.trim()].filter(Boolean).join(' ')});
    const t=LS.get('tarde',{});if(t[colegio+'|'+grado]){t[n.colegio+'|'+n.grado]=t[colegio+'|'+grado];LS.set('tarde',t)}
    quizzes.forEach(q=>{if(q.colegio===colegio&&q.grado===grado){q.colegio=n.colegio;q.grado=n.grado}});guardarQuiz();
    ui.esc=n.colegio;ui.gra=n.grado;R={};C={};anios.clear();cursosExtra=[...cursosExtra,n];await cargar();flash('Curso actualizado')});
};
$('btnPrint').onclick=$('btnGrande').onclick=e=>{const l=delGrado();if(!l.length)return flash('No hay alumnos en este curso',true);imprimir(l,e.currentTarget.id==='btnGrande')};
$('btnZip').onclick=e=>{const l=delGrado();if(!l.length)return flash('No hay alumnos en este curso',true);
  conBoton(e.currentTarget,async()=>{const a=[];for(const x of l)a.push({nombre:archivoQr(x),datos:new Uint8Array(await(await qrPng(x)).arrayBuffer())});Informes.bajar(new Blob(Informes.zip(a),{type:'application/zip'}),Informes.limpio('QR_'+ui.gra+'_'+ui.esc)+'.zip')})};

/* ---------- historial ---------- */
const exportar=t=>`<label class="exp"><select data-exp="${t}" aria-label="Descargar informe"><option value="">Descargar informe…</option><option value="xlsx">Excel (.xlsx)</option><option value="pdf">PDF</option><option value="csv">CSV</option></select></label>`;
const tablaRes=(l,ver)=>`<div class="scroll"><table class="num"><tr><th>Alumno</th><th>Asist.</th><th>Faltas</th><th>Justif.</th><th>Tarde</th><th>Seguidas</th><th>%</th></tr>${l.map(({a,n})=>`<tr><td>${ver?`<button class="sec chico" data-ver="${esc(a.id)}">${esc(a.nombre)}</button>`:esc(a.nombre)}</td><td>${n.vino}</td><td>${n.faltas}</td><td>${n.Justificado}</td><td>${n.Tarde}</td><td>${n.rachaMax}</td><td><b>${pctTxt(n.pct)}</b></td></tr>`).join('')}</table></div>`;
const resCurso=pref=>{const ds=dias(ui.esc,ui.gra,pref);return delGrado().map(a=>({a,n:resumen(histAlumno(a,pref,ds))}))};
function promedio(ds){let v=0,t=0;ds.forEach(f=>{const n=cuenta(ui.esc,ui.gra,f);v+=n.vino;t+=n.total});return{v,t,y:pct(v,t)}}
const mesesDe=anio=>Array.from({length:12},(_,i)=>{const m=anio+'-'+pad(i+1),ds=dias(ui.esc,ui.gra,m),p=promedio(ds);return{x:fLarga(m+'-01',{month:'short'}).replace('.',''),y:p.y,d:ds.length,tip:`${mesTxt(m)}\n${pctTxt(p.y)} de asistencia\n${plural(ds.length,'día','días')} de clase`}});
function pHistorial(){
  document.querySelectorAll('[data-h]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.h===ui.h));
  document.querySelectorAll('[data-f]').forEach(l=>l.hidden=!l.dataset.f.split(' ').includes(ui.h));
  $('lnkSheet').hidden=rol==='docente';
  $('mes').max=hoy.slice(0,7);$('hFecha').max=hoy;if(document.activeElement!==$('mes'))$('mes').value=ui.mes;if(document.activeElement!==$('hFecha'))$('hFecha').value=ui.fecha;
  const al=delGrado(),el=$('hist');if(!al.some(a=>a.id===ui.alu))ui.alu=al[0]?.id||'';
  html($('hAlu'),al.map(a=>`<option value="${esc(a.id)}">${esc(a.nombre)}</option>`).join('')||'<option value="">Sin alumnos</option>');$('hAlu').value=ui.alu;
  html($('hAnio'),[0,1,2].map(i=>`<option>${hoy.slice(0,4)-i}</option>`).join(''));$('hAnio').value=ui.anio;
  if(!ui.gra){html(el,vacio());return}
  ({stats:hStats,fecha:hFecha,planilla:hPlanilla,alumno:hAlumno})[ui.h](el);
  cargarAnio(ui.h==='alumno'?ui.anio:ui.h==='fecha'?ui.fecha.slice(0,4):ui.mes.slice(0,4));
}
function hStats(el){
  const m=ui.mes,anio=m.slice(0,4),dm=dias(ui.esc,ui.gra,m),pm=promedio(dm),da=dias(ui.esc,ui.gra,anio),pa=promedio(da);
  const l=resCurso(anio).sort((x,y)=>y.n.faltas-x.n.faltas||cmp(x.a.nombre,y.a.nombre));
  html(el,`<div class="tiles"><div class="tile"><span>${mesTxt(m)}</span><b>${pctTxt(pm.y)}</b><small>${plural(dm.length,'día','días')} de clase</small></div><div class="tile"><span>Año ${anio}</span><b>${pctTxt(pa.y)}</b><small>${plural(da.length,'día','días')} de clase</small></div><div class="tile"><span>Faltas en el año</span><b>${l.reduce((s,x)=>s+x.n.faltas,0)}</b><small>${plural(l.reduce((s,x)=>s+x.n.Justificado,0),'justificada','justificadas')}</small></div><div class="tile"><span>Llegadas tarde en el año</span><b>${l.reduce((s,x)=>s+x.n.Tarde,0)}</b></div></div>
  <div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:0 18px"><div class="card"><h2>Asistencia por día, ${mesTxt(m).toLowerCase()}</h2>${grafico(dm.map(f=>ptDia(ui.esc,ui.gra,f)),'linea','Asistencia por día')}</div><div class="card"><h2>Asistencia por mes, ${anio} (%)</h2>${grafico(mesesDe(anio),'columnas','Asistencia por mes')}</div></div>
  <div class="card"><div class="cab"><div><h2>Faltas acumuladas en ${anio}</h2><p class="note">"Tarde" cuenta como asistencia. Las faltas incluyen las justificadas. "Seguidas" es la racha más larga sin venir.</p></div>${exportar('anual')}</div>${tablaRes(l,true)}</div>`);
}
function hFecha(el){
  const f=ui.fecha,l=listaDia(ui.esc,ui.gra,f),n=cuenta(ui.esc,ui.gra,f);
  if(!tomada(ui.esc,ui.gra,f)){html(el,`<div class="card"><h2>${fLarga(f)}</h2><p class="note">No se tomó asistencia en ${esc(ui.gra)} ese día.</p></div>`);return}
  html(el,`<div class="card"><div class="cab"><div><h2>${esc(ui.gra)} · ${fLarga(f)}</h2><p class="note">${pctTxt(n.pct)} de asistencia</p></div><div class="row"><button class="sec" data-ir="asistencia">Corregir</button>${exportar('dia')}</div></div>${apilada(n)}<div class="scroll" style="margin-top:12px"><table><tr><th>Nombre y apellido</th><th>Estado</th><th>Ingreso</th><th>Observaciones</th></tr>${l.map(a=>{const r=reg(a.id,f);return`<tr><td>${esc(a.nombre)}</td><td>${chip(estado(a.id,f))}</td><td>${esc(r?.hora||'–')}</td><td>${esc(r?.obs)}</td></tr>`}).join('')}</table></div></div>`);
}
/** Letra de cada alumno en cada día ('' si todavía no estaba en el curso). */
function matriz(m){const ds=dias(ui.esc,ui.gra,m,true),al=delGrado();
  return{ds,filas:al.map(a=>{const c=ds.map(f=>{const r=reg(a.id,f);return r?LETRA[r.estado]:a.desde&&a.desde>f?'':'A'}),t=c.filter(Boolean).length,v=c.filter(x=>x==='P'||x==='T').length;return{a,c,v,f:t-v,p:pct(v,t)}})}}
const DE={P:'Presente',T:'Tarde',J:'Justificado',A:'Ausente'};
function hPlanilla(el){
  const{ds,filas}=matriz(ui.mes);
  html(el,`<div class="card"><div class="cab"><div><h2>${esc(ui.gra)} · ${mesTxt(ui.mes)}</h2><p class="note">P = presente, T = tarde, J = justificado, A = ausente. Solo se muestran los días con asistencia tomada.</p></div>${ds.length?exportar('mes'):''}</div>${ds.length?`<div class="scroll"><table class="planilla"><tr><th>Alumno</th>${ds.map(f=>`<th>${+f.slice(8)}</th>`).join('')}<th>Asist.</th><th>Faltas</th><th>%</th></tr>${filas.map(x=>`<tr><td>${esc(x.a.nombre)}</td>${x.c.map(l=>`<td>${l?`<b class="${DE[l]}">${l}</b>`:''}</td>`).join('')}<td>${x.v}</td><td>${x.f}</td><td>${pctTxt(x.p)}</td></tr>`).join('')}</table></div>`:'<p class="note">Sin asistencia tomada este mes en este curso.</p>'}</div>`);
}
function hAlumno(el){
  const a=alumno(ui.alu);if(!a){html(el,vacio());return}
  const h=histAlumno(a,ui.anio),n=resumen(h),meses=Array.from({length:12},(_,i)=>{const m=ui.anio+'-'+pad(i+1),r=resumen(h.filter(x=>x.fecha.startsWith(m)));return{x:fLarga(m+'-01',{month:'short'}).replace('.',''),y:r.pct,tip:`${mesTxt(m)}\n${r.vino} de ${r.total} días\n${plural(r.faltas,'falta','faltas')}`}});
  const t=(x,v,s,c)=>`<div class="tile"><span>${c?`<i class="punto b-${c}"></i>`:''}${x}</span><b>${v}</b><small>${s||''}</small></div>`;
  html(el,`<div class="tiles">${t('Asistencia',pctTxt(n.pct),`${n.vino} de ${n.total} días`)}${t('Faltas',n.faltas,plural(n.Justificado,'justificada','justificadas'),'Ausente')}${t('Llegadas tarde',n.Tarde,'','Tarde')}${t('Faltas seguidas',n.racha,'racha más larga: '+n.rachaMax)}</div>
  <div class="card"><h2>Asistencia por mes, ${ui.anio} (%)</h2>${grafico(meses,'columnas','Asistencia por mes')}</div>
  <div class="card"><div class="cab"><h2>${esc(a.nombre)}</h2>${exportar('alumno')}</div>${h.length?`<div class="scroll"><table><tr><th>Fecha</th><th>Estado</th><th>Ingreso</th><th>Observaciones</th></tr>${[...h].reverse().map(r=>`<tr><td>${fCorta(r.fecha)}</td><td>${chip(r.estado)}</td><td>${esc(r.hora||'–')}</td><td>${esc(r.obs)}</td></tr>`).join('')}</table></div>`:'<p class="note">Sin registros este año.</p>'}</div>`);
}
$('subHist').onclick=e=>{const b=e.target.closest('[data-h]');if(b){ui.h=b.dataset.h;pintar()}};
$('mes').onchange=e=>{ui.mes=e.target.value||hoy.slice(0,7);pintar()};
$('hFecha').onchange=e=>fijarFecha(e.target.value);
$('hAlu').onchange=e=>{ui.alu=e.target.value;pintar()};
$('hAnio').onchange=e=>{ui.anio=e.target.value;pintar()};

/* ---------- informes ---------- */
function informe(t){
  const[curso,div]=partes(ui.gra),base=[['Establecimiento',ui.esc],['Curso',curso],['División',div||'–']],arch=ui.gra;
  if(t==='dia'){const f=ui.fecha,l=listaDia(ui.esc,ui.gra,f),n=cuenta(ui.esc,ui.gra,f);
    return{titulo:'Asistencia diaria',datos:[...base,['Fecha',fCorta(f)],['Situación',cierre(ui.esc,ui.gra,f)?'Día cerrado':'Día sin cerrar']],cols:['N°','Nombre y apellido','Estado','Hora de ingreso','Observaciones'],
      filas:l.map((a,i)=>{const r=reg(a.id,f);return[i+1,a.nombre,estado(a.id,f),r?.hora||'',r?.obs||'']}),
      pie:`Total: ${n.total}. Presentes: ${n.Presente}. Tarde: ${n.Tarde}. Justificados: ${n.Justificado}. Ausentes: ${n.Ausente}. Asistencia: ${pctTxt(n.pct)}`,archivo:`Asistencia ${arch} ${f}`}}
  if(t==='mes'){const{ds,filas}=matriz(ui.mes);
    return{titulo:'Planilla mensual de asistencia',datos:[...base,['Mes',mesTxt(ui.mes)]],cols:['Nombre y apellido',...ds.map(f=>String(+f.slice(8))),'Asist.','Faltas','%'],filas:filas.map(x=>[x.a.nombre,...x.c,x.v,x.f,x.p??'']),pie:'P = presente, T = tarde, J = justificado, A = ausente. "Tarde" cuenta como asistencia.',archivo:`Planilla ${arch} ${ui.mes}`,horizontal:true}}
  if(t==='anual'){const an=ui.mes.slice(0,4);
    return{titulo:'Resumen anual de asistencia',datos:[...base,['Año',an],['Días de clase',dias(ui.esc,ui.gra,an).length]],cols:['Nombre y apellido','Presente','Tarde','Faltas','Justificadas','Racha máx.','% asistencia'],filas:resCurso(an).map(({a,n})=>[a.nombre,n.Presente,n.Tarde,n.faltas,n.Justificado,n.rachaMax,n.pct??'']),pie:'"Tarde" cuenta como asistencia. Las faltas incluyen las justificadas.',archivo:`Resumen ${arch} ${an}`}}
  const a=alumno(ui.alu),h=histAlumno(a,ui.anio),n=resumen(h);
  return{titulo:'Informe individual de asistencia',datos:[['Alumno',a.nombre],...base,['Año',ui.anio],['Asistencia',`${pctTxt(n.pct)} (${n.vino} de ${n.total} días)`],['Faltas',`${n.faltas} (${plural(n.Justificado,'justificada','justificadas')})`],['Llegadas tarde',n.Tarde]],cols:['Fecha','Estado','Hora de ingreso','Observaciones'],filas:h.map(r=>[fCorta(r.fecha),r.estado,r.hora||'',r.obs||'']),pie:`Racha más larga de inasistencias: ${plural(n.rachaMax,'día','días')}.`,archivo:`Asistencia ${a.nombre} ${ui.anio}`};
}
document.addEventListener('change',async e=>{
  const s=e.target.closest('[data-exp]');if(!s||!s.value)return;const tipo=s.value;s.value='';
  try{await Informes[tipo](informe(s.dataset.exp));flash('Informe descargado')}catch(x){flash(x.message,true)}
});

/* ---------- ajustes ---------- */
function pAjustes(){
  if(document.activeElement!==$('hTarde'))$('hTarde').value=limite({colegio:ui.esc,grado:ui.gra});
  $('tardeTxt').textContent=ui.gra?`Para ${ui.gra}, en este dispositivo. Los escaneos desde esa hora quedan como "Tarde". Vacío = no se usa.`:'';
  $('sonido').checked=LS.get('sonido',true);
  html($('estado'),`<dt>Estado</dt><dd>${pinMal?'PIN no aceptado':enLinea?'Conectado':'Sin conexión'}</dd><dt>Permiso</dt><dd>${rol==='docente'?'Docente (toma asistencia y consulta)':'Administración'}</dd><dt>Por enviar</dt><dd>${cola.length?plural(cola.length,'cambio','cambios')+' guardados en este dispositivo':'Nada pendiente'}</dd><dt>Datos en</dt><dd>${rol==='docente'?'Planilla de Google de la escuela':`<a href="${SHEET_URL}" target="_blank" rel="noopener">Planilla de Google</a>`}</dd>`);
  const u=LS.get('respaldo','');$('bakTxt').textContent=u?'Última copia descargada en este dispositivo: '+fCorta(u):'Todavía no descargaste ninguna copia en este dispositivo.';
  const inst=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
  $('btnInst').hidden=!instalar||inst;
  $('instTxt').textContent=inst?'La aplicación ya está instalada.':instalar?'Queda como un ícono más y abre sin Internet.':/iPad|iPhone|Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1?'En Safari tocá Compartir y después "Agregar a inicio".':'En el menú del navegador elegí "Instalar aplicación" o "Agregar a la pantalla principal".';
}
$('hTarde').onchange=e=>{const t=LS.get('tarde',{});t[ui.esc+'|'+ui.gra]=e.target.value;LS.set('tarde',t);flash('Guardado')};
$('sonido').onchange=e=>{LS.set('sonido',e.target.checked);if(e.target.checked)beep('ok')};
let instalar=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();instalar=e;pintar()});
addEventListener('appinstalled',()=>{instalar=null;pintar()});
$('btnInst').onclick=async()=>{await instalar?.prompt();instalar=null;pintar()};
$('btnSync').onclick=$('net').onclick=()=>{if(pinMal)return pedirPin();espera=0;anios.clear();cargar()};
$('btnBak').onclick=e=>conBoton(e.currentTarget,async()=>{
  let d,local=false;
  try{if(rol==='docente'||legado)throw{red:true};d=await api('respaldo')}
  catch(x){if(!x.red)throw x;local=true;d={tipo:'asistencia-qr',version:2,creado:hoy+' '+ahora(),alumnos,bajas,cursos:cursosExtra,registros:Object.values(R).flatMap(o=>Object.values(o)).map(({pend,auto,...r})=>r),cierres:Object.entries(C).map(([k,hora])=>{const[fecha,colegio,grado]=k.split('|');return{fecha,colegio,grado,hora}})}}
  Informes.bajar(new Blob([JSON.stringify(d)],{type:'application/json'}),`copia-asistencia-${hoy}.json`);LS.set('respaldo',hoy);pintar();
  flash(local?`Copia parcial: incluye solo lo guardado en este dispositivo (${d.registros.length} registros)`:`Copia completa: ${d.alumnos.length} alumnos y ${d.registros.length} registros`);
});
$('btnRest').onclick=()=>$('archRest').click();
$('archRest').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;let d;
  try{d=JSON.parse(await f.text());if(d.tipo!=='asistencia-qr'||!Array.isArray(d.alumnos)||!Array.isArray(d.registros))throw 0}catch(x){return flash('Ese archivo no es una copia de seguridad de esta aplicación',true)}
  if(!await confirmar('Recuperar desde una copia',`Copia del ${d.creado||'?'}: ${d.alumnos.length} alumnos y ${d.registros.length} registros. Se agrega solo lo que falte; lo que ya está en la planilla no se modifica ni se borra.`,'Recuperar'))return;
  conBoton($('btnRest'),async()=>{
    const s=await api('restaurar',{alumnos:d.alumnos,bajas:d.bajas,cursos:d.cursos,cierres:d.cierres});
    for(let i=0;i<d.registros.length;i+=1000){flash(`Recuperando… ${i} de ${d.registros.length}`);s.registros+=(await api('restaurar',{registros:d.registros.slice(i,i+1000)})).registros}
    anios.clear();await cargar();flash(`Recuperado: ${s.alumnos} alumnos y ${s.registros} registros que faltaban`);
  });
};
$('btnSalir').onclick=async()=>{
  if(cola.length)await enviar();
  if(!await confirmar('Cerrar sesión',cola.length?`ATENCIÓN: hay ${plural(cola.length,'cambio','cambios')} sin enviar a la planilla. Si cerrás sesión ahora se pierden, igual que los cuestionarios guardados acá.`:'Se borran de este dispositivo el PIN, los datos de los alumnos'+(quizzes.length?` y ${plural(quizzes.length,'cuestionario','cuestionarios')} con sus respuestas, que solo están acá.`:'.'),cola.length?'Perder cambios y salir':'Cerrar sesión',true))return;
  stopCam();clearTimeout(gt);cfg.pin='';await db.clear();Object.keys(localStorage).filter(k=>k.startsWith('aq-')).forEach(k=>localStorage.removeItem(k));location.hash='';location.reload();
};

/* ---------- acceso ---------- */
function pedirPin(){stopCam();$('cfgUrl').value=cfg.url;$('cfgPin').value='';$('cfgErr').hidden=true;$('btnVolver').hidden=!cfg.pin;document.body.classList.add('sinpin');$('cfgPin').focus()}
$('btnCfg').onclick=pedirPin;
$('btnVolver').onclick=()=>document.body.classList.remove('sinpin');
$('fCfg').onsubmit=async e=>{
  e.preventDefault();const c={url:$('cfgUrl').value.trim()||DEFAULT_URL,pin:$('cfgPin').value.trim()},er=$('cfgErr');er.hidden=true;
  $('btnEntrar').disabled=true;$('btnEntrar').textContent='Conectando…';
  try{
    if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(c.url))throw new Error('La dirección debe ser la del script de Google y terminar en /exec');
    await api('info',{},c).catch(x=>{if(!x.viejo)throw x});           // "acción desconocida" = PIN correcto, script anterior
    cfg.url=c.url;cfg.pin=c.pin;pinMal=false;LS.set('url',cfg.url);LS.set('pin',cfg.pin);
    navigator.storage?.persist?.();                                   // pedir que el navegador no borre los datos
    document.body.classList.remove('sinpin');ir(ui.v);cargar();
  }catch(x){er.textContent=x.message;er.hidden=false}
  finally{$('btnEntrar').disabled=false;$('btnEntrar').textContent='Entrar'}
};

/* ---------- navegación ---------- */
function ir(v){
  if(!['inicio','escanear','asistencia','alumnos','historial','ajustes'].includes(v))v={planilla:'historial'}[v]||'inicio';
  ui.v=v;document.querySelectorAll('.tab').forEach(t=>t.dataset.v===v?t.setAttribute('aria-current','page'):t.removeAttribute('aria-current'));
  document.querySelectorAll('.view').forEach(s=>s.classList.toggle('on',s.id==='v-'+v));
  if(v!=='escanear')stopCam();
  history.replaceState(null,'','#'+v);scrollTo(0,0);pintar();if(v==='inicio')cargarAnio(ui.fecha.slice(0,4));
}
function cambiarCurso(e,g){vistas.clear();ui.lee=false;ui.esc=e;ui.gra=g;$('buscaHoy').value='';pintarBarra();pintar();if(ui.v==='inicio')cargarAnio(ui.fecha.slice(0,4))}
function fijarFecha(f){f=!f||f>hoy?hoy:f;const m=ui.fecha.slice(0,7);ui.fecha=f;$('fecha').value=$('hFecha').value=f;pintar();if(f.slice(0,7)!==m)cargar(true)}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-v],[data-ir],[data-ver],[data-curso]');if(!b)return;const d=b.dataset;
  if(d.v||d.ir)ir(d.v||d.ir);
  else if(d.ver){ui.alu=d.ver;ui.h='alumno';ui.anio=(ui.v==='historial'?ui.mes:ui.fecha).slice(0,4);ir('historial')}
  else cambiarCurso(...d.curso.split('|'));
});
$('selEsc').onchange=e=>cambiarCurso(e.target.value,'');
$('selGra').onchange=e=>cambiarCurso(ui.esc,e.target.value);
$('fecha').onchange=e=>fijarFecha(e.target.value);
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(running)stopCam()}else if(cfg.pin)cargar(true)});
addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(h&&h!==ui.v)ir(h)});

/* ---------- inicio ---------- */
$('lnkSheet').href=SHEET_URL;$('cfgUrl').value=cfg.url;
(async()=>{
  const v=await db.get('datos');if(v&&cfg.pin){R=v.R||{};C=v.C||{}}
  aplicarCola();
  if(cfg.pin){document.body.classList.remove('sinpin');ir(location.hash.slice(1));await cargar();if(ui.v==='inicio')cargarAnio(ui.fecha.slice(0,4))}
  else{ui.v=location.hash.slice(1)||'inicio';$('cfgPin').focus()}
})();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
}
