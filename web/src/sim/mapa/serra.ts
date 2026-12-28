/**
 * A SERRA: o que cobre a serra baixa de fora da montanha (a célula `montanha`
 * do clima). O chão é todo vestido, e as zonas do vento (`zonas_serra`) dizem
 * de quê. Leem daqui a cor do chão (`relevo_chunk`), a grama (`grama_chunk`),
 * a urze, as árvores tortas e as pedras (`bancadas_serra`), e por isso
 * concordam.
 *
 * O lugar decide: o alto e a crista de frente para o vento são expostos e de
 * solo raso; a dobra do morro e a beira d'água seguram terra e umidade. A pedra
 * aflora em fiadas, onde as camadas da rocha chegam à superfície: todas
 * correm para o mesmo lado na serra inteira, atravessadas ao vento.
 *
 * O rótulo do bioma, a temperatura e o mapa são os do clima. Puro em
 * `(x, z, semente)`.
 */
import { altitudeDeBorda, elevacao, mataDaUmidade, ruidoBordaU, sal, serraDoClima, umidade } from './campo';
import { GradeMemo, NO_DA_SERRA } from './grade_memo';
import { pesoDaMontanha } from './montanha';
import { zonasDaSerra } from './zonas_serra';
import { distanciaDaAguaDoRelevo } from './relevo';
import { clamp01, hash2, ruidoValor, smoothstep } from './ruido';

export interface CoberturaSerra {
  /** 0..1: quanto o ponto é serra (a do clima, fora da montanha); com 0 os outros campos não valem. */
  peso: number;
  /** As três partes do chão (0..1, somam 1). */
  grama: number;
  terra: number;
  rocha: number;
}

export const serraVazia = (): CoberturaSerra => ({ peso: 0, grama: 1, terra: 0, rocha: 0 });

/** Altura (u) por unidade de elevação na serra. */
const SOBE = 15;
/** Passo (u) da grade do lugar (exposição e umidade), que muda devagar, e o alcance (u) da dobra. */
const GRADE_DA_SERRA = 4;
const DOBRA = 10;
/** Desnível (u) entre o ponto e a volta que já é dobra ou crista plena, e a subida (u por u) que já é encosta de frente para o vento. */
const DOBRA_CHEIA = 0.8;
const BARLAVENTO = 0.16;
/** Elevação em que a serra começa a ser alta e em que é o topo. */
const ALTA: readonly [number, number] = [0.56, 0.92];
/** Até onde (u) a água molha o chão em volta. */
const MOLHA: readonly [number, number] = [2.5, 12];
/** Inclinação (graus) em que o capim cede à rocha: a parede dos degraus do RELEVO NOVO. */
const ROCHA_GRAUS: readonly [number, number] = [34, 44];

/** Distância (u) entre duas fiadas, e quanto (u) e em que tamanho (u) elas ondulam. */
export const ENTRE_FIADAS = 12;
const ONDULA = 9;
const ONDULA_LADO = 44;

const S_VENTO = 59021;
const S_FIADA = 61007;
const S_MANCHA = 61031;

/** Para onde o vento de sempre sopra (rad), um por mundo: entorta as árvores do alto e seca a encosta de frente para ele. */
export function rumoDoVento(semente: number): number {
  return hash2(semente, 1, S_VENTO) * Math.PI * 2;
}

const nosDaSerra = new GradeMemo(NO_DA_SERRA, 1, (x, z, semente, saida, o) => { saida[o] = serraNoPonto(x, z, semente); });

/** 0..1: quanto o ponto é serra pelo clima, fora da montanha. */
export function serraEm(x: number, z: number, semente: number): number {
  const i = x / NO_DA_SERRA, k = z / NO_DA_SERRA;
  if (!Number.isInteger(i) || !Number.isInteger(k)) return serraNoPonto(x, z, semente);
  const o = nosDaSerra.no(i, k, semente);
  return nosDaSerra.dados[o];
}

function serraNoPonto(x: number, z: number, semente: number): number {
  const serra = serraDoClima(altitudeDeBorda(x, z, elevacao(x, z, semente), semente));
  return serra > 0 ? serra * (1 - pesoDaMontanha(x, z, semente)) : 0;
}

/** Os nós da grade em volta (~20 u) em que se olha quanta serra ou montanha há, e a média em que a serra é uma ilha pequena no meio do vizinho e em que já é serra larga. */
const EM_VOLTA = [[5, 0], [4, 4], [0, 5], [-4, 4], [-5, 0], [-4, -4], [0, -5], [4, -4]] as const;
const LARGA: readonly [number, number] = [0.22, 0.48];
/** Quanto da exposição sobra na ilha: sem morro em volta, o vento quase não seca o chão dela. */
const NA_ILHA = 0.25;

/** `serraEm` nos nós da grade do lugar. */
const serras = new GradeMemo(GRADE_DA_SERRA, 1, (x, z, semente, saida, o) => { saida[o] = serraEm(x, z, semente); });

/** Os nós do lugar: exposição, umidade e o quanto (0..1) a serra é larga ali. */
const lugares = new GradeMemo(GRADE_DA_SERRA, 3, (x, z, semente, saida, o) => {
  const meio = elevacao(x, z, semente), i = x / GRADE_DA_SERRA, k = z / GRADE_DA_SERRA;
  const l = elevacao(x + DOBRA, z, semente), e = elevacao(x - DOBRA, z, semente), s = elevacao(x, z + DOBRA, semente), n = elevacao(x, z - DOBRA, semente);
  const dobra = Math.max(-1, Math.min(1, (((l + e + s + n) / 4 - meio) * SOBE) / DOBRA_CHEIA));
  const rumo = rumoDoVento(semente), sobe = (((l - e) * Math.cos(rumo) + (s - n) * Math.sin(rumo)) * SOBE) / (2 * DOBRA);
  const alta = smoothstep(ALTA[0], ALTA[1], meio);
  const molha = 1 - smoothstep(MOLHA[0], MOLHA[1], distanciaDaAguaDoRelevo(x, z, MOLHA[1], semente));
  const exposto = clamp01(0.24 + 0.46 * alta - 0.38 * dobra + 0.22 * Math.max(-1, Math.min(1, sobe / BARLAVENTO)) - 0.4 * molha);
  let volta = 0;
  for (const [a, b] of EM_VOLTA) {
    const q = serras.no(i + a, k + b, semente);
    volta += (serras.dados[q] + pesoDaMontanha((i + a) * GRADE_DA_SERRA, (k + b) * GRADE_DA_SERRA, semente)) / EM_VOLTA.length;
  }
  const larga = smoothstep(LARGA[0], LARGA[1], volta);
  saida[o] = exposto * (NA_ILHA + (1 - NA_ILHA) * larga);
  saida[o + 1] = clamp01(Math.max(molha, 0.85 * dobra));
  saida[o + 2] = larga;
});

/** 0..1: quanto o lugar é exposto, e quanto é úmido. */
export const expostoEm = (x: number, z: number, semente: number): number => lugares.entre(0, x, z, semente);
export const umidoEm = (x: number, z: number, semente: number): number => lugares.entre(1, x, z, semente);
/** `serraEm` pela grade, sem a borda fina: para o que se pergunta a cada fio de capim. */
export const serraPorCima = (x: number, z: number, semente: number): number => serras.entre(0, x, z, semente);

let doRumo = Number.NaN, rumo = 0, cosRumo = 1, senRumo = 0;
/** Para onde (rad) correm as camadas da rocha, uma direção por mundo: atravessadas ao vento, com `w` a crescer para sotavento. */
export function rumoDasFiadas(semente: number): number {
  if (semente !== doRumo) {
    rumo = rumoDoVento(semente) - Math.PI / 2 + 0.5 * (hash2(semente, 2, S_FIADA) - 0.5);
    cosRumo = Math.cos(rumo);
    senRumo = Math.sin(rumo);
    doRumo = semente;
  }
  return rumo;
}

/** Quanto (u) a fiada foge da reta no ponto. */
function ondula(x: number, z: number, semente: number): number {
  return ONDULA * (ruidoValor(x / ONDULA_LADO, z / ONDULA_LADO, sal(S_FIADA + 1, semente)) - 0.5);
}

/** O ponto da fiada `k` a `t` u ao longo dela. */
export function pontoDaFiada(k: number, t: number, semente: number): { x: number; z: number } {
  rumoDasFiadas(semente);
  const c = cosRumo, s = senRumo;
  let w = k * ENTRE_FIADAS;
  // A ondulação é lida onde a pedra cai: duas voltas bastam para acertar o lugar.
  for (let i = 0; i < 3; i++) w = k * ENTRE_FIADAS - ondula(t * c - w * s, t * s + w * c, semente);
  return { x: t * c - w * s, z: t * s + w * c };
}

/** As coordenadas da fiada no ponto: `t` ao longo dela e `w` através, em u, já sem a ondulação. */
export function naFiada(x: number, z: number, semente: number): { t: number; w: number } {
  rumoDasFiadas(semente);
  return { t: x * cosRumo + z * senRumo, w: z * cosRumo - x * senRumo + ondula(x, z, semente) };
}

/** A cobertura no ponto, dada a inclinação (graus) do chão ali. Escreve em `saida`. */
export function coberturaDaSerra(x: number, z: number, semente: number, graus: number, saida: CoberturaSerra = serraVazia()): CoberturaSerra {
  return cobrir(x, z, semente, serraEm(x, z, semente), graus, saida);
}

function cobrir(x: number, z: number, semente: number, peso: number, graus: number, saida: CoberturaSerra): CoberturaSerra {
  saida.peso = peso;
  if (peso <= 0) {
    saida.grama = 1;
    saida.terra = saida.rocha = 0;
    return saida;
  }
  // O chão é todo vestido: só a parede é de rocha, e o pé do degrau tem um pouco de terra e pedrisco.
  const parede = smoothstep(ROCHA_GRAUS[0], ROCHA_GRAUS[1], graus), q = zonasDaSerra(x, z, semente), pe = 0.5 * q.abrigo * (1 - smoothstep(0.5, 1.5, q.d));
  saida.grama = (1 - parede) * (1 - pe);
  saida.rocha = parede + (1 - parede) * pe * 0.5;
  saida.terra = (1 - parede) * pe * 0.5;
  return saida;
}

/** A cobertura lendo a inclinação no chão desenhado; fora da serra o chão não é lido. */
export function coberturaDaSerraEm(x: number, z: number, semente: number, chao: (x: number, z: number) => number, saida: CoberturaSerra = serraVazia()): CoberturaSerra {
  const peso = serraEm(x, z, semente);
  if (peso <= 0) return cobrir(x, z, semente, peso, 0, saida);
  const g = Math.hypot(chao(x + 1, z) - chao(x - 1, z), chao(x, z + 1) - chao(x, z - 1)) / 2;
  return cobrir(x, z, semente, peso, (Math.atan(g) * 180) / Math.PI, saida);
}

/** Serra do clima em que a cobertura começa a valer para a grama e em que vale toda: abaixo, a célula é de outro bioma e a grama dela é a de sempre. */
const VALE: readonly [number, number] = [0.5, 0.74];

/** 0..1: a grama da serra no ponto (1 fora dela). */
export function gramaNaSerra(x: number, z: number, semente: number, chao: (x: number, z: number) => number, c: CoberturaSerra): number {
  coberturaDaSerraEm(x, z, semente, chao, c);
  return 1 - smoothstep(VALE[0], VALE[1], c.peso) * (1 - smoothstep(0.1, 0.55, c.grama));
}

/** As células de serra viram gramado na cópia que a grama e a máscara do chão leem; quem abre as falhas é a cobertura. */
export function celulasComCapimDaSerra(celulas: string[], origem: readonly [number, number], semente: number): string[] {
  if (!celulas.some((l) => l.includes('^'))) return celulas;
  return celulas.map((linha, z) => (linha.includes('^')
    ? linha.replace(/\^/g, (_, x: number) => (pesoDaMontanha(origem[0] + x + 0.5, origem[1] + z + 0.5, semente) < 0.5 ? ',' : '^'))
    : linha));
}

/** 0..1: quanto a urze pega no ponto. */
export function urzeNaSerra(x: number, z: number, semente: number): number {
  const serra = smoothstep(0.3, 0.6, serraEm(x, z, semente));
  return serra > 0 ? serra * zonasDaSerra(x, z, semente).urze : 0;
}

/** Tamanho (u) do bosquete e a chance de árvore por célula no miolo dele, na escala da mata (0,22 na floresta). */
const BOSQUETE_LADO = 15;
const BOSQUETE = 0.2;
/** A mesma chance no campo e na mata (`DENSIDADE_ARVORE`), para a ilha pequena de serra continuar o vizinho. */
const NO_VIZINHO: readonly [number, number] = [0.035, 0.22];

/** A chance de árvore da serra: nas dobras, e mais rala morro acima. Na serra larga nunca é menor que a do bioma; na ilha pequena é a do vizinho. */
export function arvoreNaSerra(doBioma: number, x: number, z: number, semente: number): number {
  const serra = serraEm(x, z, semente);
  if (serra <= 0.3) return doBioma;
  const s = sal(S_MANCHA + 11, semente);
  const miolo = smoothstep(0.42, 0.66, 0.7 * ruidoValor(x / BOSQUETE_LADO, z / BOSQUETE_LADO, s) + 0.3 * ruidoValor(x / 5, z / 5, s + 1));
  // Junto da mata e do campo a serra ainda tem árvore; daí para cima, só no abrigo.
  const lugar = Math.max(0.75 * (1 - smoothstep(0.55, 0.98, serra)), umidoEm(x, z, semente)) * (1 - smoothstep(0.35, 0.65, expostoEm(x, z, semente)));
  const daSerra = Math.max(doBioma, smoothstep(0.3, 0.5, serra) * BOSQUETE * miolo * lugar), larga = lugares.entre(2, x, z, semente);
  if (larga >= 1) return daSerra;
  // Na ilha pequena vale o vizinho que a umidade dá ali: a mata sobe por cima dela, o campo segue aberto.
  const mata = mataDaUmidade(umidade(x, z, elevacao(x, z, semente), semente) + ruidoBordaU(x, z, semente));
  return daSerra * larga + (NO_VIZINHO[0] + (NO_VIZINHO[1] - NO_VIZINHO[0]) * mata) * (1 - larga);
}

/** 0..1: quanto o vento dobra e encolhe a árvore ali. */
export function ventoNaArvore(x: number, z: number, semente: number): number {
  const serra = serraEm(x, z, semente);
  return serra > 0 ? smoothstep(0.35, 0.8, serra) * (0.4 + 0.6 * smoothstep(0.1, 0.5, expostoEm(x, z, semente))) : 0;
}
