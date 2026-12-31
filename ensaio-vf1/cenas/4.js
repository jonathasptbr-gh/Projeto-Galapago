const I = 'ensaio-vf1/imagens/', o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => { const v = VF1; v.matoSeco(true); v.incendio([[-147, 180], [-147, 181], [-146, 182], [-146, 183], [-146, 184], [-146, 185], [-145, 186]], 3); v.fogo.estilo = 'A'; });
await h.anda(3.5); await h.foto(I + '4-a.jpg'); o.a = await h.conta();
await p.evaluate(() => { VF1.fogo.estilo = 'B'; }); await h.anda(0.1); await h.foto(I + '4-b.jpg'); o.b = await h.conta();
await h.perto(8.5, [1.5, -4]); await h.anda(0.1); await h.foto(I + '4-b-perto.jpg'); o.bPerto = await h.conta();
await p.evaluate(() => { VF1.fogo.estilo = 'A'; }); await h.anda(0.1); await h.foto(I + '4-a-perto.jpg'); o.aPerto = await h.conta();
return o;
