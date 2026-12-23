// Bichos da água num lugar P: chegando de longe (teleporte) × abrindo o jogo ali. teleporte repetido ao mesmo lugar. ALVO=<cópia> node repete.mjs
const { abrir: abrir0 } = await import(`${process.env.ALVO}/caca/jogo.mjs`);
const { abrirPreview } = await import(`${process.env.ALVO}/tools/navegador.mjs`);
const base = await abrirPreview();
const abrir = (o) => abrir0({ ...o, base });
const semente = 42;
const prepara = (j) => j.ev(() => {
  const V = Map.prototype.values; window.F = {};
  const S0 = Map.prototype.set;
  Map.prototype.values = function () { if (this.size && !F.b) { const a = V.call(this).next().value; if (a && typeof a === 'object' && 'refX' in a && 'casaX' in a) F.b = this; } return V.call(this); };
  Map.prototype.set = function (k, v) { if (v && typeof v === 'object' && 'hab' in v && 'terra' in v) F.cel = this; return S0.call(this, k, v); };
  F.pos = () => { const g = __GALAPAGO__; return { x: g.origem.x + g.corpo.pos.x / 32, z: g.origem.y + g.corpo.pos.y / 32 }; };
  F.ir = (x, z) => { const g = __GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: (x - g.origem.x) * 32, y: (z - g.origem.y) * 32 }; };
  F.anda = async (ms) => { const c = window.__caca; const t0 = Date.now(); while (Date.now() - t0 < ms) { c.quadro(Math.min(33, 16)); await new Promise((r) => setTimeout(r, 12)); } };
  F.conta = () => { const o = {}; for (const b of [...(F.b ? V.call(F.b) : [])]) o[b.esp] = (o[b.esp] ?? 0) + 1; const g = __GALAPAGO__, p = F.pos(); let agua = 0; for (let a = -26; a <= 26; a += 2) for (let b = -26; b <= 26; b += 2) if (g.profundidadeAgua(p.x + a, p.z + b) > 0.03) agua++; return { pos: p, origem: g.origem, bichos: o, pontosDeAgua: agua }; };
});
const espera = (j, ms) => j.ev((m) => F.anda(m), ms);
for (let n = 0; n < 4; n++) {
  const j = await abrir({ semente, query: 'x=528&z=-112' }); await prepara(j); await espera(j, 3000 + 230 * n);
  const r = await j.ev(async () => {
    const g = __GALAPAGO__, o0 = `${g.origem.x},${g.origem.y}`, t0 = Date.now(); let ms = 0, q = 0, secas = 0; F.ir(167.6, -76.5);
    while (!ms && Date.now() - t0 < 20000) { await F.anda(1); q++; if (`${g.origem.x},${g.origem.y}` !== o0) ms = Date.now() - t0; }
    await F.anda(9000); const c = F.conta(); return { trocaMs: ms, quadrosFora: q, peixe: c.bichos.peixe ?? 0, sapo: c.bichos.sapo ?? 0, pontosDeAgua: c.pontosDeAgua };
  });
  console.log(process.env.ALVO.split('/').pop(), JSON.stringify(r), j.erros.length); await j.fechar();
}
process.exit(0);
