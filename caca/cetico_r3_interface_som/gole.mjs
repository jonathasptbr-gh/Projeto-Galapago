// Semente e pose diferentes; controles: (A) acordada sem toque até encher -> goles param; (B) deitada longe da água -> 0; (C) deitar bebendo.
import { abrirComSom } from '../r3_interface_som/apoio.mjs';
import { save } from '../cetico_vida/ap.mjs';
const sem = Number(process.argv[2] ?? 7), hora = Number(process.argv[3] ?? 13);
const j = await abrirComSom({ semente: sem, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(sem, { sede: .45, sono: .4 }, { idadeDias: 3, viuDia: true }, null, 20 * 86400 + hora * 3600) } });
const info = () => j.ev(() => ({ aviso: document.getElementById('avisoNec').textContent, rel: !document.getElementById('relatorio').hidden }));
const goles = async (ms) => { await j.ev(() => (window.__som.golpes.length = 0)); await j.passar(ms, 50); return j.ev(() => window.__som.golpes.filter((g) => Math.abs(g.inicio - 0.68) < 0.001).length); };
const tocarNela = async () => { const a = await j.ev(() => { const g = window.__GALAPAGO__, v = g.world.wolf.root.position.clone(); v.y += 0.4; v.project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
  await j.toque('touchStart', [[...a, 1]]); await j.passar(60); await j.toque('touchEnd', []); await j.passar(900, 50); };
const achar = (seco) => j.ev((seco) => { const g = window.__GALAPAGO__, c = g.corpo, ax = g.origem.x + c.pos.x / 32, az = g.origem.y + c.pos.y / 32, P = (x, z) => g.profundidadeAgua(x, z);
  for (let r = 0; r < 45; r += 0.5) for (let k = 0; k < 40; k++) { const a = k / 40 * 6.283, x = ax + Math.cos(a) * r, z = az + Math.sin(a) * r; if (P(x, z) > 0.02) continue;
    const viz = (R) => [0, 1, 2, 3, 4, 5, 6, 7].some((q) => P(x + Math.cos(q * .785) * R, z + Math.sin(q * .785) * R) > 0.1);
    if (seco ? !viz(1) && !viz(2) && !viz(3) : viz(0.7)) return { x, z }; } return null; }, seco);
const por = (p) => j.ev((p) => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: (p.x - g.origem.x) * 32, y: (p.z - g.origem.y) * 32 }; }, p);
const s = await achar(true), m = await achar(false); console.log({ s, m });
await por(s); await j.passar(1200, 50); await tocarNela(); console.log('B longe da água, deitada:', await info(), 'goles 4 s =', await goles(4000), '(esperado 0)');
if (!(await info()).rel) { await tocarNela(); console.log('acordou', await info());
await por(m); await j.passar(900, 50); console.log('acordada na beira', await info(), 'goles 2 s =', await goles(2000));
await tocarNela(); console.log('C deitou bebendo:', await info());
for (let k = 0; k < 3; k++) console.log('  goles 4 s =', await goles(4000), '(esperado 0)', await info(), 'camada dormir', (await j.camadas()).dormir);
await tocarNela(); console.log('acordou de novo', await info()); await j.passar(500, 50);
let n = 0; for (; n < 5; n++) { const g = await goles(4000); console.log('A acordada: goles 4 s =', g, await info()); if (!g) break; } }
console.log(j.erros); await j.fechar(); process.exit(0);
