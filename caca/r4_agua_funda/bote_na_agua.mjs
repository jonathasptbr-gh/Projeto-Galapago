// Bote dado NADANDO, sobre o centro de cratera(s) no lago, em 8 rumos, por toque duplo de verdade no 1º rumo e por comando nos outros.
import { abrir, fim } from './base.mjs';
for (const n of [1, 2]) { const j = await abrir({ semente: 5, query: 'x=128&z=48' });
  const c0 = await j.ev(async (n) => { const G = __GALAPAGO__, c = G.corpo; T.por(168.5, 96.5); await __caca.passar(300, 16.7); for (let k = 0; k < n; k++) { T.por(168.5, 96.5); c.olhar = { x: 1, y: 0 }; G.editarRelevo('cratera'); await __caca.passar(1500, 16.7); } await __caca.passar(8000, 16.7); const e = G.edicoesRelevo.at(-1); T.c = [e.x, e.z];
    T.pre = async (r) => { const a = r * Math.PI / 4; T.por(...T.c); await __caca.passar(120, 16.7); c.olhar = { x: Math.cos(a), y: Math.sin(a) }; };
    T.voo = async () => { const m0 = T.m(); let far = 0, tranco = 0, pf = null, a = m0, voou = false; for (let k = 0; k < 60; k++) { __caca.quadro(16.7); const q = T.m(), d = Math.hypot(q.x - m0.x, q.z - m0.z); if (c.noAr()) voou = true; if (d > far) { far = d; pf = q; } if (d < far - 1e-3) tranco = Math.max(tranco, Math.hypot(q.x - a.x, q.z - a.z)); a = q; }
      const q = T.m(), y0 = T.lam(m0.x, m0.z), l1 = pf && T.lam(pf.x, pf.z); return `voou ${voou}; alcançou ${far.toFixed(2)} m (ali ${l1 === null ? 'terra' : 'água'}, ${((l1 ?? G.mundo.alturaEm(T.p(pf.x, pf.z))) - y0).toFixed(2)} m acima da lâmina de onde saiu), puxada de volta num quadro ${tranco.toFixed(2)} m, ficou a ${Math.hypot(q.x - m0.x, q.z - m0.z).toFixed(2)} m`; }; return T.c; }, n);
  await j.ev(() => T.pre(3)); for (let k = 0; k < 2; k++) { await j.toque('touchStart', [[40, 300, 1]]); await j.passar(33); await j.toque('touchEnd', []); await j.passar(33); }
  console.log(`${n} cratera(s), centro ${c0}`); console.log('  toque duplo 135°:', await j.ev(() => T.voo()));
  for (let r = 0; r < 8; r++) console.log(`  ${r * 45}°:`, await j.ev(async (r) => { await T.pre(r); __GALAPAGO__.corpo.comandar({ acao: 'pular' }, __GALAPAGO__.mundo, __GALAPAGO__.alvos); return T.voo(); }, r));
  if (n === 2) await fim(j); await j.fechar(); }
