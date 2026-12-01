export const items=[['pao','Pão careca'],['acucar','2 sachês de açúcar'],['manteiga','Manteiga com sal (sachê)'],['fruta','Fruta'],['peru','Peito de peru'],['queijo','Muçarela'],['iogurte','Iogurte com polpa de morango']] as const;
export type ItemId=typeof items[number][0];
export type Status='check'|'change'|'remove';
export type Rule={code:string;name:string;group:'consistencia'|'caracteristica'|'restricao';pages:string;notes:string;aliases:string[];items:Partial<Record<ItemId,{status:Status;text:string}>>};
export type Reference={format:'snd-diet-reference-v1';title:string;source:string;rules:Rule[]};
const key='snd-diet-reference-v1';
const isText=(x:unknown,max:number):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
export function validate(x:unknown):Reference{if(!x||typeof x!=='object')throw Error('Arquivo inválido');const v=x as Reference;if(v.format!==key||!isText(v.title,160)||!isText(v.source,240)||!Array.isArray(v.rules)||!v.rules.length||v.rules.length>80)throw Error('Formato de referência inválido');const codes=new Set<string>();for(const r of v.rules){if(!r||!isText(r.code,30)||codes.has(r.code)||!isText(r.name,120)||!['consistencia','caracteristica','restricao'].includes(r.group)||!isText(r.pages,40)||!isText(r.notes,3000)||!Array.isArray(r.aliases)||r.aliases.length>20||!r.aliases.every(a=>isText(a,100))||!r.items||typeof r.items!=='object'||Array.isArray(r.items))throw Error('Regra inválida ou duplicada');codes.add(r.code);for(const [id,a] of Object.entries(r.items)){if(!items.some(i=>i[0]===id)||!a||!['check','change','remove'].includes(a.status)||!isText(a.text,800))throw Error('Orientação inválida')}}return v}
export const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function loadReference(){try{const raw=localStorage.getItem(key);return raw?validate(JSON.parse(raw)):null}catch{return null}}
export function storeReference(r:Reference){localStorage.setItem(key,JSON.stringify(validate(r)))}
const rank={check:1,change:2,remove:3};
export function evaluate(rules:Rule[],hasConsistency:boolean){return items.map(([id,label])=>{const reasons=rules.flatMap(r=>r.items[id]?[{...r.items[id]!,code:r.code,pages:r.pages}]:[]);const status=hasConsistency?reasons.reduce<Status|'unlisted'>((s,r)=>rank[r.status]>(s==='unlisted'?0:rank[s])?r.status:s,'unlisted'):'check';return {id,label,status,reasons}})}
