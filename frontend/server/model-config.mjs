const providers={
  deepseek:{baseUrl:'https://api.deepseek.com',model:'deepseek-flash',key:'DEEPSEEK_API_KEY',base:'DEEPSEEK_BASE_URL',modelKey:'DEEPSEEK_MODEL'},
  kimi:{baseUrl:'https://api.moonshot.cn/v1',model:'kimi-k3.1-pro',key:'KIMI_API_KEY',base:'KIMI_BASE_URL',modelKey:'KIMI_MODEL'},
  openai:{baseUrl:'https://api.openai.com/v1',model:'gpt-5.4-mini',key:'OPENAI_API_KEY',base:'OPENAI_BASE_URL',modelKey:'OPENAI_MODEL'}
};

function inferProvider(baseUrl) {
  try {
    const host=new URL(baseUrl).hostname.toLowerCase();
    if(host==='api.deepseek.com')return 'deepseek';
    if(host==='api.moonshot.cn'||host==='api.moonshot.ai')return 'kimi';
    if(host==='api.openai.com')return 'openai';
  } catch {}
  return 'compatible';
}

// Existing DEEPSEEK_* configurations remain valid, including custom compatible URLs.
export function resolveModelConfig(env) {
  const selected=(env.SATELLITE_MODEL_PROVIDER||'').trim().toLowerCase();
  if(selected&&!Object.hasOwn(providers,selected))throw new Error('SATELLITE_MODEL_PROVIDER 必须是 deepseek、kimi 或 openai。');
  if(!selected) {
    const baseUrl=(env.DEEPSEEK_BASE_URL||providers.deepseek.baseUrl).replace(/\/+$/,'');
    return {provider:inferProvider(baseUrl),baseUrl,model:env.DEEPSEEK_MODEL||providers.deepseek.model,apiKey:env.DEEPSEEK_API_KEY||''};
  }
  const p=providers[selected];
  return {provider:selected,baseUrl:(env[p.base]||p.baseUrl).replace(/\/+$/,''),model:env[p.modelKey]||p.model,
    apiKey:env[p.key]||(selected==='kimi'?env.MOONSHOT_API_KEY:'')||''};
}
