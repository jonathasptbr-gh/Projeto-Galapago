// SOBREVIVÊNCIA ligada: (1) o bote POR CIMA de uma faixa de fogo de 1 m; (2) parada depois de atirar, ela passeia sozinha para dentro do fogo?
import { abrir } from '../relevo_fogo/servir.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-sobrevivencia': '1' } });
await j.ev(() => {
  const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 10 }); g.clima.forcar('limpo');
  window.S = () => { const s = JSON.parse(g.registro()).sobrevivencia; return { vida: s.vida, queimaduraS: s.queimaduraS, ligada: s.ligada, dormindo: s.dormindo }; };
  // chão plano, seco e sem árvore em volta
  window.plano = (R) => { const m = g.mundo, f = g.fogo, vs = g.vegetacao.arvores, out = []; for (let z = 24; z < 56; z++) for (let x = 24; x < 56; x++) { const X = g.origem.x + x + .5, Z = g.origem.y + z + .5; let ok = true, h0 = g.cenaJanela.alturaChao(X, Z); for (let b = -R; b <= R && ok; b++) for (let a = -R; a <= R && ok; a++) { const c = { x: x + a, y: z + b }; if (m.bloqueio(c, 'chao') || !m.andavel(c, 'superficie') || Math.abs(g.cenaJanela.alturaChao(X + a, Z + b) - h0) > .35 || f.umidadeBase[f.indice(c)] > .5) ok = false; } if (ok && !vs.some((v) => Math.hypot(v.x - X, v.z - Z) < R)) out.push({ x: X, z: Z }); } return out; };
});
console.log('estado', await j.ev(() => window.S()));
const l = await j.ev(() => window.plano(3)); console.log('lugares', l.length);
const p = l[l.length >> 1];
// (1)
await j.por(Math.floor(p.x) - 0.45, p.z, 1, 0); await j.jogar(300);
const r = await j.ev((p) => { const g = window.__GALAPAGO__, f = g.fogo; const cx = Math.floor(p.x) - g.origem.x, cz = Math.floor(p.z) - g.origem.y; for (let z = cz - 2; z <= cz + 2; z++) for (let i = 0; i < 3; i++) f.resta[['capim', 'arbusto', 'arvore'][i]][f.indice({ x: cx - 1, y: z })] = f.resta[['capim', 'arbusto', 'arvore'][i]][f.indice({ x: cx + 1, y: z })] = 0; for (let z = cz - 2; z <= cz + 2; z++) f.acender({ x: cx, y: z }); return { cmd: g.corpo.comandar({ acao: 'pular' }, g.mundo, g.alvos), cx, cz }; }, p);
console.log(r);
for (let k = 0; k < 60; k++) { await j.passar(1000 / 60); const s = await j.ev((r) => { const g = window.__GALAPAGO__, c = g.corpo; const cel = g.mundo.celulaDe(c.pos); return { x: +(c.pos.x / 32 - r.cx).toFixed(2), noAr: c.noAr(), alt: +((c.alturaPulo?.() ?? c.altura?.() ?? 0) / 32).toFixed(2), emFogo: g.fogo.estado(cel), vida: window.S().vida }; }, r); if (s.emFogo === 'queimando' || k % 10 === 0) console.log(k, JSON.stringify(s)); }
console.log('depois do bote', await j.ev(() => window.S()));
console.log(j.erros); await j.fechar(); process.exit(0);
