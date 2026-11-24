import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { WikiDatabase, WikiStatement } from "../lib/wiki-runtime";

class Statement implements WikiStatement {
  constructor(readonly database: DatabaseSync, readonly sql: string, readonly values: any[] = []) {}
  bind(...values: any[]) { return new Statement(this.database, this.sql, values); }
  async first<T>() { return (this.database.prepare(this.sql).get(...this.values) as T) || null; }
  async all<T>() { return { results: this.database.prepare(this.sql).all(...this.values) as T[] }; }
  async run() { return { meta: { changes: Number(this.database.prepare(this.sql).run(...this.values).changes) } }; }
}
export function openWikiDatabase(file: string, migrations: string): WikiDatabase & { close(): void } {
  const database = new DatabaseSync(file);
  database.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS wiki_migrations(name TEXT PRIMARY KEY)");
  for (const name of readdirSync(migrations).filter(n=>/^\d+.*\.sql$/.test(n)).sort()) {
    if (database.prepare("SELECT name FROM wiki_migrations WHERE name=?").get(name)) continue;
    database.exec("BEGIN IMMEDIATE");
    try { database.exec(readFileSync(join(migrations,name),"utf8")); database.prepare("INSERT INTO wiki_migrations VALUES(?)").run(name); database.exec("COMMIT"); }
    catch (error) { database.exec("ROLLBACK"); throw error; }
  }
  return {
    prepare: sql => new Statement(database,sql),
    async batch(statements) {
      database.exec("BEGIN IMMEDIATE");
      try {
        // No await inside the transaction: another request cannot interleave.
        const result = statements.map(s => {
          const p = s as Statement;
          return {meta:{changes:Number(database.prepare(p.sql).run(...p.values).changes)}};
        });
        database.exec("COMMIT"); return result;
      } catch (error) { database.exec("ROLLBACK"); throw error; }
    },
    close: () => database.close(),
  };
}
