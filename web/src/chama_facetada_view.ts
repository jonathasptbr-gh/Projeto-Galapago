/**
 * A CHAMA DO ARTÍSTICO: duas lâminas cruzadas que tremulam, nas células que ardem mais perto do foco da câmera (até `MAX_CHAMAS`). A
 * altura é a do que queima, na mesma proporção da chama do Natural (`porteDaChama`); o resto do incêndio é cor no chão (`queima_chao`).
 */
import * as THREE from 'three';
import { mostrarSeTem } from './malhas_vazias';
import type { CampoDaChama } from './sim/chama';
import { PORTE, porteDaChama } from './sim/chama_altura';
import { smoothstep } from './sim/rng';
import { subirAte } from './subir_atributo';

export const MAX_CHAMAS = 48;
const REFRESCO_S = 1 / 6;
/** A lâmina cheia da planta de `h` m: o porte da chama do Natural, e a da árvore ainda acima, como a língua rara dela. */
export const alturaDaLamina = (h: number): number => porteDaChama(h) * (0.75 + 0.3 * smoothstep(...PORTE.rara, h));
/** Menos calor que isto não dá lâmina. */
const FRIA = 0.05;

function hash01(x: number, z: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** Duas lâminas verticais cruzadas, base larga e ponta fina (losango alto). A brasa no ar (`fogo_view`) é a mesma, miúda. */
export function geometriaDaLamina(): THREE.BufferGeometry {
  const p: number[] = [];
  for (const [ax, az] of [[1, 0], [0, 1]]) {
    const v = (s: number, y: number): number[] => [ax * s, y, az * s];
    p.push(...v(-0.5, 0), ...v(0.5, 0), ...v(0, 1));
    p.push(...v(-0.32, 0.15), ...v(0.32, 0.15), ...v(0, 0.75));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

/** A malha das lâminas, vazia e escondida, com a esfera do recorte que quem a enche move. */
export function malhaDeLaminas(nome: string, quantas: number): THREE.InstancedMesh {
  const malha = new THREE.InstancedMesh(geometriaDaLamina(), new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }), quantas);
  malha.name = nome;
  malha.setColorAt(0, new THREE.Color(1, 1, 1));
  malha.count = 0;
  mostrarSeTem(malha);
  // A esfera segue o fogo de agora: fora da vista ele não custa desenho.
  malha.boundingSphere = new THREE.Sphere();
  malha.renderOrder = 3;
  return malha;
}

export interface ChamaFacetada {
  /** As chamas de agora; `null`: nenhuma. `foco` em metros de mundo. */
  mostrar(campo: CampoDaChama | null, tempo: number, dt: number, foco: { x: number; z: number }, alturaChao: (x: number, z: number) => number): void;
}

export function criarChamaFacetada(palco: THREE.Object3D): ChamaFacetada {
  const chamas = malhaDeLaminas('fogo:chamas', MAX_CHAMAS), esfera = chamas.boundingSphere!;
  palco.add(chamas);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), eixoY = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), esc = new THREE.Vector3(), cor = new THREE.Color(), caixa = new THREE.Box3();
  let escolhidas: number[] = [], de: CampoDaChama | null = null, espera = 0;

  function escolher({ calor, largura: L, caixa: [x0, z0, x1, z1], origem: [ox, oz] }: CampoDaChama, foco: { x: number; z: number }): void {
    const cand: [number, number][] = [];
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) if (calor[z * L + x] > FRIA) cand.push([z * L + x, (ox + x + 0.5 - foco.x) ** 2 + (oz + z + 0.5 - foco.z) ** 2]);
    cand.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    escolhidas = cand.slice(0, MAX_CHAMAS).map((c) => c[0]);
  }

  return {
    mostrar(campo, tempo, dt, foco, alturaChao) {
      if (!campo || campo.vazio) {
        if (chamas.count) { chamas.count = 0; mostrarSeTem(chamas); }
        de = null;
        return;
      }
      // Janela nova: os índices das células são outros.
      if (de !== campo || (espera -= dt) <= 0) {
        escolher(campo, foco);
        de = campo;
        espera = REFRESCO_S;
      }
      const { calor, planta, largura: L, origem: [ox, oz] } = campo;
      let n = 0, topo = 0;
      caixa.makeEmpty();
      for (const i of escolhidas) {
        if (calor[i] <= FRIA) continue;
        const cx = ox + (i % L), cz = oz + Math.floor(i / L), x = cx + 0.25 + 0.5 * hash01(cx, cz, 11), z = cz + 0.25 + 0.5 * hash01(cx, cz, 17);
        const fase = hash01(cx, cz, 23) * 6.28, treme = 0.8 + 0.2 * Math.sin(tempo * 9 + fase) + 0.1 * Math.sin(tempo * 23 + fase * 2);
        const porte = porteDaChama(planta[i]), alto = Math.max(0.05, alturaDaLamina(planta[i]) * calor[i] * treme), largo = (0.55 + 0.35 * calor[i]) * (0.7 + (0.3 * porte) / PORTE.teto);
        pos.set(x, alturaChao(x, z) - 0.02, z);
        chamas.setMatrixAt(n, m.compose(pos, q.setFromAxisAngle(eixoY, fase + tempo * 0.6), esc.set(largo, alto, largo)));
        chamas.setColorAt(n++, cor.setRGB(1.0, 0.45 + 0.125 * treme, 0.08));
        caixa.expandByPoint(pos);
        topo = Math.max(topo, alto);
      }
      if (n) caixa.getBoundingSphere(esfera).radius += 1 + topo;
      chamas.count = n;
      mostrarSeTem(chamas);
      subirAte(chamas.instanceMatrix, n);
      subirAte(chamas.instanceColor, n);
    },
  };
}
