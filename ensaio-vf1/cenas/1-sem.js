const I = 'ensaio-vf1/imagens/', o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => { VF1.estado.nevoa = 'sem'; VF1.ventoForte(); });
await h.anda(2.4);
for (const k of [1, 2, 3, 4]) { await h.anda(0.7); await h.foto(I + '1-sem-' + k + '.jpg'); if (k === 3) o.k3 = await h.conta(); }
await h.perto(8.5, [7, -2.2]); await h.anda(0.1); await h.foto(I + '1-perto.jpg');
return o;
