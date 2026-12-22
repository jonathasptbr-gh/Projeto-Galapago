// Bichos a até 10 m dela que somem no quadro da meia-noite da virada. ESPERADO: ~0, como numa meia-noite comum.
import { inverno } from './base.mjs';
const j = await inverno();
console.table(await j.ev(async () => {
  window.PX = 32; const g = G; g.corpo._autonomia = () => {}; g.clima.forcar('limpo', 18); const R = [];
  let mi; g.scene.traverse((o) => { if (o.name === 'microfauna-formas') mi = o; });
  const conta = () => { const p = { x: g.origem.x + g.corpo.pos.x / PX, z: g.origem.y + g.corpo.pos.y / PX }; const s = []; const m = mi.instanceMatrix.array; for (let i = 0; i < mi.count; i++) { const x = m[i * 16 + 12], z = m[i * 16 + 14]; s.push({ x, z, d: Math.hypot(x - p.x, z - p.z) }); } return s; };
  const c0 = [30, 40, 50];
  for (const [e, d, nome] of [[0, 13, 'noite comum'], [0, 27, 'primavera>verao'], [1, 27, 'verao>outono'], [2, 27, 'outono>inverno'], [3, 27, 'inverno>primavera']]) {
    let antes = 0, sumiu = 0, tela = 0, telaS = 0, de, para, comeco;
    for (const cx of c0) {
      g.tempo.pularPara({ estacao: e, diaDaEstacao: d, hora: 23.5 }); por(g.origem.x + cx, g.origem.y + 40); await __caca.passar(6000, 50); de = g.tempo.estado().estacao; const d0 = g.tempo.estado().diaNoAno; let ant = conta();
      for (let k = 0; k < 200; k++) { __caca.quadro(50); const b = conta(); if (g.tempo.estado().diaNoAno !== d0) { for (let q = 0; q < 14; q++) __caca.quadro(50); const f = conta(); const some = ant.filter((q) => !f.some((w) => Math.hypot(w.x - q.x, w.z - q.z) < 1.5)); antes += ant.length; sumiu += some.length; tela += ant.filter((q) => q.d < 10).length; telaS += some.filter((q) => q.d < 10).length; break; } ant = b; }
    }
    R.push({ nome, de, para: g.tempo.estado().estacao, bichos: antes, somem: sumiu, naTela: tela, somemNaTela: telaS });
  } return R; })); await j.fechar(); process.exit(0);
