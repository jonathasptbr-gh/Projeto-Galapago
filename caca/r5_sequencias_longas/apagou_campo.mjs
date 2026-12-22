// Ela passeia sozinha num campo sem copa a 12 m e o sono acaba (sozinho, relógio 1×, sem toque nenhum).
// Apagada, ela fica com a pose de ANDAR no lugar? node apagou_passeando.mjs <semente>
import { abrir, save, leve } from './base.mjs';
const sem = +(process.argv[2] ?? 42);
const j = await abrir({ semente: sem, pref: { 'galapago-vida-v1': save(sem, { sono: .8 }) } }); await j.passar(200);
// 1) campo aberto: o ponto mais longe de qualquer árvore da janela
const pos = await j.ev(() => { const g = __GALAPAGO__, c = g.corpo, arv = c._religado.col.lista().filter((k) => k.tipo === "arvore"); let m = null; for (let x = 24; x < g.mundo.largura - 24; x++) for (let y = 24; y < g.mundo.alturaGrade - 24; y++) { if (g.mundo.bloqueio({ x, y }, "superficie") || g.profundidadeAgua(g.origem.x + x + .5, g.origem.y + y + .5) > .02) continue; let d = 1e9; for (const k of arv) d = Math.min(d, Math.hypot(k.a.x / 32 - x - .5, k.a.y / 32 - y - .5)); if (!m || d > m.d) m = { d, x: g.origem.x + x + .5, z: g.origem.y + y + .5, origemX: g.origem.x, origemZ: g.origem.y }; } return m; });
if (!pos.x) { console.log('sem ponto bem coberto', pos); process.exit(1); }
console.log('campo aberto', JSON.stringify(pos));
const por = async (sono) => { const s = JSON.parse(save(sem, { sono })); s.posicao = { semente: sem, olharX: 1, olharZ: 0, ...pos }; await j.ev((t) => { localStorage.setItem('galapago-vida-v1', t); Storage.prototype.setItem = () => {}; }, JSON.stringify(s)); await j.recarregar(); await leve(j); };
// 2) quando ela passeia ali (o sorteio do passeio é fixo): o sono é escolhido para acabar no meio de um passeio
await por(.5); const pas = await j.ev(async () => { const c = __GALAPAGO__.corpo, o = []; let t = 0, ini = null, q = 0; while (t < 22) { __caca.quadro(1000 / 60); t += 1 / 60; if (++q % 8 === 0) await new Promise((r) => setTimeout(r, 0)); if (c.autonomia === 'vagar') ini ??= t; else if (ini !== null) { if (t - ini > .5) o.push([ini, t]); ini = null; } } return o; });
console.log('passeios (s):', JSON.stringify(pas.map((p) => p.map((v) => +v.toFixed(1))))); let achou = null;
for (const [a, b] of pas.slice(0, 3)) { const sono = ((a + b) / 2) * .35 / 386; await por(sono);
  const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo; let t = 0, ap = null, moveu = 0, wk = 0, q = 0, ant = null, ini = null, soma = 0, fase = null; const w = g.world.wolf;
    while (t < 200) { __caca.quadro(1000 / 60); t += 1 / 60; if (++q % 8 === 0) await new Promise((r) => setTimeout(r, 0));
      if (ap === null && c.bloqueio.quieta) { ap = t; ini = { t: +t.toFixed(1), autonomia: c.autonomia, aviso: aviso() }; ant = P(); wk = 0; q = 0; }
      if (ap !== null) { const p = P(); moveu += Math.hypot(p[0] - ant[0], p[1] - ant[1]); ant = p; if (w.faseMarcha()?.clipe === 'Walk') wk++; const f = w.faseMarcha()?.fase; if (fase !== null && f < fase) soma++; fase = f; if (!c.bloqueio.quieta || t - ap > 170) break; } else if (t > 40) break; }
    return { ini, moveu: +moveu.toFixed(3), segundosApagada: +(q / 60).toFixed(1), segundosWalk: +(wk / 60).toFixed(1), voltasDoClipe: soma, aviso: aviso(), apagada: S().apagada }; });
  console.log('semente', sem, 'sono', sono.toFixed(4), JSON.stringify(r)); if (r.segundosWalk > 1) { achou = r; break; }
}
console.log(achou ? `ESPERADO: apagada, 0 s com o clipe de andar. OBTIDO: ${achou.segundosWalk} de ${achou.segundosApagada} s com o clipe Walk, saindo ${achou.moveu} m do lugar` : 'não reproduziu'); await j.fechar(); process.exit(0);
