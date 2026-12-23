// Bichos da água num lugar P: chegando de longe (teleporte) × abrindo o jogo ali. ALVO=<cópia> node teleporte_bichos.mjs [dx dz semente]
const { abrir: abrir0 } = await import(`${process.env.ALVO}/caca/jogo.mjs`);
const { abrirPreview } = await import(`${process.env.ALVO}/tools/navegador.mjs`);
const base = await abrirPreview();
const abrir = (o) => abrir0({ ...o, base });
const [dx = 400, dz = 0, semente = 42] = process.argv.slice(2).map(Number);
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
const erros = [];
let j = await abrir({ semente }); await prepara(j); await espera(j, 9000);
const a = await j.ev(() => F.conta()); erros.push(...j.erros); console.log('ABERTO ALI ', JSON.stringify(a)); await j.fechar();
for (const modo of ['TELEPORTADO', 'ANDANDO']) {
  const q = modo === 'ANDANDO' ? [80, 0] : [dx, dz];
  j = await abrir({ semente, query: `x=${Math.round((a.pos.x + q[0] - 40) / 16) * 16}&z=${Math.round((a.pos.z + q[1] - 40) / 16) * 16}` }); await prepara(j); await espera(j, 4000);
  console.log('LONGE      ', JSON.stringify(await j.ev(() => F.conta())));
  if (modo === 'ANDANDO') await j.ev(async (p) => { const de = F.pos(), n = 80; for (let i = 1; i <= n; i++) { F.ir(de.x + (p.x - de.x) * i / n, de.z + (p.z - de.z) * i / n); await F.anda(160); } }, a.pos);
  else await j.ev((p) => F.ir(p.x, p.z), a.pos);
  await espera(j, modo === 'ANDANDO' ? 9000 : 25000);
  console.log(modo, JSON.stringify(await j.ev(() => F.conta())), JSON.stringify(j.erros));
  if (modo === 'TELEPORTADO') {
    const r = await j.ev(async () => { const o = {}; for (const id of ['testeAguaPeixes', 'testePeixeRio', 'testeSapoLama']) { const b = document.getElementById(id); if (!b) { o[id] = 'sem botão'; continue; } const p = F.pos(); b.click(); await F.anda(3000); const q = F.pos(); o[id] = `${Math.hypot(q.x - p.x, q.z - p.z).toFixed(1)} m; ` + JSON.stringify(F.conta().bichos) + ' ' + (b.textContent ?? '').slice(0, 60); } return o; });
    console.log('BOTÕES', JSON.stringify(r));
  }
  await j.fechar();
}
process.exit(0);
