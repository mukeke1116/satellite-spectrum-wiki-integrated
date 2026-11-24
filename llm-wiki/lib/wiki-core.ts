import type { Citation, Doc, WikiPage, Settings } from "./wiki-types";

export class WikiError extends Error {
  constructor(public message: string, public status = 400) { super(message); }
}
export function text(value: unknown, max = 200000) { return typeof value === "string" ? value.trim().slice(0,max) : ""; }
export function getPath(data: unknown, path: string): unknown {
  if (!path) return data;
  return path.split(".").reduce<unknown>((obj,key) => obj && typeof obj === "object" ? (obj as Record<string,unknown>)[key] : undefined,data);
}
export async function hash(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), x=>x.toString(16).padStart(2,"0")).join("");
}
export function safeLink(value: string) {
  try { const u=new URL(value); return ["https:","http:"].includes(u.protocol) && !u.username && !u.password ? u.href : ""; } catch { return ""; }
}
export function endpoint(raw: string, local = false) {
  let u: URL;
  try {u=new URL(raw);} catch {throw new WikiError("请填写完整的 API 地址。");}
  if(u.username||u.password||u.hash) throw new WikiError("API 地址不能包含账号、密码或片段。");
  const h=u.hostname.toLowerCase().replace(/^\[|\]$/g,"");
  const privateHost = /^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h==="::1" || h.endsWith(".local") || /^(fc|fd)[0-9a-f:]+$/.test(h);
  if(privateHost && !local) throw new WikiError("云端连接需要可访问的 HTTPS 接口，不能连接本机或内网地址。团队内网部署时请按文档配置。");
  if(u.protocol!=="https:" && !(local&&u.protocol==="http:"&&privateHost)) throw new WikiError("请使用 HTTPS API 地址。");
  return u;
}
const normalize=(s:string)=>s.replace(/\s+/g," ").trim();
export function validateCitations(raw: unknown, docs: Doc[]): Citation[] {
  if(!Array.isArray(raw)||raw.length===0||raw.length>24) throw new WikiError("模型未返回有效引用。草稿未保存，请调整提示词或选择包含正文的资料。",422);
  return raw.map((c:Record<string,unknown>)=>{
    const doc=docs.find(d=>d.id===c.sourceId);
    const quote=text(c.quote,1600);
    if(!doc || quote.length<10 || !normalize(doc.content).includes(normalize(quote))) throw new WikiError("引用校验未通过：引文必须能在所选资料中找到。草稿未保存。",422);
    return {sourceId:doc.id,title:doc.title,quote,section:text(c.section,160),hash:doc.hash,sourceUrl:doc.sourceUrl};
  });
}
export function checkMarkers(content:string,citations:Citation[]) {
  const marks=[...content.matchAll(/\[(\d+)\]/g)].map(m=>Number(m[1]));
  if(!marks.length || marks.some(n=>n<1||n>citations.length) || citations.some((_,i)=>!marks.includes(i+1))) throw new WikiError("正文的引用编号与证据列表不一致。请在相关段落使用 [1]、[2] 等编号。",422);
}
export function decorate(page:WikiPage,docs:Doc[]):WikiPage {
  const staleSources=page.citations.filter(c=>!docs.some(d=>d.id===c.sourceId&&d.hash===c.hash)).map(c=>c.title);
  return {...page,stale:!!staleSources.length,staleSources};
}
export function canPublish(page:WikiPage,docs:Doc[]) {
  if(page.demo) throw new WikiError("示例页面仅供体验。请使用真实资料创建专题后审核。");
  if(page.citations.some(c=>docs.some(d=>d.id===c.sourceId&&d.origin==="demo"))) throw new WikiError("演示资料不能作为正式审核的原文依据。");
  if(!page.citations.length) throw new WikiError("请先添加至少一条原文引用。");
  checkMarkers(page.content,page.citations);
  if(decorate(page,docs).stale) throw new WikiError("引用资料已更新或缺失，请更新引文后重新审核。");
  if(page.citations.some(c=>!docs.some(d=>d.id===c.sourceId&&d.reviewStatus==="verified"))) throw new WikiError("请先在资料库确认引用资料的来源与版本。");
}
export function mapRemote(payload: unknown, settings: Settings["backend"]) {
  const rows=getPath(payload,settings.arrayPath);
  if(!Array.isArray(rows)) throw new WikiError("没有找到资料数组，请检查「数组路径」与接口返回结构。");
  if(rows.length>200) throw new WikiError("当前接口返回超过200份资料，请缩小范围或使用后端聚合筛选接口。");
  const mapped=rows.map((row:unknown)=>Object.fromEntries(Object.entries(settings.fields).map(([k,path])=>[k,text(getPath(row,path))])));
  const ids=new Set<string>();
  for(const row of mapped){
    if(!row.id || !row.title || !row.content) throw new WikiError("资料缺少 id、title 或 content 正文。同步未执行，请检查字段映射。");
    if(row.id.length>160)throw new WikiError("外部资料 ID 不能超过160字符，请由后端提供稳定短 ID。");
    if(row.content.length<10||row.content.length>120000)throw new WikiError("资料正文长度必须为10至12万字符，请检查正文映射或拆分资料。");
    if(row.sourceUrl&&!safeLink(row.sourceUrl))throw new WikiError("资料包含无效原文链接，同步未执行。");
    if(ids.has(row.id)) throw new WikiError("接口返回重复资料ID，同步未执行。");
    ids.add(row.id);
  }
  return mapped;
}
export function parseModel(content: string, docs:Doc[]) {
  let raw;
  try {raw=JSON.parse(content.trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,""));} catch {throw new WikiError("模型未返回可解析的 JSON，请换用支持 JSON 输出的模型后重试。",422);}
  const body=text(raw.content,100000);
  if(body.length<30) throw new WikiError("模型返回的正文过短，草稿未保存。",422);
  const citations=validateCitations(raw.citations,docs);
  checkMarkers(body,citations);
  return {content:body,citations};
}
