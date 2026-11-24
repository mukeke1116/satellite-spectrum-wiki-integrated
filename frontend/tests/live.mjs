import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startDemo,request} from './helpers.mjs';

const demo=await startDemo({},true);
async function call(path,body){const result=await request(demo.base,path,body);assert.equal(result.status,200,`${path}: ${JSON.stringify(result.data)}`);return result.data;}
const normalize=s=>s.replace(/\s/g,'');
try {
  const before=await call('/api/wiki/snapshot');assert(before.settings.model.keyConfigured,'请先在 .env.local 填写所选模型的 API Key。');
  await call('/api/wiki/model/test',{});console.log(`PASS ${before.settings.model.provider} 真实连接`);
  const form=new FormData();form.set('file',new File([await readFile(new URL('../../llm-wiki/tests/fixtures/satellite.docx',import.meta.url))],'卫星终端参数.docx'));
  const preview=await call('/api/import/file',form);assert.match(preview.content,/14 GHz/);assert.equal((await call('/api/wiki/snapshot')).documents.length,0);console.log('PASS DOCX 解析预览未写库');
  const source=await call('/api/wiki/documents',preview);
  const page=await call('/api/wiki/generate',{title:'卫星测试终端频率与带宽',sourceIds:[source.id]});assert(page.citations.length);assert.equal(page.status,'draft');console.log('PASS 生成 Wiki，原文引用校验通过');
  const firstQuestion={role:'user',content:'卫星测试终端的工作频率是多少？'};
  const first=(await call('/api/wiki/chat',{messages:[firstQuestion]})).message;assert.match(normalize(first.content),/14GHz/i);assert(first.citations.length);assert.equal(first.citations[0].sourceId,source.id);console.log('PASS 第一轮问答：14 GHz，引用可追溯');
  const second=(await call('/api/wiki/chat',{messages:[firstQuestion,{role:'assistant',content:first.content},{role:'user',content:'它的带宽呢？'}]})).message;
  assert.match(normalize(second.content),/36MHz/i);assert(second.citations.length);assert.equal(second.citations[0].pageId,page.id);console.log('PASS 连续追问：36 MHz，专题与原文引用一致');
  const ragFirst=(await call('/api/rag/chat',{messages:[firstQuestion]})).message;
  assert.match(normalize(ragFirst.content),/14GHz/i);assert(ragFirst.citations.some(c=>c.sourceId===source.id));console.log('PASS RAG 检索回答与原文引用');
  const ragSecond=(await call('/api/rag/chat',{messages:[firstQuestion,{role:'assistant',content:ragFirst.content},{role:'user',content:'它的带宽呢？'}]})).message;
  assert.match(normalize(ragSecond.content),/36MHz/i);assert(ragSecond.citations.some(c=>c.sourceId===source.id));console.log('PASS RAG 连续追问与原文引用');
  assert.equal((await call('/api/wiki/snapshot')).pages.length,1);console.log('PASS 问答未新增专题');
  console.log('真实全流程检查通过；临时数据已隔离。');
} finally {await demo.close();}
