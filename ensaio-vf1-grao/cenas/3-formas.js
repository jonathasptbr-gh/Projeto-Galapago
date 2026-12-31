// Um foco, um cordão e o cordão morrendo: o calor é posto à mão, o desenho é o mesmo.
const I = "ensaio-vf1-grao/imagens/", o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await h.perto(8.5, [-2.2, -3.5]);
const por = (qual) => p.evaluate((qual) => {
  const v = VF1, linha = (z) => -144.2 + 0.9 * Math.sin(z * 0.75) + 0.5 * Math.sin(z * 1.9 + 1); v.limpar(); v.matoSeco(true); v.fogo.luz = 1; v.cfg.noite = false;
  if (qual === 'foco') { v.queimar(() => 0, (x, z) => Math.hypot(x + 144.5, z - 182.5) < 1.1); v.cfg.forma = (x, z) => 2.6 * Math.exp(-((x + 144.5) ** 2 + (z - 182.5) ** 2) / 0.12); }
  else { v.queimar(() => 0, (x, z) => x < linha(z) + 0.3 && x > -152); v.cfg.forma = (x, z) => 1.5 * Math.exp(-(((x - linha(z)) / 0.55) ** 2)); }
  v.ligar(); v.ligarLuz(); }, qual);
await por('foco'); await h.anda(3); await h.foto(I + '3-foco.jpg'); o.foco = await h.conta();
await por('cordao'); await h.anda(3); await h.foto(I + '3-cordao.jpg'); o.cordao = await h.conta();
for (const [n, k] of [['1', 0.95], ['2', 0.62]]) { await p.evaluate((k) => { const m = (x, z) => 0.5 + 0.5 * Math.sin(x * 1.1 + z * 1.7) * Math.cos(z * 0.9 - x * 0.7); VF1.cfg.vida = (x, z) => Math.max(0, k * (0.55 + 0.75 * m(x, z))); }, k); await h.anda(1.5); await h.foto(I + '3-morrendo-' + n + '.jpg'); }
return o;
