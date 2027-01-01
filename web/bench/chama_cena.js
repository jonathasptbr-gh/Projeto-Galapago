// As cenas do fogo para as fotos: CENA arvore | capim | incendio | ladeira, SEG segundos ardendo, HORA do dia. Semente 42; capim e
// árvore em ONDE=160,-112, incêndio em 528,128, ladeira em 64,-256. Corpo de uma função assíncrona na página (`chama_bancada`).
const F = G.fogo, L = F.largura, hora = () => G.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: HORA });
const amb = { vento: { x: 0, y: 0 }, chuva: 0, neve: 0, secura: 1, crescimento: 1, dias: 0 }, h = (x, z) => G.world.alturaChao(F.origem[0] + x, F.origem[1] + z);
const cheio = (x, z) => { const i = z * L + x; if (F.acender({ x, y: z }, amb, G.janela.agua)) F.calor[i] = F.calorCheio(i); };
// O céu limpo do verão vem do botão do teste; o foco que ele acende fica só na cena do capim e da árvore.
document.getElementById(CENA === 'arvore' ? 'testeArvoreEmChamas' : 'testeIncendio').click();
const q = [...F.quentes()];
if (CENA === 'incendio' || CENA === 'ladeira') for (const i of q) F.apagar(i);
hora(); await B.anda(3, 0.05, false);
let onde = [q[0] % L + 0.5, Math.floor(q[0] / L) + 0.5];
if (CENA === 'incendio' || CENA === 'ladeira') {
  // O capim aberto mais inclinado (ladeira) ou mais plano (incêndio) da janela.
  let nota = -9;
  for (let z = 12; z < L - 12; z++) for (let x = 12; x < L - 12; x++) {
    let capim = 0, arvore = 0;
    for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) { const i = (z + b) * L + x + a; capim += F.carga.capim[i] > 0; arvore += F.carga.arvore[i] > 0; }
    const s = Math.hypot(h(x + 3, z) - h(x - 3, z), h(x, z + 3) - h(x, z - 3)) / 6, v = CENA === 'ladeira' ? (s < 0.8 ? s : -9) : -s;
    if (capim > 112 && arvore <= (CENA === 'ladeira' ? 0 : 1) && v > nota) { nota = v; onde = [x + 0.5, z + 0.5]; }
  }
  // O incêndio se abre em roda: o meio já virou cinza quando a beira arde.
  const passos = CENA === 'ladeira' ? [[0, 1.6]] : [[0, 2], [7, 3.4], [7, 4.8], [6, 6]], [cx, cz] = onde.map(Math.floor);
  for (const [s, r] of passos) {
    await B.anda(s * 10, 0.1, false);
    for (let b = -7; b <= 7; b++) for (let a = -7; a <= 7; a++) if (Math.hypot(a, b) < r * (1 + 0.14 * Math.sin(3 * Math.atan2(b, a)) + 0.08 * Math.sin(7 * Math.atan2(b, a)))) cheio(cx + a, cz + b);
  }
}
await B.anda(Math.round(SEG * 10), 0.1, false);
hora(); await B.anda(4, 0.04, false);
let [x, z] = [F.origem[0] + onde[0], F.origem[1] + onde[1]];
const arv = CENA === 'arvore' && [...G.vegetacao.arvores].sort((p, r) => Math.hypot(p.x - x, p.z - z) - Math.hypot(r.x - x, r.z - z))[0];
if (arv) ({ x, z } = arv);
window.__foco = [x, h(x - F.origem[0], z - F.origem[1]), z];
return { foco: window.__foco, arv: arv && [arv.especieF1 ?? arv.especie, arv.porte], ardem: [...F.quentes()].length };
