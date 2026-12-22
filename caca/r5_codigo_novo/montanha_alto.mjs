// MONTANHA: no cume e na encosta, o traço cai onde o dedo toca? Fotos no sol, na chuva e com neve.
import { abrir } from '../jogo.mjs';
const sem = 42, C = [253.13, 743.46], enc = [C[0] + 30, C[1] + 22];
const j = await abrir({ semente: sem, largura: 300, altura: 480, pref: { 'galapago-teste-montanha-m0': '1' }, query: `x=${Math.round((C[0] - 40) / 16) * 16}&z=${Math.round((C[1] - 40) / 16) * 16}` });
const D = new URL('.', import.meta.url).pathname;
const foto = async (n) => { await j.ev(async () => { __caca.desenho = true; await __caca.passar(66, 33); }); await j.page.screenshot({ path: D + n + '.png', timeout: 90000 }); await j.ev(() => { __caca.desenho = false; }); };
await j.passar(500); console.log(await j.ev(() => { const g = __GALAPAGO__; return [g.origem, g.corpo.pos.x / 32 + g.origem.x, g.corpo.pos.y / 32 + g.origem.y, g.mundo.alturaEm(g.corpo.pos)]; }));
for (const [nome, p] of [['cume', C], ['encosta', enc], ['encosta2', [C[0] - 25, C[1] - 30]]]) {
  await j.ev((p) => { const g = __GALAPAGO__; g.corpo.cancelarRota(); g.corpo._autoEspera = 1e9; g.corpo.pos = { x: (p[0] - g.origem.x) * 32, y: (p[1] - g.origem.y) * 32 }; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 12, hora: 11 }); g.clima.forcar('ensolarado'); }, p);
  await j.passar(2500, 33); await foto('mont_' + nome);
  for (const [dx, dz] of [[4, 0], [-4, 0], [0, 5], [0, -5]]) {
    const q = await j.ev(([dx, dz]) => { const g = __GALAPAGO__; const P = 32, x = g.corpo.pos.x + dx * P, y = g.corpo.pos.y + dz * P; const de = (x, y) => { const v = g.rig.camera.position.clone().set(x / P + g.origem.x, g.mundo.alturaEm({ x, y }), y / P + g.origem.y).project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }; return { a: de(g.corpo.pos.x, g.corpo.pos.y), b: de(x, y), alvo: [x, y], h: [g.mundo.alturaEm(g.corpo.pos), g.mundo.alturaEm({ x, y })] }; }, [dx, dz]);
    await j.toque('touchStart', [[...q.a, 1]]); for (let k = 1; k <= 12; k++) { await j.toque('touchMove', [[q.a[0] + (q.b[0] - q.a[0]) * k / 12, q.a[1] + (q.b[1] - q.a[1]) * k / 12, 1]]); await j.passar(8, 8); }
    await j.toque('touchEnd', []); await j.passar(17, 17);
    console.log(nome, 'para', dx, dz, 'h', q.h.map((v) => v.toFixed(1)).join('->'), 'tela', q.b.map(Math.round), await j.ev((q) => { const c = __GALAPAGO__.corpo, r = c.rota, f = r[r.length - 1]; return r.length ? `fim do traço a ${(Math.hypot(f.x - q.alvo[0], f.y - q.alvo[1]) / 32).toFixed(2)} m do ponto tocado (ESPERADO ~0)` : 'sem rota'; }, q));
    await j.ev(() => __GALAPAGO__.corpo.cancelarRota()); await j.passar(400, 33);
  }
}
await j.ev(() => __GALAPAGO__.clima.forcar('tempestade')); await j.passar(4000, 33); await foto('mont_chuva');
await j.ev(() => { const g = __GALAPAGO__; g.tempo.pularPara({ estacao: 3, diaDaEstacao: 12, hora: 11 }); g.clima.forcar('nevasca'); }); await j.passar(4000, 33); await foto('mont_neve');
console.log(j.erros.slice(0, 5)); await j.fechar(); process.exit(0);
