export type Source={id:string;title:string;content:string;sourceUrl:string;country:string;version:string;updatedAt:string;hash:string};
export type Citation={sourceId:string;title:string;quote:string;section:string;sourceUrl:string;hash:string;pageId?:string;pageTitle?:string;pageRevision?:number};
export type Page={id:string;title:string;content:string;topic:string;country:string;status:string;revision:number;updatedAt:string;citations:Citation[];stale?:boolean};
export type Snapshot={documents:Source[];pages:Page[];settings:{model:{provider?:string;baseUrl:string;model:string;keyConfigured:boolean}}};
export type Message={id:string;role:'user'|'assistant';content:string;citations?:Citation[];relatedPages?:{id:string;title:string;revision:number}[]};
export type Conversation={id:string;title:string;mode:'wiki'|'rag';messages:Message[];createdAt:string;updatedAt:string};
export type Preview={title:string;content:string;sourceUrl:string;format:string;country?:string;version?:string;kind?:string;effectiveDate?:string};
