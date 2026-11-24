import {useEffect,useRef,useState,type ReactNode} from 'react';
import Markdown from 'react-markdown';
import {X,Upload,Link,FileText,ArrowUpRight,Check,LoaderCircle} from 'lucide-react';
import {api} from './api';
import type {Citation,Preview,Source,Page} from './types';

export function Spinner(){return <LoaderCircle size={16} className="spin" aria-hidden="true"/>;}
export function RenderMarkdown({children}:{children:string}) {return <div className="markdown"><Markdown skipHtml components={{a:({node,...props})=><a {...props} target="_blank" rel="noreferrer"/>}}>{children}</Markdown></div>;}
export function Dialog({title,children,onClose,wide=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current!;const previous=document.activeElement as HTMLElement;dialog.showModal();return ()=>{dialog.close();previous?.focus();};},[]);
  return <dialog ref={ref} className={wide?'dialog wide':'dialog'} onCancel={onClose} onClick={e=>{if(e.target===ref.current){const r=ref.current.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)onClose();}}}><div className="dialog-header"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="关闭"><X size={19}/></button></div>{children}</dialog>;
}
export function Citations({citations,onSource,onPage}:{citations:Citation[];onSource:(id:string)=>void;onPage?:(id:string)=>void}) {
  if(!citations.length)return null;
  return <div className="citations"><h3>引用</h3>{citations.map((c,i)=><div className="citation" key={`${c.sourceId}-${i}`}><span className="reference-number">{i+1}</span><div><button className="text-link source-title" onClick={()=>onSource(c.sourceId)}>{c.title}<ArrowUpRight size={13}/></button><p>{c.quote}</p>{c.pageId&&onPage&&<button className="text-link subtle" onClick={()=>onPage(c.pageId!)}>{c.pageTitle}<span>· v{c.pageRevision}</span></button>}</div></div>)}</div>;
}
export function ImportDialog({onClose,onImported}:{onClose:()=>void;onImported:()=>Promise<void>}) {
  const [tab,setTab]=useState('file'),[preview,setPreview]=useState<Preview|null>(null),[url,setUrl]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const fileInput=useRef<HTMLInputElement>(null);
  async function parseFile(file?:File) {
    if(!file)return;setBusy(true);setError('');
    try{const data=new FormData();data.set('file',file);setPreview(await api('/api/import/file',data));}catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function parseLink(){setBusy(true);setError('');try{setPreview(await api('/api/import/url',{url}));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function save(){if(!preview)return;setBusy(true);setError('');try{await api('/api/wiki/documents',preview);await onImported();onClose();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  function changeTab(next:string){setTab(next);setError('');setPreview(next==='text'?{title:'',content:'',sourceUrl:'',format:'text'}:null);}
  return <Dialog title="导入资料" onClose={onClose} wide><div className="dialog-body"><div className="tabs" role="tablist">{[['file','文件',Upload],['url','链接',Link],['text','文本',FileText]].map(([key,label,Icon])=><button key={String(key)} role="tab" aria-selected={tab===key} disabled={busy} className={tab===key?'active':''} onClick={()=>changeTab(String(key))}><Icon size={15}/>{String(label)}</button>)}</div>
    {!preview&&tab==='file'&&<div className="dropzone" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)void parseFile(e.dataTransfer.files[0]);}}><Upload size={26} strokeWidth={1.4}/><button className="button secondary" disabled={busy} onClick={()=>fileInput.current?.click()}>{busy?<><Spinner/>解析中</>:'选择文件'}</button><span>TXT · MD · JSON · PDF · DOCX</span><input ref={fileInput} type="file" hidden accept=".txt,.md,.markdown,.json,.pdf,.docx" aria-label="上传文件" onChange={e=>void parseFile(e.target.files?.[0])}/></div>}
    {!preview&&tab==='url'&&<form className="url-form" onSubmit={e=>{e.preventDefault();void parseLink();}}><label htmlFor="import-url">网页链接</label><div className="input-row"><input id="import-url" type="url" required value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://" autoFocus/><button className="button" disabled={busy||!url.trim()}>{busy?<Spinner/>:'解析'}</button></div></form>}
    {preview&&<div className="preview-form"><label>标题<input value={preview.title} onChange={e=>setPreview({...preview,title:e.target.value})} autoFocus/></label><label>正文<textarea value={preview.content} onChange={e=>setPreview({...preview,content:e.target.value})} rows={12}/></label><div className="preview-bottom"><span>{preview.content.length.toLocaleString()} 字符</span>{tab!=='text'&&<button className="text-link" disabled={busy} onClick={()=>setPreview(null)}>重新选择</button>}</div><label>来源链接<input value={preview.sourceUrl} type="url" placeholder="可选" onChange={e=>setPreview({...preview,sourceUrl:e.target.value})}/></label></div>}
    {error&&<p className="inline-error" role="alert">{error}</p>}
    </div>{preview&&<div className="dialog-footer"><button className="button" disabled={busy||!preview.title.trim()||preview.content.trim().length<10} onClick={()=>void save()}>{busy?<Spinner/>:<Check size={16}/>}导入</button></div>}</Dialog>;
}
export function BuildDialog({sources,onClose,onBuilt}:{sources:Source[];onClose:()=>void;onBuilt:(page:Page)=>Promise<void>}) {
  const [selected,setSelected]=useState<string[]>([]),[title,setTitle]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function build(){setBusy(true);setError('');try{const page=await api<Page>('/api/wiki/generate',{title,sourceIds:selected});await onBuilt(page);onClose();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <Dialog title="构建 Wiki" onClose={onClose}><div className="dialog-body"><label>专题标题<input value={title} onChange={e=>setTitle(e.target.value)} autoFocus/></label><div className="field-heading"><label>资料</label><span>{selected.length} / 8</span></div><div className="source-picker">{sources.map(s=><label className="source-choice" key={s.id}><input type="checkbox" checked={selected.includes(s.id)} disabled={busy||(!selected.includes(s.id)&&selected.length>=8)} onChange={e=>setSelected(e.target.checked?[...selected,s.id]:selected.filter(id=>id!==s.id))}/><span>{s.title}<small>{s.content.length.toLocaleString()} 字符</small></span></label>)}{!sources.length&&<p className="muted">请先导入资料。</p>}</div>{error&&<p className="inline-error" role="alert">{error}</p>}</div><div className="dialog-footer"><button className="button" disabled={busy||!title.trim()||!selected.length} onClick={()=>void build()}>{busy?<><Spinner/>构建中</>:'构建'}</button></div></Dialog>;
}
