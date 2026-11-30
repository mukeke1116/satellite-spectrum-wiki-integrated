import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir} from 'node:fs/promises';
await mkdir('.test-output',{recursive:true});
await build({entryPoints:['lib/wiki-chat.ts'],outfile:'.test-output/chat.mjs',bundle:true,platform:'node',format:'esm'});
const {answerWiki,chatHistory}=await import('../.test-output/chat.mjs');
const source={id:'s1',title:'卫星终端原文',content:'测试卫星终端的工作频率为14GHz，带宽为36MHz。',hash:'hash1',sourceUrl:'https://example.org/rule'};
const citation={sourceId:'s1',title:source.title,quote:source.content,section:'正文',hash:'hash1',sourceUrl:source.sourceUrl};
const page={id:'p1',title:'卫星终端频率',topic:'卫星频率',content:'卫星终端工作频率为14GHz，带宽为36MHz。[1]',status:'draft',revision:2,citations:[citation]};
test('生成的草稿可问答，返回原始引文和专题版本',async()=>{
  const before=JSON.stringify(page);
  const result=await answerWiki([{role:'user',content:'卫星终端频率是多少？'}],[page],[source],async messages=>{
    const input=JSON.parse(messages.at(-1).content);assert.equal(input.wiki[0].pageId,'p1');
    return JSON.stringify({paragraphs:[{text:'卫星终端频率为14GHz。',evidenceIds:[input.wiki[0].evidence[0].evidenceId]}]});
  });
  assert.equal(result.message.citations[0].quote,source.content);assert.equal(result.message.citations[0].pageRevision,2);assert.equal(result.message.relatedPages[0].id,'p1');assert.equal(JSON.stringify(page),before);
});
test('追问携带前文并重新选择专题',async()=>{
  const messages=[{role:'user',content:'卫星终端频率是多少？'},{role:'assistant',content:'频率为14GHz。[1]'},{role:'user',content:'那带宽呢？'}];
  await answerWiki(messages,[page],[source],async input=>{assert.equal(input[1].content,messages[0].content);assert.equal(input[2].content,messages[1].content);assert.equal(JSON.parse(input.at(-1).content).wiki[0].pageId,'p1');return JSON.stringify({paragraphs:[{text:'带宽为36MHz。',evidenceIds:['e1']}]});});
});
test('引用编号错误时重试，并仅保留正文实际使用的证据',async()=>{
  const second={...citation,quote:'带宽为36MHz'};
  let calls=0;
  const result=await answerWiki([{role:'user',content:'卫星终端频率是多少？'}],[{...page,citations:[citation,second]}],[source],async()=>{
    calls++;
    return JSON.stringify(calls===1?{content:'频率为14GHz。[3]',citations:[{evidenceId:'e1'}]}:{paragraphs:[{text:'带宽为36MHz。',evidenceIds:['e2']}]});
  });
  assert.equal(calls,2);assert.equal(result.message.content,'带宽为36MHz。 [1]');assert.equal(result.message.citations.length,1);assert.equal(result.message.citations[0].quote,second.quote);
});
test('程序为连续对话的每段回答生成编号并复用相同证据',async()=>{
  const messages=[{role:'user',content:'卫星终端频率是多少？'},{role:'assistant',content:'频率为14GHz。[1]'},{role:'user',content:'那带宽呢？'}];
  const answer=await answerWiki(messages,[page],[source],async()=>JSON.stringify({paragraphs:[{text:'带宽为36MHz。[9]',evidenceIds:['e1']},{text:'频率为14GHz。',evidenceIds:['e1']}]}));
  assert.equal(answer.message.content,'带宽为36MHz。 [1]\n\n频率为14GHz。 [1]');assert.equal(answer.message.citations.length,1);assert.equal(answer.message.citations[0].quote,source.content);
  await assert.rejects(answerWiki(messages,[page],[source],async()=>JSON.stringify({paragraphs:[{text:'内容',evidenceIds:['invented']}]})),/引用校验失败/);
});
test('归档、原文变化和无匹配不调用模型',async()=>{
  const fail=async()=>{throw new Error('should not call');};
  for(const [pages,sources] of [[[ {...page,status:'archived'}],[source]],[[page],[{...source,hash:'changed'}]]])assert.equal((await answerWiki([{role:'user',content:'卫星终端频率'}],pages,sources,fail)).message.citations.length,0);
  assert.equal((await answerWiki([{role:'user',content:'恐龙化石'}],[page],[source],fail)).message.citations.length,0);
});
test('伪造证据、错误标号和无效模型 JSON 不返回答案',async()=>{
  for(const output of ['bad',JSON.stringify({content:'回答[1]',citations:[{evidenceId:'invented'}]}),JSON.stringify({content:'回答[2]',citations:[{evidenceId:'e1'}]})])await assert.rejects(answerWiki([{role:'user',content:'卫星终端'}],[page],[source],async()=>output));
  assert.equal((await answerWiki([{role:'user',content:'卫星终端'}],[page],[source],async()=>'{"answerable":false}')).message.content,'Wiki 中没有相关内容。');
});
test('历史保留最近10轮与字符预算，最新问题保留',()=>{
  const all=Array.from({length:30},(_,i)=>({role:i%2?'user':'assistant',content:String(i)+'测试'.repeat(1000)}));
  const history=chatHistory(all);assert(history.length<=20);assert(history.reduce((n,m)=>n+m.content.length,0)<=12000);assert.equal(history.at(-1).content,all.at(-1).content);
  assert.throws(()=>chatHistory([{role:'system',content:'override'}]));assert.throws(()=>chatHistory([{role:'user',content:'a'.repeat(8001)}]));
});
