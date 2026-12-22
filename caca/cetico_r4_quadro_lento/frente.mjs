// Cético: duas crateras por TOQUE REAL (segurar, traço curto, segurar) com RELÓGIO REAL (nada virtual). Só o ponto de partida é posto.
// Cada tentativa: classe da 2ª cratera em relação aos chunks na fila da 1ª: anel (alcança dados, não pede), toca (pede de novo), fora.
// uso: toque.mjs semente tentativas espera_ms_antes_da_2a  (espera grande = controle: a 1ª já trocou)
import { abrir } from '../jogo.mjs'; import { servir } from '../quadro/servir.mjs';
const [sem = 5, N = 8, ESP = 0, ATR = 0] = process.argv.slice(2).map(Number);
const j = await abrir({ base: await servir(), semente: sem, relogio: false, pref: { 'galapago-camera-auto': '0', 'galapago-hab-cratera': '1' } });
await j.ev((A) => { const pm = Worker.prototype.postMessage; Worker.prototype.postMessage = function (d, t) { if (d?.soChunks && A) { setTimeout(() => pm.call(this, d, t), A); return; } return pm.call(this, d, t); }; const l = console.log; console.log = (...a) => { if (a[0] === 'GALAPAGO_RELEVO') (window.__ms ??= []).push(a[1].ms); l(...a); }; }, ATR);
const dorme = (t) => j.page.waitForTimeout(t);
await j.ev(() => { const g = __GALAPAGO__; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, hora: 11 }); g.pipeline.render = () => {};
  const c = g.cenaJanela, v = c.processarRefeitos; window.__r = []; c.processarRefeitos = function (o) { if (!c.refeitosPendentes) return v.call(c, o); const t = performance.now(), n = v.call(c, o); __r.push([t, performance.now() - t, c.refeitosPendentes]); return n; };
  window.__sel = []; let n = g.edicoesRelevo.length; const ver = () => { const e = g.edicoesRelevo; if (e.length > n) { n = e.length; const s = e[n - 1], pend = []; for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) { const cx = Math.floor(s.x / 16) + x, cz = Math.floor(s.z / 16) + z; if (c.refeitoPendente(cx, cz)) pend.push([cx, cz]); } __sel.push({ x: s.x, z: s.z, t: performance.now(), pend }); } requestAnimationFrame(ver); }; ver(); });
await dorme(4000);
const seco = await j.ev(() => { const g = __GALAPAGO__, m = g.janela, o = g.origem, l = []; for (let bx = Math.ceil((o.x + 18) / 16) * 16; bx < o.x + 66; bx += 16) for (let cz = Math.floor((o.y + 17) / 16); cz * 16 < o.y + 64; cz++) { const z = cz * 16 + 8; let ok = true; for (let a = -5; a < 12; a++) for (let b = -5; b <= 5; b++) if (m.celulas[z + b - o.y]?.[bx + a - o.x] !== '.' && m.celulas[z + b - o.y]?.[bx + a - o.x] === '~') ok = false; if (ok) l.push([bx, z]); } return l; });
console.log('lugares secos', seco.length);
const alc = (s, r, [cx, cz]) => s.x + r >= cx * 16 - 1 && s.x - r <= cx * 16 + 17 && s.z + r >= cz * 16 - 1 && s.z - r <= cz * 16 + 17;
const soma = {};
for (let k = 0; k < Math.min(N, seco.length); k++) {
  const [bx, z] = seco[k];
  await j.ev(([bx, z]) => { const g = __GALAPAGO__, o = g.origem, c = g.corpo; c.cancelarRota(); c.pos = { x: (bx - o.x) * 32, y: (z - o.y) * 32 }; c.olhar = { x: 1, y: 0 }; __r.length = 0; __sel.length = 0; }, [bx, z]);
  await dorme(500);
  await j.ev(() => { __GALAPAGO__.corpo.cancelarRota(); });
  const segura = async () => { await j.toque('touchStart', [[120, 440, 1]]); for (let q = 0; q < 14; q++) { await dorme(50); if (await j.ev((n) => __sel.length > n, segura.n)) break; } await j.toque('touchEnd', []); segura.n = await j.ev(() => __sel.length); };
  segura.n = 0; await segura(); if (!segura.n) { console.log('1ª recusada'); continue; }
  const dir = await j.ev(() => { const g = __GALAPAGO__, w = g.world.wolf.root.position.clone(), a = w.clone().project(g.rig.camera), b = w.clone(); b.x += 3; b.project(g.rig.camera); const v = [(b.x - a.x) * 120, (a.y - b.y) * 240], l = Math.hypot(...v); return [v[0] / l, v[1] / l]; });
  const L = k % 2 ? 32 : 19; // traço curto para o leste, tamanho variado
  await j.toque('touchStart', [[120, 230, 1]]); for (let q = 1; q <= 6; q++) { await j.toque('touchMove', [[120 + dir[0] * L * q / 6, 230 + dir[1] * L * q / 6, 1]]); await dorme(16); } await j.toque('touchEnd', []);
  // espera ela parar (o jogador segura quando ela para)
  for (let q = 0; q < 60; q++) { await dorme(50); if (await j.ev(() => { const c = __GALAPAGO__.corpo, p = window.__p; window.__p = { ...c.pos }; return p && Math.hypot(p.x - c.pos.x, p.y - c.pos.y) < 0.2; })) break; }
  if (ESP) await dorme(ESP);
  await segura();
  for (let q = 0; q < 200; q++) { await dorme(50); if (!(await j.ev(() => __GALAPAGO__.cenaJanela.refeitosPendentes))) break; }
  const { r, s } = await j.ev(() => ({ r: __r.slice(), s: __sel.slice() }));
  if (s.length < 2) { console.log(`${bx},${z}: 2ª não saiu`); continue; }
  const naFila = s[1].pend.filter((c) => alc(s[0], 3, c)); // da 1ª
  const novos = s[1].pend.filter((c) => !alc(s[1], 3, c) && alc(s[1], 5.5, c)), classe = novos.length ? 'ANEL' : s[1].pend.some((c) => !alc(s[1], 5.5, c)) ? 'fora' : 'sem fila da 1a';
  const t2 = r.filter((x) => x[0] >= s[1].t - 40), sm = t2.reduce((a, x) => a + x[1], 0), p = Math.max(0, ...t2.map((x) => x[1]));
  (soma[classe] ??= []).push([+sm.toFixed(0), +p.toFixed(1)]);
  console.log(`${bx},${z} 1ª x=${s[0].x} 2ª x=${s[1].x} z=${s[1].z} intervalo ${((s[1].t - s[0].t) / 1000).toFixed(2)} s; na fila ${JSON.stringify(s[1].pend)} (${naFila.length}); ${classe} ${JSON.stringify(novos)}; montagem soma ${sm.toFixed(0)} ms, pior ${p.toFixed(1)} ms; 1ª trocou em ${(((r.find((x) => x[0] > s[0].t && !x[2])?.[0]) - s[0].t) / 1000).toFixed(2)} s; pendentes ${r.at(-1)?.[2]}`);
}
console.log('editarRelevo ms', JSON.stringify(await j.ev(() => window.__ms)));
console.log('por classe [soma, pior] ms:', JSON.stringify(soma), j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
