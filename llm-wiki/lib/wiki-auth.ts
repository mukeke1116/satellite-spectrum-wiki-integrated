import { WikiError } from "./wiki-core";

export type WikiRole = "admin" | "reviewer" | "editor" | "viewer" | "rag";
export type WikiIdentity = { sub: string; name: string; role: WikiRole; exp?: number };
export type AuthConfig = { jwtSecret: string; adminToken: string; ragToken: string };
const roles: WikiRole[] = ["admin", "reviewer", "editor", "viewer", "rag"];
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const decode = (value: string) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const json = (value: unknown) => encode(new TextEncoder().encode(JSON.stringify(value)));
async function key(secret: string, usage: KeyUsage[]) {
  if (secret.length < 32) throw new Error("WIKI_JWT_SECRET must contain at least 32 characters");
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, usage);
}
async function equal(a: string, b: string) {
  const digest = async (v: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return !!b && diff === 0;
}
export async function signWikiToken(identity: WikiIdentity, secret: string, ttl = 900) {
  const now = Math.floor(Date.now() / 1000);
  const payload = json({ sub: identity.sub, name: identity.name, role: identity.role, aud: "radio-wiki", iat: now, exp: now + Math.min(28800, Math.max(1, ttl)) });
  const input = json({ alg: "HS256", typ: "JWT" }) + "." + payload;
  return input + "." + encode(new Uint8Array(await crypto.subtle.sign("HMAC", await key(secret, ["sign"]), new TextEncoder().encode(input))));
}
export async function verifyWikiToken(token: string, secret: string): Promise<WikiIdentity> {
  try {
    const parts = token.split("."); if (parts.length !== 3 || token.length > 8192) throw 0;
    const header = JSON.parse(new TextDecoder().decode(decode(parts[0])));
    if (header.alg !== "HS256" || header.typ !== "JWT") throw 0;
    if (!await crypto.subtle.verify("HMAC", await key(secret, ["verify"]), decode(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]))) throw 0;
    const p = JSON.parse(new TextDecoder().decode(decode(parts[1]))), now = Math.floor(Date.now() / 1000);
    if (p.aud !== "radio-wiki" || typeof p.sub !== "string" || !p.sub || p.sub.length > 200 || !roles.includes(p.role) || !Number.isFinite(p.exp) || p.exp <= now || !Number.isFinite(p.iat) || p.iat > now + 30 || p.exp - p.iat > 28800) throw 0;
    return { sub: p.sub, name: typeof p.name === "string" ? p.name.slice(0,100) : p.sub, role: p.role, exp: p.exp };
  } catch { throw new WikiError("登录凭证无效或已过期。", 401); }
}
export async function authenticateToken(token: string, config: AuthConfig): Promise<WikiIdentity> {
  if (await equal(token, config.adminToken)) return { sub: "local-admin", name: "团队管理员", role: "admin" };
  if (await equal(token, config.ragToken)) return { sub: "rag-service", name: "RAG 服务", role: "rag" };
  return verifyWikiToken(token, config.jwtSecret);
}
export async function authenticateRequest(request: Request, config: AuthConfig) {
  const auth = request.headers.get("authorization");
  let token = auth?.match(/^Bearer (.+)$/i)?.[1];
  if (auth && !token) throw new WikiError("请使用 Bearer 鉴权。", 401);
  if (!token) token = request.headers.get("cookie")?.split(";").map(v => v.trim()).find(v => v.startsWith("wiki_session="))?.slice(13);
  if (!token) throw new WikiError("请先登录 Wiki 工作台。", 401);
  return authenticateToken(token, config);
}
export function authorize(identity: WikiIdentity, method: string, path: string[]) {
  const route = path.join("/");
  if (path[0] === "knowledge" && method === "GET") return;
  if (identity.role === "rag") throw new WikiError("RAG 令牌仅可读取已审核知识及变更记录。", 403);
  if (method === "GET") return;
  if (identity.role === "viewer") throw new WikiError("当前账号为只读权限。", 403);
  if (["settings", "model/test", "backend/test", "bootstrap"].includes(route) && identity.role !== "admin") throw new WikiError("此操作需要管理员权限。", 403);
}
export function requireReviewer(identity: WikiIdentity) {
  if (!["admin", "reviewer"].includes(identity.role)) throw new WikiError("核验资料或发布专题需要审核员权限。", 403);
}
