// O que está desenhado num pixel: node ensaio-recanto/raio.mjs foto x:y ... (tela de 360×700)
import { abrir, fechar } from './sessao.mjs';
import { FOTOS } from './cenas.mjs';
const [nome, ...pontos] = process.argv.slice(2), f = FOTOS[nome];
const h = await abrir({ ...f, largura: 360, altura: 700 });
await h.cena({ x: f.lobo[0], z: f.lobo[1], yaw: f.yaw, alt: f.alt, rumo: f.rumo, foco: f.foco ?? [0, 0], hora: 10 });
await h.quadros(3);
console.log(JSON.stringify(await h.js((ps) => {
  const T = window.__GALAPAGO__.THREE, r = new T.Raycaster(); r.camera = window.__cam;
  const alvos = []; window.__cena.traverseVisible((o) => { if (o.isMesh) alvos.push(o); });
  return ps.map(([x, y]) => {
    r.setFromCamera(new T.Vector2((x / 360) * 2 - 1, 1 - (y / 700) * 2), window.__cam);
    const l = [];
    for (const o of alvos) { try { for (const i of r.intersectObject(o, false)) l.push([+i.distance.toFixed(2), o.name || o.material?.name || o.type, o.parent?.name, i.point.toArray().map((v) => +v.toFixed(2))]); } catch { /* sem geometria comum */ } }
    return l.sort((a, b) => a[0] - b[0]).slice(0, 7);
  });
}, pontos.map((p) => p.split(':').map(Number))), null, 0).replaceAll(']],[[', ']],\n[['));
await fechar();
