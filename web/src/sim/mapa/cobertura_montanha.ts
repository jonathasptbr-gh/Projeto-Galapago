/**
 * MA3: o que cobre o chão da montanha — grama, terra, pedra solta ou rocha
 * viva — em qualquer ponto, por uma regra só e contínua: a altura, a
 * inclinação, a água por perto, o abrigo da dobra do morro e o ruído do lugar.
 * O bioma (`habitat`), e por ele a flora, a cor do chão (`relevo_chunk`) e a
 * grama (`regra_grama`) leem daqui, e por isso concordam.
 *
 * Puro em `(x, z, semente)` e no chão dado; com a opção desligada ou fora da
 * montanha, `peso` é 0 e nada muda.
 */
import { rochaDaCachoeira } from './cachoeiras';
import { sal } from './campo';
import { ALCANCE_MARGEM, margemDaMontanha, margemPodeChegar, semGramaNaMargem, type MargemMontanha } from './margem_montanha';
import { MONTANHA, chaveDoMundo, pesoDaMontanha, somaDaMontanha } from './montanha';

import { INGREME, caminhoEm, encostaDePedra, pedraEm, quedaDoMiolo } from './montanha_pedra';
import { LONGE_DO_RELEVO, distanciaDaAguaDoRelevo } from './relevo';
import { clamp01, ruidoValor, smoothstep } from './ruido';

export interface CoberturaMontanha {
  /** 0..1: quanto o ponto é da montanha; com 0 os outros campos não valem. */
  peso: number;
  /** As quatro partes do chão (0..1, somam 1). */
  grama: number;
  terra: number;
  /** Pedra solta: cascalho, tálus e lasca em chão onde se anda. */
  pedra: number;
  /** Rocha viva: a parede. */
  rocha: number;
  /** A margem da água; `null` longe dela. */
  margem: MargemMontanha | null;
  /** MA4b. 0..1: a rocha à vista em volta de uma cachoeira. */
  queda: number;
}

/** Uma cobertura em branco, para quem lê muitos pontos na mesma. */
export const coberturaVazia = (): CoberturaMontanha => ({ peso: 0, grama: 0, terra: 0, pedra: 0, rocha: 0, margem: null, queda: 0 });

/** Altura (u) em que a vegetação começa a rarear e em que ela já quase acabou. */
const RAREIA: readonly [number, number] = [9, 112];
/** Quanto do chão manso fica sem grama embaixo e no alto (0..1), e o expoente da subida entre os dois. */
const FALTA: readonly [number, number] = [-0.22, 0.93];
const FALTA_CURVA = 0.95;
/** Meia largura da passagem entre a mancha de grama e o chão nu. */
const FRANJA = 0.2;
/** Quanto a beira d'água e a dobra abrigada devolvem de grama, e a crista exposta tira. */
const DA_AGUA = 0.6;
const DO_ABRIGO = 0.2;
/** Até onde (u) a água molha o chão em volta. */
const UMIDO: readonly [number, number] = [2.5, 13];
/** Inclinação (graus) em que a grama acaba, embaixo e no alto, e quanto o ruído a move. */
const GRAMA_GRAUS: readonly [number, number] = [38, 30];
const GRAUS_RUIDO = 9;
/** Inclinação (graus) em que a rocha viva começa e em que ela toma o chão. */
const ROCHA_GRAUS: readonly [number, number] = [34, 43];

const S_MANCHA = 58013;
/** O giro (cosseno e seno, ~37°) do plano em que as manchas são lidas e quanto (u) o ruído fino o entorta. */
const GIRA_C = 0.8, GIRA_S = 0.6;
const TORCE = 1.6;

/** Passo (u) da grade do abrigo e da umidade, que mudam devagar, e o alcance (u) da dobra. */
const PASSO = 4;
const DOBRA = 9;
const memo = new Map<number, number>();
/** Os nós com água a menos de `UMIDO[1]` (u): só junto deles se procura a margem. */
const molhados = new Set<number>();
let mundoDoMemo = Number.NaN;

/** Quanto (0..1) a falta de grama diminui no nó `(i, k)`: pela água perto e pela dobra do morro (a crista soma). */
function abrigoNoNo(i: number, k: number, semente: number): number {
  const mundo = chaveDoMundo(semente);
  if (mundo !== mundoDoMemo || memo.size > 60_000) {
    memo.clear();
    molhados.clear();
    mundoDoMemo = mundo;
  }
  const chave = i * 1048576 + k;
  let v = memo.get(chave);
  if (v === undefined) {
    const x = i * PASSO, z = k * PASSO, meio = somaDaMontanha(x, z, semente);
    const volta = (somaDaMontanha(x + DOBRA, z, semente) + somaDaMontanha(x - DOBRA, z, semente)
      + somaDaMontanha(x, z + DOBRA, semente) + somaDaMontanha(x, z - DOBRA, semente)) / 4;
    const dobra = Math.max(-1, Math.min(1, (volta - meio) / 1.6));
    const umido = 1 - smoothstep(UMIDO[0], UMIDO[1], distanciaDaAguaDoRelevo(x, z, UMIDO[1], semente));
    if (umido > 0) molhados.add(chave);
    memo.set(chave, v = DA_AGUA * umido + DO_ABRIGO * dobra);
  }
  return v;
}

function abrigo(x: number, z: number, semente: number): number {
  const u = x / PASSO, v = z / PASSO, i = Math.floor(u), k = Math.floor(v), fx = u - i, fz = v - k;
  return (abrigoNoNo(i, k, semente) * (1 - fx) + abrigoNoNo(i + 1, k, semente) * fx) * (1 - fz)
    + (abrigoNoNo(i, k + 1, semente) * (1 - fx) + abrigoNoNo(i + 1, k + 1, semente) * fx) * fz;
}

/** A zona da margem (`ALCANCE_MARGEM`) pode chegar ao ponto? O nó da grade fica a menos de `PASSO` dele. */
export function temAguaPerto(x: number, z: number, semente: number): boolean {
  const i = Math.round(x / PASSO), k = Math.round(z / PASSO);
  abrigoNoNo(i, k, semente);
  return ALCANCE_MARGEM + PASSO < UMIDO[1] && molhados.has(i * 1048576 + k) && margemPodeChegar(x, z, semente);
}

/** Quanto (0..1) se subiu entre o pé e o cume, para tudo o que rareia com a altura (u) do chão. */
export function subidaDaVegetacao(altura: number): number {
  return clamp01((altura - RAREIA[0]) / (RAREIA[1] - RAREIA[0]));
}

/** Na montanha de pedra: a partir de que queda (u/u) do miolo a grama rareia e some, e a altura (u) em que o patamar deixa de ser verde. */
const GRAMA_NA_QUEDA: readonly [number, number] = [0.55, INGREME];
const VERDE_ATE: readonly [number, number] = [64, 92];

/** De quanto (0..1) de encosta de pedra em diante a cobertura é a do patamar, em vez da do chão liso. */
const NA_ENCOSTA: readonly [number, number] = [0.01, 0.56];

/** Na montanha de pedra: quanto (0..1) do ponto é grama, fora do caminho (o resto é rocha), e quanto isso vale ali. */
function gramaNoPatamar(x: number, z: number, semente: number): { verde: number; vale: number } {
  const { bloco, miolo } = pedraEm(x, z, semente, LONGE_DO_RELEVO);
  if (bloco) return { verde: 0, vale: 1 };
  const vale = smoothstep(NA_ENCOSTA[0], NA_ENCOSTA[1], encostaDePedra(x, z, semente, LONGE_DO_RELEVO));
  if (vale <= 0) return { verde: 0, vale };
  const s = sal(S_MANCHA, semente) + 5, falta = 0.65 * ruidoValor(x / 6, z / 6, s) + 0.35 * ruidoValor(x / 1.7, z / 1.7, s + 1);
  const verde = (1 - smoothstep(GRAMA_NA_QUEDA[0], GRAMA_NA_QUEDA[1], quedaDoMiolo(x, z, semente, LONGE_DO_RELEVO))) * smoothstep(-0.12, 0.12, 1 - smoothstep(VERDE_ATE[0], VERDE_ATE[1], miolo) - 0.9 * falta);
  return { verde, vale };
}

/** A cobertura no ponto, dada a altura (u) e a inclinação (graus) do chão ali. Escreve em `saida`. */
export function coberturaDoChao(
  x: number, z: number, semente: number, altura: number, graus: number,
  saida: CoberturaMontanha = coberturaVazia(),
): CoberturaMontanha {
  saida.peso = pesoDaMontanha(x, z, semente);
  saida.margem = null;
  saida.queda = 0;
  if (saida.peso <= 0) {
    saida.grama = 1;
    saida.terra = saida.pedra = saida.rocha = 0;
    return saida;
  }
  const { verde, vale } = somaDaMontanha(x, z, semente) > 0 ? gramaNoPatamar(x, z, semente) : { verde: 0, vale: 0 };
  if (vale >= 1) {
    saida.grama = verde;
    saida.rocha = 1 - verde;
    saida.terra = saida.pedra = 0;
    return saida;
  }
  const u = subidaDaVegetacao(altura), s = sal(S_MANCHA, semente);
  // As manchas são lidas num plano girado e torto pelo ruído fino: alinhado aos eixos, o gramado sairia com canto reto.
  const fino = ruidoValor(x / 2.4, z / 2.4, s + 2), gx = GIRA_C * x - GIRA_S * z + TORCE * (fino - 0.5), gz = GIRA_S * x + GIRA_C * z - TORCE * (fino - 0.5);
  const largo = ruidoValor(gx / 21, gz / 21, s), medio = ruidoValor(gz / 7.3, gx / 7.3, s + 1);
  const lugar = smoothstep(0.2, 0.8, 0.42 * largo + 0.34 * medio + 0.24 * fino);
  const falta = FALTA[0] + (FALTA[1] - FALTA[0]) * u ** FALTA_CURVA - abrigo(x, z, semente) * smoothstep(0, 0.12, u);
  const solo = smoothstep(falta - FRANJA, falta + FRANJA, lugar);
  const torto = GRAUS_RUIDO * (0.6 * medio + 0.4 * fino - 0.5), fim = GRAMA_GRAUS[0] + (GRAMA_GRAUS[1] - GRAMA_GRAUS[0]) * u + torto;
  let rocha = smoothstep(ROCHA_GRAUS[0], ROCHA_GRAUS[1], graus - torto);
  let grama = solo * (1 - smoothstep(fim - 7, fim + 2, graus)) * (1 - rocha), lavada = 0, barro = 0;
  if (temAguaPerto(x, z, semente)) {
    const m = margemDaMontanha(x, z, semente, altura, graus, grama, { zona: 0, dist: 0, forca: 0, pedra: 0, suave: 0, comum: 0 });
    m.zona *= 1 - vale;
    if (m.zona > 0) {
      saida.margem = m;
      grama *= 1 - semGramaNaMargem(m);
      lavada = m.zona * (1 - m.comum);
      barro = m.zona * m.comum;
    }
    saida.queda = rochaDaCachoeira(x, z, semente);
    grama *= 1 - saida.queda;
    rocha += (1 - rocha) * saida.queda;
  }
  // O caminho é gramado de ponta a ponta, com a trilha de terra pisada no meio.
  const c = caminhoEm(x, z, semente, LONGE_DO_RELEVO), dentro = 1 - smoothstep(0, 1.5, c.beira);
  if (dentro > 0) {
    const trilha = 1 - smoothstep(0.35, 0.95, c.meio + 0.9 * (medio - 0.5) + 0.5 * (fino - 0.5));
    grama = Math.max(grama, dentro * (1 - 0.35 * smoothstep(0.75, 1, u) * fino)) * (1 - 0.9 * trilha);
    rocha *= 1 - dentro;
    barro = Math.max(barro, dentro);
  }
  // O que sobra é terra embaixo e pedra solta no alto; a encosta solta é de pedra.
  const solta = smoothstep(0, 1, 0.22 + 0.75 * u + 0.35 * smoothstep(18, 34, graus) + 0.5 * (medio - 0.5) + 0.8 * (fino - 0.5));
  saida.queda *= 1 - vale;
  grama += (verde - grama) * vale;
  rocha += (1 - verde - rocha) * vale;
  const resto = Math.max(0, 1 - grama - rocha);
  saida.grama = grama;
  saida.rocha = rocha;
  // A água lava a terra da margem e fica o cascalho; na margem comum fica o barro.
  saida.pedra = resto * (solta * (1 - barro) + (1 - solta) * lavada);
  saida.terra = resto - saida.pedra;
  return saida;
}

/** Meio passo (u) da inclinação que a cobertura lê: curto, para a grama do patamar ir até a beira do degrau. */
const MEIO = 0.5;

/**
 * A cobertura no ponto, lendo o chão desenhado (`chao`): a porta para quem põe
 * coisa sobre o chão da montanha. `peso` 0: não é montanha.
 */
export function coberturaDaMontanha(
  x: number, z: number, semente: number, chao: (x: number, z: number) => number, saida?: CoberturaMontanha,
): CoberturaMontanha {
  if (!MONTANHA.ligada || pesoDaMontanha(x, z, semente) <= 0) return coberturaDoChao(x, z, semente, 0, 0, saida);
  const g = Math.hypot(chao(x + MEIO, z) - chao(x - MEIO, z), chao(x, z + MEIO) - chao(x, z - MEIO)) / (2 * MEIO);
  return coberturaDoChao(x, z, semente, chao(x, z), (Math.atan(g) * 180) / Math.PI, saida);
}

/** Grama abaixo da qual a célula é serra (rocha e terra) e a partir da qual é campo: a grama acaba antes, pela cobertura. */
const CELULA_VERDE: readonly [number, number] = [0.04, 0.2];

/** 0..1: quanto a célula é serra na montanha: o que não é verde. */
export function serraDaCobertura(c: CoberturaMontanha): number {
  return 1 - smoothstep(CELULA_VERDE[0], CELULA_VERDE[1], c.grama);
}

/** Altura (u) do chão em que a mata cede ao campo e em que já não há mata. */
const MATA_ABRE: readonly [number, number] = [13, 36];

/** Quanto a umidade do clima baixa com a altura na montanha: a mata do pé abre em campo com árvore esparsa. */
export function secaDaMontanha(altura: number, peso: number): number {
  return 0.45 * peso * smoothstep(MATA_ABRE[0], MATA_ABRE[1], altura);
}

/** 0..1: quanto o ponto já é do alto da montanha, para a planta ficar curta e amarela. 0 fora dela. */
export function tomDoAlto(x: number, z: number, semente: number): number {
  const peso = pesoDaMontanha(x, z, semente);
  return peso > 0 ? peso * smoothstep(16, 90, somaDaMontanha(x, z, semente)) : 0;
}

/** O porte da grama nos nós de `PASSO`: cada fio o pergunta, e a conta do maciço por fio pesava mais que o resto do semeio. */
const portes = new Map<number, number>();
let mundoDosPortes = Number.NaN;

function porteNoNo(i: number, k: number, semente: number): number {
  const mundo = chaveDoMundo(semente);
  if (mundo !== mundoDosPortes || portes.size > 60_000) {
    portes.clear();
    mundoDosPortes = mundo;
  }
  const chave = i * 1048576 + k;
  let v = portes.get(chave);
  if (v === undefined) {
    const alto = tomDoAlto(i * PASSO, k * PASSO, semente);
    portes.set(chave, v = alto > 0 ? 1 - 0.58 * alto * (1 - clamp01(1.6 * abrigoNoNo(i, k, semente))) : 1);
  }
  return v;
}

/** Quanto da altura da grama sobra no ponto: inteira embaixo, curta no alto, mas ainda alta no bolsão abrigado e junto da água. 1 fora da montanha. */
export function porteDaGrama(x: number, z: number, semente: number): number {
  if (!MONTANHA.ligada) return 1;
  const u = x / PASSO, v = z / PASSO, i = Math.floor(u), k = Math.floor(v), fx = u - i, fz = v - k;
  return (porteNoNo(i, k, semente) * (1 - fx) + porteNoNo(i + 1, k, semente) * fx) * (1 - fz)
    + (porteNoNo(i, k + 1, semente) * (1 - fx) + porteNoNo(i + 1, k + 1, semente) * fx) * fz;
}
