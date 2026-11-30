import type * as THREE from 'three';
import type { NuvensUniforms } from './nuvens';
import type { Chao } from './chao_view';
import type { Grama } from './grama_view';
import type { UniformesFolhagem } from './folhagem_view';
import type { UniformesOclusao } from './oclusao_view';
import type { Relevo } from './relevo_view';

/** Uniformes do rio: `uTime` anima e `uLuz` é a luz do relógio (o shader não é iluminado). */
export interface WaterUniforms {
  uTime: { value: number };
  uLuz?: { value: THREE.Color };
}

export interface WindUniforms {
  time: { value: number };
  dir: { value: THREE.Vector2 };
  force: { value: number };
}

export interface PathRibbon {
  mesh: THREE.Mesh;
  update(points: THREE.Vector3[]): void;
  clear(): void;
}

export interface WolfActor {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  setClip(name: string): void;
  setMarcha(fator: number): void;
  clips: string[];
  foot: number;
}

/** Contrato da cena que o `main` consome (gerada por `world_gen.ts`). */
export interface World {
  group: THREE.Group;
  wolf: WolfActor;
  waterUniforms: WaterUniforms;
  wind: WindUniforms;
  path: PathRibbon;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  /** Direção de onde vem a luz (sol de dia, lua de noite); o `updateSun` usa. */
  sunDir: THREE.Vector3;
  /** Máscara de nuvem (opcional: o gerador ainda não tem). */
  nuvens?: NuvensUniforms;
  /** Camada de desenho do chão (detalhe + splat + tinta sazonal). */
  chao?: Chao;
  /** Grama volumétrica: carpete de cartões, cerdas 3D e flores da primavera. */
  grama?: Grama;
  /** Folhagem: paleta da estação + neve nas copas + brilho de chuva. */
  folhagem?: UniformesFolhagem;
  /** Oclusão da vegetação: cone no íntimo e cilindro no eixo da câmera no afastado. */
  oclusao?: UniformesOclusao;
  /** Casca de relevo: cópia do chão levantada pela neve e pela lama. */
  relevo?: Relevo;
  start: [number, number];
  updateSun(focus: THREE.Vector3): void;
  setWolfAt(x: number, z: number): void;
}
