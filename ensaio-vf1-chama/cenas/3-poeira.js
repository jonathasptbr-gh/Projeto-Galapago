const I = 'ensaio-vf1-chama/imagens/', o = {};
for (const [n, um, seco] of [['seco', 0.1, true], ['umido', 0.95, false]]) {
  await h.efeitos(); await h.cena({ x: -142, z: 186, yaw: 4.712, rumo: undefined, mes: 1, dia: 14, hora: 10, foco: [0.5, -2], alt: 18.75, pitch: -60 * Math.PI / 180 }); await h.anda(0.5);
  await p.evaluate(([um, seco]) => { VF1.matoSeco(seco); VF1.estado.nevoa = 'sem'; VF1.cfg.poeira = 1; VF1.cfg.umidoEm = () => um; VF1.ventoForte(); VF1.pecas.poeira.nasce = () => {}; }, [um, seco]);
  await h.anda(3.3); await h.foto(I + '3-poeira-' + n + '.jpg'); o[n] = await h.conta();
  await h.perto(8.5, [5.5, -0.5]); await h.anda(0.1); await h.foto(I + '3-poeira-' + n + '-perto.jpg'); o[n + 'Perto'] = await h.conta();
}
for (const k in o) o[k] = `ch ${o[k].chamadas} tri ${o[k].tri} transp ${o[k].transparente.camadas} (${o[k].transparente.tela}%) | ` + o[k].itens.filter((i) => i.nome.startsWith('vf1')).map((i) => `${i.nome.slice(4)} ${i.tri} ${i.camadas ?? ''}`).join('; ');
return o;
