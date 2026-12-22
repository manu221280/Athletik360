importScripts('./build.js');
const TEST=self.A360_BUILD&&self.A360_BUILD.channel==='test';
const PREFIX=TEST?'a360-test-':'a360-production-';
const CACHE=PREFIX+'2026-12-22-c1';
const ASSETS=['./','./build.js?v=2026-12-22-c1','./index.html','./storage-v2.js?v=2026-12-22-c1','./sources.js?v=2026-12-22-c1','./domain/energy.js?v=2026-12-22-c1','./domain/trend.js?v=2026-12-22-c1','./domain/progress.js?v=2026-12-22-c1','./domain/macros.js?v=2026-12-22-c1','./domain/gymrun.js?v=2026-12-22-c1','./domain/body.js?v=2026-12-22-c1','./domain/training.js?v=2026-12-22-c1','./domain/muscles.js?v=2026-12-22-c1','./domain/swap.js?v=2026-12-22-c1','./domain/sportblock.js?v=2026-12-22-c1','./domain/workouts.js?v=2026-12-22-c1','./domain/load.js?v=2026-12-22-c1','./domain/dayneed.js?v=2026-12-22-c1','./domain/season.js?v=2026-12-22-c1','./domain/regeneration.js?v=2026-12-22-c1','./domain/readiness.js?v=2026-12-22-c1','./domain/stats.js?v=2026-12-22-c1','./domain/goal.js?v=2026-12-22-c1','./domain/backup.js?v=2026-12-22-c1','./engine/safety.js?v=2026-12-22-c1','./engine/rules/energy.js?v=2026-12-22-c1','./engine/resolver.js?v=2026-12-22-c1','./engine/explain.js?v=2026-12-22-c1','./engine/context.js?v=2026-12-22-c1','./ui/nutrition.js?v=2026-12-22-c1','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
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
