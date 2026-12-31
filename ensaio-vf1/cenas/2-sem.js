const I = 'ensaio-vf1/imagens/', o = {}; await h.efeitos(); await h.cena({ x: -138.6, z: 184.4, yaw: 4.712, rumo: 1.57, mes: 1, dia: 14, hora: 10, foco: [0.5, -1], alt: 17, pitch: -80 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => { VF1.estado.nevoa = 'sem'; __GALAPAGO__.corpo._iniciarPulo(false); });
await h.anda(0.1); await p.evaluate(() => VF1.pulo(-138.6, 184.4));
for (const k of [1, 2, 3, 4]) { await h.anda(0.13); await h.foto(I + '2-sem-' + k + '.jpg'); if (k === 2) o.k2 = await h.conta(); }
return o;
