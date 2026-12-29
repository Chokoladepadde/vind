import { createHash } from 'node:crypto';
import preact from '@preact/preset-vite';
import { type Plugin, defineConfig } from 'vite';

// Only this app's own files may run, and data may only go to Supabase.
const CSP = "default-src 'self'; connect-src 'self' https://*.supabase.co; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'";
const csp: Plugin = {
  name: 'csp', apply: 'build',
  transformIndexHtml: (html) => html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
};
// Offline: every build gets its own cache, and the old one is removed when the new version takes over.
const offline: Plugin = {
  name: 'offline', apply: 'build',
  generateBundle(_o, bundle) {
    const files = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html' && !/\.woff2$/.test(f) || /latin-wght/.test(f)).map((f) => './' + f), './icon.svg', './manifest.webmanifest'];
    const id = createHash('sha256').update(files.join()).digest('hex').slice(0, 10);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const C='vind-${id}',F=${JSON.stringify(files)};
addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('vind-')&&x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
if(e.request.mode==='navigate')e.respondWith(fetch(e.request).then(r=>{if(r.ok){const k=r.clone();e.waitUntil(caches.open(C).then(c=>c.put('./',k)))}return r}).catch(()=>caches.match('./')));
else e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)))});
` });
  },
};
export default defineConfig({ base: './', plugins: [preact(), csp, offline] });
