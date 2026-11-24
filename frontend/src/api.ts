export async function api<T=any>(path:string,body?:unknown,method?:string):Promise<T> {
  const form=body instanceof FormData;
  let response:Response;
  try{response=await fetch(path,{method:method||(body===undefined?'GET':'POST'),headers:body===undefined||form?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:form?body:JSON.stringify(body)});}catch{throw new Error('无法连接服务。');}
  const data=await response.json().catch(()=>({error:'服务响应异常。'}));
  if(!response.ok)throw new Error(data.error||'操作失败。');
  return data;
}
