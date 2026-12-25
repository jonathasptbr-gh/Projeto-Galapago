// REPL do navegador: POST com corpo de função async (p, vars) => ...
import http from 'node:http';
import { abrirChromium, abrirPreview } from '../../../../tools/navegador.mjs';
const [,, porta='7001', est='outono', larg='412', alt='915', url=''] = process.argv;
const base = url || await abrirPreview(); const b = await abrirChromium();
const p = await b.newPage({ viewport: { width: +larg, height: +alt } });
const log=[]; p.on('console', m=>log.push(m.type()+' '+m.text().slice(0,600))); p.on('pageerror', e=>log.push('ERR '+e.message));
await p.goto(`${base}?ensaio=1&debug=1`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300000 });
const info = await p.evaluate(async e => { const m=__GALAPAGO__.mapaTestes(); return m.visitar(m.cfg.estacoes.find(s=>s.id===e)); }, est);
console.log('PRONTO', JSON.stringify(info));
http.createServer(async (q,r)=>{ let s=''; for await (const c of q) s+=c;
  log.length=0; try { const f=new Function('p','b','return (async()=>{'+s+'})()'); const v=await f(p,b); r.end((typeof v==='string'?v:JSON.stringify(v,null,1)??'')+(log.length?'\nLOG '+[...new Set(log)].slice(0,12).join('\n'):'')); } catch(e){ r.end('FALHA '+e.stack+'\n'+log.slice(0,8).join('\n')); } }).listen(+porta);
