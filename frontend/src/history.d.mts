import type {Conversation,Message} from './types';
export const HISTORY_KEY:string;
export function readHistory(storage:Storage):Conversation[];
export function writeHistory(storage:Storage,conversations:Conversation[]):void;
export function appendReply(conversations:Conversation[],id:string,message:Message):Conversation[];
export function orderedHistory(conversations:Conversation[]):Conversation[];
