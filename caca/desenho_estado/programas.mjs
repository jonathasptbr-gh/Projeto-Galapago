// Programas novos e recursos vivos ao longo de estações, noites, climas e fogo/habilidades (compilam em jogo?).
import { comecar } from '../janela/base.mjs';
const j = await comecar({ semente: 42, pref: { 'galapago-hab-cratera': '1', 'galapago-hab-fogo': '1' } });
await j.ev(() => { const r = window.__GALAPAGO__.pipeline.renderer; window.__p = new Set(r.info.programs.map(p => p.cacheKey)); window.__novos = () => { const o = []; for (const p of r.info.programs) if (!window.__p.has(p.cacheKey)) { window.__p.add(p.cacheKey); o.push(p.name + '/' + p.type + '|' + p.cacheKey.slice(-160).replace(/\s+/g, ' ')); } const m = r.info.memory; return { geo: m.geometries, tex: m.textures, prog: r.info.programs.length, novos: o }; }; });
const m = async (r) => console.log(r.padEnd(16), JSON.stringify(await j.ev(() => window.__novos())));
await j.passar(1500, 50); await m('base');
const S = await j.ev(() => { const t = window.__GALAPAGO__.tempo; return [t.segundos, Object.getOwnPropertyNames(Object.getPrototypeOf(t)), JSON.stringify(t.estado())]; }); console.log(S);
for (const v of ['noite', 1, 2, 3]) { await j.ev((v) => { const t = window.__GALAPAGO__.tempo; if (v === 'noite') t.definirVelocidade(60); else { t.definirVelocidade(1); t.pularPara(v); } }, v).catch(e => console.log(e.message.slice(0, 200))); await j.passar(v === 'noite' ? 12000 : 1500, 50); await m('tempo ' + v + ' ' + await j.ev(() => { const e = window.__GALAPAGO__.tempo.estado(); return e.nomeEstacao + e.hora.toFixed(0); })); }
await j.ev(() => window.__GALAPAGO__.tempo.definirVelocidade(1));
const ops = await j.ev(() => { const c = window.__GALAPAGO__.clima; return [Object.getOwnPropertyNames(Object.getPrototypeOf(c)), Object.keys(c)]; }); console.log(JSON.stringify(ops));
console.log([...new Set(j.erros)].slice(0, 5)); await j.fechar(); process.exit(0);
