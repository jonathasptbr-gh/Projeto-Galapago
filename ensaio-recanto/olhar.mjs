// Vista rápida de candidatos: node ensaio-recanto/olhar.mjs PASTA nome:semente:x:z ...
import { abrir, fechar } from './sessao.mjs';
const [pasta, ...ls] = process.argv.slice(2);
for (const l of ls) {
  const [nome, semente, x, z] = l.split(':').map((v, i) => (i ? Number(v) : v));
  const h = await abrir({ semente, x, z, largura: 360, altura: 640 });
  for (const [k, yaw] of [0, Math.PI / 2, Math.PI, -Math.PI / 2].slice(0, Number(process.env.RUMOS ?? 4)).entries()) {
    await h.cena({ x, z, yaw, alt: 18.75 });
    await h.quadros(k ? 3 : 5);
    await h.foto(`${pasta}/${nome}_${k}.png`);
  }
  console.log(nome, JSON.stringify(await h.dados()), h.erros.slice(0, 2).join('|'));
  await h.p.close();
}
await fechar();
