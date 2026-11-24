import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { authenticateRequest, authenticateToken, signWikiToken } from "../lib/wiki-auth";
import { WikiError } from "../lib/wiki-core";
import { withWikiRuntime } from "../lib/wiki-runtime";
import { wikiResponse, checkOrigin } from "../lib/wiki-http";
import { openWikiDatabase } from "./sqlite";
import { loadConfig } from "./config";

const config = loadConfig(), directory = dirname(fileURLToPath(import.meta.url));
const db = openWikiDatabase(join(config.dataDir,"wiki.sqlite"),join(directory,"migrations"));
const allowedOrigins = (process.env.WIKI_ALLOWED_ORIGINS||"").split(",").map(s=>s.trim()).filter(Boolean);
for(const origin of allowedOrigins) if(new URL(origin).origin!==origin || !/^https?:/.test(origin)) throw new Error("Allowed origins must be exact HTTP(S) origins, not paths or wildcards");
const port = Number(process.env.PORT||8787), host = process.env.HOST||"127.0.0.1";
const secureCookies = process.env.WIKI_SECURE_COOKIES==="true";
const loginAttempts = new Map<string,{count:number;until:number}>();
async function dispatch(request:Request, ip:string) {
  const url = new URL(request.url), path = url.pathname;
  if(path==="/healthz") return Response.json({ok:true,service:"radio-wiki",version:"2.0"});
  if(!path.startsWith("/api/wiki/")) return new Response("Not found",{status:404});
  checkOrigin(request,allowedOrigins);
  if(request.method==="OPTIONS") return new Response(null,{status:204});
  const route=path.slice("/api/wiki/".length).split("/").filter(Boolean).map(decodeURIComponent);
  if(route.join("/")==="auth/session") {
    if(request.method==="DELETE") return Response.json({ok:true},{headers:{"Set-Cookie":"wiki_session=; Path=/api/wiki; HttpOnly; SameSite=Lax; Max-Age=0"+(secureCookies?"; Secure":"")}});
    if(request.method==="POST") {
      const now=Date.now();for(const [key,v] of loginAttempts)if(v.until<now)loginAttempts.delete(key);
      const attempt=loginAttempts.get(ip)||{count:0,until:now+60000};attempt.count++;loginAttempts.set(ip,attempt);
      if(attempt.count>20)throw new WikiError("登录尝试过于频繁，请稍后重试。",429);
      if(!request.headers.get("content-type")?.includes("application/json"))throw new WikiError("请使用 JSON 请求。",415);
      const body=await request.json() as {token?:string};
      const identity=await authenticateToken(String(body.token||""),config);
      if(identity.role==="rag")throw new WikiError("RAG 服务令牌不可用于工作台登录。",403);
      const ttl=Math.min(28800,identity.exp?identity.exp-Math.floor(now/1000):28800);
      const token=await signWikiToken(identity,config.jwtSecret,ttl);
      return Response.json({user:identity},{headers:{"Set-Cookie":`wiki_session=${token}; Path=/api/wiki; HttpOnly; SameSite=Lax; Max-Age=${ttl}`+(secureCookies?"; Secure":"")}});
    }
  }
  const identity=await authenticateRequest(request,config);
  if(route.join("/")==="auth/me"&&request.method==="GET")return Response.json({user:identity});
  return withWikiRuntime({db,encryptionKey:config.encryptionKey,allowPrivateEndpoints:process.env.WIKI_ALLOW_LOCAL_UPSTREAM==="true"},()=>wikiResponse(request,route,identity,allowedOrigins));
}
const server=createServer(async(req,res)=>{
  let response:Response;
  try {
    const chunks:Buffer[]=[];let size=0;
    for await(const chunk of req){size+=chunk.length;if(size>2000000)throw new WikiError("请求超过2MB。",413);chunks.push(chunk);}
    const url=(process.env.WIKI_PUBLIC_ORIGIN||`http://${req.headers.host||"localhost"}`)+(req.url||"/");
    const request=new Request(url,{method:req.method,headers:req.headers as HeadersInit,...(chunks.length?{body:Buffer.concat(chunks)}:{})});
    response=await dispatch(request,req.socket.remoteAddress||"unknown");
  } catch(error) {
    const known=error instanceof WikiError;
    if(!known)console.error("Wiki server error",error instanceof Error?error.name:"UnknownError");
    response=Response.json({error:known?error.message:"服务请求失败。"},{status:known?error.status:500});
  }
  const origin=req.headers.origin;
  if(origin&&allowedOrigins.includes(origin)){
    response.headers.set("Access-Control-Allow-Origin",origin);response.headers.set("Vary","Origin");response.headers.set("Access-Control-Allow-Credentials","true");
    response.headers.set("Access-Control-Allow-Headers","Authorization, Content-Type");response.headers.set("Access-Control-Allow-Methods","GET, POST, PUT, DELETE, OPTIONS");
  }
  response.headers.set("Cache-Control","no-store");response.headers.set("X-Content-Type-Options","nosniff");
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
});
server.requestTimeout=70000;server.headersTimeout=10000;
server.listen(port,host,()=>console.log(`Radio Wiki ready: http://${host}:${port}\nLocal credentials file: ${config.file}\nNo ChatGPT account required. Keep the credentials file private.`));
for(const signal of ["SIGTERM","SIGINT"] as const)process.on(signal,()=>server.close(()=>{db.close();process.exit(0);}));
