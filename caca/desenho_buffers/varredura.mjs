// Varredura genérica da cena após sequências de jogo: count × capacidade, NaN, esfera que não contém
// as instâncias/vértices, matrizes atrasadas e CPU × GPU (espelho de bufferData/bufferSubData).
import { abrir } from './servir.mjs';
const espelho = `(() => {
  const P = WebGL2RenderingContext.prototype, E = window.__espelho = new WeakMap();
  const bd = P.bufferData, bs = P.bufferSubData;
  const by = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  P.bufferData = function (t, d, ...r) { if (ArrayBuffer.isView(d)) E.set(d, by(d).slice()); return bd.call(this, t, d, ...r); };
  P.bufferSubData = function (t, off, d, so, n) { if (ArrayBuffer.isView(d)) { const m = E.get(d); if (m) { const B = d.BYTES_PER_ELEMENT; const a = (so ?? 0) * B, l = n ? n * B : d.byteLength - a; m.set(by(d).subarray(a, a + l), off); } } return n === undefined ? bs.call(this, t, off, d) : bs.call(this, t, off, d, so, n); };
})()`;
const varrer = () => {
  const g = window.__GALAPAGO__, E = window.__espelho, cam = g.rig.camera, prob = [];
  const pv = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse).elements;
  const planos = []; for (const [i, s] of [[0,1],[0,-1],[1,1],[1,-1],[2,1],[2,-1]]) { const q = [0,1,2,3].map((k) => pv[k*4+3] + s*pv[k*4+i]); const l = Math.hypot(q[0],q[1],q[2]); planos.push(q.map((v) => v / l)); }
  const naVista = (c, r) => planos.every((p) => p[0]*c.x+p[1]*c.y+p[2]*c.z+p[3] >= -r);
  let objs = 0, attrs = 0; const vis = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  g.scene.traverse((o) => {
    if (!o.geometry) return; objs++;
    const geo = o.geometry, nome = o.name || o.parent?.name || o.type, visivel = vis(o);
    const n = o.isInstancedMesh ? o.count : 0;
    if (o.isInstancedMesh && o.count > o.instanceMatrix.count) prob.push([nome, 'count>capacidade', o.count, o.instanceMatrix.count]);
    const ats = Object.entries(geo.attributes).concat(o.isInstancedMesh ? [['instanceMatrix', o.instanceMatrix], ...(o.instanceColor ? [['instanceColor', o.instanceColor]] : [])] : []);
    const nv = geo.attributes.position?.count ?? 0, dr = geo.drawRange;
    if (!geo.index && dr.count !== Infinity && dr.start + dr.count > nv) prob.push([nome, 'drawRange>vertices', dr.count, nv]);
    if (geo.index && dr.count !== Infinity && dr.start + dr.count > geo.index.count) prob.push([nome, 'drawRange>indices', dr.count, geo.index.count]);
    let bs = o.boundingSphere ?? geo.boundingSphere, dentro = true, cw = null, rw = 0;
    if (o.frustumCulled && bs) { cw = bs.center.clone().applyMatrix4(o.matrixWorld); rw = bs.radius * o.matrixWorld.getMaxScaleOnAxis(); dentro = naVista(cw, rw); }
    if (dentro && o.isInstancedMesh && o.frustumCulled) { // alguma instância com o pé bem dentro da vista?
      const M = o.instanceMatrix.array, v = cam.position.clone(); dentro = false;
      for (let i = 0; i < n && !dentro; i++) dentro = naVista(v.set(M[i*16+12], M[i*16+13], M[i*16+14]).applyMatrix4(o.matrixWorld), -0.5);
    }
    for (const [k, a] of ats) {
      attrs++; const arr = a.isInterleavedBufferAttribute ? a.data.array : a.array; const inst = a.isInstancedBufferAttribute || a.meshPerAttribute;
      const lim = inst && !a.isInterleavedBufferAttribute ? Math.min(arr.length, (o.isInstancedMesh ? n : (geo.instanceCount === Infinity ? a.count : geo.instanceCount ?? a.count)) * a.itemSize) : (!geo.index && dr.count !== Infinity && !a.isInterleavedBufferAttribute ? Math.min(arr.length, dr.count * a.itemSize) : arr.length);
      if (inst && !a.isInterleavedBufferAttribute && lim / a.itemSize > a.count) prob.push([nome, 'atributo curto', k]);
      if (arr instanceof Float32Array) for (let i = 0; i < lim; i++) if (!Number.isFinite(arr[i])) { prob.push([nome, 'NaN', k, i, lim]); break; }
      if (visivel && dentro && !(o.isInstancedMesh && n === 0)) {
        const m = E.get(arr); if (!m) { if (!/sombra-moita/.test(nome)) prob.push([nome, 'nunca enviado', k]); continue; }
        const b = new Uint8Array(arr.buffer, arr.byteOffset, lim * arr.BYTES_PER_ELEMENT); let d = 0, i0 = -1;
        for (let i = 0; i < b.length; i++) if (b[i] !== m[i]) { d++; if (i0 < 0) i0 = i; }
        if (d) prob.push([nome, 'CPU!=GPU', k, `bytes ${d}/${b.length}`, `1º item ${Math.floor(i0 / arr.BYTES_PER_ELEMENT / a.itemSize)}`, `lim ${lim / a.itemSize}`]);
      }
    }
    // esfera
    if (o.frustumCulled && bs && nv) {
      const pos = geo.attributes.position; let pior = 0, quem = -1;
      const v = bs.center.clone();
      if (o.isInstancedMesh) {
        const gb = /^(frutos|cogumelos|mancha-cogumelo)$/.test(nome) ? { center: { x: 0, y: 0, z: 0 } } : geo.boundingSphere; if (gb) { const M = o.instanceMatrix.array; const m4 = o.matrixWorld.clone();
          for (let i = 0; i < n; i++) { m4.fromArray(M, i * 16); v.copy(gb.center).applyMatrix4(m4); const e = v.distanceTo(bs.center) - bs.radius; if (e > pior) { pior = e; quem = i; } } }
      } else for (let i = 0; i < nv; i++) { v.fromBufferAttribute(pos, i); const e = v.distanceTo(bs.center) - bs.radius; if (e > pior) { pior = e; quem = i; } }
      if (pior > 0.02) prob.push([nome, 'fora da esfera', +pior.toFixed(3), `item ${quem}`, `raio ${bs.radius.toFixed(2)}`, visivel ? 'visível' : 'oculto']);
    }
  });
  const md = g.conferirMatrizes(); if (md) prob.push(['cena', 'matrizes atrasadas', md]);
  // agrupa por nome sem número
  const ag = new Map(); for (const p of prob) { const ch = p[0] + '|' + p[1] + '|' + (typeof p[2] === 'string' ? p[2] : ''); const q = ag.get(ch); if (q) q.vezes++; else ag.set(ch, { p, vezes: 1 }); }
  return { objs, attrs, prob: [...ag.values()].map((q) => q.p.join(' · ') + (q.vezes > 1 ? ` (x${q.vezes})` : '')) };
};
const j = await abrir({ semente: +(process.argv[2] ?? 42), injetar: espelho });
const passo = async (nome, f, ms = 1500) => { try { await j.ev(f); await j.passar(ms, 33.3); const r = await j.ev(varrer); console.log(`\n== ${nome}: ${r.objs} objetos, ${r.attrs} atributos, ${r.prob.length} problemas`); for (const p of r.prob.slice(0, 14)) console.log('   ', p); } catch (e) { console.log(nome, 'ERRO', String(e).slice(0, 300)); } };
const rot = process.argv[3] ?? 'a';
await passo('boot', () => {}, 500);
if (rot === 'controle') {
  await j.ev(() => { let feito = 0; window.__GALAPAGO__.scene.traverse((o) => { if (!feito && o.name === 'cenario-rasteira' && o.count > 0) { o.instanceMatrix.array[12] += 1; feito = 1; } }); });
  console.log('controle positivo (1 matriz da rasteira mudada sem needsUpdate):', JSON.stringify((await j.ev(varrer)).prob));
} else if (rot === 'a') {
  await passo('andar 60 u (troca de janela)', async () => { const g = window.__GALAPAGO__, c = window.__caca; for (let k = 0; k < 30; k++) { g.corpo.pos = { x: g.corpo.pos.x + 64, y: g.corpo.pos.y }; await c.passar(200, 33.3); } }, 2500);
  await passo('cratera', () => window.__GALAPAGO__.editarRelevo('cratera'));
  await passo('3 crateras seguidas andando', async () => { const g = window.__GALAPAGO__, c = window.__caca; for (let k = 0; k < 3; k++) { g.corpo.pos = { x: g.corpo.pos.x + 100, y: g.corpo.pos.y + 30 }; g.editarRelevo(k % 2 ? 'aterro' : 'cratera'); await c.passar(100, 33.3); } });
  await passo('volta (janela de novo)', async () => { const g = window.__GALAPAGO__, c = window.__caca; for (let k = 0; k < 30; k++) { g.corpo.pos = { x: g.corpo.pos.x - 64, y: g.corpo.pos.y }; await c.passar(200, 33.3); } }, 2500);
  await passo('noite de verão', () => window.__GALAPAGO__.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 22 }), 3000);
  await passo('outono', () => window.__GALAPAGO__.tempo.pularPara({ estacao: 2, diaDaEstacao: 10, hora: 11 }), 3000);
  await passo('inverno', () => window.__GALAPAGO__.tempo.pularPara({ estacao: 3, diaDaEstacao: 10, hora: 11 }), 3000);
} else {
  await passo('fogo em 60 células', () => { const g = window.__GALAPAGO__, f = g.fogo; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 5, hora: 12 }); const px = g.corpo.pos.x / 32, py = g.corpo.pos.y / 32; for (let a = -8; a <= 8; a += 2) for (let b = -8; b <= 8; b += 2) f.acender({ x: Math.floor(px + a), y: Math.floor(py + b) }); }, 8000);
  await passo('andar com fogo até trocar a janela', async () => { const g = window.__GALAPAGO__, c = window.__caca; for (let k = 0; k < 30; k++) { g.corpo.pos = { x: g.corpo.pos.x, y: g.corpo.pos.y + 64 }; await c.passar(200, 33.3); } }, 2500);
  await passo('chuva 60 s na água', () => window.__GALAPAGO__.simularChuva(1, 60), 5000);
  await passo('zoom perto', () => window.__GALAPAGO__.rig.setHeight(6), 2000);
  await passo('girar', () => window.__GALAPAGO__.rig.rotatePixels(300), 2000);
  await passo('zoom longe', () => window.__GALAPAGO__.rig.setHeight(18.75), 2000);
}
console.log('erros', j.erros);
await j.fechar(); process.exit(0);
