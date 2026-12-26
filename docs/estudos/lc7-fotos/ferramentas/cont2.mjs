import { abrir } from './base.mjs'; import { LUG, OPCOES } from './opcoes.mjs';
const [, , l] = process.argv; const [x, z] = LUG[l]; const { p, b } = await abrir({ x, z });
console.log(l, JSON.stringify(await p.evaluate(({ x, z, op }) => { const G = __GALAPAGO__, L = G.lc7, R = {}; L.por(x, z); G.clima.forcar('limpo'); hora(14, 23); andarCego(60, 60); const i = G.pipeline.renderer.info; i.autoReset = false;
  for (const [n, o] of [['hoje', null], ['B', op], ['hoje2', null], ['B2', op]]) { L.LC7.opcao = o; L.LC7.corrigir = !!o; andar(12, 1); i.reset(); desenhar(); const q1 = i.render.calls; desenhar(); R[n] = [q1, i.render.calls, i.render.triangles, i.render.points]; }
  const v = {}; G.scene.traverse((o) => { if (/^(microfauna|cenario)-/.test(o.name || '') && o.visible) v[o.name] = o.isPoints ? o.geometry.drawRange.count : (o.count ?? 1) * o.geometry.attributes.position.count; }); R.vertices = v; return R; }, { x, z, op: OPCOES.B }))); await b.close(); process.exit(0);
