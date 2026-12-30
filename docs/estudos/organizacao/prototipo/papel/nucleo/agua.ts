import type { Agua, AguaViva, Jogo, Quadro, Sistema } from './tipos.js';
/** O único que recebe a grade com escrita: `viva()` devolve a da janela atual. */
export function criarAgua(jogo: Pick<Jogo, 'chuva' | 'corpo' | 'fauna'>, viva: () => AguaViva) {
  let acc = 0, passos = 0;
  const publico: Agua = { get passos() { return passos; }, chover(mm) { viva().nivel += mm; } };
  return {
    nome: 'agua', publico,
    ganchos: { aquecer: 'nada: a malha já nasce no boot', rebase: 'nada: a grade é da janela', troca: ({ de, para }) => { viva().nivel = Math.max(de.agua.nivel, para.agua.nivel); }, gravar: 'nada: volta pelo clima' },
    passo(q: Quadro) { acc = Math.min(acc + q.dt, 0.1); for (let k = 0; acc >= 1 / 30 && k < 3; k++) { viva().nivel += jogo.chuva / 30; viva().passo(1 / 30); acc -= 1 / 30; passos++; } if (q.n % 10 === 0) jogo.fauna.assustar('agua', jogo.corpo.pos.x, jogo.corpo.pos.z); },
  } satisfies Sistema<Agua> & Record<string, unknown>;
}
