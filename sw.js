const VERSION='5e71212571262e8c', FILES=["icon-180.png","icon-192.png","icon-512.png","manifest.webmanifest","mobile.css","mobile.js","movements.xlsx","scanner.js","ZXing-LICENSE.txt","tesseract.min.js","tesseract.min.js.LICENSE.txt","worker.min.js","worker.min.js.LICENSE.txt","ocr-core.js","OCR-LICENSE.txt","eng.traineddata.gz","ara.traineddata.gz","import.js","import.css","recognize.js","index.html"];
const prefix='jard:'+self.registration.scope+':';
const cacheName=prefix+VERSION;
const urls=FILES.map(name=>new URL(name,self.registration.scope).href);
self.oninstall=event=>event.waitUntil(
  caches.open(cacheName).then(cache=>cache.addAll(urls.map(url=>new Request(url,{cache:'reload'}))))
);
self.onmessage=event=>{
  if(event.data==='apply')event.waitUntil(self.skipWaiting());
};
self.onactivate=event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()){
    if(key.startsWith(prefix) && key!==cacheName) await caches.delete(key);
  }
  await self.clients.claim();
})());
self.onfetch=event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  url.search='';
  const key=url.href===self.registration.scope?new URL('index.html',url).href:url.href;
  if(urls.includes(key))event.respondWith(
    caches.open(cacheName).then(cache=>cache.match(key)).then(hit=>hit||fetch(event.request))
  );
};
