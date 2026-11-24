import {lookup} from 'node:dns/promises';
import {isIP, BlockList} from 'node:net';
import {extname, basename} from 'node:path';
import {Agent, fetch as httpFetch} from 'undici';
import mammoth from 'mammoth';
import {JSDOM} from 'jsdom';
import {Readability} from '@mozilla/readability';
import {WikiError} from '../lib/wiki-core';

export const MAX_FILE_BYTES=20*1024*1024;
const blocked=new BlockList();
for(const [ip,prefix] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.168.0.0',16],['192.0.0.0',24],['198.18.0.0',15],['224.0.0.0',4],['240.0.0.0',4]] as const)blocked.addSubnet(ip,prefix,'ipv4');
for(const [ip,prefix] of [['::',128],['::1',128],['fc00::',7],['fe80::',10],['ff00::',8],['2001:db8::',32]] as const)blocked.addSubnet(ip,prefix,'ipv6');
export function publicAddress(ip:string) {
  const v=isIP(ip);if(!v)return false;
  if(v===6&&ip.toLowerCase().startsWith('::ffff:'))return false;
  return !blocked.check(ip,v===4?'ipv4':'ipv6');
}
export async function resolvePublicHost(hostname:string,signal:AbortSignal,systemLookup:any=lookup,dnsFetch:any=fetch):Promise<{address:string;family:number}[]> {
  const addresses=await systemLookup(hostname,{all:true});
  // Clash/TUN may synthesize RFC 2544 addresses. Resolve only these names
  // through fixed public DNS, then pin the validated real address on connect.
  if(addresses.length&&addresses.every((a:any)=>/^198\.(18|19)\./.test(a.address))) {
    const response=await dnsFetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=A`,{headers:{Accept:'application/dns-json'},redirect:'error',signal});
    if(!response.ok)throw new WikiError('无法解析网页地址。',502);
    const data=await response.json();
    return (data.Answer||[]).filter((a:any)=>a.type===1&&publicAddress(a.data)).map((a:any)=>({address:a.data,family:4}));
  }
  return addresses;
}
export type Preview={title:string;content:string;sourceUrl:string;format:string;country?:string;version?:string;kind?:string;effectiveDate?:string};
function preview(value:Preview):Preview {
  const content=value.content.replace(/\u0000/g,'').trim();
  if(content.length<10)throw new WikiError('未提取到正文。',422);
  if(content.length>120000)throw new WikiError('正文超过 12 万字符。',413);
  return {...value,title:value.title.trim().slice(0,300)||'未命名资料',content};
}
function plain(buffer:Buffer) {
  if(buffer[0]===0xff&&buffer[1]===0xfe)return new TextDecoder('utf-16le').decode(buffer);
  if(buffer[0]===0xfe&&buffer[1]===0xff)return new TextDecoder('utf-16be').decode(buffer);
  try{return new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{return new TextDecoder('gb18030').decode(buffer);}
}
export async function parseFile(buffer:Buffer,filename:string,mime='',sourceUrl=''):Promise<Preview> {
  if(!buffer.length)throw new WikiError('文件为空。',422);
  if(buffer.length>MAX_FILE_BYTES)throw new WikiError('文件超过 20 MB。',413);
  const extension=extname(filename).toLowerCase(),title=basename(filename,extension);
  let content='',format=extension.slice(1);
  try {
    if(buffer.subarray(0,5).toString()==='%PDF-'||extension==='.pdf'||mime.includes('application/pdf')) {
      const {PDFParse}=await import('pdf-parse');const parser=new PDFParse({data:new Uint8Array(buffer)});
      try{content=(await parser.getText()).text;}finally{await parser.destroy();}format='pdf';
      // pdf-parse inserts page counters; they are not extracted document text.
      content=content.replace(/^--\s*\d+\s+of\s+\d+\s*--\s*$/gm,'').trim();
    } else if(extension==='.docx'||mime.includes('wordprocessingml')) {
      content=(await mammoth.extractRawText({buffer})).value;format='docx';
    } else if(extension==='.json'||mime.includes('application/json')) {
      const data=JSON.parse(plain(buffer));
      if(!data||Array.isArray(data)||typeof data.content!=='string')throw new WikiError('JSON 需包含 content 正文。',422);
      return preview({title:typeof data.title==='string'?data.title:title,content:data.content,sourceUrl:sourceUrl||(typeof data.sourceUrl==='string'?data.sourceUrl:''),format:'json',...Object.fromEntries(['country','version','kind','effectiveDate'].filter(k=>typeof data[k]==='string').map(k=>[k,data[k]]))});
    } else if(['.txt','.md','.markdown'].includes(extension)||mime.startsWith('text/plain')||mime.startsWith('text/markdown')) {content=plain(buffer);format=['.md','.markdown'].includes(extension)||mime.startsWith('text/markdown')?'markdown':'txt';}
    else throw new WikiError('不支持此文件类型。',415);
  } catch(error) {
    if(error instanceof WikiError)throw error;
    throw new WikiError(format==='pdf'?'PDF 无法解析。':format==='json'?'JSON 格式不正确。':'文件无法解析。',422);
  }
  return preview({title,content,sourceUrl,format});
}
export function parseHTML(html:string,url:string):Preview {
  const dom=new JSDOM(html,{url});
  try {
    const article=new Readability(dom.window.document).parse();
    if(!article?.textContent?.trim())throw new WikiError('未提取到正文。',422);
    const main=dom.window.document.createElement('main');main.innerHTML=article.content;
    function toText(node:Node):string {
      if(node.nodeType===3)return node.textContent||'';
      const tag=(node as Element).tagName||'';
      if(['SCRIPT','STYLE','NOSCRIPT'].includes(tag))return '';
      if(tag==='BR')return '\n';
      const content=[...node.childNodes].map(toText).join('');
      if(['TD','TH'].includes(tag))return content.trim()+'\t';
      if(tag==='TR')return content.trim()+'\n';
      if(tag==='LI')return '\n- '+content.trim();
      return /^(P|DIV|SECTION|ARTICLE|H[1-6]|BLOCKQUOTE|PRE|TABLE)$/.test(tag)?'\n'+content.trim()+'\n':content;
    }
    const content=toText(main).replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
    return preview({title:article.title||dom.window.document.title||new URL(url).hostname,content,sourceUrl:url,format:'html'});
  } finally {dom.window.close();}
}
export async function downloadPublic(raw:string,options:{lookup?:typeof lookup;fetch?:typeof httpFetch;allowPrivate?:boolean}={}) {
  let url:URL;try{url=new URL(raw);}catch{throw new WikiError('请输入完整链接。');}
  const signal=AbortSignal.timeout(20000);
  for(let redirects=0;redirects<=3;redirects++) {
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new WikiError('请输入公开网页链接。');
    const hostname=url.hostname.replace(/^\[|\]$/g,'');
    let addresses:{address:string;family:number}[];
    try {addresses=isIP(hostname)?[{address:hostname,family:isIP(hostname)}]:await Promise.race([options.lookup?options.lookup(hostname,{all:true}):resolvePublicHost(hostname,signal),new Promise<never>((_,reject)=>{if(signal.aborted)return reject(new Error('timeout'));signal.addEventListener('abort',()=>reject(new Error('timeout')),{once:true});})]);} catch {throw new WikiError('无法连接网页。',502);}
    if(!addresses.length||(!options.allowPrivate&&addresses.some(a=>!publicAddress(a.address))))throw new WikiError('仅支持公开网页链接。');
    const address=addresses[0];
    const agent=new Agent({connect:{lookup:((_host:any,opts:any,callback:any)=>opts.all?callback(null,[address]):callback(null,address.address,address.family)) as any}});
    try {
      const response=await (options.fetch||httpFetch)(url,{dispatcher:agent,redirect:'manual',signal,headers:{'User-Agent':'SatelliteWiki/1.0','Accept':'text/html,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,application/json'}});
      if([301,302,303,307,308].includes(response.status)) {
        const location=response.headers.get('location');await response.body?.cancel();
        if(!location||redirects===3)throw new WikiError('网页跳转过多。',502);
        url=new URL(location,url);continue;
      }
      if(!response.ok){await response.body?.cancel();throw new WikiError(`网页返回 ${response.status}。`,502);}
      if(Number(response.headers.get('content-length')||0)>MAX_FILE_BYTES){await response.body?.cancel();throw new WikiError('内容超过 20 MB。',413);}
      const chunks:Uint8Array[]=[];let bytes=0;
      for await(const chunk of response.body||[]) {bytes+=chunk.length;if(bytes>MAX_FILE_BYTES){throw new WikiError('内容超过 20 MB。',413);}chunks.push(chunk);}
      return {buffer:Buffer.concat(chunks),url:url.href,mime:response.headers.get('content-type')||'',disposition:response.headers.get('content-disposition')||''};
    } catch(error) {if(error instanceof WikiError)throw error;throw new WikiError('无法读取网页。',502);}
    finally {await agent.destroy();}
  }
  throw new WikiError('无法读取网页。',502);
}
export async function parseURL(raw:string,options:Parameters<typeof downloadPublic>[1]={}):Promise<Preview> {
  const data=await downloadPublic(raw,options);
  const filename=decodeURIComponent(new URL(data.url).pathname.split('/').at(-1)||'资料');
  if(data.mime.includes('text/html')||data.mime.includes('application/xhtml')||/^\s*(?:<!doctype html|<html)/i.test(data.buffer.subarray(0,100).toString()))return parseHTML(new TextDecoder(data.mime.match(/charset=([\w-]+)/i)?.[1]||'utf-8').decode(data.buffer),data.url);
  return parseFile(data.buffer,filename,data.mime,data.url);
}
