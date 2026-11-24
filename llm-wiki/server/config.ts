import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { resolve, join } from "node:path";
import { randomBytes } from "node:crypto";
export function loadConfig() {
  const dataDir = resolve(process.env.WIKI_DATA_DIR || ".wiki-data");
  mkdirSync(dataDir,{recursive:true,mode:0o700});
  const file = join(dataDir,"runtime.json");
  if (!existsSync(file)) {
    const secret = () => randomBytes(32).toString("base64url");
    writeFileSync(file,JSON.stringify({WIKI_ADMIN_TOKEN:secret(),WIKI_RAG_TOKEN:secret(),WIKI_JWT_SECRET:secret(),WIKI_ENCRYPTION_KEY:secret()},null,2),{mode:0o600,flag:"wx"});
  }
  chmodSync(file,0o600);
  const stored = JSON.parse(readFileSync(file,"utf8"));
  const value = (name:string) => process.env[name] || stored[name];
  const config = { dataDir, file, adminToken:value("WIKI_ADMIN_TOKEN"),ragToken:value("WIKI_RAG_TOKEN"),jwtSecret:value("WIKI_JWT_SECRET"),encryptionKey:value("WIKI_ENCRYPTION_KEY") };
  for (const v of [config.adminToken,config.ragToken,config.jwtSecret,config.encryptionKey]) if (typeof v!=="string" || v.length<32) throw new Error("Wiki secrets must contain at least 32 characters");
  if (new Set([config.adminToken,config.ragToken,config.jwtSecret,config.encryptionKey]).size!==4) throw new Error("Wiki secrets must be distinct");
  return config;
}
