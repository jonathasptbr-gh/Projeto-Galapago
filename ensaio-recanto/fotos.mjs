// As fotos do ensaio: node ensaio-recanto/fotos.mjs PASTA foto ... (PREVIA=1: pequena e sem escala). Ver LEIA.md.
import { abrir, fechar } from './sessao.mjs';
import { FOTOS, VALE } from './cenas.mjs';
const [pasta, ...nomes] = process.argv.slice(2), previa = !!process.env.PREVIA;
let h = null, aberta = 0;
for (const nome of nomes) {
  const [base, hora] = nome.split('@'), f = { ...FOTOS[base], ...(hora ? { hora: Number(hora) } : {}) };
  if (aberta !== f.semente) {
    await h?.p.close();
    h = await abrir({ ...f, largura: previa ? 360 : 412, altura: previa ? 700 : 892, escala: previa ? 1 : 2 });
    aberta = f.semente;
  }
  await h.cena({ x: f.lobo[0], z: f.lobo[1], yaw: f.yaw, alt: f.alt, rumo: f.rumo, foco: f.foco ?? [0, 0], hora: f.hora ?? (f.semente === VALE.semente ? 15 : 10), mes: 0, dia: 26 });
  await h.quadros(previa ? 4 : 7);
  await h.foto(`${pasta}/${nome}.png`);
  console.log(nome, JSON.stringify(await h.dados()), h.erros.slice(0, 2).join('|'));
}
await fechar();
