import { AsyncLocalStorage } from "node:async_hooks";

export interface WikiStatement {
  bind(...values: any[]): WikiStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}
export interface WikiDatabase {
  prepare(sql: string): WikiStatement;
  batch(statements: WikiStatement[]): Promise<{ meta: { changes: number } }[]>;
}
export type WikiRuntime = {
  db: WikiDatabase;
  encryptionKey: string;
  allowPrivateEndpoints?: boolean;
};
const context = new AsyncLocalStorage<WikiRuntime>();
export function withWikiRuntime<T>(runtime: WikiRuntime, fn: () => T): T {
  return context.run(runtime, fn);
}
export function wikiRuntime(): WikiRuntime {
  const runtime = context.getStore();
  if (!runtime) throw new Error("Wiki runtime not initialized");
  return runtime;
}
