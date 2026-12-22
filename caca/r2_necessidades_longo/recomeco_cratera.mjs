// Morte -> recomeço com crateras cavadas no ponto de início (e chuva): onde ela renasce? água, sólido, presa?
import { abrir, save } from '../cetico_vida/ap.mjs';
const SEM = Number(process.argv[2] ?? 42);
const j = await abrir({ semente: SEM, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1' } });
const est = () => j.ev(() => { const g = window.__GALAPAGO__, px = g.mundo.celulaPx, c = g.mundo.celulaDe(g.corpo.pos); return { p: [+(g.origem.x + g.corpo.pos.x / px).toFixed(2), +(g.origem.y + g.corpo.pos.y / px).toFixed(2)], andavel: g.mundo.andavel(c, 'superficie'), y: +g.world.wolf.root.position.y.toFixed(2), ed: g.edicoesRelevo?.length ?? g.edicoesRelevo?.()?.length, viz: [-3, 3].flatMap((k) => [[k, 0], [0, k]]).filter(([a, b]) => g.mundo.andavel({ x: c.x + a, y: c.y + b }, 'superficie')).length, url: location.search, vida: localStorage.getItem('galapago-vida-v1')?.length, dia: g.tempo.estado().dia, h: g.tempo.estado().hora.toFixed(1) }; });
await j.passar(500); console.log('início', JSON.stringify(await est()));
const ini = (await est()).p;
await j.ev(async ([x, z]) => { const g = window.__GALAPAGO__; for (const [a, b] of [[0, 0], [3, 0], [0, 3], [-3, 0], [0, -3]]) { for (let k = 0; k < 2; k++) g.editarRelevo('cratera', { x: x + a, z: z + b }); await window.__caca.passar(3000, 50); } }, ini);
console.log('cavado', JSON.stringify(await est()));
await j.ev(() => { document.getElementById('relogioTeste').click(); document.getElementById('relogioTeste').click(); for (let k = 0; k < 3; k++) document.getElementById('zerarTrecho').click(); for (let k = 0; k < 4; k++) document.getElementById('ferirVida').click(); });
const nav = j.page.waitForEvent('load', { timeout: 60000 });
for (let k = 0; k < 90 && (await j.ev(() => document.getElementById('morte').hidden)); k++) await j.passar(100);
console.log('morte:', await j.ev(() => document.getElementById('morte').textContent.replace('\n', ' / ')));
await j.passar(3300).catch(() => {}); await nav;
await j.page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 60000 }); await j.ev(() => window.__caca.ligar());
await j.passar(800); console.log('recomeço', JSON.stringify(await est()));
// anda para fora?
for (const [dx, dy] of [[80, 0], [0, -120], [-80, 0]]) { await j.toque('touchStart', [[120, 260, 1]]); for (let q = 1; q <= 8; q++) { await j.toque('touchMove', [[120 + dx * q / 8, 260 + dy * q / 8, 1]]); await j.passar(33); } await j.toque('touchEnd', []); await j.passar(4000, 33); console.log('  traço', dx, dy, JSON.stringify((await est()).p)); }
console.log(j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
