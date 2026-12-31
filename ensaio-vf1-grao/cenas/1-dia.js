const I = "ensaio-vf1-grao/imagens/", o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => { const v = VF1; v.matoSeco(true); v.fogo.luz = 1; v.incendio([[-147, 180], [-147, 181], [-146, 182], [-146, 183], [-146, 184], [-146, 185], [-145, 186]], 3); v.ligar(); v.ligarLuz(); });
await h.anda(3.5); await h.foto(I + '1-dia.jpg'); o.longe = await h.conta();
await h.perto(8.5, [1.5, -4]); await h.anda(0.1, 0.05); await h.foto(I + '1-dia-perto.jpg'); o.perto = await h.conta();
// A mesma cena com menos grumos, maiores, num quadro menor (leve), e com grumos graúdos.
for (const [n, q, m, c] of [['leve', 3, 0.5, 1.3], ['graudo', 2, 0.35, 1.7]]) { await p.evaluate(([q, m, c]) => { Object.assign(VF1.cfg, { quadro: q, miudo: m, corpo: c }); VF1.alvo.setSize(8, 8); }, [q, m, c]); await h.anda(0.04, 0.02); await h.foto(I + '1-dia-perto-' + n + '.jpg'); o[n] = await h.conta(); }
await p.evaluate(() => { Object.assign(VF1.cfg, { quadro: 2, miudo: 1, corpo: 1 }); VF1.alvo.setSize(8, 8); });
await h.perto(11, [3.5, -3.5]); await h.anda(1); await h.foto(I + '1-fumaca.jpg'); o.fumaca = await h.conta();
return o;
