// Duas crateras na mesma água. Nadando na superfície plana, ela sai em 16 rumos (rota do centro até 6 m). Onde trava, mede o fundo e a inclinação do LEITO.
import { abrir, fim } from './base.mjs';
const [s, q, x, z] = [+(process.argv[2] ?? 5), process.argv[3] ?? 'x=128&z=48', +(process.argv[4] ?? 173.5), +(process.argv[5] ?? 93.5)];
const j = await abrir({ semente: s, query: q });
console.log(await j.ev(async ([x, z]) => { const G = __GALAPAGO__, c = G.corpo, out = []; T.por(x - 3, z); await __caca.passar(300, 16.7);
  for (let k = 0; k < 2; k++) { T.por(x - 3, z); c.olhar = { x: 1, y: 0 }; G.editarRelevo('cratera'); await __caca.passar(1500, 16.7); }
  await __caca.passar(9000, 16.7); const e = G.edicoesRelevo, cx = e.at(-1).x, cz = e.at(-1).z; out.push('selos ' + JSON.stringify(e)); let travou = 0, submersas = 0;
  for (let r = 0; r < 16; r++) { const a = r * Math.PI / 8, ux = Math.cos(a), uz = Math.sin(a); T.por(cx, cz); await __caca.passar(50, 16.7); T.ev.length = 0; T.ir([[cx, cz], [cx + ux * 2, cz + uz * 2], [cx + ux * 6, cz + uz * 6]]);
    let k = 0, par = 0, vmin = 9, pp = null; for (; k < 900 && c.emRota(); k++) { const m0 = T.m(); __caca.quadro(16.7); const m = T.m(); const v = Math.hypot(m.x - m0.x, m.z - m0.z) / 0.0167; if (G.profundidadeAgua(m.x, m.z) >= .45 && k > 40) vmin = Math.min(vmin, v); if (v < 0.02 && k > 5) { par++; pp ??= m; } if (k % 60 === 0) await new Promise((r) => setTimeout(r, 0)); }
    const m = T.m(), d = Math.hypot(m.x - cx, m.z - cz), prof = pp ? G.profundidadeAgua(pp.x, pp.z) : 0; if (par > 60) { travou++; if (prof >= .45) submersas++; }
    const P = pp && T.p(pp.x, pp.z), f = pp && T.p(pp.x + ux * .15, pp.z + uz * .15);
    out.push(`${r * 22.5}°: ${(k / 60).toFixed(1)} s, parada ${(par / 60).toFixed(1)} s, chegou a ${d.toFixed(2)} m de 6${pp ? `; parou a ${Math.hypot(pp.x - cx, pp.z - cz).toFixed(2)} m, água ${prof.toFixed(2)}, leito à frente ${G.mundo.inclinacaoNo(f).toFixed(0)}°` : ''}; vel mín nadando ${vmin.toFixed(2)}; ${[...new Set(T.ev)].join(',')}`); }
  out.push(`ESPERADO 0 paradas em água funda; OBTIDO ${travou} rumos travados, ${submersas} com ela nadando`); return out.join('\n'); }, [x, z]));
await fim(j);
