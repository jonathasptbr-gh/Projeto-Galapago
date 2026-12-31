// Chamadas e triângulos por quadro: node ensaio-recanto/custo.mjs foto ... (mediana e pior de 16 quadros, 412×892; a sombra se refaz em parte deles)
import { abrir, fechar } from './sessao.mjs';
import { FOTOS, VALE } from './cenas.mjs';
let h = null, aberta = 0;
for (const nome of process.argv.slice(2)) {
  const f = FOTOS[nome];
  if (aberta !== f.semente) { await h?.p.close(); h = await abrir({ ...f, largura: 412, altura: 892 }); aberta = f.semente; }
  await h.cena({ x: f.lobo[0], z: f.lobo[1], yaw: f.yaw, alt: f.alt, rumo: f.rumo, foco: f.foco ?? [0, 0], hora: f.hora ?? (f.semente === VALE.semente ? 15 : 10), mes: 0, dia: 26 });
  await h.quadros(6);
  const l = [];
  for (let k = 0; k < 16; k++) { await h.quadros(1); l.push(await h.dados()); }
  const de = (c) => l.map((d) => d[c]).sort((a, b) => a - b);
  console.log(nome, 'chamadas', de('chamadas')[8], de('chamadas')[15], 'triangulos', de('triangulos')[8], de('triangulos')[15]);
}
await fechar();
