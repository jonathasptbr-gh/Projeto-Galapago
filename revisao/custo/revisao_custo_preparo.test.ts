// CPU do preparo de uma janela (o trabalho do Worker): sequência de janelas novas andando para o leste/sul. Imprime ms de CPU por janela e tamanho dos dados.
import { it } from 'vitest';
import { prepararJanela, type TempoPreparo } from '../src/sim/mapa/preparo';
const bytes = (o: unknown, v = new Set<unknown>()): number => { if (!o || typeof o !== 'object' || v.has(o)) return 0; v.add(o); if (ArrayBuffer.isView(o)) { if (v.has(o.buffer)) return 0; v.add(o.buffer); return o.buffer.byteLength; } let n = 0; for (const x of o instanceof Map ? o.values() : Object.values(o)) n += bytes(x, v); return n; };
it('preparo', () => {
  for (const semente of [42, 7, 20261130]) {
    const ms: number[] = []; let b = 0; const t = { mapaMs: 0, vegetacaoMs: 0, gramaMs: 0, totalMs: 0, chunks: 0 } as TempoPreparo; void t;
    for (let k = 0; k < 7; k++) {
      const ox = 16 * k * 5, oz = -80 + 16 * k; const a = process.cpuUsage();
      const r = prepararJanela(ox, oz, semente, undefined, [], undefined, { estatico: true });
      const c = process.cpuUsage(a); ms.push((c.user + c.system) / 1000); b = bytes(r.dados ?? r);
    }
    const o = [...ms.slice(1)].sort((x, y) => x - y);
    console.log(`PREPARO s${semente}: mediana ${o[o.length >> 1].toFixed(0)} ms CPU [${ms.map((x) => x.toFixed(0)).join(' ')}] soma ${ms.reduce((x, y) => x + y).toFixed(0)} dados ${(b / 1048576).toFixed(2)} MB`);
  }
}, 300_000);
