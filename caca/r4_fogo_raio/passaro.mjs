// Pássaro pousado numa copa que queimou: continua (ou volta) no poleiro, no ar?
import { abrir } from '../relevo_fogo/servir.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), largura: 400, altura: 700 });
await j.ev(() => {
  const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 9 }); g.clima.forcar('limpo');
  // pega o Map dos bichos pelo primeiro acesso do jogo
  const v = Map.prototype.values; Map.prototype.values = function () { for (const b of v.call(this)) { if (b && b.esp && 'poleiroY' in b) window.bichos = this; break; } return v.call(this); };
  window.lista = () => { const f = g.fogo; const l = g.corpo.pos; return [...v.call(window.bichos)].filter((b) => b.esp === 'passaro').map((b) => { const c = b.arvore ? { x: Math.floor(b.arvore.x) - f.origem[0], y: Math.floor(b.arvore.z) - f.origem[1] } : null; const i = c && f.dentro(c) ? f.indice(c) : -1; const r = (n) => n === null ? null : +n.toFixed(2); return { id: b.id, x: r(b.x), z: r(b.z), y: r(b.poleiroY), est: b.estado, ax: b.arvore && b.arvore.x, az: b.arvore && b.arvore.z, umid: i >= 0 ? r(f.umidadeBase[i]) : null, copaQueimada: i >= 0 ? f.copaQueimada(i) : null, dTronco: b.arvore ? r(Math.hypot(b.x - b.arvore.x, b.z - b.arvore.z)) : null, chao: r(g.cenaJanela.alturaChao(b.x, b.z)), dEla: r(Math.hypot(b.x - g.origem.x - l.x / 32, b.z - g.origem.y - l.y / 32)) }; }); };
});
await j.jogar(1500);
let l = await j.ev(() => window.lista()); console.log('no começo', l.length);
let alvos = [];
const arvs = await j.ev(() => window.__GALAPAGO__.vegetacao.arvores.map((v) => ({ x: v.x, z: v.z })).filter((v) => { const o = window.__GALAPAGO__.origem; return v.x - o.x > 25 && v.x - o.x < 55 && v.z - o.y > 25 && v.z - o.y < 55; }));
for (let k = 0; k < 8 && !alvos.length; k++) { const a = arvs[(k * 7) % arvs.length]; await j.por(a.x + 5, a.z + 5); await j.jogar(1000); l = await j.ev(() => window.lista()); alvos = l.filter((b) => b.y !== null && b.umid !== null && b.umid < 0.5 && b.est === 'livre'); }
console.log('com poleiro', alvos);
const a = alvos[0];
await j.ev((a) => { const g = window.__GALAPAGO__, c = g.corpo; c.pos = { x: (a.x + 4 - g.origem.x) * 32, y: (a.z + 4 - g.origem.y) * 32 }; c.efeitos.push({ tipo: 'tiro', pos: { x: (a.ax - g.origem.x) * 32, y: (a.az - g.origem.y) * 32 }, dir: { x: 1, y: 0 }, velocidade: 300, alcance: 4, andado: 0, raio: 4 }); c.tiroComElemento = true; }, a);
for (let s = 0; s < 60; s += 6) { await j.jogar(6000, 33); const m = (await j.ev(() => window.lista())).filter((b) => b.copaQueimada || b.id === a.id); console.log(s + 6, 's', JSON.stringify(m)); }
if (process.argv[3]) { await j.ev(() => { window.__caca.desenho = true; }); await j.passar(100); await j.page.screenshot({ path: new URL('./passaro.png', import.meta.url).pathname }); }
console.log(j.erros); await j.fechar(); process.exit(0);
