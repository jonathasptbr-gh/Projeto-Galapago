const I = 'ensaio-vf1-chama/imagens/', o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => { const v = VF1; v.matoSeco(true); v.incendio([[-147, 180], [-147, 181], [-146, 182], [-146, 183], [-146, 184], [-146, 185], [-145, 186]], 3); v.ligar('faixas'); });
await h.anda(3.5); await h.foto(I + '1-dia.jpg'); o.longe = await h.conta();
await h.perto(8.5, [1.5, -4]); await h.anda(0.04, 0.04);
for (const k of [1, 2, 3]) { await h.foto(I + '1-perto-' + k + '.jpg'); o['perto' + k] = await h.conta(); await h.anda(0.15, 0.05); }
await h.perto(11, [2.5, -4.5]); await h.anda(0.9); await h.foto(I + '1-fumaca.jpg'); o.fumaca = await h.conta();
for (const k in o) o[k] = `ch ${o[k].chamadas} tri ${o[k].tri} transp ${o[k].transparente.camadas} (${o[k].transparente.tela}%) | ` + o[k].itens.map((i) => `${i.nome} ${i.tri} ${i.camadas ?? ''}`).join('; ');
return o;
