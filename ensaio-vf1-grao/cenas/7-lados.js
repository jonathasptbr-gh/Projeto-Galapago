// O volume: o mesmo cordão visto de cima, de lado (câmera baixa) e com a câmera virada, no mesmo instante.
const I = "ensaio-vf1-grao/imagens/", o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await h.perto(8.5, [-2.2, -3.5]);
await p.evaluate(() => { const v = VF1, linha = (z) => -144.2 + 0.9 * Math.sin(z * 0.75) + 0.5 * Math.sin(z * 1.9 + 1); v.limpar(); v.matoSeco(true); v.fogo.luz = 1; v.queimar(() => 0, (x, z) => x < linha(z) + 0.3 && x > -152); v.cfg.forma = (x, z) => 1.5 * Math.exp(-(((x - linha(z)) / 0.55) ** 2)); v.ligar(); v.ligarLuz(); });
await h.anda(3);
for (const [n, pitch, yaw] of [['cima', -78, 4.712], ['lado', -24, 4.712], ['virada', -38, 3.3]]) {
  await p.evaluate(([a, y]) => { window.__c.pitch = a * Math.PI / 180; window.__c.yaw = y; }, [pitch, yaw]); await h.anda(0.04, 0.02); await h.foto(I + '7-' + n + '.jpg'); o[n] = await h.conta(); }
return o;
