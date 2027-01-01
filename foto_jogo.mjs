// node foto_jogo.mjs <raiz do repo> <prefixo> <semente> <X,Z lobo> <hora;estacao,...> <cam|alvo> ...
import { pathToFileURL } from 'node:url';
const [raiz, pref, sem, lobo, momentos, ...cams] = process.argv.slice(2);
const { abrirChromium, abrirPreview } = await import(pathToFileURL(raiz + '/tools/navegador.mjs'));
const [lx, lz] = lobo.split(',').map(Number);
const o = [lx, lz].map((v) => Math.round((v - 40) / 16) * 16);
const u = new URL(await abrirPreview());
u.searchParams.set('semente', sem); u.searchParams.set('x', o[0]); u.searchParams.set('z', o[1]);
const b = await abrirChromium();
try {
  const p = await b.newPage({ viewport: { width: 640, height: 640 } });
  p.on('pageerror', (e) => console.log('ERRO', e.message));
  await p.addInitScript((l) => { window.__lobo = l;
    window.__q = 0; let g;
    Object.defineProperty(window, '__GALAPAGO__', { configurable: true, get() { return g; }, set(v) {
      g = v; const r = v.pipeline.render.bind(v.pipeline);
      v.pipeline.render = (cena, cam, ...a) => {
        window.__q++;
        const c = window.__cam;
        if (c) { const w = g.world.wolf.root.position, [X, Z] = window.__lobo; const P = (i) => [w.x + c[i] - X, w.y + c[i + 1], w.z + c[i + 2] - Z]; const A = P(0), B = P(3), d = [0,1,2].map((i) => A[i] - B[i]), L = 4.5 / Math.hypot(...d); cam.position.set(B[0] + d[0] * L, B[1] + d[1] * L, B[2] + d[2] * L); cam.lookAt(...B); cam.zoom = c[6]; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); }
        return r(cena, cam, ...a);
      };
    } });
  }, [lx, lz]);
  await p.goto(u.href, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__q >= 3, null, { timeout: 180000 });
  const quadros = async (n) => { const q = await p.evaluate(() => window.__q); await p.waitForFunction((k) => window.__q >= k, q + n, { timeout: 180000 }); };
  await p.evaluate(([lx, lz, ox, oz]) => { const G = window.__GALAPAGO__; const [a, c] = G.janela?.origem ?? [ox, oz]; G.corpo.pos.x = (lx - a) * 32; G.corpo.pos.y = (lz - c) * 32; }, [lx, lz, ...o]);
  await quadros(3);
  for (const m of momentos.split(',')) {
    const [h, e] = m.split(';').map(Number);
    await p.evaluate(([h, e]) => window.__GALAPAGO__.tempo.pularPara({ estacao: e, diaDaEstacao: 14, hora: h }), [h, e]);
    await quadros(3);
    for (const [i, c] of cams.entries()) {
      await p.evaluate((c) => { window.__cam = c; }, c.split(',').map(Number));
      await quadros(4);
      await p.screenshot({ path: `${pref}_${h}h_e${e}_${i}.png` });
    }
  }
  console.log('ok', await p.evaluate(() => window.__q));
} finally { await b.close(); }
process.exit(0);
