/* Offline support: app files are cached on install; bump VERSION on every release so phones pick up the update.
   tests/check-sw-version.js fails when app files changed and VERSION did not. */
const VERSION='gym-v88';
const SHELL=['./','index.html','css/app.css','js/data.js','js/food.js','js/body.js','js/i18n.js','js/i18n-ru.js','js/anim.js','js/anim3d.js','js/three.min.js','js/three-extras.js','models/body.glb','js/fb-config.js','js/vendor/firebase-app-compat.js','js/vendor/firebase-auth-compat.js','js/app.js','js/pwa.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png','icons/mark.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSION&&!k.startsWith('gym-mp-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url);
  /* Google Fonts: cache-first, so the font works offline after the first visit. */
  if(/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)){
    e.respondWith(caches.open(VERSION+'-fonts').then(async c=>{const hit=await c.match(req);if(hit)return hit;const res=await fetch(req);c.put(req,res.clone());return res}));return}
  if(url.origin!==location.origin)return;
  /* Camera spotter engine (~20 MB): cache-first in its own cache that survives app updates, fetched only when the spotter is first used. */
  if(url.pathname.includes('/js/vendor/mp/')){
    e.respondWith(caches.open('gym-mp-1.5.0').then(async c=>{const hit=await c.match(req);if(hit)return hit;const res=await fetch(req);if(res.ok)c.put(req,res.clone());return res}));return}
  /* App files: network first (fresh when online), cache when offline. Only page navigations fall back to the app page;
     a missing script, style or image fails as a normal network error instead of receiving HTML. */
  e.respondWith(fetch(req).then(res=>{if(res.ok){const copy=res.clone();caches.open(VERSION).then(c=>c.put(req,copy))}return res})
    .catch(()=>caches.match(req,{ignoreSearch:true}).then(r=>r||(req.mode==='navigate'?caches.match('index.html'):Response.error()))));
});

/* Tapping the rest notification brings the app to the front. */
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{const c=cs[0];return c?c.focus():self.clients.openWindow('./')}))});
