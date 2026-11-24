import {createHmac} from "node:crypto";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";

// Call only AFTER authenticating the user in your own backend and looking up a trusted role.
export function issueWikiToken({sub,name,role},secret,ttl=900){
  if(!secret||secret.length<32)throw new Error('Server-side WIKI_JWT_SECRET must be at least32 characters');
  if(!['admin','reviewer','editor','viewer','rag'].includes(role)||!sub)throw new Error('Invalid identity');
  const now=Math.floor(Date.now()/1000),encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const input=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub,name,role,aud:'radio-wiki',iat:now,exp:now+Math.min(28800,Math.max(1,ttl))});
  return input+'.'+createHmac('sha256',secret).update(input).digest('base64url');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [sub='test-user',role='editor',name='联调用户']=process.argv.slice(2);
  const secret=process.env.WIKI_JWT_SECRET||JSON.parse(readFileSync('.wiki-data/runtime.json','utf8')).WIKI_JWT_SECRET;
  process.stdout.write(issueWikiToken({sub,role,name},secret)+'\n');
}
