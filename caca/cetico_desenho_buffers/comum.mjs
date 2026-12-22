export { abrir } from '../desenho_buffers/servir.mjs';
export const T = (j, t, ...p) => j.toque('touch' + t, p);
export const instalar = (j) => j.ev(() => {
  const g = window.__GALAPAGO__, PX = 32;
  const inst = (f) => { const l = []; g.scene.traverse((o) => { if (o.isInstancedMesh && f(o)) l.push(o); }); return l; };
  const K = window.K = {
    frutos(a) { let galho = 0, chao = 0, ar = 0; for (const m of inst((o) => o.userData.tipo === 'fruto')) { const b = m.geometry.getAttribute('aBase').array, e = m.matrixWorld.elements, M = m.instanceMatrix.array; for (let i = 0; i < m.count; i++) { if (Math.hypot(b[i*4]+e[12]-a.x, b[i*4+2]+e[14]-a.z) > 0.1) continue; if (b[i*4+3] > 0) galho++; else chao++; } } return [galho, chao]; },
    copa(a) { let s = -1; for (const o of inst((o) => o.name.startsWith('flora:') && o.userData.tipo === 'copa')) { const m = o.instanceMatrix.array, e = o.matrixWorld.elements; for (let i = 0; i < o.instanceMatrix.count; i++) if (Math.hypot(m[i*16+12]+e[12]-a.x, m[i*16+14]+e[14]-a.z) < 0.15) s = Math.max(s, Math.hypot(m[i*16], m[i*16+1], m[i*16+2])); } return +s.toFixed(3); },
    // ela a `d` m da árvore, do lado da câmera, de frente para ela (a árvore fica acima na tela)
    por(a, d) { const y = g.rig.yaw, x = a.x + Math.sin(y)*d, z = a.z + Math.cos(y)*d; g.corpo.cancelarRota(); g.corpo.pos = { x: (x-g.origem.x)*PX, y: (z-g.origem.y)*PX }; g.corpo.olhar = { x: -Math.sin(y), y: -Math.cos(y) }; },
    eu() { return { x: g.origem.x + g.corpo.pos.x/PX, z: g.origem.y + g.corpo.pos.y/PX }; },
  };
});
