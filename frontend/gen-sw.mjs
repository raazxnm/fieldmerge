import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
const assets = (await readdir('dist/assets')).sort().map(s => '/assets/' + s);
const entries = ['/index.html', '/manifest.webmanifest', '/fieldmark.svg', ...assets];
const hash = createHash('sha256');
for (const p of entries) hash.update(await readFile('dist' + p));
const revision = hash.digest('hex').slice(0, 16);
await writeFile('dist/sw.js', `
const CACHE = 'fieldmerge-shell-${revision}';
const FILES = ${JSON.stringify(entries)};
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache=await caches.open(CACHE);
  // Store the HTML under a stable local key, using the same served route.
  for(const path of FILES){
    const resp=await fetch(path==='/index.html'?'/' : path, {cache:'reload', credentials:'omit'});
    if(!resp.ok) throw new Error('Cannot cache '+path+' ('+resp.status+')');
    await cache.put(path, resp);
  }
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  await Promise.all((await caches.keys()).filter(k=>k.startsWith('fieldmerge-shell-') && k!==CACHE).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  const path=new URL(e.request.url).pathname;
  if(path.startsWith('/api/') || path==='/healthz') return;
  if(e.request.mode==='navigate' && (path==='/' || path==='/index.html')){
    e.respondWith(fetch(e.request).catch(async ()=>(await caches.open(CACHE)).match('/index.html')));
  }else if(FILES.includes(path)){
    e.respondWith((async ()=>(await (await caches.open(CACHE)).match(path))||fetch(e.request))());
  }
});
`);
