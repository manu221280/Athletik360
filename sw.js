importScripts('./build.js');
const TEST=self.A360_BUILD&&self.A360_BUILD.channel==='test';
const PREFIX=TEST?'a360-test-':'a360-production-';
const CACHE=PREFIX+'2026-12-27-s2g';
const ASSETS=['./','./build.js?v=2026-12-27-s2g','./index.html','./storage-v2.js?v=2026-12-27-s2g','./sources.js?v=2026-12-27-s2g','./domain/energy.js?v=2026-12-27-s2g','./domain/trend.js?v=2026-12-27-s2g','./domain/progress.js?v=2026-12-27-s2g','./domain/macros.js?v=2026-12-27-s2g','./domain/gymrun.js?v=2026-12-27-s2g','./domain/body.js?v=2026-12-27-s2g','./domain/training.js?v=2026-12-27-s2g','./domain/sets.js?v=2026-12-27-s2g','./domain/muscles.js?v=2026-12-27-s2g','./domain/strength.js?v=2026-12-27-s2g','./domain/ramp.js?v=2026-12-27-s2g','./domain/swap.js?v=2026-12-27-s2g','./domain/sportblock.js?v=2026-12-27-s2g','./domain/workouts.js?v=2026-12-27-s2g','./domain/load.js?v=2026-12-27-s2g','./domain/dayneed.js?v=2026-12-27-s2g','./domain/season.js?v=2026-12-27-s2g','./domain/regeneration.js?v=2026-12-27-s2g','./domain/readiness.js?v=2026-12-27-s2g','./domain/stats.js?v=2026-12-27-s2g','./domain/goal.js?v=2026-12-27-s2g','./domain/backup.js?v=2026-12-27-s2g','./engine/safety.js?v=2026-12-27-s2g','./engine/rules/energy.js?v=2026-12-27-s2g','./engine/resolver.js?v=2026-12-27-s2g','./engine/explain.js?v=2026-12-27-s2g','./engine/context.js?v=2026-12-27-s2g','./ui/nutrition.js?v=2026-12-27-s2g','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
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
