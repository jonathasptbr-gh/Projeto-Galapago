// A malha do estilo (flora_estilo.json) chega DEPOIS da janela montada (rede lenta): a esfera de corte de cada InstancedMesh cobre a malha nova?
// uso: node esfera_estilo.mjs [semente] [atraso ms] ; atraso 0 = controle
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrir } from '../jogo.mjs';
const raiz = fileURLToPath(new URL('../../web/dist/', import.meta.url)), atrasar = process.argv[3] !== '0';
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png' };
let soltar; const preso = new Promise(r => { soltar = r; });
const s = createServer(async (q, r) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (atrasar && p.endsWith('/flora_estilo.json')) await preso;
  try { const b = await readFile(raiz + p.slice(1)); r.writeHead(200, { 'content-type': T[extname(p)] ?? 'application/octet-stream' }).end(b); } catch { r.writeHead(404).end(); } });
await new Promise(ok => s.listen(0, '127.0.0.1', ok));
const j = await abrir({ semente: +(process.argv[2] ?? 42), base: `http://127.0.0.1:${s.address().port}/`, query: 'debug=1', largura: 360, altura: 640 });
const verts = () => j.ev(() => { let n = 0; __GALAPAGO__.scene.traverse(o => { if (o.isInstancedMesh && /rocha|samambaia|tronco_caido/.test(o.userData.tipo ?? '')) n += o.geometry.attributes.position.count; }); return n; });
console.log('vertices antes', await verts()); soltar(); await j.passar(500); await new Promise(r => setTimeout(r, 2500)); await j.passar(500); console.log('vertices depois', await verts());
console.log(JSON.stringify(await j.ev(() => {
  const g = __GALAPAGO__, r = {}; const cam = g.rig.camera; 
  g.scene.traverse(o => { if (!o.isInstancedMesh || !o.name.startsWith('flora:') || !o.count || !o.boundingSphere) return;
    const t = o.userData.tipo, x = (r[t] ??= { malhas: 0, menores: 0, falta: 0 }); x.malhas++;
    const s = o.boundingSphere, p = o.geometry.attributes.position, V = s.center.constructor, M = o.matrixWorld.constructor, v = new V(), m = new M(); let falta = 0;
    for (let i = 0; i < o.count; i++) { m.fromArray(o.instanceMatrix.array, i * 16); for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k).applyMatrix4(m); falta = Math.max(falta, v.distanceTo(s.center) - s.radius); } }
    if (falta > 0.001) x.menores++; if (falta > x.falta) { x.falta = +falta.toFixed(3); x.nome = o.name; x.em = s.center.toArray().map(q => +q.toFixed(1)); x.raio = +s.radius.toFixed(2); x.n = o.count; } });
  return r; }), null, 0));
console.log(j.erros); await j.fechar(); process.exit(0);
