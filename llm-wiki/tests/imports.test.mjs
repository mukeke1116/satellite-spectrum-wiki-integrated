import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {parseFile,parseHTML,parseURL,downloadPublic,resolvePublicHost,publicAddress,MAX_FILE_BYTES} from '../dist/imports.mjs';

const text='卫星频率测试资料。终端工作频率为 14 GHz，带宽为 36 MHz。';
const html=`<!doctype html><html><head><title>卫星频率资料</title></head><body><nav>导航内容</nav><article><h1>卫星频率资料</h1><p>${text.repeat(15)}</p><script>throw new Error('must not run')</script></article></body></html>`;
test('TXT、Markdown、JSON 和 UTF-16 文本解析',async()=>{
  assert.equal((await parseFile(Buffer.from(text),'资料.txt')).content,text);
  assert.equal((await parseFile(Buffer.from('# 频率\n\n'+text),'资料.md')).format,'markdown');
  const json=await parseFile(Buffer.from(JSON.stringify({title:'专题资料',content:text,country:'中国',sourceUrl:'https://example.org/source'})),'资料.json');
  assert.equal(json.title,'专题资料');assert.equal(json.country,'中国');assert.equal(json.sourceUrl,'https://example.org/source');
  const utf16=Buffer.concat([Buffer.from([255,254]),Buffer.from(text,'utf16le')]);assert.equal((await parseFile(utf16,'资料.txt')).content,text);
});
test('真实 PDF 和 DOCX 提取正文',async()=>{
  const pdf=await parseFile(await readFile(new URL('./fixtures/satellite.pdf',import.meta.url)),'satellite.pdf');
  assert.match(pdf.content,/14 GHz/);assert.match(pdf.content,/36 MHz/);
  const docx=await parseFile(await readFile(new URL('./fixtures/satellite.docx',import.meta.url)),'satellite.docx');assert.equal(docx.content,text);
});
test('空正文、错误格式和超限不产生预览',async()=>{
  await assert.rejects(parseFile(Buffer.alloc(0),'empty.txt'),/文件为空/);
  await assert.rejects(parseFile(Buffer.from('bad pdf'),'bad.pdf'),/PDF 无法解析/);
  await assert.rejects(parseFile(Buffer.from('{bad'),'bad.json'),/JSON 格式/);
  await assert.rejects(parseFile(Buffer.from('{}'),'bad.json'),/content/);
  await assert.rejects(parseFile(Buffer.from(text),'bad.doc'),/不支持/);
  await assert.rejects(parseFile(Buffer.alloc(MAX_FILE_BYTES+1),'large.txt'),/20 MB/);
  await assert.rejects(parseFile(Buffer.from('a'.repeat(120001)),'long.txt'),/12 万/);
});
test('网页保留标题、正文、最终来源，不执行脚本',()=>{
  const result=parseHTML(html,'https://example.org/article');assert.match(result.title,/卫星频率/);assert.match(result.content,/14 GHz/);assert.equal(result.sourceUrl,'https://example.org/article');assert(!result.content.includes('must not run'));
  assert.throws(()=>parseHTML('<html><body></body></html>','https://example.org'),/未提取/);
  const table=parseHTML(html.replace('</article>','<table><tr><th>参数</th><th>数值</th></tr><tr><td>频率</td><td>14 GHz</td></tr></table></article>'),'https://example.org/table');
  assert.match(table.content,/频率\t14 GHz/);
});
test('仅允许公开地址，每次跳转重新检查地址',async()=>{
  for(const ip of ['127.0.0.1','10.1.1.1','192.168.1.1','169.254.169.254','::1','fd00::1','::ffff:127.0.0.1'])assert.equal(publicAddress(ip),false,ip);
  assert(publicAddress('8.8.8.8'));assert(publicAddress('2606:4700:4700::1111'));
  await assert.rejects(downloadPublic('file:///etc/passwd'),/公开网页/);
  await assert.rejects(downloadPublic('http://127.0.0.1/test'),/公开网页/);
  let calls=0;
  await assert.rejects(downloadPublic('https://public.example',{lookup:async()=>[{address:'8.8.8.8',family:4}],fetch:async()=>{calls++;return new Response(null,{status:302,headers:{location:'http://127.0.0.1/private'}});}}),/公开网页/);
  assert.equal(calls,1);
});
test('Fake-IP DNS 使用真实公开地址，不放行内部解析结果',async()=>{
  const result=await resolvePublicHost('www.example.org',AbortSignal.timeout(1000),async()=>[{address:'198.18.0.1',family:4}],async url=>{assert.equal(new URL(url).hostname,'cloudflare-dns.com');return Response.json({Answer:[{type:1,data:'8.8.8.8'},{type:1,data:'127.0.0.1'}]});});
  assert.deepEqual(result,[{address:'8.8.8.8',family:4}]);
  const internal=await resolvePublicHost('internal.example.org',AbortSignal.timeout(1000),async()=>[{address:'10.0.0.1',family:4}],async()=>{throw new Error('should not query');});
  assert.equal(publicAddress(internal[0].address),false);
});
test('HTTP 单页、跳转和 PDF/DOCX 直链使用实际下载链路',async t=>{
  const server=createServer(async(req,res)=>{
    if(req.url==='/redirect'){res.writeHead(302,{Location:'/article'});return res.end();}
    if(req.url==='/article'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html);}
    if(req.url==='/satellite.pdf'){res.setHeader('Content-Type','application/pdf');return res.end(await readFile(new URL('./fixtures/satellite.pdf',import.meta.url)));}
    if(req.url==='/satellite.docx'){res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.wordprocessingml.document');return res.end(await readFile(new URL('./fixtures/satellite.docx',import.meta.url)));}
    res.writeHead(404);res.end();
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base=`http://127.0.0.1:${server.address().port}`;
  const page=await parseURL(base+'/redirect',{allowPrivate:true});assert.equal(page.sourceUrl,base+'/article');assert.match(page.content,/14 GHz/);
  assert.match((await parseURL(base+'/satellite.pdf',{allowPrivate:true})).content,/14 GHz/);
  assert.match((await parseURL(base+'/satellite.docx',{allowPrivate:true})).content,/14 GHz/);
  await assert.rejects(parseURL(base+'/missing',{allowPrivate:true}),/404/);
});
