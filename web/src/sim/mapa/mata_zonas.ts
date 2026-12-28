/**
 * MATA EM ZONAS (LC5): bosque, borda e clareira no lugar do sorteio por igual.
 * Uma regra manda em tudo: quanta LUZ chega ao chão e quanta UMIDADE ele guarda.
 *
 * A mata tem uma grade larga de nós. Em cada nó há uma clareira torta com um
 * motivo (árvore velha, tronco caído ou pedra) ou só um cruzamento, e as trilhas
 * de bicho ligam os vizinhos. Da clareira para dentro a luz cai: borda (planta
 * baixa, moita, arvoreta e fruteira) e bosque (copa fechada e planta de sombra).
 * Cada nó tem as suas espécies donas, então cada bosque tem a sua cara.
 *
 * Na floresta longa (`florestaLonga`, em `campo`) as clareiras são raras e pequenas, a copa fecha, e cada
 * trecho é de uma mata (`MATAS`), com dona, luz e chão próprios.
 *
 * Puro em `(x, z, semente)`. Fora da mata e na montanha o peso é 0 e nada muda.
 */
import { climaEm } from './beira_plantas';
import { elevacao, florestaLonga, sal } from './campo';
import type { EspecieF1 } from './flora_f1';
import { chaveDoMundo, pesoDaMontanha } from './montanha';
import { aguaComBordaEm, turbidezDoRelevo } from './relevo';
import { clamp, distAoSegmento } from '../rng';
import { hash2, ruidoValor, smoothstep } from './ruido';
import type { Especie } from './vegetacao';

/** As zonas, fixas em todo mundo. */
export const MATA_ZONAS = {
  /** @soTeste os testes desligam-nas para comparar com a mata do sorteio por igual. */
  ligada: true,
};

/** Lado da célula da grade dos nós (u). */
export const ENTRE_NOS = 23;
/** Quanto da célula o nó pode andar, e o giro da grade (rad): nada alinhado aos eixos do mundo. */
const SOLTO = 0.7;
const COS = Math.cos(0.55), SEN = Math.sin(0.55);
/** Chance de o nó ser clareira, e o raio dela (u). */
const CHANCE_CLAREIRA = 0.7;
const RAIO: readonly [number, number] = [3.8, 6];
/** Largura (u) da borda, da relva ao bosque. */
const BORDA = 4.6;
/** Na floresta longa: a chance de clareira, o tamanho dela e a largura da borda, × os de fora. */
const NA_LONGA = { clareira: 0.24, raio: 0.72, borda: 0.5 };
/** Chance de a trilha ligar dois nós vizinhos, e a meia largura dela (u). */
const CHANCE_TRILHA = 0.75;
const TRILHA: readonly [number, number] = [0.55, 1.35];
/** Quanto (u) a beira da clareira e a trilha entortam, na curva larga e no recorte miúdo. */
const TORCE: readonly [number, number] = [7, 1.5];
/** Clima de mata em que as zonas começam e em que valem inteiras; e onde acaba a luz que entra pelo lado do campo. */
const MATA: readonly [number, number] = [0.45, 0.62];
const ORLA: readonly [number, number] = [0.5, 0.76];

/** Até onde (u) um nó pesa na luz e na umidade que a mata dá ao chão. */
const ALCANCE_DO_NO = 1.25 * ENTRE_NOS;

const S_NO = 67003;
const S_TORCE = 67021;
const S_UMIDO = 67033;
const S_ARVORE = 67043;
const S_PISADA = 67061;
const S_MATA = 67073;

export type Motivo = 'velha' | 'tronco' | 'pedra';
type EspecieDaMata = Especie | EspecieF1;
export interface No { x: number; z: number; /** 0: só o cruzamento das trilhas. */ raio: number; motivo: Motivo; dona: EspecieDaMata; companheira: EspecieDaMata; fruteira: EspecieDaMata; giro: number; /** A trilha até o nó seguinte da linha e o da coluna existe? */ trilhas: readonly [boolean, boolean]; /** 0..1: quanto o nó é da floresta longa, e a mata dele nela. */ longa: number; mata: Mata }

/** As donas do bosque e quanto cada uma sai; a companheira é a da mesma linha. As que dão fruto saem mais: a mata não perde comida. */
const DONAS: ReadonlyArray<readonly [EspecieDaMata, EspecieDaMata, number]> = [
  ['carvalho', 'tilia', 0.42], ['castanheiro', 'carvalho', 0.28], ['betula', 'carvalho', 0.13], ['tilia', 'castanheiro', 0.12], ['mata', 'carvalho', 0.05],
];

/** Uma mata da floresta longa: quem manda nela, quem a acompanha (e em que fatia das quadras), e o chão que ela faz. */
export interface Mata {
  nome: 'carvalhal' | 'castanhal' | 'betulal' | 'salgueiral' | 'encosta';
  dona: EspecieDaMata;
  companheira: EspecieDaMata;
  /** A fatia das quadras com companheira, e quanto dela é companheira. */
  mistura: readonly [number, number];
  /** A fatia das quadras com companheira em que ela é a macieira: comida no outono, onde nem a dona nem a companheira dão. */
  fruteiras: number;
  /** Quantas vezes a chance de árvore: a copa leve pede mais troncos, a larga menos. */
  arvores: number;
  /** As faixas de porte no miolo, da muda à anciã. */
  portes: readonly number[];
  /** 0..1: a luz que a copa deixa passar, sem abrir clareira. */
  filtra: number;
  /** Quanto o chão é mais úmido (+) ou mais seco (−) que o da mata comum. */
  umido: number;
  /** Quantas vezes a moita de fruta nasce. */
  moitas: number;
}
/** Faixas de porte: no bosque, da muda à anciã; na borda, só as baixas, que descem até a moita. */
const PORTE_BOSQUE = [0.17, 0.17, 0.24, 0.25, 0.17] as const;
const PORTE_BORDA = [0.4, 0.42, 0.18, 0, 0] as const;
/** A mistura (`Mata`) fora da floresta longa. */
const DO_BOSQUE = [0.3, 0.5] as const;
/** O salgueiro é a copa mais cara: poucos e largos enchem a tela com menos folha que muitos e miúdos, e a companheira vem em toda quadra para eles não se amontoarem. */
const PORTE_SALGUEIRAL = [0.05, 0.12, 0.38, 0.45, 0] as const;

const MATAS: Readonly<Record<Mata['nome'], Mata>> = {
  carvalhal: { nome: 'carvalhal', dona: 'carvalho', companheira: 'tilia', mistura: [0.45, 0.5], fruteiras: 0, arvores: 1.2, portes: PORTE_BOSQUE, filtra: 0, umido: 0, moitas: 1 },
  castanhal: { nome: 'castanhal', dona: 'castanheiro', companheira: 'carvalho', mistura: [0.45, 0.5], fruteiras: 0, arvores: 1.2, portes: PORTE_BOSQUE, filtra: 0, umido: -0.5, moitas: 1.4 },
  betulal: { nome: 'betulal', dona: 'betula', companheira: 'carvalho', mistura: [1, 0.36], fruteiras: 0, arvores: 1.45, portes: PORTE_BOSQUE, filtra: 0.36, umido: -0.25, moitas: 3 },
  salgueiral: { nome: 'salgueiral', dona: 'salgueiro', companheira: 'arvoreta', mistura: [1, 0.5], fruteiras: 0.7, arvores: 1, portes: PORTE_SALGUEIRAL, filtra: 0.12, umido: 0.7, moitas: 3.4 },
  encosta: { nome: 'encosta', dona: 'conifera', companheira: 'betula', mistura: [1, 0.42], fruteiras: 0.65, arvores: 1.3, portes: PORTE_BOSQUE, filtra: 0.06, umido: -0.35, moitas: 2.4 },
};
/** Lado (u) da célula de uma mata, e quanto (u) a divisa entre duas entorta. */
const LADO_DA_MATA = 150;
const DIVISA = 46;
/** Altitude do campo até onde o fundo do vale é salgueiral, e de onde o alto é mata de encosta. */
const FUNDO_DO_VALE = 0.2;
const ALTO_DO_MORRO = 0.53;

/** A mata da floresta longa no ponto: a do alto e a do fundo do vale seguem o relevo; as outras vêm em manchas. */
export function mataDaFloresta(x: number, z: number, semente: number): Mata {
  const s = sal(S_MATA, semente), h = elevacao(x, z, semente) + 0.05 * (ruidoValor(x / 34, z / 34, s + 5) - 0.5);
  if (h > ALTO_DO_MORRO) return MATAS.encosta;
  const px = x + DIVISA * (ruidoValor(x / 60, z / 60, s + 1) - 0.5), pz = z + DIVISA * (ruidoValor(x / 60, z / 60, s + 2) - 0.5);
  const i = Math.floor(px / LADO_DA_MATA), k = Math.floor(pz / LADO_DA_MATA);
  let u = Infinity, a = 0, b = 0;
  for (let q = k - 1; q <= k + 1; q++) for (let p = i - 1; p <= i + 1; p++) {
    const d = Math.hypot(px - (p + 0.15 + 0.7 * hash2(p, q, s + 3)) * LADO_DA_MATA, pz - (q + 0.15 + 0.7 * hash2(p, q, s + 4)) * LADO_DA_MATA);
    if (d < u) { u = d; a = p; b = q; }
  }
  const sorte = hash2(a, b, s);
  if (h < FUNDO_DO_VALE && sorte < 0.6) return MATAS.salgueiral;
  return sorte < 0.32 ? MATAS.betulal : sorte < 0.72 ? MATAS.carvalhal : MATAS.castanhal;
}

/** A mata de que as árvores em volta do ponto são: a do nó mais perto, ou `null` fora da floresta longa. */
export function mataEm(x: number, z: number, semente: number): Mata['nome'] | null {
  const q = zonaEm(x, z, semente);
  return q.no && q.no.longa > 0.5 ? q.no.mata.nome : null;
}

const nos = new Map<number, No>();
let mundoDosNos = Number.NaN;

/** O nó da célula `(i, k)` da grade. */
export function noDaCelula(i: number, k: number, semente: number): No {
  const mundo = chaveDoMundo(semente);
  if (mundo !== mundoDosNos || nos.size > 4096) { nos.clear(); mundoDosNos = mundo; }
  const chave = i * 1048576 + k, pronto = nos.get(chave);
  if (pronto) return pronto;
  const s = sal(S_NO, semente), h = (q: number): number => hash2(i, k, s + q), m = h(4);
  // Os nós vizinhos, de dois em dois, têm as mesmas espécies: o bosque tem tamanho, e a tela desenha poucas.
  const doGrupo = (q: number): number => hash2(i >> 1, k >> 1, s + q);
  let u = doGrupo(5);
  const daMancha = DONAS.find(([, , p]) => (u -= p) < 0) ?? DONAS[0];
  const a = (i + 0.5 + (h(0) - 0.5) * SOLTO) * ENTRE_NOS, b = (k + 0.5 + (h(1) - 0.5) * SOLTO) * ENTRE_NOS;
  const x = a * COS - b * SEN, z = a * SEN + b * COS, longa = florestaLonga(x, z, semente), mata = longa > 0 ? mataDaFloresta(x, z, semente) : MATAS.carvalhal, naLonga = longa > 0.5;
  const no: No = {
    x, z, longa, mata,
    raio: h(2) < CHANCE_CLAREIRA * mistura(longa, NA_LONGA.clareira) ? (RAIO[0] + (RAIO[1] - RAIO[0]) * h(3)) * mistura(longa, NA_LONGA.raio) : 0,
    motivo: m < 0.4 ? 'velha' : m < 0.7 ? 'tronco' : 'pedra', dona: naLonga ? mata.dona : daMancha[0], companheira: naLonga ? mata.companheira : daMancha[1], fruteira: doGrupo(6) < 0.55 ? 'macieira' : 'cerejeira', giro: h(7) * Math.PI * 2,
    trilhas: [h(10) < CHANCE_TRILHA, h(11) < CHANCE_TRILHA],
  };
  nos.set(chave, no);
  return no;
}

function mistura(peso: number, f: number): number { return 1 + peso * (f - 1); }

/** A célula da grade girada em que o ponto cai. */
const celulaDoNo = (x: number, z: number): [number, number] => [Math.floor((x * COS + z * SEN) / ENTRE_NOS), Math.floor((z * COS - x * SEN) / ENTRE_NOS)];

export interface Zona {
  /** 0..1: quanto o ponto é mata; a 0, nada muda. */
  peso: number;
  /** 0 no fundo do bosque, 1 no aberto. */
  luz: number;
  /** A luz sem a da trilha: a que dá a cor do chão. */
  ceu: number;
  /** 0..1: quanto é da floresta longa. */
  longa: number;
  /** 0..1: quanto é do miolo de uma clareira. */
  clareira: number;
  /** 0..1: quanto é trilha de bicho. */
  trilha: number;
  /** 0..1: quanto é o miolo pisado dela, que tem a mesma largura onde a torção do ruído a alarga. */
  pisada: number;
  /** A luz que a copa da floresta longa deixa passar e o quanto ela umedece o chão (`Mata`), misturados entre os nós em volta. */
  filtra: number;
  umido: number;
  /** O nó mais perto, que dá as espécies do bosque. */
  no: No | null;
}
export const FORA_DA_MATA: Zona = { peso: 0, luz: 1, ceu: 1, longa: 0, clareira: 0, trilha: 0, pisada: 0, filtra: 0, umido: 0, no: null };

/** O último ponto lido: cada célula pergunta por ele uma vez para cada planta. */
const ultimo = { x: Number.NaN, z: Number.NaN, mundo: Number.NaN, zona: FORA_DA_MATA };
/** A zona do ponto. */
export function zonaEm(x: number, z: number, semente: number): Zona {
  if (!MATA_ZONAS.ligada || !Number.isFinite(semente)) return FORA_DA_MATA;
  const mundo = chaveDoMundo(semente);
  if (ultimo.x === x && ultimo.z === z && ultimo.mundo === mundo) return ultimo.zona;
  Object.assign(ultimo, { x, z, mundo, zona: lerZona(x, z, semente) });
  return ultimo.zona;
}

function lerZona(x: number, z: number, semente: number): Zona {
  const monte = pesoDaMontanha(x, z, semente);
  if (monte >= 0.3) return FORA_DA_MATA;
  const { mata } = climaEm(x, z, semente), peso = smoothstep(MATA[0], MATA[1], mata) * (1 - smoothstep(0, 0.3, monte));
  if (peso <= 0) return FORA_DA_MATA;
  const s = sal(S_TORCE, semente), torto = (q: number, dx = 0, dz = 0): number =>
    TORCE[0] * (ruidoValor((x + dx) / 6.5, (z + dz) / 6.5, s + q) - 0.5) + TORCE[1] * (ruidoValor((x + dx) / 1.9, (z + dz) / 1.9, s + q + 1) - 0.5);
  const px = x + torto(0), pz = z + torto(2), [i, k] = celulaDoNo(px, pz);
  let clareira = 0, aberto = 0, trilha = Infinity, perto = Infinity, no: No | null = null, filtra = 0, umido = 0, soma = 1e-6;
  /** A direção (unitária) através da trilha mais perto. */
  let ax = 0, az = 0;
  const ligar = (n: No, o: No): void => {
    const d = distAoSegmento(px, pz, n.x, n.z, o.x, o.z);
    if (d >= trilha) return;
    const l = Math.hypot(o.x - n.x, o.z - n.z);
    trilha = d; ax = (n.z - o.z) / l; az = (o.x - n.x) / l;
  };
  for (let b = k - 1; b <= k + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
    const n = noDaCelula(a, b, semente), d = Math.hypot(px - n.x, pz - n.z);
    if (d < perto) { perto = d; no = n; }
    if (d < ALCANCE_DO_NO) {
      const w = (1 - (d / ALCANCE_DO_NO) ** 2) ** 2;
      soma += w; filtra += w * n.longa * n.mata.filtra; umido += w * n.longa * n.mata.umido;
    }
    if (n.raio > 0) {
      clareira = Math.max(clareira, 1 - smoothstep(n.raio - 1.2, n.raio + 0.4, d));
      aberto = Math.max(aberto, 1 - smoothstep(n.raio - 1, n.raio + BORDA * mistura(n.longa, NA_LONGA.borda), d));
    }
    if (a <= i && n.trilhas[0]) ligar(n, noDaCelula(a + 1, b, semente));
    if (b <= k && n.trilhas[1]) ligar(n, noDaCelula(a, b + 1, semente));
  }
  const caminho = (1 - smoothstep(TRILHA[0], TRILHA[1], trilha)) * (1 - clareira);
  let pisada = 0;
  if (caminho > 0) {
    // Quanto a distância à trilha muda por unidade andada: abaixo de 1, o ruído a esticou.
    const e = 0.4, atraves = (q: number, w: number): number => (x + q + torto(0, q, w)) * ax + (z + w + torto(2, q, w)) * az, aqui = px * ax + pz * az;
    const muda = Math.hypot(atraves(e, 0) - aqui, atraves(0, e) - aqui) / e;
    pisada = (1 - smoothstep(TRILHA[0], TRILHA[1], trilha / clamp(muda, 0.05, 1))) * (1 - clareira);
  }
  filtra /= soma; umido /= soma;
  const luz = Math.max(aberto, 0.55 * (1 - smoothstep(ORLA[0], ORLA[1], mata))), ceu = Math.max(luz, filtra);
  return { peso, longa: florestaLonga(x, z, semente), clareira, trilha: caminho, pisada, filtra, umido, no, ceu, luz: Math.max(luz, 0.25 * caminho) };
}

/** Quantas vezes a chance de árvore do bioma vale na zona: nenhuma na relva e na trilha, mais no resto. Fora da floresta longa, a média da mata fica em 1. */
const NO_BOSQUE = 1.18;
/** O maior que `arvoresNaZona` devolve. */
export const MAIS_ARVORE = NO_BOSQUE * Math.max(...Object.values(MATAS).map((m) => m.arvores));
export function arvoresNaZona(q: Zona): number {
  if (q.peso <= 0) return 1;
  return mistura(q.peso, q.clareira > 0.1 || q.trilha > 0.4 ? 0 : NO_BOSQUE * mistura(q.longa, q.no?.mata.arvores ?? 1));
}

/** A luz (0..1) a partir da qual a árvore é das que gostam de sol: as pequenas. */
const DA_BORDA = 0.14;
/** A espécie e os portes da árvore da célula, ou `null` onde valem os do bioma. */
export function arvoreDaZona(q: Zona, wx: number, wz: number, semente: number): { especie: EspecieDaMata; portes: readonly number[] } | null {
  if (!q.no) return null;
  const s = sal(S_ARVORE, semente), u = hash2(wx, wz, s + 1), quadra = hash2(Math.floor(wx / 16), Math.floor(wz / 16), s + 2);
  if (hash2(wx, wz, s) >= q.peso) return null;
  // Quem acompanha a dona vem em quadras do tamanho do chunk: a mata mistura, e cada chunk desenha poucas espécies.
  if (q.luz > DA_BORDA) return { especie: quadra < 0.9 ? q.no.fruteira : 'arvoreta', portes: PORTE_BORDA };
  const daLonga = q.no.longa > 0.5, [fatia, junto] = daLonga ? q.no.mata.mistura : DO_BOSQUE;
  const companheira = daLonga && quadra < fatia * q.no.mata.fruteiras ? 'macieira' : q.no.companheira;
  // Repartida: das quatro partes de um quadro de 8×8, a companheira leva sempre as mesmas tantas, e a dona cara não se amontoa.
  let parte = 0;
  if (daLonga) {
    const qx = Math.floor(wx / 4) & 1, qz = Math.floor(wz / 4) & 1, h = Math.floor(16 * hash2(Math.floor(wx / 8), Math.floor(wz / 8), s + 3));
    parte = (((h & 1 ? qx + 2 * qz : qz + 2 * qx) * (h & 2 ? 3 : 1)) & 3) ^ (h >> 2);
  }
  return { especie: quadra < fatia && (daLonga ? (parte + u) / 4 : u) < junto ? companheira : q.no.dona, portes: daLonga ? q.no.mata.portes : PORTE_BOSQUE };
}

/** O chão molhado em volta do rio, do córrego ou do lago (`pantano`, mas sem a água turva dele) é mata: a floresta longa chega à margem, que tem as árvores dela. */
export function molhadoDeMata(x: number, z: number, semente: number): boolean {
  const q = zonaEm(x, z, semente);
  return q.longa * q.peso > 0.5 && turbidezDoRelevo(x, z, semente) < PANTANO_DE_VERDADE;
}
/** O bioma para o que nasce e vive no ponto: `floresta` no chão molhado que é mata, ou o próprio. */
export function biomaDaMata<B extends string>(bioma: B, x: number, z: number, semente: number): B | 'floresta' {
  return bioma === 'pantano' && molhadoDeMata(x, z, semente) ? 'floresta' : bioma;
}
/** A turbidez a partir da qual o chão é do pântano, que continua aberto. */
const PANTANO_DE_VERDADE = 0.05;

/** A sombra que as plantas do chão leem, no lugar da do clima. */
export const sombraNaZona = (sombra: number, x: number, z: number, semente: number): number => {
  const q = zonaEm(x, z, semente);
  return sombra * (1 - q.peso * smoothstep(0.1, 0.7, Math.max(q.luz, q.filtra)));
};

/** 0..1: quanto o chão da sombra é úmido, em manchas largas; a mata do lugar as alarga ou estreita. */
const umidoNoBosque = (q: Zona, x: number, z: number, semente: number): number => smoothstep(0.4, 0.62, ruidoValor(x / 7, z / 7, sal(S_UMIDO, semente)) + 0.3 * q.umido);

export type PlantaDoChao = 'samambaia' | 'sub_bosque' | 'moita' | 'galho' | 'miuda';
/** Quantas vezes a chance da planta vale no ponto: cada uma tem o seu lugar na escada da luz. */
export function chaoDaZona(planta: PlantaDoChao, x: number, z: number, semente: number): number {
  const q = zonaEm(x, z, semente);
  if (q.peso <= 0) return 1;
  if (q.trilha > 0.4) return 1 - q.peso;
  const sombra = 1 - smoothstep(0.1, 0.45, q.luz), borda = smoothstep(0.15, 0.4, q.luz) * (1 - q.clareira);
  const f = planta === 'samambaia' ? 4.2 * sombra * umidoNoBosque(q, x, z, semente)
    : planta === 'sub_bosque' ? 1.5 * sombra * (1 - 0.6 * umidoNoBosque(q, x, z, semente))
      : planta === 'galho' ? 1.4 * sombra
        : planta === 'miuda' ? 0.7 + 0.6 * borda
          : (1.2 + 1.35 * borda - 1.1 * q.clareira) * mistura(q.longa, q.no?.mata.moitas ?? 1);
  return mistura(q.peso, f);
}

/** Quantas vezes a chance de touceira de esconder vale no ponto; acima de 1, a touceira é das cheias. */
export function moitasNaZona(x: number, z: number, semente: number): number {
  const q = zonaEm(x, z, semente);
  if (q.peso <= 0) return 1;
  return mistura(q.peso, q.clareira > 0.5 ? 0 : 1.1 + 0.3 * smoothstep(0.06, 0.25, q.luz));
}
/** A moita não fecha a trilha nem o miolo da clareira. */
export const semMoita = (x: number, z: number, semente: number): boolean => {
  const q = zonaEm(x, z, semente);
  return (q.peso > 0.5 && (q.trilha > 0.3 || q.clareira > 0.75)) || trilhaLimpa(x, z, semente);
};

/** Nó da grade da grama (u), o mesmo dos vértices do chão: o porte, o tom, a flor e a terra da trilha se leem por cima dela. */
const GRADE = 0.5;
type Capim = readonly [porte: number, tom: number, flor: number, terra: number];
const nosDoCapim = new Map<number, Capim>();
let mundoDoCapim = Number.NaN;
const NEUTRO: Capim = [1, 0, 1, 0];
/** Os quatro nós da última leitura. */
const quatro = { i: Number.NaN, k: Number.NaN, mundo: Number.NaN, a: NEUTRO, b: NEUTRO, c: NEUTRO, d: NEUTRO };

/** O tom do capim no fundo do bosque (`grama_view`), sempre verde: a sombra seca e a úmida, mais funda. */
const SOMBRA_SECA = -1.3;
const SOMBRA_UMIDA = -1.8;

function capimNoPonto(x: number, z: number, semente: number): Capim {
  const q = zonaEm(x, z, semente);
  if (q.peso <= 0) return NEUTRO;
  const borda = smoothstep(0.1, 0.35, q.luz) * (1 - q.clareira);
  // O capim cresce alto na beira da clareira e na da trilha, em tufos, e é baixo na sombra.
  const s = sal(S_PISADA, semente), beira = smoothstep(0.6, 0.8, q.ceu) * (1 - smoothstep(0.6, 1, q.clareira)) * smoothstep(0.35, 0.6, ruidoValor(x / 2.6, z / 2.6, s));
  // A trilha é terra batida; some no capim e reaparece adiante. Rente à água quem manda é a margem.
  const solta = q.pisada * smoothstep(0.22, 0.36, ruidoValor(x / 6, z / 6, s + 1));
  const terra = solta > 0 ? solta * smoothstep(0.4, 1.6, -aguaComBordaEm(x, z, semente).borda) : 0;
  const naBeira = smoothstep(0.02, 0.2, terra) * smoothstep(0.4, 0.62, ruidoValor(x / 1.1, z / 1.1, s + 3));
  const porte = 0.72 + 0.3 * Math.max(borda, q.filtra) + 0.2 * q.clareira + 0.75 * beira + 0.35 * naBeira;
  // Na sombra, verde fundo; ao sol, claro.
  const tom = (SOMBRA_SECA + (SOMBRA_UMIDA - SOMBRA_SECA) * umidoNoBosque(q, x, z, semente)) * (1 - smoothstep(0.05, 0.4, q.ceu)) + 0.12 * q.clareira;
  return [mistura(q.peso, porte), q.peso * tom, mistura(q.peso, 0.1 + 1.4 * borda + 5 * q.filtra * (1 - q.clareira) + q.clareira * (2 + 10 * smoothstep(0.45, 0.6, ruidoValor(x / 3, z / 3, s + 2)))), q.peso * terra];
}

/** O porte (0), o tom (1), a flor (2) do capim ou a terra da trilha (3) entre os quatro nós em volta. */
function doCapim(qual: 0 | 1 | 2 | 3, x: number, z: number, semente: number): number {
  if (!MATA_ZONAS.ligada) return NEUTRO[qual];
  const mundo = chaveDoMundo(semente);
  if (mundo !== mundoDoCapim || nosDoCapim.size > 120_000) { nosDoCapim.clear(); mundoDoCapim = mundo; }
  const u = x / GRADE, v = z / GRADE, i = Math.floor(u), k = Math.floor(v), fx = u - i, fz = v - k;
  // As lâminas vêm em ordem: a seguinte costuma cair entre os mesmos quatro nós.
  if (quatro.i !== i || quatro.k !== k || quatro.mundo !== mundo) {
    const no = (a: number, b: number): Capim => {
      const chave = a * 1048576 + b;
      let c = nosDoCapim.get(chave);
      if (!c) nosDoCapim.set(chave, c = capimNoPonto(a * GRADE, b * GRADE, semente));
      return c;
    };
    Object.assign(quatro, { i, k, mundo, a: no(i, k), b: no(i + 1, k), c: no(i, k + 1), d: no(i + 1, k + 1) });
  }
  const { a, b, c, d } = quatro;
  return (a[qual] * (1 - fx) + b[qual] * fx) * (1 - fz) + (c[qual] * (1 - fx) + d[qual] * fx) * fz;
}

/** Quantas vezes a grama cresce na zona. */
export const porteNaMata = (x: number, z: number, semente: number): number => doCapim(0, x, z, semente);
/** Quanto o tom da grama anda: negativo, mais frio e escuro; positivo, mais quente. */
export const tomNaMata = (x: number, z: number, semente: number): number => doCapim(1, x, z, semente);
/** Quantas vezes a flor da grama nasce. */
export const florNaMata = (x: number, z: number, semente: number): number => doCapim(2, x, z, semente);

/** A terra (0..1) a partir da qual o fio começa a sumir, e em que já não há nenhum. */
const SEM_FIO: readonly [number, number] = [0.3, 0.62];
/** Quanto (0..1) do ponto é terra da trilha de bicho. */
export const terraDaTrilha = (x: number, z: number, semente: number): number => doCapim(3, x, z, semente);
/** Quanto (0..1) da grama fica: nenhuma no miolo pisado da trilha. */
export const gramaNaTrilha = (x: number, z: number, semente: number): number => 1 - smoothstep(SEM_FIO[0], SEM_FIO[1], terraDaTrilha(x, z, semente));
/** Nem moita nem cartão de beira nasce no miolo pisado. */
export const trilhaLimpa = (x: number, z: number, semente: number): boolean => gramaNaTrilha(x, z, semente) <= 0.7;
/**
 * Quanto (0..1) o fio tomba: o da beira da trilha cai sobre a terra. O alto fica em pé:
 * deitado, ele alarga a caixa do bloco, e a câmera desenha blocos que estão fora da tela.
 * `porte` é quantas vezes o capim cresce ali; só é lido na beira da trilha.
 */
export function tomboNaTrilha(x: number, z: number, semente: number, porte: (x: number, z: number) => number): number {
  const t = 0.18 * smoothstep(0.04, 0.25, terraDaTrilha(x, z, semente));
  return t > 0 ? t * (1 - smoothstep(0.9, 1.15, porte(x, z))) : 0;
}
/** A terra da trilha nos vértices do chão do chunk de canto `(x0, z0)` (0..255), ou `null` onde não passa nenhuma. */
export function trilhaDoChunk(x0: number, z0: number, tamanho: number, resolucao: number, semente: number): Uint8Array | null {
  if (!MATA_ZONAS.ligada || !Number.isFinite(semente)) return null;
  const n = tamanho * resolucao + 1, out = new Uint8Array(n * n);
  let alguma = false;
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if ((out[k * n + i] = Math.round(255 * terraDaTrilha(x0 + i / resolucao, z0 + k / resolucao, semente)))) alguma = true;
  return alguma ? out : null;
}

/** O que ela pisa na mata: a terra batida da trilha, a folha morta do bosque seco, ou `null` onde vale o de sempre. */
export function pisoDaMata(x: number, z: number, semente: number): 'terra' | 'folhas' | null {
  const q = zonaEm(x, z, semente);
  if (q.peso <= 0.5) return null;
  if (gramaNaTrilha(x, z, semente) < 0.5) return 'terra';
  // A copa leve deixa passar luz, e a folha caída dela forra o chão do mesmo jeito.
  return q.ceu <= Math.max(0.2, q.filtra) && umidoNoBosque(q, x, z, semente) < 0.5 ? 'folhas' : null;
}

/** O ponto é relva de clareira: ali a flor e os bichos são os do campo. */
export const naClareira = (x: number, z: number, semente: number): boolean => zonaEm(x, z, semente).clareira > 0.35;

/** O tamanho (×) do tronco caído que marca a clareira: é o de uma árvore grande. */
export const TRONCO_DO_MARCO = 1.7;

/** As clareiras da mata com o centro no retângulo e o motivo de cada uma. */
export function motivosNaArea(x0: number, z0: number, x1: number, z1: number, semente: number): No[] {
  const out: No[] = [];
  if (!MATA_ZONAS.ligada || !Number.isFinite(semente)) return out;
  const cantos = [celulaDoNo(x0, z0), celulaDoNo(x1, z0), celulaDoNo(x0, z1), celulaDoNo(x1, z1)], is = cantos.map((c) => c[0]), ks = cantos.map((c) => c[1]);
  for (let k = Math.min(...ks); k <= Math.max(...ks); k++) for (let i = Math.min(...is); i <= Math.max(...is); i++) {
    const n = noDaCelula(i, k, semente);
    if (n.raio <= 0 || n.x < x0 || n.x >= x1 || n.z < z0 || n.z >= z1) continue;
    if (zonaEm(n.x, n.z, semente).peso > 0.7) out.push(n);
  }
  return out;
}

export interface Marco { motivo: 'tronco' | 'pedra'; x: number; z: number; giro: number; /** O tamanho, × o do marco principal. */ escala: number }
/** O tronco e a pedra das clareiras no retângulo: o marco do meio e um segundo, menor, a meio caminho da beira. */
export function marcosNaArea(x0: number, z0: number, x1: number, z1: number, semente: number): Marco[] {
  const out: Marco[] = [], F = RAIO[1];
  for (const n of motivosNaArea(x0 - F, z0 - F, x1 + F, z1 + F, semente)) {
    if (n.motivo !== 'velha') out.push({ motivo: n.motivo, x: n.x, z: n.z, giro: n.giro, escala: 1 });
    const longe = (n.motivo === 'velha' ? 0.75 : 0.6) * n.raio;
    out.push({ motivo: n.motivo === 'pedra' ? 'tronco' : 'pedra', x: n.x + longe * Math.cos(n.giro), z: n.z + longe * Math.sin(n.giro), giro: 2.4 * n.giro, escala: 0.62 });
  }
  return out.filter((m) => m.x >= x0 && m.x < x1 && m.z >= z0 && m.z < z1 && zonaEm(m.x, m.z, semente).clareira > 0.3);
}

/** As células com a árvore velha das clareiras. */
export function velhasNaArea(x0: number, z0: number, x1: number, z1: number, semente: number): ReadonlySet<string> {
  return new Set(motivosNaArea(x0, z0, x1, z1, semente).filter((n) => n.motivo === 'velha').map((n) => `${Math.floor(n.x)},${Math.floor(n.z)}`));
}
/** Quanto (×) a árvore velha passa das outras anciãs: o marco se vê de longe. */
export const MAIOR_A_VELHA = 1.2;
/** A árvore velha é um carvalho ancião. */
export const VELHA = { especie: 'carvalho', portes: [0, 0, 0, 0, 1] } as const;
