// Ela PARADA de propósito com a rota viva: (1) carga do tiro/rosnado no meio do caminho, (2) hesitação da afinidade baixa ao receber o traço (SOBREVIVÊNCIA). ESPERADO: parada = Idle. OBTIDO: Gallop marchando no lugar.
import { abrir } from '../r2_sequencias/base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), largura: 412, altura: 915, pref: { 'galapago-sobrevivencia': '1' } });
await j.passar(1000);
await j.ev(() => { window.med = async (n) => { const g = __GALAPAGO__, c = g.corpo, w = g.world.wolf, X = () => [g.origem.x + c.pos.x / 32, g.origem.y + c.pos.y / 32]; let ci = 0, f0 = w.faseMarcha().fase, par = 0, [x, y] = X(); const cl = {}; const s0 = g.som.passos; for (let k = 0; k < n; k++) { __caca.quadro(1000 / 60); const [nx, ny] = X(), v = Math.hypot(nx - x, ny - y); x = nx; y = ny; const f = w.faseMarcha(); if (v < 1e-5) { par++; const e = f.clipe; cl[e] = (cl[e] ?? 0) + 1; let d = f.fase - f0; if (d < -.5) d += 1; if (Math.abs(d) < .3) ci += d; } f0 = f.fase; if (k % 8 === 0) await new Promise((r) => setTimeout(r)); } return { quadrosParada: par, clipesParada: cl, ciclos: +ci.toFixed(2) }; }; });
async function risco(dx, dy, m = 1) { await j.toca('touchStart', [[206, 480, 1]]); for (let k = 1; k <= 16; k++) { await j.toca('touchMove', [[206 + dx * k, 480 + dy * k, 1]]); await j.ev((m) => med(m), m); } await j.toca('touchEnd', []); }
console.log('repouso (controle):', await j.ev(() => med(60)));
await risco(4, -14); await j.ev(() => med(40));
console.log('carga do tiro andando:', await j.ev(() => { const g = __GALAPAGO__, c = g.corpo; const o = { id: 'x', pos: { x: c.pos.x + 200, y: c.pos.y }, raio: 5, vivo: true }; const k = [o]; c.marcaId = 'x'; const r = c._capturarCarga() ?? 0; c._iniciarCarga(); return med(44); }), await j.ev(() => [__GALAPAGO__.corpo.emRota(), __GALAPAGO__.corpo.eventos.length]));
await j.ev(() => med(700));
const bt = await j.ev(() => { const b = [...document.querySelectorAll('button')].filter((b) => /AFINIDADE/.test(b.textContent)); const o = []; for (let i = 0; i < 4 && b[0] && !/BAIXA/.test(b[0].textContent); i++) b[0].click(); return b.map((x) => x.textContent); });
console.log('botão:', bt); await j.ev(() => med(60));
await risco(4, -14); console.log('hesitação, logo depois do traço:', await j.ev(() => __GALAPAGO__.corpo.hesitarS), await j.ev(() => med(80)));
console.log(j.erros); await j.fechar(); process.exit(0);
