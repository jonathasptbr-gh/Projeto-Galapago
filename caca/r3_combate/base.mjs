import { abrir as ab } from '../jogo.mjs';
import { servir } from '../quadro/servir.mjs';
// abre com SOBREVIVÊNCIA; j.fogo liga FOGO/CRATERA pela preferência do seletor
export const abrir = async (o = {}) => {
  const j = await ab({ largura: 480, altura: 480, ...o, pref: { 'galapago-sobrevivencia': '1', ...(o.pref ?? {}) }, base: await servir() });
  await j.ev(() => {
    const p = __GALAPAGO__.pipeline; p.compilarFaltantes = () => 0; p.render = (s, c) => { c.updateMatrixWorld(); };
    window.T = {
      ev: [], reg: () => JSON.parse(__GALAPAGO__.registro()),
      clicar: (id) => document.getElementById(id).click(),
      bicho: (i) => { const a = __GALAPAGO__.alvos.find((x) => x.id === 'reativo:' + i); return a && a.travavel ? { x: a.pos.x, y: a.pos.y } : null; },
      tela: (p) => { const g = __GALAPAGO__, v = g.rig.focus.clone(); const wx = g.origem.x + p.x / 32, wz = g.origem.y + p.y / 32;
        v.set(wx, g.world.wolf.root.position.y, wz).project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
    };
    const c = __GALAPAGO__.corpo, d = c.drenarEventos.bind(c);
    c.drenarEventos = () => { const e = d(); for (const x of e) T.ev.push([Math.round(performance.now()), x]); return e; };
  });
  j.eventos = () => j.ev(() => T.ev.splice(0));
  j.perigo = () => j.ev(() => { const r = T.reg(); return { c: r.perigo?.cacadores, presa: r.perigo?.presa, s: (({ fome, sede, sono, vida, queimaduraS, dormindo, apagada, comeu }) => ({ fome, sede, sono, vida, queimaduraS, dormindo, apagada, comeu }))(r.sobrevivencia ?? {}) }; });
  j.toqueEm = async (x, y, ms = 60) => { await j.toque('touchStart', [[x, y, 1]]); await j.passar(ms); await j.toque('touchEnd', []); };
  // toque real no bicho i (0 presa, 1 carnívoro, 2 herbívoro)
  j.tocarBicho = async (i) => { const t = await j.ev((i) => { const b = T.bicho(i); return b && T.tela(b); }, i); if (!t) return null; await j.toqueEm(...t); return t; };
  // traço real que leva a PONTA ao bicho i (laço fechado pelo próprio traço)
  j.tracarAte = async (i, x0 = 120, y0 = 300, passos = 40) => {
    let p = [x0, y0]; await j.toque('touchStart', [[...p, 1]]); let r = null;
    for (let k = 0; k < passos; k++) {
      r = await j.ev((i) => { const g = __GALAPAGO__, b = i < 0 ? T.destino : T.bicho(i); if (!b) return null; const t = g.corpo.traco.length ? g.corpo.traco[g.corpo.traco.length - 1] : g.corpo.pos; const a = T.tela(t), c = T.tela(b); return { dx: c[0] - a[0], dy: c[1] - a[1], d: Math.hypot(b.x - t.x, b.y - t.y) / 32 }; }, i);
      if (!r || (r.d < 0.4 && k > 2)) break;
      const l = Math.hypot(r.dx, r.dy) || 1, m = Math.min(k < 2 ? 18 : l * 0.5, 22);
      p = [p[0] + (r.dx / l) * m, p[1] + (r.dy / l) * m];
      await j.toque('touchMove', [[...p, 1]]); await j.passar(17);
    }
    await j.toque('touchEnd', []); return r;
  };
  return j;
};
export const fim = async (j) => { if (j.erros.length) console.log('erros', j.erros.slice(0, 3)); await j.fechar(); process.exit(0); };
