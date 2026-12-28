importScripts('./build.js');
const TEST=self.A360_BUILD&&self.A360_BUILD.channel==='test';
const PREFIX=TEST?'a360-test-':'a360-production-';
const CACHE=PREFIX+'2026-12-28-d3z';
const ASSETS=['./','./build.js?v=2026-12-28-d3z','./index.html','./storage-v2.js?v=2026-12-28-d3z','./sources.js?v=2026-12-28-d3z','./domain/energy.js?v=2026-12-28-d3z','./domain/trend.js?v=2026-12-28-d3z','./domain/progress.js?v=2026-12-28-d3z','./domain/macros.js?v=2026-12-28-d3z','./domain/gymrun.js?v=2026-12-28-d3z','./domain/body.js?v=2026-12-28-d3z','./domain/training.js?v=2026-12-28-d3z','./domain/sets.js?v=2026-12-28-d3z','./domain/muscles.js?v=2026-12-28-d3z','./domain/strength.js?v=2026-12-28-d3z','./domain/ramp.js?v=2026-12-28-d3z','./domain/swap.js?v=2026-12-28-d3z','./domain/sportblock.js?v=2026-12-28-d3z','./domain/workouts.js?v=2026-12-28-d3z','./domain/load.js?v=2026-12-28-d3z','./domain/dayneed.js?v=2026-12-28-d3z','./domain/season.js?v=2026-12-28-d3z','./domain/regeneration.js?v=2026-12-28-d3z','./domain/readiness.js?v=2026-12-28-d3z','./domain/stats.js?v=2026-12-28-d3z','./domain/goal.js?v=2026-12-28-d3z','./domain/backup.js?v=2026-12-28-d3z','./engine/safety.js?v=2026-12-28-d3z','./engine/rules/energy.js?v=2026-12-28-d3z','./engine/resolver.js?v=2026-12-28-d3z','./engine/explain.js?v=2026-12-28-d3z','./engine/context.js?v=2026-12-28-d3z','./ui/nutrition.js?v=2026-12-28-d3z','./manifest.webmanifest','./icon-192.png','./icon-512.png','./fonts/montserrat-latin-400-normal.woff2','./fonts/montserrat-latin-600-normal.woff2','./fonts/montserrat-latin-700-normal.woff2','./fonts/montserrat-latin-800-normal.woff2','./fonts/OFL.txt','./fonts/OFL-Inter.txt','./fonts/inter-latin-400-normal.woff2','./fonts/inter-latin-600-normal.woff2','./fonts/inter-latin-700-normal.woff2'];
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
