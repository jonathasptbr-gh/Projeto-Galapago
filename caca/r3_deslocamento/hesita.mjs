// SOBREVIVÊNCIA, afinidade baixa: ela hesita ao receber o traço. ESPERADO: parada em Idle por até 1,2 s. OBTIDO: segundos parada e clipe.
import { abrir } from '../r2_sequencias/base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), largura: 412, altura: 915, pref: { 'galapago-sobrevivencia': '1' } });
await j.passar(1000);
await j.ev(() => { const b = document.querySelector('#afinidadeTeste'); for (let i = 0; i < 4 && !/BAIXA/.test(b.textContent); i++) b.click(); window.par = 0; window.cl = {}; window.fz = 0; window.fs0 = null; window.am = async (n) => { const g = __GALAPAGO__, c = g.corpo, w = g.world.wolf; for (let k = 0; k < n; k++) { const x = g.origem.x * 32 + c.pos.x, y = g.origem.y * 32 + c.pos.y; __caca.quadro(1000 / 60); const f = w.faseMarcha(); if (c.emRota() && c.hesitarS > 0 && Math.hypot(g.origem.x * 32 + c.pos.x - x, g.origem.y * 32 + c.pos.y - y) < 1e-4) { par++; cl[f.clipe] = (cl[f.clipe] ?? 0) + 1; } } }; });
await j.passar(500);
await j.toca('touchStart', [[206, 480, 1]]); for (let k = 1; k <= 16; k++) { await j.toca('touchMove', [[206 + 4 * k, 480 - 14 * k, 1]]); await j.ev(() => am(2)); }
const solta = process.argv[3] !== 'segura'; if (solta) await j.toca('touchEnd', []); await j.ev(() => am(300)); if (!solta) await j.toca('touchEnd', []);
console.log(solta ? 'dedo solto ao fim do traço' : 'dedo na tela', await j.ev(() => ({ parada_s: +(par / 60).toFixed(2), clipes: cl })), j.erros); await j.fechar(); process.exit(0);
