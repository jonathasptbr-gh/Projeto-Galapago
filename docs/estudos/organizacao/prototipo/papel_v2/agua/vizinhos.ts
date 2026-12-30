/**
 * O que SAIU da água porque o dono é outro (na v1 ela escrevia direto): prova que perguntas e argumentos bastam.
 * No jogo, cada pedaço entra no sistema do dono: o corpo e a grama.
 */
import { OTIM } from '@web/otim';
import { PROF_NADO } from '@web/sim/agua';
import { corpoNaBoia, ondasDaBoia, type OndasBoia } from '@web/sim/boia_rastro';
import type { AguaDoCorpo } from '@web/sim/mundo';
import type { Jogo, Mudou, Quadro, Sistema } from '../tipos';
import type { Rastro } from './agua_contato';

const LAMINA_SUSTENTA = 0.1;
const relê = {
  janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'relê a cada uso',
  queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta',
} as const satisfies Mudou;

/** Do CORPO: a água que o sustenta. Escreve num campo de `janela.mundo`, que a flora também muda (`limparCrateraDaJanela`). */
export function criarCorpoNaAgua(jogo: Pick<Jogo, 'janela' | 'corpo' | 'chao'>) {
  const daAgua: AguaDoCorpo = {
    lamina(p) {
      const { x, y: z } = jogo.chao.local(p);
      return jogo.chao.fundura(x, z) >= LAMINA_SUSTENTA ? jogo.chao.lamina(x, z) : null;
    },
    profNado: () => (jogo.corpo.correSobreAgua() ? 0 : PROF_NADO * jogo.corpo.eu.porte),
  };
  return {
    mudou: relê,
    /** Antes do passo fixo: a `Mundo` nova só a recebe no quadro seguinte ao da troca, como hoje. */
    sustenta(): void { jogo.janela.mundo.agua = daAgua; },
  } satisfies Sistema & Record<string, unknown>;
}

/** Da GRAMA: os uniforms são dela, mas ela os alcança por `jogo.cena`, que a v2 não dá a ninguém. */
export function criarGramaNaAgua(jogo: Pick<Jogo, 'cena' | 'agua' | 'corpo'>) {
  return {
    mudou: relê,
    /** A mancha macia dos juncos borraria a cor lisa da água plana. */
    tela({ modo }) { OTIM.sombraJunco = modo !== 'artistico'; },
    beira(): void { jogo.cena.grama.uniforms.uBeiraCheia.value = jogo.agua.cheia; },
    boia(q: Quadro, r: Rastro): void {
      const u = jogo.cena.grama.uniforms;
      const boia: OndasBoia = { dados: u.uBoiaOndas.value as Float32Array, caixa: u.uBoiaCaixa.value as Float32Array, toques: u.uBoiaToques.value as Float32Array };
      ondasDaBoia(r.epicentros, q.tempo, boia);
      corpoNaBoia(boia, r.criatura.x, r.criatura.z, !jogo.corpo.eu.noAr(), q.dt);
    },
  } satisfies Sistema & Record<string, unknown>;
}
