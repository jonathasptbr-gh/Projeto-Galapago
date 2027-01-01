// DIST=.. node jogo.mjs <repo> <prefixo> <semente> <lobo x,z> <modo|-> <alvo x,z> <altura:yaw>... ; câmera do jogo
import { pathToFileURL } from 'node:url';
const [raiz, pref, sem, lobo, modo, alvo, ...cams] = process.argv.slice(2);
const { abrirChromium, abrirPreview } = await import(pathToFileURL(raiz + '/tools/navegador.mjs'));
const [lx, lz] = lobo.split(',').map(Number), [ax, az] = alvo.split(',').map(Number);
const o = [lx, lz].map((v) => Math.round((v - 40) / 16) * 16);
const u = new URL(await abrirPreview(process.env.DIST));
for (const [k, v] of Object.entries({ semente: sem, x: o[0], z: o[1], ...(modo !== '-' ? { modo } : {}) })) u.searchParams.set(k, v);
const b = await abrirChromium();
try {
  const p = await b.newPage({ viewport: { width: Number(process.env.W ?? 720), height: Number(process.env.H ?? 720) }, deviceScaleFactor: Number(process.env.DPR ?? 1), hasTouch: !!process.env.TOQUE, isMobile: !!process.env.TOQUE });
  p.on('pageerror', (e) => console.log('ERRO', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('ERRO', m.text().slice(0, 300)));
  await p.addInitScript(() => { window.__q = 0; let g;
    Object.defineProperty(window, '__GALAPAGO__', { configurable: true, get() { return g; }, set(v) { g = v; const r = v.pipeline.render.bind(v.pipeline);
      v.pipeline.render = (cena, cam, ...a) => { window.__q++; const c = window.__cam;
        if (c) { const w = g.world.wolf.root.position, [X, Z] = c.lobo; const rig = g.rig, s = [rig.height, rig.pitch, rig.yaw]; rig.height = c.h; rig.pitch = c.pitch; rig.yaw = c.yaw; rig.focus.set(w.x + c.alvo[0] - X, w.y + 0.5, w.z + c.alvo[1] - Z); rig.updateProjection(); cam.updateMatrixWorld(true); }
        return r(cena, cam, ...a); }; } }); });
  await p.goto(u.href, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__q >= 3, null, { timeout: 180000 });
  const quadros = async (n) => { const q = await p.evaluate(() => window.__q); await p.waitForFunction((k) => window.__q >= k, q + n, { timeout: 180000 }); };
  await p.evaluate(([lx, lz, ox, oz, e]) => { const G = window.__GALAPAGO__; const [a, c] = G.janela?.origem ?? [ox, oz]; G.corpo.pos.x = (lx - a) * 32; G.corpo.pos.y = (lz - c) * 32; G.tempo.pularPara({ estacao: e, diaDaEstacao: 14, hora: 12 }); G.clima?.forcar?.('limpo'); }, [lx, lz, ...o, Number(process.env.EST ?? 1)]);
  await quadros(4);
  for (const [i, c] of cams.entries()) { const [h, yaw, pitch] = c.split(':').map(Number);
    await p.evaluate((c) => { window.__cam = c; }, { h, yaw: yaw * Math.PI / 180, pitch: pitch * Math.PI / 180, lobo: [lx, lz], alvo: [ax, az] });
    await quadros(4); await p.screenshot({ path: `${pref}_${i}.png` });
    console.log(pref, i, JSON.stringify(await p.evaluate(() => { const s = window.__GALAPAGO__.pipeline.getStats(); return [s.calls, s.triangles]; })));
  }
} finally { await b.close(); }
process.exit(0);
