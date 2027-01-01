/**
 * O DESENHO DO CORTE (VF1e): o entalhe no tronco de pé, a árvore que tomba e o que fica no chão. Nenhuma regra mora aqui.
 *
 * - **No chão:** o toco, o tronco e a copa são itens da flora, com as malhas de `sim/arvore_cortada`, num grupo só.
 * - **Tombando:** as mesmas malhas, com os vértices numa cópia: começam na árvore de pé e, perto do chão, passam à forma
 *   deitada. No fim os dois desenhos são iguais, e um dá lugar ao outro.
 */
import * as THREE from 'three';
import type { CenaFlora } from './flora_detalhada';
import { deitando, giroCortado, vestirEmPe, type MedidaCortada } from './sim/arvore_cortada';
import { CORTE_DA_MADEIRA, RECENTE } from './sim/caidos_malha';
import { itensDaCortada, poseNaQueda, type Desenhada, type Entalhe, type Queda } from './sim/corte';
import { comporInclinado, type ItemFlora } from './sim/flora_plano';
import { invalidarSombra } from './sombra_cache';
import { hexToLinear } from './world';

/** Uma árvore derrubada: como caiu e como se desenhava. */
export interface Cortada { queda: Queda; desenho: Desenhada }
/** Uma de pé com entalhes: o lugar e a altura do corte, o raio do tronco ali e os golpes. */
export interface Entalhada { x: number; y: number; z: number; raio: number; entalhes: readonly Entalhe[] }

type Montar = (itens: readonly ItemFlora[]) => CenaFlora | null;
/** De quanto em quanto (s) a sombra segue a árvore que tomba: a cadência do mapa. */
const SOMBRA_S = 0.13;
/** Os entalhes que se desenham ao mesmo tempo. */
const MAX_ENTALHES = 48;

/** A boca do corte: uma lente na casca, de um lado do tronco, clara nos lábios e escura no fundo. */
function malhaDoEntalhe(): THREE.BufferGeometry {
  const N = 12, ABRE = 1.05, ALTO = 0.5, v: number[] = [], c: number[] = [], n: number[] = [];
  const claro = hexToLinear(CORTE_DA_MADEIRA.cerne), fundo = hexToLinear(CORTE_DA_MADEIRA.casca);
  const por = (k: number, lado: number): void => {
    const a = ((k / N) * 2 - 1) * ABRE, h = lado * ALTO * Math.cos((a / ABRE) * (Math.PI / 2)), r = lado ? 1.05 : 1.01;
    v.push(Math.cos(a) * r, h, Math.sin(a) * r);
    n.push(Math.cos(a) * 0.8, -lado * 0.6, Math.sin(a) * 0.8);
    c.push(...(lado ? claro : fundo));
  };
  for (let k = 0; k < N; k++) for (const lado of [1, -1]) {
    const faces: [number, number][] = [[k, 0], [k, lado], [k + 1, 0], [k + 1, 0], [k, lado], [k + 1, lado]];
    for (let t = 0; t < 6; t += 3) for (const q of lado > 0 ? [0, 1, 2] : [0, 2, 1]) por(...faces[t + q]);
  }
  const g = new THREE.BufferGeometry();
  for (const [nome, d] of [['position', v], ['normal', n], ['color', c]] as const) g.setAttribute(nome, new THREE.Float32BufferAttribute(d, 3));
  return g;
}

/** Uma peça da que tomba: a malha própria, de onde os vértices saem e aonde chegam. */
interface PecaCaindo { malha: THREE.InstancedMesh; de: Float32Array; ate: Float32Array; centro: number; divididos: string[] }

/** A árvore que tomba. */
export interface Tombo {
  /** Desenha-a no ponto do caminho (`girarNaQueda`). */
  por(caminho: { angulo: number; parte: number }, dt: number): void;
  soltar(): void;
}

export function criarCorteView(palco: THREE.Object3D) {
  let noChao: CenaFlora | null = null;
  const boca = new THREE.InstancedMesh(malhaDoEntalhe(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), MAX_ENTALHES);
  boca.name = 'corte:entalhes';
  boca.count = 0;
  boca.visible = false;
  boca.receiveShadow = true;
  palco.add(boca);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), esc = new THREE.Vector3();

  /** A peça do item, tirada do desenho comum da flora: divide tudo com ele, menos a posição. */
  function separar(inst: THREE.InstancedMesh, centro: number, medida: MedidaCortada, { queda, desenho }: Cortada): PecaCaindo | null {
    const comum = inst.geometry, emPe = comum.userData.emPe as Float32Array | undefined, p = comum.getAttribute('position');
    if (!emPe || p.count * 3 !== emPe.length) return null;
    const ate = new Float32Array(emPe.length);
    for (let i = 0; i < p.count; i++) ate.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
    const { k, sobra } = giroCortado(desenho.giro, Math.atan2(-Math.sin(queda.rumo), Math.cos(queda.rumo)));
    const curva = desenho.curva && { ...desenho.curva, comprimento: centro ? -desenho.curva.comprimento : desenho.curva.comprimento };
    const de = vestirEmPe(emPe, medida, { largura: desenho.largura / desenho.altura, sobra, curva, giro: k }, centro);
    const geo = new THREE.BufferGeometry(), divididos = Object.keys(comum.attributes).filter((nome) => nome !== 'position');
    geo.name = `${comum.name}:tomba`;
    for (const nome of divididos) geo.setAttribute(nome, comum.getAttribute(nome));
    geo.setAttribute('position', new THREE.BufferAttribute(de.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    const malha = new THREE.InstancedMesh(geo, inst.material, 1);
    malha.name = `corte:${comum.name}`;
    malha.instanceColor = new THREE.InstancedBufferAttribute((inst.instanceColor!.array as Float32Array).slice(0, 3), 3);
    if (inst.customDepthMaterial) malha.customDepthMaterial = inst.customDepthMaterial;
    malha.castShadow = malha.receiveShadow = true;
    malha.frustumCulled = false;
    palco.add(malha);
    return { malha, de, ate, centro, divididos };
  }

  return {
    /** Tudo o que está deitado na janela. */
    deitadas(lista: readonly Cortada[], tocos: readonly Cortada[], montar: Montar): void {
      const itens = [...lista.flatMap((c) => itensDaCortada(c.queda, c.desenho)), ...tocos.map((c) => itensDaCortada(c.queda, c.desenho)[0])];
      const antes = noChao;
      noChao = itens.length ? montar(itens) : null;
      if (noChao) {
        noChao.grupo.name = 'corte:no-chao';
        palco.add(noChao.grupo);
      }
      antes?.descartar();
      if (antes || noChao) invalidarSombra('corte');
    },
    entalhes(lista: readonly Entalhada[]): void {
      let n = 0;
      for (const a of lista) for (const [i, [rumo]] of a.entalhes.entries()) {
        if (n >= MAX_ENTALHES) break;
        // Do lado de onde o golpe veio; cada um um tanto acima ou abaixo do outro.
        pos.set(a.x, a.y + (i % 2 ? 0.06 : -0.02) * (1 + Math.floor(i / 2)), a.z);
        q.setFromAxisAngle(Y, Math.PI - rumo);
        boca.setMatrixAt(n++, m.compose(pos, q, esc.set(a.raio, 0.1 + 0.25 * a.raio, a.raio)));
      }
      boca.count = n;
      boca.visible = n > 0;
      boca.instanceMatrix.needsUpdate = true;
      boca.computeBoundingSphere();
    },
    /** Começa o tombo: com as malhas já prontas, sem custo à vista. `null`: a flora não está carregada. */
    tombar(c: Cortada, medida: MedidaCortada, montar: Montar): Tombo | null {
      const [, tronco, copa] = itensDaCortada(c.queda, c.desenho), comum = montar([tronco, copa]);
      if (!comum) return null;
      const pecas: PecaCaindo[] = [];
      for (const [malha, centro] of [[tronco.malha, 0], [copa.malha, RECENTE.centroCopa]] as const) {
        const inst = comum.grupo.children.find((o) => o.userData.malha === malha) as THREE.InstancedMesh | undefined, peca = inst && separar(inst, centro, medida, c);
        if (peca) pecas.push(peca);
      }
      comum.descartar();
      let forma = -1, espera = 0;
      return {
        por(caminho, dt) {
          const b = deitando(caminho.parte);
          for (const p of pecas) {
            const { x, y, z, giro, inclina } = poseNaQueda(c.queda, c.desenho, medida, caminho, p.centro), e = c.queda.escala;
            comporInclinado(p.malha.instanceMatrix.array as Float32Array, 0, x, y, z, giro, ...inclina, e, e, e);
            p.malha.instanceMatrix.needsUpdate = true;
            if (b === forma) continue;
            const a = p.malha.geometry.getAttribute('position') as THREE.BufferAttribute, v = a.array as Float32Array;
            for (let i = 0; i < v.length; i++) v[i] = p.de[i] + (p.ate[i] - p.de[i]) * b;
            a.needsUpdate = true;
          }
          forma = b;
          if ((espera -= dt) > 0) return;
          espera = SOMBRA_S;
          invalidarSombra('corte');
        },
        soltar() {
          for (const p of pecas) {
            p.malha.removeFromParent();
            // Os atributos divididos são da malha comum: só a posição é daqui.
            for (const nome of p.divididos) p.malha.geometry.deleteAttribute(nome);
            p.malha.geometry.dispose();
            p.malha.dispose();
          }
          invalidarSombra('corte');
        },
      };
    },
  };
}
