// Papel de web/src/sistemas/tipos.ts (proposta v2). Só tipos: não gera código.
// "LACUNA n" = o texto da v2 não diz, e o papel precisou decidir.
import type * as THREE from 'three';
import type { Pipeline } from '@web/render';
import type { CameraRig } from '@web/controls';
import type { CenaJanela } from '@web/mundo_chunks';
import type { Ceu } from '@web/ceu_view';
import type { Sobrevivencia } from '@web/sobrevivencia';
import type { Quem } from '@web/perigo_view';
import type { NomeModo } from '@web/qualidade';
import type { BocasEm } from '@web/agua_relevo_view';
import type { Mundo } from '@web/sim/mundo';
import type { Corpo } from '@web/sim/corpo';
import type { Alvo } from '@web/sim/alvos';
import type { Agua } from '@web/sim/agua';
import type { Fogo } from '@web/sim/fogo';
import type { Superficie } from '@web/sim/superficie';
import type { Tempo } from '@web/sim/tempo';
import type { Vento } from '@web/sim/vento';
import type { EstadoClima } from '@web/sim/clima';
import type { TipoAbalo } from '@web/sim/abalo';
import type { Seletor } from '@web/sim/marca';
import type { SoproDoBote } from '@web/sim/sopro';
import type { Bicho } from '@web/sim/microfauna';
import type { fogoMaisPerto } from '@web/sim/som';
import type { Apoio } from '@web/sim/altura_corpo';
import type { FormaCaida } from '@web/sim/caidas';
import type { ContatoRespingo } from '@web/sim/agua_respingos';
import type { EpicentroAgua } from '@web/sim/agua_fluidez';
import type { AlvoReativo } from '@web/sim/alvos';
import type { TesteSaida } from '@web/perigo_view';
import type { MapaGerado } from '@web/sim/mapa/janela';
import type { VegetacaoMapa } from '@web/sim/mapa/vegetacao';
import type { EdicaoRelevo } from '@web/sim/mapa/edicao_relevo';
import type { CopaParticula, EstaticoJanela } from '@web/sim/mapa/estatico_janela';
import type { Circulo } from '@web/sim/mapa/lajes_montanha';
import type { PlantaChao } from '@web/sim/mapa/mancha_contato';

// --- o quadro -------------------------------------------------------------------------------------------
/** Um objeto só, reescrito pelo laço; ninguém o guarda. */
export interface Quadro {
  /** Segundos reais. */ readonly real: number;
  /** Segundos com a câmera lenta. */ readonly dt: number;
  /** A soma de `dt`. */ readonly tempo: number;
  /** Segundos do calendário NESTE quadro, sem sinal (`Tempo.segundosDeJogo(dt)`). */ readonly calendario: number;
  /** O relógio do navegador (ms, o do rAF). */ readonly agora: number;
}
export type Mutavel<T> = { -readonly [K in keyof T]: T[K] };
export type QuadroDoLaco = Mutavel<Quadro>;

// --- a janela -------------------------------------------------------------------------------------------
/** O que troca junto. Cada parte só é mudada pelo sistema dela. */
export interface Janela {
  readonly origem: { readonly x: number; readonly y: number };
  readonly mapa: MapaGerado; readonly mundo: Mundo; readonly superficie: Superficie;
  readonly agua: Agua; readonly fogo: Fogo;
}
/**
 * LACUNA 1: a janela seguinte, sendo montada. `null` = parte por fazer: cada `preparar` só preenche a sua se faltar,
 * e quem a invalida põe `null` de volta. O streaming só troca com todas prontas.
 */
export interface Preparo {
  readonly mapa: MapaGerado; readonly vegetacao: VegetacaoMapa; readonly estatico: EstaticoJanela | undefined;
  mundo: Mundo | null; superficie: Superficie | null; agua: Agua | null; fogo: Fogo | null;
}

// --- `mudou` -------------------------------------------------------------------------------------------
/** `jogo.janela` já é `agora`, e o `rebase` de todos já passou; a cena ainda é a velha. Ninguém guarda `antes`: prende a janela inteira. */
export interface JanelaMudou { readonly antes: Janela; readonly agora: Janela }
/** Pontos de mundo (m). LACUNA 2: vem DEPOIS de `janela` quando a janela também trocou. */
export interface Salto { readonly de: { readonly x: number; readonly z: number }; readonly para: { readonly x: number; readonly z: number } }
/** `jogo.mudancas.edicoes` já traz o selo. LACUNA 3: as janelas em preparo guardam o mundo também. */
export interface RelevoMudou { readonly selo: EdicaoRelevo; readonly emPreparo: readonly Preparo[] }
/** Quem avisa é o fogo, na queima e na rebrota. */
export interface QueimadaMudou { readonly comCopa: readonly CopaParticula[]; /** A janela nova já nasce com o chão certo. */ readonly refazerChao: boolean }
/** Quem avisa é a flora: a lista inteira da janela, na troca ou porque um selo tirou ou moveu árvore. */
export interface CopasMudaram { readonly todas: readonly CopaParticula[]; readonly peloRelevo: boolean }
export interface LajesMudaram { readonly onde: readonly Circulo[] }

export interface Avisos {
  janela: JanelaMudou; salto: Salto; relevo: RelevoMudou; queimada: QueimadaMudou; copas: CopasMudaram; lajes: LajesMudaram;
}
/** Vale para aquele tipo de aviso, não para o sistema inteiro. */
export type Motivo = 'não o afeta' | 'relê a cada uso';
export type Resposta<A> = ((aviso: A) => void) | Motivo;
export type Mudou = { readonly [T in keyof Avisos]: Resposta<Avisos[T]> };
/** LACUNA 4: por onde quem mudou o mundo avisa. Aviso dentro de aviso espera a vez. */
export type Avisar = { readonly [T in keyof Avisos]: (aviso: Avisos[T]) => void };

// --- o sistema -----------------------------------------------------------------------------------------
export interface Tela { readonly modo: NomeModo; readonly largura: number; readonly altura: number }
/** Sempre o par, com nome fixo: pela ordem da lista, mover uma linha trocaria os saves. `ler` roda antes da primeira janela. */
export interface Save { readonly chave: string; gravar(): unknown; ler(guardado: unknown): void }
export interface Sistema {
  readonly mudou: Mudou;
  preparar?(em: Preparo): void;
  /** Quem ainda guarda px locais; `dx` e `dz` em células. */
  rebase?(dx: number, dz: number): void;
  /** Boot (a cena inteira), chunk novo (só ele) e troca de MODO. */
  aquecer?(raiz: THREE.Object3D): void;
  tela?(t: Tela): void;
  readonly save?: Save;
}

// --- o que um passa a outro no quadro --------------------------------------------------------------------
/** Em metros de mundo: uma célula envelhece se a janela trocar no meio. */
export interface Impacto { readonly x: number; readonly z: number; readonly comElemento: boolean }
/** 'eu', 'selvagem:12', 'rede:ana:3': estável na troca, no save e na rede. */
export type IdCorpo = string & { readonly _id?: never };
export interface FatosDoCorpo { readonly quem: IdCorpo; readonly eventos: readonly string[]; readonly tiroComElemento: boolean; readonly impactos: readonly Impacto[] }

// --- jogo.chao: um nome por pergunta -----------------------------------------------------------------------
type P2 = { x: number; y: number };
export interface Chao {
  /** A malha ou a lâmina do mapa (`alturaChaoEm`). */ visivel(x: number, z: number): number;
  /** O topo com a laje. */ comLaje(x: number, z: number): number;
  /** Onde o corpo pisa (vau, nado, ponte, laje). */ doCorpo(x: number, z: number): number;
  leito(x: number, z: number): number;
  /** O topo da lâmina viva; -∞ no seco (`laminaEm`). */ lamina(x: number, z: number): number;
  /** A que os BICHOS leem: `null` abaixo de 0,015 m (main 1670); `lamina` corta em 0,01 (main 1978). São duas perguntas. */ laminaDosBichos(x: number, z: number): number | null;
  /** Grade viva, 0 sobre ponte e pedra (`profundidadeAguaEm`). */ fundura(x: number, z: number): number;
  /** O que ELA sente, com o fio mais estreito que a célula (`profundidadeAguaDela`). */ funduraDela(x: number, z: number): number;
  nadoDela(): number; nadando(): boolean;
  ponte(x: number, z: number): number | null;
  apoio(x: number, z: number): Apoio;
  andavel(x: number, z: number): boolean; parede(x: number, z: number): boolean; encosta(x: number, z: number): number;
  chamasAFerem(x: number, z: number): boolean;
  abrigo(x: number, z: number): boolean; mata(x: number, z: number): number;
  grama(x: number, z: number): number; lama(x: number, z: number): number; gramado(x: number, z: number): number;
  junco(x: number, z: number, raio: number, vale?: (p: { x: number; z: number }) => boolean): { x: number; z: number } | null;
  crateras(): readonly EdicaoRelevo[]; caidas(): readonly FormaCaida[];
  local(p: P2): P2; px(x: number, z: number): P2;
}

// --- as faces: o que cada sistema deixa os outros perguntarem e pedirem, escrito à mão (LACUNA 5, ver prova_tipos) ---
export interface FaceDoFogo {
  queimando(x: number, z: number): boolean;
  quantas(): number;
  abrigo(plantas: readonly PlantaChao[], x: number, z: number): number;
  juncoDePe<P extends { x: number; z: number }>(p: P | null): P | null;
  dePe(p: PlantaChao): boolean;
  maisPerto(x: number, z: number, raio: number): ReturnType<typeof fogoMaisPerto>;
  /** Pedido, em metros de mundo: vale no `passo` seguinte dele. */
  acender(x: number, z: number): void;
}
export interface FaceDaAgua {
  readonly cheia: number;
  /** A grade crua, sem ponte nem pedra: é o que a conta da ponte lê (senão, círculo). */
  crua(x: number, z: number): number;
  lamina(x: number, z: number): number;
  corrente(x: number, z: number): [number, number];
  /** A lâmina DESENHADA e o leito no contato (`superficieRespingo`). */
  contato(c: ContatoRespingo): void;
  bocas(x: number, z: number): ReturnType<BocasEm>;
  deitar(x: number, z: number, volume: number, raio: number): void;
  chover(intensidade: number, segundos: number): void;
  encher(cheia: 0 | 1): void;
}
/** Os botões de ⚙ e o ensaio (main 1077, 1093, 1813, 1900, 2579-2606). */
export interface TestesDaFauna {
  chamarMicro(): number; chamarCena(noite: boolean): number; vagalumes(): number;
  chamarBichos(): void; predadorPerto(): void; trazer(esp: 'carnivoro' | 'herbivoro'): boolean;
  saida(t: TesteSaida): string | null;
}
export interface FaceDaFauna {
  /** Pedido: a fila de abalos é dela, que a esvazia depois do cenário (o último leitor). */
  abalar(tipo: TipoAbalo, x: number, z: number): void;
  alvoDoBote(de: P2, dir: P2, alcancePx: number): P2 | null;
  bicho(quem: Quem): { x: number; z: number } | null;
  ondas(tempo: number): EpicentroAgua[];
  bichos(): Iterable<Bicho>;
  estado(): Record<string, unknown>;
  /** Para o dono de `alvos` montar a lista, DEPOIS do `rebase` de todos. */
  readonly reativos: readonly AlvoReativo[];
  readonly testes: TestesDaFauna;
}
/** Comer o fruto muda o estado de outro dono: é pedido (main 1609). */
export interface FaceDosFrutos { comerPerto(x: number, z: number, alcance: number, alto: number): void }
export interface FaceDoCorpo {
  readonly eu: Corpo;
  /** O que sobrou do passo fixo (s). */ readonly sobra: number;
  correSobreAgua(): boolean;
  comprimento(): number;
  /** Os ossos já têm a matriz deste quadro (escrito em `camera`, lido em `luz_agua`). */ readonly ossosFrescos: boolean;
}

// --- jogo ----------------------------------------------------------------------------------------------
export interface Jogo {
  // da casca: já existe quando as fábricas do mundo rodam
  readonly palco: THREE.Scene;
  readonly pipeline: Pipeline;
  readonly camera: CameraRig;
  readonly toque: { readonly comidaMarcada: { id: string; x: number; z: number; especie: string } | null };
  /** Um pedaço medido por dentro de um sistema (`E.agua_bocas`). */
  readonly medicao: { etapa(e: number, ms: number): void };
  // do mundo: só se lê dentro das funções
  readonly janela: Janela;
  /** Fora da janela: é a mesma a sessão inteira, e o conteúdo dela troca depois (`cena.aplicar`). */
  readonly cena: CenaJanela;
  readonly mudancas: { readonly edicoes: readonly EdicaoRelevo[] };
  readonly chao: Chao;
  readonly avisar: Avisar;
  readonly streaming: { workerVivo(): boolean; formasVem(): boolean; /** Quadros desde a troca (0: o dela). */ readonly quadrosDaTroca: number };
  readonly tempo: Tempo;
  readonly clima: { readonly agora: EstadoClima | null; /** 0 a 1; 0 antes do primeiro clima. */ readonly chuva: number };
  readonly vento: Vento;
  readonly sopro: { readonly doBote: SoproDoBote | null };
  readonly ceu: Ceu;
  readonly corpo: FaceDoCorpo;
  readonly alvos: { readonly lista: readonly Alvo[] };
  readonly sobrevivencia: Sobrevivencia;
  readonly habilidades: Readonly<Seletor>;
  readonly fogo: FaceDoFogo;
  readonly agua: FaceDaAgua;
  readonly frutos: FaceDosFrutos;
  readonly fauna: FaceDaFauna;
}
