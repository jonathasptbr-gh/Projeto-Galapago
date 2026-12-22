// custo do quadro e erros com 0 / 255 crateras guardadas ao longo do caminho
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const n = Number(process.argv[2]); const base = await servir();
let s = 7; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
const relevo = Array.from({ length: n }, () => ({ x: +(r() * 220 + 112).toFixed(2), z: +(r() * 78 - 127).toFixed(2), raio: 3, altura: -0.8 }));
const save = JSON.stringify({ versao: 2, gerador: 2, semente: 42, posicao: [0, 0], edits: {}, relevo });
const t0 = Date.now(); const j = await abrir({ base, semente: 42, pref: { 'galapago-save-42': save } });
console.log('boot ms', Date.now() - t0, 'edições', await j.ev(() => window.__GALAPAGO__.edicoesRelevo?.length ?? window.__GALAPAGO__.edicoesRelevo().length), 'origem', await j.ev(() => window.__GALAPAGO__.origem));
const m = await j.ev(async () => {
  const i = document.createElement('iframe'); document.body.append(i); const p = i.contentWindow.performance; const ms = []; const g = window.__GALAPAGO__; let trocas = 0, o = g.origem.x;
  for (let q = 0; q < 500; q++) { g.corpo.pos.x += 5 * 32 / 30; const a = p.now(); window.__caca.quadro(33.3); ms.push(p.now() - a); if (g.origem.x !== o) { trocas++; o = g.origem.x; } if (q % 2 === 0) await new Promise(r => setTimeout(r, 0)); }
  ms.sort((a, b) => a - b); return { med: ms[250].toFixed(1), p95: ms[475].toFixed(1), max: ms.at(-1).toFixed(0), trocas, geo: g.pipeline.renderer.info.memory.geometries };
});
console.log(n, m, 'erros', j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
