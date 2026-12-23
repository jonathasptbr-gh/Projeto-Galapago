/**
 * R14 (operador, 2026-12-17; guia em `docs/guias/arte.md#sombra-e-abrigo-das-plantas-baixas`):
 * a MANCHA DE CONTATO (hoje só a dos cogumelos) e o ABRIGO das plantas
 * (arbusto e moita).
 *
 * A mancha mede a distância ao pé EM RAIOS a partir da borda (`u` =
 * (d − r) / r: 0 na borda, negativo debaixo); a escuridão é
 * `força × (1 − suave(u / alcance))`, desenhada multiplicando a cor da tela,
 * sem passada extra, em três camadas de altura (a grama escurece pela base).
 * Puro e determinístico: os números que o shader da vista lê moram aqui.
 *
 * R14b (teste guiado do R14, operador, 2026-12-17): as moitas que ele quer são
 * as da BEIRA de rio e lago — os arbustos do R6 (`beira_plantas`, tipo
 * `arbusto`: cartões cruzados da camada `beira` da grama, sem sombra nenhuma),
 * não a bétula-anã e o salgueiro-anão (ainda fora do mapa). Elas ganham uma
 * sombra do sol feita pelos próprios cartões, só no passe de sombra
 * (`sombraDasMoitas`), e o abrigo (`moitasDaBeira`, espécie `moita_beira`).
 *
 * R14c (teste guiado TG1, operador, 2026-12-17): **sem mancha de contato**
 * nas plantas — a moita da beira, as baixas sem sombra (mirtilo, morango,
 * cenoura: a vegetação rasteira), as flores e os bichos ficam só com a sombra
 * do sol (a moita da beira somava as duas e ficava com a sombra forte e
 * grande). A malha da mancha por chunk e a dos vivos saíram; a mancha fica só
 * nos cogumelos (aprovada), um disco por cogumelo (`materialPonto`), no
 * padrão A fixo (`MANCHA_PADRAO`). Ficam aqui os
 * números que o shader dela segue.
 */
import type { ItemFlora } from '../flora_plano';
import { especieDaMalhaF2 } from '../flora_f2';
import { BEIRA_COLUNAS, COPA_DEITADA_V, cartoesDaBeira, type CartaoBeira, type PlantaBeira } from './beira_plantas';
import { clamp01, smoothstep } from './ruido';
import { TAMANHO_CHUNK } from './campo';
import { fundoDeCratera, type EdicaoRelevo } from './edicao_relevo';
import { moitasDaMataDoRelevo } from './moitas_mata';
import { plantasDaBeiraDoRelevo } from './plantas_beira';

/** Os números da mancha (o padrão segue o junco do B43: força 0,6, alcance 0,9). */
export const MANCHA_CONTATO = {
  /** Quanto a mancha anda para o lado oposto ao sol, em raios da planta, com sol cheio. */
  desvio: 0.45,
  /** Sem sol (céu fechado, noite): a força cai a esta fração… */
  forcaSemSol: 0.6,
  /** …e o alcance cresce este tanto (mais difusa). */
  alcanceSemSol: 1.25,
  /**
   * Alturas (u acima do chão, na grama de altura 1) das três camadas da
   * malha: cada uma escurece o que está ABAIXO dela (o teste de
   * profundidade), então o chão leva as três e a lâmina da grama e a flor
   * escurecem a partir da base. R14b: a de cima fica ACIMA das pontas do
   * tapete (o cartão tem ~0,27 u e o tufo 0,14–0,42 u com a altura 0,8 do
   * estilo); no R14 ela ficava a 0,32 u, com um terço da escuridão, e a ponta
   * da grama, que é o que a câmera alta vê, escurecia no máximo 26 %.
   */
  camadas: [0.03, 0.18, 0.42],
  /**
   * R14b: a parte da escuridão (expoente) de cada camada, da de baixo para a
   * de cima; somam 1, então o chão continua com a escuridão inteira. A de
   * cima leva a maior parte: é a que a câmera vê por cima da grama.
   */
  pesos: [0.15, 0.25, 0.6],
  /**
   * R14b: a camada de cima é oca debaixo da planta (de 0 em `oco[0]` a
   * inteira em `oco[1]`, em raios): a planta, que fica abaixo dela, não
   * escurece por cima; a escuridão fica em volta do pé e entre as plantas.
   */
  oco: [-0.75, -0.25],
} as const;

/**
 * A mancha aprovada (o preset A do R14, o do junco): força 0–1 e alcance em
 * raios além da borda.
 */
export const MANCHA_PADRAO = { forca: 0.6, alcance: 0.9 } as const;

/**
 * Raio (u, na escala 1) do pé de cada planta: a meia-largura da malha
 * (`flora_estilo.json`; bétula-anã e salgueiro-anão pelo porte de ~1 u da
 * oficina). Serve ao abrigo.
 */
export const RAIO_PLANTA: Readonly<Record<string, number>> = {
  amora: 1.3,
  framboesa: 0.49,
  rosa_mosqueta: 0.8,
  azevinho: 0.64,
  zimbro: 0.95,
  mirtilo: 0.27,
  morango: 0.2,
  cenoura: 0.16,
  betula_ana: 0.5,
  salgueiro_anao: 0.5,
  sub_bosque: 0.66,
  // A samambaia abre as frondes finas até ~1,1 u; o miolo que esconde é menor.
  samambaia: 0.75,
  // R14b: a moita da beira (cartões de 0,8–1,1 u num anel de até 0,48 u): o miolo fechado.
  moita_beira: 0.75,
};

/**
 * Plantas que abrigam (esconder-se, E4b-2; a microfauna, E3d): os arbustos
 * (com sombra do sol) e a moita baixa e fechada. O morango e o salgueiro-anão
 * são rente ao chão, e a cenoura é uma haste: não escondem.
 */
export const ABRIGA: Readonly<Record<string, boolean>> = {
  amora: true, framboesa: true, rosa_mosqueta: true, azevinho: true, sub_bosque: true, samambaia: true, zimbro: true,
  mirtilo: true, betula_ana: true,
  // R14b: a moita da beira (1–1,7 u de altura) esconde como o arbusto.
  moita_beira: true,
  morango: false, cenoura: false, salgueiro_anao: false,
};

/** LC2: a `especie` do abrigo que é pedra, não planta: o fogo não o leva. */
export const ABRIGO_DE_PEDRA = 'castelo';

/** Uma planta no chão de abrigo: posição, raio (u) e espécie. */
export interface PlantaChao {
  x: number;
  z: number;
  raio: number;
  especie: string;
  /** FL1c: a moita de esconder longe da água (a mesma moita da beira, em touceira). */
  mata?: boolean;
}

/** R14b: os arbustos das plantas da beira com o ponto no retângulo `[x0, x1) × [z0, z1)` (o chunk). */
function arbustosEm(plantas: readonly PlantaBeira[], x0: number, z0: number, x1: number, z1: number): PlantaBeira[] {
  return plantas.filter((p) => p.tipo === 'arbusto' && p.x >= x0 && p.x < x1 && p.z >= z0 && p.z < z1);
}

/** R14b: o abrigo das moitas da beira e da mata (`arbustosDoChunk`). */
export function moitasDaBeira(arbustos: readonly PlantaBeira[]): PlantaChao[] {
  return arbustos.filter((p) => p.tipo === 'arbusto').map((p) => ({
    x: p.x, z: p.z, raio: RAIO_PLANTA.moita_beira * p.escala, especie: 'moita_beira', ...(p.mata ? { mata: true } : {}),
  }));
}

/** A espécie de um item do plano (F2 pela malha; o sub-bosque e a samambaia pelo tipo), ou `null`. */
export function especieDoItem(it: Pick<ItemFlora, 'tipo' | 'malha'>): string | null {
  if (it.tipo === 'sub_bosque') return 'sub_bosque';
  if (it.tipo === 'samambaia') return 'samambaia';
  if (it.tipo !== 'arbusto') return null;
  const f2 = especieDaMalhaF2(it.malha);
  if (f2) return f2.chave;
  // As das faixas frias (GL3) seguem o nome `Frio_<Malha>_0`.
  if (/Betula_ana/.test(it.malha)) return 'betula_ana';
  if (/Salgueiro_anao/.test(it.malha)) return 'salgueiro_anao';
  return null;
}

function plantaDoItem(it: ItemFlora): PlantaChao | null {
  const especie = especieDoItem(it);
  if (!especie) return null;
  const r = (RAIO_PLANTA[especie] ?? 0.3) * Math.max(it.escala[0], it.escala[2]);
  return { x: it.x, z: it.z, raio: r, especie };
}

/** As plantas do plano que abrigam (arbustos e moitas, com ou sem sombra do sol). */
export function plantasDeAbrigo(itens: readonly ItemFlora[]): PlantaChao[] {
  const out: PlantaChao[] = [];
  for (const it of itens) {
    const p = plantaDoItem(it);
    if (p && ABRIGA[p.especie]) out.push(p);
    // LC2: o vão do castelo de pedra da serra.
    if (it.abrigo) out.push({ x: it.x, z: it.z, raio: it.abrigo, especie: ABRIGO_DE_PEDRA });
  }
  return out;
}

/**
 * O sol na mancha: com `sol` (0–1; 0 no céu fechado e à noite) a força, o
 * alcance e o desvio para o lado oposto ao sol (em raios). Sem sol a mancha
 * volta ao pé, mais fraca e mais difusa — nunca some.
 */
export function manchaComSol(preset: { forca: number; alcance: number }, sol: number): { forca: number; alcance: number; desvio: number } {
  const s = clamp01(sol);
  const M = MANCHA_CONTATO;
  return {
    forca: preset.forca * (M.forcaSemSol + (1 - M.forcaSemSol) * s),
    alcance: preset.alcance * (M.alcanceSemSol + (1 - M.alcanceSemSol) * s),
    desvio: M.desvio * s,
  };
}

/** Números por vértice da sombra das moitas: x y z (mundo) e u v (o atlas da beira). */
export const PASSO_SOMBRA_MOITA = 5;

/**
 * R23: a sombra do sol das moitas da beira e da mata são os PRÓPRIOS cartões
 * delas (`cartoesDaBeira`: o par cruzado em pé e as copas deitadas), com o
 * recorte de folha do atlas: vazada na margem e virada para o lado oposto ao
 * sol. Quadriláteros soltos, 4 vértices cada (`PASSO_SOMBRA_MOITA` números), na
 * mesma conta da matriz do cartão (`grama_lote.compor`) e do shader da beira.
 * Vai só ao passe de sombra (a vista a põe fora da câmera). `undefined` sem moita.
 */
export function sombraDasMoitas(
  arbustos: readonly PlantaBeira[], alturaChao: (x: number, z: number) => number,
): Float32Array | undefined {
  const cartoes = cartoesDaBeira(arbustos);
  const out = new Float32Array(quadrosDosCartoes(cartoes) * 4 * PASSO_SOMBRA_MOITA);
  let o = 0;
  for (const c of cartoes) {
    const co = Math.cos(c.giro) * c.largura, si = Math.sin(c.giro) * c.largura;
    const y0 = alturaChao(c.x, c.z) + (c.tampa ?? 0);
    /** O vértice (lx, ly, lz) da malha unitária do cartão, com o (u, v) dele. */
    const v = (lx: number, ly: number, lz: number, u: number, w: number): void => {
      out[o++] = c.x + lx * co + lz * si;
      out[o++] = y0 + ly;
      out[o++] = c.z - lx * si + lz * co;
      out[o++] = (u + c.tipo) / BEIRA_COLUNAS;
      out[o++] = c.tampa ? COPA_DEITADA_V + (1 - COPA_DEITADA_V) * w : w;
    };
    if (c.tampa) {
      v(-0.5, 0, 0.5, 0, 0); v(0.5, 0, 0.5, 1, 0); v(0.5, 0, -0.5, 1, 1); v(-0.5, 0, -0.5, 0, 1);
    } else {
      const h = c.altura;
      v(-0.5, 0, 0, 0, 0); v(0.5, 0, 0, 1, 0); v(0.5, h, 0, 1, 1); v(-0.5, h, 0, 0, 1);
      v(0, 0, -0.5, 0, 0); v(0, 0, 0.5, 1, 0); v(0, h, 0.5, 1, 1); v(0, h, -0.5, 0, 1);
    }
  }
  return cartoes.length ? out : undefined;
}

/** Quadriláteros de sombra dos cartões: o par cruzado são dois; a copa deitada, um. */
function quadrosDosCartoes(cartoes: readonly CartaoBeira[]): number {
  return cartoes.reduce((n, c) => n + (c.tampa ? 1 : 2), 0);
}

/**
 * 0–1: o quanto (x, z) é abrigo de planta — 1 debaixo da planta (até 0,8 do
 * raio), 0 a 1,15 raio do centro. A consulta de esconder-se soma esta fonte
 * à copa, à caída e ao junco.
 */
export function abrigoDePlantasEm(plantas: readonly PlantaChao[], x: number, z: number): number {
  let melhor = 0;
  for (const q of plantas) {
    const d = Math.hypot(x - q.x, z - q.z);
    if (d >= q.raio * 1.15) continue;
    const v = 1 - smoothstep(0, 1, (d - q.raio * 0.8) / (q.raio * 0.35));
    if (v > melhor) melhor = v;
  }
  return melhor;
}

/** A planta de abrigo mais perto de (x, z) até `raio` u (o centro dela), ou `null`. */
export function abrigoMaisPerto(plantas: readonly PlantaChao[], x: number, z: number, raio: number): PlantaChao | null {
  let melhor: PlantaChao | null = null;
  let dMin = raio;
  for (const q of plantas) {
    const d = Math.hypot(x - q.x, z - q.z);
    if (d <= dMin) {
      dMin = d;
      melhor = q;
    }
  }
  return melhor;
}

/**
 * R14b: os arbustos da beira do chunk `(cx, cz)` (as plantas da beira guardadas
 * por ladrilho em `relevo`, a mesma consulta da grama e da taboa). FL1c: e as
 * moitas de esconder longe da água (`moitasDaMataDoRelevo`), POR ÚLTIMO — a
 * sombra delas fica no fim da malha (`quadrosDaMataNoChunk` conta quantos
 * quadriláteros; a etapa do TESTE DE GPU corta por ali).
 */
export function arbustosDoChunk(cx: number, cz: number, semente: number, crateras: readonly EdicaoRelevo[] = []): PlantaBeira[] {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
  const x1 = x0 + TAMANHO_CHUNK, z1 = z0 + TAMANHO_CHUNK;
  const todos = [
    ...arbustosEm(plantasDaBeiraDoRelevo(x0, z0, x1, z1, semente), x0, z0, x1, z1),
    ...arbustosEm(moitasDaMataDoRelevo(x0, z0, x1, z1, semente), x0, z0, x1, z1),
  ];
  // O fundo da cratera não tem cartão (`grama_chunk.repartir`): nem abrigo, nem sombra.
  return crateras.length ? todos.filter((p) => !fundoDeCratera(crateras, p.x, p.z)) : todos;
}

/** FL1c: quantos quadriláteros da sombra são das moitas da mata (os últimos de `sombraDasMoitas`). */
export function quadrosDaMataNoChunk(
  cx: number, cz: number, semente: number, crateras: readonly EdicaoRelevo[] = [],
  /** As que ficaram depois das covas (`grama_chunk.arbustosForaDasCovas`); ausente, todas. */
  ficaram?: readonly { x: number; z: number }[],
): number {
  const fica = (p: PlantaBeira): boolean => !ficaram || ficaram.some((q) => q.x === p.x && q.z === p.z);
  return quadrosDosCartoes(cartoesDaBeira(arbustosDoChunk(cx, cz, semente, crateras).filter((p) => p.mata && fica(p))));
}
