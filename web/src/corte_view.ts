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
/** Uma de pé com entalhes: o pé, a altura do corte e o raio do tronco ali (m), a casca dele (`cascaDaArvore`) e os golpes. */
export interface Entalhada { x: number; y: number; z: number; h: number; raio: number; casca: (h: number, lado: number) => [number, number]; entalhes: readonly Entalhe[] }

type Montar = (itens: readonly ItemFlora[]) => CenaFlora | null;
/** De quanto em quanto (s) a sombra segue a árvore que tomba: a cadência do mapa. */
const SOMBRA_S = 0.13;
/** O entalhe: até onde ele vai em volta do tronco (rad, de cada lado), em quantos pedaços, quanto sai da casca e quanto acima do corte fica, livre das raízes (m). */
const BOCA = { abre: 1.7, pedacos: 14, sai: 0.05, sobe: 0.14 } as const;

/** A boca de cada corte: uma lente rente à casca, do lado de onde o golpe veio, de madeira clara e com o fundo escuro. */
function malhaDosEntalhes(lista: readonly Entalhada[]): THREE.BufferGeometry {
  const v: number[] = [], c: number[] = [], claro = hexToLinear(CORTE_DA_MADEIRA.cerne), fundo = hexToLinear(CORTE_DA_MADEIRA.anel);
  for (const { x, y, z, h, raio, casca, entalhes } of lista) for (const [i, [rumo]] of entalhes.entries()) {
    // Cada golpe um tanto acima ou abaixo do outro.
    const alto = 0.06 + 0.25 * raio, meio = h + BOCA.sobe + 0.9 * alto * i;
    const por = (k: number, lado: number): void => {
      const a = (k / BOCA.pedacos) * 2 - 1, em = meio + lado * alto * Math.cos((a * Math.PI) / 2), para = rumo + Math.PI + a * BOCA.abre, [px, pz] = casca(em, para), sai = lado ? BOCA.sai : BOCA.sai / 2;
      v.push(x + px + Math.cos(para) * sai, y + em, z + pz + Math.sin(para) * sai);
      c.push(...(lado ? claro : fundo));
    };
    for (let k = 0; k < BOCA.pedacos; k++) for (const lado of [1, -1]) {
      for (const [q, l] of [[k, 0], [k, lado], [k + 1, 0], [k + 1, 0], [k, lado], [k + 1, lado]]) por(q, l);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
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
  const boca = new THREE.Mesh(malhaDosEntalhes([]), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  boca.name = 'corte:entalhes';
  boca.visible = false;
  boca.receiveShadow = true;
  palco.add(boca);

  /** A peça do item, tirada do desenho comum da flora: divide tudo com ele, menos a posição. */
  function separar(inst: THREE.InstancedMesh, centro: number, medida: MedidaCortada, { queda, desenho }: Cortada): PecaCaindo | null {
    const comum = inst.geometry, emPe = comum.userData.emPe as Float32Array | undefined, p = comum.getAttribute('position');
    if (!emPe || p.count * 3 !== emPe.length) return null;
    const ate = new Float32Array(emPe.length);
    for (let i = 0; i < p.count; i++) ate.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
    const { k, sobra } = giroCortado(desenho.giro, Math.atan2(-Math.sin(queda.rumo), Math.cos(queda.rumo)));
    const curva = desenho.curva && { ...desenho.curva, comprimento: centro ? -desenho.curva.comprimento : desenho.curva.comprimento };
    const deitada = queda.escala * medida.k, de = vestirEmPe(emPe, medida, { largura: desenho.largura / deitada, altura: desenho.altura / deitada, sobra, curva, giro: k }, centro);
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
      boca.geometry.dispose();
      boca.geometry = malhaDosEntalhes(lista);
      boca.visible = lista.length > 0;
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
