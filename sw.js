importScripts('./build.js');
const TEST=self.A360_BUILD&&self.A360_BUILD.channel==='test';
const PREFIX=TEST?'a360-test-':'a360-production-';
const CACHE=PREFIX+'2026-12-26-s2c';
const ASSETS=['./','./build.js?v=2026-12-26-s2c','./index.html','./storage-v2.js?v=2026-12-26-s2c','./sources.js?v=2026-12-26-s2c','./domain/energy.js?v=2026-12-26-s2c','./domain/trend.js?v=2026-12-26-s2c','./domain/progress.js?v=2026-12-26-s2c','./domain/macros.js?v=2026-12-26-s2c','./domain/gymrun.js?v=2026-12-26-s2c','./domain/body.js?v=2026-12-26-s2c','./domain/training.js?v=2026-12-26-s2c','./domain/sets.js?v=2026-12-26-s2c','./domain/muscles.js?v=2026-12-26-s2c','./domain/strength.js?v=2026-12-26-s2c','./domain/ramp.js?v=2026-12-26-s2c','./domain/swap.js?v=2026-12-26-s2c','./domain/sportblock.js?v=2026-12-26-s2c','./domain/workouts.js?v=2026-12-26-s2c','./domain/load.js?v=2026-12-26-s2c','./domain/dayneed.js?v=2026-12-26-s2c','./domain/season.js?v=2026-12-26-s2c','./domain/regeneration.js?v=2026-12-26-s2c','./domain/readiness.js?v=2026-12-26-s2c','./domain/stats.js?v=2026-12-26-s2c','./domain/goal.js?v=2026-12-26-s2c','./domain/backup.js?v=2026-12-26-s2c','./engine/safety.js?v=2026-12-26-s2c','./engine/rules/energy.js?v=2026-12-26-s2c','./engine/resolver.js?v=2026-12-26-s2c','./engine/explain.js?v=2026-12-26-s2c','./engine/context.js?v=2026-12-26-s2c','./ui/nutrition.js?v=2026-12-26-s2c','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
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
