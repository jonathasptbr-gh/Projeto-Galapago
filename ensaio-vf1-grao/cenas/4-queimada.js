const I = "ensaio-vf1-grao/imagens/", o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => { VF1.dentro = (x, z) => x < -137.2 + 0.6 * Math.sin(z * 1.3) && x > -149.5 + 0.8 * Math.sin(z * 0.9); });
for (const [n, k] of [['1', 0], ['2', 0.34], ['3', 0.56], ['4', 0.76]]) {
  await p.evaluate((k) => { VF1.estado.fumega = k === 0; VF1.queimar(() => k, VF1.dentro); }, k); await h.anda(k ? 0.4 : 2); await h.foto(I + '4-queimada-' + n + '.jpg'); if (!k) o.fresca = await h.conta();
  if (k === 0 || k === 0.56) { await h.perto(9, [0, -2.5]); await h.anda(0.1, 0.05); await h.foto(I + '4-queimada-' + n + '-perto.jpg'); await h.perto(18.75, [0.5, -2]); } }
return o;
