const I = 'ensaio-vf1/imagens/', o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => VF1.queimada((x, z) => Math.min(1, Math.max(0, (z - 183.2 + 0.25 * Math.sin(x)) / 2.2)), (x, z) => x < -137.2 + 0.6 * Math.sin(z * 1.3) && x > -149.5 + 0.8 * Math.sin(z * 0.9)));
await h.anda(3); await h.foto(I + '6.jpg'); o.c = await h.conta();
await h.perto(9, [0, -2.5]); await h.anda(0.1); await h.foto(I + '6-perto.jpg');
return o;
