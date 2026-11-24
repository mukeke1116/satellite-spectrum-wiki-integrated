import test from 'node:test';
import assert from 'node:assert/strict';
import {readHistory,writeHistory,appendReply,orderedHistory} from '../src/history.mjs';
const storage=()=>{let value=null;return {getItem:()=>value,setItem:(_key,next)=>{value=next;}};};
test('浏览器历史可序列化恢复并保持对话模式',()=>{
  const store=storage(),chat={id:'1',mode:'wiki',title:'卫星频率',createdAt:'2026-11-14',updatedAt:'2026-11-14',messages:[{id:'m1',role:'user',content:'频率是多少？'}]};
  writeHistory(store,[chat]);const restored=readHistory(store);assert.equal(restored[0].mode,'wiki');assert.equal(restored[0].messages[0].content,chat.messages[0].content);
  const next=appendReply(restored,'1',{id:'m2',role:'assistant',content:'回答[1]',citations:[]});assert.equal(next[0].mode,'wiki');assert.equal(next[0].messages.length,2);
  writeHistory(store,next.filter(c=>c.id!=='1'));assert.deepEqual(readHistory(store),[]);
});
test('损坏存储恢复为空；已删除对话的迟到响应不会复活',()=>{
  assert.deepEqual(readHistory({getItem:()=>'{broken'}),[]);assert.deepEqual(readHistory({getItem:()=>'{}'}),[]);assert.deepEqual(appendReply([],'deleted',{role:'assistant',content:'answer'}),[]);
  assert.deepEqual(orderedHistory([{id:'old',updatedAt:'2025'},{id:'new',updatedAt:'2026'}]).map(c=>c.id),['new','old']);
});
