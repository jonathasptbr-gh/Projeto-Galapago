// node foto.mjs --saida x.png [--ir lago | --em X,Z] [--toques 1] [--semente 42] [--hora 11] [--estacao 0] [--clima tempestade]
//   [--altura 6..18.75] [--giro graus] [--modo artistico] [--dist pasta] [--tam 412x915]
import { writeFileSync } from 'node:fs';
const R = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const { abrirChromium, abrirPreview } = await import(`${R}/tools/navegador.mjs`);
const { desenhar } = await import(`${R}/web/e2e/sem_desenho.mjs`);
const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : d; };
const t0 = Date.now(), [w, h] = arg('tam', '412x915').split('x').map(Number);
const base = await abrirPreview(arg('dist') ?? undefined), b = await abrirChromium();
const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
p.on('pageerror', (e) => console.error('pageerror', e.message));
p.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 500)); });
const u = new URL(base); u.searchParams.set('semente', arg('semente', '42'));
const em = arg('em')?.split(',').map(Number);
if (em) { u.searchParams.set('x', Math.round((em[0] - 40) / 16) * 16); u.searchParams.set('z', Math.round((em[1] - 40) / 16) * 16); }
await p.goto(u.href, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__GALAPAGO__?.testeGpu, null, { timeout: 120000 });
if (arg('modo') === 'artistico') await p.evaluate(() => document.getElementById('modo').click());
await desenhar(p, false);
const ir = arg('ir');
for (let n = 0; ir && n < Number(arg('toques', '1')); n++) {
  await p.evaluate((id) => document.getElementById(id).click(), `ir_${ir}`);
  const d = await p.waitForFunction((id) => /.*(TOQUE DE NOVO|: N[AO] ).*/.exec(document.getElementById(id).textContent)?.[0], `ir_${ir}`, { timeout: 120000 });
  console.log(await d.jsonValue()); await p.waitForTimeout(1500);
}
if (em) await p.evaluate(([x, z]) => { const G = window.__GALAPAGO__, [ox, oz] = G.janela.origem; G.corpo.pos.x = (x - ox) * 32; G.corpo.pos.y = (z - oz) * 32; }, em);
await p.evaluate((o) => {
  const G = window.__GALAPAGO__;
  G.tempo.pularPara({ estacao: +o.estacao, diaDaEstacao: 14, hora: +o.hora });
  if (o.clima) G.clima.forcar(o.clima);
  if (o.giro) G.rig.yaw = +o.giro * Math.PI / 180;
  if (o.altura) G.rig.zoomBy(+o.altura / G.rig.height);
}, { estacao: arg('estacao', '0'), hora: arg('hora', '11'), clima: arg('clima', 'limpo'), giro: arg('giro'), altura: arg('altura') });
await p.waitForTimeout(+arg('espera','3000'));
await desenhar(p, true); await p.evaluate((v) => { window.__so = v; }, arg("so"));
const r = await p.evaluate(() => {
  const G = window.__GALAPAGO__;
  const so = window.__so; if (so) { G.scene.traverse((o) => { if ((o.isMesh || o.isInstancedMesh || o.isPoints) && !/^(terreno_gerado|relevo)$/.test(o.name) && !(so !== 'seco' && /^(lago_rio|pocas_relevo)$/.test(o.name))) o.visible = false; }); }
  G.testeGpu.desenharParado(); G.testeGpu.desenharParado();
  const c = G.pipeline.renderer.domElement, d = document.createElement('canvas'); [d.width, d.height] = [c.width, c.height];
  d.getContext('2d').drawImage(c, 0, 0); const [ox, oz] = G.janela.origem;
  return { png: d.toDataURL('image/png'), em: [ox + G.corpo.pos.x / 32, oz + G.corpo.pos.y / 32], altura: G.rig.height, giro: G.rig.yaw * 180 / Math.PI, hora: G.tempo.estado().hora, clima: G.clima.forcado, tela: [c.width, c.height], s: G.pipeline.getStats() };
});
writeFileSync(arg('saida'), Buffer.from(r.png.split(',')[1], 'base64')); delete r.png;
console.log(JSON.stringify(r), `${((Date.now() - t0) / 1000).toFixed(0)} s`);
await b.close(); process.exit(0);
