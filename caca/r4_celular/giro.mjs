// Gira o aparelho AO VIVO (360x800 <-> 800x360): estado e imagem têm de ser os de quem abriu já nessa posição. uso: node giro.mjs [foto]
import { abrir } from '../jogo.mjs'; import { servir } from './servidor.mjs'; import { writeFileSync } from 'node:fs';
const { url } = await servir((p) => (p === '/sw.js' ? '404' : undefined)); const foto = process.argv[2] === 'foto';
const est = (j) => j.ev(() => { const g = __GALAPAGO__, c = g.rig.camera, p = g.pipeline, s = g.world?.sun?.shadow ?? null; const cv = document.getElementById('game'), b = cv.getBoundingClientRect(); return { cam: [c.left, c.right, c.top, c.bottom].map((v) => +v.toFixed(2)), buf: [cv.width, cv.height], css: [b.width, b.height], alvo: [p.target?.width, p.target?.height], dpr: +p.dpr.toFixed(2), sombra: s && [s.camera.right, s.camera.top, s.mapSize.x, s.mapSize.y].map((v) => +v.toFixed(1)), painelH: getComputedStyle(document.documentElement).getPropertyValue('--altura-tela') }; });
const W = foto ? 240 : 360, H = foto ? 532 : 800;
const cena = async (nome, ini, seq) => { const j = await abrir({ base: url, largura: ini[0], altura: ini[1], desenho: foto }); await j.passar(200);
  for (const v of seq) { await j.page.setViewportSize({ width: v[0], height: v[1] }); await new Promise((r) => setTimeout(r, 700)); await j.passar(100); }
  await j.passar(400 - 100 * seq.length); console.log(nome.padEnd(24), JSON.stringify(await est(j))); if (foto) { await j.passar(17); writeFileSync(new URL(`./giro_${nome.replace(/\W+/g, '_')}.png`, import.meta.url), Buffer.from((await j.ev(() => { window.__caca.quadro(16.7); return document.getElementById('game').toDataURL('image/png'); })).split(',')[1], 'base64')); } console.log('  erros', j.erros.slice(0, 3)); await j.fechar(); };
if (process.argv[3] !== 'gira') await cena('nasce deitado', [H, W], []); await cena('em pe gira', [W, H], [[H, W]]);
if (!foto) { await cena('nasce em pe', [W, H], []); await cena('ida e volta', [W, H], [[H, W], [W, H]]); }
process.exit(0);
