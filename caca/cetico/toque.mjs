// VIDA-2: dedo em cima da fruta; distância entre a marcada e a tocada, na câmera padrão. CF2 = o dedo contra onde a fruta APARECE (como `pontoVisto` dos bichos).
import { abrir, instalar, save, tocar } from '../vida/ap.mjs';
const T0 = Date.now(), [sem, dia, lim] = process.argv.slice(2).map(Number);
const j = await abrir({ semente: sem, largura: 390, altura: 844, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(sem, { fome: .85 }, { idadeDias: 15 }, null, dia * 86400 + 9 * 3600) } });
await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; window.sm = 91; }); await j.passar(1000, 50);
await j.ev(() => { const g = window.__GALAPAGO__, px = g.mundo.celulaPx, P = window.FR = []; g.scene.traverse((m) => { const t = m.userData?.tipo; if ((t !== 'fruto' && t !== 'cogumelo') || !m.isInstancedMesh) return; m.updateWorldMatrix(true, false); const a = m.instanceMatrix.array, e = m.matrixWorld.elements, d = m.geometry.getAttribute('aDestaque').array; for (let i = 0; i < m.count; i++) if (d[i] > 0) { const x = a[i * 16 + 12] + e[12], y = a[i * 16 + 13] + e[13], z = a[i * 16 + 14] + e[14]; P.push([x, y, z, y - g.mundo.alturaEm({ x: (x - g.origem.x) * px, y: (z - g.origem.y) * px })]); } }); });
const L = [[0, .4], [.4, .8], [.8, 1.4]], R = {}; let vez = 0;
while (Date.now() - T0 < lim * 1000) { const b = vez++ % 3;
  const al = await j.ev((L) => { const g = window.__GALAPAGO__, m = g.mundo, px = m.celulaPx, rnd = () => (window.sm = (window.sm * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 6000; k++) { const f = window.FR[Math.floor(rnd() * window.FR.length)]; if (!(f[3] > L[0] && f[3] <= L[1])) continue; const a = rnd() * 6.283, d = 1.5 + 2 * rnd(), X = f[0] + d * Math.cos(a) - g.origem.x, Z = f[2] + d * Math.sin(a) - g.origem.y; if (X < 18 || Z < 18 || X > 62 || Z > 62 || !m.andavel({ x: Math.floor(X), y: Math.floor(Z) }, 'superficie') || g.profundidadeAgua(X + g.origem.x, Z + g.origem.y) > .02) continue; g.corpo.cancelarRota(); g.corpo.marcar(''); g.corpo.pos = { x: X * px, y: Z * px }; g.corpo._autoEspera = 99; return f; } return null; }, L[b]);
  if (!al) continue; await j.passar(1500, 50);
  const tela = (p) => j.ev(([x, y, z]) => { const g = window.__GALAPAGO__, v = g.world.wolf.root.position.clone().set(x, y, z).project(g.rig.camera); return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2]; }, p);
  const p = await tela(al); if (p[0] < 5 || p[0] > 385 || p[1] < 110 || p[1] > 800) continue;
  for (const cf of [false, true]) { await j.ev((cf) => { window.__CF2 = cf; window.__GALAPAGO__.corpo.marcar(''); }, cf); await tocar(j, p); const m = await j.ev(() => window.__GALAPAGO__.corpo.marcaId); await j.ev(() => window.__GALAPAGO__.corpo.marcar(''));
    const r = R[`${cf ? 'CF2 ' : 'jogo'} ${L[b].join('–')} m`] ??= { toques: 0, ate03: 0, de03a08: 0, mais08: 0, nada: 0, pxFora: [] }; r.toques++; if (!m.startsWith('comida')) { r.nada++; continue; } const q = m.slice(7).split(',').map(Number), D = Math.hypot(q[0] - al[0], q[1] - al[2]); r[D < .3 ? 'ate03' : D < .8 ? 'de03a08' : 'mais08']++;
    const s = await j.ev(([x, z]) => window.FR.filter((f) => Math.hypot(f[0] - x, f[2] - z) < .03)[0] ?? null, q); if (s) { const t = await tela(s); r.pxFora.push(Math.hypot(t[0] - p[0], t[1] - p[1])); } }
}
for (const k of Object.keys(R).sort()) { const r = R[k], v = r.pxFora.sort((a, b) => a - b); r.pxFora = `mediana ${v[v.length >> 1]?.toFixed(0)} px, p90 ${v[Math.floor(v.length * .9)]?.toFixed(0)} px`; console.log(k, JSON.stringify(r)); }
await j.fechar(); process.exit(0);
