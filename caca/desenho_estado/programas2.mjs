// Programas novos e recursos vivos ao longo de estações, noites, climas e fogo/habilidades (compilam em jogo?).
import { comecar } from '../janela/base.mjs';
const j = await comecar({ semente: 42, pref: { 'galapago-hab-cratera': '1', 'galapago-hab-fogo': '1' } });
await j.ev(() => { const r = window.__GALAPAGO__.pipeline.renderer; window.__p = new Set(r.info.programs.map(p => p.cacheKey)); window.__novos = () => { const o = []; for (const p of r.info.programs) if (!window.__p.has(p.cacheKey)) { window.__p.add(p.cacheKey); o.push(p.name + '/' + p.type + '|' + p.cacheKey.slice(-160).replace(/\s+/g, ' ')); } const m = r.info.memory; return { geo: m.geometries, tex: m.textures, prog: r.info.programs.length, novos: o }; }; });
const m = async (r) => console.log(r.padEnd(16), JSON.stringify(await j.ev(() => window.__novos())));
await j.passar(1500, 50); await m('base');
for (let i = 0; i < 5; i++) { await j.ev(() => window.__GALAPAGO__.editarRelevo('cratera')); for (let k = 0; k < 10; k++) { await j.passar(150, 50); await new Promise(r => setTimeout(r, 50)); } await m('cratera ' + i); await j.ev(() => { const w = window.__jan; w.ir(1, 0.2, 6); }); await j.passar(1500, 50); }
await j.ev(() => window.__GALAPAGO__.editarRelevo('aterro')); await j.passar(1500, 50); await m('aterro');
for (const c of ['chuva', 'tempestade', 'neve', 'neblina', 'limpo']) { await j.ev((c) => window.__GALAPAGO__.clima.forcar(c), c).catch(e => console.log(e.message.slice(0, 120))); await j.passar(3000, 50); await m(c); }
for (const [w, h] of [[480, 240], [240, 480]]) { await j.page.setViewportSize({ width: w, height: h }); await new Promise(r => setTimeout(r, 700)); await j.passar(300, 50); await m('giro'); }
console.log([...new Set(j.erros)].slice(0, 5)); await j.fechar(); process.exit(0);
