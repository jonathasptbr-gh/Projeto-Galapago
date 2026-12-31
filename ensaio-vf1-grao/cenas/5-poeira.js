const I = "ensaio-vf1-grao/imagens/", o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => { VF1.matoSeco(true); VF1.estado.nevoa = 'sem'; VF1.cfg.fios = 1; VF1.ventoForte(); });
await h.anda(3.3); await h.foto(I + '5-poeira.jpg'); o.longe = await h.conta();
await h.perto(8.5, [5.5, -0.5]); await h.anda(0.1); await h.foto(I + '5-poeira-perto.jpg'); o.perto = await h.conta();
return o;
