/* Guarda los archivos de la aplicación para que abra sin Internet.
   Con conexión siempre se usa la versión publicada más reciente. Acá no se guardan datos de alumnos. */
const CACHE='asistencia-qr-v4';
const ARCHIVOS=['./','index.html','estilos.css','app.js','visual.js','informes.js','manifest.webmanifest','lib/qrcode.js','lib/jsQR.js','lib/zxing_reader.js','lib/zxing_reader.wasm','lib/jspdf.umd.min.js','lib/jspdf.plugin.autotable.min.js',
  'manrope.woff2','fuentes/red-hat-text-latin-wght-normal.woff2','iconos/icono-192.png','iconos/icono-512.png','iconos/icono-apple-180.png'];
// si todavía no se publicaron, Asistencia se instala igual
const CUESTIONARIOS=['cuestionarios.html','cuestionarios.css','cuestionarios.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ARCHIVOS.map(a=>new Request(a,{cache:'reload'})))).then(()=>caches.open(CACHE)).then(c=>c.addAll(CUESTIONARIOS.map(a=>new Request(a,{cache:'reload'}))).catch(()=>{})).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('asistencia-qr-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;      // la planilla de Google nunca pasa por acá
  const fijo=/\/(lib|fuentes|iconos)\//.test(u.pathname);
  e.respondWith((async()=>{
    const c=await caches.open(CACHE),guardado=await c.match(e.request,{ignoreSearch:true});
    if(fijo&&guardado)return guardado;
    const red=fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok)c.put(e.request,r.clone());return r});
    if(!guardado)return red;
    e.waitUntil(red.catch(()=>{}));
    // con señal mala no se espera más de 3 segundos
    return Promise.race([red.then(r=>r.ok?r:guardado),new Promise(r=>setTimeout(()=>r(guardado),3000))]).catch(()=>guardado);
  })());
});
