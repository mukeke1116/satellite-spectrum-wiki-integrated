import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveModelConfig} from '../server/model-config.mjs';

test('三家服务使用各自的密钥、默认地址和模型',()=>{
  assert.deepEqual(resolveModelConfig({SATELLITE_MODEL_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'d'}),{provider:'deepseek',baseUrl:'https://api.deepseek.com',model:'deepseek-flash',apiKey:'d'});
  assert.deepEqual(resolveModelConfig({SATELLITE_MODEL_PROVIDER:'kimi',KIMI_API_KEY:'k',DEEPSEEK_API_KEY:'d'}),{provider:'kimi',baseUrl:'https://api.moonshot.cn/v1',model:'kimi-k3.1-pro',apiKey:'k'});
  assert.deepEqual(resolveModelConfig({SATELLITE_MODEL_PROVIDER:'openai',OPENAI_API_KEY:'o',KIMI_API_KEY:'k'}),{provider:'openai',baseUrl:'https://api.openai.com/v1',model:'gpt-5.4-mini',apiKey:'o'});
  assert.equal(resolveModelConfig({SATELLITE_MODEL_PROVIDER:'openai',DEEPSEEK_API_KEY:'d'}).apiKey,'');
});

test('保留旧配置，并允许选定服务覆盖地址和模型',()=>{
  assert.deepEqual(resolveModelConfig({DEEPSEEK_BASE_URL:'https://api.moonshot.cn/v1/',DEEPSEEK_MODEL:'kimi-k3.1-pro',DEEPSEEK_API_KEY:'old'}),{provider:'kimi',baseUrl:'https://api.moonshot.cn/v1',model:'kimi-k3.1-pro',apiKey:'old'});
  assert.deepEqual(resolveModelConfig({SATELLITE_MODEL_PROVIDER:'kimi',KIMI_BASE_URL:'https://custom.example/v1/',KIMI_MODEL:'custom',MOONSHOT_API_KEY:'k'}),{provider:'kimi',baseUrl:'https://custom.example/v1',model:'custom',apiKey:'k'});
  assert.throws(()=>resolveModelConfig({SATELLITE_MODEL_PROVIDER:'unknown'}),/SATELLITE_MODEL_PROVIDER/);
});
