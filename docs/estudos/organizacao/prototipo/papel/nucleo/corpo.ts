import type { Corpo, Jogo, Quadro, Sistema } from './tipos.js';
const FIXED = 1 / 60;
export function criarCorpo(jogo: Pick<Jogo, 'chao'>) {
  const pos = { x: 4, z: 4 }; let acc = 0, fila: string[] = [], lidos: string[] = [];
  const publico: Corpo = { pos, get eventos() { return lidos; } };
  return {
    nome: 'corpo', publico,
    ganchos: { aquecer: 'nada: o corpo não desenha', rebase: (dx, dz) => { pos.x -= dx; pos.z -= dz; }, troca: 'nada: lê a janela a cada passo', gravar: (v) => { v.x = pos.x; v.z = pos.z; } },
    passo(q: Quadro) { acc += q.dt; while (acc >= FIXED) { pos.x += 0.01 * (1 - jogo.chao.fundura(pos.x, pos.z)); acc -= FIXED; if (q.n % 50 === 0) fila.push('pulo:on'); } },
    /** Fato: quem produz publica NA SUA LINHA e troca a lista na próxima vez; ninguém esvazia no fim do quadro. */
    publicar() { const t = lidos; t.length = 0; lidos = fila; fila = t; },
  } satisfies Sistema<Corpo> & Record<string, unknown>;
}
