// Árvores queimadas; ela se afasta e volta: pássaros pousam na copa que não existe mais? (e foto)
import { abrir } from '../relevo_fogo/servir.mjs';
const j = await abrir({ semente: 42, largura: 420, altura: 640 });
await j.ev(() => {
  const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 9 }); g.clima.forcar('limpo');
  const v = Map.prototype.values; Map.prototype.values = function () { for (const b of v.call(this)) { if (b && b.esp && 'poleiroY' in b) window.bichos = this; break; } return v.call(this); };
  window.lista = () => { const f = g.fogo, l = g.corpo.pos, r = (n) => n === null ? null : +n.toFixed(2); return [...v.call(window.bichos)].filter((b) => b.esp === 'passaro' && b.arvore).map((b) => { const c = { x: Math.floor(b.arvore.x) - f.origem[0], y: Math.floor(b.arvore.z) - f.origem[1] }; const i = f.dentro(c) ? f.indice(c) : -1; return { id: b.id, x: r(b.x), z: r(b.z), y: r(b.poleiroY), est: b.estado, ax: b.arvore.x, az: b.arvore.z, umid: i >= 0 ? r(f.umidadeBase[i]) : null, q: i >= 0 && f.copaQueimada(i), dTronco: r(Math.hypot(b.x - b.arvore.x, b.z - b.arvore.z)), acimaDoChao: r(b.poleiroY - g.cenaJanela.alturaChao(b.x, b.z)), dEla: r(Math.hypot(b.x - g.origem.x - l.x / 32, b.z - g.origem.y - l.y / 32)) }; }); };
});
await j.por(170, -90); await j.jogar(2500);
const antes = (await j.ev(() => window.lista())).filter((b) => b.umid !== null && b.umid < 0.5);
console.log('poleiros', antes.length);
await j.ev((l) => { const g = window.__GALAPAGO__; for (const a of l) g.corpo.impactos.push({ x: (a.ax - g.origem.x) * 32, y: (a.az - g.origem.y) * 32 }); g.corpo.tiroComElemento = true; }, antes);
await j.jogar(28000, 50);
console.log('logo depois do fogo', JSON.stringify((await j.ev(() => window.lista())).filter((b) => b.q)), 'copas queimadas', await j.ev((l) => { const f = window.__GALAPAGO__.fogo; return l.filter((a) => { const c = { x: Math.floor(a.ax) - f.origem[0], y: Math.floor(a.az) - f.origem[1] }; return f.dentro(c) && f.copaQueimada(f.indice(c)); }).length; }, antes));
await j.por(145, -90); await j.jogar(1500, 50);
await j.por(166, -88); await j.jogar(2500, 50);
const m = (await j.ev(() => window.lista())).filter((b) => b.q);
console.log('ao voltar, pássaros em copa queimada (ESPERADO 0)', m.length, JSON.stringify(m));
if (m.length) { const b = m[0]; await j.por(b.x - 1, b.z + 6); await j.ev(() => { window.__caca.desenho = true; }); await j.jogar(600); console.log(JSON.stringify((await j.ev(() => window.lista())).filter((x) => x.id === b.id))); await j.page.screenshot({ path: new URL('./passaro.png', import.meta.url).pathname });
  // Projeta o pássaro na tela
  console.log(await j.ev((b) => { const c = window.__GALAPAGO__.rig.camera; const p = c.position.clone().set(b.x, b.y, b.z).project(c); return [(p.x + 1) * 210, (1 - p.y) * 320]; }, b)); }
console.log(j.erros); await j.fechar(); process.exit(0);
