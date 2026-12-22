import { abrir } from './abrir.mjs';
const sem = Number(process.argv[2] ?? 42), agua = process.argv[3] === '1', N = Number(process.argv[4] ?? 14);
const j = await abrir({ semente: sem, pref: agua ? { 'galapago-hab-agua': '1' } : {} }); await j.passar(300);
const r = await j.ev(async ([N, agua]) => {
  const g = window.__GALAPAGO__, c = g.corpo, q = window.__caca.quadro, PX = 32; let s = 99; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const out = []; let tent = 0;
  while (out.length < N && tent++ < 6000) {
    const o = g.origem, x = o.x + 16 + rnd() * 48, z = o.y + 16 + rnd() * 48, a = rnd() * 6.283; const P = (d) => [x + Math.cos(a) * d, z + Math.sin(a) * d];
    if (g.profundidadeAgua(...P(3)) < .28 || g.profundidadeAgua(...P(0)) > 0 || g.mundo.falesiaEm({x:(x-o.x)*PX,y:(z-o.y)*PX})) continue;
    const m = g.mundo; c.cancelarRota(); c._recargas = {}; c.energia = 1; c.pos = { x: (x - o.x) * PX, y: (z - o.y) * PX }; q(16.67); q(16.67);
    const pts = []; for (let i = 0; i <= 32; i++) { const p = P(i / 4); pts.push({ x: (p[0] - o.x) * PX, y: (p[1] - o.y) * PX }); }
    c.comandar({ acao: 'mover', pontos: pts }, m, []); if (agua) c.comandar({ acao: 'segurar' }, m, []);
    let ya = null, pior = { dy: 0 }, solto = false; const ev=[];
    for (let k = 0; k < 420 && c.emRota(); k++) {
      if (agua && !solto && g.profundidadeAgua(c.pos.x / PX + g.origem.x, c.pos.y / PX + g.origem.y) > .28 && k > 20) { c.comandar({ acao: 'soltar_segurar' }, m, []); solto = k; }
      const ar = c.noAr(); q(1000 / 60); const y = g.world.wolf.root.position.y, p = [c.pos.x / PX + g.origem.x, c.pos.y / PX + g.origem.y];
      if (ya !== null && !ar && !c.noAr() && Math.abs(y - ya) > Math.abs(pior.dy)) pior = { dy: +(y - ya).toFixed(3), k, p: p.map((v) => +v.toFixed(2)), prof: +g.profundidadeAgua(...p).toFixed(2), sprint: c.correndo() };
      ya = y; if (k % 40 === 0) await new Promise((r) => setTimeout(r, 0));
    } out.push({ ...pior, solto });
  } return out; }, [N, agua]);
console.log('semente', sem, 'ÁGUA', agua, 'maior salto de altura num quadro (u):'); for (const x of r) console.log(JSON.stringify(x));
await j.fechar(); process.exit(0);
