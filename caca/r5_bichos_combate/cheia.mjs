// O herbívoro e a manada (lugar natural, água a 3 m) quando o rio enche. Esperado: saem da água ou somem; ninguém fica parado no fundo.
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42) }); await j.passar(500);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, out = [], p0 = F.pos(); const reg = () => JSON.parse(g.registro()).perigo.cacadores.herbivoro;
  F.clic('relogioTeste'); F.clic('relogioTeste'); let h = null; let s = 0;
  for (; s < 30 && !(h = reg()); s++) { F.ir(p0.x + Math.cos(s * 2.4) * (6 + s), p0.z + Math.sin(s * 2.4) * (6 + s)); for (let k = 0; k < 15; k++) c.quadro(100); await new Promise((r) => setTimeout(r, 0)); }
  if (!h) return 'sem herbívoro';
  F.clic('relogioTeste'); F.clic('relogioTeste');
  const G = g.scene.children.find((o) => o.type === 'Group' && o.children[0]?.material?.color?.getHex?.() === 0x8b7355); const M = g.scene.children.filter((o) => o.isMesh && o.material?.color?.getHex?.() === 0x806a4e);
  // ela a 13 m do lugar, no seco
  const alvo = (() => { for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, x = h.lugar[0] + Math.cos(a) * 13, z = h.lugar[1] + Math.sin(a) * 13; if (g.profundidadeAgua(x, z) < 0.01 && g.mundo.andavel({ x: Math.floor(x - g.origem.x), y: Math.floor(z - g.origem.y) }, 'superficie')) return [x, z]; } })(); F.ir(...alvo); for (let k = 0; k < 30; k++) c.quadro(33);
  const ler = (t) => { const q = [G, ...M].map((o) => +g.profundidadeAgua(o.position.x, o.position.z).toFixed(2)); out.push({ t, cheia: +g.agua.sobeCheia.toFixed(2), estado: reg()?.estado, pos: [+G.position.x.toFixed(1), +G.position.z.toFixed(1)], aguaNoHerbivoro: q[0], aguaNaManada: q.slice(1).join('/'), acimaDaCabeca: q.map((_, i) => { const o = [G, ...M][i]; return +(g.profundidadeAgua(o.position.x, o.position.z)).toFixed(2); }).filter((v) => v > 0.8).length, naTela: [G, ...M].filter((o) => o.visible && F.tela(o.position.x, o.position.y, o.position.z)).length }); };
  ler('seco'); g.clima.forcar('tempestade'); for (let k = 0; k < 30; k++) c.quadro(33); g.simularChuva(1, 170); for (let k = 0; k < 60; k++) c.quadro(33); ler('cheia');
  for (let q = 0; q < 6; q++) { for (let k = 0; k < 90; k++) c.quadro(33); await new Promise((r) => setTimeout(r, 0)); ler('+' + (q + 1) * 3 + ' s'); }
  return out;
});
console.log(r); console.log(j.erros); await j.fechar(); process.exit(0);
