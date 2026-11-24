import { WikiError } from "./wiki-core";
import { authorize, type WikiIdentity } from "./wiki-auth";
import { handleWiki } from "./wiki-service";

export function checkOrigin(request: Request, allowedOrigins: string[] = []) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin && !allowedOrigins.includes(origin)) throw new WikiError("请求来源未被允许，请配置 WIKI_ALLOWED_ORIGINS。", 403);
}
export async function wikiResponse(request: Request, path: string[], identity: WikiIdentity, allowedOrigins: string[] = []) {
  try {
    if (request.method !== "GET") checkOrigin(request, allowedOrigins);
    authorize(identity, request.method, path);
    const data = await handleWiki(request, path, identity.name, identity);
    return Response.json(data, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    if (error instanceof WikiError) return Response.json({ error: error.message }, { status: error.status });
    console.error("Wiki request failed", error instanceof Error ? error.name : "UnknownError");
    return Response.json({ error: "服务暂时不可用，请检查数据库迁移和服务端配置。" }, { status: 500 });
  }
}
