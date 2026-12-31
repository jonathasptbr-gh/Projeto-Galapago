const I = "ensaio-vf1-grao/imagens/", o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => { const v = VF1; v.matoSeco(true); v.fogo.luz = 1; v.incendio([[-147, 180], [-147, 181], [-146, 182], [-146, 183], [-146, 184], [-146, 185], [-145, 186]], 3); v.ligar(); v.ligarLuz(); });
await h.anda(3.5); await h.foto(I + '1-dia.jpg'); o.longe = await h.conta();
await h.perto(8.5, [1.5, -4]); await h.anda(0.1, 0.05); await h.foto(I + '1-dia-perto.jpg'); o.perto = await h.conta();
// O outro grão, na mesma cena.
await p.evaluate(() => { VF1.cfg.grao = 5; }); await h.anda(0.1, 0.05); await h.foto(I + '1-dia-perto-grao5.jpg'); await p.evaluate(() => { VF1.cfg.grao = 3; });
await h.perto(11, [3.5, -3.5]); await h.anda(1); await h.foto(I + '1-fumaca.jpg'); o.fumaca = await h.conta();
return o;
