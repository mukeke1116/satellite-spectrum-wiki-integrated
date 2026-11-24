export type Doc = {
  id: string; title: string; country: string; kind: string; content: string;
  sourceUrl: string; version: string; effectiveDate: string; checkedAt: string;
  reviewStatus: "pending" | "verified" | "demo"; origin: "manual" | "backend" | "demo";
  hash: string; updatedAt: string;
  externalId?: string; sourceNamespace?: string;
};
export type Citation = { sourceId: string; title: string; quote: string; section: string; hash: string; sourceUrl: string };
export type WikiPage = {
  id: string; title: string; country: string; topic: string; content: string;
  status: "draft" | "review" | "published" | "archived"; citations: Citation[];
  revision: number; updatedAt: string; updatedBy: string; note: string; demo: boolean;
  stale?: boolean; staleSources?: string[];
};
export type Settings = {
  model: { baseUrl: string; model: string; apiKey?: string; keyConfigured?: boolean; temperature: number };
  backend: { baseUrl: string; path: string; token?: string; keyConfigured?: boolean; arrayPath: string; namespace?: string;
    fields: { id: string; title: string; content: string; country: string; sourceUrl: string; version: string; kind: string; effectiveDate: string } };
};
export const DEFAULT_SETTINGS: Settings = {
  model: { baseUrl: "", model: "", temperature: 0.2 },
  backend: { baseUrl: "", path: "/documents", arrayPath: "documents", fields: {
    id: "id", title: "title", content: "content", country: "country", sourceUrl: "source_url", version: "version", kind: "kind", effectiveDate: "effective_date"
  } }
};
export type Activity = { id: string; action: string; title: string; actor: string; at: string };
