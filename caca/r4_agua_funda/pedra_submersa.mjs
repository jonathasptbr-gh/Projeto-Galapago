// Pedra do leito que a cratera cheia deixou bem abaixo da superfície: barra quem nada por cima?
import { abrir, fim } from './base.mjs';
const [s, q, lim, nc] = [+(process.argv[2] ?? 5), process.argv[3] ?? 'x=128&z=48', +(process.argv[4] ?? 3), +(process.argv[5] ?? 1)];
const j = await abrir({ semente: s, query: q });
console.log(await j.ev(async ([lim, nc]) => { const G = __GALAPAGO__, c = G.corpo, out = []; await __caca.passar(500, 16.7); const o = G.origem;
  const ped = G.cenaJanela.colisoresCorpo().filter((k) => k.altura > .12 && G.profundidadeAgua(k.ax, k.az) >= .15 && k.ax > o.x + 8 && k.ax < o.x + 72 && k.az > o.y + 8 && k.az < o.y + 72); out.push('colisores na água ≥0,15: ' + ped.length);
  let feitos = 0; for (const p of ped) { if (feitos >= lim) break; feitos++; for (let k = 0; k < nc; k++) { T.por(p.ax - 3, p.az); c.olhar = { x: 1, y: 0 }; G.editarRelevo('cratera'); await __caca.passar(1500, 16.7); } await __caca.passar(6000, 16.7);
    const viz = G.cenaJanela.colisoresCorpo().filter((k) => k.altura > .12 && Math.hypot(k.ax - p.ax, k.az - p.az) < 2.5).map((k) => ({ k, f: G.profundidadeAgua(k.ax, k.az) })).filter((v) => v.f >= .45);
    for (const { k, f } of viz) { const sub = f - k.altura; const oo = G.origem; for (const a of [0, Math.PI / 2]) { const u = [Math.cos(a), Math.sin(a)], ps = [-2.2, -1, 1, 2.2].map((d) => [k.ax + u[0] * d, k.az + u[1] * d]); T.por(...ps[0]); await __caca.passar(80, 16.7); T.ev.length = 0; T.ir(ps); let t = 0, par = 0, lat = 0, ant = T.m(); for (; t < 12 && c.emRota(); t += .0167) { __caca.quadro(16.7); const m = T.m(); if (Math.hypot(m.x - ant.x, m.z - ant.z) < 2e-4) par++; ant = m; lat = Math.max(lat, Math.abs(-(m.x - k.ax) * u[1] + (m.z - k.az) * u[0])); }
      out.push(`${k.tipo} ${k.ax.toFixed(1)},${k.az.toFixed(1)} raio ${k.raio.toFixed(2)} alt ${k.altura.toFixed(2)} fundo ${f.toFixed(2)} (topo da pedra ${sub.toFixed(2)} m sob a lâmina) rumo ${a ? 'z' : 'x'}: ${t.toFixed(1)} s, parada ${(par / 60).toFixed(1)} s, desvio lateral ${lat.toFixed(2)} m; ${T.ev.join(',')}`); } } }
  return out.join('\n'); }, [lim, nc]));
await fim(j);
