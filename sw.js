importScripts('./build.js');
const TEST=self.A360_BUILD&&self.A360_BUILD.channel==='test';
const PREFIX=TEST?'a360-test-':'a360-production-';
const CACHE=PREFIX+'2026-12-28-d4e';
const ASSETS=['./','./build.js?v=2026-12-28-d4e','./index.html','./storage-v2.js?v=2026-12-28-d4e','./sources.js?v=2026-12-28-d4e','./domain/energy.js?v=2026-12-28-d4e','./domain/trend.js?v=2026-12-28-d4e','./domain/progress.js?v=2026-12-28-d4e','./domain/macros.js?v=2026-12-28-d4e','./domain/gymrun.js?v=2026-12-28-d4e','./domain/body.js?v=2026-12-28-d4e','./domain/training.js?v=2026-12-28-d4e','./domain/sets.js?v=2026-12-28-d4e','./domain/muscles.js?v=2026-12-28-d4e','./domain/strength.js?v=2026-12-28-d4e','./domain/ramp.js?v=2026-12-28-d4e','./domain/swap.js?v=2026-12-28-d4e','./domain/sportblock.js?v=2026-12-28-d4e','./domain/workouts.js?v=2026-12-28-d4e','./domain/load.js?v=2026-12-28-d4e','./domain/dayneed.js?v=2026-12-28-d4e','./domain/weekplan.js?v=2026-12-28-d4e','./domain/season.js?v=2026-12-28-d4e','./domain/regeneration.js?v=2026-12-28-d4e','./domain/readiness.js?v=2026-12-28-d4e','./domain/stats.js?v=2026-12-28-d4e','./domain/goal.js?v=2026-12-28-d4e','./domain/backup.js?v=2026-12-28-d4e','./engine/safety.js?v=2026-12-28-d4e','./engine/rules/energy.js?v=2026-12-28-d4e','./engine/resolver.js?v=2026-12-28-d4e','./engine/explain.js?v=2026-12-28-d4e','./engine/context.js?v=2026-12-28-d4e','./ui/nutrition.js?v=2026-12-28-d4e','./manifest.webmanifest','./icon-192.png','./icon-512.png','./fonts/montserrat-latin-400-normal.woff2','./fonts/montserrat-latin-600-normal.woff2','./fonts/montserrat-latin-700-normal.woff2','./fonts/montserrat-latin-800-normal.woff2','./fonts/OFL.txt','./fonts/OFL-Inter.txt','./fonts/inter-latin-400-normal.woff2','./fonts/inter-latin-600-normal.woff2','./fonts/inter-latin-700-normal.woff2'];
self.addEventListener('install', event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key)))),self.clients.claim()]))});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;
 const req=event.request;
 if(req.mode==='navigate'){
  event.respondWith(fetch(req).then(resp=>{if(resp.ok){const copy=resp.clone();caches.open(CACHE).then(c=>c.put(req,copy)).catch(()=>{})}return resp}).catch(()=>caches.open(CACHE).then(c=>c.match(req).then(r=>r||c.match('./index.html')))));
 }else{
  event.respondWith(caches.open(CACHE).then(c=>c.match(req)).then(cached=>cached||fetch(req)));
 }
});
