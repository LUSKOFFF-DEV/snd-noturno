import {readdirSync,readFileSync,writeFileSync} from 'node:fs';import {join} from 'node:path';import {createHash} from 'node:crypto';
function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)])}
const paths=walk('dist').filter(p=>!p.includes('/.vite/')&&!p.endsWith('/sw.js')).sort();const hash=createHash('sha256');for(const p of paths)hash.update(p).update(readFileSync(p));const version=hash.update('offline-v4').digest('hex').slice(0,16);const files=paths.map(p=>'./'+p.slice(5).replaceAll('\\','/'));
writeFileSync('dist/sw.js',`const CACHE='snd-noturno-modern-${version}',FILES=${JSON.stringify(files)};const ROOT=new URL('./',self.registration.scope),INDEX=new URL('index.html',ROOT).href;
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(p=>new Request(new URL(p,ROOT),{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('snd-noturno-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
const STATIC=new Set(FILES.map(p=>new URL(p,ROOT).href));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return;if(e.request.mode==='navigate'){const cardapio=new URL('cardapio/',ROOT);const isCardapio=[cardapio.pathname,cardapio.pathname.slice(0,-1),cardapio.pathname+'index.html'].includes(u.pathname);const subpage=u.pathname.startsWith(cardapio.pathname)&&STATIC.has(u.origin+u.pathname)&&u.pathname.endsWith('.html');const page=isCardapio?new URL('index.html',cardapio).href:subpage?u.origin+u.pathname:INDEX;e.respondWith(caches.open(CACHE).then(c=>c.match(page,{ignoreVary:true})).then(r=>r||fetch(e.request)));return}if(e.request.headers.has('Authorization'))return;
const asset=new URL(u.pathname,ROOT).href;
if(u.search&&u.pathname.startsWith(new URL('cardapio/',ROOT).pathname)&&STATIC.has(asset)){
  e.respondWith(fetch(e.request).catch(()=>caches.open(CACHE).then(c=>c.match(asset,{ignoreVary:true}))));return;
}
if(!STATIC.has(u.href))return;e.respondWith(caches.open(CACHE).then(c=>c.match(e.request,{ignoreVary:true})).then(r=>r||fetch(e.request)))});
`);