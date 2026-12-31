const I = 'ensaio-vf1/imagens/', o = {}; await h.efeitos(); await h.cena({ x: -141.6, z: 183, yaw: 4.712, rumo: 1.57, mes: 1, dia: 14, hora: 10, foco: [3.6, 0], alt: 10, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => { const y = __GALAPAGO__.vf1.altura(-136.7, 183.6); VF1.estado.nevoa = 'sem'; VF1.estado.capim = 1.9; VF1.porGalho(-136.75, y + 0.75, 183.5, -1.75, 0.95); });
await h.anda(0.1); await h.foto(I + '3-antes.jpg');
await p.evaluate(() => VF1.lamina(-140.9, 183, -132.6, 182.9));
for (const k of [1, 2, 3, 4]) { await h.anda([0.2, 0.3, 0.35, 0.6][k - 1]); await h.foto(I + '3-' + k + '.jpg'); if (k === 2) o.k2 = await h.conta(); }
return o;
