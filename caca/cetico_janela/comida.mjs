// JAN-1 por dedo: corre por um traço desenhado; o toque na comida cai logo antes da troca. Rumo z (sul/norte), outra semente.
import { comecar } from './apoio.mjs';
const sem = +(process.argv[2] ?? 7);
const j = await comecar({ semente: sem });
await j.andar(20); await j.ev(() => document.getElementById('frutosMaduros').click());
// árvore de fruto cuja linha de troca (eixo z, mundo ≡ 8 mod 16) passe a menos de 5 m
const arv = await j.ev(() => window.__GALAPAGO__.arvoresFruto(38).map((a) => ({ x: a.x, z: a.z, r: ((a.z - 8) % 16 + 24) % 16 - 8 })).sort((a, b) => Math.abs(a.r) - Math.abs(b.r)));
console.log('árvores de fruto', arv.length, 'janela', await j.ev(() => window.__k.st().o));
let com = null;
fora: for (const a of arv.slice(0, 7)) {
  if (Math.abs(a.r) > 6) break;
  const ly = a.z - a.r;
  await j.ev(async ([x, z, ax, az]) => { const k = window.__k; k.por(x, z); await k.andar(50); k.virar(ax, az); await k.andar(3); }, [a.x + 2.5, ly, a.x, a.z]);
  const [tx, ty] = await j.ev(([x, z]) => window.__k.tela(x, z), [a.x, a.z]);
  for (const [dx, dy] of [[0, 0], [30, 20], [-30, 20], [0, -30], [50, 0], [-50, 0], [0, 45]]) {
    if (tx + dx < 10 || tx + dx > 350 || ty + dy < 60 || ty + dy > 560) continue;
    await j.tocar(tx + dx, ty + dy); const s = (await j.andar(26, 1)).at(-1);
    if (s.marca.startsWith('comida:')) { com = { m: s.marca, ly, a }; break fora; }
  }
}
if (!com) { console.log('sem comida'); process.exit(0); }
const [cx, cz] = com.m.slice(7).split(',').map(Number);
console.log('comida', cx, cz, 'linha z=', com.ly);
await j.ev(() => { window.__GALAPAGO__.corpo.marcar(''); });
for (const [rot, sent] of [['sul', 1], ['norte', -1]]) for (const espera of [0, 1]) {
  // espera=0: chega à linha vindo da janela velha; 1: controle, mesma cena mas o toque sai depois da troca
  const x = cx + 1.5;
  await j.ev(async ([x, z0, z1]) => { const k = window.__k; k.por(x, z0); await k.andar(90, 6); k.por(x, z1); await k.andar(60, 6); k.virar(x, z1 + Math.sign(z1 - z0) * 6); await k.andar(3); }, [x, com.ly - sent * 27, com.ly - sent * 4]);
  await j.arrastar(180, 540, 330); await j.soltar();
  const r = await j.ev(async ([ly, sent, dep]) => { const k = window.__k; const o0 = k.st().o; const s = await k.andar(200, 4, (s) => dep ? s.o[1] !== o0[1] : (ly - s.eu.z) * sent < 0.6); return { o0, f: s.at(-1), n: s.length }; }, [com.ly, sent, espera]);
  if (espera) await j.andar(3);
  const p = await j.ev(([x, z]) => window.__k.tela(x, z), [cx, cz]);
  await j.tocar(p[0], p[1]);
  const o1 = await j.ev(() => window.__k.st().o);
  const s = await j.andar(70);
  const iT = s.findIndex((q) => q.o[1] !== o1[1]), iM = s.findIndex((q) => q.marca), iF = iM < 0 ? -1 : s.findIndex((q, i) => i > iM && !q.marca);
  const m = s[iM];
  console.log(rot, espera ? 'CONTROLE (toque depois da troca)' : 'TOQUE ANTES DA TROCA', JSON.stringify({ andando: r.f.rota, tela: p.map(Math.round), trocaQ: iT, marcaQ: iM, marca: m?.marca, anelDaComida_m: m?.anel && +Math.hypot(m.anel.x - cx, m.anel.z - cz).toFixed(2), anelTela: m?.anel?.tela, sumiuQ: iF }));
  await j.ev(() => { window.__GALAPAGO__.corpo.marcar(''); });
}
console.log(j.erros); process.exit(0);
