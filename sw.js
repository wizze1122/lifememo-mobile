const cacheName='lifememo-phone-v4-'+self.registration.scope
const shell=['./','./index.html','./app.css','./app.mjs','./core.mjs','./almanac.mjs','./lan.mjs','./hills.svg','./app.webmanifest','./apple-touch-icon.png','./icon-192.png','./icon-512.png']
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(shell.map(path=>new Request(path,{cache:'reload'}))))))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const name of await caches.keys()) if(name.startsWith('lifememo-phone-') && name.endsWith(self.registration.scope) && name!==cacheName) await caches.delete(name)
  await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 const req=e.request, url=new URL(req.url)
 if(req.method!=='GET'||!req.url.startsWith(self.registration.scope))return
 if(!shell.some(p=>new URL(p,self.registration.scope).pathname===url.pathname))return
 e.respondWith(caches.open(cacheName).then(async c=>(await c.match(req,{ignoreSearch:true}))||fetch(req)))
})
