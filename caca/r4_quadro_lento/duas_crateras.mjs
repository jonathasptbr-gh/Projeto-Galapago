// Duas crateras seguidas (~0,5 s entre elas) em terra seca, sempre nos mesmos lugares, em duas páginas.
// A 1ª toca os chunks A (esquerda) e B (direita) da divisa. A 2ª, d células à direita da divisa, NÃO entra em A (refazerChunks usa chunksDoSelo).
//   d = 4,5: fora de A, mas dentro do alcance de selosAlcancamChunk (raio 3 + soltura + faixa): os dados do Worker para A são jogados fora
//            e margem, lâmina e flora de A são refeitas na thread principal.
//   d = 10: fora dos dois alcances: os dados do Worker valem. É a referência.
// ESPERADO: o mesmo custo nos dois casos (o chunk A sai igual). OBTIDO: ver as duas linhas do fim.
import { abrir } from './apoio.mjs';
import { achar, quadros } from './cpu.mjs';
const [sem = 42, MAX = 5] = process.argv.slice(2).map(Number);
const total = {};
for (const d of [10, 4.5]) {
  const j = await abrir({ semente: sem }); const pid = achar();
  await j.ev(() => { const g = window.__GALAPAGO__; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, hora: 11 }); console.log = () => {}; g.pipeline.render = () => {}; });
  const roda = async (n) => { const r = []; for (let k = 0; k < n; k++) { r.push(...await quadros(j, pid, 1, 33)); await new Promise((r) => setTimeout(r, 12)); if (n > 100 && k > 3 && !(await j.ev(() => window.__GALAPAGO__.cenaJanela.refeitosPendentes))) break; } return r; };
  await roda(150);
  const cr = (x, z) => j.ev(([x, z]) => { const g = window.__GALAPAGO__, o = g.origem; g.corpo.cancelarRota(); g.corpo.olhar = { x: 1, y: 0 }; const p0 = { ...g.corpo.pos }; g.corpo.pos = { x: (x - 3 - o.x) * 32, y: (z - o.y) * 32 }; const n = g.edicoesRelevo.length; g.editarRelevo('cratera'); g.corpo.pos = p0; return g.edicoesRelevo.length > n; }, [x, z]);
  const seco = await j.ev(() => { const g = window.__GALAPAGO__, m = g.janela, o = g.origem, l = [];
    for (let bx = Math.ceil((o.x + 18) / 16) * 16; bx < o.x + 62; bx += 32) for (let cz = Math.floor((o.y + 17) / 16); cz * 16 < o.y + 60; cz++) { const z = cz * 16 + 8; let ok = true; for (let a = -4; a < 8; a++) for (let b = -4; b <= 4; b++) if (m.celulas[z + b - o.y]?.[bx + a - o.x] === '~') ok = false; if (ok) l.push([bx, z]); } return l; });
  total[d] = { lugares: 0, soma: 0, pior: [] };
  for (const [bx, z] of seco.slice(0, MAX)) {
    if (!await cr(bx - 1, z)) continue; let q = await roda(2);
    const ok = await cr(bx + d, z); q = q.concat(await roda(400));
    const c = q.map((x) => (x.fa.refeitos ?? 0) / Math.max(x.ms, 0.1) * x.cpu); // CPU do quadro que coube à fase refeitos
    const s = c.reduce((a, b) => a + b, 0), p = Math.max(...c); total[d].lugares++; total[d].soma += s; total[d].pior.push(+p.toFixed(1));
    console.log(`semente ${sem} divisa ${bx},${z} 2ª a ${d}: aceita=${ok} montagem na thread principal: soma ${s.toFixed(0)} ms de CPU, pior quadro ${p.toFixed(1)} ms`);
  }
  await j.fechar();
}
console.log('REFERÊNCIA (d=10) ', JSON.stringify(total[10])); console.log('DEFEITO    (d=4,5)', JSON.stringify(total[4.5])); process.exit(0);
