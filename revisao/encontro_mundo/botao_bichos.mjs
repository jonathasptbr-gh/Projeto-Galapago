// Bichos da água num lugar P: chegando de longe (teleporte) × abrindo o jogo ali. PELO BOTÃO do jogo. ALVO=<cópia> node botao_bichos.mjs semente x z [ids]
const { abrir: abrir0 } = await import(`${process.env.ALVO}/caca/jogo.mjs`);
const { abrirPreview } = await import(`${process.env.ALVO}/tools/navegador.mjs`);
const base = await abrirPreview();
const abrir = (o) => abrir0({ ...o, base });
const [semente = 42, x0 = 208, z0 = -112] = process.argv.slice(2, 5).map(Number);
const ids = (process.argv[5] ?? 'testeAguaPeixes,testePeixeRio,testeSapoLama').split(',');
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
for (const id of ids) {
  let j = await abrir({ semente, query: `x=${x0}&z=${z0}` }); await prepara(j); await espera(j, 3000);
  const r = await j.ev(async (id) => {
    const b = document.getElementById(id), de = F.conta(); b.click();
    for (let k = 0; k < 120; k++) { await F.anda(500); if (!/PROCURANDO/.test(b.textContent)) break; }
    const texto = b.textContent; await F.anda(8000); return { de: de.pontosDeAgua, texto, ...F.conta() };
  }, id);
  console.log(id, 'PELO BOTÃO ', JSON.stringify(r), JSON.stringify(j.erros)); await j.fechar();
  j = await abrir({ semente, query: `x=${r.origem.x}&z=${r.origem.y}` }); await prepara(j);
  await j.ev((p) => F.ir(p.x, p.z), r.pos); await espera(j, 8000);
  console.log(id, 'ABRINDO ALI', JSON.stringify(await j.ev(() => F.conta()))); await j.fechar();
}
process.exit(0);
