import * as THREE from 'three';
import type { Bicho } from './sim/microfauna';
import type { Planta, Ser } from './sim/cenario_vivo';
import { geometriaPonto, materialPonto, ORDEM_MANCHA, SOL_MANCHA } from './mancha_contato_view';

/**
 * R14b (conceito em `docs/conceito/estilo.md#sombras-de-contato--conceito-fechado-2026-12-17`):
 * a MANCHA DE CONTATO do que é vivo e pequeno — a microfauna (E3d), os seres
 * do cenário vivo (E3e) e as flores e moitinhas rasteiras dele — numa malha
 * só (uma chamada): um disco por bicho ou planta (`geometriaPonto`), a mesma
 * conta da mancha das plantas (preset, sol, camadas).
 *
 * - **No chão** (rato, sapo, lagartixa, pássaro pousado, esquilo): um ponto de
 *   sombra no pé.
 * - **Voador** (pássaro voando, borboleta, libélula): a sombra no chão debaixo
 *   dele, levada para o lado oposto ao sol pela altura (`SOL_MANCHA.inclina`),
 *   mais fraca e mais larga quanto mais alto.
 * - **Rasteira** (as manchas de flor e de folhagem do cenário vivo): um disco
 *   por planta; na mancha, os discos se cobrem e o chão ESCURECE ENTRE as
 *   plantas (o aglomerado vira uma mancha só, como a moita).
 *
 * Só LÊ as sims (`Microfauna.bichos`, `CenarioVivo.seres`/`plantas`): nada
 * nos arquivos da microfauna e do cenário vivo muda. Fica de fora o que mora
 * na água (peixe, lagostim), o enxame de insetos, a cigarra (no tronco), o
 * vagalume (só de noite) e o bicho escondido.
 */

/** Teto de instâncias (bichos + seres + plantas perto). */
export const MAX_MANCHA_VIVOS = 200;

/** Raio (m) do pé de cada bicho e ser; fora da lista, sem mancha. */
export const RAIO_VIVO: Readonly<Record<string, number>> = {
  rato: 0.09,
  sapo: 0.08,
  lagartixa: 0.06,
  passaro: 0.08,
  esquilo: 0.1,
  borboleta: 0.06,
  libelula: 0.06,
};

/** O voador a `alto` m do chão: a força (×) cai e o raio (×) cresce — a sombra alta é difusa. */
export function sombraDoVoo(alto: number): { forca: number; raio: number } {
  const h = Math.max(0, alto);
  return { forca: 1 / (1 + h / 1.2), raio: 1 + 0.35 * h };
}

/** A rasteira: o raio da mancha (m) de uma planta pelo tamanho dela (a cabeça da flor ou a moitinha). */
export function raioDaRasteira(p: Pick<Planta, 'tam' | 'flor'>): number {
  return p.tam * (p.flor ? 0.45 : 0.55);
}

/** As fontes de um quadro (todas em m, mundo — as coordenadas da cena). */
export interface FontesVivos {
  bichos?: Iterable<Bicho>;
  seres?: Iterable<Ser>;
  plantas?: readonly Planta[];
  /** Muda quando a lista de plantas muda (a altura delas é lida só então). */
  versaoPlantas?: number;
  /** A altura do chão no ponto. */
  altura(x: number, z: number): number;
  /**
   * Quanto a grama cresce no ponto (1 o normal; abaixo de 0,45 não nasce):
   * as camadas sobem e descem com ela — sem grama, o disco fica rente ao chão
   * (a camada alta no chão nu viraria um fantasma deslocado pela câmera).
   */
  grama?(x: number, z: number): number;
}

/** A altura das camadas (×) pela grama do lugar. */
export function camadasDaGrama(g: number): number {
  return g < 0.45 ? 0.05 : Math.min(g, 2.2);
}

export class ManchaVivos {
  readonly malha: THREE.InstancedMesh;
  private readonly extra: Float32Array;
  private readonly atribExtra: THREE.InstancedBufferAttribute;
  private readonly m = new THREE.Matrix4();
  private plantasY: Float32Array = new Float32Array(0);
  private versao = -1;
  private listaPlantas: readonly Planta[] | null = null;

  constructor(cena: THREE.Object3D) {
    const geo = new THREE.BufferGeometry();
    const base = geometriaPonto();
    for (const nome of Object.keys(base.attributes)) geo.setAttribute(nome, base.attributes[nome]);
    this.extra = new Float32Array(MAX_MANCHA_VIVOS * 2);
    this.atribExtra = new THREE.InstancedBufferAttribute(this.extra, 2);
    this.atribExtra.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aExtra', this.atribExtra);
    const malha = new THREE.InstancedMesh(geo, materialPonto('mancha-vivos', true), MAX_MANCHA_VIVOS);
    malha.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    malha.name = 'mancha-vivos';
    malha.renderOrder = ORDEM_MANCHA;
    malha.castShadow = false;
    malha.receiveShadow = false;
    // Os pontos andam com a criatura: sem corte pela esfera (uma chamada só, poucos triângulos).
    malha.frustumCulled = false;
    malha.count = 0;
    this.malha = malha;
    cena.add(malha);
  }

  /** Reescreve as instâncias do quadro. Devolve quantas. */
  atualizar(f: FontesVivos): number {
    let n = 0;
    const poe = (x: number, y: number, z: number, raio: number, forca: number, anda: number): void => {
      if (n >= MAX_MANCHA_VIVOS || raio <= 0) return;
      // A escala y leva a altura das camadas (o shader lê com `MANCHA_EXTRA`).
      const g = f.grama ? camadasDaGrama(f.grama(x, z)) : 1;
      this.m.makeScale(raio, g, raio).setPosition(x, y, z);
      this.m.toArray(this.malha.instanceMatrix.array as Float32Array, n * 16);
      this.extra[n * 2] = forca;
      this.extra[n * 2 + 1] = anda;
      n++;
    };
    const inclina = SOL_MANCHA.inclina * SOL_MANCHA.sol;
    for (const b of f.bichos ?? []) {
      const r = RAIO_VIVO[b.esp];
      if (!r || b.estado === 'escondido') continue;
      const chao = f.altura(b.x, b.z);
      const alto = Math.max(0, (b.poleiroY != null ? b.poleiroY - chao : 0) + b.voo);
      const v = sombraDoVoo(alto);
      poe(b.x, chao, b.z, r * v.raio, v.forca, alto * inclina);
    }
    for (const s of f.seres ?? []) {
      const r = RAIO_VIVO[s.esp];
      if (!r || s.estado === 'no_tronco' || s.sobe > 0.15) continue;
      const alto = s.esp === 'esquilo' ? 0 : Math.max(0, s.alto);
      const v = sombraDoVoo(alto);
      poe(s.x, f.altura(s.x, s.z), s.z, r * v.raio, v.forca, alto * inclina);
    }
    const plantas = f.plantas ?? [];
    if (plantas !== this.listaPlantas || f.versaoPlantas !== this.versao) {
      this.listaPlantas = plantas;
      this.versao = f.versaoPlantas ?? -1;
      this.plantasY = new Float32Array(plantas.length);
      plantas.forEach((p, i) => { this.plantasY[i] = f.altura(p.x, p.z); });
    }
    for (let i = 0; i < plantas.length; i++) {
      const p = plantas[i];
      poe(p.x, this.plantasY[i], p.z, raioDaRasteira(p), 1, 0);
    }
    this.malha.count = n;
    this.malha.instanceMatrix.needsUpdate = true;
    this.atribExtra.needsUpdate = true;
    return n;
  }

  descartar(): void {
    this.malha.removeFromParent();
    this.malha.geometry.dispose();
  }
}
