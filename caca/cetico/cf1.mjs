// O jogador toca numa fruta boa com ela a 0,7 m, com fome mas sem instinto (só a marca manda). Ela come? E a marca apaga depois da mordida?
// Para a fruta de 1,45–2,15 m o dedo vai ao chão embaixo dela (em cima dela o toque marca outra: toque_fruta.mjs).
// Uso: node marca.mjs <semente> <dia> <segundos>. O alvo é o que o toque REAL marcou (corpo.marcaId).
import { abrir, instalar, save, tocar } from '../vida/ap.mjs';
const T0 = Date.now(), sem = Number(process.argv[2] ?? 42), dia = Number(process.argv[3] ?? 63), LIM = Number(process.argv[4] ?? 120) * 1000;
const j = await abrir({ semente: sem, largura: 300, altura: 600, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(sem, { fome: .85 }, { idadeDias: 15 }, null, dia * 86400 + 9 * 3600) } });
await instalar(j); await j.ev(() => { const g = window.__GALAPAGO__; g.pipeline.render = () => {}; window.sm = 7; window.__CF1 = true; });
await j.passar(1000, 50);
await j.ev(() => { const g = window.__GALAPAGO__, px = g.mundo.celulaPx, P = window.FR = [];
  window.alturaDe = (x, y, z) => y - g.mundo.alturaEm({ x: (x - g.origem.x) * px, y: (z - g.origem.y) * px });
  g.scene.traverse((m) => { const t = m.userData?.tipo; if ((t !== 'fruto' && t !== 'cogumelo') || !m.isInstancedMesh) return; m.updateWorldMatrix(true, false); const a = m.instanceMatrix.array, e = m.matrixWorld.elements, d = m.geometry.getAttribute('aDestaque').array; for (let i = 0; i < m.count; i++) if (d[i] > 0) { const x = a[i * 16 + 12] + e[12], y = a[i * 16 + 13] + e[13], z = a[i * 16 + 14] + e[14]; P.push([x, y, z, window.alturaDe(x, y, z)]); } }); });
const R = { baixo: { marcou: 0, comeu: 0, apagou: 0 }, meio: { marcou: 0, comeu: 0, apagou: 0 } }; let vez = 0;
while (Date.now() - T0 < LIM) {
  const quer = vez++ % 2 ? 'baixo' : 'meio';
  const al = await j.ev((quer) => { const g = window.__GALAPAGO__, m = g.mundo, px = m.celulaPx, rnd = () => (window.sm = (window.sm * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 4000; k++) { const f = window.FR[Math.floor(rnd() * window.FR.length)]; if (quer === 'meio' ? !(f[3] > 1.45 && f[3] < 2.15) : !(f[3] < 1.3)) continue; const a = rnd() * 6.283, X = f[0] + .7 * Math.cos(a) - g.origem.x, Z = f[2] + .7 * Math.sin(a) - g.origem.y; if (X < 18 || Z < 18 || X > 62 || Z > 62 || !m.andavel({ x: Math.floor(X), y: Math.floor(Z) }, 'superficie') || g.profundidadeAgua(X + g.origem.x, Z + g.origem.y) > .02) continue; g.corpo.cancelarRota(); g.corpo.marcar(''); g.corpo.pos = { x: X * px, y: Z * px }; g.corpo._autoEspera = 99; return f; } return null; }, quer);
  if (!al) continue; await j.passar(1200, 50);
  const p = await j.ev(([x, y, z]) => { const g = window.__GALAPAGO__, v = g.world.wolf.root.position.clone().set(x, y, z).project(g.rig.camera); return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2]; }, quer === 'meio' ? [al[0], al[1] - al[3] + .05, al[2]] : al); if (p[0] < 5 || p[0] > 295 || p[1] < 90 || p[1] > 590) continue;
  const c0 = await j.ev(() => window.S()); if (c0.fome > .9 || c0.fome < .65) { await j.ev(() => { const g = window.__GALAPAGO__; g.corpo.marcar(''); document.getElementById('reporNecessidades').click(); const b = document.getElementById('relogioTeste'); b.click(); b.click(); }); await j.passar(6500, 100); await j.ev(() => document.getElementById('relogioTeste').click()); continue; } const n0 = c0.comeu.fruta ?? 0;
  await tocar(j, p); const m = await j.ev(() => window.__GALAPAGO__.corpo.marcaId); if (!m.startsWith('comida')) { R[quer].nao = (R[quer].nao ?? 0) + 1; continue; }
  const [mx, mz] = m.slice(7).split(',').map(Number); const h = await j.ev(([x, z]) => { const v = window.FR.filter((f) => Math.hypot(f[0] - x, f[2] - z) < .03).map((f) => f[3]); return v.length ? Math.min(...v) : -1; }, [mx, mz]); if (h < 0) continue; const k = h > 1.4 ? 'meio' : 'baixo';
  let comeu = -1, apagou = -1; const av = new Set(); let d = 9; for (let t = .5; t <= 15; t += .5) { await j.passar(500, 50); const e = await j.ev(() => ({ n: window.S().comeu.fruta ?? 0, m: window.__GALAPAGO__.corpo.marcaId, P: window.P(), av: window.aviso() })); if (e.av) av.add(e.av); d = Math.min(d, Math.hypot(e.P[0] - mx, e.P[1] - mz)); if (comeu < 0 && e.n > n0) comeu = t; if (!e.m) { apagou = t; break; } }
  R[k].marcou++; if (comeu >= 0) R[k].comeu++; if (comeu >= 0 && apagou >= 0) R[k].apagou++;
  const n1 = await j.ev(() => window.S().comeu.fruta ?? 0);
  console.log(`${k} (${h.toFixed(2)} m do chão): chegou a ${d.toFixed(2)} m; ${comeu >= 0 ? `comeu em ${comeu} s (${n1 - n0} fruto)` : 'NÃO comeu em 15 s'}; ${apagou >= 0 ? `marca apagou em ${apagou} s` : 'MARCA ACESA aos 15 s'}; avisos: ${[...av].join('; ')}`);
}
console.log(`semente ${sem} dia ${dia}`, JSON.stringify(R), 'ESPERADO: tudo que se marca se come, e a marca apaga', j.erros.slice(0, 1)); await j.fechar(); process.exit(0);
