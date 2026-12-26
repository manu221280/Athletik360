/* Athletik360 v2: IndexedDB persistence layer, no network dependency. */
const StorageV2 = (() => {
  // Testversion: eigener Speichername, sieht die echten Daten nie.
  const TEST = typeof self !== 'undefined' && self.A360_BUILD && self.A360_BUILD.channel === 'test';
  const DB_NAME = TEST ? 'athletik360_test_v2' : 'athletik360_v2';
  const DB_VERSION = 1;
  let connection;
  function request(req) {return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error('IndexedDB-Fehler'));});}
  function transaction(store, mode, handler) {
    return new Promise((resolve,reject)=>{
      const tx=connection.transaction(store,mode);
      let value;
      tx.oncomplete=()=>resolve(value);
      tx.onerror=()=>reject(tx.error||new Error('Speicherung fehlgeschlagen'));
      tx.onabort=()=>reject(tx.error||new Error('Speicherung abgebrochen'));
      try{value=handler(tx.objectStore(store));}catch(e){tx.abort();reject(e)}
    });
  }
  async function open(){
    if(connection)return connection;
    if(!('indexedDB' in window))throw new Error('IndexedDB ist in diesem Browser nicht verfügbar.');
    const req=indexedDB.open(DB_NAME,DB_VERSION);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains('data'))db.createObjectStore('data');
      if(!db.objectStoreNames.contains('snapshots'))db.createObjectStore('snapshots',{keyPath:'id'});
    };
    connection=await request(req);
    connection.onversionchange=()=>{connection.close();connection=null;};
    return connection;
  }
  async function get(key){await open();const tx=connection.transaction('data','readonly');return request(tx.objectStore('data').get(key));}
  async function put(key,value){await open();return transaction('data','readwrite',st=>st.put(value,key));}
  async function remove(key){await open();return transaction('data','readwrite',st=>st.delete(key));}
  // Alle Daten löschen (nur nach Rückfrage im Sperrschritt Einwilligung): Daten und Sicherungen dieses Speichers.
  // initialized bleibt gesetzt, damit alte localStorage-Daten nicht erneut übernommen werden.
  async function clearAll(){await open();await transaction('snapshots','readwrite',st=>st.clear());await transaction('data','readwrite',st=>{st.clear();st.put(true,'initialized');});}
  async function putMany(values){await open();return transaction('data','readwrite',st=>{for(const [key,value] of Object.entries(values))st.put(value,key);});}
  async function snapshot(reason,payload){
    await open();
    const id=new Date().toISOString()+'-'+Math.random().toString(36).slice(2,9);
    await transaction('snapshots','readwrite',st=>st.put({id,created:new Date().toISOString(),reason,payload}));
    return id;
  }
  async function migrateLegacy(){
    await open();
    if(TEST)return; // Testversion übernimmt nie alte Schlüssel aus localStorage
    const initialized=await get('initialized');
    if(initialized)return;
    const read=(key,fallback)=>{try{const v=localStorage.getItem(key);return v?JSON.parse(v):fallback;}catch{return fallback;}};
    const sessions=read('athletik2027_v1',[]);
    const markers=read('athletik360_healthmarkers_v1',[]);
    const draft=read('athletik360_draft_v13',null);
    const rest=read('athletik360_timer_v13',null);
    if(!Array.isArray(sessions)||!Array.isArray(markers))throw new Error('Alte Daten konnten nicht sicher geprüft werden.');
    const legacy={sessions,markers,draft,rest};
    await snapshot('migration-localStorage-v1',legacy);
    // Seit N12-1 läuft die Übernahme erst nach der Einwilligung. Ein Schlüssel, den es in localStorage nicht gibt,
    // überschreibt keinen schon vorhandenen Wert in IndexedDB (kein Datenverlust, Regel 10).
    const has=(key)=>{try{return localStorage.getItem(key)!==null;}catch{return false;}};
    const keep=async(name,key,value)=>{if(has(key))return value;const cur=await get(name);return cur===undefined?value:cur;};
    await putMany({initialized:true,sessions:await keep('sessions','athletik2027_v1',sessions),markers:await keep('markers','athletik360_healthmarkers_v1',markers),draft:await keep('draft','athletik360_draft_v13',draft),rest:await keep('rest','athletik360_timer_v13',rest),storageSchemaVersion:2,migratedAt:new Date().toISOString()});
    // Deliberately do not delete legacy localStorage keys: rollback remains possible.
  }
  async function dailySnapshot(sessions,markers){
    const date=new Date().toISOString().slice(0,10),previous=await get('lastDailySnapshot');
    if(previous===date)return;
    await snapshot('daily-'+date,{sessions,markers});
    await put('lastDailySnapshot',date);
    try{await pruneDaily(14)}catch(e){}
  }
  // Stufe 1: nur die letzten 14 täglichen Sicherungen behalten; Sicherungen vor Import oder Migration bleiben.
  async function pruneDaily(keep){
    const all=await listSnapshots(),daily=all.filter(x=>typeof x.reason==='string'&&x.reason.startsWith('daily-')).sort((a,b)=>b.reason.localeCompare(a.reason));
    const drop=daily.slice(Math.max(0,keep));if(!drop.length)return 0;
    await transaction('snapshots','readwrite',st=>{for(const x of drop)st.delete(x.id)});return drop.length;
  }
  // P6b: Eine gelöschte Einheit verschwindet auch aus den Browser-Sicherungen (Gesundheitsangaben wie der Grund Schmerz).
  async function forgetSession(id){
    const all=await listSnapshots(),hit=all.filter(x=>x&&x.payload&&Array.isArray(x.payload.sessions)&&x.payload.sessions.some(s=>s&&s.id===id));
    if(!hit.length)return 0;
    await transaction('snapshots','readwrite',st=>{for(const x of hit)st.put({...x,payload:{...x.payload,sessions:x.payload.sessions.filter(s=>!(s&&s.id===id))}})});
    return hit.length;
  }
  // P7 mit S2: Vor dem ersten Schreiben nach einem Wechsel des Datenschemas eine Browser-Sicherung aller alten Daten.
  // Sie hat einen eigenen Grund (nicht „daily-“) und bleibt darum bei der täglichen Bereinigung erhalten.
  // Ohne Daten (neuer Speicher) entsteht keine Sicherung; die Kennung wird trotzdem gesetzt.
  // Nur Nutzdaten, kein Entwurf, keine Einwilligung (Prüferbefund W1).
  const USER_KEYS=['sessions','markers','readiness','customPlans','customExercises','enduranceWeek','setupProfile','nutrition','deloadPlan','rampTemplate','trainingSettings'];
  async function preSchemaSnapshot(version){
    await open();
    const cur=await get('dataSchemaVersion');
    if(Number(cur)>=version)return false;
    const payload={};for(const k of USER_KEYS){const v=await get(k);if(v!==undefined)payload[k]=v}
    const has=v=>Array.isArray(v)&&v.length>0;
    let made=false;
    // S2C Punkt H: höchstens eine Sicherung pro Schema-Wechsel.
    const exists=(await listSnapshots()).some(x=>x&&x.reason==='vor-schema-'+version);
    if(!exists&&['sessions','markers','readiness','customPlans','customExercises'].some(k=>has(payload[k]))){await snapshot('vor-schema-'+version,payload);made=true}
    await put('dataSchemaVersion',version);
    return made;
  }
  // Prüferbefund W2: Eine gelöschte Messung verschwindet auch aus allen Browser-Sicherungen.
  async function forgetMarker(date){
    await open();
    const all=await listSnapshots(),hit=all.filter(x=>x&&x.payload&&Array.isArray(x.payload.markers)&&x.payload.markers.some(m=>m&&m.date===date));
    if(!hit.length)return 0;
    await transaction('snapshots','readwrite',st=>{for(const x of hit)st.put({...x,payload:{...x.payload,markers:x.payload.markers.filter(m=>!(m&&m.date===date))}})});
    return hit.length;
  }
  async function removeSnapshot(id){await open();await transaction('snapshots','readwrite',st=>st.delete(id));return true}
  async function listSnapshots(){await open();return request(connection.transaction('snapshots','readonly').objectStore('snapshots').getAll());}
  return {DB_NAME,TEST,open,get,put,remove,clearAll,putMany,snapshot,migrateLegacy,dailySnapshot,listSnapshots,preSchemaSnapshot,removeSnapshot,forgetMarker,pruneDaily,forgetSession};
})();
