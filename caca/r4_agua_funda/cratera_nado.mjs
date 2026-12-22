// Cratera(s) no lago: nado por cima, altura do corpo por quadro, saída, bote. args: semente, query, x, z, n crateras, porte sob
import { abrir, fim } from './base.mjs';
const [s, q, x, z, n, sob] = [+(process.argv[2] ?? 5), process.argv[3] ?? 'x=128&z=48', +(process.argv[4] ?? 168.5), +(process.argv[5] ?? 96.5), +(process.argv[6] ?? 2), process.argv[7] ?? '0'];
const j = await abrir({ semente: s, query: q, pref: { 'galapago-sobrevivencia': sob } });
console.log(await j.ev(async ([x, z, n]) => { const G = __GALAPAGO__, c = G.corpo, out = []; T.por(x, z); c.olhar = { x: 1, y: 0 }; await __caca.passar(300, 16.7);
  for (let k = 0; k < n; k++) { T.por(x, z); c.olhar = { x: 1, y: 0 }; G.editarRelevo('cratera'); await __caca.passar(1500, 16.7); }
  await __caca.passar(6000, 16.7); const e = G.edicoesRelevo; out.push('selos ' + JSON.stringify(e)); const cx = e.at(-1).x, cz = e.at(-1).z;
  let pf = ''; for (let d = -5; d <= 5; d += 1) pf += ` ${d}:${G.profundidadeAgua(cx + d, cz).toFixed(2)}/${(T.lam(cx + d, cz) ?? NaN).toFixed(3)}`; out.push('fundo/lâmina' + pf);
  // parada boiando no centro
  const y = () => G.world.wolf.root.position.y; T.por(cx, cz); await __caca.passar(200, 16.7); let mn = 9, mx = -9; for (let k = 0; k < 240; k++) { __caca.quadro(16.7); mn = Math.min(mn, y()); mx = Math.max(mx, y()); } const t = T.topo(); out.push(`boiando 4 s: y varia ${(mx - mn).toFixed(4)}; topo−lâmina ${(t.alto - T.lam(cx, cz)).toFixed(3)}; fundo ${G.profundidadeAgua(cx, cz).toFixed(2)}; olhando`);
  // travessia
  T.por(cx - 5, cz); await __caca.passar(200, 16.7); out.push(T.ir([[cx - 5, cz], [cx - 2, cz], [cx + 2, cz], [cx + 6, cz]])); T.ev.length = 0; let a = y(), pio = [], par = 0, lin = '';
  for (let k = 0; k < 1500 && c.emRota(); k++) { const m0 = T.m(); __caca.quadro(16.7); const b = y(), m = T.m(); if (Math.abs(b - a) > 0.05) pio.push(`${(m.x - cx).toFixed(2)}:${(b - a).toFixed(2)}`); if (c.barrado()) par++; if (k % 30 === 0) lin += ` ${(m.x - cx).toFixed(1)}:${(Math.hypot(m.x - m0.x, m.z - m0.z) / 0.0167).toFixed(2)}`; a = b; }
  out.push('travessia x:vel' + lin); out.push('saltos de altura > 5 cm ' + pio.join(' ') + ' | quadros barrada ' + par + ' | ' + T.ev.join(',')); const m = T.m(); out.push(`fim x ${(m.x - cx).toFixed(2)}`);
  // bote do centro para fora em 8 rumos
  for (let r = 0; r < 8; r++) for (const d of [0, 1.2]) { const an = r * Math.PI / 4; T.por(cx + Math.cos(an) * d, cz + Math.sin(an) * d); c.olhar = { x: Math.cos(an), y: Math.sin(an) }; await __caca.passar(100, 16.7); c.olhar = { x: Math.cos(an), y: Math.sin(an) }; const m0 = T.m(); c.comandar({ acao: 'pular' }, G.mundo, G.alvos); let far = 0; for (let k = 0; k < 45; k++) { __caca.quadro(16.7); const q = T.m(); far = Math.max(far, Math.hypot(q.x - m0.x, q.z - m0.z)); } const q = T.m(); out.push(`bote ${r * 45}° de ${d}: foi ${far.toFixed(2)} ficou ${Math.hypot(q.x - m0.x, q.z - m0.z).toFixed(2)}`); }
  return out.join('\n'); }, [x, z, n]));
await fim(j);
