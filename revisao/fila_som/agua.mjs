// R30: volume da água em pontos secos perto de rio (antes × novo), andando pela margem e depois de 60 s de chuva; e longe do rio na chuva.
import { abrirSom } from './apoio.mjs';
const sem = Number(process.argv[2] ?? 42);
const j = await abrirSom({ semente: sem });
await j.clicar('climaForcado');
const P = await j.ev(() => {
  const g = window.__GALAPAGO__, o = g.origem, W = g.agua.largura, H = g.agua.altura, rio = [], perto = [], longe = [];
  for (let z = 4; z < H - 4; z++) for (let x = 4; x < W - 4; x++) { const X = o.x + x, Z = o.y + z; if (g.profundidadeAgua(X, Z) > 0.05) rio.push([X, Z, Math.hypot(...g.correnteAgua(X, Z))]); }
  for (let z = 26; z < H - 26; z += 2) for (let x = 26; x < W - 26; x += 2) { const X = o.x + x, Z = o.y + z; if (g.profundidadeAgua(X, Z) > 0) continue; let d = 1e9, v = 0; for (const r of rio) { const q = Math.hypot(r[0] - X, r[1] - Z); if (q < d) { d = q; v = r[2]; } } (d < 8 ? perto : longe).push([X, Z, +d.toFixed(1), +v.toFixed(2)]); }
  const n = (l, k) => l.filter((_, i) => i % Math.max(1, Math.ceil(l.length / k)) === 0);
  return { W, H, nrio: rio.length, np: perto.length, nl: longe.length, perto: n(perto, 10), longe: n(longe, 8) };
});
console.log('janela', P.W, P.H, 'água', P.nrio, 'perto', P.np, 'longe', P.nl);
const medir = async (pts) => { const r = []; for (const [x, z] of pts) { await j.ir(x, z); await j.passar(6000, 50); const c = await j.camadas(); r.push({ agua: c.agua.alvo, corte: c.agua.corte, cor: c.corredeira?.alvo, vento: c.vento.alvo }); } return r; };
const novo = await medir(P.perto);
await j.clicar('testeSomAmbiente'); const velho = await medir(P.perto); await j.clicar('testeSomAmbiente');
await j.ev(() => window.__GALAPAGO__.simularChuva(0.95, 60));
const chuva = await medir(P.perto.slice(0, 10)), chuvaLonge = await medir(P.longe);
console.log('perto do rio: x,z | dist, v | ANTES agua | NOVO agua+corredeira | NOVO depois da chuva');
P.perto.forEach((p, i) => console.log(p.join(' '), '|', velho[i].agua.toFixed(2), velho[i].corte, '|', novo[i].agua.toFixed(3), novo[i].corte, '+', novo[i].cor.toFixed(3), '|', chuva[i].agua.toFixed(3), chuva[i].corte, '+', chuva[i].cor.toFixed(3)));
console.log('longe do rio, depois da chuva:'); P.longe.forEach((p, i) => console.log(p.join(' '), '|', chuvaLonge[i].agua.toFixed(3), '+', chuvaLonge[i].cor.toFixed(3)));
await j.clicar('testeCorredeira'); for (let k = 0; k < 12; k++) await j.passar(1000, 50);
const c = await j.camadas(); console.log('na corredeira:', await j.ev(() => document.getElementById('testeCorredeira').textContent), c.agua.alvo, c.corredeira.alvo);
const conta = async (rot) => { await j.passar(3000, 17); const a = await j.ev(() => [window.__som.autom, window.__GALAPAGO__.som().custoMs, window.__GALAPAGO__.som().quadros]); await j.passar(10000, 17); const b = await j.ev(() => [window.__som.autom, window.__GALAPAGO__.som().custoMs, window.__GALAPAGO__.som().quadros]); console.log(rot, 'automações/quadro', ((b[0] - a[0]) / (b[2] - a[2])).toFixed(2)); };
await conta('NOVO parado'); await j.clicar('testeSomAmbiente'); await conta('ANTES parado'); await j.clicar('testeSomAmbiente');
await j.ev(() => window.__GALAPAGO__.clima.forcar('tempestade', 0)); await j.passar(8000, 50); console.log('tempestade NOVO', JSON.stringify(await j.vol())); await j.clicar('testeSomAmbiente'); await j.passar(3000, 50); console.log('tempestade ANTES', JSON.stringify(await j.vol()));
console.log('pico e rms das gravações', JSON.stringify(await j.ev(async () => { const c = new OfflineAudioContext(1, 1, 44100), o = {}; for (const n of ['vento', 'chuva', 'rio', 'passaros', 'insetos']) { const url = performance.getEntriesByType('resource').map((r) => r.name).find((u) => u.includes('audio/' + n + '.')); const b = await c.decodeAudioData(await (await fetch(url)).arrayBuffer()); const d = b.getChannelData(0); let m = 0, s = 0; for (const x of d) { m = Math.max(m, Math.abs(x)); s += x * x; } o[n] = [+m.toFixed(2), +Math.sqrt(s / d.length).toFixed(3)]; } return o; }).catch((e) => String(e))));
console.log('erros', j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
