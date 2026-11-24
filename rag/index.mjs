// The gateway owns the credential; the browser never calls the native service directly.
export async function requestRag({port,token,path,method,payload}) {
  const base=`http://127.0.0.1:${port}`;
  const headers={'Authorization':`Bearer ${token}`,'Content-Type':'application/json'};
  if(['/api/rag/chat','/api/rag/retrieve'].includes(path)) {
    const sync=await fetch(`${base}/api/rag/sync`,{method:'POST',headers,body:'{}',signal:AbortSignal.timeout(70000),redirect:'error'});
    if(!sync.ok)return sync;
  }
  return fetch(`${base}${path}`,{method,headers,...(payload?{body:payload}:{}),signal:AbortSignal.timeout(190000),redirect:'error'});
}
