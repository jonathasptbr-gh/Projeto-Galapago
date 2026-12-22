import { abrir as a } from '../jogo.mjs';
import { servir } from '../clima_tempo/servidor.mjs';
export const abrir = async (o = {}) => a({ pref: { 'galapago-sobrevivencia': '1' }, ...o, base: await servir() });
export const est = (j) => j.ev(() => {
  const g = window.__GALAPAGO__, c = g.corpo, o = g.origem, s = g.superficie, r = JSON.parse(g.registro());
  const x = o.x + c.pos.x / 32, z = o.y + c.pos.y / 32, m = (a) => +(a.reduce((p, q) => p + q, 0) / a.length).toFixed(3);
  const cl = g.clima.atualizar(g.tempo.estado());
  return { x: +x.toFixed(2), z: +z.toFixed(2), y: +(g.world.wolf.root.position.y + g.world.wolf.foot).toFixed(3), est: c.estado, ar: c.noAr(), prof: +g.profundidadeAgua(x, z).toFixed(3),
    t: Math.round(g.tempo.segundos), hora: +g.tempo.estado().hora.toFixed(2), dia: g.tempo.estado().dia, clima: cl.tipo, chuva: +cl.chuva.toFixed(2), neveCeu: +cl.neve.toFixed(2),
    neve: m(s.neve), umid: m(s.umidade), serap: m(s.serapilheira), cheia: +(g.agua.sobeCheia ?? 0).toFixed(3), fogo: g.fogo.nAtivos, ed: g.edicoesRelevo.length, origem: [o.x, o.y], vida: r.sobrevivencia };
});
export const curto = (e) => { const { vida: v, ...r } = e; return JSON.stringify({ ...r, v: v && [v.vida, v.fome, v.sede, v.sono, v.dormindo, v.fase, v.relatorio] }); };
export const por = (j, x, z) => j.ev(([x, z]) => { const g = window.__GALAPAGO__, o = g.origem; g.corpo.cancelarRota(); g.corpo.pos = { x: (x - o.x) * 32, y: (z - o.y) * 32 }; }, [x, z]);
