/**
 * O FORMATO dos sistemas (`docs/guias/sistema.md`): o quadro, os avisos, o que cada sistema deixa os outros perguntarem e
 * pedirem, e o `jogo` que todos recebem. As faces são escritas à mão: `ReturnType` da fábrica fecha em círculo quando dois
 * sistemas se leem.
 */
import type * as THREE from 'three';
import type { Ceu } from '../ceu_view';
import type { CenaJanela } from '../mundo_chunks';
import type { NomeModo } from '../qualidade';
import type { Pipeline } from '../render';
import type { TipoAbalo } from '../sim/abalo';
import type { Agua } from '../sim/agua';
import type { Alvo } from '../sim/alvos';
import type { FormaCaida } from '../sim/caidas';
import type { EstadoClima } from '../sim/clima';
import type { Corpo } from '../sim/corpo';
import type { Fogo } from '../sim/fogo';
import type { EdicaoRelevo } from '../sim/mapa/edicao_relevo';
import type { CopaParticula, EstaticoJanela } from '../sim/mapa/estatico_janela';
import type { MapaGerado } from '../sim/mapa/janela';
import type { Circulo } from '../sim/mapa/lajes_montanha';
import type { VegetacaoMapa } from '../sim/mapa/vegetacao';
import type { Mundo } from '../sim/mundo';
import type { Superficie } from '../sim/superficie';
import type { EstadoTempo, Tempo } from '../sim/tempo';
import type { Seletor } from '../sim/toque';
import type { Vec2 } from '../sim/vec';
import type { Vento } from '../sim/vento';

// ------------------------------------------------------------------ o quadro
/** Um objeto só, reescrito pelo laço a cada quadro: ninguém o guarda. */
export interface Quadro {
  /** Segundos reais. */
  readonly real: number;
  /** Segundos com a câmera lenta: o que o mundo anda. */
  readonly dt: number;
  /** A soma de `dt`. */
  readonly tempo: number;
  /** Segundos do calendário neste quadro, sem sinal. */
  readonly calendario: number;
  /** O relógio do navegador (ms, o do quadro). */
  readonly agora: number;
}

// ------------------------------------------------------------------ a janela
/** O que troca junto quando a janela do mundo anda. Cada parte só é mudada pelo dono dela. */
export interface Janela {
  /** O canto dela no mundo (m). */
  readonly origem: Vec2;
  readonly mapa: MapaGerado;
  readonly mundo: Mundo;
  readonly superficie: Superficie;
  readonly agua: Agua;
  readonly fogo: Fogo;
}
/** A janela seguinte, com o mapa e a vegetação prontos: cada sistema faz a sua parte fora do quadro da troca. */
export interface Preparo {
  readonly mapa: MapaGerado;
  readonly vegetacao: VegetacaoMapa;
  readonly estatico: EstaticoJanela | undefined;
}

// ------------------------------------------------------------------ os avisos
export interface Avisos {
  /** `jogo.janela` já é a nova, e o `rebase` de todos já passou; a cena ainda é a velha. Em metros de mundo. */
  janela: { readonly antes: Vec2; readonly agora: Vec2 };
  /** Ela apareceu em outro lugar (m), sem andar. Se a janela também trocou, vem depois de `janela`. */
  salto: { readonly de: Vec2; readonly para: Vec2 };
  /** Um selo novo, já em `jogo.mudancas.edicoes`. */
  relevo: { readonly selo: EdicaoRelevo };
  /** O fogo tirou ou devolveu copas: as que sobram. No quadro da troca ainda são as da janela velha; o `copas` da nova vem logo depois. */
  queimada: { readonly comCopa: readonly CopaParticula[] };
  /** As copas da janela, no começo, na troca ou porque um selo tirou ou moveu árvore: todas, e as que o fogo não tirou. */
  copas: { readonly todas: readonly CopaParticula[]; readonly comCopa: readonly CopaParticula[]; readonly peloRelevo: boolean };
  /** Onde as lajes mudaram; `null`: em mais lugares do que se guarda, releia tudo. */
  lajes: { readonly onde: readonly Circulo[] | null };
}
/** Vale para aquele tipo de aviso, não para o sistema inteiro. */
export type Motivo = 'não o afeta' | 'relê a cada uso';
export type Resposta<A> = ((aviso: A) => void) | Motivo;
export type Avisar = { readonly [T in keyof Avisos]: (aviso: Avisos[T]) => void };

// ----------------------------------------------------------------- o sistema
export interface Tela {
  readonly modo: NomeModo;
  readonly largura: number;
  readonly altura: number;
}
export interface Sistema {
  readonly mudou: { readonly [T in keyof Avisos]: Resposta<Avisos[T]> };
  /** A parte dele na janela seguinte: antes da troca, ou nela, se não houve tempo. */
  preparar?(em: Preparo): void;
  /** Quem guarda px locais anda com a janela (células). */
  rebase?(dx: number, dz: number): void;
  /** Quando o tamanho ou o MODO mudam, sempre antes de `aquecer`. A primeira vem antes do mundo: aqui não se lê `jogo`. */
  tela?(t: Tela): void;
  /** Compila o desenho dele em `raiz`: a cena inteira no começo e na troca de MODO, e cada chunk novo. */
  aquecer?(raiz: THREE.Object3D): void;
}

// ------------------------------------------------- o que passa de um a outro
/** Um ponto do chão, em metros de mundo. */
export interface Ponto {
  readonly x: number;
  readonly z: number;
}
/** O que o corpo fez neste quadro. Em metros: uma célula envelhece quando a janela troca. */
export interface FatosDoCorpo {
  readonly corpo: Corpo;
  readonly eventos: readonly string[];
  /** Onde os tiros bateram. */
  readonly impactos: readonly Ponto[];
}

// ------------------------------------------------------------------ as faces
/** O chão de agora: cada pergunta tem uma resposta só. Pontos em metros de mundo, alturas em metros. */
export interface FaceDoChao {
  /** O que se vê do alto: a malha do terreno ou a lâmina fixa por cima dela. */
  visivel(x: number, z: number): number;
  /** O visível ou o topo da laje sobre ele. */
  comLaje(x: number, z: number): number;
  /** Só o terreno, sem água. */
  leito(x: number, z: number): number;
  /** Onde um corpo se sustenta: ponte, laje, leito no vau e a lâmina, `profNado` abaixo dela, onde não dá pé. */
  doCorpo(x: number, z: number, profNado: number): number;
  /** O mesmo, sem a ponte e sem a laje. */
  doCorpoSemApoio(x: number, z: number, profNado: number): number;
  /** O topo do tronco-ponte em cima da água ou da vala, ou `null`. */
  ponte(x: number, z: number): number | null;
  /** O que sustenta acima da água: a ponte ou a pedra de travessia, ou `null`. */
  apoioAlto(x: number, z: number): number | null;
  /** O topo da água da grade; `-Infinity` no seco. */
  lamina(x: number, z: number): number;
  /** A fundura da água da grade: 0 em cima do que sustenta. */
  fundura(x: number, z: number): number;
  /** A mesma, com o fio d'água mais estreito que a célula. */
  funduraSentida(x: number, z: number): number;
  /** A célula da água da grade (-1 fora da janela). */
  celulaDaAgua(x: number, z: number): number;
  caidas(): readonly FormaCaida[];
  /** Põe na `Mundo` os colisores que a cena já montou, sem esperar o próximo quadro. */
  contato(): void;
  /** Ponto local da janela (px da simulação) em metros, `{ x, y }`. */
  local(p: Vec2): Vec2;
  /** O mesmo, `{ x, z }`, em `em` se vier. */
  cena(p: Vec2, em?: { x: number; z: number }): { x: number; z: number };
  /** Metros de mundo em px da simulação. */
  px(x: number, z: number): Vec2;
}
export interface FaceDaCriatura {
  readonly corpo: Corpo;
  /** A fundura (m) em que ela perde o pé. */
  nado(): number;
  /** Com a habilidade ÁGUA, correndo, ela pisa na lâmina. */
  correSobreAgua(): boolean;
  /** O comprimento dela agora, em px da simulação. */
  comprimento(): number;
}
export interface FaceDoClima {
  /** `null` antes do primeiro quadro. */
  readonly agora: EstadoClima | null;
  /** 0 a 1. */
  readonly chuva: number;
}
export interface FaceDoFogo {
  queimando(x: number, z: number): boolean;
  acender(x: number, z: number): void;
}
export interface FaceDaFauna {
  /** O que assusta e o que fere os bichos dali: eles leem no quadro. */
  abalar(tipo: TipoAbalo, x: number, z: number): void;
}

// -------------------------------------------------------------------- o jogo
/** Quem nasce na lista e é lido pelos outros. O nome é o do sistema lá. */
export interface Nascidos {
  readonly chao: FaceDoChao;
}
/** O que o central ainda guarda, já na forma que o dono vai ter: migrar tira a linha daqui e a põe em `Nascidos`. */
export interface DoCentral {
  readonly palco: THREE.Scene;
  readonly pipeline: Pipeline;
  /** Um pedaço medido por dentro de um sistema. */
  readonly medicao: { etapa(e: number, ms: number): void };
  readonly avisar: Avisar;
  // Daqui para baixo, só se lê dentro das funções: antes do primeiro mundo, dá erro.
  readonly janela: Janela;
  readonly cena: CenaJanela;
  /** O que o jogo fez ao mundo: vai ao save. */
  readonly mudancas: { readonly edicoes: readonly EdicaoRelevo[] };
  readonly criatura: FaceDaCriatura;
  readonly alvos: readonly Alvo[];
  readonly habilidades: Readonly<Seletor>;
  readonly tempo: Tempo;
  readonly clima: FaceDoClima;
  readonly vento: Vento;
  readonly ceu: Ceu;
  readonly fogo: FaceDoFogo;
  readonly fauna: FaceDaFauna;
}
export type Jogo = DoCentral & Nascidos;

// ------------------------------------------------- as linhas ainda do central
type P = (q: Quadro) => void;
type ComFatos = (q: Quadro, fatos: FatosDoCorpo) => void;
type ComHora = (q: Quadro, hora: Readonly<EstadoTempo>) => void;
/** O que ainda não migrou, pelo dono que vai ter. Migrar troca `r.x.y` pela chamada do sistema e tira daqui. */
export interface Restos {
  readonly criatura: { passo: P; fatos(): FatosDoCorpo; vista: P; pegadas: P };
  readonly streaming: { trocar: P; descartar: P; refazer: P; preparar: P; refazerDeNovo: P; descartarDeNovo: P };
  readonly frutos: { passo(q: Quadro, batida: Ponto | null): void };
  readonly fauna: { micro: ComFatos; cenario: P };
  readonly relevo: { cratera: ComFatos };
  readonly fogo: { impactos: ComFatos; passo: P; copas: P };
  readonly agua: { corrida: P; passo: P; pocas: P; luz: P; fluidez: ComFatos };
  readonly caminho: { passo: P; marcas: P };
  readonly tempo: { passo(q: Quadro): Readonly<EstadoTempo> };
  readonly clima: { passo: ComHora; particulas: ComHora };
  readonly ceu: { passo: ComHora; nuvens: P };
  readonly superficie: { passo: ComHora };
  readonly flora: { batida(fatos: FatosDoCorpo): Ponto | null; folhagem: ComHora; grama: ComHora; passagem: P; folhasDoChao: P };
  readonly montanha: { pedras: P };
  readonly vento: { bote: ComFatos; passo: ComHora; desenho: P };
  readonly tela: { estilo: P };
  readonly som: { passo: ComFatos };
}
