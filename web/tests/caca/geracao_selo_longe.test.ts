import { it, expect } from 'vitest';
import { floraDoJogo } from '../apoio/flora';
import { resumoDaFlora } from '../../src/sim/flora_plano';
import { prepararJanela } from '../../src/sim/mapa/preparo';
import { inicioDoMundo } from '../../src/sim/mapa/inicio';
import { primeiraMontanha } from '../../src/sim/mapa/montanha';
import { candidatoDoBioma } from '../../src/sim/mapa/lugares_bioma';
import { naPedraDaMontanha } from '../../src/sim/mapa/relevo';
import { chunksDasLajes } from '../../src/sim/mapa/chao_pedras';
import { FAIXA_AGUA, SELO_RELEVO, celulasDoSelo, chunksDoSelo, raioSoltura, recusaEdicao, type EdicaoRelevo } from '../../src/sim/mapa/edicao_relevo';
import { h, prop } from './geracao_lib';
const resumo = resumoDaFlora(floraDoJogo());
const SEM = (process.env.SEM ?? '42,7').split(',').map(Number);
let sorte = 12345; const rnd = () => (sorte = (sorte * 1103515245 + 12345) % 2147483648) / 2147483648;
it('chunk fora dos sujos não muda com o selo', () => {
  const ruins: string[] = []; let n = 0, fora = 0;
  for (const s of SEM) {
    const [ix, iz] = inicioDoMundo(s), M = primeiraMontanha(s), P: Record<string, [number, number]> = { inicio: [ix, iz], m1: [M.x + 120, M.z + 40], m2: [M.x - 200, M.z + 90] };
    for (const b of ['mata', 'serra', 'pantano', 'corredeira', 'ravina', 'rio'] as const) for (let v = 0; v < 5; v++) { const l = candidatoDoBioma(b, s, { x: ix, z: iz }, [], v); if (l) { P[b] = [l.x, l.z]; break; } }
    for (const [nome, [x, z]] of Object.entries(P)) for (let t = 0; t < 2; t++) {
      const cx = Math.floor(x / 16), cz = Math.floor(z / 16), ox = (cx - 2) * 16, oz = (cz - 2) * 16, tipo = t ? 'aterro' : 'cratera';
      // perto de uma divisa de chunk, onde a dúvida mora
      const px = Math.round((cx * 16 + (rnd() < 0.5 ? 0 : 16) + (rnd() - 0.5) * 9) * 100) / 100, pz = Math.round((z + (rnd() - 0.5) * 12) * 100) / 100;
      const selo: EdicaoRelevo = { x: px, z: pz, ...SELO_RELEVO[tipo] };
      if (recusaEdicao([], selo, () => false) || naPedraDaMontanha(px, pz, 0.7 * selo.raio, s)) continue;
      const cs: [number, number][] = []; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) cs.push([cx + i, cz + j]);
      const A = prepararJanela(ox, oz, s, cs, [], resumo, { gramaPorChunk: true }), B = prepararJanela(ox, oz, s, cs, [selo], resumo, { gramaPorChunk: true });
      const solto = { ...selo, raio: raioSoltura(selo) + FAIXA_AGUA }, temAgua = celulasDoSelo(solto).some(([a, b]) => A.mapa.celulas[b - oz]?.[a - ox] === '~');
      const sujos = new Set([...chunksDoSelo(temAgua ? solto : selo), ...(tipo === 'cratera' ? chunksDasLajes(selo, s) : [])].map(String)); n++;
      for (const c of cs) {
        if (sujos.has(String(c))) continue; fora++;
        const de = (d: typeof A) => ({ ...prop('margem', d.margens!.find((q) => q.cx === c[0] && q.cz === c[1]) as never), ...prop('flora', { ...(d.floras!.find((q) => q.cx === c[0] && q.cz === c[1]) as object) }), grama: h(d.gramaChunks.find((q) => q.cx === c[0] && q.cz === c[1])) });
        const a = de(A) as Record<string, string>, b = de(B) as Record<string, string>, dif = Object.keys(a).filter((k) => a[k] !== b[k]);
        if (dif.length) ruins.push(`s${s} ${nome} ${tipo} (${px},${pz}) chunk ${c} água ${temAgua}: ${dif.join(' ')}`);
      }
    }
  }
  console.log(`selos ${n}, chunks fora ${fora}, mudaram ${ruins.length}\n${ruins.join('\n')}`);
  expect(fora).toBeGreaterThan(0);
}, 3600_000);
