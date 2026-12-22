// Chuva + troca de janela: poças que aparecem de um quadro para o outro na área COMUM às duas janelas.
// Esperado: célula comum passa como estava (diferença ~ a de um quadro normal). uso: node t6_chuva.mjs semente dx dz segundos (1 = segue chovendo, 0 = acabou de parar)
import { comecar } from './base.mjs';
const [sem = 42, dx = 1, dz = 0, seg = 600, segue = 1] = process.argv.slice(2).map(Number);
const j = await comecar({ semente: sem, largura: 360, altura: 640 });
const r = await j.ev(async ([dx, dz, seg, segue]) => {
  const w = window.__jan, g = window.__GALAPAGO__, res = [];
  await w.andar(20, 16.67, 0); g.simularChuva(1, seg);
  const comum = (A, a, o) => {
    const B = g.agua, n = g.origem, c = w.ler().c, out = [];
    for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) {
      const xa = x + n.x - o.x, ya = y + n.y - o.y; if (xa < 0 || ya < 0 || xa > 79 || ya > 79) continue;
      const i = y * 80 + x, ia = ya * 80 + xa, d = B.agua[i] - a[ia];
      if (Math.abs(d) <= 0.02) continue;
      const v = g.rig.focus.clone().set(n.x + x + .5, B.chao[i], n.y + y + .5).project(g.rig.camera);
      out.push({ cel: `${n.x + x},${n.y + y}`, dist: +Math.hypot(n.x + x + .5 - c.x, n.y + y + .5 - c.z).toFixed(1), antes: +a[ia].toFixed(3), depois: +B.agua[i].toFixed(3), naTela: Math.abs(v.x) < 1 && Math.abs(v.y) < 1 });
    }
    return out.sort((p, q) => p.dist - q.dist);
  };
  let normal = 0, ang = Math.atan2(dz, dx);
  for (let k = 0; k < 16 && res.length < 3; k++) {
    const p0 = w.ler().c; w.ir(Math.cos(ang), Math.sin(ang), 20); g.corpo._sprint = true;
    for (let i = 0; i < 160 && res.length < 3; i++) {
      const A = g.agua, a = A.agua.slice(), o = { ...g.origem };
      if (segue && i % 2) g.simularChuva(1, 1 / 30); // continua chovendo
      await w.andar(1, 16.67, 4); g.corpo.energia = 1;
      const d = comum(A, a, o);
      if (g.agua !== A) res.push({ de: o, para: { ...g.origem }, mudaram: d.length, naTela: d.filter((e) => e.naTela).length, perto: d.filter((e) => e.naTela).slice(0, 5) });
      else normal = Math.max(normal, d.length);
      if (!g.corpo.emRota()) break;
    }
    const p1 = w.ler().c; if (Math.hypot(p1.x - p0.x, p1.z - p0.z) < 2) ang += 0.7;
  }
  return { normal, res };
}, [dx, dz, seg, segue]);
console.log(`semente ${sem} dir ${dx},${dz}: células comuns que mudam > 2 cm num quadro SEM troca: ${r.normal} (esperado também na troca)`);
for (const t of r.res) console.log(' troca', JSON.stringify(t.de), '->', JSON.stringify(t.para), 'OBTIDO', t.mudaram, 'células,', t.naTela, 'na tela', JSON.stringify(t.perto));
console.log(j.erros); await j.fechar(); process.exit(0);
