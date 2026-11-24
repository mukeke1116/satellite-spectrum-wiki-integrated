import { canPublish, hash, WikiError } from "./wiki-core";
import { wikiRuntime } from "./wiki-runtime";
import type { Doc, WikiPage } from "./wiki-types";

export type KnowledgeRecord = {
  id: string; page_id: string; title: string; content: string; country: string; topic: string;
  revision: number; updated_at: string; content_hash: string;
  citations: { document_id: string; wiki_source_id: string; source_namespace: string; title: string; version: string; source_hash: string; quote: string; section: string; source_url: string }[];
};
async function dataset() {
  const db = wikiRuntime().db;
  const [p, d] = await Promise.all([
    db.prepare("SELECT payload FROM wiki_pages ORDER BY id").all<{payload:string}>(),
    db.prepare("SELECT payload FROM wiki_documents").all<{payload:string}>()
  ]);
  return { pages: p.results.map(r => JSON.parse(r.payload) as WikiPage), docs: d.results.map(r => JSON.parse(r.payload) as Doc) };
}
function eligible(page: WikiPage, docs: Doc[], country: string) {
  if (page.status !== "published" || (country && page.country !== country)) return false;
  try { canPublish(page, docs); return true; } catch { return false; }
}
async function record(page: WikiPage, docs: Doc[]): Promise<KnowledgeRecord> {
  const citations = page.citations.map(c => {
    const d = docs.find(d => d.id === c.sourceId)!;
    return { document_id: d.externalId || d.id, wiki_source_id: d.id, source_namespace: d.sourceNamespace || "legacy", title: c.title, version: d.version, source_hash: c.hash, quote: c.quote, section: c.section, source_url: c.sourceUrl };
  });
  const output = { id: "wiki:" + page.id, page_id: page.id, title: page.title, content: page.content, country: page.country, topic: page.topic, revision: page.revision, updated_at: page.updatedAt, citations };
  return { ...output, content_hash: await hash(JSON.stringify(output)) };
}
const cursorEncode = (v: unknown) => btoa(unescape(encodeURIComponent(JSON.stringify(v))));
const cursorDecode = (v: string) => { try { return JSON.parse(decodeURIComponent(escape(atob(v)))); } catch { throw new WikiError("分页 cursor 无效。"); } };
export async function knowledgeRequest(url: URL, path: string[]) {
  const db = wikiRuntime().db, country = (url.searchParams.get("country") || "").slice(0,60);
  const requested = Number(url.searchParams.get("limit") || 100);
  if (!Number.isInteger(requested) || requested < 1 || requested > 200) throw new WikiError("limit 须为1至200的整数。");
  const high = (await db.prepare("SELECT COALESCE(MAX(seq),0) AS n FROM wiki_changes").first<{n:number}>())!.n;
  if (path.length === 1 && path[0] === "changes") {
    const cursor = Number(url.searchParams.get("cursor") || 0);
    if (!Number.isSafeInteger(cursor) || cursor < 0 || cursor > high) throw new WikiError("增量 cursor 无效；数据库恢复或更换后请重新全量同步。",409);
    // Read the watermark first. Concurrent writes after it are replayed on the next call.
    const events = (await db.prepare("SELECT seq,page_id,reason,created_at FROM wiki_changes WHERE seq>? AND seq<=? ORDER BY seq LIMIT ?").bind(cursor, high, requested).all<{seq:number;page_id:string;reason:string;created_at:string}>()).results;
    const { pages, docs } = await dataset();
    const changes = await Promise.all(events.map(async e => {
      const page = pages.find(p => p.id === e.page_id);
      return { seq: e.seq, operation: page && eligible(page, docs, country) ? "upsert" : "remove", id: "wiki:" + e.page_id, reason: e.reason, at: e.created_at, ...(page && eligible(page, docs, country) ? { record: await record(page, docs) } : {}) };
    }));
    const next = events.at(-1)?.seq ?? high;
    return { schema_version: 1, changes, next_cursor: next, high_watermark: high, has_more: next < high };
  }
  const { pages, docs } = await dataset();
  if (path.length === 1) {
    const page = pages.find(p => p.id === path[0]);
    if (!page || !eligible(page, docs, country)) throw new WikiError("不存在可供 RAG 使用的已审核知识。",404);
    return { schema_version: 1, record: await record(page, docs) };
  }
  if (path.length) throw new WikiError("接口不存在。",404);
  const raw = url.searchParams.get("cursor"), cursor = raw ? cursorDecode(raw) : { after: "", watermark: high, country };
  if (typeof cursor.after !== "string" || !Number.isSafeInteger(cursor.watermark) || cursor.watermark < 0 || cursor.watermark > high || cursor.country !== country) throw new WikiError("分页 cursor 与筛选条件不匹配或已失效。",409);
  const candidates = pages.filter(p => p.id > cursor.after && eligible(p, docs, country));
  const slice = candidates.slice(0, requested), more = candidates.length > requested;
  return { schema_version: 1, records: await Promise.all(slice.map(p => record(p, docs))), snapshot_cursor: cursor.watermark, next_cursor: more ? cursorEncode({ ...cursor, after: slice.at(-1)!.id }) : null };
}
