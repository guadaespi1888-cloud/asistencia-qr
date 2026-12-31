'use strict';
/* Solo movimiento: mira lo que app.js ya dibujó y lo anima. No lee ni cambia datos.
   Si este archivo falta, la aplicación funciona igual, sin animaciones. */
{
  const nav=document.querySelector('nav'),ind=document.getElementById('ind'),quieto=matchMedia('(prefers-reduced-motion:reduce)');
  const llegar=el=>{if(!el)return;el.classList.remove('llega');void el.offsetWidth;el.classList.add('llega');clearTimeout(el._l);el._l=setTimeout(()=>el.classList.remove('llega'),1300)};

  /* indicador de la sección elegida */
  let antes='';
  function marcar(){
    const b=nav.querySelector('[aria-current=page]');if(!b)return;
    for(const[k,v]of[['x',b.offsetLeft],['y',b.offsetTop],['w',b.offsetWidth],['h',b.offsetHeight]])ind.style.setProperty('--'+k,v+'px');
    if(b.dataset.v!==antes){antes=b.dataset.v;llegar(document.getElementById('v-'+antes))}
  }
  new MutationObserver(marcar).observe(nav,{subtree:true,attributes:true,attributeFilter:['aria-current']});
  new MutationObserver(marcar).observe(document.body,{attributes:true,attributeFilter:['class']});      // al entrar con el PIN
  addEventListener('resize',marcar);document.fonts?.ready.then(marcar);

  /* cambio de consulta en Historial */
  let consulta='';
  new MutationObserver(()=>{const b=document.querySelector('#subHist [aria-pressed=true]');if(b&&b.dataset.h!==consulta){consulta=b.dataset.h;llegar(document.getElementById('hist'))}}).observe(document.getElementById('subHist'),{subtree:true,attributes:true,attributeFilter:['aria-pressed']});

  /* los números de las tarjetas pasan de su valor anterior al nuevo */
  const previo=new Map();
  function contar(el,de,n,dec,s){
    const pon=x=>{el.textContent=x.toFixed(dec).replace('.',',')+s};
    if(de===n||quieto.matches||document.hidden)return;
    const fin=el.textContent,t0=performance.now(),paso=t=>{const k=Math.min(1,Math.max(0,(t-t0)/650));if(k<1){pon(de+(n-de)*(1-(1-k)**3));requestAnimationFrame(paso)}else el.textContent=fin};
    pon(de);requestAnimationFrame(paso);setTimeout(()=>{el.textContent=fin},760);
  }
  for(const id of['ini','hist']){
    const caja=document.getElementById(id);
    new MutationObserver(()=>caja.querySelectorAll('.tile').forEach(t=>{
      const b=t.querySelector('b'),m=/^(\d+)(?:,(\d+))?(%?)$/.exec(b.textContent),k=id+t.querySelector('span').textContent;if(!m)return;
      const n=+(m[1]+'.'+(m[2]||0)),de=previo.get(k)??0;previo.set(k,n);contar(b,de,n,m[2]?1:0,m[3]);
    })).observe(caja,{childList:true});
  }
}
