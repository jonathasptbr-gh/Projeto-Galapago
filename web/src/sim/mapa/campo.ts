/**
 * Campo de mundo procedural — funções puras de `(x, z, semente)`.
 *
 * Nada aqui lê chunk, janela ou estado global: a mesma célula de mundo dá
 * sempre o mesmo valor. Desde a G1 do habitat (2026-12-03) o mundo **não tem
 * mar nem borda**: a elevação nasce das bacias regionais (`bacia.ts`), com o
 * fundo de cada bacia baixo e o divisor de águas alto, e é sempre positiva.
 * As constantes estão calibradas (frações de bioma e cotas em
 * `tests/mapa.test.ts`); não troque os números sem recalibrar.
 */

import { clamp } from '../vec';
import { baciaEm } from './bacia';
import { RAIO_MACICO, pesoDaMontanha, primeiraMontanha } from './montanha';
import { clamp01, fbm, hash2, ridged, ruidoValor, smoothstep } from './ruido';

export const SEMENTE_MUNDO = 20261130;
export const TAMANHO_CHUNK = 16;
/** A chave de um chunk nas memórias, no cache da cena e na fila do coordenador. */
export const chaveChunk = (cx: number, cz: number): string => `${cx},${cz}`;
export const CHUNKS_JANELA = 5;
export const LARGURA_JANELA = 80;
export const ALTURA_JANELA = 80;
/**
 * O mundo não tem borda. Este é só o limite de sanidade das coordenadas que
 * entram por save e URL (±2²⁰ células): inteiros exatos em Float32 até 2²⁴.
 */
export const LIMITE_COORDENADA = 1 << 20;

// Sais fixos do campo. A semente desloca todos por um inteiro, então com
// SEMENTE_MUNDO o campo é exatamente o calibrado.
const S_CONT = 1009;
const S_D1 = 2017;
const S_D2 = 3041;
const S_FAIXA = 4099;
const S_RIDGE = 5077;
const S_UMID = 6007;
const S_BORDA_H = 7001;
const S_BORDA_U = 7019;
const S_CRISTA = 8011;
const S_FUNDO = 8039;
const S_FLORESTA = 9029;

const AMP_CONT = 1.6;
/** Leva o terreno acima do piso: sem ele o fundo das bacias vira um platô. */
const ELEVA = 0.04;
const AMP_D1 = 0.6;
const AMP_D2 = 0.25;
/** Altura do divisor de águas: de colina baixa (passo) a serra. */
const CRISTA_MIN = 0.16;
const CRISTA_AMP = 0.3;
/** Fundo da bacia (antes do detalhe), por bacia. */
const FUNDO_MIN = 0.05;
const FUNDO_AMP = 0.05;
/** Piso suave: a elevação nunca chega a 0 (não há mar). */
const PISO = 0.03;
const PISO_JOELHO = 0.06;

/**
 * Biomas de terra da G2 do habitat (2026-12-04), na ordem dos pesos de
 * `pesosBioma`. Nomes de design ([guia do mundo](../../../../docs/guias/mundo.md)):
 * `montanha` é a **serra**, `planicie` é o **campo**; `margem` (perto da água)
 * ocupa o antigo índice 0 da praia; `pantano` (banhado em volta do terminal)
 * fica no índice 5, porque o 4 continua sendo a água fixa. A **borda da mata**
 * não é bioma próprio: é a faixa de transição do peso da floresta.
 */
export const BIOMAS_TERRA = ['margem', 'montanha', 'floresta', 'planicie', 'pantano'] as const;
export type BiomaTerra = (typeof BIOMAS_TERRA)[number];
/**
 * `oceano` é o rótulo legado da ÁGUA FIXA (lago e rio): desde a G1 não há mar,
 * mas o índice 4 e o símbolo `~` continuam marcando a célula de água que
 * bloqueia.
 */
export type Bioma = BiomaTerra | 'oceano';

/** Índice de `bioma` em `ChunkMapa.bioma` (água fixa = 4). */
export const BIOMA_OCEANO = 4;
/** Índice do pântano em `ChunkMapa.bioma` (depois da água fixa). */
export const BIOMA_PANTANO = 5;
/** Número de pesos de bioma (`pesosBioma`). */
export const NUM_BIOMAS = BIOMAS_TERRA.length;
/** Planos de MATERIAL do chão (`ChunkMapa.pesos`): terra, rocha, mata, campo. */
export const NUM_MATERIAIS = 4;

/**
 * Água que o habitat lê num ponto (o subconjunto de `HidroCelula` de
 * `hidrografia.ts`, sem importar o módulo: a consulta vive em `habitat.ts`).
 */
export interface AguaHabitat {
  /** Distância até a água mais próxima (borda do lago ou eixo do rio). */
  distAgua: number;
  /** 0..1: banhado em volta do terminal-pântano. */
  banhado: number;
}

/** Longe de qualquer água: sem margem, sem pântano, sem umidade hídrica. */
export const SEM_AGUA: Readonly<AguaHabitat> = { distAgua: Infinity, banhado: 0 };

/** A margem é plena até aqui da água e some até `MARGEM_FIM` (células). */
const MARGEM_INICIO = 2;
const MARGEM_FIM = 4.5;
/** Banhado a partir do qual o chão vira pântano (`sino` do terminal). */
const PANTANO_INICIO = 0.06;
const PANTANO_PLENO = 0.3;

/** Deslocamento de sal causado pela semente: 0 na semente calibrada. */
export function sal(base: number, semente: number): number {
  return (base + (semente - SEMENTE_MUNDO)) | 0;
}

/** Saturação suave do topo em 0,90 → 1,00 (tanh), para não achatar a serra. */
function saturar(h: number): number {
  if (h <= 0.9) return h;
  return 0.9 + 0.1 * Math.tanh((h - 0.9) / 0.1);
}

/** Piso C¹: igual a `h` acima do joelho, aproxima-se de `PISO` abaixo dele. */
function piso(h: number): number {
  if (h >= PISO_JOELHO) return h;
  const largura = PISO_JOELHO - PISO;
  return PISO + largura * Math.exp((h - PISO_JOELHO) / largura);
}

/** Perfil da bacia: fundo plano (t < 0,1) subindo suave até o divisor. */
function perfilBacia(t: number): number {
  return smoothstep(0, 1, (t - 0.1) / 0.9);
}

/**
 * Elevação contínua em 0..1, sempre ≥ `PISO` (não há mar nem borda). A forma
 * vem da bacia (fundo → divisor); o relevo de detalhe e as serras de crista
 * vêm do ruído de antes. O detalhe é menor no fundo, para o lago e o pântano
 * terem chão plano.
 */
export function elevacao(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  const b = baciaEm(x, z, semente);
  const p = perfilBacia(b.t);
  const crista = CRISTA_MIN + CRISTA_AMP * smoothstep(0.45, 0.7, fbm(x / 160 + 37, z / 160 + 37, sal(S_CRISTA, semente), 3));
  const fundo = FUNDO_MIN + FUNDO_AMP * hash2(b.gx, b.gz, sal(S_FUNDO, semente));
  const forma = fundo + (crista - fundo) * p;
  const detalhe = 0.45 + 0.55 * p;
  const cont = (fbm(x / 256, z / 256, sal(S_CONT, semente), 5) - 0.5) * AMP_CONT * detalhe;
  const d1 = (fbm(x / 96, z / 96, sal(S_D1, semente), 3) - 0.5) * AMP_D1 * detalhe;
  const d2 = (fbm(x / 32, z / 32, sal(S_D2, semente), 2) - 0.5) * AMP_D2 * detalhe;
  const base = forma + cont + d1 + d2 + ELEVA;
  // Fora do divisor, no alto e fora da faixa a serra é zero: os ruídos dela só se fazem onde contam.
  const divisor = smoothstep(0.25, 0.7, b.t), baixo = smoothstep(0.6, 0.3, base);
  const faixa = divisor > 0 && baixo > 0 ? smoothstep(0.45, 0.65, fbm(x / 192 + 190, z / 192 + 190, sal(S_FAIXA, semente), 3)) : 0;
  const serra = faixa > 0 ? faixa * divisor * baixo * 0.7 * ridged(x / 64, z / 64, sal(S_RIDGE, semente), 4) : 0;
  return piso(saturar(base + serra));
}

/**
 * A floresta longa: manchas de várias bacias de tamanho (`LADO_FLORESTA`, u), onde o clima é de mata
 * seja qual for a água, e a mata sobe o morro (`SOBE_FLORESTA`). A torção (u) entorta a beira.
 */
const LADO_FLORESTA: readonly [number, number] = [600, 210];
const TORCE_FLORESTA = 90;
/** O giro (cosseno e seno) da grade do ruído: a beira não segue os eixos do mundo. */
const GIRO_FLORESTA: readonly [number, number] = [0.8, 0.6];
/** O ruído em que a floresta longa começa, e quanto (dele) ela leva para ser inteira. */
const CORTE_FLORESTA = 0.52;
const ORLA_FLORESTA = 0.04;
/** O piso: a semente em que ela tomaria menos que esta fração da volta da origem (a até `VOLTA` u, fora da montanha) começa mais embaixo ali, e volta ao comum em `LONGE_DA_VOLTA` u. */
const PISO_FLORESTA = 0.33;
const VOLTA = 1050;
const LONGE_DA_VOLTA: readonly [number, number] = [1.45 * VOLTA, 2.5 * VOLTA];
const PASSO_VOLTA = 70;
/** Quanto a floresta longa soma à umidade e tira da altitude de borda. */
const UMIDO_FLORESTA = 0.17;
/** Quanto o clima é mais seco fora dela: ali a mata é a do pé do lago e das baixadas. */
const SECO_FORA = 0.045;
/** De onde a onde (u, da origem) esse seco entra: o começo da partida não fica mais pelado. Na montanha ele não entra. */
const SECO_LONGE: readonly [number, number] = [200, 400];
const SOBE_FLORESTA = 0.13;

/** O ruído (0..1) de onde sai a floresta longa. */
function ruidoDaFloresta(x: number, z: number, semente: number): number {
  const s = sal(S_FLORESTA, semente), [largo, fino] = LADO_FLORESTA;
  const [c, d] = GIRO_FLORESTA, a = x * c - z * d, b = x * d + z * c;
  const px = a + TORCE_FLORESTA * (ruidoValor(a / 110 + 11, b / 110, s + 1) - 0.5), pz = b + TORCE_FLORESTA * (ruidoValor(a / 110, b / 110 + 11, s + 2) - 0.5);
  return 0.74 * ruidoValor(px / largo + 17, pz / largo + 17, s) + 0.2 * ruidoValor(px / fino + 17, pz / fino + 17, s + 3) + 0.06 * ruidoValor(px / 45, pz / 45, s + 4);
}

let corteDe = Number.NaN, corteFeito = 0;
/** O corte da semente: o comum, ou o que dá o piso em volta da origem. */
function corteDaFloresta(semente: number): number {
  if (semente === corteDe) return corteFeito;
  // Pelo lugar da montanha, não pelo peso dela: ligada ou não, o corte é o mesmo. Só a primeira: as outras cabem em
  // parte na volta, com o sopé curto, e contá-las mudaria a mata do começo.
  const m = primeiraMontanha(semente), ruidos: number[] = [];
  for (let z = -VOLTA; z <= VOLTA; z += PASSO_VOLTA) for (let x = -VOLTA; x <= VOLTA; x += PASSO_VOLTA) {
    if (Math.hypot(x - m.x, z - m.z) > RAIO_MACICO) ruidos.push(ruidoDaFloresta(x, z, semente));
  }
  ruidos.sort((a, b) => b - a);
  corteDe = semente;
  return corteFeito = Math.min(CORTE_FLORESTA, ruidos[Math.floor(PISO_FLORESTA * ruidos.length)] - ORLA_FLORESTA / 2);
}

/** 0..1: quanto o ponto é de uma floresta longa, 0 na montanha. Contínuo e só do lugar: não lê água nem relevo. */
export function florestaLonga(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  const fora = 1 - pesoDaMontanha(x, z, semente);
  if (fora <= 0) return 0;
  const piso = corteDaFloresta(semente);
  const corte = piso < CORTE_FLORESTA ? piso + (CORTE_FLORESTA - piso) * smoothstep(LONGE_DA_VOLTA[0], LONGE_DA_VOLTA[1], Math.hypot(x, z)) : piso;
  return fora * smoothstep(corte, corte + ORLA_FLORESTA, ruidoDaFloresta(x, z, semente));
}

/** Umidade 0..1: ruído de baixa frequência + altitude (baixo é mais úmido) + a floresta longa. */
export function umidade(x: number, z: number, h: number, semente: number = SEMENTE_MUNDO): number {
  const u = 0.28 + 0.3 * fbm(x / 300 + 71, z / 300 + 71, sal(S_UMID, semente), 4) + 0.2 * (1 - clamp01(h));
  const seco = SECO_FORA * smoothstep(SECO_LONGE[0], SECO_LONGE[1], Math.hypot(x, z)) * (1 - pesoDaMontanha(x, z, semente));
  return clamp01(u - seco + (UMIDO_FLORESTA + seco) * florestaLonga(x, z, semente));
}

/** Perturbação da fronteira de altura (2–4 células) para a borda não ficar reta. */
function ruidoBordaH(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  return (
    0.0105 * fbm(x / 3, z / 3, sal(S_BORDA_H, semente), 2) +
    0.006 * fbm(x / 1.7, z / 1.7, sal(S_BORDA_H + 5, semente), 1)
  );
}

/** A altitude que vale para o clima: mais baixa na floresta longa, que sobe o morro. Quem pergunta "é serra?" lê esta, não a crua. */
export function altitudeDoClima(x: number, z: number, h: number, semente: number = SEMENTE_MUNDO): number {
  return h - SOBE_FLORESTA * florestaLonga(x, z, semente);
}

/** A altitude que decide serra e mata: a do clima com o ruído de borda. */
export function altitudeDeBorda(x: number, z: number, h: number, semente: number = SEMENTE_MUNDO): number {
  return altitudeDoClima(x, z, h, semente) + ruidoBordaH(x, z, semente);
}

/** Perturbação da fronteira de umidade (2–4 células). */
export function ruidoBordaU(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  return (
    0.032 * fbm(x / 2.6, z / 2.6, sal(S_BORDA_U, semente), 2) +
    0.018 * fbm(x / 1.5, z / 1.5, sal(S_BORDA_U + 5, semente), 1)
  );
}

/** Altitude (com o ruído de borda) em que a serra começa e em que ela toma tudo. */
export const SERRA_DO_CLIMA: readonly [number, number] = [0.48, 0.64];

/** Serra (0..1) pela altitude com o ruído de borda (`altitudeDeBorda`). */
export function serraDoClima(bordaH: number): number {
  return smoothstep(SERRA_DO_CLIMA[0], SERRA_DO_CLIMA[1], bordaH);
}

/** Mata (0..1) pela umidade com o ruído de borda (`u + ruidoBordaU`). */
export function mataDaUmidade(bordaU: number): number {
  return smoothstep(0.54, 0.68, bordaU);
}

/** Mata (0..1) pela altitude com o ruído de borda: some onde a serra começa. */
export function mataDaAltitude(bordaH: number): number {
  return smoothstep(0.7, 0.52, bordaH);
}

/** |∇h| em h por célula (diferença central). */
export function declive(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  const dx = elevacao(x + 1, z, semente) - elevacao(x - 1, z, semente);
  const dz = elevacao(x, z + 1, semente) - elevacao(x, z - 1, semente);
  return Math.hypot(dx, dz) / 2;
}

/**
 * Pesos contínuos dos cinco biomas de terra (G2), somando 1, na ordem de
 * `BIOMAS_TERRA`: margem, serra (`montanha`), floresta, campo (`planicie`),
 * pântano. Qualquer termo pode ser passado pronto; o que faltar é calculado
 * aqui, MENOS a água (`agua`): sem ela a célula é tratada como longe de toda
 * água. O jogo passa sempre pela consulta de `habitat.ts`, que a mede.
 *
 * Ordem de precedência (gradiente de umidade): a serra sai da
 * altitude; do resto, o pântano sai do banhado do terminal; depois a margem,
 * da distância à água; o que sobra divide-se entre floresta e campo pela
 * umidade do clima. A mata ciliar é a própria margem, arborizada na
 * vegetação (somar a umidade da água à floresta foi medido e estourava o
 * orçamento de flora da janela inicial). Nenhuma fronteira é reta:
 * altitude e umidade levam o ruído de borda, e a distância à água é contínua.
 * O declive não entra na regra, para o chunk e o campo puro darem o mesmo
 * rótulo bit a bit.
 */
export function pesosBioma(
  x: number,
  z: number,
  h?: number,
  u?: number,
  hb?: number,
  ub?: number,
  semente: number = SEMENTE_MUNDO,
  agua: Readonly<AguaHabitat> = SEM_AGUA,
): Float32Array {
  const alt = h ?? elevacao(x, z, semente);
  const pesos = new Float32Array(NUM_BIOMAS);

  const umi = u ?? umidade(x, z, alt, semente);
  const bordaH = hb ?? altitudeDeBorda(x, z, alt, semente);
  const bordaU = ub ?? umi + ruidoBordaU(x, z, semente);
  // O ruído de borda da umidade também recorta a margem (±1 célula).
  const recorte = (bordaU - umi - 0.025) * 40;

  const montanha = serraDoClima(bordaH);
  let resto = Math.max(0, 1 - montanha);
  const pantano = resto * smoothstep(PANTANO_INICIO, PANTANO_PLENO, agua.banhado);
  resto = Math.max(0, resto - pantano);
  const margem = resto * smoothstep(MARGEM_FIM, MARGEM_INICIO, agua.distAgua + recorte);
  resto = Math.max(0, resto - margem);
  const floresta = resto * mataDaUmidade(bordaU) * mataDaAltitude(bordaH);
  const planicie = Math.max(0, resto - floresta);

  const soma = margem + montanha + floresta + planicie + pantano;
  if (soma <= 0) return pesos;
  pesos[0] = margem / soma;
  pesos[1] = montanha / soma;
  pesos[2] = floresta / soma;
  pesos[3] = planicie / soma;
  pesos[4] = pantano / soma;
  return pesos;
}

/** Quanto de terra há na margem e no pântano. */
export const TERRA_DA_MARGEM = 0.35, TERRA_DO_PANTANO = 0.45;
/**
 * Pesos de MATERIAL do chão (terra, rocha, mata, campo) a partir dos cinco
 * pesos de bioma. O shader do chão tem 4 materiais; margem e pântano são
 * misturas: a margem é campo com terra (barranco curto e terroso, como a poça
 * da cratera que o operador aprovou), o pântano é terra com mata (lama escura
 * sob vegetação baixa). Soma 1.
 */
export function materiaisDoBioma(pesos: ArrayLike<number>, saida = new Float32Array(NUM_MATERIAIS)): Float32Array {
  const margem = pesos[0], montanha = pesos[1], floresta = pesos[2], planicie = pesos[3], pantano = pesos[4] ?? 0;
  saida[0] = TERRA_DA_MARGEM * margem + TERRA_DO_PANTANO * pantano;
  saida[1] = montanha;
  saida[2] = floresta + (1 - TERRA_DO_PANTANO) * pantano;
  saida[3] = planicie + (1 - TERRA_DA_MARGEM) * margem;
  return saida;
}

/**
 * Quanto do chão é banhado (0..1), de volta dos pesos de material já somando 1: a terra que sobra da margem. Certo no pântano, na
 * margem e na mata; no campo, que também tem o material dela, só o banhado que domina. Na serra, que a marca de rocha diz qual
 * é, nada: a terra de lá é o húmus debaixo da urze. A casca de lama faz a mesma conta.
 */
export const banhadoDosMateriais = (terra: number, rocha: number, campo: number): number =>
  clamp01((terra - (TERRA_DA_MARGEM / (1 - TERRA_DA_MARGEM)) * campo) / TERRA_DO_PANTANO) * (1 - smoothstep(MARCA_NA_SERRA[0], MARCA_NA_SERRA[1], rocha));
/** Os pesos de rocha em que o chão passa a ser o da serra. */
export const MARCA_NA_SERRA: readonly [number, number] = [0.02, 0.07];

/**
 * Rótulo dominante: o maior dos pesos de terra. A água fixa é decidida antes,
 * por `aguaFixaEm` (a elevação nunca chega a 0).
 */
export function rotuloBioma(pesos: ArrayLike<number>): Bioma {
  let melhor = 0;
  let valor = -Infinity;
  const n = Math.min(pesos.length, BIOMAS_TERRA.length);
  for (let i = 0; i < n; i++) {
    if (pesos[i] > valor) {
      valor = pesos[i];
      melhor = i;
    }
  }
  return BIOMAS_TERRA[melhor];
}

/**
 * Nível de jogo da terra: 1,00..8,00 em passos de 0,25 (a elevação nunca
 * chega a 0; a água fixa ganha nível 0 em quem a consulta, por `aguaFixaEm`).
 */
export function nivelDeJogo(h: number): number {
  return clamp(1 + Math.round(h * 28) / 4, 1, 8);
}

/** Índice do rótulo em `ChunkMapa.bioma`: terra 0..3, água fixa 4, pântano 5. */
export function indiceBioma(bioma: Bioma): number {
  if (bioma === 'oceano') return BIOMA_OCEANO;
  if (bioma === 'pantano') return BIOMA_PANTANO;
  return BIOMAS_TERRA.indexOf(bioma);
}

/** Rótulo a partir do índice de `ChunkMapa.bioma`. */
export function rotuloDoIndice(indice: number): Bioma {
  if (indice === BIOMA_PANTANO) return 'pantano';
  if (indice >= 0 && indice < BIOMA_OCEANO) return BIOMAS_TERRA[indice];
  return 'oceano';
}

/**
 * Símbolo de célula por bioma. Serra é planalto (`^`); campo, floresta,
 * margem e pântano são chão de grama (`,`) — a margem e o banhado são
 * gramados úmidos, com a grama da regra.
 */
export function materialDeBioma(bioma: Bioma): string {
  if (bioma === 'oceano') return '~';
  if (bioma === 'montanha') return '^';
  return ',';
}
