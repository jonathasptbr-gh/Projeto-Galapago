// JAN-4: a LÂMINA DESENHADA (malha pocas_relevo) antes/depois da troca, em células comuns e na tela. args: semente seg eixo(x|z) sentido controle
import { comecar } from './apoio.mjs';
const [sem, seg, ex, s, vira] = [+(process.argv[2] ?? 5), +(process.argv[3] ?? 300), process.argv[4] ?? 'x', +(process.argv[5] ?? 1), +(process.argv[6] ?? 0)];
const j = await comecar({ semente: sem, pref: {} });
await j.andar(10);
await j.ev((seg) => {
  const g = window.__GALAPAGO__, k = window.__k; g.simularChuva(1, seg);
  g.scene.traverse((o) => { if (o.name === 'pocas_relevo') k.poca = o; });
  // células de mundo com vértice da lâmina, e a profundidade do campo
  k.lam = () => { const m = new Set(), p = k.poca?.visible && k.poca.geometry.getAttribute('position'); if (p) { const e = k.poca.matrixWorld.elements; for (let i = 0; i < p.count; i++) m.add(Math.floor(p.getX(i) + e[12]) + ',' + Math.floor(p.getZ(i) + e[14])); } return m; };
  k.campo = () => ({ a: g.agua.agua.slice(), o: { ...g.origem }, ref: g.agua, lam: k.lam() });
  k.dif = (A, B) => { let mud = 0, tela = 0, desen = 0; const ex = [], e = k.eu();
    for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) { const xa = x + B.o.x - A.o.x, ya = y + B.o.y - A.o.y; if (xa < 0 || ya < 0 || xa > 79 || ya > 79) continue;
      const a = A.a[ya * 80 + xa], b = B.a[y * 80 + x]; if (Math.abs(a - b) <= 0.02) continue; mud++;
      const X = B.o.x + x, Z = B.o.y + y, t = k.tela(X + .5, Z + .5, g.agua.chao[y * 80 + x]); if (t[0] < 0 || t[0] > 360 || t[1] < 0 || t[1] > 640) continue; tela++;
      const nova = !A.lam.has(X + ',' + Z) && B.lam.has(X + ',' + Z); if (nova) desen++; if (ex.length < 6) ex.push([X, Z, +a.toFixed(3), +b.toFixed(3), 'dist', +Math.hypot(X + .5 - e.x, Z + .5 - e.z).toFixed(1), 'px', t.map(Math.round).join(), nova ? 'LÂMINA NOVA' : '']); }
    return { mud, tela, desen, ex }; };
}, seg);
let normal = 0;
for (let r = 0; r < 3; r++) {
  const z = await j.ev(async ([ex, s]) => { const g = window.__GALAPAGO__, k = window.__k, e = k.eu(), o = ex === 'x' ? g.origem.x : g.origem.y, L = o + (s > 0 ? 56 : 24);
    k.por(ex === 'x' ? L - s * 1.5 : e.x, ex === 'x' ? e.z : L - s * 1.5); await k.andar(40, 6); const n = k.eu(); k.virar(n.x + (ex === 'x' ? s * 6 : 0), n.z + (ex === 'z' ? s * 6 : 0)); await k.andar(3); return { L, n, o: k.st().o }; }, [ex, s]);
  await j.arrastar(180, 540, 330, 4); await j.soltar();
  const x = await j.ev(async ([ex, s, L]) => { const g = window.__GALAPAGO__, k = window.__k; let A = k.campo(), n = { mud: 0, desen: 0 }; const c = [];
    for (let i = 0; i < 110; i++) { if (i === 80) { const e = k.eu(); k.por(ex === 'x' ? L + s * .3 : e.x, ex === 'x' ? e.z : L + s * .3); } await k.andar(1, 5); const B = k.campo(), d = k.dif(A, B); if (B.ref !== A.ref) { c.push({ de: A.o, para: B.o, ...d }); break; } n.mud = Math.max(n.mud, d.mud); n.desen = Math.max(n.desen, d.desen); A = B; } return { n, c }; }, [ex, s, z.L]);
  console.log('semente', sem, 'chuva', seg, 's; SEM troca (maior quadro)', JSON.stringify(x.n), 'NA TROCA', JSON.stringify(x.c));
}
console.log(j.erros); process.exit(0);
