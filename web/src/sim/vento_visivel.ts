/**
 * O LUGAR REAGE AO VENTO — LÓGICA PURA: a força do vento num ponto e quanto ela tira do chão dali.
 *
 * O vento não tem desenho próprio: quem o mostra é o que ele levanta (operador). Terra nua e seca, poeira; rocha, poeira e
 * pedrinhas; água, respingos; planta, folhas. A brisa fica limpa.
 *
 * A força é uma régua só, a das bandas da grama: a rajada no ponto (`sim/vento_porte`) mais a parte forte do fundo, ou o
 * sopro do pulo (`sim/sopro`), o que for maior. No dia limpo a rajada chega a ~0,63; na ventania passa de 1; o sopro nasce
 * acima de 2, e por isso levanta mais (`quantoLevanta`, números em `dados/vento_visivel.json`, `levanta`).
 * Quem voa: `sim/ar_vento` (folhas) e `sim/levantado` (o resto).
 */
import { type Rng, clamp01, smoothstep } from './rng';
import { SOPRO_VIDA, frenteDoSopro, soproEm } from './sopro';
import { partesDoVento, rajadaEm } from './vento_porte';
import dados from '../../../dados/vento_visivel.json';

/** Quanto a parte forte do vento de fundo (0..1) soma à rajada. */
export const PESO_FORTE = 0.6;
/** Com o sopro vivo, a fração dos pontos sorteada na crista dele. */
export const FRACAO_NA_CRISTA = 0.7;

/** O que há no chão num ponto (`jogo.chao.materia`). */
export interface MateriaDoChao {
  /** A lâmina de água cobre o ponto. */
  agua: boolean;
  /** Altura (m) do que se vê: a lâmina na água, o chão fora dela. */
  y: number;
  /** Pesos de material da janela (0..1): terra (inclui a areia da praia), rocha, mata e campo (grama). */
  terra: number;
  rocha: number;
  mata: number;
  campo: number;
  /** Superfície (0..1). */
  umidade: number;
  neve: number;
  /** Cobertura de copa no ponto (0..1). */
  copa: number;
}

/** A matéria e se há fio de grama ali: sem ele, o chão está à mostra. */
export interface AmostraChao extends MateriaDoChao { grama: boolean }

export type TipoChao = 'agua' | 'seco' | 'rocha' | 'planta' | 'nada';

/** O que o vento encontra ali. Terra úmida segue `seco`: quem a segura é a umidade, em `quantoLevanta`. */
export function tipoDoChao(a: AmostraChao): TipoChao {
  if (a.agua) return 'agua';
  if (a.neve > 0.3) return 'nada';
  if (!a.grama) return a.rocha >= 0.5 ? 'rocha' : 'seco';
  return a.copa > 0.1 || a.mata + a.campo + a.rocha + a.terra >= 0.4 ? 'planta' : 'nada';
}

/** O que o vento levanta. */
export type Materia = keyof typeof dados.levanta;

/** Quanto (0..1) o vento de força `forca` levanta: nada até `forca[0]`, tudo em `forca[1]`; o chão úmido segura, de `umidade[0]` a `umidade[1]` (a água, não). */
export function quantoLevanta(o: Materia, forca: number, umidade: number): number {
  const l: { forca: number[]; umidade?: number[] } = dados.levanta[o], { forca: f, umidade: u } = l;
  if (!(forca > f[0])) return 0;
  return clamp01((forca - f[0]) / (f[1] - f[0])) * (u ? 1 - smoothstep(u[0], u[1], umidade) : 1);
}

/** A menor força que levanta alguma coisa: abaixo dela o chão nem se lê. */
export const FORCA_QUE_LEVANTA = Math.min(...Object.values(dados.levanta).map((l) => l.forca[0]));

/** O vento do quadro que o efeito lê (os MESMOS dados que vão à grama). */
export interface VentoDoQuadro {
  /** Bandas de rajada (`uRajadas`, `RAJADAS_MAX` × 4). */
  bandas: ArrayLike<number>;
  /** Força de fundo sem rajada (`uVentoBase`). */
  base: number;
  /** Rumo do vento (unitário, xz). */
  dirX: number;
  dirZ: number;
  /** O sopro do bote (`uSopro`, 8 números; força 0: sem sopro). */
  sopro: ArrayLike<number>;
}

/** Onde se lê a rajada de quem a sente `desloca` m adiante no rumo do vento. */
export function adiante(v: VentoDoQuadro, x: number, z: number, desloca: number): { x: number; z: number } {
  const l = Math.hypot(v.dirX, v.dirZ);
  return l > 1e-6 ? { x: x + (v.dirX / l) * desloca, z: z + (v.dirZ / l) * desloca } : { x, z };
}

export interface VentoNoPonto { forca: number; dx: number; dz: number; /** É o sopro do pulo, e não a rajada. */ sopro: boolean }

/** A força e o rumo (unitário) do vento num ponto. A rajada é lida `desloca` m adiante; o sopro, sempre no ponto. */
export function ventoNoPonto(v: VentoDoQuadro, x: number, z: number, desloca = 0): VentoNoPonto {
  const p = adiante(v, x, z, desloca), rajada = rajadaEm(v.bandas, p.x, p.z) + PESO_FORTE * partesDoVento(v.base).forte;
  const s = soproEm(v.sopro, x, z), m = Math.hypot(s.x, s.z);
  if (m > rajada && m > 1e-6) return { forca: m, dx: s.x / m, dz: s.z / m, sopro: true };
  const l = Math.hypot(v.dirX, v.dirZ);
  return l > 1e-6 ? { forca: rajada, dx: v.dirX / l, dz: v.dirZ / l, sopro: false } : { forca: 0, dx: 1, dz: 0, sopro: false };
}

/** Um ponto a experimentar até `raio` do foco: com o sopro vivo, quase sempre na crista dele. */
export function pontoDoVento(rng: Rng, s: ArrayLike<number>, focoX: number, focoZ: number, raio: number): { x: number; z: number } {
  // No sopro, parte dos candidatos cai NA CRISTA (o anel que sai da linha
  // do bote): ela é estreita e passaria quase sem candidato no disco todo.
  if (s[5] > 0 && s[4] < SOPRO_VIDA && rng.next() < FRACAO_NA_CRISTA) {
    const t = rng.next();
    const ax = s[0] + (s[2] - s[0]) * t;
    const az = s[1] + (s[3] - s[1]) * t;
    const a = rng.next() * Math.PI * 2;
    const r = Math.max(0.05, frenteDoSopro(s[4]) + rng.range(-0.8, 0.5));
    return { x: ax + Math.cos(a) * r, z: az + Math.sin(a) * r };
  }
  const a = rng.next() * Math.PI * 2;
  const r = raio * Math.sqrt(rng.next());
  return { x: focoX + Math.cos(a) * r, z: focoZ + Math.sin(a) * r };
}
