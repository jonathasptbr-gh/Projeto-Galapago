import { it, expect } from 'vitest';
import acoesJson from '../../../dados/acoes.json';
import { chaoEmVolta } from '../apoio/janela_do_jogo';
import { caminhosDaMontanha } from '../../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO } from '../../src/sim/mapa/relevo';
import { Corpo } from '../../src/sim/corpo';
import { colisoresDe, distanciaAoEixo } from '../../src/sim/contato';
import { Rng } from '../../src/sim/rng';
/** A trilha da montanha com TUDO o que barra no jogo (árvores, pedras, troncos, travessias): um caminho por semente, do pé ao cume. */
const de = Number(process.env.DE ?? 1), n = Number(process.env.N ?? 4), PX = 32;
it('do pé ao cume com os sólidos', () => {
  const out: string[] = []; let trechos = 0, ruins = 0;
  for (let k = 0; k < n; k++) {
    const s = de + k * 37, cs = caminhosDaMontanha(s, LONGE_DO_RELEVO), c = cs[k % cs.length], N = c.x.length - 1;
    for (let i = N; i > 0; ) {
      let j = i; while (j > 0 && Math.hypot(c.x[j - 1] - c.x[i], c.z[j - 1] - c.z[i]) < 34) j--;
      const mx = (c.x[i] + c.x[j]) / 2, mz = (c.z[i] + c.z[j]) / 2, J = chaoEmVolta(mx, mz, s), m = J.mundo, L = (x: number, z: number) => ({ x: (x - m.origem.x) * PX, y: (z - m.origem.y) * PX });
      const pontos = []; for (let q = i - 1; q >= j; q--) pontos.push(L(c.x[q], c.z[q]));
      for (const porte of [1, 0.4]) {
        const corpo = new Corpo(acoesJson as never); corpo.rng = new Rng(7); corpo.porte = porte; corpo.porEm(L(c.x[i], c.z[i]));
        let r = corpo.comandar({ acao: 'mover', alvo: pontos[pontos.length - 1], pontos } as never, m, []); corpo.trote = true; trechos++;
        let t = 0; for (; t < 90 && corpo.emRota(); t += 1 / 30) corpo.passo(1 / 30, m, []);
        const f = pontos[pontos.length - 1], falta = Math.hypot(corpo.pos.x - f.x, corpo.pos.y - f.y) / PX;
        if (falta > 1.2 || t > 60) {
          ruins++; const p = corpo.pos, col = colisoresDe(m).perto(p, p, 3 * PX).map((q) => `${q.tipo} r${(q.raio / PX).toFixed(2)} a ${((distanciaAoEixo(p, q) - q.raio) / PX).toFixed(2)}`);
          out.push(`s${s} caminho ${k % cs.length} passo ${i}→${j} porte ${porte}: falta ${falta.toFixed(1)} t ${t.toFixed(0)} ${String(r).slice(0, 40)} em (${(m.origem.x + p.x / PX).toFixed(1)},${(m.origem.y + p.y / PX).toFixed(1)}) ${col.slice(0, 4).join('; ')}`);
        }
      }
      i = j;
    }
  }
  console.log(`trechos ${trechos} ruins ${ruins}\n${out.join('\n')}`);
  expect(trechos).toBeGreaterThan(0);
}, 3600_000);
