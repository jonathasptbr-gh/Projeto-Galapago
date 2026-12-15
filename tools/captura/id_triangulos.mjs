// Lote 9 (item 0): quantos triângulos e instâncias da flora ganham ao menos um
// pixel, na tela e no mapa de sombra, num quadro do jogo (SwiftShader, ALTA,
// buffer 822 × 1678). Cada malha `flora:*` desenha com o mesmo vértice e o
// mesmo recorte de antes e escreve (desenho, instância × triângulos + triângulo)
// na cor; o resto da cena só escreve profundidade. Desliga as gêmeas indexadas,
// os blocos e o cache da sombra (o id é `gl_VertexID / 3`).
// Uso (com `web/dist` pronto): node tools/captura/id_triangulos.mjs [--x -768 --z 416]
//   [--zoom F] [--dia D] [--off chave,chave] [--saida arquivo.json]
// "na vista" = esfera da instância dentro da câmera (na sombra a conta é aproximada).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../../web/', import.meta.url));
const req = createRequire(web);
const { chromium } = req('@playwright/test');
const arg = (n, p) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : p; };
const X = arg('--x', '-768'), Z = arg('--z', '416');
const saida = arg('--saida', '/tmp/galapago-id-triangulos.json');
const zoom = Number(arg('--zoom', '1'));
const extraOff = (arg('--off', '') || '').split(',').filter(Boolean);
const dia = arg('--dia', '');
const porta = 4173 + Math.floor(Math.random() * 500);
const srv = spawn('pnpm', ['exec', 'vite', 'preview', '--host', '127.0.0.1', '--port', String(porta), '--strictPort'], { cwd: web, stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-srv.pid, 'SIGTERM'); } catch {} });
const base = `http://127.0.0.1:${porta}/`;
for (let i = 0; i < 60; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }

const b = await chromium.launch({ headless: true,
  // GALAPAGO_CHROMIUM: Chromium já instalado (sessão na nuvem), como no `captura.mjs`.
  ...(process.env.GALAPAGO_CHROMIUM ? { executablePath: process.env.GALAPAGO_CHROMIUM } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 411, height: 839 }, deviceScaleFactor: 2 });
p.on('pageerror', (e) => console.error('pageerror', e.message));
p.on('console', (m) => { if (m.type() === 'error') console.error('console', m.text().slice(0, 300)); });
await p.addInitScript(() => {
  window.__capQuadros = 0;
  let g;
  Object.defineProperty(window, '__GALAPAGO__', { configurable: true, get() { return g; }, set(v) {
    g = v; const o = v.pipeline.render.bind(v.pipeline);
    v.pipeline.render = (s, c) => { window.__capQuadros++; window.__capScene = s; window.__capCam = c; return o(s, c); };
  } });
});
const url = `${base}?semente=42&debug=1&qualidade=alta&x=${X}&z=${Z}`;
await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForFunction(() => window.__capQuadros >= 3, null, { timeout: 240000 });
await p.waitForTimeout(15000);
await p.evaluate(({ zoom, extraOff, dia }) => {
  const G = window.__GALAPAGO__;
  for (const k of ['floraIndexadaTela', 'sombraIndexada', 'blocosSombra', 'cacheSombra', ...extraOff]) G.otim[k] = false;
  if (zoom !== 1) G.rig.zoomBy(zoom);
  if (dia !== '') G.tempo.segundos = Number(dia) * 86400 + 11 * 3600;
}, { zoom, extraOff, dia });
const q0 = await p.evaluate(() => window.__capQuadros);
await p.waitForFunction((n) => window.__capQuadros >= n + 4, q0, { timeout: 240000 });

const res = await p.evaluate(() => {
  const G = window.__GALAPAGO__;
  const r = G.pipeline.renderer;
  const scene = window.__capScene, cam = window.__capCam;
  const sol = G.world.sun;
  const regs = { tela: new Map(), sombra: new Map() };
  const orig = r.renderBufferDirect;
  r.renderBufferDirect = function (camera, sc, geometry, material, object, group) {
    const alvo = r.getRenderTarget();
    const passe = camera === sol.shadow.camera ? 'sombra' : (alvo === G.pipeline.target ? 'tela' : null);
    if (passe && !regs[passe].has(object)) regs[passe].set(object, { material, side: material.side, geometry, count: object.count ?? 1 });
    return orig.call(this, camera, sc, geometry, material, object, group);
  };
  G.pipeline.render(scene, cam);
  r.renderBufferDirect = orig;
  const tesoura = G.cacheSombra?.tesoura ?? null;

  const tipoDe = (o) => o.userData?.tipo ?? (o.name.startsWith('flora:') ? 'flora?' : null);
  const ntriDe = (geo) => { const n = geo.index ? geo.index.count : geo.attributes.position.count; return Math.max(0, Math.min(n, geo.drawRange.count) / 3) | 0; };

  function idClone(mat, slot, ntri, side) {
    const c = mat.clone();
    const obc = mat.onBeforeCompile;
    c.onBeforeCompile = (sh, rr) => {
      obc.call(mat, sh, rr);
      sh.uniforms.uIdSlot = { value: slot };
      sh.uniforms.uIdNtri = { value: ntri };
      sh.vertexShader = 'uniform int uIdNtri;\nflat varying highp int vIdTri;\n' + sh.vertexShader.replace(/}\s*$/, '  vIdTri = gl_InstanceID * uIdNtri + gl_VertexID / 3;\n}\n');
      sh.fragmentShader = 'uniform int uIdSlot;\nflat varying highp int vIdTri;\n' + sh.fragmentShader.replace(/}\s*$/,
        '  gl_FragColor = vec4(float(uIdSlot), float((vIdTri >> 16) & 255), float((vIdTri >> 8) & 255), float(vIdTri & 255)) / 255.0;\n}\n');
    };
    const k = mat.customProgramCacheKey.call(mat);
    c.customProgramCacheKey = () => k + '|idtri';
    c.colorWrite = true; c.blending = 0; c.transparent = false; c.side = side;
    return c;
  }

  function desenharIds(passe, camera, w, h, scissor) {
    const reg = regs[passe];
    const salvo = [];
    const slots = [null];
    scene.traverse((o) => {
      if (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite) return;
      const info = reg.get(o);
      salvo.push([o, o.visible, o.material, o.castShadow]);
      if (!info) { o.visible = false; return; }
      const tipo = tipoDe(o);
      if (tipo && o.name.startsWith('flora:') && slots.length < 255) {
        const ntri = ntriDe(info.geometry);
        const slot = slots.length;
        slots.push({ o, nome: o.name.slice(6), tipo, ntri, count: info.count });
        o.material = idClone(passe === 'sombra' ? info.material : (Array.isArray(o.material) ? o.material[0] : o.material), slot, ntri, info.side);
      } else if (passe === 'sombra') {
        o.material = (() => { const c = info.material.clone(); const obc = info.material.onBeforeCompile; c.onBeforeCompile = (s, rr) => obc.call(info.material, s, rr);
          const k = info.material.customProgramCacheKey.call(info.material); c.customProgramCacheKey = () => k; c.colorWrite = false; c.side = info.side; return c; })();
      } else {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) { salvo.push([m, 'cw', m.colorWrite]); m.colorWrite = false; }
      }
    });
    const RT = G.pipeline.target.constructor;
    const rt = new RT(w, h);
    const bg = scene.background, au = r.shadowMap.autoUpdate, nu = r.shadowMap.needsUpdate;
    const ov = scene.overrideMaterial;
    scene.background = null; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(rt);
    r.clear();
    if (scissor) { rt.scissor.set(...scissor); rt.scissorTest = true; }
    const cast = camera.matrixWorldAutoUpdate;
    camera.matrixWorldAutoUpdate = false;
    r.render(scene, camera);
    camera.matrixWorldAutoUpdate = cast;
    const px = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(rt, 0, 0, w, h, px);
    r.setRenderTarget(null);
    scene.background = bg; r.shadowMap.autoUpdate = au; r.shadowMap.needsUpdate = nu; scene.overrideMaterial = ov;
    for (const s of salvo) {
      if (s[1] === 'cw') s[0].colorWrite = s[2];
      else { const [o, v, m, cs] = s; if (o.material !== m && o.material.dispose) o.material.dispose(); o.visible = v; o.material = m; o.castShadow = cs; }
    }
    rt.dispose();
    // contagem
    const ganhos = slots.map(() => new Set());
    let cobertos = 0;
    for (let i = 0; i < w * h; i++) {
      const s = px[i * 4];
      if (!s) continue;
      cobertos++;
      ganhos[s].add((px[i * 4 + 1] << 16) | (px[i * 4 + 2] << 8) | px[i * 4 + 3]);
    }
    const porTipo = {}, porMalha = {};
    // Instâncias: na vista (esfera contra o retângulo da câmera, ortográfica) e com pixel.
    camera.updateMatrixWorld();
    const pv = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
    const e = pv.elements;
    const rect = scissor ? [2 * scissor[0] / w - 1, 2 * (scissor[0] + scissor[2]) / w - 1, 2 * scissor[1] / h - 1, 2 * (scissor[1] + scissor[3]) / h - 1] : [-1, 1, -1, 1];
    const sx = Math.hypot(e[0], e[4], e[8]), sy = Math.hypot(e[1], e[5], e[9]), sz = Math.hypot(e[2], e[6], e[10]);
    const naVista = (o, i) => {
      const bs = o.geometry.boundingSphere ?? (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere);
      const m = o.matrixWorld.clone();
      if (o.isInstancedMesh) { const mi = o.matrixWorld.clone().multiply(new o.matrixWorld.constructor().fromArray(o.instanceMatrix.array, i * 16)); m.copy(mi); }
      const c = bs.center.clone().applyMatrix4(m);
      const me = m.elements;
      const esc = Math.max(Math.hypot(me[0], me[1], me[2]), Math.hypot(me[4], me[5], me[6]), Math.hypot(me[8], me[9], me[10]));
      const rr = bs.radius * esc * (o.geometry.userData?.curvada ? 1 : 1);
      const x = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], y = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13], z = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14];
      return x + rr * sx >= rect[0] && x - rr * sx <= rect[1] && y + rr * sy >= rect[2] && y - rr * sy <= rect[3] && z + rr * sz >= -1 && z - rr * sz <= 1;
    };
    for (let s = 1; s < slots.length; s++) {
      const sl = slots[s];
      const t = (porTipo[sl.tipo] ??= { enviados: 0, ganham: 0, desenhos: 0, inst: 0, instVista: 0, instPixel: 0, triVista: 0 });
      t.enviados += sl.ntri * sl.count; t.ganham += ganhos[s].size; t.desenhos++;
      const comPixel = new Set([...ganhos[s]].map((id) => Math.floor(id / sl.ntri)));
      t.inst += sl.count; t.instPixel += comPixel.size;
      for (let i = 0; i < sl.count; i++) if (naVista(sl.o, i)) { t.instVista++; t.triVista += sl.ntri; }
      const m = (porMalha[sl.nome] ??= { tipo: sl.tipo, ntri: sl.ntri, instancias: 0, enviados: 0, ganham: 0, unidos: new Set() });
      m.instancias += sl.count; m.enviados += sl.ntri * sl.count; m.ganham += ganhos[s].size;
      for (const id of ganhos[s]) m.unidos.add(id % sl.ntri);
    }
    for (const m of Object.values(porMalha)) { m.unidos = m.unidos.size; }
    return { w, h, cobertos, desenhos: slots.length - 1, porTipo, porMalha };
  }
  const tam = G.pipeline.getSize();
  const tela = desenharIds('tela', cam, tam.w, tam.h, null);
  const ms = sol.shadow.mapSize;
  const sombra = desenharIds('sombra', sol.shadow.camera, ms.x, ms.y, tesoura);
  return { tam, tesoura, tela, sombra, registrados: { tela: regs.tela.size, sombra: regs.sombra.size }, info: G.pipeline.getStats() };
});
writeFileSync(saida, JSON.stringify(res, null, 1));
const linha = (t) => Object.entries(t.porTipo).map(([k, v]) => `${k}: ${v.ganham}/${v.enviados} (${(100 * v.ganham / v.enviados).toFixed(1)}%) em ${v.desenhos} | inst ${v.inst} na vista ${v.instVista} com pixel ${v.instPixel} | tri na vista ${v.triVista}`).join('\n  ');
console.log('tela', res.tam, '\n  ' + linha(res.tela));
console.log('sombra', res.tesoura, '\n  ' + linha(res.sombra));
await b.close();
process.exit(0);
