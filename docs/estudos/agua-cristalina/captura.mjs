// Fotos do ensaio da água, com `ensaio.patch` aplicado e `web/` construída:
//   JUNTAS=1 node captura.mjs <pasta> HOJE,LEVE,COMPLETO '[{"n":"lago","x":58,"z":682,"zoom":1}]' [dist]
// LODO, FOLHAS, PRADO, PEDRA e AREIA dão o COMPLETO com aquele fundo no lago raso.
// Uma foto por navegador: com mais de uma página o desenho por software trava.
import { abrirChromium, abrirPreview } from '../../../tools/navegador.mjs';
import { desenhar } from '../../../web/e2e/sem_desenho.mjs';
const [,, pasta, versoes, cenasJ, dist] = process.argv;
const base = await abrirPreview(dist);
const b = await abrirChromium(), t0 = Date.now();
const CHAVE = { HOJE: '', LEVE: '&agua=leve', COMPLETO: '&agua=completo', REFLEXO: '&agua=completo&sem=espelho' };
const fila = JSON.parse(cenasJ).flatMap((c) => versoes.split(',').map((v) => [c, v]));
async function foto(c, v) {
  const p = await b.newPage({ viewport: { width: c.larg ?? 412, height: c.alt ?? 720 }, deviceScaleFactor: 1.75 });
  const erros = [], t1 = Date.now(), tempos = [], marca = (n) => tempos.push(`${n} ${((Date.now() - t1) / 1000).toFixed(0)}s`);
  p.on('console', (m) => { if (m.type() === 'error') erros.push(m.text().slice(0, 700)); });
  p.on('pageerror', (e) => erros.push(e.message));
  await p.addInitScript(() => { window.__q = 0; let g; Object.defineProperty(window, '__GALAPAGO__', { configurable: true, get() { return g; }, set(x) { g = x; const o = x.pipeline.render.bind(x.pipeline); x.pipeline.render = (...a) => { window.__q++; return o(...a); }; } }); });
  const [ox, oz] = [c.x, c.z].map((n) => Math.round((n - 40) / 16) * 16);
  await p.goto(`${base}?semente=${c.semente ?? 42}&x=${ox}&z=${oz}${c.modo ? `&modo=${c.modo}` : ''}${CHAVE[v] ?? `&agua=completo&fundo=${v.toLowerCase()}`}`, { waitUntil: 'domcontentloaded' });
  const quadros = async (n) => { const q = await p.evaluate(() => window.__q); await p.waitForFunction((k) => window.__q >= k, q + n, { timeout: 80000 }); };
  await p.waitForFunction(() => window.__q >= 3, null, { timeout: 80000 });
  marca('abriu');
  await desenhar(p, false);
  const inf = await p.evaluate((c) => {
    const G = window.__GALAPAGO__;
    G.tempo.pularPara({ estacao: c.estacao ?? 0, diaDaEstacao: 14, hora: c.hora ?? 11 });
    if (c.clima) G.clima?.forcar?.(c.clima);
    if (c.cheia) { G.agua.cheia = c.cheia; G.agua.aplicarCheia(c.cheia * 0.15); }
    const [jx, jz] = G.janela?.origem ?? [0, 0];
    G.corpo.pos.x = ((c.lx ?? c.x) - jx) * 32; G.corpo.pos.y = ((c.lz ?? c.z) - jz) * 32; G.corpo.rota = [];
    if (c.zoom) G.rig.zoomBy(c.zoom);
    G.rig.yaw = c.yaw ?? 0; G.rig.apply?.();
    return [jx, jz, Object.keys(G).includes('clima')];
  }, c);
  await p.waitForTimeout(c.espera ?? 2500);
  await p.evaluate((c) => { const G = window.__GALAPAGO__, r = G.world.wolf.root.position, [jx, jz] = G.janela?.origem ?? [0, 0]; G.rig.focusOn(r.x + (c.x - (c.lx ?? c.x)), r.y + 0.3, r.z + (c.z - (c.lz ?? c.z))); if (c.prep) new Function('G', c.prep)(G); }, c);
  await p.waitForTimeout(800);
  marca('posto');
  await desenhar(p, true);
  await quadros(3);
  await p.evaluate((c) => { const G = window.__GALAPAGO__, r = G.world.wolf.root.position; G.rig.focusOn(r.x + (c.x - (c.lx ?? c.x)), r.y + 0.3, r.z + (c.z - (c.lz ?? c.z))); }, c);
  await quadros(2);
  marca('desenhou');
  await p.addStyleTag({ content: 'body>*:not(canvas){visibility:hidden!important} canvas{visibility:visible!important}' });
  await p.screenshot({ path: `${pasta}/${c.n}_${v}.png`, timeout: 180000 });
  console.log(c.n, v, tempos.join(' '), JSON.stringify(inf), `${((Date.now() - t0) / 1000).toFixed(0)}s`, JSON.stringify(await p.evaluate(() => window.__GALAPAGO__.pipeline.getStats())), erros.length ? `ERROS ${erros.slice(0, 2).join(' | ')}` : '');
  await p.close();
}
await Promise.all(Array.from({ length: +(process.env.JUNTAS ?? 1) }, async () => { while (fila.length) { const [c, v] = fila.shift(); try { await foto(c, v); } catch (e) { console.log(c.n, v, 'FALHOU', e.message.slice(0, 300), e.stack?.split('\n').find((l) => l.includes('captura.mjs'))); } } }));
await b.close(); process.exit(0);
