// Os tipos da proposta v1 (§1, §3, §4), o mínimo para o fogo. "REMENDO n" = não estava na proposta.
import type * as THREE from 'three';
import type { Mundo } from '@web/sim/mundo';
import type { Agua } from '@web/sim/agua';
import type { Superficie } from '@web/sim/superficie';
import type { MapaGerado } from '@web/sim/mapa/janela';
import type { VegetacaoMapa } from '@web/sim/mapa/vegetacao';
import type { EstaticoJanela } from '@web/sim/mapa/estatico_janela';
import type { EdicaoRelevo } from '@web/sim/mapa/edicao_relevo';
import type { Vento } from '@web/sim/vento';
import type { Tempo } from '@web/sim/tempo';
import type { EstadoClima } from '@web/sim/clima';
import type { CopaParticula } from '@web/sim/mapa/estatico_janela';
import type { TipoAbalo } from '@web/sim/abalo';
import type { SistemaFogo } from './fogo';

export type Gancho<A extends unknown[]> = ((...a: A) => void) | string;

/** Sem `fogo`: ver REMENDO 1. A água segue aqui só porque o papel é do fogo. */
export interface JanelaViva {
  readonly mapa: MapaGerado;
  readonly mundo: Mundo;
  readonly superficie: Superficie;
  readonly agua: Agua;
  readonly origem: { readonly x: number; readonly y: number };
  readonly edicoes: readonly EdicaoRelevo[];
  readonly vegetacao: VegetacaoMapa;
}
export interface Troca { readonly antes: JanelaViva; readonly agora: JanelaViva }

/** REMENDO 4: a proposta só diz "área X"; cada fato precisa de dados próprios. */
export type Mudanca =
  | { que: 'relevo'; selo: EdicaoRelevo; edicoes: readonly EdicaoRelevo[] }
  | { que: 'relevo_fim'; emPreparo: number } // depois que a flora emitiu as copas do mesmo selo
  | { que: 'copas'; todas: readonly CopaParticula[]; cortou: boolean };

export interface Preparada {
  readonly mapa: MapaGerado; readonly vegetacao: VegetacaoMapa; readonly estatico: EstaticoJanela | undefined;
}

export interface Quadro {
  readonly real: number; readonly dt: number; readonly sim: number; readonly jogo: number;
  readonly agora: number; readonly pausa: boolean;
  readonly tempo: number; // REMENDO 5: o `time` do main (segundos de cena, com a câmera lenta, anda na pausa)
}

export interface Sistema {
  nome: string;
  aquecer: Gancho<[]>;
  rebase: Gancho<[number, number]>;
  troca: Gancho<[Troca]>;
  mudou: Gancho<[Mudanca]>;
  tela: Gancho<[unknown]>;
  gravar: Gancho<[unknown]>;
  preparar: Gancho<[Preparada]>;                 // REMENDO 2: a janela seguinte, fora do quadro da troca
  cena: Gancho<[{ grupoChunks: THREE.Group }]>;  // REMENDO 3: a cena só existe depois do await do boot
}

export interface Impacto { readonly x: number; readonly z: number; readonly celula: { x: number; y: number }; readonly comElemento: boolean }

export interface Jogo {
  readonly cenaThree: THREE.Scene;
  readonly janela: JanelaViva;
  readonly clima: { readonly agora: EstadoClima | null };
  readonly tempo: Tempo | null;
  readonly vento: Vento | null;
  readonly camera: { readonly foco: { readonly x: number; readonly z: number } };
  readonly chao: { altura(x: number, z: number): number };
  readonly superficieDona: { definirCopas(inteiras: readonly CopaParticula[]): void };
  readonly particulas: { definirCopas(c: readonly CopaParticula[]): void } | null;
  readonly fatos: { readonly impactos: readonly Impacto[]; abalar(t: TipoAbalo, x: number, z: number): void };
  readonly fogo: SistemaFogo;
}
