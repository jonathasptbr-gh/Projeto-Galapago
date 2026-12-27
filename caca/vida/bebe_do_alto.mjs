// Ela parada no alto do barranco, com a água a mais de 1 u abaixo (ponto achado por vida_beira_altura.test.ts): bebe?  Uso: node bebe_do_alto.mjs <semente> <x> <z>
import { abrir, instalar, save } from './ap.mjs';
const [sem, x, z] = process.argv.slice(2).map(Number), oX = Math.round((x - 40) / 16) * 16, oZ = Math.round((z - 40) / 16) * 16;
const j = await abrir({ semente: sem, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(sem, { sede: .3 }, {}, { semente: sem, origemX: oX, origemZ: oZ, x, z, olharX: 0, olharZ: 1, gerador: 0 }) } });
await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; });
await j.ev(([x, z]) => { const g = window.__GALAPAGO__, px = g.mundo.celulaPx; g.corpo.pos = { x: (x - g.origem.x) * px, y: (z - g.origem.y) * px }; g.corpo._autoEspera = 99; }, [x, z]);
for (let k = 0; k < 5; k++) { await j.passar(1000, 50); console.log(await j.ev(() => { const g = window.__GALAPAGO__, px = g.mundo.celulaPx, P = window.P(), h = (X, Z) => g.mundo.alturaEm({ x: (X - g.origem.x) * px, y: (Z - g.origem.y) * px }); let perto = 9, dif = null;
  for (let a = 0; a < 64; a++) for (let r = 0; r <= 1.21; r += .1) { const X = P[0] + Math.cos(a / 64 * 6.2832) * r, Z = P[1] + Math.sin(a / 64 * 6.2832) * r, c = { x: Math.floor(X - g.origem.x), y: Math.floor(Z - g.origem.y) }; if (!g.agua.dentro(c)) continue; const i = g.agua.indice(c); if (g.agua.agua[i] > .01 && g.profundidadeAgua(X, Z) > .01) { const d = Math.abs(g.agua.chao[i] + g.agua.agua[i] - h(P[0], P[1])); if (d < perto) { perto = d; dif = g.agua.chao[i] + g.agua.agua[i] - h(P[0], P[1]); } } }
  return `em ${P.map((v) => v.toFixed(1))}; sede ${window.S().sede}; aviso "${window.aviso()}"; a água mais perto em altura está a ${dif?.toFixed(2)} u dela`; })); }
await j.fechar(); process.exit(0);
