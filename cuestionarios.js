'use strict';
/* Cuestionarios con los mismos QR de asistencia.
   El QR dice quién es el alumno y su giro dice qué respondió: el lado que queda arriba es la letra.
   Lee la lista de alumnos que la página de Asistencia ya guardó en este dispositivo; no cambia nada de ella. */
const $=i=>document.getElementById(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LETRAS='ABCD',PFX='ASIS:';
const leerLS=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch(e){return d}};
const guardarLS=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){flash('No queda espacio en este dispositivo',true)}};
let ft;function flash(m,err){const f=$('flash');f.textContent=m;f.className='flash on'+(err?' err':'');clearTimeout(ft);ft=setTimeout(()=>f.className='flash',3000)}

/* ---------- datos ---------- */
const reales=leerLS('aq-alumnos',[]),demo=!reales.length;
const alumnos=demo?Array.from({length:12},(_,i)=>({id:'demo'+String(i+1).padStart(6,'0'),nombre:'Alumno de ejemplo '+(i+1),colegio:'Escuela de ejemplo',grado:'3° A'})):reales;
const EJEMPLO={id:'ejemplo',titulo:'Repaso de ciencias',preguntas:[
  {t:'¿Cuál es el planeta más grande del sistema solar?',o:['Marte','Júpiter','Venus','Saturno'],ok:1},
  {t:'El agua hierve a 100 °C al nivel del mar',o:['Verdadero','Falso','',''],ok:0},
  {t:'¿Qué parte de la planta absorbe el agua del suelo?',o:['La hoja','La flor','La raíz','El fruto'],ok:2}]};
let quizzes=leerLS('cq-cuestionarios',[EJEMPLO]);
// Con prefijo "aq-": "Cerrar sesión" en Asistencia también borra estos resultados, que tienen nombres de alumnos.
const K_RES=demo?'aq-cuest-demo':'aq-cuest-resultados';
let sesiones=leerLS(K_RES,[]);
let quiz=quizzes[0]||EJEMPLO,ses=sesiones.find(s=>!s.fin)||null,revelado=false;
const guardarSes=()=>guardarLS(K_RES,sesiones);
const cursos=[...new Map(alumnos.map(a=>[a.colegio+'|'+a.grado,{c:a.colegio,g:a.grado}])).entries()].sort((a,b)=>a[0].localeCompare(b[0],'es',{numeric:true}));
const delCurso=k=>alumnos.filter(a=>a.colegio+'|'+a.grado===k).sort((a,b)=>a.nombre.localeCompare(b.nombre,'es',{numeric:true}));
const ico=n=>`<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const plural=(n,u,v)=>n+' '+(n===1?u:v);
const pct=(n,t)=>t?Math.round(n/t*100):null;
const pctTxt=v=>v==null?'–':v+'%';

/* ---------- movimiento ---------- */
const quieto=matchMedia('(prefers-reduced-motion:reduce)');
/** Lleva un número de su valor anterior al nuevo con una transición corta. */
function contar(el,n,s=''){
  const de=el._n??0,d=n%1?1:0,pon=x=>{el.textContent=x.toFixed(d).replace('.',',')+s};el._n=n;cancelAnimationFrame(el._r);clearTimeout(el._t);
  if(de===n||quieto.matches||document.hidden)return pon(n);
  const t0=performance.now(),paso=t=>{const k=Math.min(1,Math.max(0,(t-t0)/600));pon(de+(n-de)*(1-(1-k)**3));if(k<1)el._r=requestAnimationFrame(paso)};
  pon(de);el._r=requestAnimationFrame(paso);el._t=setTimeout(()=>{cancelAnimationFrame(el._r);pon(n)},700);
}
/** Pone una clase de animación y la saca al terminar, para que no se repita al redibujar. */
function animar(el,c,ms){el.classList.remove(c);void el.offsetWidth;el.classList.add(c);clearTimeout(el['_'+c]);el['_'+c]=setTimeout(()=>el.classList.remove(c),ms)}
/** Círculo de progreso que se dibuja solo. */
const aro=y=>`<svg class="aro" viewBox="0 0 36 36" aria-hidden="true"><circle class="base" cx="18" cy="18" r="15.500"/>${y?`<circle class="v" cx="18" cy="18" r="15.500" pathLength="100" stroke-dasharray="${y} 100"/>`:''}</svg>`;
const ILU=()=>document.querySelector('#sinSesion .ilu').outerHTML;
function marcarNav(){const b=document.querySelector('[data-v][aria-current]'),i=$('ind');if(b)for(const[k,v]of[['x',b.offsetLeft],['y',b.offsetTop],['w',b.offsetWidth],['h',b.offsetHeight]])i.style.setProperty('--'+k,v+'px')}
addEventListener('resize',marcarNav);document.fonts?.ready.then(marcarNav);

/* ---------- ventanas ---------- */
const dlg=$('dlg');
function ventana(h,clase=''){dlg.className=clase;dlg.innerHTML=h;dlg.returnValue='';if(!dlg.open)dlg.showModal();return new Promise(ok=>{dlg.onclose=()=>ok(dlg.returnValue==='si')})}
const confirmar=(t,m,b,rojo)=>ventana(`<form method="dialog"><h2>${esc(t)}</h2><p>${esc(m)}</p><div class="pie"><button class="sec" value="no">Cancelar</button><button class="${rojo?'rojo':''}" value="si">${esc(b)}</button></div></form>`);
dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close('no')});

/* ---------- preparar ---------- */
const nuevaPreg=()=>({t:'',o:['','','',''],ok:0});
let nueva=-1;
function pPreparar(){
  const N=quiz.preguntas.length;
  $('qTit').value=quiz.titulo;$('qCant').textContent=plural(N,'pregunta','preguntas');
  $('preguntas').innerHTML=quiz.preguntas.map((p,i)=>`<fieldset class="card preg${i===nueva?' nueva':''}" aria-label="Pregunta ${i+1}">
    <div class="cab"><div class="num"><b>${i+1}</b><h3>Pregunta ${i+1} de ${N}</h3></div><div class="her"><button type="button" class="icono" data-mover="${i},-1" title="Subir" aria-label="Subir pregunta ${i+1}" ${i?'':'disabled'}>${ico('sube')}</button><button type="button" class="icono" data-mover="${i},1" title="Bajar" aria-label="Bajar pregunta ${i+1}" ${i<N-1?'':'disabled'}>${ico('baja')}</button><button type="button" class="icono quita" data-quitar="${i}" title="Eliminar" aria-label="Eliminar pregunta ${i+1}" ${N>1?'':'disabled'}>${ico('basura')}</button></div></div>
    <textarea data-t="${i}" maxlength="200" rows="1" aria-label="Enunciado de la pregunta ${i+1}" placeholder="Escribí la pregunta" required>${esc(p.t)}</textarea>
    <div class="ops">${p.o.map((o,j)=>`<div class="op o${j}"><span class="letra l${j}">${LETRAS[j]}</span><input data-o="${i}-${j}" maxlength="100" aria-label="Opción ${LETRAS[j]}" placeholder="${j>1?'Opcional':'Respuesta '+LETRAS[j]}" value="${esc(o)}" ${j<2?'required':''}><label class="marcar" title="Marcar ${LETRAS[j]} como correcta"><input type="radio" name="ok${i}" value="${j}" aria-label="${LETRAS[j]} es la correcta" ${p.ok===j?'checked':''}>${ico('ok')}</label></div>`).join('')}</div>
    <p class="note pista">${ico('ok')}Tocá el círculo de la respuesta correcta.</p></fieldset>`).join('');
  nueva=-1;
  $('lstQuiz').innerHTML=quizzes.map(q=>`<li><button type="button" data-abrir="${esc(q.id)}" ${q.id===quiz.id?'aria-current="true"':''}>${ico('hoja')}<span>${esc(q.titulo)}<small>${plural(q.preguntas.length,'pregunta','preguntas')}</small></span></button></li>`).join('')||'<li class="note" style="padding:0 12px">Todavía no guardaste ninguno.</li>';
  pCurso();pEstado();
}
function pCurso(){
  const n=delCurso($('selCurso').value).length;
  contar($('cursoN'),n);$('cursoTxt').textContent=n===1?'alumno inscripto':'alumnos inscriptos';
  $('btnEmpezar').disabled=$('btnEmpezar2').disabled=!n;
  $('empezarTxt').textContent=!n?'Este curso no tiene alumnos.':ses?'Hay una actividad en curso. Podés seguirla en "En clase".':'Se guarda el cuestionario y se abre la pantalla para la clase.';
}
/** ¿Hay cambios en el editor que todavía no se guardaron? */
function sucio(){
  if(vista==='preparar')tomarForm();
  const g=quizzes.find(q=>q.id===quiz.id),k=q=>JSON.stringify([q.titulo,q.preguntas.map(p=>[p.t,p.o,p.ok])]);
  return g?k(g)!==k(quiz):!!quiz.titulo||quiz.preguntas.some(p=>p.t||p.o.some(Boolean));
}
function pEstado(){const s=sucio();$('qEstado').textContent=s?'· Cambios sin guardar':quizzes.some(q=>q.id===quiz.id)?'· Guardado':''}
const descartar=async()=>!sucio()||await confirmar('Hay cambios sin guardar','Si seguís, se pierden los cambios de este cuestionario.','Descartar cambios',true);
function tomarForm(){
  quiz={...quiz,titulo:$('qTit').value.trim(),preguntas:quiz.preguntas.map((p,i)=>({t:document.querySelector(`[data-t="${i}"]`).value.trim(),o:p.o.map((_,j)=>document.querySelector(`[data-o="${i}-${j}"]`).value.trim()),ok:+document.querySelector(`[name=ok${i}]:checked`).value}))};
}
function guardarQuiz(){
  tomarForm();
  if(!$('fQuiz').reportValidity())return false;
  const mal=quiz.preguntas.findIndex(p=>!p.t||!p.o[0]||!p.o[1]||!p.o[p.ok]);
  if(!quiz.titulo||mal>=0){
    flash(mal<0?'Falta el título del cuestionario':quiz.preguntas[mal].o[quiz.preguntas[mal].ok]?`Pregunta ${mal+1}: completá el enunciado y las opciones A y B`:`Pregunta ${mal+1}: la opción marcada como correcta está vacía`,true);
    (mal<0?$('qTit'):document.querySelector(`[data-t="${mal}"]`)).focus();return false}
  const i=quizzes.findIndex(q=>q.id===quiz.id);if(i<0)quizzes.push(quiz);else quizzes[i]=quiz;
  guardarLS('cq-cuestionarios',quizzes);pPreparar();return true;
}
$('fQuiz').onsubmit=e=>{e.preventDefault();if(!guardarQuiz())return;flash('Cuestionario guardado');
  const b=$('btnGuardar'),u=b.querySelector('use');u.setAttribute('href','#i-ok');animar(b,'hecho',1500);animar($('hero'),'guardado',1000);clearTimeout(b._i);b._i=setTimeout(()=>u.setAttribute('href','#i-guardar'),1500)};
$('fQuiz').oninput=pEstado;
$('btnMas').onclick=()=>{tomarForm();nueva=quiz.preguntas.length;quiz.preguntas.push(nuevaPreg());pPreparar();document.querySelector(`[data-t="${quiz.preguntas.length-1}"]`).focus()};
$('preguntas').onclick=async e=>{
  const b=e.target.closest('[data-quitar],[data-mover]');if(!b)return;tomarForm();
  if(b.dataset.mover){
    const[i,d]=b.dataset.mover.split(',').map(Number),[p]=quiz.preguntas.splice(i,1);quiz.preguntas.splice(i+d,0,p);nueva=i+d;pPreparar();
    const f=[...document.querySelectorAll(`[data-mover^="${i+d},"]`)];(f.find(x=>!x.disabled&&x.dataset.mover===`${i+d},${d}`)||f.find(x=>!x.disabled))?.focus({preventScroll:true});
    document.querySelectorAll('.preg')[i+d].scrollIntoView({block:'nearest',behavior:'smooth'});return;
  }
  const i=+b.dataset.quitar,p=quiz.preguntas[i];
  if((p.t||p.o.some(Boolean))&&!await confirmar(`Eliminar la pregunta ${i+1}`,p.t?`Se elimina "${p.t}" con sus opciones.`:'Se eliminan las opciones que escribiste.','Eliminar',true))return;
  quiz.preguntas.splice(i,1);pPreparar();
};
$('lstQuiz').onclick=async e=>{const b=e.target.closest('[data-abrir]');if(!b||b.dataset.abrir===quiz.id&&!sucio()||!await descartar())return;quiz=structuredClone(quizzes.find(q=>q.id===b.dataset.abrir));pPreparar();scrollTo({top:0,behavior:'smooth'})};
$('btnNuevo').onclick=async()=>{if(!await descartar())return;quiz={id:'q'+Date.now(),titulo:'',preguntas:[nuevaPreg()]};pPreparar();$('qTit').focus()};
$('selCurso').onchange=pCurso;
$('btnEmpezar2').onclick=()=>$('btnEmpezar').click();
$('btnEmpezar').onclick=async()=>{
  if(ses&&!await confirmar('Hay una actividad en curso',`Se termina "${ses.titulo}" y empieza este cuestionario. Lo respondido queda guardado en Resultados.`,'Terminar y empezar'))return;
  if(!guardarQuiz())return;
  const bs=[$('btnEmpezar'),$('btnEmpezar2')],carga=si=>bs.forEach(b=>{b.disabled=si;b.classList.toggle('carga',si);b.querySelector('use').setAttribute('href',si?'#i-carga':'#i-play')});
  carga(true);await new Promise(r=>setTimeout(r,20)); // un cuadro, para que se vea el botón cargando
  carga(false);
  if(ses)ses.fin=true;
  const k=$('selCurso').value;
  ses={id:Date.now(),titulo:quiz.titulo,fecha:new Date().toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short'}),curso:k,preguntas:structuredClone(quiz.preguntas),alumnos:delCurso(k).map(a=>({id:a.id,nombre:a.nombre})),votos:quiz.preguntas.map(()=>({})),i:0,fin:false};
  sesiones.unshift(ses);revelado=false;guardarSes();ir('jugar');
  animar($('telon'),'va',800);animar($('juego'),'arranca',3200);
};
/** Así lo van a ver los alumnos. No guarda ni empieza nada. */
$('btnVer').onclick=()=>{
  tomarForm();let i=0,ver=false;const q=quiz,N=q.preguntas.length;
  ventana('<div id="previa"></div>','previa');
  const pinta=()=>{const p=q.preguntas[i];$('previa').innerHTML=`<div class="escena nueva-preg"><div class="lamina"><div class="sobre"><span>${esc(q.titulo||'Sin título')}</span><span class="paso">Pregunta ${i+1} de ${N}</span></div><div class="puntos">${puntosPaso(N,i)}</div><h1 id="vTxt">${esc(p.t||'(Sin enunciado)')}</h1></div><div class="opciones${ver?' revela':''}">${opcionesHtml(p,null,ver)||'<p class="note">Todavía no escribiste las opciones.</p>'}</div></div>
    <form method="dialog" class="pie"><span class="note">Vista previa</span><button type="button" class="sec" data-p="-1" ${i?'':'disabled'}>Anterior</button><button type="button" class="sec" data-p="ver">${ver?'Ocultar':'Ver'} respuesta</button><button type="button" data-p="1" ${i<N-1?'':'disabled'}>Siguiente</button><button class="sec" value="no">Cerrar</button></form>`};
  pinta();$('previa').onclick=e=>{const d=e.target.closest('[data-p]')?.dataset.p;if(!d)return;if(d==='ver')ver=!ver;else{i+=+d;ver=false}pinta();if(d==='ver')$('previa').firstChild.classList.remove('nueva-preg');($('previa').querySelector(`[data-p="${d}"]:not(:disabled)`)||$('previa').querySelector('[data-p="ver"]')).focus()};
};

/* ---------- en clase ---------- */
const largoTxt=(s,m,l)=>s.length>l?'l':s.length>m?'m':'';
const puntosPaso=(N,i)=>Array.from({length:N},(_,k)=>`<i class="${k<i?'ya':k===i?'va':''}"></i>`).join('');
/** Tarjetas de opciones. v: votos {id:letra} o null en la vista previa. */
function opcionesHtml(p,v,ver){
  const x=v?Object.values(v):[];
  return p.o.map((o,j)=>{if(!o)return'';const c=x.filter(k=>k===j).length,bien=ver&&p.ok===j;
    return`<div class="opcion o${j} ${ver&&!bien?'':'l'+j} ${largoTxt(o,38,70)}${bien?' bien':''}"><span class="letra">${LETRAS[j]}</span><span class="txt">${esc(o)}${bien?`<br><span class="sello">${ico('ok')}Correcta</span>`:''}</span>${ver&&v?`<span class="cant">${c}<small>${c===1?'alumno':'alumnos'}</small></span><i class="barra" style="width:${x.length?c/x.length*100:0}%"></i>`:''}</div>`}).join('');
}
let reciente='',mostrada='';
function pJugar(){
  $('sinSesion').hidden=!!ses;$('juego').hidden=!ses;if(!ses)return;
  const p=ses.preguntas[ses.i],v=ses.votos[ses.i],n=Object.keys(v).length,N=ses.preguntas.length,T=ses.alumnos.length,ult=ses.i===N-1,k=ses.id+'/'+ses.i;
  $('jTit').textContent=ses.titulo;$('jNum').textContent=`Pregunta ${ses.i+1} de ${N}`;$('jPuntos').innerHTML=puntosPaso(N,ses.i);
  $('jTxt').textContent=p.t;$('jTxt').className=largoTxt(p.t,75,130);
  if(k!==mostrada){mostrada=k;const e=$('escena');e.classList.remove('nueva-preg');void e.offsetWidth;e.classList.add('nueva-preg')}else $('escena').classList.remove('nueva-preg');
  $('jOps').className='opciones'+(revelado?' revela':'')+(p.o.filter(Boolean).length<3?' dos':'');
  $('jOps').innerHTML=opcionesHtml(p,v,revelado);
  $('btnRevelar').hidden=revelado;$('btnSig').hidden=!revelado;$('btnSig').firstElementChild.textContent=ult?'Ver resultados':'Siguiente pregunta';
  $('btnSimular').hidden=!demo||revelado;
  contar($('nTot'),T);contar($('nSi'),n);contar($('nNo'),T-n);
  $('jAvance').setAttribute('aria-valuemax',T);$('jAvance').setAttribute('aria-valuenow',n);$('jAvance').firstElementChild.style.width=(T?n/T*100:0)+'%';
  // los pendientes van primero: son los que el docente necesita ver sin desplazarse
  $('jAlu').innerHTML=[...ses.alumnos].sort((a,b)=>(a.id in v)-(b.id in v)).map(a=>{const ya=a.id in v;return`<li class="${ya?'ya':''}${a.id===reciente?' recien':''}" title="${esc(a.nombre)}: ${ya?'respondió':'pendiente'}"><i>${ya?ico('ok'):''}</i><span>${esc(a.nombre)}</span></li>`}).join('');
  reciente='';
}
const ESPERA='Las respuestas que se lean van a aparecer acá.';
/** Mensaje debajo de la cámara. Nunca dice qué letra eligió el alumno. */
function decir(m,tipo=''){const d=$('jMsg');if(d.textContent!==m)d.innerHTML=(tipo?ico(tipo==='ok'?'ok':'aviso'):'')+`<span>${esc(m)}</span>`;d.className='dice '+tipo}
$('btnRevelar').onclick=()=>{revelado=true;pJugar()};
$('btnSig').onclick=()=>{if(ses.i===ses.preguntas.length-1)return terminar();ses.i++;revelado=false;previos.clear();decir(ESPERA);guardarSes();pJugar()};
function terminar(){ses.fin=true;guardarSes();const id=String(ses.id);ses=null;ir('resultados');$('selRes').value=id;pResultados()}
$('btnFin').onclick=async()=>{const s=ses;if(await confirmar('Terminar la actividad','Lo respondido queda guardado en Resultados. Después no se puede continuar.','Terminar')&&ses===s)terminar()};
$('btnSimular').onclick=()=>{const p=ses.preguntas[ses.i],ops=p.o.map((o,j)=>o?j:-1).filter(j=>j>=0);
  ses.alumnos.forEach(a=>{ses.votos[ses.i][a.id]=Math.random()<.6?p.ok:ops[Math.floor(Math.random()*ops.length)]});guardarSes();pJugar()};
/** Modo presentación: sin menú y con letra más grande. Usa la pantalla completa si el navegador la permite. */
function presentar(si){
  if(!si&&!document.body.classList.contains('presenta'))return;
  document.body.classList.toggle('presenta',si);const b=$('btnPant'),t=si?'Salir de presentación':'Modo presentación';b.querySelector('.largo').textContent=t;b.title=t;b.setAttribute('aria-label',t);
  if(si)document.documentElement.requestFullscreen?.().catch(()=>{});else if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
}
$('btnPant').onclick=()=>presentar(!document.body.classList.contains('presenta'));
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)presentar(false)});
addEventListener('keydown',e=>{if(e.key==='Escape'&&!dlg.open&&!document.fullscreenElement)presentar(false)});

/** Dos lecturas iguales seguidas confirman la respuesta. Se puede cambiar hasta que se muestra la correcta. */
const previos=new Map();
function votar(codigo,letra,t=Date.now()){
  if(!ses||revelado||letra==null)return;
  const id=codigo.startsWith(PFX)?codigo.slice(PFX.length):codigo,a=ses.alumnos.find(x=>x.id===id);
  if(!a){decir(alumnos.some(x=>x.id===id)?'Esa tarjeta es de otro curso.':'Ese QR no es de un alumno cargado.','mal');return}
  if(!ses.preguntas[ses.i].o[letra]){decir(`${a.nombre}: esa letra no está entre las opciones.`,'mal');return}
  const pr=previos.get(id);previos.set(id,{letra,t});
  if(!pr||pr.letra!==letra||t-pr.t>2000||ses.votos[ses.i][id]===letra)return;
  const cambio=id in ses.votos[ses.i];ses.votos[ses.i][id]=letra;guardarSes();
  decir(`${a.nombre}: respuesta ${cambio?'cambiada':'registrada'}.`,'ok');navigator.vibrate?.(40);reciente=id;pJugar();
  const c=$('cam');c.classList.remove('leyo');void c.offsetWidth;c.classList.add('leyo');
}

/* ---------- lectura del QR y su giro ---------- */
/** Letra que queda arriba: 0=A, 1=B, 2=C, 3=D. null si la tarjeta está en diagonal. Esquinas en el sentido del propio código. */
function letraDe([si,sd,id,ii]){
  const x=si.x+sd.x-id.x-ii.x,y=si.y+sd.y-id.y-ii.y,g=(Math.atan2(x,-y)*180/Math.PI+360)%360,k=Math.round(g/90);
  return Math.abs(g-k*90)>32?null:(4-k%4)%4;
}
const lienzo=document.createElement('canvas'),lx=lienzo.getContext('2d',{willReadFrequently:true});
/** Lector de varios QR a la vez, el mismo que usa Asistencia. Si no carga, se usa jsQR. */
let lector=null,vuelta=0;
function prepararLector(){
  return lector||(lector=(async()=>{
    if(!window.ZXingWASM)await Informes.script('lib/zxing_reader.js');
    await ZXingWASM.prepareZXingModule({overrides:{locateFile:f=>new URL('lib/'+f,document.baseURI).href},fireImmediately:true});return true;
  })().catch(e=>{console.warn('Lector múltiple no disponible',e);return false}));
}
function unQr(x,y,w,h){
  x=Math.max(0,Math.round(x));y=Math.max(0,Math.round(y));w=Math.min(lienzo.width-x,Math.round(w));h=Math.min(lienzo.height-y,Math.round(h));
  const r=jsQR(lx.getImageData(x,y,w,h).data,w,h,{inversionAttempts:'dontInvert'});if(!r||!r.data)return null;
  const l=r.location,pts=[l.topLeftCorner,l.topRightCorner,l.bottomRightCorner,l.bottomLeftCorner].map(p=>({x:p.x+x,y:p.y+y}));
  return{v:r.data,letra:letraDe(pts),pts};
}
async function leerCuadro(fuente,W,H){
  const multi=await prepararLector(),s=Math.min(1,(multi?1920:1280)/Math.max(W,H)),w=lienzo.width=Math.round(W*s),h=lienzo.height=Math.round(H*s);
  lx.drawImage(fuente,0,0,w,h);
  if(multi){
    const l=await ZXingWASM.readBarcodes(lx.getImageData(0,0,w,h),{formats:['QRCode'],tryHarder:true,tryRotate:true,tryInvert:false,maxNumberOfSymbols:80});
    return{lista:l.filter(r=>r.isValid&&r.text).map(({text,position:p})=>{const pts=[p.topLeft,p.topRight,p.bottomRight,p.bottomLeft];return{v:text,letra:letraDe(pts),pts}}),w,h};
  }
  // jsQR lee un código por imagen: se recorre el cuadro por partes
  if(!window.jsQR)await Informes.script('lib/jsQR.js');
  const out=new Map(),sumar=r=>{if(r)out.set(r.v,r)},zonas=[];
  for(const n of[2,3,4])for(let i=0;i<n;i++)for(let j=0;j<n;j++){const zw=w/n*1.3,zh=h/n*1.3;zonas.push([Math.min(i*w/n,w-zw),Math.min(j*h/n,h-zh),zw,zh])}
  sumar(unQr(0,0,w,h));
  for(let k=0;k<5;k++)sumar(unQr(...zonas[vuelta++%zonas.length]));
  return{lista:[...out.values()],w,h};
}

/* ---------- cámara ---------- */
const video=$('video');let stream=null,cara='environment',activa=false;
const CAM={
  lista:['','camara','Cámara apagada','Encendela y apuntá al curso. Cada alumno levanta su tarjeta con la letra elegida hacia arriba.'],
  abre:['','girar','Abriendo la cámara…','Si el navegador pide permiso, elegí Permitir.'],
  NotAllowedError:['error','aviso','La cámara no tiene permiso','Tocá el candado junto a la dirección de la página, permití la cámara y volvé a encenderla.'],
  NotFoundError:['error','aviso','No se encontró ninguna cámara','Conectá una cámara o abrí esta página en un celular o tablet.'],
  NotReadableError:['error','aviso','La cámara está ocupada','Cerrá otras aplicaciones que la estén usando y volvé a encenderla.'],
  inseguro:['error','aviso','El navegador bloqueó la cámara','La página tiene que abrirse con una dirección que empiece con https.'],
  otro:['error','aviso','No se pudo abrir la cámara','Volvé a encenderla. Si sigue igual, recargá la página.']
};
function pCam(e){const[c,i,t,m]=CAM[e]||CAM.otro,x=$('camMsg');x.hidden=false;x.className='msg '+c;x.innerHTML=ico(i)+`<b>${t}</b><span>${m}</span>`;if(e==='abre')x.firstElementChild.classList.add('gira')}
const btnCam=t=>{$('btnCam').querySelector('span').textContent=t};
async function encender(){
  if(!navigator.mediaDevices?.getUserMedia)return pCam('inseguro');
  $('btnCam').disabled=$('btnCara').disabled=true;pCam('abre');
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:cara},width:{ideal:1920},height:{ideal:1080}},audio:false});
    video.srcObject=stream;await video.play();
  }catch(e){apagar();pCam(e.name==='SecurityError'?'NotAllowedError':CAM[e.name]?e.name:'otro');return}
  finally{$('btnCam').disabled=$('btnCara').disabled=false}
  if(vista!=='jugar')return apagar();
  const tr=stream.getVideoTracks()[0],cap=tr.getCapabilities?.()||{};
  tr.onended=()=>{if(activa){apagar();pCam('otro')}};
  if(cap.zoom){const z=$('zoom');z.min=cap.zoom.min;z.max=cap.zoom.max;z.step=cap.zoom.step||.1;z.value=tr.getSettings().zoom||cap.zoom.min;z.oninput=()=>tr.applyConstraints({advanced:[{zoom:+z.value}]}).catch(()=>{});$('zoomBox').hidden=false}
  $('camMsg').hidden=true;btnCam('Apagar cámara');$('btnCam').classList.add('sec');$('camVistas').hidden=false;$('camVistas').className='vistas';$('camVistas').textContent='Preparando el lector…';activa=true;
  prepararLector().then(ok=>{if(!ok&&activa)decir('El lector rápido no cargó. Acercá la cámara y leé de a pocas tarjetas.','mal')});
  ciclo(stream);
}
function apagar(){activa=false;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;pCam('lista');$('zoomBox').hidden=true;btnCam('Encender cámara');$('btnCam').classList.remove('sec');$('camVistas').hidden=true;$('boxes').innerHTML=''}
async function ciclo(mio){
  while(activa&&stream===mio){
    if(video.videoWidth)try{
      const{lista,w,h}=await leerCuadro(video,video.videoWidth,video.videoHeight);if(!activa||stream!==mio)return;
      const b=$('boxes'),c=$('camVistas');b.setAttribute('viewBox',`0 0 ${w} ${h}`);b.setAttribute('preserveAspectRatio','xMidYMid slice');
      b.innerHTML=lista.map(r=>`<polygon points="${r.pts.map(p=>p.x+','+p.y).join(' ')}" fill="${r.letra==null?'none':'#35d39a55'}" stroke="${r.letra==null?'#ffc94d':'#35d39a'}" stroke-width="${Math.max(6,w/160)}"/>`).join('');
      c.className='vistas'+(lista.length?' hay':'');c.textContent=lista.length?plural(lista.length,'tarjeta detectada','tarjetas detectadas'):'Buscando tarjetas…';
      lista.forEach(r=>votar(r.v,r.letra));
    }catch(e){console.error(e)}
    await new Promise(r=>setTimeout(r,80));
  }
}
$('btnCam').onclick=()=>activa?apagar():encender();
$('btnCara').onclick=()=>{cara=cara==='user'?'environment':'user';if(activa){apagar();encender()}else flash(cara==='user'?'Se va a usar la cámara frontal':'Se va a usar la cámara trasera')};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&activa)apagar()});

/* ---------- resultados ---------- */
const puntos=(s,a)=>s.preguntas.filter((p,i)=>s.votos[i][a.id]===p.ok).length;
const actual=()=>sesiones.find(s=>String(s.id)===$('selRes').value);
function pResultados(){
  const v=$('selRes').value;$('selRes').innerHTML=sesiones.map(s=>`<option value="${s.id}">${esc(s.titulo)} · ${esc(s.curso.split('|')[1])} · ${esc(s.fecha)}${s.fin?'':' (en curso)'}</option>`).join('');
  if(sesiones.some(s=>String(s.id)===v))$('selRes').value=v;
  const s=actual();$('filtro').hidden=!s;document.querySelector('.pieRes').hidden=!s;
  if(!s){$('res').innerHTML=`<div class="card vacio">${ILU()}<h2>Todavía no hay resultados</h2><p class="note">Aparecen acá en cuanto empezás un cuestionario en clase.</p><button data-ir="preparar">Preparar un cuestionario</button></div>`;return}
  const N=s.preguntas.length,T=s.alumnos.length,part=s.alumnos.filter(a=>s.votos.some(x=>a.id in x));
  const pr=s.preguntas.map((p,i)=>{const x=Object.values(s.votos[i]),b=x.filter(k=>k===p.ok).length;return{p,i,x,n:x.length,b,y:pct(b,x.length)}});
  const reg=pr.reduce((t,q)=>t+q.n,0),bien=pr.reduce((t,q)=>t+q.b,0),prom=part.length?bien/part.length:null;
  const con=pr.filter(q=>q.n),min=Math.min(...con.map(q=>q.y)),dificil=con.length>1&&min<Math.max(...con.map(q=>q.y))?min:-1;
  const num=(v,s='')=>v==null?'<b>–</b>':`<b data-n="${v}" data-s="${s}">${String(v).replace('.',',')+s}</b>`;
  const kpi=(t,v,m,i)=>`<div class="card kpi"><span>${t}</span>${num(v)}<small>${m}</small><svg class="ic" aria-hidden="true"><use href="#i-${i}"/></svg></div>`;
  // Cuántos alumnos lograron cada cantidad de aciertos; con más de 8 preguntas se agrupa por porcentaje.
  const g=N<=8?Array.from({length:N+1},(_,k)=>({x:k,n:0})):['0–19%','20–39%','40–59%','60–79%','80–100%'].map(x=>({x,n:0}));
  part.forEach(a=>{const k=puntos(s,a);g[N<=8?k:Math.min(4,Math.floor(k/N*5))].n++});const mx=Math.max(1,...g.map(q=>q.n));
  $('res').innerHTML=`<div class="kpis">${kpi('Participaron',part.length,`de ${plural(T,'alumno','alumnos')}`,'alumnos')}${kpi('Respuestas registradas',reg,`de ${T*N} posibles`,'qr')}${kpi('Promedio de aciertos',prom==null?null:Math.round(prom*10)/10,`por alumno, de ${plural(N,'pregunta','preguntas')}`,'meta')}<div class="card kpi top"><span>Rendimiento general</span>${num(pct(bien,reg),'%')}<small>${bien} de ${plural(reg,'respuesta','respuestas')}</small>${aro(pct(bien,reg))}</div></div>
  <div class="dos-col"><div class="card"><div class="tit">${ico('hoja')}<h2>Por pregunta</h2></div>${pr.map(q=>`<div class="pr"><span class="n">${q.i+1}</span><div><h3>${esc(q.p.t)}</h3><div class="d note"><span>Respondieron ${q.n} de ${T}</span><span>${plural(q.b,'correcta','correctas')}</span>${q.y===dificil&&q.n?'<span class="repaso">Para repasar</span>':''}</div></div><div class="aroP" title="${q.b} correctas de ${q.n} respuestas">${aro(q.y)}<b>${pctTxt(q.y)}</b></div><div class="eligio">${q.p.o.map((o,j)=>o?`<div class="eleg ${q.p.ok===j?'ok':''}" title="${esc(o)}${q.p.ok===j?' (correcta)':''}"><span class="letra l${j}">${LETRAS[j]}</span><div class="medidor"><i style="width:${pct(q.x.filter(k=>k===j).length,q.n)||0}%"></i></div><em>${q.x.filter(k=>k===j).length}${q.p.ok===j?ico('ok'):''}</em></div>`:'').join('')}</div></div>`).join('')}</div>
  <div class="card"><div class="tit">${ico('graf')}<h2>Cómo le fue al curso</h2></div><p class="note" style="margin-top:8px">Alumnos según ${N<=8?'cuántas respondieron bien':'su porcentaje de aciertos'}</p><div class="hist" style="--n:${g.length}" role="img" aria-label="${g.map(q=>`${q.x}: ${plural(q.n,'alumno','alumnos')}`).join('; ')}">${g.map((q,k)=>`<div style="--k:${k}" title="${q.x}${N<=8?' correctas':''}: ${plural(q.n,'alumno','alumnos')}">${q.n||''}<i style="height:${q.n/mx*82}%"></i></div>`).join('')}</div><div class="ejes" style="--n:${g.length}" aria-hidden="true">${g.map(q=>`<span>${q.x}</span>`).join('')}</div><p class="note" style="text-align:center">${N<=8?'respuestas correctas':'de aciertos'}</p></div></div>
  <div class="card"><div class="tit t">${ico('alumnos')}<h2>Por alumno</h2></div><p class="note" style="margin-top:8px">El rendimiento cuenta las ${N} preguntas: lo que no respondió suma cero.</p><div class="scroll"><table><thead><tr><th>Nombre y apellido</th>${s.preguntas.map((_,i)=>`<th>P${i+1}</th>`).join('')}<th>Aciertos</th><th style="text-align:start">Rendimiento</th></tr></thead><tbody>${s.alumnos.map(a=>{const b=puntos(s,a),y=pct(b,N);return`<tr><td>${esc(a.nombre)}</td>${s.preguntas.map((p,i)=>{const k=s.votos[i][a.id],ok=k===p.ok;return`<td data-c="P${i+1}">${k==null?'<span class="r nada" title="Sin responder">–</span>':`<span class="r ${ok?'si':'no'}" title="${ok?'Correcta':'Incorrecta'}">${LETRAS[k]}${ico(ok?'ok':'no')}</span>`}</td>`}).join('')}<td class="ac">${b} de ${N}</td><td class="re"><div class="rend"><div class="medidor"><i style="width:${y}%"></i></div><b>${y}%</b></div></td></tr>`}).join('')}</tbody></table></div></div>`;
  $('res').querySelectorAll('[data-n]').forEach(b=>contar(b,+b.dataset.n,b.dataset.s));
}
function informe(s){const[c,g]=s.curso.split('|');return{titulo:s.titulo,datos:[['Establecimiento',c],['Curso',g],['Fecha',s.fecha],['Respuestas correctas',s.preguntas.map((p,i)=>`${i+1}: ${LETRAS[p.ok]}`).join(', ')]],cols:['Nombre y apellido',...s.preguntas.map((_,i)=>'P'+(i+1)),'Aciertos','Total'],filas:s.alumnos.map(a=>[a.nombre,...s.preguntas.map((_,i)=>LETRAS[s.votos[i][a.id]]||''),puntos(s,a),s.preguntas.length]),pie:'',archivo:`Cuestionario ${s.titulo} ${g}`}}
$('selRes').onchange=pResultados;
const descargar=t=>{try{Informes[t](informe(actual()));flash('Archivo descargado')}catch(e){console.error(e);flash('No se pudo generar el archivo. Volvé a intentarlo.',true)}};
$('btnXls').onclick=()=>descargar('xlsx');
$('btnCsv').onclick=()=>descargar('csv');
$('btnBorrar').onclick=async()=>{const s=actual();if(!await confirmar('Borrar resultados',`Se borran las respuestas de "${s.titulo}" (${s.fecha}). No se pueden recuperar.`,'Borrar',true))return;sesiones=sesiones.filter(x=>x!==s);if(ses===s)ses=null;guardarSes();$('vivo').hidden=!ses;pResultados();flash('Resultados borrados')};

/* ---------- navegación ---------- */
let vista='';
function ir(v){vista=v;if(v!=='jugar')presentar(false);if(v!=='jugar'&&activa)apagar();if(v==='jugar'&&ses)prepararLector();document.body.classList.toggle('en-clase',v==='jugar'&&!!ses);$('aviso').hidden=v==='jugar'&&!!ses;$('vivo').hidden=!ses;
  document.querySelectorAll('[data-v]').forEach(b=>b.dataset.v===v?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));document.querySelectorAll('.view').forEach(s=>s.classList.toggle('on',s.id==='v-'+v));marcarNav();animar($('v-'+v),'llega',900);
  ({preparar:pPreparar,jugar:pJugar,resultados:pResultados})[v]();scrollTo(0,0)}
document.addEventListener('click',e=>{const b=e.target.closest('[data-v],[data-ir]');if(!b)return;const v=b.dataset.v||b.dataset.ir;if(vista==='preparar')tomarForm();if(v!==vista)ir(v)});
addEventListener('beforeunload',e=>{if(sucio())e.preventDefault()});
$('selCurso').innerHTML=cursos.map(([k,c])=>`<option value="${esc(k)}">${esc(c.g)} · ${esc(c.c)} (${plural(delCurso(k).length,'alumno','alumnos')})</option>`).join('');
{const k=leerLS('aq-esc','')+'|'+leerLS('aq-gra','');if(cursos.some(c=>c[0]===k))$('selCurso').value=k}
if(demo)$('aviso').innerHTML=`<div class="aviso">${ico('aviso')}<span><b>Modo de prueba con alumnos de ejemplo.</b> Para usar tu curso, entrá primero a Asistencia con el PIN en este mismo dispositivo.</span></div>`;
pCam('lista');decir(ESPERA);
if(ses)pPreparar();
ir(ses?'jugar':'preparar');
