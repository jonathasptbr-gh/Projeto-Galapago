import { abrir, estacao } from './arnes.mjs';
import { writeFileSync } from 'node:fs';
const id = process.argv[2], t0 = Date.now();
const j = await abrir(estacao(id));
console.log(id, 'aberto', Date.now() - t0);
const r = await j.page.evaluate(() => {
  const G = window.__GALAPAGO__, cena = G.world.group.parent;
  G.testeGpu.desenharParado();
  const l = G.pipeline.renderer.renderLists.get(cena, 0), out = {};
  for (const k of ['opaque', 'transparent']) for (const it of l[k]) {
    const o = it.object, m = it.material, g = it.geometry;
    const tri = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    const pais = []; for (let p = o.parent; p && pais.length < 3; p = p.parent) pais.push(p.name || '-');
    const c = [k, m.name || m.type, o.name || '-', pais.join('<'), m.side, m.alphaTest, m.map ? 'map' : ''].join('|');
    const e = out[c] ??= { n: 0, inst: 0, tri: 0, ro: o.renderOrder, attr: Object.keys(g.attributes).join(',') };
    e.n++; e.inst += o.isInstancedMesh ? o.count : 1; e.tri += tri;
  }
  const c = G.rig.camera ?? G.camera;
  return { out, tam: G.pipeline.getSize(), dir: c && c.getWorldDirection(new (c.position.constructor)()), cam: c && [c.left, c.right, c.top, c.bottom, c.near, c.far, c.olho, c.position.toArray()], foco: G.rig.focus, h: G.rig.height, chaves: Object.keys(G).join(' ') };
});
console.log(JSON.stringify({ ...r, out: undefined }));
for (const [k, e] of Object.entries(r.out).sort((a, b) => b[1].tri - a[1].tri)) console.log(Math.round(e.tri), e.n, e.inst, e.ro, k, '::', e.attr.slice(0, 160));
await j.desenhar(true);
await j.page.evaluate(() => { window.__GALAPAGO__.testeGpu.desenharParado(); });
const url = await j.page.evaluate(() => { window.__GALAPAGO__.testeGpu.desenharParado(); return window.__GALAPAGO__.pipeline.renderer.domElement.toDataURL('image/png'); });
writeFileSync(`${process.argv[3]}/${id}_c.png`, Buffer.from(url.split(',')[1], 'base64'));
console.log('fim', Date.now() - t0);
await j.fechar();
