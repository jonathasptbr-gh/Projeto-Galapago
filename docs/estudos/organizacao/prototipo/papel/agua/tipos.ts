import type * as THREE from 'three';
import type { Pipeline } from '@/render';
import type { CameraRig } from '@/controls';
import type { CenaJanela } from '@/mundo_chunks';
import type { Ceu } from '@/ceu_view';
import type { Mundo } from '@/sim/mundo';
import type { Corpo } from '@/sim/corpo';
import type { Agua } from '@/sim/agua';
import type { Fogo } from '@/sim/fogo';
import type { Superficie } from '@/sim/superficie';
import type { MapaGerado } from '@/sim/mapa/janela';
import type { EdicaoRelevo } from '@/sim/mapa/edicao_relevo';
import type { EstadoClima } from '@/sim/clima';
import type { TipoAbalo } from '@/sim/abalo';
import type { EstaticoJanela } from '@/sim/mapa/estatico_janela';
import type { ContatoRespingo } from '@/sim/agua_respingos';
import type { EpicentroAgua } from '@/sim/agua_fluidez';
import type { FASES, ETAPAS } from '@/registro_desempenho';
import type { NomeModo } from '@/qualidade';

/** R1 (remendo): a frase tem de existir; a proposta aceita `''`. */
export type Gancho<A extends unknown[]> = ((...a: A) => void) | string;

export interface JanelaViva {
  mapa: MapaGerado; mundo: Mundo; superficie: Superficie; agua: Agua; fogo: Fogo | null;
  origem: { x: number; y: number };
}
export interface Troca { antes: JanelaViva; agora: JanelaViva }
export type Mudanca =
  | { tipo: 'relevo'; selo: EdicaoRelevo;
      /** R2 (remendo): a viva e as em preparo; na em preparo a água pode não existir. */
      janelas: readonly { mapa: MapaGerado; agua: Agua | null }[] }
  | { tipo: 'queimada' | 'rebrota' | 'copas' | 'lajes' };
export interface Tela { modo: NomeModo; largura: number; altura: number }
export interface Vida { [bloco: string]: unknown }

export interface Quadro {
  real: number; dt: number; sim: number; jogo: number; pausa: boolean;
  /** R3 (remendo): a soma de `dt` (`time`): anda na pausa e desacelera na câmera lenta. */
  tempo: number;
  /** `now` do rAF. */
  agora: number;
}

export interface Sistema {
  nome: string;
  /** R4 (remendo): a raiz. Sem ela, só o boot; hoje roda também por chunk novo e na troca de MODO. */
  aquecer: Gancho<[raiz: THREE.Object3D]>;
  /** R5 (remendo): a parte dele numa janela FUTURA, uma etapa do preparo fatiado. */
  preparar: Gancho<[mapa: MapaGerado, estatico: EstaticoJanela | undefined, em: Partial<JanelaViva>]>;
  rebase: Gancho<[number, number]>;
  troca: Gancho<[Troca]>;
  mudou: Gancho<[Mudanca]>;
  tela: Gancho<[Tela]>;
  gravar: Gancho<[Vida]>;
}

/** A resposta única, com UM nome por verdade. */
export interface Chao {
  /** O leito, sem água. */
  leito(x: number, z: number): number;
  /** Grade viva, 0 sobre ponte e pedra (`profundidadeAguaEm`). */
  fundura(x: number, z: number): number;
  /** O que ELA sente: com o fio mais estreito que a célula (`profundidadeAguaDela`). */
  funduraDoCorpo(x: number, z: number): number;
  /** O topo da lâmina viva; -∞ no seco (`laminaEm`). */
  lamina(x: number, z: number): number;
}

/** O que a água mostra aos outros (só leitura e pedidos). */
export interface FaceDaAgua {
  readonly cheia: number;
  /** A grade crua, sem ponte nem pedra: é o que `ponteEm` lê (senão, círculo). */
  crua(x: number, z: number): number;
  lamina(x: number, z: number): number;
  corrente(x: number, z: number): [number, number];
  /** A lâmina DESENHADA e o leito no contato (`superficieRespingo`). */
  contato(c: ContatoRespingo): void;
  bocas(x: number, z: number): ReturnType<import('@/agua_relevo_view').BocasEm>;
  deitar(p: { x: number; y: number }, volume: number, raio: number): void;
  chover(intensidade: number, segundos: number): void;
  encher(cheia: 0 | 1): void;
}
/** O que o contato entrega ao desenho, já do quadro. */
export interface FaceDoContato {
  readonly criatura: { x: number; z: number; aneis: number; dirX: number; dirZ: number } | null;
  readonly patas: number[] | undefined;
  readonly nivelDoCorpo: number | null;
  readonly epicentros: readonly EpicentroAgua[];
  readonly ponta: EpicentroAgua | null;
  /** O relógio do rastro: `tempo` menos o que passou em pausa. */
  readonly tempoRastro: number;
  readonly respingos: import('@/agua_respingos_view').RespingosAguaView;
}

export interface Jogo {
  readonly cena3d: THREE.Scene;
  readonly pipeline: Pipeline;
  readonly camera: CameraRig;
  readonly janela: JanelaViva | null;
  /** R6 (remendo): FORA da janela: é a mesma a sessão inteira, e o conteúdo dela troca depois (`cena.aplicar`). */
  readonly cena: CenaJanela | null;
  readonly semente: number;
  readonly edicoes: readonly EdicaoRelevo[];
  readonly corpo: { readonly eu: Corpo; readonly sobra: number; correSobreAgua(): boolean; comprimento(): number;
    /** R8 (remendo): os ossos já têm a matriz deste quadro (escrito em `camera`, lido em `luz_agua`). */ readonly ossosFrescos: boolean } | null;
  readonly clima: { readonly agora: EstadoClima | null };
  readonly ceu: Ceu | null;
  readonly chao: Chao;
  readonly agua: FaceDaAgua;
  readonly contato: FaceDoContato;
  readonly microfauna: { ondas(tempo: number): EpicentroAgua[] } | null;
  readonly habilidades: { podeSeguir(qual: 'agua', dt: number): boolean };
  readonly fatos: { readonly corpo: readonly string[]; abalar(tipo: TipoAbalo, x: number, z: number): void };
  readonly medicao: { etapa(e: Etapa, ms: number): void };
}
export type Fase = (typeof FASES)[number];
export type Etapa = (typeof ETAPAS)[number];
/** R7 (remendo): a etapa ao lado da fase; a proposta só tem a fase. */
export type Linha = readonly [fase: Fase, etapa: Etapa | null, momento: (q: Quadro) => void];
