import {readFile,writeFile,rename} from "node:fs/promises";
const base=(process.env.WIKI_API_URL||'http://127.0.0.1:8787/api/wiki').replace(/\/$/,'');
const token=process.env.WIKI_RAG_TOKEN;
if(!token)throw new Error('Set WIKI_RAG_TOKEN in the RAG server environment; do not put it in frontend code.');
const stateFile=process.env.RAG_STATE_FILE||'rag-wiki-index.json',country=process.env.WIKI_COUNTRY||'';
async function get(path,params={}){
  const q=new URLSearchParams({...params,...(country?{country}:{})});
  const r=await fetch(base+path+'?'+q,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});
  const d=await r.json();if(!r.ok)throw new Error(`Wiki HTTP ${r.status}: ${d.error}`);return d;
}
let state;
try{state=JSON.parse(await readFile(stateFile,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
if(state&&(state.country!==country||state.base!==base))throw new Error('Scope changed: use a new RAG_STATE_FILE to rebuild the index.');
if(!state){
  state={base,country,cursor:0,records:{}};let cursor;
  do{const data=await get('/knowledge',{limit:'100',...(cursor?{cursor}:{})});if(!cursor)state.cursor=data.snapshot_cursor;for(const record of data.records)state.records[record.id]=record;cursor=data.next_cursor;}while(cursor);
}
let more;
do{
  const data=await get('/knowledge/changes',{cursor:String(state.cursor),limit:'100'});
  for(const change of data.changes){
    // Replace these two actions with your vector DB's idempotent upsert/delete.
    // Chunk ids should derive from record.id; delete all old chunks on replace/remove.
    if(change.operation==='upsert')state.records[change.id]=change.record;
    else delete state.records[change.id];
  }
  state.cursor=data.next_cursor;more=data.has_more;
}while(more);
// Persist records and cursor together only after successful application. Never advance on errors.
await writeFile(stateFile+'.tmp',JSON.stringify(state,null,2),{mode:0o600});await rename(stateFile+'.tmp',stateFile);
console.log(`Synced ${Object.keys(state.records).length} Wiki records; cursor=${state.cursor}.`);
