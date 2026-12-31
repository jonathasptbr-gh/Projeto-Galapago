const I = 'ensaio-vf1/imagens/', o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => __GALAPAGO__.vf1.atearEmVolta({ x: -142, z: 186 }));
await h.anda(4); await h.foto(I + '4-hoje.jpg'); o.hoje = await h.conta(); await p.evaluate(() => VF1.apagar());
return o;
