// Frutos bons (os em destaque) da janela: altura acima do chão deles (a boca alcança 1,4; o toque marca até 2,2) e quantos têm vizinho a menos de 0,3 m no plano (a marca só cai se não houver).
import { abrir, instalar, save } from './ap.mjs';
const sem = Number(process.argv[2] ?? 42);
const j = await abrir({ semente: sem, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(sem, {}, { idadeDias: 1 }, null, 63 * 86400 + 9 * 3600) } });
await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; });
for (const dia of (process.argv[3] ?? '45,63,80,95,110').split(',').map(Number)) {
  await j.ev((d) => { window.__GALAPAGO__.tempo.segundos = d * 86400 + 9 * 3600; }, dia); await j.passar(1500, 100);
  console.log(`semente ${sem} dia ${dia}`, JSON.stringify(await j.ev(() => {
    const g = window.__GALAPAGO__, px = g.mundo.celulaPx, P = [];
    g.scene.traverse((m) => { const t = m.userData?.tipo; if ((t !== 'fruto' && t !== 'cogumelo') || !m.isInstancedMesh) return; m.updateWorldMatrix(true, false); const a = m.instanceMatrix.array, e = m.matrixWorld.elements, d = m.geometry.getAttribute('aDestaque').array; for (let i = 0; i < m.count; i++) { if (!(d[i] > 0)) continue; const x = a[i * 16 + 12] + e[12], y = a[i * 16 + 13] + e[13], z = a[i * 16 + 14] + e[14]; P.push([x, y, z]); } });
    let ok = 0, meio = 0, alto = 0, viz = 0; const h = [];
    for (const [x, y, z] of P) { const c = y - g.mundo.alturaEm({ x: (x - g.origem.x) * px, y: (z - g.origem.y) * px }); h.push(c); if (c > 2.2) { alto++; continue; } if (c > 1.4) meio++; else { ok++; if (P.some((q) => q[0] !== x && Math.hypot(q[0] - x, q[2] - z) < .3)) viz++; } }
    h.sort((a, b) => a - b); return { bons: P.length, 'ate_1.4': ok, 'de_1.4_a_2.2 (marca e não come)': meio, 'acima_2.2': alto, 'com vizinho <0.3 m': viz };
  })));
}
await j.fechar(); process.exit(0);
