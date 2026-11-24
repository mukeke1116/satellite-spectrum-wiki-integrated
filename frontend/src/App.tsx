import {useEffect,useRef,useState} from 'react';
import {Orbit,Plus,MessageSquare,Files,BookOpen,Trash2,Menu,ArrowUp,ArrowUpRight,ArrowLeft,ChevronRight,Settings2,X,FileText,Search,Check,PenLine} from 'lucide-react';
import {api} from './api';
import {readHistory,writeHistory,appendReply,orderedHistory} from './history.mjs';
import {Dialog,ImportDialog,BuildDialog,RenderMarkdown,Citations,Spinner} from './components';
import type {Conversation,Message,Snapshot,Source,Page} from './types';

const empty:Snapshot={documents:[],pages:[],settings:{model:{baseUrl:'',model:'deepseek-flash',keyConfigured:false}}};
const date=(value:string)=>new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit'}).format(new Date(value));
const providerName=(value?:string)=>({deepseek:'DeepSeek',kimi:'Kimi',openai:'OpenAI'} as Record<string,string>)[value||'']||'模型';

export function App() {
  const [snapshot,setSnapshot]=useState<Snapshot>(empty),[loading,setLoading]=useState(true),[view,setView]=useState('chat');
  const [conversations,setConversations]=useState<Conversation[]>(()=>readHistory(localStorage)),[currentId,setCurrentId]=useState<string|null>(()=>orderedHistory(readHistory(localStorage))[0]?.id||null);
  const [mode,setMode]=useState<'wiki'|'rag'>('wiki'),[question,setQuestion]=useState(''),[busy,setBusy]=useState<Set<string>>(new Set()),[errors,setErrors]=useState<Record<string,string>>({});
  const [sidebar,setSidebar]=useState(false),[importing,setImporting]=useState(false),[building,setBuilding]=useState(false),[settings,setSettings]=useState(false);
  const [source,setSource]=useState<Source|null>(null),[pageId,setPageId]=useState<string|null>(null),[editing,setEditing]=useState(false),[pageTitle,setPageTitle]=useState(''),[pageText,setPageText]=useState(''),[saving,setSaving]=useState(false);
  const [toast,setToast]=useState(''),[search,setSearch]=useState(''),[testing,setTesting]=useState(false),[tested,setTested]=useState(false);
  const bottom=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null);
  const current=conversations.find(c=>c.id===currentId),pending=currentId?busy.has(currentId):false;
  const selectedPage=snapshot.pages.find(p=>p.id===pageId);
  async function refresh(){const data=await api<Snapshot>('/api/wiki/snapshot');setSnapshot(data);}
  useEffect(()=>{refresh().catch(e=>setToast(e.message)).finally(()=>setLoading(false));},[]);
  useEffect(()=>{try{writeHistory(localStorage,conversations);}catch{setToast('对话历史保存失败。');}},[conversations]);
  useEffect(()=>{if(view==='chat')bottom.current?.scrollIntoView({behavior:'smooth',block:'end'});},[current?.messages.length,pending,view]);
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(''),5000);return()=>clearTimeout(timer);},[toast]);
  useEffect(()=>{if(input.current){input.current.style.height='auto';input.current.style.height=Math.min(input.current.scrollHeight,180)+'px';}},[question]);
  function navigate(next:string){setView(next);setSidebar(false);setSearch('');setEditing(false);if(next==='wiki')setPageId(null);}
  function newChat(){setCurrentId(null);setQuestion('');setMode('wiki');setView('chat');setSidebar(false);}
  function openChat(id:string){setCurrentId(id);setQuestion('');setView('chat');setSidebar(false);}
  function openPage(id:string){setPageId(id);setEditing(false);setView('wiki');setSidebar(false);}
  function openSource(id:string){const doc=snapshot.documents.find(s=>s.id===id);if(doc)setSource(doc);else setToast('资料不存在。');}
  async function send(retry=false) {
    if(pending||(!retry&&!question.trim()))return;
    const now=new Date().toISOString(),existing=current;
    const item:Conversation=existing||{id:crypto.randomUUID(),mode,title:question.trim().slice(0,32),messages:[],createdAt:now,updatedAt:now};
    const messages=retry?item.messages:[...item.messages,{id:crypto.randomUUID(),role:'user' as const,content:question.trim()}];
    const next={...item,messages,updatedAt:now};
    if(!retry){setConversations(list=>existing?list.map(c=>c.id===item.id?next:c):[next,...list]);setQuestion('');}
    setCurrentId(item.id);setBusy(list=>new Set(list).add(item.id));setErrors(list=>({...list,[item.id]:''}));
    try {
      const response=await api<{message:Omit<Message,'id'>}>(`/api/${item.mode}/chat`,{messages:messages.slice(-20).map(({role,content})=>({role,content}))});
      setConversations(list=>appendReply(list,item.id,{...response.message,id:crypto.randomUUID()}));
    } catch(e){setErrors(list=>({...list,[item.id]:(e as Error).message}));}
    finally{setBusy(list=>{const next=new Set(list);next.delete(item.id);return next;});}
  }
  async function savePage(){if(!selectedPage)return;setSaving(true);try{await api('/api/wiki/pages',{...selectedPage,title:pageTitle,content:pageText,expectedRevision:selectedPage.revision,status:'draft'});await refresh();setEditing(false);setToast('已保存');}catch(e){setToast((e as Error).message);}finally{setSaving(false);}}
  async function testModel(){setTesting(true);setTested(false);try{await api('/api/wiki/model/test',{});setTested(true);}catch(e){setToast((e as Error).message);}finally{setTesting(false);}}
  const filteredSources=snapshot.documents.filter(d=>d.title.toLowerCase().includes(search.toLowerCase()));
  const filteredPages=snapshot.pages.filter(p=>p.title.toLowerCase().includes(search.toLowerCase()));

  return <div className="app">
    {sidebar&&<button className="sidebar-scrim" aria-label="收起导航" onClick={()=>setSidebar(false)}/>}
    <aside className={`sidebar ${sidebar?'open':''}`}>
      <button className="brand" onClick={newChat}><span className="brand-icon"><Orbit size={23} strokeWidth={1.4}/></span><span>卫星频规</span></button>
      <button className="new-chat" onClick={newChat}><Plus size={18}/>新对话<span className="shortcut">↗</span></button>
      <nav>{[['chat','问答',MessageSquare],['sources','资料',Files],['wiki','Wiki',BookOpen]].map(([key,label,Icon]:any)=><button key={key} className={view===key?'active':''} onClick={()=>navigate(key)}><Icon size={17} strokeWidth={1.6}/>{label}{key==='sources'&&snapshot.documents.length>0&&<small>{snapshot.documents.length}</small>}{key==='wiki'&&snapshot.pages.length>0&&<small>{snapshot.pages.length}</small>}</button>)}</nav>
      <div className="history-section"><div className="section-label">最近对话</div><div className="history-list">{orderedHistory(conversations).map(c=><div key={c.id} className={`history-item ${currentId===c.id&&view==='chat'?'active':''}`}><button className="history-open" onClick={()=>openChat(c.id)}><span>{c.title}</span><small>{c.mode==='wiki'?'Wiki':'RAG'}</small></button><button className="history-delete icon-button" aria-label={`删除对话 ${c.title}`} onClick={()=>{setConversations(list=>list.filter(x=>x.id!==c.id));if(currentId===c.id)newChat();}}><Trash2 size={13}/></button></div>)}</div></div>
      <button className="model-button" onClick={()=>setSettings(true)}><span className={`status-dot ${snapshot.settings.model.keyConfigured?'connected':''}`}/><span>{providerName(snapshot.settings.model.provider)}</span><Settings2 size={15}/></button>
    </aside>
    <main className="main">
      <header className="topbar"><div className="topbar-title"><button className="icon-button mobile-menu" aria-label="打开导航" onClick={()=>setSidebar(true)}><Menu size={20}/></button><span>{view==='chat'?'问答':view==='sources'?'资料':'Wiki'}</span>{view==='chat'&&current&&<span className="mode-badge">{current.mode==='wiki'?'Wiki':'RAG'}</span>}</div><div className="topbar-right">{loading&&<Spinner/>}{view==='sources'&&<button className="button small" onClick={()=>setImporting(true)}><Plus size={15}/>导入资料</button>}{view==='wiki'&&!selectedPage&&<button className="button small" onClick={()=>setBuilding(true)}><Plus size={15}/>构建 Wiki</button>}</div></header>
      {view==='chat'&&<section className={`chat-view ${!current?.messages.length?'empty-chat':''}`}>
        {!current?.messages.length?<div className="chat-welcome"><div className="welcome-orbit"><Orbit size={38} strokeWidth={1.05}/></div><h1>有什么问题？</h1><div className="mode-switch" aria-label="问答模式">{(['wiki','rag'] as const).map(m=><button className={mode===m?'selected':''} key={m} onClick={()=>setMode(m)}>{m==='wiki'?'Wiki':'RAG'}</button>)}</div></div>:<div className="messages">{current.messages.map(m=><article key={m.id} className={`message ${m.role}`}><div className="message-label">{m.role==='user'?'你':current.mode==='wiki'?'Wiki':'RAG'}</div>{m.role==='user'?<p className="user-content">{m.content}</p>:<><RenderMarkdown>{m.content}</RenderMarkdown><Citations citations={m.citations||[]} onSource={openSource} onPage={openPage}/></>}</article>)}{pending&&<div className="thinking"><Spinner/><span>回答中</span></div>}{currentId&&errors[currentId]&&<div className="chat-error" role="alert"><span>{errors[currentId]}</span><button className="text-link" onClick={()=>void send(true)}>重试</button></div>}<div ref={bottom}/></div>}
        <form className="composer" onSubmit={e=>{e.preventDefault();void send();}}><textarea ref={input} aria-label="输入问题" placeholder="输入问题…" rows={1} value={question} onChange={e=>setQuestion(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}}/><button className="send-button" disabled={!question.trim()||pending} aria-label="发送">{pending?<Spinner/>:<ArrowUp size={19}/>}</button></form>
      </section>}
      {view==='sources'&&<section className="workspace"><div className="page-heading"><div><div className="eyebrow">资料库</div><h1>原始资料<span>{snapshot.documents.length}</span></h1></div>{snapshot.documents.length>0&&<div className="search"><Search size={15}/><input aria-label="查找资料" placeholder="查找资料" value={search} onChange={e=>setSearch(e.target.value)}/></div>}</div>{snapshot.documents.length===0?<div className="empty-state"><Files size={34} strokeWidth={1.1}/><p>还没有资料</p><button className="text-link" onClick={()=>setImporting(true)}>导入资料<ArrowUpRight size={14}/></button></div>:<div className="data-list">{filteredSources.map(s=><button className="data-row" key={s.id} onClick={()=>setSource(s)}><span className="row-icon"><FileText size={19} strokeWidth={1.4}/></span><span className="row-main"><strong>{s.title}</strong><small>{s.sourceUrl?new URL(s.sourceUrl).hostname:'本地导入'}<span>·</span>{s.content.length.toLocaleString()} 字符</small></span><span className="row-date">{date(s.updatedAt)}</span><ChevronRight size={16}/></button>)}{!filteredSources.length&&<div className="empty-search">没有匹配资料</div>}</div>}</section>}
      {view==='wiki'&&<section className="workspace wiki-workspace">{selectedPage?<><div className="wiki-toolbar"><button className="text-link subtle" onClick={()=>{setPageId(null);setEditing(false);}}><ArrowLeft size={15}/>全部 Wiki</button><div>{editing?<><button className="button ghost small" disabled={saving} onClick={()=>setEditing(false)}>取消</button><button className="button small" disabled={saving} onClick={()=>void savePage()}>{saving?<Spinner/>:<Check size={14}/>}保存</button></>:<button className="button secondary small" onClick={()=>{setPageTitle(selectedPage.title);setPageText(selectedPage.content);setEditing(true);}}><PenLine size={14}/>编辑</button>}</div></div>{editing?<div className="wiki-edit"><input aria-label="专题标题" value={pageTitle} onChange={e=>setPageTitle(e.target.value)}/><textarea aria-label="Wiki 正文" value={pageText} onChange={e=>setPageText(e.target.value)}/></div>:<article className="wiki-article"><div className="eyebrow">WIKI · v{selectedPage.revision}{selectedPage.stale?' · 需重建':''}</div><h1>{selectedPage.title}</h1><RenderMarkdown>{selectedPage.content}</RenderMarkdown><Citations citations={selectedPage.citations} onSource={openSource}/></article>}</>:<><div className="page-heading"><div><div className="eyebrow">知识库</div><h1>Wiki<span>{snapshot.pages.length}</span></h1></div>{snapshot.pages.length>0&&<div className="search"><Search size={15}/><input aria-label="查找 Wiki" placeholder="查找 Wiki" value={search} onChange={e=>setSearch(e.target.value)}/></div>}</div>{!snapshot.pages.length?<div className="empty-state"><BookOpen size={34} strokeWidth={1.1}/><p>还没有 Wiki</p><button className="text-link" onClick={()=>setBuilding(true)}>构建 Wiki<ArrowUpRight size={14}/></button></div>:<div className="data-list">{filteredPages.map(p=><button className="data-row" key={p.id} onClick={()=>openPage(p.id)}><span className="row-icon"><BookOpen size={19} strokeWidth={1.4}/></span><span className="row-main"><strong>{p.title}</strong><small>{p.citations.length} 条引用<span>·</span>v{p.revision}</small></span><span className={`page-status ${p.stale?'stale':''}`}>{p.stale?'需重建':p.status==='published'?'已发布':'草稿'}</span><ChevronRight size={16}/></button>)}{!filteredPages.length&&<div className="empty-search">没有匹配 Wiki</div>}</div>}</>}</section>}
    </main>
    {importing&&<ImportDialog onClose={()=>setImporting(false)} onImported={async()=>{await refresh();setToast('已导入');}}/>}
    {building&&<BuildDialog sources={snapshot.documents} onClose={()=>setBuilding(false)} onBuilt={async p=>{await refresh();openPage(p.id);}}/>}
    {source&&<Dialog title={source.title} wide onClose={()=>setSource(null)}><div className="dialog-body source-detail">{source.sourceUrl&&<a className="text-link external-source" href={source.sourceUrl} target="_blank" rel="noreferrer">原文<ArrowUpRight size={14}/></a>}<div className="source-content">{source.content}</div></div></Dialog>}
    {settings&&<Dialog title="模型" onClose={()=>setSettings(false)}><div className="dialog-body"><div className="model-info"><span className={`status-dot ${snapshot.settings.model.keyConfigured?'connected':''}`}/><strong>{providerName(snapshot.settings.model.provider)} · {snapshot.settings.model.model}</strong><span>{snapshot.settings.model.keyConfigured?'已配置':'未配置'}</span></div><p className="model-address">{snapshot.settings.model.baseUrl||'https://api.deepseek.com'}</p>{tested&&<p className="test-success"><Check size={15}/>连接正常</p>}</div><div className="dialog-footer"><button className="button secondary" onClick={()=>void testModel()} disabled={testing}>{testing?<Spinner/>:null}测试连接</button></div></Dialog>}
    {toast&&<div className="toast" role="status"><span>{toast}</span><button className="icon-button" onClick={()=>setToast('')} aria-label="关闭提示"><X size={14}/></button></div>}
  </div>;
}
