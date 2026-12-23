// Pico da microfauna no susto dos peixes: os mesmos quadros em N aberturas, mínimo por quadro (tira o ruído da máquina). uso: node peixe.mjs <S> <semente> <aberturas>
import { abrir } from './lib.mjs'; import { cpSync, readdirSync, readFileSync, writeFileSync, existsSync, symlinkSync } from 'node:fs';
const [S, sem = '42', N = '3'] = process.argv.slice(2);
for (const v of ['base', 'atual']) { const d = `${S}/wt-custo/${v}-med/web`; if (existsSync(`${d}/dist/pronto`)) continue; cpSync(`${S}/wt-custo/${v}/web/dist`, `${d}/dist`, { recursive: true }); if (!existsSync(`${d}/node_modules`)) { symlinkSync(`${S}/${v}/web/node_modules`, `${d}/node_modules`); symlinkSync(`${S}/${v}/web/package.json`, `${d}/package.json`); }
  const f = readdirSync(`${d}/dist/assets`).find((n) => /^index-.*\.js$/.test(n)); let t = readFileSync(`${d}/dist/assets/${f}`, 'utf8'); const a = 'if (!pausa) quadroDaMicrofauna(dt, eventosCorpo);'; if (t.split(a).length !== 2) throw new Error('ponto não achado ' + v);
  t = t.replace(a, '{ const t0 = window.__c.agora(); ' + a + ' window.__mf?.push(window.__c.agora() - t0); }'); writeFileSync(`${d}/dist/assets/${f}`, t); writeFileSync(`${d}/dist/pronto`, ''); }
const Q = { base: [], atual: [] }; let info = {};
for (let k = 0; k < +N; k++) for (const v of k % 2 ? ['atual', 'base'] : ['base', 'atual']) { const j = await abrir(`${S}/wt-custo/${v}-med`, { semente: +sem });
  const r = await j.ev(async () => { G.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 11 }); G.clima.forcar('limpo'); await __c.passar(1500, 1000 / 60); const b = document.getElementById('testeAguaPeixes'); b.click(); await __c.passar(3000, 1000 / 60); G.corpo._autoEspera = 1e9; const p = mundoPos(); window.__mf = [];
    for (let a = 0; a < 8; a++) { for (let s = 0; s < 60; s++) { por(p.x + Math.cos(a * Math.PI / 4) * s * 0.1, p.z + Math.sin(a * Math.PI / 4) * s * 0.1); __c.quadro(1000 / 60); } await new Promise((r) => setTimeout(r, 0)); por(p.x, p.z); await __c.passar(4000, 1000 / 60); }
    return { q: __mf, txt: b.textContent, p }; });
  Q[v].push(r.q); info[v] = [r.txt, r.p, r.q.length, j.erros.length]; await j.fechar(); }
for (const v in Q) { const m = Q[v][0].map((_, i) => Math.min(...Q[v].map((q) => q[i]))); const o = [...m].sort((a, b) => b - a); console.log(sem, v, JSON.stringify(info[v]), 'piores ms', o.slice(0, 8).map((x) => x.toFixed(2)).join(' '), 'p99', o[Math.floor(o.length / 100)].toFixed(2), 'média', (m.reduce((a, b) => a + b, 0) / m.length).toFixed(3)); }
process.exit(0);
