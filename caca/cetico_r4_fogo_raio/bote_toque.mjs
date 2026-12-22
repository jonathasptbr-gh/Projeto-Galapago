// r4-4 cético: fogo NATURAL (impacto do tiro), bote por DOIS TOQUES por cima de célula ardendo; compara altura dela e da chama. Controle: mesmo bote com o fogo apagado.
import { abrir } from '../relevo_fogo/servir.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 7), largura: 300, altura: 400, pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-fogo': '1' } });
await j.ev(() => { const g = window.G = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 10 }); g.clima.forcar('limpo'); window.V = () => { const s = JSON.parse(g.registro()).sobrevivencia; return +s.vida.toFixed(3); };
  window.REG = []; const q0 = __caca.quadro; const M = G.scene.getObjectByName('fogo:chamas').instanceMatrix.array;
  __caca.quadro = (dt) => { q0(dt); if (!window.grava) return; const c = g.corpo, x = g.origem.x + c.pos.x / 32, z = g.origem.y + c.pos.y / 32, ch = g.scene.getObjectByName('fogo:chamas'); let h = 0; const A = ch.instanceMatrix.array; for (let i = 0; i < ch.count; i++) if (Math.floor(A[i * 16 + 12]) === Math.floor(x) && Math.floor(A[i * 16 + 14]) === Math.floor(z)) h = Math.max(h, A[i * 16 + 5]); REG.push({ ar: c.noAr(), f: g.fogo.estado(g.mundo.celulaDe(c.pos)) === 'queimando', y: +(c.z / 32).toFixed(2), chama: +h.toFixed(2), v: V() }); };
});
const toque = async () => { for (let i = 0; i < 2; i++) { await j.toque('touchStart', [[20, 380, 1]]); await j.passar(50); await j.toque('touchEnd', []); await j.passar(60); } };
let feitos = 0; const T0 = Date.now();
for (let k = 0; k < 14 && feitos < 4 && Date.now() - T0 < 80e3; k++) {
  await j.ev((k) => { window.grava = false; const m = G.mundo, f = G.fogo; for (const i of f.ativos()) if (f.calor[i] > 0) f.apagar(i); const l = []; for (let z = 26; z < 54; z += 2) for (let x = 26; x < 54; x += 2) { let n = 0; for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const c = { x: x + a, y: z + b }; if (m.andavel(c, 'superficie') && f.umidadeBase[f.indice(c)] < .5 && f.queimado[f.indice(c)] <= 0) n++; } if (n > 74) l.push([x, z]); } const p = l[Math.floor((k * .37 % 1) * l.length)]; window.P = p; G.corpo.impactos.push({ x: p[0] * 32 + 16, y: p[1] * 32 + 16 }); }, k);
  let a = null; for (let i = 0; i < 24 && !a; i++) { await j.passar(500, 50);
    a = await j.ev(() => { const q = (x, y) => G.fogo.estado({ x: Math.floor(x), y: Math.floor(y) }) === 'queimando'; let b = null; for (let sz = -5; sz <= 5; sz++) for (let sx = -5; sx <= 5; sx++) { const x = P[0] + sx + .5, z = P[1] + sz + .5; if (q(x, z)) continue; for (let t = 0; t < 16; t++) { const an = t * Math.PI / 8, dx = Math.cos(an), dz = Math.sin(an); let n = 0, perto = false; for (let d = 0; d <= 3.6; d += .1) { const e = q(x + dx * d, z + dz * d); if (e) { n++; if (d < .5 || d > 2.4) perto = true; } } if (!perto && n >= 4 && (!b || n < b.n) && G.mundo.caminhoLivre({ x: x * 32, y: z * 32 }, { x: (x + dx * 3) * 32, y: (z + dz * 3) * 32 }, 'superficie')) b = { x, z, dx, dz, n }; } } return b; }); }
  if (!a) continue;
  // cura/espera a queimadura anterior: sem fogo embaixo
  const poe = () => j.ev((a) => { G.corpo.pos = { x: a.x * 32, y: a.z * 32 }; G.corpo.olhar = { x: a.dx, y: a.dz }; REG = []; window.grava = true; }, a);
  for (const caso of ['com fogo', 'controle apagado']) {
    if (caso[1] === 'o' && caso !== 'com fogo') { await j.ev(() => { window.grava = false; for (const i of G.fogo.ativos()) if (G.fogo.calor[i] > 0) G.fogo.apagar(i); }); await j.passar(6000, 50); }
    await poe(); await toque(); await j.passar(1300);
    const r = await j.ev(() => { window.grava = false; const ar = REG.filter((r) => r.ar && r.f), chao = REG.filter((r) => !r.ar && r.f); return { vida: [REG[0].v, REG.at(-1).v], voou: REG.filter((r) => r.ar).length, noArSobreFogo: ar.length, noChaoNoFogo: chao.length, alturas: ar.map((r) => r.y + '/' + r.chama).filter((_, i) => i % 3 === 0).join(' ') }; });
    console.log(k, caso, JSON.stringify(r)); if (caso === 'com fogo' && r.noArSobreFogo && !r.noChaoNoFogo) feitos++;
  }
}
console.log('botes limpos por cima do fogo:', feitos, 'ESPERADO vida intacta', j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
