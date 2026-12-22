// Tempestade, enchente, fogo, neve/pisada: o que cada célula de MUNDO comum às duas janelas tinha antes e depois da troca.
import { comecar } from './base.mjs';
const sem = +(process.argv[2] ?? 42), dx = +(process.argv[3] ?? 1), dz = +(process.argv[4] ?? 0), chuva = +(process.argv[5] ?? 900);
const j = await comecar({ semente: sem, largura: 160, altura: 320 });
console.log(JSON.stringify(await j.ev(async ([dx, dz, chuva]) => {
  const w = window.__jan, g = window.__GALAPAGO__;
  await w.andar(20, 16.67, 0); if (chuva) g.simularChuva(1, chuva);
  const f = g.fogo; let n = 0;
  if (!chuva) for (let k = 0; k < 400 && n < 6; k++) { const x = 30 + (k % 20), y = 30 + Math.floor(k / 20); if (f.acender({ x, y }, { vento: { x: 0, y: 0 }, chuva: 0, neve: 0, secura: 1, crescimento: 0, dias: 0 }, g.agua ?? undefined)) n++; }
  const foto = () => {
    const o = g.origem, a = g.agua, s = g.superficie, fg = g.fogo; const m = new Map();
    for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) { const i = y * 80 + x; const l = s.amostrar(o.x + x + .5, o.y + y + .5); m.set(`${o.x + x},${o.y + y}`, [a.agua[i], a.chao[i], l.umidade, l.pegada ?? 0, l.serapilheira ?? 0, fg.calor[i], fg.queimado[i], g.profundidadeAgua(o.x + x + .5, o.y + y + .5)]); }
    return { m, o: [o.x, o.y], sobe: a.sobeCheia, enc: a.encharque, retido: a.retido, at: fg.nAtivos, tot: a.agua.reduce((p, c) => p + c, 0) };
  };
  const dif = (A, B) => { const mx = Array(8).fill(0), q = Array(8).fill(0); let onde = null, perto = 99; const c0 = w.ler().c; for (const [k, v] of B.m) { const u = A.m.get(k); if (!u) continue; for (let c = 0; c < 8; c++) { const d = Math.abs(u[c] - v[c]); if (d > 0.02) { q[c]++; if (c === 7) { const [xx, zz] = k.split(',').map(Number); perto = Math.min(perto, Math.hypot(xx + .5 - c0.x, zz + .5 - c0.z)); } } if (d > mx[c]) { mx[c] = +d.toFixed(4); if (c === 7) onde = [k, u.map((z) => +z.toFixed(3)), v.map((z) => +z.toFixed(3))]; } } } return { mx, q, onde, maisPertoDoCorpo: +perto.toFixed(1) }; };
  const res = []; let k = 0;
  while (res.length < 2 && k++ < 10) {
    w.ir(dx, dz, 20); g.corpo._sprint = true;
    let ant = foto(), norm = null;
    for (let i = 0; i < 200 && res.length < 2; i++) {
      const loc = [g.corpo.pos.x / 32, g.corpo.pos.y / 32]; const perto = Math.min(loc[0], loc[1], 80 - loc[0], 80 - loc[1]) < 25.2;
      if (perto) ant = foto();
      const o = g.origem; await w.andar(1, 16.67, 3); g.corpo.energia = 1;
      if (o.x !== g.origem.x || o.y !== g.origem.y) { const b = foto(); res.push({ de: ant.o, para: b.o, quadroNormal: norm, quadroDaTroca: dif(ant, b), estado: [ant, b].map(({ sobe, enc, retido, at, tot }) => ({ sobe, enc, retido, at, tot })) }); }
      else if (perto) norm = dif(ant, foto());
      if (!g.corpo.emRota()) break;
    }
  }
  return { acesas: n, colunas: 'agua chao umidade pegada serap calor queimado prof', res };
}, [dx, dz, chuva]), null, 0)); console.log(j.erros); await j.fechar(); process.exit(0);
