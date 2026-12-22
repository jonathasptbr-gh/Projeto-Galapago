// Dois toques em ritmo calmo. ESPERADO: bote. OBTIDO por intervalo entre os dois "soltar" (cada toque dura 90 ms).
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const j = await abrir({ base: await servir(), semente: 42, largura: 360, altura: 640, pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-fogo': '1' } });
await j.passar(300);
await j.ev(() => { document.getElementById('baixarFomeSono').click(); const g = window.__GALAPAGO__; window.__ev = []; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); window.__ev.push(...e); return e; }; window.__s = () => JSON.parse(g.registro()).sobrevivencia; });
const ev = () => j.ev(() => window.__ev.splice(0)); const S = () => j.ev(() => window.__s());
const ela = () => j.ev(() => { const g = window.__GALAPAGO__; g.rig.camera.updateMatrixWorld(); const v = g.world.wolf.root.position.clone().project(g.rig.camera); return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2]; });
const tocar = async ([x, y], id) => { await j.toque('touchStart', [[x, y, id]]); await j.passar(90, 15); await j.toque('touchEnd', []); };
for (const alvo of ['ela', 'vazio']) for (const dt of [200, 260, 290, 320, 380, 450]) {
  if ((await S()).dormindo) { await tocar(await ela(), 9); await j.passar(500); }
  await ev(); const p = alvo === 'ela' ? await ela() : [80, 560];
  await tocar(p, 1); await j.passar(dt - 90, 10); const meio = (await S()).dormindo; const p2 = alvo === 'ela' ? await ela() : p;
  await tocar(p2, 2); const antes2 = (await S()).dormindo; await j.passar(600);
  const e = await ev(); console.log(`${alvo} intervalo ${dt} ms: bote ${e.some((x) => x.startsWith('bote:')) ? 'SIM' : 'NAO'}; dormindo ao soltar o 2o ${antes2} -> depois ${(await S()).dormindo}`);
  await j.passar(1500, 33);
}
// tiro duas vezes durante a carga
if (await j.ev(() => window.__s().dormindo)) await tocar(await ela(), 9);
await j.ev(() => document.getElementById('reporNecessidades').click()); await j.ev(() => document.getElementById('chamarCarnivoro').click()); await j.passar(1500, 33);
for (const [n, gap] of [[1, 0], [2, 310], [3, 310], [1, 0]]) {
  await j.ev(() => { document.getElementById('reporNecessidades').click(); const g = window.__GALAPAGO__; g.corpo.marcar('reativo:1'); }); await j.passar(200); await ev(); const a = await S();
  for (let k = 0; k < n; k++) { await tocar([60, 600], 3 + k); if (k < n - 1) await j.passar(gap - 90, 10); }
  await j.passar(900); const e = await ev(), b = await S();
  console.log(`tiro: ${n} toque(s) a ${gap} ms -> disparos ${e.filter((x) => x === 'tiro:disparo').length}; fome ${a.fome} -> ${b.fome} (gasto ${(a.fome - b.fome).toFixed(3)})`, e.filter((x) => !/marca|batida/.test(x)).join(','));
  await j.passar(1200, 33);
}
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
