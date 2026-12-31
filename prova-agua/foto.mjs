// node foto.mjs semente bx bz topo dx dz saida [tiros json] ; dist por env DIST
import { abrirChromium, abrirPreview } from '/tmp/claude-0/s/721978890785/scratchpad/agua/wt-queda/tools/navegador.mjs';
const [sem, bx, bz, topo, dx, dz] = process.argv.slice(2, 8).map(Number), saida = process.argv[8];
const tiros = JSON.parse(process.argv[9] ?? '[{"n":"a","giro":0,"h":6}]');
const url = new URL(await abrirPreview(process.env.DIST));
url.searchParams.set('semente', String(sem));
if (process.env.MODO) url.searchParams.set('modo', process.env.MODO);
for (const [k, v] of [['x', bx], ['z', bz]]) url.searchParams.set(k, String(Math.round((v - 40) / 16) * 16));
const b = await abrirChromium();
try {
  const p = await b.newPage({ viewport: { width: 420, height: 420 }, deviceScaleFactor: 1.7 });
  p.on('pageerror', (e) => console.log('ERRO', e.message));
  await p.addInitScript(() => { window.__q = 0; let g; Object.defineProperty(window, '__GALAPAGO__', { configurable: true, get() { return g; }, set(v) { g = v; const o = v.pipeline.render.bind(v.pipeline); v.pipeline.render = (...a) => { window.__q++; window.__fixa?.(); return o(...a); }; } }); });
  await p.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForFunction(() => window.__q >= 3, null, { timeout: 240000 });
  console.log('pronto', performance.now() | 0); await p.waitForTimeout(3000);
  const info = await p.evaluate(([bx, bz, dx, dz]) => {
    const G = window.__GALAPAGO__;
    G.tempo.pularPara({ estacao: 0, diaDaEstacao: 14, hora: 11 });
    // O lobo rio abaixo e de lado, fora da vista da borda.
    G.porEm?.(bx + dx * 6 - dz * 6, bz + dz * 6 + dx * 6, 0);
    const [ox, oz] = G.janela?.origem ?? [Math.round((bx - 40) / 16) * 16, Math.round((bz - 40) / 16) * 16];
    G.corpo.pos.x = (bx + dx * 6 - dz * 6 - ox) * 32; G.corpo.pos.y = (bz + dz * 6 + dx * 6 - oz) * 32;
    const nomes = {}; G.scene.traverse((m) => { if (m.isMesh && m.material?.transparent) nomes[m.material.name + '|' + m.name] = (nomes[m.material.name + '|' + m.name] ?? 0) + 1; });
    return { origem: [ox, oz], nomes };
  }, [bx, bz, dx, dz]);
  console.log(JSON.stringify(info));
  await p.addStyleTag({ content: 'body > *:not(:has(canvas)):not(canvas) { visibility: hidden !important }' });
  const espera = async (n) => { const q = await p.evaluate(() => window.__q); await p.waitForFunction((k) => window.__q >= k, q + n, { timeout: 240000 }); };
  await espera(3);
  for (const t of tiros) {
    await p.evaluate(([t, bx, bz, topo, dx, dz]) => {
      const G = window.__GALAPAGO__, r = G.rig;
      r.elasticFollow = () => {};
      if (t.tempo !== undefined) G.fixarTempoDaBeira?.(t.tempo);
      window.__fixa = () => {
        r.yaw = Math.atan2(dx, dz) + (t.giro ?? 0) * Math.PI / 180;
        r.height = t.h ?? 6; r.pitch = (t.pitch ?? -23) * Math.PI / 180; r.ajustePitch = 0;
        r.focusOn(bx + dx * (t.ao ?? 0), topo + (t.sobe ?? 0), bz + dz * (t.ao ?? 0));
        r.updateProjection();
        const grao = G.scene.getObjectByName('quedas-graos'), ag = G.scene.getObjectByName('quedas-agua') ;
        for (const m of G.scene.children) if (m.material?.uniforms?.uQuedaT && t.T !== undefined) m.material.uniforms.uQuedaT.value = t.T;
        if (ag && t.ordem) {
          const g = ag.geometry, ix = g.index, n = g.drawRange.count, tp = g.getAttribute('tipo').array, por = [[], [], []], cor = t.ordem === 'nova' ? [0, 1, 2] : [1, 0, 2];
          for (let i = 0; i < n; i += 3) por[tp[ix.array[i] * 3]].push(ix.array[i], ix.array[i + 1], ix.array[i + 2]);
          ix.array.set(cor.flatMap((k) => por[k])); ix.clearUpdateRanges(); ix.addUpdateRange(0, n); ix.needsUpdate = true;
        }
        G.scene.traverse((m) => {
          if (!m.isMesh) return;
          const mat = m.material, nome = (Array.isArray(mat) ? '' : mat?.name) + '|' + m.name;
          for (const e of t.esconde ?? []) if (nome.includes(e)) { m.layers.mask = 0; (window.__esc ??= new Set()).add(m); }
        });
      };
      for (const m of window.__esc ?? []) m.layers.mask = 1;
      window.__esc = new Set();
    }, [t, bx, bz, topo, dx, dz]);
    await espera(3);
    await p.screenshot({ path: `${saida}_${t.n}.png`, timeout: 180000 });
    console.log(t.n, Date.now() % 1e6);
  }
} finally { await b.close(); }
process.exit(0);
