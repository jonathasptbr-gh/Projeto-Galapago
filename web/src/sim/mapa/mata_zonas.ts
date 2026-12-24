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
 * Puro em `(x, z, semente)`. Só vale com `MATA_ZONAS.ligada`; fora da mata e na
 * montanha o peso é 0 e tudo é o de sempre.
 */
import { climaEm } from './beira_plantas';
import { sal } from './campo';
import type { EspecieF1 } from './flora_f1';
import { chaveDoMundo, pesoDaMontanha } from './montanha';
import { distAoSegmento } from '../rng';
import { hash2, ruidoValor, smoothstep } from './ruido';
import type { Especie } from './vegetacao';

export const MATA_ZONAS = { ligada: false };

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
/** Chance de a trilha ligar dois nós vizinhos, e a meia largura dela (u). */
const CHANCE_TRILHA = 0.75;
const TRILHA: readonly [number, number] = [0.55, 1.35];
/** Quanto (u) a beira da clareira e a trilha entortam, na curva larga e no recorte miúdo. */
const TORCE: readonly [number, number] = [7, 1.5];
/** Clima de mata em que as zonas começam e em que valem inteiras; e onde acaba a luz que entra pelo lado do campo. */
const MATA: readonly [number, number] = [0.45, 0.62];
const ORLA: readonly [number, number] = [0.5, 0.76];

const S_NO = 67003;
const S_TORCE = 67021;
const S_UMIDO = 67033;
const S_ARVORE = 67043;
const S_PISADA = 67061;

export type Motivo = 'velha' | 'tronco' | 'pedra';
type EspecieDaMata = Especie | EspecieF1;
export interface No { x: number; z: number; /** 0: só o cruzamento das trilhas. */ raio: number; motivo: Motivo; dona: EspecieDaMata; companheira: EspecieDaMata; fruteira: EspecieDaMata; giro: number; /** A trilha até o nó seguinte da linha e o da coluna existe? */ trilhas: readonly [boolean, boolean] }

/** As donas do bosque e quanto cada uma sai; a companheira é a da mesma linha. As que dão fruto saem mais: a mata não perde comida. */
const DONAS: ReadonlyArray<readonly [EspecieDaMata, EspecieDaMata, number]> = [
  ['carvalho', 'tilia', 0.42], ['castanheiro', 'carvalho', 0.28], ['betula', 'carvalho', 0.13], ['tilia', 'castanheiro', 0.12], ['mata', 'carvalho', 0.05],
];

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
  const [dona, companheira] = DONAS.find(([, , p]) => (u -= p) < 0) ?? DONAS[0];
  const a = (i + 0.5 + (h(0) - 0.5) * SOLTO) * ENTRE_NOS, b = (k + 0.5 + (h(1) - 0.5) * SOLTO) * ENTRE_NOS;
  const no: No = {
    x: a * COS - b * SEN, z: a * SEN + b * COS,
    raio: h(2) < CHANCE_CLAREIRA ? RAIO[0] + (RAIO[1] - RAIO[0]) * h(3) : 0,
    motivo: m < 0.4 ? 'velha' : m < 0.7 ? 'tronco' : 'pedra', dona, companheira, fruteira: doGrupo(6) < 0.55 ? 'macieira' : 'cerejeira', giro: h(7) * Math.PI * 2,
    trilhas: [h(10) < CHANCE_TRILHA, h(11) < CHANCE_TRILHA],
  };
  nos.set(chave, no);
  return no;
}

/** A célula da grade girada em que o ponto cai. */
const celulaDoNo = (x: number, z: number): [number, number] => [Math.floor((x * COS + z * SEN) / ENTRE_NOS), Math.floor((z * COS - x * SEN) / ENTRE_NOS)];

export interface Zona {
  /** 0..1: quanto o ponto é mata; a 0, nada muda. */
  peso: number;
  /** 0 no fundo do bosque, 1 no aberto. */
  luz: number;
  /** A luz sem a da trilha: a que dá a cor do chão. */
  ceu: number;
  /** 0..1: quanto é do miolo de uma clareira. */
  clareira: number;
  /** 0..1: quanto é trilha de bicho. */
  trilha: number;
  /** O nó mais perto, que dá as espécies do bosque. */
  no: No | null;
}
export const FORA_DA_MATA: Zona = { peso: 0, luz: 1, ceu: 1, clareira: 0, trilha: 0, no: null };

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
  const s = sal(S_TORCE, semente), torto = (q: number): number =>
    TORCE[0] * (ruidoValor(x / 6.5, z / 6.5, s + q) - 0.5) + TORCE[1] * (ruidoValor(x / 1.9, z / 1.9, s + q + 1) - 0.5);
  const px = x + torto(0), pz = z + torto(2), [i, k] = celulaDoNo(px, pz);
  let clareira = 0, aberto = 0, trilha = Infinity, perto = Infinity, no: No | null = null;
  for (let b = k - 1; b <= k + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
    const n = noDaCelula(a, b, semente), d = Math.hypot(px - n.x, pz - n.z);
    if (d < perto) { perto = d; no = n; }
    if (n.raio > 0) {
      clareira = Math.max(clareira, 1 - smoothstep(n.raio - 1.2, n.raio + 0.4, d));
      aberto = Math.max(aberto, 1 - smoothstep(n.raio - 1, n.raio + BORDA, d));
    }
    if (a <= i && n.trilhas[0]) { const o = noDaCelula(a + 1, b, semente); trilha = Math.min(trilha, distAoSegmento(px, pz, n.x, n.z, o.x, o.z)); }
    if (b <= k && n.trilhas[1]) { const o = noDaCelula(a, b + 1, semente); trilha = Math.min(trilha, distAoSegmento(px, pz, n.x, n.z, o.x, o.z)); }
  }
  const caminho = (1 - smoothstep(TRILHA[0], TRILHA[1], trilha)) * (1 - clareira);
  const ceu = Math.max(aberto, 0.55 * (1 - smoothstep(ORLA[0], ORLA[1], mata)));
  return { peso, clareira, trilha: caminho, no, ceu, luz: Math.max(ceu, 0.25 * caminho) };
}

const mistura = (peso: number, f: number): number => 1 + peso * (f - 1);

/** Quantas vezes a chance de árvore do bioma vale na zona: nenhuma na relva e na trilha, mais no resto. A média da mata fica em 1. */
export const MAIS_ARVORE = 1.18;
export function arvoresNaZona(q: Zona): number {
  if (q.peso <= 0) return 1;
  return mistura(q.peso, q.clareira > 0.1 || q.trilha > 0.4 ? 0 : MAIS_ARVORE);
}

/** A luz (0..1) a partir da qual a árvore é das que gostam de sol: as pequenas. */
const DA_BORDA = 0.14;
/** Faixas de porte: no bosque, da muda à anciã; na borda, só as baixas, que descem até a moita. */
const PORTE_BOSQUE = [0.17, 0.17, 0.24, 0.25, 0.17] as const;
const PORTE_BORDA = [0.4, 0.42, 0.18, 0, 0] as const;

/** A espécie e os portes da árvore da célula, ou `null` onde valem os do bioma. */
export function arvoreDaZona(q: Zona, wx: number, wz: number, semente: number): { especie: EspecieDaMata; portes: readonly number[] } | null {
  if (!q.no) return null;
  const s = sal(S_ARVORE, semente), u = hash2(wx, wz, s + 1), quadra = hash2(Math.floor(wx / 16), Math.floor(wz / 16), s + 2);
  if (hash2(wx, wz, s) >= q.peso) return null;
  // Quem acompanha a dona vem em quadras do tamanho do chunk: a mata mistura, e cada chunk desenha poucas espécies.
  if (q.luz > DA_BORDA) return { especie: quadra < 0.9 ? q.no.fruteira : 'arvoreta', portes: PORTE_BORDA };
  return { especie: quadra < 0.3 && u < 0.5 ? q.no.companheira : q.no.dona, portes: PORTE_BOSQUE };
}

/** A sombra que as plantas do chão leem, no lugar da do clima. */
export const sombraNaZona = (sombra: number, x: number, z: number, semente: number): number => {
  const q = zonaEm(x, z, semente);
  return sombra * (1 - q.peso * smoothstep(0.1, 0.7, q.luz));
};

/** 0..1: quanto o chão da sombra é úmido, em manchas largas. */
const umidoNoBosque = (x: number, z: number, semente: number): number => smoothstep(0.4, 0.62, ruidoValor(x / 7, z / 7, sal(S_UMIDO, semente)));

export type PlantaDoChao = 'samambaia' | 'sub_bosque' | 'moita' | 'galho' | 'miuda';
/** Quantas vezes a chance da planta vale no ponto: cada uma tem o seu lugar na escada da luz. */
export function chaoDaZona(planta: PlantaDoChao, x: number, z: number, semente: number): number {
  const q = zonaEm(x, z, semente);
  if (q.peso <= 0) return 1;
  if (q.trilha > 0.4) return 1 - q.peso;
  const sombra = 1 - smoothstep(0.1, 0.45, q.luz), borda = smoothstep(0.15, 0.4, q.luz) * (1 - q.clareira);
  const f = planta === 'samambaia' ? 4.2 * sombra * umidoNoBosque(x, z, semente)
    : planta === 'sub_bosque' ? 1.5 * sombra * (1 - 0.6 * umidoNoBosque(x, z, semente))
      : planta === 'galho' ? 1.4 * sombra
        : planta === 'miuda' ? 0.7 + 0.6 * borda
          : 1.25 + 1.5 * borda - 1.15 * q.clareira;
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
  return q.peso > 0.5 && (q.trilha > 0.3 || q.clareira > 0.75);
};

/** Nó da grade da grama (u): o porte, o tom e a flor se leem por cima dela. */
const GRADE = 0.8;
type Capim = readonly [porte: number, tom: number, flor: number];
const nosDoCapim = new Map<number, Capim>();
let mundoDoCapim = Number.NaN;
const NEUTRO: Capim = [1, 0, 1];
/** Os quatro nós da última leitura. */
const quatro = { i: Number.NaN, k: Number.NaN, mundo: Number.NaN, a: NEUTRO, b: NEUTRO, c: NEUTRO, d: NEUTRO };

/** O tom do capim no fundo do bosque (`grama_view`): até -1, musgo escuro; daí a -2, folha morta; e o da trilha, acima de 2: terra batida. */
const CHAO_DE_MUSGO = -1.4;
const CHAO_DE_FOLHA = -2.9;
const TERRA_BATIDA = 3.2;

function capimNoPonto(x: number, z: number, semente: number): Capim {
  const q = zonaEm(x, z, semente);
  if (q.peso <= 0) return NEUTRO;
  const borda = smoothstep(0.1, 0.35, q.luz) * (1 - q.clareira);
  // O capim cresce alto na beira da clareira, em tufos, e é baixo na sombra e na trilha.
  const s = sal(S_PISADA, semente), beira = smoothstep(0.6, 0.8, q.ceu) * (1 - smoothstep(0.6, 1, q.clareira)) * smoothstep(0.35, 0.6, ruidoValor(x / 2.6, z / 2.6, s));
  // A trilha se perde no capim e reaparece adiante.
  const pisada = q.trilha * smoothstep(0.22, 0.36, ruidoValor(x / 6, z / 6, s + 1));
  const porte = (0.72 + 0.3 * borda + 0.2 * q.clareira + 0.75 * beira) * (1 - 0.6 * pisada);
  // Na sombra, musgo onde é úmido e folha morta onde é seco; ao sol, claro; a trilha, palha pisada.
  const chao = (CHAO_DE_FOLHA + (CHAO_DE_MUSGO - CHAO_DE_FOLHA) * umidoNoBosque(x, z, semente)) * (1 - smoothstep(0.05, 0.4, q.ceu));
  const tom = (chao + 0.12 * q.clareira) * (1 - pisada) + TERRA_BATIDA * pisada;
  return [mistura(q.peso, porte), q.peso * tom, mistura(q.peso, 0.1 + 1.4 * borda + q.clareira * (2 + 10 * smoothstep(0.45, 0.6, ruidoValor(x / 3, z / 3, s + 2))))];
}

/** O porte (0), o tom (1) ou a flor (2) do capim entre os quatro nós em volta. */
function doCapim(qual: 0 | 1 | 2, x: number, z: number, semente: number): number {
  if (!MATA_ZONAS.ligada) return qual === 1 ? 0 : 1;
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

/** O que ela pisa na mata: a terra batida da trilha, a folha morta do bosque seco, ou `null` onde vale o de sempre. */
export function pisoDaMata(x: number, z: number, semente: number): 'terra' | 'folhas' | null {
  const q = zonaEm(x, z, semente);
  if (q.peso <= 0.5) return null;
  if (q.trilha > 0.5) return 'terra';
  return q.ceu < 0.2 && umidoNoBosque(x, z, semente) < 0.5 ? 'folhas' : null;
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
