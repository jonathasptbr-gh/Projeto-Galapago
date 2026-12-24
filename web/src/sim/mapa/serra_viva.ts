/**
 * LC2: a serra viva — o que cobre a serra baixa de fora da montanha (a célula
 * `montanha` do clima): capim, terra rala ou pedra à mostra, por uma regra só e
 * contínua. Leem daqui a cor do chão (`relevo_chunk`), a grama (`grama_chunk`),
 * a urze, o zimbro, as árvores tortas e as pedras (`pedras_serra`), e por isso
 * concordam.
 *
 * O lugar decide: o alto e a crista de frente para o vento são expostos e de
 * solo raso; a dobra do morro e a beira d'água seguram terra e umidade. A pedra
 * aflora em fiadas, onde as camadas da rocha chegam à superfície: todas
 * correm para o mesmo lado na serra inteira (`fiadaEm`).
 *
 * O rótulo do bioma, a temperatura e os bichos não mudam. Puro em
 * `(x, z, semente)`. Com a opção desligada ninguém a consulta.
 */
import { elevacao, mataDaUmidade, ruidoBordaH, ruidoBordaU, sal, serraDoClima, umidade } from './campo';
import { chaveDoMundo, pesoDaMontanha } from './montanha';
import { douradoDaCharneca, porteDaCharneca, zonasDaSerra } from './serra_nova';
import { distanciaDaAguaDoRelevo } from './relevo';
import { clamp01, hash2, ruidoValor, smoothstep } from './ruido';

/** A opção SERRA VIVA (⚙ › TESTES DA VERSÃO), desligada. Muda chão, grama e flora: quem a troca recarrega o jogo, e o Worker recebe o mesmo valor. */
export const SERRA_VIVA = {
  /** O botão dela. */
  viva: false,
  /** SERRA NOVA: degraus de rocha, urzal e capim dourado. Traz a base da serra viva. */
  nova: false,
  /** A serra coberta, por um botão ou pelo outro. */
  get ligada(): boolean { return this.viva || this.nova; },
  set ligada(on: boolean) { this.viva = on; },
};

export interface CoberturaSerra {
  /** 0..1: quanto o ponto é serra (a do clima, fora da montanha); com 0 os outros campos não valem. */
  peso: number;
  /** As três partes do chão (0..1, somam 1). */
  grama: number;
  terra: number;
  rocha: number;
  /** 0..1: exposto ao vento, de solo raso. */
  exposto: number;
  /** 0..1: a dobra e a beira d'água, de solo fundo. */
  umido: number;
}

export const serraVazia = (): CoberturaSerra => ({ peso: 0, grama: 1, terra: 0, rocha: 0, exposto: 0, umido: 0 });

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

/** Quanto falta de capim no lugar abrigado e no exposto (0..1), quanto a umidade devolve e quanto a fiada de pedra tira. */
const FALTA: readonly [number, number] = [0.2, 0.46];
const DA_UMIDADE = 0.12;
const DA_FIADA = 0.3;
const FRANJA = 0.24;
/** Inclinação (graus) em que o capim cede à rocha: a parede dos degraus do RELEVO NOVO. */
const ROCHA_GRAUS: readonly [number, number] = [34, 44];

/** Distância (u) entre duas fiadas, e quanto (u) e em que tamanho (u) elas ondulam. */
export const ENTRE_FIADAS = 12;
const ONDULA = 9;
const ONDULA_LADO = 44;
/** Meia largura (u) da faixa de solo raso em volta da fiada. */
const FAIXA: readonly [number, number] = [0.7, 2.6];

const S_VENTO = 59021;
const S_FIADA = 61007;
const S_MANCHA = 61031;

/** Para onde o vento de sempre sopra (rad), um por mundo: entorta as árvores do alto e seca a encosta de frente para ele. */
export function rumoDoVento(semente: number): number {
  return hash2(semente, 1, S_VENTO) * Math.PI * 2;
}

/** 0..1: quanto o ponto é serra pelo clima, fora da montanha. */
export function serraEm(x: number, z: number, semente: number): number {
  const serra = serraDoClima(elevacao(x, z, semente) + ruidoBordaH(x, z, semente));
  return serra > 0 ? serra * (1 - pesoDaMontanha(x, z, semente)) : 0;
}

/** Os nós da grade em volta (~20 u) em que se olha quanta serra ou montanha há, e a média em que a serra é uma ilha pequena no meio do vizinho e em que já é serra larga. */
const EM_VOLTA = [[5, 0], [4, 4], [0, 5], [-4, 4], [-5, 0], [-4, -4], [0, -5], [4, -4]] as const;
const LARGA: readonly [number, number] = [0.22, 0.48];
/** Quanto da exposição sobra na ilha: sem morro em volta, o vento quase não seca o chão dela. */
const NA_ILHA = 0.25;

/** Os nós da grade do lugar: exposição, umidade e o quanto (0..1) a serra é larga ali. */
const nos = new Map<number, readonly [number, number, number]>();
let mundoDosNos = Number.NaN;

function lugarNoNo(i: number, k: number, semente: number): readonly [number, number, number] {
  const mundo = chaveDoMundo(semente);
  if (mundo !== mundoDosNos || nos.size > 60_000) {
    nos.clear();
    mundoDosNos = mundo;
  }
  const chave = i * 1048576 + k;
  let v = nos.get(chave);
  if (!v) {
    const x = i * GRADE_DA_SERRA, z = k * GRADE_DA_SERRA, meio = elevacao(x, z, semente);
    const l = elevacao(x + DOBRA, z, semente), o = elevacao(x - DOBRA, z, semente), s = elevacao(x, z + DOBRA, semente), n = elevacao(x, z - DOBRA, semente);
    const dobra = Math.max(-1, Math.min(1, (((l + o + s + n) / 4 - meio) * SOBE) / DOBRA_CHEIA));
    const rumo = rumoDoVento(semente), sobe = (((l - o) * Math.cos(rumo) + (s - n) * Math.sin(rumo)) * SOBE) / (2 * DOBRA);
    const alta = smoothstep(ALTA[0], ALTA[1], meio);
    const molha = 1 - smoothstep(MOLHA[0], MOLHA[1], distanciaDaAguaDoRelevo(x, z, MOLHA[1], semente));
    const exposto = clamp01(0.24 + 0.46 * alta - 0.38 * dobra + 0.22 * Math.max(-1, Math.min(1, sobe / BARLAVENTO)) - 0.4 * molha);
    let volta = 0;
    for (const [a, b] of EM_VOLTA) volta += (serraNoNo(i + a, k + b, semente) + pesoDaMontanha((i + a) * GRADE_DA_SERRA, (k + b) * GRADE_DA_SERRA, semente)) / EM_VOLTA.length;
    const larga = smoothstep(LARGA[0], LARGA[1], volta);
    nos.set(chave, v = [exposto * (NA_ILHA + (1 - NA_ILHA) * larga), clamp01(Math.max(molha, 0.85 * dobra)), larga]);
  }
  return v;
}

/** `serraEm` nos nós da mesma grade. */
const serras = new Map<number, number>();
let mundoDasSerras = Number.NaN;

function serraNoNo(i: number, k: number, semente: number): number {
  const mundo = chaveDoMundo(semente);
  if (mundo !== mundoDasSerras || serras.size > 60_000) {
    serras.clear();
    mundoDasSerras = mundo;
  }
  const chave = i * 1048576 + k;
  let v = serras.get(chave);
  if (v === undefined) serras.set(chave, v = serraEm(i * GRADE_DA_SERRA, k * GRADE_DA_SERRA, semente));
  return v;
}

/** O valor no ponto entre os quatro nós de `GRADE_DA_SERRA` em volta. */
function entreNos(no: (i: number, k: number, semente: number) => number, x: number, z: number, semente: number): number {
  const u = x / GRADE_DA_SERRA, v = z / GRADE_DA_SERRA, i = Math.floor(u), k = Math.floor(v), fx = u - i, fz = v - k;
  return (no(i, k, semente) * (1 - fx) + no(i + 1, k, semente) * fx) * (1 - fz) + (no(i, k + 1, semente) * (1 - fx) + no(i + 1, k + 1, semente) * fx) * fz;
}
const expostoNoNo = (i: number, k: number, semente: number): number => lugarNoNo(i, k, semente)[0];
const umidoNoNo = (i: number, k: number, semente: number): number => lugarNoNo(i, k, semente)[1];
const largaNoNo = (i: number, k: number, semente: number): number => lugarNoNo(i, k, semente)[2];
/** 0..1: quanto o lugar é exposto, e quanto é úmido. */
export const expostoEm = (x: number, z: number, semente: number): number => entreNos(expostoNoNo, x, z, semente);
export const umidoEm = (x: number, z: number, semente: number): number => entreNos(umidoNoNo, x, z, semente);
/** `serraEm` pela grade, sem a borda fina: para o que se pergunta a cada fio de capim. */
export const serraPorCima = (x: number, z: number, semente: number): number => entreNos(serraNoNo, x, z, semente);

/** Para onde (rad) correm as camadas da rocha, uma direção por mundo. */
export function rumoDasFiadas(semente: number): number {
  // Na serra nova os degraus se atravessam ao vento, com `w` a crescer para sotavento.
  if (SERRA_VIVA.nova) return rumoDoVento(semente) - Math.PI / 2 + 0.5 * (hash2(semente, 2, S_FIADA) - 0.5);
  return hash2(semente, 2, S_FIADA) * Math.PI;
}

/** Quanto (u) a fiada foge da reta no ponto. */
function ondula(x: number, z: number, semente: number): number {
  return ONDULA * (ruidoValor(x / ONDULA_LADO, z / ONDULA_LADO, sal(S_FIADA + 1, semente)) - 0.5);
}

/** O ponto da fiada `k` a `t` u ao longo dela. */
export function pontoDaFiada(k: number, t: number, semente: number): { x: number; z: number } {
  const a = rumoDasFiadas(semente), c = Math.cos(a), s = Math.sin(a);
  let w = k * ENTRE_FIADAS;
  // A ondulação é lida onde a pedra cai: duas voltas bastam para acertar o lugar.
  for (let i = 0; i < 3; i++) w = k * ENTRE_FIADAS - ondula(t * c - w * s, t * s + w * c, semente);
  return { x: t * c - w * s, z: t * s + w * c };
}

/** As coordenadas da fiada no ponto: `t` ao longo dela e `w` através, em u, já sem a ondulação. */
export function naFiada(x: number, z: number, semente: number): { t: number; w: number } {
  const a = rumoDasFiadas(semente), c = Math.cos(a), s = Math.sin(a);
  return { t: x * c + z * s, w: z * c - x * s + ondula(x, z, semente) };
}

/** 0..1: quanto o ponto está na faixa de solo raso de uma fiada. */
export function fiadaEm(x: number, z: number, semente: number): number {
  const { w } = naFiada(x, z, semente);
  return 1 - smoothstep(FAIXA[0], FAIXA[1], Math.abs(w - Math.round(w / ENTRE_FIADAS) * ENTRE_FIADAS));
}

/** A cobertura no ponto, dada a inclinação (graus) do chão ali. Escreve em `saida`. */
export function coberturaDaSerra(x: number, z: number, semente: number, graus: number, saida: CoberturaSerra = serraVazia()): CoberturaSerra {
  saida.peso = serraEm(x, z, semente);
  if (saida.peso <= 0) {
    saida.grama = 1;
    saida.terra = saida.rocha = saida.exposto = saida.umido = 0;
    return saida;
  }
  const exposto = saida.exposto = expostoEm(x, z, semente), umido = saida.umido = umidoEm(x, z, semente);
  if (SERRA_VIVA.nova) {
    // O chão é todo vestido: só a parede é de rocha, e o pé do degrau tem um pouco de terra e pedrisco.
    const parede = smoothstep(ROCHA_GRAUS[0], ROCHA_GRAUS[1], graus), q = zonasDaSerra(x, z, semente), pe = 0.5 * q.abrigo * (1 - smoothstep(0.5, 1.5, q.d));
    saida.grama = (1 - parede) * (1 - pe);
    saida.rocha = parede + (1 - parede) * pe * 0.5;
    saida.terra = (1 - parede) * pe * 0.5;
    return saida;
  }
  const s = sal(S_MANCHA, semente);
  const fino = ruidoValor(x / 2.1, z / 2.1, s + 2), gx = 0.8 * x - 0.6 * z + 1.8 * (fino - 0.5), gz = 0.6 * x + 0.8 * z - 1.8 * (fino - 0.5);
  const largo = ruidoValor(gx / 19, gz / 19, s), medio = ruidoValor(gz / 6.7, gx / 6.7, s + 1);
  const lugar = smoothstep(0.2, 0.8, 0.4 * largo + 0.36 * medio + 0.24 * fino);
  const falta = FALTA[0] + (FALTA[1] - FALTA[0]) * exposto ** 1.3 - DA_UMIDADE * umido + DA_FIADA * exposto * fiadaEm(x, z, semente);
  const parede = smoothstep(ROCHA_GRAUS[0], ROCHA_GRAUS[1], graus);
  const grama = smoothstep(falta - FRANJA, falta + FRANJA, lugar) * (1 - parede), resto = 1 - grama;
  // O que sobra é rocha na parede e no solo raso do alto, e terra embaixo.
  const rocha = Math.max(parede, smoothstep(0.4, 0.85, exposto + 0.5 * (medio - 0.5)));
  saida.grama = grama;
  saida.rocha = resto * rocha;
  saida.terra = resto - saida.rocha;
  return saida;
}

/** A cobertura lendo a inclinação no chão desenhado. */
export function coberturaDaSerraEm(x: number, z: number, semente: number, chao: (x: number, z: number) => number, saida?: CoberturaSerra): CoberturaSerra {
  const g = Math.hypot(chao(x + 1, z) - chao(x - 1, z), chao(x, z + 1) - chao(x, z - 1)) / 2;
  return coberturaDaSerra(x, z, semente, (Math.atan(g) * 180) / Math.PI, saida);
}

/** Serra do clima em que a cobertura começa a valer para a grama e em que vale toda: abaixo, a célula é de outro bioma e a grama dela é a de sempre. */
const VALE: readonly [number, number] = [0.5, 0.74];
/** Cobertura de grama em que os fios começam e em que o tapete é cheio, e o ruído miúdo que parte a orla em tufos soltos. */
const TAPETE: readonly [number, number] = [0.08, 1];
const TUFO = 0.95;

/** 0..1: a grama da serra no ponto (1 fora dela). */
export function gramaNaSerra(x: number, z: number, semente: number, chao: (x: number, z: number) => number, c: CoberturaSerra): number {
  coberturaDaSerraEm(x, z, semente, chao, c);
  const vale = smoothstep(VALE[0], VALE[1], c.peso);
  if (SERRA_VIVA.nova) return 1 - vale * (1 - smoothstep(0.1, 0.55, c.grama));
  if (vale <= 0) return 1;
  const solto = TUFO * (ruidoValor(x / 1.3, z / 1.3, sal(S_MANCHA + 5, semente)) - 0.5) * smoothstep(0.02, 0.2, c.grama);
  return 1 - vale * (1 - smoothstep(TAPETE[0], TAPETE[1], c.grama + solto));
}

/** O que sobra da altura da grama no ponto mais exposto. */
const CURTA = 0.56;

/** Quanto da altura da grama sobra: curta no exposto, inteira na dobra e fora da serra. */
export function porteDaSerra(x: number, z: number, semente: number): number {
  if (SERRA_VIVA.nova) return porteDaCharneca(x, z, semente);
  const serra = serraPorCima(x, z, semente);
  return serra > 0 ? 1 - (1 - CURTA) * serra * smoothstep(0.1, 0.75, expostoEm(x, z, semente)) : 1;
}

/** 0..1: quanto o capim é seco e amarelo no ponto. */
export function secaDaSerra(x: number, z: number, semente: number): number {
  if (SERRA_VIVA.nova) return douradoDaCharneca(x, z, semente);
  const serra = serraPorCima(x, z, semente);
  return serra > 0 ? serra * smoothstep(0.15, 0.8, expostoEm(x, z, semente)) : 0;
}

/** As células de serra viram gramado na cópia que a grama e a máscara do chão leem; quem abre as falhas é a cobertura. */
export function celulasComCapimDaSerra(celulas: string[], origem: readonly [number, number], semente: number): string[] {
  if (!SERRA_VIVA.ligada || !celulas.some((l) => l.includes('^'))) return celulas;
  return celulas.map((linha, z) => (linha.includes('^')
    ? linha.replace(/\^/g, (_, x: number) => (pesoDaMontanha(origem[0] + x + 0.5, origem[1] + z + 0.5, semente) < 0.5 ? ',' : '^'))
    : linha));
}

/** 0..1: quanto a urze pega no ponto: o solo raso e seco do meio da encosta, nem a dobra úmida nem a rocha. */
export function urzeNaSerra(x: number, z: number, semente: number): number {
  if (SERRA_VIVA.nova) return smoothstep(0.3, 0.6, serraEm(x, z, semente)) * zonasDaSerra(x, z, semente).urze;
  const c = coberturaDaSerra(x, z, semente, 0);
  return smoothstep(0.12, 0.45, c.peso) * smoothstep(0.12, 0.38, c.exposto) * (1 - 0.6 * smoothstep(0.7, 1, c.exposto)) * (1 - smoothstep(0.45, 0.8, c.umido)) * (1 - 0.85 * smoothstep(0.35, 0.8, c.rocha));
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
  const daSerra = Math.max(doBioma, smoothstep(0.3, 0.5, serra) * BOSQUETE * miolo * lugar), larga = entreNos(largaNoNo, x, z, semente);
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
