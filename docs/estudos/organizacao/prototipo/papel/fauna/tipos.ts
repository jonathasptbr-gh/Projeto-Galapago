// PAPEL: os tipos mínimos do formato proposto (§1 a §4), contra os tipos reais do repositório.
import type * as THREE from 'three';
import type { World } from '@jogo/world';
import type { CenaJanela } from '@jogo/mundo_chunks';
import type { MapaGerado } from '@jogo/sim/mapa/janela';
import type { Mundo } from '@jogo/sim/mundo';
import type { Superficie } from '@jogo/sim/superficie';
import type { Agua } from '@jogo/sim/agua';
import type { Fogo } from '@jogo/sim/fogo';
import type { Corpo } from '@jogo/sim/corpo';
import type { Alvo } from '@jogo/sim/alvos';
import type { Vento } from '@jogo/sim/vento';
import type { Tempo } from '@jogo/sim/tempo';
import type { EstadoClima } from '@jogo/sim/clima';
import type { Abalo } from '@jogo/sim/abalo';
import type { Seletor } from '@jogo/sim/marca';
import type { SoproDoBote } from '@jogo/sim/sopro';
import type { EdicaoRelevo } from '@jogo/sim/mapa/edicao_relevo';
import type { CopaParticula } from '@jogo/sim/mapa/estatico_janela';
import type { FormaCaida } from '@jogo/sim/caidas';
import type { Circulo } from '@jogo/sim/mapa/lajes_montanha';
import type { Sobrevivencia } from '@jogo/sobrevivencia';
import type { Quem } from '@jogo/perigo_view';
import type { EpicentroAgua } from '@jogo/sim/agua_fluidez';
import type { Apoio } from '@jogo/sim/altura_corpo';
import type { Bicho } from '@jogo/sim/microfauna';

export type Gancho<A extends unknown[]> = ((...a: A) => void) | string;

/** O que o streaming troca de uma vez. A troca precisa das DUAS: um objeto só, trocado por dentro, já perdeu a antiga. */
export interface ConteudoDaJanela {
  readonly mapa: MapaGerado; readonly mundo: Mundo; readonly superficie: Superficie; readonly agua: Agua;
  readonly origem: readonly [number, number];
}
export interface Troca { readonly antes: ConteudoDaJanela; readonly agora: ConteudoDaJanela }

/** §4 pede "conteúdo trocado inteiro". O fogo, as edições e a cena NÃO trocam assim: por isso ficam fora do ConteudoDaJanela. */
export interface JanelaViva extends ConteudoDaJanela {
  readonly fogo: Fogo; readonly edicoes: readonly EdicaoRelevo[]; readonly cena: CenaJanela;
  /** REMENDO (não está na proposta): `quadrosDaTroca`. Muda no MEIO do quadro; não cabe em `q`. */
  readonly quadrosDaTroca: number;
}

/** REMENDO: "o mundo mudou na área X" não basta: quem ouve age conforme a causa e a ordem. */
export type Mudanca =
  | { tipo: 'relevo'; onde: { x: number; z: number; raio: number } }
  | { tipo: 'copas'; lista: readonly CopaParticula[]; troca?: Troca }
  | { tipo: 'copas_do_fogo'; comCopa: readonly CopaParticula[] };

export interface Quadro { real: number; dt: number; sim: number; jogo: number; agora: number; pausa: boolean }
export interface Tela { largura: number; altura: number; modo: string }
export interface Vida { [sistema: string]: unknown }

export interface Sistema {
  nome: string;
  aquecer: Gancho<[]>;
  rebase: Gancho<[number, number]>;
  troca: Gancho<[Troca]>;
  mudou: Gancho<[Mudanca]>;
  tela: Gancho<[Tela]>;
  gravar: Gancho<[Vida]>;
}

type P2 = { x: number; y: number };
/** O dicionário de perguntas (§4). SEIS alturas e DUAS funduras: "uma resposta só" vale por pergunta com nome, não por assunto. */
export interface Chao {
  /** main 1246: a malha ou a lâmina do mapa. */ visivel(x: number, z: number): number;
  /** main 1655: + a laje. */ comLaje(x: number, z: number): number;
  /** main 2085: onde o corpo pisa (vau, nado, ponte, laje). */ doCorpo(x: number, z: number): number;
  /** o leito desenhado. */ leito(x: number, z: number): number;
  /** a lâmina da grade viva. */ lamina(x: number, z: number): number | null;
  fundura(x: number, z: number): number; funduraDela(x: number, z: number): number;
  nadoDela(): number; nadando(): boolean;
  ponte(x: number, z: number): number | null;
  apoio(x: number, z: number): Apoio;
  andavel(x: number, z: number): boolean; parede(x: number, z: number): boolean; encosta(x: number, z: number): number;
  queimando(x: number, z: number): boolean; chamasAFerem(x: number, z: number): boolean;
  abrigo(x: number, z: number): boolean; mata(x: number, z: number): number;
  grama(x: number, z: number): number; lama(x: number, z: number): number; gramado(x: number, z: number): number;
  junco(x: number, z: number, raio: number, vale?: (p: { x: number; z: number }) => boolean): { x: number; z: number } | null;
  crateras(): readonly EdicaoRelevo[]; caidas(): readonly FormaCaida[];
  local(p: P2): P2; px(x: number, z: number): P2;
}

export interface Medicao { etapa(nome: 'vida_plantas', ms: number): void }

/** O que a fauna mostra aos outros. Escrito À MÃO: com ReturnType o TypeScript fecha o ciclo (ver negativos.ts). */
export interface FaunaLida {
  alvoDoBote(de: P2, dir: P2, alcancePx: number): P2 | null;
  bicho(quem: Quem): { x: number; z: number } | null;
  ondas(agora: number): EpicentroAgua[];
  bichos(): Iterable<Bicho>;
  estado(): Record<string, unknown>;
}

export interface Jogo {
  palco: THREE.Scene;
  janela: JanelaViva;
  chao: Chao;
  corpo: Corpo;
  /** `alvos` é refeito inteiro na troca; a fauna sincroniza os reativos nele. */
  alvos: { lista: Alvo[] };
  sobrevivencia: Sobrevivencia;
  habilidades: Readonly<Seletor>;
  tempo: Tempo;
  clima: { agora: EstadoClima | null };
  vento: Vento;
  sopro: { doBote: SoproDoBote | null };
  folhagem: Pick<World, 'wind' | 'grama'>;
  toque: { comidaMarcada: { id: string; x: number; z: number; especie: string } | null };
  /** Quem monta o Worker: o entorno já se lê? */
  streaming: { workerVivo(): boolean; formasVem(): boolean; lajesMudadas(): Circulo[] };
  fatos: { corpo: readonly string[]; tiroComElemento: boolean; abalos: readonly Abalo[]; abalar(a: Abalo): void; virarAbalos(): void };
  medicao: Medicao;
  fauna: FaunaLida;
}
