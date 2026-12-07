import {revision} from './model_v19.js';

const loadsByFetcher=new WeakMap();
function read(url,fetcher,parse,error){
 let loads=loadsByFetcher.get(fetcher);
 if(!loads){loads=new Map();loadsByFetcher.set(fetcher,loads)}
 const key=url.href;
 if(!loads.has(key)){
  const pending=Promise.resolve().then(()=>fetcher(url,{cache:'no-cache'})).then(response=>{
   if(!response.ok)throw Error(error);
   return parse(response);
  }).catch(reason=>{loads.delete(key);throw reason});
  loads.set(key,pending);
 }
 return loads.get(key);
}

// The published HTML is the source of truth for the page coordinates.
export async function canonicalPageIndex(page,rootURL,fetcher=fetch){
 const manifest=await read(new URL('manifest.json',rootURL),fetcher,r=>r.json(),'ページ一覧を取得できません');
 const range=manifest.ranges.find(r=>page.no>=r.start&&page.no<=r.end);
 if(!range)return read(new URL('assets/classic/catalog_v18.json',rootURL),fetcher,r=>r.json(),'ページ一覧を取得できません');
 if(typeof range.file!=='string'||!/^pages\/[^?#]+\.html$/.test(range.file)||range.file.includes('..'))throw Error('ページ一覧が不正です');
 const index=await read(new URL(encodeURI(range.file),rootURL),fetcher,async response=>{
  const match=(await response.text()).match(/const PAGES\s*=\s*(\[.*?\]);/s);
  if(!match)throw Error('古プリのページ情報を読み取れません');
  const pages=JSON.parse(match[1]);
  return Object.fromEntries(pages.map(p=>[p.key,{href:range.file,fingerprint:revision(p,pages)}]));
 },'古プリのHTMLを取得できません');
 if(!index[page.key])throw Error('公開済みHTMLに対象ページがありません');
 return index;
}
