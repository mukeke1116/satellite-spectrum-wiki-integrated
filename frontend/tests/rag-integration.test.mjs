import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {startDemo,request} from './helpers.mjs';

test('导入资料后构建 Wiki，RAG 使用同一资料、引用和连续对话，并在修改后刷新',async t=>{
  const calls=[];
  const model=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const payload=JSON.parse(Buffer.concat(chunks).toString());calls.push(payload);
    const prompt=payload.messages[0].content;
    let answer;
    if(prompt.includes('Wiki 编辑')) {
      const {sources}=JSON.parse(payload.messages.at(-1).content);
      answer={content:'卫星频率许可有效期为五年，期满后可以申请续期。申请时还需要提交规定的材料。[1]',citations:[{sourceId:sources[0].sourceId,quote:'卫星频率许可有效期为五年，期满后可以申请续期。',section:'第一条'}]};
    } else {
      const {retrieved}=JSON.parse(payload.messages.at(-1).content);
      answer={content:'卫星频率许可有效期为五年。[1]',citations:[{evidenceId:retrieved[0].evidence[0].evidenceId}]};
    }
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(answer)}}]}));
  });
  await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>model.close(resolve)));
  const demo=await startDemo({DEEPSEEK_API_KEY:'test-key',DEEPSEEK_BASE_URL:`http://127.0.0.1:${model.address().port}`,DEEPSEEK_MODEL:'test-model',WIKI_ALLOW_LOCAL_UPSTREAM:'true'});
  t.after(demo.close);
  const original='第一条：卫星频率许可有效期为五年，期满后可以申请续期。申请人应当提交规定的材料。';
  const source=await request(demo.base,'/api/wiki/documents',{title:'卫星许可',content:original,sourceUrl:'https://example.org/rule'});
  assert.equal(source.status,200);
  const page=await request(demo.base,'/api/wiki/generate',{title:'卫星频率许可',sourceIds:[source.data.id]});
  assert.equal(page.status,200,JSON.stringify(page.data));assert.equal(page.data.status,'draft');
  const messages=[{role:'user',content:'卫星频率许可有效期多久？'}];
  const answer=await request(demo.base,'/api/rag/chat',{messages});
  assert.equal(answer.status,200);assert.match(answer.data.message.content,/五年/);
  assert.equal(answer.data.message.citations[0].sourceId,source.data.id);
  assert.equal(answer.data.message.citations[0].sourceUrl,'https://example.org/rule');
  messages.push({role:'assistant',content:answer.data.message.content},{role:'user',content:'期满后呢？'});
  const followup=await request(demo.base,'/api/rag/chat',{messages});
  assert.equal(followup.status,200);assert.ok(calls.at(-1).messages.some(message=>message.role==='assistant'));
  const updated='第一条：卫星频率许可有效期调整为七年，期满后可以申请续期。申请人应当提交规定的材料。';
  assert.equal((await request(demo.base,'/api/wiki/documents',{id:source.data.id,title:'卫星许可',content:updated,sourceUrl:'https://example.org/rule'})).status,200);
  const retrieval=await request(demo.base,'/api/rag/retrieve',{query:'卫星频率许可有效期七年'});
  assert.equal(retrieval.status,200);assert.ok(retrieval.data.results.some(result=>result.content.includes('七年')));
  assert.ok(retrieval.data.results.every(result=>!result.content.includes('五年')));
});
