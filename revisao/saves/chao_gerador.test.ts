// Quanto do chão e da água mudou do gerador 2 (0.1.342) ao 3 (atual)? Grava o da cópia em SAIDA; com REF, compara. Uma janela de 80 m por semente e deslocamento.
import { it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gerarJanela } from '../src/sim/mapa/janela';
import { origemDaJanela } from '../src/sim/mapa/gerenciador';
const saida = process.env.SAIDA!, ref = process.env.REF;
it('chão', () => {
  const out: Record<string, { c: string; n: number[] }> = {};
  for (let s = 1; s <= 20; s++) for (const [x, z] of [[160, -80], [-240, 0]]) {
    const m = gerarJanela(...origemDaJanela(x, z), s * 7);
    const r = m.relevo as unknown as Record<string, unknown>;
    const a = Object.values(r).filter((v): v is Float32Array => ArrayBuffer.isView(v)).reduce((p, q) => (q.length > p.length ? q : p));
    out[`${s * 7}:${x},${z}`] = { c: m.celulas.map((l) => (Array.isArray(l) ? l.join('') : l)).join(''), n: [...a].map((v) => Math.round(v * 1000)) };
  }
  writeFileSync(saida, JSON.stringify(out));
  if (!ref || !existsSync(ref)) return;
  const b = JSON.parse(readFileSync(ref, 'utf8')) as typeof out;
  let cel = 0, celT = 0, pts = 0, ptsT = 0, jan = 0;
  for (const [k, v] of Object.entries(out)) {
    let d = 0; for (let i = 0; i < v.c.length; i++) if (v.c[i] !== b[k].c[i]) d++;
    let e = 0; for (let i = 0; i < v.n.length; i++) if (Math.abs(v.n[i] - b[k].n[i]) > 1) e++;
    cel += d; celT += v.c.length; pts += e; ptsT += v.n.length; if (d || e) jan++;
  }
  console.log(`janelas que mudaram ${jan} de ${Object.keys(out).length}; células de terreno ${cel}/${celT}; pontos de altura ${pts}/${ptsT} (${((100 * pts) / ptsT).toFixed(2)} %)`);
}, 300000);
