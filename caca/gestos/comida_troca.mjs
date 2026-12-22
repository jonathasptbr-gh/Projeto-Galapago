// Toque numa comida andando: a marca pega? Com e sem troca de janela nos 280 ms do duplo toque.
import { abrir } from './base.mjs';
const j = await abrir({ semente: 42, largura: 300, altura: 640, pref: { 'galapago-camera-auto': '0', 'galapago-sobrevivencia': '1' } });
const T = (t, ...p) => j.toque('touch' + t, p);
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
await j.ev(() => {
  const g = window.__GALAPAGO__;
  window.tela = (x, y, z) => { g.rig.camera.updateMatrixWorld(); const v = g.rig.focus.clone().set(x, y, z).project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
  document.getElementById('frutosMaduros').click();
});
console.log(await j.ev(() => document.getElementById('frutosMaduros').textContent));
const est = () => j.ev(() => { const g = window.__GALAPAGO__, c = g.corpo, o = g.origem; return { ox: o.x, oz: o.y, lx: c.pos.x / 32, lz: c.pos.y / 32, y: g.world.wolf.root.position.y, marca: c.marcaId, rota: c.emRota() }; });
let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
let feitos = 0; const t0 = Date.now();
while (feitos < 3 && Date.now() - t0 < 130000) {
  // no lugar a ~3 m da linha de troca (local x = 80 - MARGEM_SHIFT), procura comida tocando em volta
  const z = 24 + rnd() * 32;
  const L = 80 - 24; // MARGEM_JANELA
  const ok = await j.ev(([x, z]) => { const g = window.__GALAPAGO__, m = g.mundo, o = g.origem; for (let k = 0; k < 7; k++) { const c = { x: Math.floor(x + k), y: Math.floor(z) }; if (!m.andavel(c, 'superficie') || g.profundidadeAgua(o.x + c.x + .5, o.y + c.y + .5) > .02) return false; } g.corpo.cancelarRota(); g.corpo.marcar(''); g.corpo.pos = { x: x * 32, y: z * 32 }; return true; }, [L - 3, z]);
  if (!ok) continue;
  await j.passar(1500, 33);
  let comida = null;
  for (let x = 170; x <= 280 && !comida; x += 36) for (let y = 200; y <= 480 && !comida; y += 36) {
    await T('Start', [x, y, 1]); await T('End', [x, y, 1]); await j.passar(340, 34);
    const m = await j.ev(() => { const c = window.__GALAPAGO__.corpo, m = c.marcaId; c.marcar(''); return m; });
    if (m.startsWith('comida:')) comida = m.slice(7).split(',').map(Number);
  }
  if (!comida) continue;
  await dorme(2500); // o preparo da janela nova corre no Worker em tempo real
  for (const parar of [true, false]) { const antes = 0.5;
    
    await j.ev(([x, z]) => { const c = window.__GALAPAGO__.corpo; c.cancelarRota(); c.marcar(''); c.pos = { x: x * 32, y: z * 32 }; }, [L - 3, z]); await j.passar(1500, 33);
    await T('Start', [60, 420, 1]); for (let k = 1; k <= 12; k++) { await T('Move', [60 + 9 * k, 420, 1]); await j.passar(17, 17); } await T('End', [168, 420, 1]);
    let e; for (let k = 0; k < 400; k++) { await j.passar(17, 17); e = await est(); if (e.lx > L - antes || !e.rota) break; }
    if (parar) { await j.ev(() => window.__GALAPAGO__.corpo.cancelarRota()); await j.passar(34, 17); }
    const p = await j.ev(([x, z]) => tela(x, window.__GALAPAGO__.world.wolf.root.position.y, z), comida);
    await T('Start', [...p, 2]); await j.passar(34, 17); await T('End', [...p, 2]);
    let marcou = '', anel = null; const a = await est(); let trocou = -1;
    for (let k = 1; k <= 60; k++) { await j.passar(17, 17); const n = await est(); if (n.ox !== a.ox && trocou < 0) await j.ev(() => window.__GALAPAGO__.corpo.cancelarRota()); if (n.marca && !marcou) { anel = await j.ev(() => { let r = null; window.__GALAPAGO__.scene.traverse((o) => { if (o.isMesh && o.visible && o.renderOrder >= 6 && o.geometry?.type === 'RingGeometry') r = [o.position.x, o.position.z]; }); return r; }); } if (n.marca && !marcou) marcou = `${n.marca} (${k * 17} ms)`; if (n.ox !== a.ox && trocou < 0) trocou = k * 17; }
    const f = await est();
    console.log(`${parar ? "PARADA " : "ANDANDO"} aviso="${await j.ev(() => document.getElementById("avisoNec").textContent)}" toque na tela em ${p.map(Math.round)}, a ${(L - a.lx).toFixed(2)} m da linha de troca; janela trocou ${trocou < 0 ? 'não' : trocou + ' ms depois do toque'}; marcou: ${marcou || 'não'}; 1 s depois a marca é "${f.marca}" (comida em ${comida}; anel desenhado em ${anel?.map((v) => v.toFixed(2))})`);
    if (trocou >= 0) { feitos++; }
  }
}
console.log(j.erros); await j.fechar(); process.exit(0);
