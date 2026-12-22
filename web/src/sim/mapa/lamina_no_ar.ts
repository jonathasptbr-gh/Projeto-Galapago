/**
 * B60: a lâmina no ar das lagoas de baixada, medida ponto a ponto, e o lugar
 * dela mais perto (botão LEVAR À LAGOA COM ÁGUA NO AR, em ⚙ › TELEPORTE). Puro.
 */
import { BAIXADA, trocarMemoriaHidro, type Passagem, type Rio } from './hidrografia';
import { aguaComBordaEm, alturaProcedural, baciasDoRelevo } from './relevo';

/** O maior tanto (u) que a água fica acima do vizinho, onde, e quantos pontos têm água. */
export interface Lamina { alto: number; x: number; z: number; molhados: number }

/** Passo (u) da varredura: o da malha do relevo. */
const PASSO = 0.5;
/** Lâmina (u) a partir da qual o lugar serve para comparar: o desnível à vista. */
export const LAMINA_A_VISTA = 0.5;
/** Até onde (u) o botão procura. */
export const RAIO_LAMINA = 600;
/** Largura (u) do anel de procura: as bacias de longe só se descrevem se perto não houver. */
const ANEL_LAMINA = 200;

/** A lâmina no ar em volta da lagoa da baixada `pa`: a água contra o vizinho seco ou a água vizinha. */
export function laminaDaBaixada(pa: Passagem, semente: number): Lamina {
  const pior: Lamina = { alto: 0, x: 0, z: 0, molhados: 0 };
  const [x0, z0, x1, z1] = pa.caixa.map(Math.round);
  const n = (x1 - x0) / PASSO + 1;
  let antes: Array<[number, number]> = [];
  for (let z = z0; z <= z1; z += PASSO) {
    const linha: Array<[number, number]> = [];
    for (let i = 0; i < n; i++) {
      const x = x0 + i * PASSO;
      const { agua } = aguaComBordaEm(x, z, semente);
      const aqui: [number, number] = [alturaProcedural(x, z, semente), agua ? agua.nivel : Number.NaN];
      if (agua) pior.molhados++;
      for (const v of [linha[i - 1], antes[i]]) {
        if (!v || (Number.isNaN(v[1]) && Number.isNaN(aqui[1]))) continue;
        const alto = Number.isNaN(v[1]) ? aqui[1] - v[0] : Number.isNaN(aqui[1]) ? v[1] - aqui[0] : Math.abs(v[1] - aqui[1]);
        if (alto > pior.alto) Object.assign(pior, { alto, x, z });
      }
      linha.push(aqui);
    }
    antes = linha;
  }
  return pior;
}

/** Só há lâmina no ar onde o rio desce dentro do alcance da lagoa ou onde uma baixada mais baixa a encosta. */
function podeFicarNoAr(r: Rio, pa: Passagem): boolean {
  if (!pa.lagoa && !pa.lagoas.length) return false;
  const n = r.niveis.length - 1;
  const fim = Math.min(n, Math.ceil((pa.s1 + (pa.alcance + pa.banda) / r.comprimento) * n));
  const baixo = pa.nivel - LAMINA_A_VISTA;
  return r.niveis[fim] < baixo || r.passagens.some((o) => o.nivel < baixo &&
    o.caixa[0] <= pa.caixa[2] && o.caixa[2] >= pa.caixa[0] && o.caixa[1] <= pa.caixa[3] && o.caixa[3] >= pa.caixa[1]);
}

/**
 * O ponto com lâmina no ar mais perto de `(x, z)`, até `RAIO_LAMINA`, ou
 * `null`. Mede o mundo com a opção DESLIGADA, para levar ao mesmo lugar nos
 * dois estados: a memória de água do jogo fica de fora e volta intacta.
 */
export function lugarComLaminaNoAr(x: number, z: number, semente: number): Lamina | null {
  const ligada = BAIXADA.encaixada, jogo = trocarMemoriaHidro();
  // As bacias não dependem da opção: aproveita as descritas; a água dos pontos, não.
  trocarMemoriaHidro({ caches: jogo.caches, memoAgua: { semente: 0, nova: new Map(), velha: new Map() }, vizinhanca: jogo.vizinhanca });
  try {
    BAIXADA.encaixada = false;
    const longe = (pa: Passagem): number => Math.hypot((pa.caixa[0] + pa.caixa[2]) / 2 - x, (pa.caixa[1] + pa.caixa[3]) / 2 - z);
    for (let raio = ANEL_LAMINA; raio <= RAIO_LAMINA; raio += ANEL_LAMINA) {
      const cand = baciasDoRelevo(x - raio, z - raio, x + raio, z + raio, semente)
        .flatMap((b) => b.rios.flatMap((r) => r.passagens.filter((pa) => podeFicarNoAr(r, pa))))
        .filter((pa) => longe(pa) <= raio && longe(pa) > raio - ANEL_LAMINA)
        .sort((a, b) => longe(a) - longe(b));
      for (const pa of cand) {
        const l = laminaDaBaixada(pa, semente);
        if (l.alto >= LAMINA_A_VISTA) return l;
      }
    }
    return null;
  } finally {
    BAIXADA.encaixada = ligada;
    trocarMemoriaHidro(jogo);
  }
}
