const I = 'ensaio-vf1-chama/imagens/', o = {}; await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 22, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(1);
await p.evaluate(() => { const v = VF1; v.matoSeco(true); v.fogo.luz = 5; v.incendio([[-147, 180], [-147, 181], [-146, 182], [-146, 183], [-146, 184], [-146, 185], [-145, 186]], 3); v.ligar('faixas'); v.ligarLuz(); });
await h.anda(3.5); await h.foto(I + '2-noite.jpg'); o.longe = await h.conta();
await h.perto(8.5, [1.5, -4]); await h.anda(0.04, 0.04); await h.foto(I + '2-noite-perto.jpg'); o.perto = await h.conta();
for (const k in o) o[k] = `ch ${o[k].chamadas} tri ${o[k].tri} transp ${o[k].transparente.camadas} (${o[k].transparente.tela}%) | ` + o[k].itens.filter((i) => i.nome.startsWith('vf1')).map((i) => `${i.nome.slice(4)} ${i.tri} ${i.camadas ?? ''}`).join('; ');
return o;
