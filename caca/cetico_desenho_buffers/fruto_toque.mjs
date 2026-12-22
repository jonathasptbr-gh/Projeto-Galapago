// BUF-1 por TOQUE REAL: traço para cima + segurar (corrida) contra uma árvore de fruto. Semente diferente.
import { abrir, T, instalar } from './comum.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 11), pref: { 'galapago-camera-auto': '0' } });
await instalar(j);
await j.ev(() => window.__GALAPAGO__.tempo.pularPara({ estacao: 2, diaDaEstacao: 2, hora: 10 })); await j.passar(300);
const arvs = await j.ev(() => window.__GALAPAGO__.arvoresFruto(70).map((a) => ({ x: a.x, z: a.z })));
console.log('árvores', arvs.length); let feitas = 0; const t0 = Date.now();
for (const a of arvs) {
  if (feitas >= 3 || Date.now() - t0 > 110e3) break;
  await j.ev((a) => K.por(a, 5), a); await j.passar(1500, 33);
  const antes = await j.ev((a) => K.frutos(a), a); if (antes[0] < 2) continue;
  const n0 = await j.ev(() => window.__GALAPAGO__.frutos());
  await T(j, 'Start', [120, 400, 1]);
  for (let k = 1; k <= 10; k++) { await T(j, 'Move', [120, 400 - 20 * k, 1]); await j.passar(17, 17); }
  await T(j, 'End'); await j.passar(50);
  await T(j, 'Start', [120, 440, 2]); // segurar: corre
  const r = await j.ev(async ([a, n0]) => { const g = window.__GALAPAGO__, c = window.__caca; let k = 0;
    for (; k < 240 && g.frutos().balancos === n0.balancos; k++) { c.quadro(16.7); await new Promise((r) => setTimeout(r, 2)); }
    if (g.frutos().balancos === n0.balancos) return null;
    const cai = g.frutos().caidos - n0.caidos, serie = []; let ult = '';
    for (let q = 0; q < 1800; q++) { const v = K.frutos(a).join('/'); if (v !== ult) { serie.push(`${(q*33.3/1000).toFixed(2)}s ${v}`); ult = v; } c.quadro(33.3); if (q % 16 === 0) await new Promise((r) => setTimeout(r, 0)); if (cai === 0) break; }
    return { correndo: g.corpo.correndo(), cai, serie };
  }, [a, n0]);
  await T(j, 'End');
  if (!r || !r.cai) { console.log(r ? 'nada caiu' : 'não bateu'); continue; }
  feitas++;
  console.log(`antes galho/chão ${antes.join('/')}; caíram ${r.cai}; ESPERADO chão sobe já no 1º quadro; OBTIDO ${r.serie.join(' | ')}`);
}
console.log(j.erros); await j.fechar(); process.exit(0);
