export { abrir } from '../relevo_fogo/servir.mjs';
export const T = (j, t, ...p) => j.toque('touch' + t, p);
export const instalar = (j) => j.ev(() => {
  const g = window.__GALAPAGO__, PX = 32;
  const inst = (f) => { const l = []; g.scene.traverse((o) => { if (o.isInstancedMesh && f(o)) l.push(o); }); return l; };
  const esc = (tipo) => (a) => { let s = -1; for (const o of inst((o) => o.name.startsWith('flora:') && o.userData.tipo === tipo)) { const m = o.instanceMatrix.array, e = o.matrixWorld.elements; for (let i = 0; i < o.instanceMatrix.count; i++) if (Math.hypot(m[i*16+12]+e[12]-a.x, m[i*16+14]+e[14]-a.z) < 0.15) s = Math.max(s, Math.hypot(m[i*16], m[i*16+1], m[i*16+2])); } return +s.toFixed(3); };
  window.K = {
    copa: esc('copa'), tronco: esc('tronco'),
    frutos(a) { let galho = 0, chao = 0; for (const m of inst((o) => o.userData.tipo === 'fruto')) { const b = m.geometry.getAttribute('aBase').array, e = m.matrixWorld.elements; for (let i = 0; i < m.count; i++) { if (Math.hypot(b[i*4]+e[12]-a.x, b[i*4+2]+e[14]-a.z) > 0.1) continue; if (b[i*4+3] > 0) galho++; else chao++; } } return [galho, chao]; },
    por(a, d) { const y = g.rig.yaw, x = a.x + Math.sin(y)*d, z = a.z + Math.cos(y)*d; g.corpo.cancelarRota(); g.corpo.pos = { x: (x-g.origem.x)*PX, y: (z-g.origem.y)*PX }; g.corpo.olhar = { x: -Math.sin(y), y: -Math.cos(y) }; },
    eu() { return { x: g.origem.x + g.corpo.pos.x/PX, z: g.origem.y + g.corpo.pos.y/PX }; },
    tiro(a) { g.corpo.impactos.push({ x: (a.x-g.origem.x)*PX, y: (a.z-g.origem.y)*PX }); },
    arv(a) { return { tronco: K.tronco(a), naLista: g.vegetacao.arvores.some((v) => Math.hypot(v.x-a.x, v.z-a.z) < 0.05), bloqueio: g.mundo.bloqueio({ x: Math.floor(a.x-g.origem.x), y: Math.floor(a.z-g.origem.y) }, 'chao'), selos: g.edicoesRelevo.length }; },
    livres(d0, d1, rl) { const vs = g.vegetacao.arvores, y = g.rig.yaw; return vs.filter((v) => { const lx = v.x-g.origem.x, lz = v.z-g.origem.y; if (lx < 22 || lz < 22 || lx > 58 || lz > 58) return false; for (let d = d0; d <= d1; d += 0.5) { const x = v.x+Math.sin(y)*d, z = v.z+Math.cos(y)*d; if (g.mundo.bloqueio({ x: Math.floor(x-g.origem.x), y: Math.floor(z-g.origem.y) }, 'chao') && Math.abs(d) > 0.9) return false; if (g.profundidadeAgua(x, z) > 0.02) return false; if (vs.some((w) => w !== v && Math.hypot(w.x-x, w.z-z) < rl)) return false; } return true; }).map((v) => ({ x: v.x, z: v.z, e: v.especie })); },
  };
});
