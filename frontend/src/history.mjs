export const HISTORY_KEY='satellite-wiki.conversations.v1';
export function readHistory(storage) {
  try {
    const data=JSON.parse(storage.getItem(HISTORY_KEY)||'[]');
    if(!Array.isArray(data))return [];
    return data.filter(c=>c&&typeof c.id==='string'&&typeof c.title==='string'&&['wiki','rag'].includes(c.mode)&&Array.isArray(c.messages)&&c.messages.every(m=>m&&typeof m.id==='string'&&['user','assistant'].includes(m.role)&&typeof m.content==='string')).map(c=>({...c,messages:c.messages.map(m=>({...m,citations:Array.isArray(m.citations)?m.citations.filter(x=>x&&typeof x.sourceId==='string'&&typeof x.quote==='string'&&typeof x.title==='string'):[],relatedPages:Array.isArray(m.relatedPages)?m.relatedPages.filter(p=>p&&typeof p.id==='string'&&typeof p.title==='string'):[]}))}));
  } catch {return [];}
}
export function writeHistory(storage,conversations) {storage.setItem(HISTORY_KEY,JSON.stringify(conversations));}
export function appendReply(conversations,id,message) {
  return conversations.map(c=>c.id===id?{...c,messages:[...c.messages,message],updatedAt:new Date().toISOString()}:c);
}
export function orderedHistory(conversations) {return [...conversations].sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''));}
