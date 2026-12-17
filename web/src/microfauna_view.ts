import * as THREE from 'three';
import {
  DEFS_MICRO, Microfauna, type Bicho, type Comido, type ContextoMicro, type EspecieMicro, type ExtraMicro, type JogadorMicro, type MundoMicro,
} from './sim/microfauna';
import { luzDaAgua } from './agua_relevo_view';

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
 *
 * B51: mais UMA chamada para os bichos da água (`microfauna-agua`, um quad
 * por instância desenhado DEPOIS da lâmina, `ORDEM_AGUA_MICRO`): o peixe e o
 * lagostim viram uma **silhueta escura** logo abaixo da superfície (o corpo
 * opaco ficava sob a lâmina refratada, cinza na cor da água, e de longe era
 * um ponto de 13 cm) — o peixe nada em volta da casa e, de tempos em tempos,
 * dá um arranque com o flanco claro e uma **ondulação** (anel) na
 * superfície; a fuga também abre um anel, e o sapo que pula no junco
 * também. O sapo fica na linha d'água ao lado do junco (`sim.beiraDoSapo`).
 */

export interface MundoMicroView extends MundoMicro {
  /** Altura visível do chão (ou da água) no ponto (m, mundo). */
  altura(x: number, z: number): number;
}

export interface MicrofaunaView {
  /** Um quadro; devolve o que ela comeu. R18: `extra` traz os abalos e o vento que leva os voadores. */
  quadro(dt: number, j: JogadorMicro, ctx: ContextoMicro, m: MundoMicroView, pouso: { x: number; z: number } | null, extra?: ExtraMicro): Comido[];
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
  // B51: maior e mais claro (verde-amarelado), para se ler na linha d'água entre as hastes do junco.
  sapo: { e: [0.12, 0.085, 0.11], cor: 0x9bb04a, alto: 0.07 },
  peixe: { e: [0.2, 0.055, 0.07], cor: 0xb8c2c8, alto: -0.07 },
  lagostim: { e: [0.12, 0.045, 0.07], cor: 0x9a3b24, alto: -0.1 },
};

const MAX = DEFS_MICRO.populacao.max;
const PONTOS_NUVEM = 7;
const MAX_PONTOS = MAX * PONTOS_NUVEM;
const MAX_BURACOS = 32;
/** R18: a nuvem de insetos desfeita abre até (1 + isto) × o raio. */
export const NUVEM_ABRE = 5;

/** B51: depois da lâmina (3) e da faixa do junco (4). */
export const ORDEM_AGUA_MICRO = 5;
/** B51: silhueta, flanco e anel; os números da leitura sob a água. */
export const AGUA_MICRO = {
  /** Comprimento × largura da silhueta (m). */
  peixe: [0.42, 0.16] as const,
  lagostim: [0.3, 0.15] as const,
  /** Abaixo da superfície (m). */
  fundo: 0.025,
  /** Opacidade da silhueta (o peixe nada no raso; o lagostim fica no leito, mais apagado). */
  alfaPeixe: 0.72,
  alfaLagostim: 0.55,
  /** O nado em volta da casa (m) e a volta (s). */
  raioNado: 0.35,
  voltaNado: 9,
  /** Arranque: a cada 5–9 s, 0,5 s mais rápido, com o flanco claro e um anel. */
  arranqueMin: 5,
  arranqueVar: 4,
  arranqueS: 0.5,
  /** O anel: dura (s), raio final (m), opacidade inicial. */
  anelS: 1.3,
  anelRaio: 0.55,
  anelAlfa: 0.55,
} as const;
const TIPO = { peixe: 0, lagostim: 1, anel: 2 } as const;
/** Teto da chamada da água: um corpo e um anel por bicho. */
const MAX_AGUA = MAX * 2;

/**
 * B51: o arranque do peixe no instante `t` (s): `u` 0–1 dentro do arranque
 * (−1 fora) e a idade do anel do último arranque (s; `Infinity` sem anel).
 */
export function arranqueDoPeixe(t: number, fase: number): { u: number; anel: number } {
  const P = AGUA_MICRO.arranqueMin + AGUA_MICRO.arranqueVar * fase;
  const c = (((t + fase * 37) % P) + P) % P;
  return { u: c < AGUA_MICRO.arranqueS ? c / AGUA_MICRO.arranqueS : -1, anel: c < AGUA_MICRO.anelS ? c : Infinity };
}

/** B51: o pulinho do sapo parado (a cada 6–9 s, 0,35 s no ar): `u` 0–1 no ar e a idade do anel da queda (s). */
export function pulinhoDoSapo(t: number, fase: number): { u: number; anel: number } {
  const P = 6 + 3 * fase, AR = 0.35;
  const c = (((t + fase * 53) % P) + P) % P;
  return { u: c < AR ? c / AR : -1, anel: c >= AR && c - AR < AGUA_MICRO.anelS ? c - AR : Infinity };
}

function criarMalhaAgua(): { malha: THREE.InstancedMesh; dados: THREE.InstancedBufferAttribute } {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const dados = new THREE.InstancedBufferAttribute(new Float32Array(MAX_AGUA * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aDado', dados);
  const mat = new THREE.ShaderMaterial({
    name: 'microfauna-agua',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: true,
    uniforms: { uLuz: { value: luzDaAgua() }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
    vertexShader: `
      attribute vec3 aDado;
      varying vec2 vP;
      varying vec3 vDado;
      #include <fog_pars_vertex>
      void main() {
        vP = uv * 2.0 - 1.0;
        vDado = aDado;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 uLuz;
      varying vec2 vP;
      varying vec3 vDado;
      #include <fog_pars_fragment>
      void main() {
        // vP: x ao longo do corpo (+1 cabeça), y de lado; vDado: tipo, alfa, flanco.
        float alfa;
        vec3 cor;
        float luz = max(max(uLuz.r, uLuz.g), uLuz.b);
        if (vDado.x > 1.5) {
          // Anel: borda fina clara na superfície.
          float r = length(vP);
          alfa = smoothstep(0.72, 0.86, r) * (1.0 - smoothstep(0.9, 1.0, r)) * vDado.y;
          cor = vec3(0.92, 0.97, 1.0) * max(0.3, luz);
        } else {
          float corpo, rabo;
          if (vDado.x < 0.5) {
            // Peixe: fuso e cauda em leque.
            corpo = length(vec2((vP.x - 0.12) / 0.68, vP.y / 0.62));
            float t = -0.56 - vP.x;
            rabo = (t > 0.0 && t < 0.44 && abs(vP.y) < 0.25 + t * 1.6) ? 0.0 : 2.0;
          } else {
            // Lagostim: corpo comprido e as duas pinças à frente.
            corpo = length(vec2((vP.x + 0.1) / 0.72, vP.y / 0.5));
            rabo = min(length(vec2(vP.x - 0.72, abs(vP.y) - 0.5) / vec2(0.26, 0.3)), 2.0);
          }
          float d = min(corpo, rabo);
          alfa = (1.0 - smoothstep(0.75, 1.0, d)) * vDado.y;
          // Escura e fria; o flanco claro corre pelo meio no arranque.
          cor = vec3(0.04, 0.08, 0.09);
          float flanco = vDado.z * (1.0 - smoothstep(0.0, 0.45, abs(vP.y))) * step(corpo, 1.0);
          cor = mix(cor, vec3(0.85, 0.9, 0.92) * max(0.3, luz), flanco * 0.75);
          alfa = max(alfa, flanco * 0.6 * vDado.y);
        }
        if (alfa < 0.01) discard;
        gl_FragColor = vec4(cor, alfa);
        #include <fog_fragment>
      }`,
  });
  const malha = new THREE.InstancedMesh(geo, mat, MAX_AGUA);
  malha.name = 'microfauna-agua';
  malha.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  malha.frustumCulled = false;
  malha.castShadow = false;
  malha.receiveShadow = false;
  malha.renderOrder = ORDEM_AGUA_MICRO;
  malha.count = 0;
  return { malha, dados };
}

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
  const { malha: aguaMicro, dados: dadosAgua } = criarMalhaAgua();
  scene.add(formas, pontos, buracos, aguaMicro);
  /** B51: o anel de cada bicho (início em `tempo` e onde): a fuga do peixe e do lagostim, o sapo que cai no junco. */
  const aneis = new Map<string, { t0: number; x: number; y: number; z: number }>();
  const estadoAntes = new Map<string, string>();
  /** R18: a altura desenhada do pássaro (sobe da copa e desce no pouso sem saltar). */
  const alturaPassaro = new Map<string, number>();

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
  let ultimos: { formas: number; pontos: number; buracos: number; agua: number; aneis: number } = { formas: 0, pontos: 0, buracos: 0, agua: 0, aneis: 0 };

  const ponto = (i: number, x: number, y: number, z: number, c: THREE.Color): void => {
    posPontos[i * 3] = x; posPontos[i * 3 + 1] = y; posPontos[i * 3 + 2] = z;
    corPontos[i * 3] = c.r; corPontos[i * 3 + 1] = c.g; corPontos[i * 3 + 2] = c.b;
  };

  return {
    sim,
    quadro(dt, j, ctx, m, pouso, extra) {
      tempo += dt;
      const comidos = sim.passo(dt, j, ctx, m, pouso, extra);
      for (const c of comidos) alturas.delete(c.id);
      if (alturas.size > MAX * 4) alturas.clear();
      let nf = 0, np = 0, nb = 0, na = 0, nAneis = 0;
      const anel = (x: number, y: number, z: number, idade: number): void => {
        if (na >= MAX_AGUA || idade < 0 || idade >= AGUA_MICRO.anelS) return;
        const u = idade / AGUA_MICRO.anelS;
        const r = AGUA_MICRO.anelRaio * (0.25 + 0.75 * Math.sqrt(u));
        o.position.set(x, y + 0.01, z);
        o.rotation.set(0, 0, 0);
        o.scale.set(2 * r, 1, 2 * r);
        o.updateMatrix();
        aguaMicro.setMatrixAt(na, o.matrix);
        dadosAgua.setXYZ(na++, TIPO.anel, AGUA_MICRO.anelAlfa * (1 - u), 0);
        nAneis++;
      };
      for (const b of sim.bichos.values()) {
        const f = FORMA[b.esp];
        const cor = cores.get(b.esp)!;
        // B51: a ondulação na mudança de estado (fuga do peixe e do lagostim; o sapo que chega ao junco).
        const antes = estadoAntes.get(b.id);
        if (antes !== b.estado) {
          estadoAntes.set(b.id, b.estado);
          const naAgua = b.esp === 'peixe' || b.esp === 'lagostim';
          if (antes && ((naAgua && b.estado === 'fugindo') || (b.esp === 'sapo' && b.estado === 'escondido'))) {
            aneis.set(b.id, { t0: tempo, x: b.x, y: alturaDe(b, b.x, b.z, m), z: b.z });
          }
        }
        const a0 = aneis.get(b.id);
        if (a0) {
          if (tempo - a0.t0 >= AGUA_MICRO.anelS) aneis.delete(b.id);
          else anel(a0.x, a0.y, a0.z, tempo - a0.t0);
        }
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
          // R18: a nuvem levada pelo vento se desfaz — abre e se estica pelo caminho — e se junta de novo.
          const disp = b.der?.disp ?? 0, ox = b.der?.ox ?? 0, oz = b.der?.oz ?? 0;
          for (let k = 0; k < PONTOS_NUVEM && np < MAX_PONTOS; k++) {
            const a = t * (1.3 + k * 0.17) + k * 0.9;
            const r = (0.25 + 0.12 * Math.sin(t * 0.7 + k)) * (1 + NUVEM_ABRE * disp);
            const atras = 0.7 * disp * (k / (PONTOS_NUVEM - 1));
            const yk = chao + f.alto + (0.25 + 0.5 * disp) * Math.sin(t * 1.9 + k * 1.3);
            ponto(np++, b.x - ox * atras + Math.cos(a) * r, yk, b.z - oz * atras + Math.sin(a) * r, cor);
          }
          continue;
        }
        if (b.esp === 'peixe' || b.esp === 'lagostim') {
          // B51: a silhueta escura logo abaixo da superfície (sempre forma, de perto ou de longe).
          if (na >= MAX_AGUA) continue;
          const peixe = b.esp === 'peixe';
          let x = b.x, z = b.z, rumo: number, flanco = 0;
          if (b.estado === 'fugindo') {
            rumo = Math.atan2(b.refZ - b.z, b.refX - b.x);
            flanco = peixe ? 0.8 : 0;
          } else if (peixe) {
            // Nada em volta da casa; o arranque acelera a volta, acende o flanco e abre um anel.
            const ar = arranqueDoPeixe(t, b.fase);
            const w = (Math.PI * 2) / AGUA_MICRO.voltaNado * (b.fase < 0.5 ? 1 : -1);
            const fase = w * t + b.fase * 6.28 + (ar.u >= 0 ? 2.2 * Math.sin(ar.u * Math.PI * 0.5) : ar.anel < Infinity ? 2.2 : 0);
            const rN = AGUA_MICRO.raioNado * (0.7 + 0.3 * Math.sin(t * 0.37 + b.fase * 9));
            x += Math.cos(fase) * rN;
            z += Math.sin(fase) * rN;
            rumo = fase + (w > 0 ? Math.PI / 2 : -Math.PI / 2) + 0.15 * Math.sin(t * 6 + b.fase * 20);
            if (ar.u >= 0) flanco = Math.sin(ar.u * Math.PI);
            if (ar.anel < Infinity && !aneis.has(b.id)) anel(x, chao, z, ar.anel);
          } else {
            // O lagostim anda devagar no leito, quase parado.
            x += Math.cos(t * 0.11 + b.fase * 6.28) * 0.12;
            z += Math.sin(t * 0.13 + b.fase * 6.28) * 0.12;
            rumo = b.fase * Math.PI * 2 + 0.4 * Math.sin(t * 0.2);
          }
          const [L, W] = peixe ? AGUA_MICRO.peixe : AGUA_MICRO.lagostim;
          o.position.set(x, chao - AGUA_MICRO.fundo, z);
          o.rotation.set(0, -rumo, 0);
          o.scale.set(L, 1, W);
          o.updateMatrix();
          aguaMicro.setMatrixAt(na, o.matrix);
          dadosAgua.setXYZ(na++, peixe ? TIPO.peixe : TIPO.lagostim, peixe ? AGUA_MICRO.alfaPeixe : AGUA_MICRO.alfaLagostim, flanco);
          continue;
        }
        // Movimento mínimo: a cigarra voa em volta, o sapo pula ao fugir.
        let x = b.x, z = b.z, y = chao + f.alto + b.voo;
        if (b.esp === 'passaro') {
          // R18: no alto da copa (ou no chão), e a subida e a descida suaves (≤ 4 m/s).
          const alvo = (b.poleiroY ?? chao + f.alto) + b.voo;
          const antes = alturaPassaro.get(b.id);
          y = antes === undefined ? alvo : antes + Math.max(-4 * dt, Math.min(4 * dt, alvo - antes));
          alturaPassaro.set(b.id, y);
          if (b.estado === 'fugindo') y += 0.05 * Math.sin(t * 30);
        } else if (b.esp === 'cigarra') {
          x += Math.cos(t * 0.8) * 0.6;
          z += Math.sin(t * 1.1) * 0.6;
          y += 0.3 * Math.sin(t * 2.3);
        } else if (b.estado === 'fugindo' && (b.esp === 'sapo' || b.esp === 'rato')) {
          y += Math.abs(Math.sin(t * 14)) * 0.12;
        } else if (b.esp === 'sapo' && b.estado === 'livre') {
          // B51: um pulinho no lugar de tempos em tempos; caindo na água, abre um anel.
          const p = pulinhoDoSapo(t, b.fase);
          if (p.u >= 0) y += Math.sin(p.u * Math.PI) * 0.14;
          if (p.anel < Infinity && !aneis.has(b.id) && m.prof(b.x, b.z) > 0.03) anel(b.x, chao, b.z, p.anel);
        }
        if (longe) {
          if (np < MAX_PONTOS) ponto(np++, x, y, z, cor);
          continue;
        }
        if (nf >= MAX) continue;
        const rumo = b.estado === 'fugindo' ? Math.atan2((b.fugaZ ?? b.refZ) - b.z, (b.fugaX ?? b.refX) - b.x) : b.fase * Math.PI * 2 + 0.3 * Math.sin(t * 0.4);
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
      aguaMicro.count = na;
      aguaMicro.visible = na > 0;
      aguaMicro.instanceMatrix.needsUpdate = true;
      dadosAgua.needsUpdate = true;
      if (estadoAntes.size > MAX * 4) {
        for (const id of estadoAntes.keys()) if (!sim.bichos.has(id)) estadoAntes.delete(id);
      }
      if (alturaPassaro.size > MAX * 2) {
        for (const id of alturaPassaro.keys()) if (!sim.bichos.has(id)) alturaPassaro.delete(id);
      }
      for (const id of aneis.keys()) if (!sim.bichos.has(id) && tempo - aneis.get(id)!.t0 >= AGUA_MICRO.anelS) aneis.delete(id);
      ultimos = { formas: nf, pontos: np, buracos: nb, agua: na - nAneis, aneis: nAneis };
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
