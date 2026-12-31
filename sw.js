// Offline shell of the original Diario app. Never caches Google identity, Drive or licence requests.
const CACHE='diario-producao-v1';
const ROOT='/diario/';
const FILES=['','index.html','app.js?v=1','license.js?v=5','license-config-producao.js','migracao.js?v=2','manifest.json','icone-192.png','icone-512.png','vendor/react.js','vendor/react-dom.js','vendor/tailwind.js','privacidade.html'];
const CORE=new Set(FILES.map(x=>new URL(ROOT+x,self.location.origin).pathname));
const CDN=new Set(['cdnjs.cloudflare.com','fonts.googleapis.com','fonts.gstatic.com']);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(FILES.map(f=>new Request(ROOT+f,{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET')return;
 const local=url.origin===self.location.origin&&CORE.has(url.pathname);
 const library=CDN.has(url.hostname)&&url.protocol==='https:';
 if(!local&&!library)return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  try{
   const response=await fetch(req);
   if(response.ok||response.type==='opaque') {
    try{await cache.put(req,response.clone());}catch{}
    return response;
   }
   const saved=await cache.match(req,{ignoreSearch:local});
   return saved||response;
  }catch{
   const saved=await cache.match(req,{ignoreSearch:local});
   if(saved)return saved;
   if(local&&req.mode==='navigate'&&(url.pathname===ROOT||url.pathname===ROOT+'index.html'))return (await cache.match(ROOT))||Response.error();
   if(library){const old=await caches.open('diario-v1');const prior=await old.match(req);if(prior)return prior;}
   return Response.error();
  }
 })());
});
