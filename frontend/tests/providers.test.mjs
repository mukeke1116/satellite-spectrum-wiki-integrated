import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {startDemo,request} from './helpers.mjs';

const profiles=[
  {provider:'deepseek',prefix:'DEEPSEEK',model:'deepseek-flash',thinking:true},
  {provider:'kimi',prefix:'KIMI',model:'kimi-k3.1-pro',thinking:false},
  {provider:'openai',prefix:'OPENAI',model:'gpt-5.4-mini',thinking:false}
];

for(const profile of profiles)test(`${profile.provider} 连接、Wiki 和 RAG 使用同一模型并保留引用`,async t=>{
  const calls=[],key=`test-${profile.provider}-key`;
  const model=createServer(async(req,res)=>{
    try {
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const payload=JSON.parse(Buffer.concat(chunks).toString());
      calls.push({path:req.url,authorization:req.headers.authorization,payload});
      const prompt=payload.messages[0].content;
      let answer;
      if(payload.messages.length===1)answer='OK';
      else if(prompt.includes('Wiki 编辑')) {
        const {sources}=JSON.parse(payload.messages.at(-1).content);
        const invalid=profile.provider==='deepseek'&&calls.filter(c=>c.payload.messages[0].content.includes('Wiki 编辑')).length===1;
        answer=JSON.stringify({paragraphs:[{text:'卫星频率许可有效期为五年，期满后可以申请续期。申请时还需要提交规定的材料。',passageId:invalid?'missing':sources[0].passages[0].id}]});
      } else {
        const context=JSON.parse(payload.messages.at(-1).content);
        const item=(context.wiki||context.retrieved)[0];
        answer=JSON.stringify(context.wiki?{paragraphs:[{text:'卫星频率许可有效期为五年。',evidenceIds:[item.evidence[0].evidenceId]}]}:{content:'卫星频率许可有效期为五年。[1]',citations:[{evidenceId:item.evidence[0].evidenceId}]});
      }
      res.writeHead(200,{'Content-Type':'application/json'});
      res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:answer}}]}));
    } catch(error) {res.writeHead(500);res.end(JSON.stringify({error:String(error)}));}
  });
  await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>model.close(resolve)));
  const demo=await startDemo({SATELLITE_MODEL_PROVIDER:profile.provider,[`${profile.prefix}_API_KEY`]:key,
    [`${profile.prefix}_BASE_URL`]:`http://127.0.0.1:${model.address().port}/v1`,[`${profile.prefix}_MODEL`]:profile.model,WIKI_ALLOW_LOCAL_UPSTREAM:'true'});
  t.after(demo.close);
  const snapshot=await request(demo.base,'/api/wiki/snapshot');
  assert.equal(snapshot.data.settings.model.provider,profile.provider);
  assert.equal(snapshot.data.settings.model.keyConfigured,true);
  assert.ok(!JSON.stringify(snapshot.data).includes(key));
  assert.equal((await request(demo.base,'/api/wiki/model/test',{})).status,200);
  const source=await request(demo.base,'/api/wiki/documents',{title:'卫星许可',content:'第一条：卫星频率许可有效期为五年，期满后可以申请续期。申请人应当提交规定的材料。'});
  assert.equal(source.status,200);
  const page=await request(demo.base,'/api/wiki/generate',{title:'卫星频率许可',sourceIds:[source.data.id]});
  assert.equal(page.status,200,JSON.stringify(page.data));
  for(const mode of ['wiki','rag']) {
    const messages=[{role:'user',content:'卫星频率许可有效期多久？'}];
    const first=await request(demo.base,`/api/${mode}/chat`,{messages});
    assert.equal(first.status,200,JSON.stringify(first.data));
    assert.equal(first.data.message.citations[0].sourceId,source.data.id);
    messages.push({role:'assistant',content:first.data.message.content},{role:'user',content:'期满后呢？'});
    const followup=await request(demo.base,`/api/${mode}/chat`,{messages});
    assert.equal(followup.status,200,JSON.stringify(followup.data));
    assert.equal(followup.data.message.citations[0].sourceId,source.data.id);
  }
  assert.equal(calls.length,profile.provider==='deepseek'?7:6);
  for(const call of calls) {
    assert.equal(call.path,'/v1/chat/completions');assert.equal(call.authorization,`Bearer ${key}`);
    assert.equal(call.payload.model,profile.model);
    assert.equal(call.payload.thinking?.type,profile.thinking?'disabled':undefined);
    assert.equal('temperature' in call.payload,false);
    assert.equal('max_completion_tokens' in call.payload,profile.provider==='openai'||profile.provider==='kimi');
    assert.equal('max_tokens' in call.payload,profile.provider==='deepseek');
    assert.equal(call.payload.reasoning_effort,profile.provider==='kimi'?'low':undefined);
  }
  if(profile.provider==='kimi') {
    const followups=calls.filter(call=>{
      try{return Array.isArray(JSON.parse(call.payload.messages.at(-1).content).history);}catch{return false;}
    });
    assert.equal(followups.length,2);
    for(const call of followups) {
      const history=JSON.parse(call.payload.messages.at(-1).content).history;
      assert.equal(history.at(-1).role,'assistant');
      assert.ok(call.payload.messages.every(message=>message.role!=='assistant'));
    }
  } else assert.equal(calls.filter(call=>call.payload.messages.some(message=>message.role==='assistant')).length,2);
});
