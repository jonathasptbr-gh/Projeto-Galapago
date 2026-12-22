// Herbívora com fome (30 %) e sede a 60 %, parada NA BEIRA × no seco. Guia: "bebe, morde, pasta" e "bebe até encher".
import { abrir, LIG, est } from './apoio.mjs';
const pref = (x, z) => ({ ...LIG, 'galapago-dieta': 'herbivora', 'galapago-vida-v1': JSON.stringify({ versao: 1, relogioS: 810000, posicao: { semente: 42, origemX: 112, origemZ: -128, x, z, olharX: 1, olharZ: 0 }, sobrevivencia: { necessidades: { fome: 0.3, sede: 0.6, sono: 1, vida: 1, venenoS: 0, queimaduraS: 0, apagada: false }, ciclo: { idadeDias: 1, luas: 0 }, afinidade: 0.6, recusas: {}, dormindo: false, molhado: 0 } }) });
const na = process.argv[2] === 'beira';
const j = await abrir({ pref: na ? pref(165.15, -73.26) : pref(166.91, -77.31) });
if (process.argv[3] === 'sem-passeio') await j.ev(() => { window.__GALAPAGO__.corpo._autoEspera = 1e9; }); // isola do passeio automático (B69)
let cheia = null, prim = null, linhas = [], travada = 0;
for (let k = 0; k < 40; k++) {
  await j.passar(500, 25);
  const e = await est(j), n = e.s.comeu?.grama ?? 0, av = await j.ev(() => document.getElementById('avisoNec').textContent), t = (k + 1) / 2;
  if (cheia === null && e.s.sede > 0.995) cheia = t;
  if (prim === null && n) prim = t;
  if (av === 'SEDE MATADA' && !n) travada = t;
  linhas.push(`${t}s sede ${e.s.sede} pasto ${n} "${av}" anda ${e.des}`);
}
console.log(na ? 'NA BEIRA' : 'NO SECO', '| cheia de água em', cheia, 's; 1ª mordida em', prim, 's; "SEDE MATADA" sem comer até', travada, 's'); console.log(linhas.join('\n'));
console.log(j.erros); await j.fechar(); process.exit(0);
