import * as THREE from 'three';
import {
  DEFS_MICRO, Microfauna, type Bicho, type Comido, type ContextoMicro, type EspecieMicro, type JogadorMicro, type MundoMicro,
} from './sim/microfauna';

/**
 * MICROFAUNA (E3d): o desenho e a ligação. A regra é `sim/microfauna.ts`.
 * Cenário barato, em TRÊS chamadas com teto (o pool da sim tem no máximo
 * `populacao.max` bichos):
 * - **pontos** (`THREE.Points`): a nuvem de insetos (sempre pontos, 7 por
 *   nuvem) e, de longe (além de `desenho.perto_m`), todo bicho vira um ponto;
 * - **formas** (`InstancedMesh` de um icosaedro): de perto, cada bicho é um
 *   corpo mínimo com a proporção e a cor da espécie (a cigarra um pouco
 *   grande demais, para se ver);
 * - **buracos** (`InstancedMesh` de um disco escuro): a toca do rato, visível
 *   mesmo com o rato escondido.
 * Sem sombra, sem textura.
 */

export interface MundoMicroView extends MundoMicro {
  /** Altura visível do chão (ou da água) no ponto (m, mundo). */
  altura(x: number, z: number): number;
}

export interface MicrofaunaView {
  /** Um quadro; devolve o que ela comeu. */
  quadro(dt: number, j: JogadorMicro, ctx: ContextoMicro, m: MundoMicroView, pouso: { x: number; z: number } | null): Comido[];
  /** Mira automática do bote (m, mundo), ou `null`. */
  alvoDoBote(de: { x: number; z: number }, dir: { x: number; z: number }, alcance: number, ctx: ContextoMicro): { x: number; z: number } | null;
  /** Botão de teste: rato, pássaro, lagartixa, sapo e peixe em volta dela. */
  chamar(x: number, z: number, m: MundoMicroView): number;
  readonly sim: Microfauna;
  estado(): Record<string, unknown>;
}

/** Forma (meio-eixos, m) e cor de cada espécie; `alto` é a altura do corpo acima do chão. */
const FORMA: Record<EspecieMicro, { e: [number, number, number]; cor: number; alto: number }> = {
  insetos: { e: [0.03, 0.03, 0.03], cor: 0x26261e, alto: 0.6 },
  cigarra: { e: [0.08, 0.05, 0.05], cor: 0x3d4a24, alto: 1.1 },
  rato: { e: [0.15, 0.08, 0.08], cor: 0x6e6258, alto: 0.07 },
  passaro: { e: [0.12, 0.09, 0.08], cor: 0x8a5a36, alto: 0.09 },
  lagartixa: { e: [0.18, 0.035, 0.05], cor: 0x6f7d3a, alto: 0.04 },
  sapo: { e: [0.09, 0.065, 0.09], cor: 0x4f6b2e, alto: 0.06 },
  peixe: { e: [0.2, 0.055, 0.07], cor: 0xb8c2c8, alto: -0.07 },
  lagostim: { e: [0.12, 0.045, 0.07], cor: 0x9a3b24, alto: -0.1 },
};

const MAX = DEFS_MICRO.populacao.max;
const PONTOS_NUVEM = 7;
const MAX_PONTOS = MAX * PONTOS_NUVEM;
const MAX_BURACOS = 32;

export function criarMicrofaunaView(scene: THREE.Scene, semente: number): MicrofaunaView {
  const sim = new Microfauna(semente);
  const D = DEFS_MICRO.desenho;

  const formas = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), MAX);
  formas.name = 'microfauna-formas';
  formas.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  formas.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  formas.frustumCulled = false;
  formas.castShadow = false;
  formas.receiveShadow = false;
  formas.count = 0;

  const posPontos = new Float32Array(MAX_PONTOS * 3);
  const corPontos = new Float32Array(MAX_PONTOS * 3);
  const geoPontos = new THREE.BufferGeometry();
  geoPontos.setAttribute('position', new THREE.BufferAttribute(posPontos, 3).setUsage(THREE.DynamicDrawUsage));
  geoPontos.setAttribute('color', new THREE.BufferAttribute(corPontos, 3).setUsage(THREE.DynamicDrawUsage));
  geoPontos.setDrawRange(0, 0);
  const pontos = new THREE.Points(geoPontos, new THREE.PointsMaterial({ size: D.ponto_m, vertexColors: true, sizeAttenuation: true }));
  pontos.name = 'microfauna-pontos';
  pontos.frustumCulled = false;

  const disco = new THREE.CircleGeometry(0.15, 8);
  disco.rotateX(-Math.PI / 2);
  const buracos = new THREE.InstancedMesh(disco, new THREE.MeshBasicMaterial({ color: 0x1a140f }), MAX_BURACOS);
  buracos.name = 'microfauna-buracos';
  buracos.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  buracos.frustumCulled = false;
  buracos.count = 0;
  scene.add(formas, pontos, buracos);

  const cores = new Map<EspecieMicro, THREE.Color>();
  for (const e of Object.keys(FORMA) as EspecieMicro[]) cores.set(e, new THREE.Color(FORMA[e].cor));
  const o = new THREE.Object3D();
  /** A altura do chão de cada bicho (só reconsulta quando ele anda). */
  const alturas = new Map<string, { x: number; z: number; y: number }>();
  const alturaDe = (b: Bicho, x: number, z: number, m: MundoMicroView): number => {
    const a = alturas.get(b.id);
    if (a && Math.abs(a.x - x) < 0.05 && Math.abs(a.z - z) < 0.05) return a.y;
    const y = m.altura(x, z);
    alturas.set(b.id, { x, z, y });
    return y;
  };
  let tempo = 0;
  let ultimos: { formas: number; pontos: number; buracos: number } = { formas: 0, pontos: 0, buracos: 0 };

  const ponto = (i: number, x: number, y: number, z: number, c: THREE.Color): void => {
    posPontos[i * 3] = x; posPontos[i * 3 + 1] = y; posPontos[i * 3 + 2] = z;
    corPontos[i * 3] = c.r; corPontos[i * 3 + 1] = c.g; corPontos[i * 3 + 2] = c.b;
  };

  return {
    sim,
    quadro(dt, j, ctx, m, pouso) {
      tempo += dt;
      const comidos = sim.passo(dt, j, ctx, m, pouso);
      for (const c of comidos) alturas.delete(c.id);
      if (alturas.size > MAX * 4) alturas.clear();
      let nf = 0, np = 0, nb = 0;
      for (const b of sim.bichos.values()) {
        const f = FORMA[b.esp];
        const cor = cores.get(b.esp)!;
        if (b.buraco && nb < MAX_BURACOS) {
          o.position.set(b.refX, alturaDe({ ...b, id: b.id + ':b' }, b.refX, b.refZ, m) + 0.012, b.refZ);
          o.rotation.set(0, 0, 0);
          o.scale.setScalar(1);
          o.updateMatrix();
          buracos.setMatrixAt(nb++, o.matrix);
        }
        if (b.estado === 'escondido') continue;
        const t = tempo + b.fase * 10;
        const chao = alturaDe(b, b.x, b.z, m);
        const longe = Math.hypot(b.x - j.x, b.z - j.z) > D.perto_m;
        if (b.esp === 'insetos') {
          // A nuvem: pontos girando baixo sobre o lugar.
          for (let k = 0; k < PONTOS_NUVEM && np < MAX_PONTOS; k++) {
            const a = t * (1.3 + k * 0.17) + k * 0.9;
            const r = 0.25 + 0.12 * Math.sin(t * 0.7 + k);
            ponto(np++, b.x + Math.cos(a) * r, chao + f.alto + 0.25 * Math.sin(t * 1.9 + k * 1.3), b.z + Math.sin(a) * r, cor);
          }
          continue;
        }
        // Movimento mínimo: a cigarra voa em volta, o sapo pula ao fugir, o peixe ondula.
        let x = b.x, z = b.z, y = chao + f.alto + b.voo;
        if (b.esp === 'cigarra') {
          x += Math.cos(t * 0.8) * 0.6;
          z += Math.sin(t * 1.1) * 0.6;
          y += 0.3 * Math.sin(t * 2.3);
        } else if (b.estado === 'fugindo' && (b.esp === 'sapo' || b.esp === 'rato')) {
          y += Math.abs(Math.sin(t * 14)) * 0.12;
        }
        if (longe) {
          if (np < MAX_PONTOS) ponto(np++, x, y, z, cor);
          continue;
        }
        if (nf >= MAX) continue;
        const rumo = b.estado === 'fugindo' ? Math.atan2(b.refZ - b.z, b.refX - b.x) : b.fase * Math.PI * 2 + 0.3 * Math.sin(t * 0.4);
        o.position.set(x, y, z);
        o.rotation.set(0, -rumo, 0);
        o.scale.set(f.e[0], f.e[1], f.e[2]);
        o.updateMatrix();
        formas.setMatrixAt(nf, o.matrix);
        formas.setColorAt(nf, cor);
        nf++;
      }
      formas.count = nf;
      formas.visible = nf > 0;
      formas.instanceMatrix.needsUpdate = true;
      if (formas.instanceColor) formas.instanceColor.needsUpdate = true;
      buracos.count = nb;
      buracos.visible = nb > 0;
      buracos.instanceMatrix.needsUpdate = true;
      geoPontos.setDrawRange(0, np);
      pontos.visible = np > 0;
      (geoPontos.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (geoPontos.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      ultimos = { formas: nf, pontos: np, buracos: nb };
      return comidos;
    },
    alvoDoBote(de, dir, alcance, ctx) {
      // O voo do bote dura ~0,5 s (`acoes.json`, fases do pulo): mira onde o bicho vai estar.
      return sim.alvoDoBote(de, dir, alcance, 0.5, ctx);
    },
    chamar(x, z, m) {
      return sim.chamar(x, z, m);
    },
    estado() {
      return { ...sim.estado(), desenho: { ...ultimos } };
    },
  };
}
