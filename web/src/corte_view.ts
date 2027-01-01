/**
 * O DESENHO DO CORTE (VF1e): o entalhe no tronco de pé, a árvore que tomba e o que fica no chão. Nenhuma regra mora aqui.
 *
 * - **No chão:** o toco, o tronco e a copa são itens da flora, com as malhas de `sim/arvore_cortada`, num grupo só.
 * - **Tombando:** as mesmas malhas, com os vértices numa cópia: começam na árvore de pé e, perto do chão, passam à forma
 *   deitada. Depois da batida balançam (`sim/balanco_baque`); no fim os dois desenhos são iguais, e um dá lugar ao outro.
 */
import * as THREE from 'three';
import { massaDaCopa } from './copa_t3_view';
import type { CenaFlora } from './flora_detalhada';
import { balancar, campoDaMalha, type Balanco } from './sim/balanco_baque';
import { deitando, giroCortado, vestirEmPe, type MedidaCortada } from './sim/arvore_cortada';
import { CORTE_DA_MADEIRA } from './sim/caidos_malha';
import { itensDaCortada, poseNaQueda, type Desenhada, type Entalhe, type Queda } from './sim/corte';
import { comporInclinado, type ItemFlora } from './sim/flora_plano';
import { invalidarSombra } from './sombra_cache';
import { hexToLinear } from './world';

/** Uma árvore derrubada: como caiu e como se desenhava. */
export interface Cortada { queda: Queda; desenho: Desenhada }
/** Uma de pé com entalhes: o pé, a altura do corte e o raio do tronco ali (m), a casca dele (`cascaDaArvore`) e os golpes. */
export interface Entalhada { x: number; y: number; z: number; h: number; raio: number; casca: (h: number, lado: number) => [number, number]; entalhes: readonly Entalhe[] }

type Montar = (itens: readonly ItemFlora[]) => CenaFlora | null;
/** Folga (m) da caixa da que tomba em volta da malha: o cartão da copa é maior na sombra que na tela. */
const FOLGA_DA_CAIXA = 0.4;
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

/** A luz da copa em massa com a árvore de pé, nos eixos da deitada: lá, o alto dela é +X. */
function massaDeLado(de: Float32Array): Float32Array<ArrayBuffer> {
  const emPe = new Float32Array(de.length);
  for (let i = 0; i < de.length; i += 3) emPe.set([-de[i + 1], de[i], de[i + 2]], i);
  const m = massaDaCopa(new THREE.BufferAttribute(emPe, 3)).array as Float32Array<ArrayBuffer>;
  for (let i = 0; i < m.length; i += 4) m.set([m[i + 1], -m[i]], i);
  return m;
}

/** Uma peça da que tomba: a malha própria, de onde os vértices saem e aonde chegam. */
interface PecaCaindo { malha: THREE.InstancedMesh; passa: { nome: string; de: Float32Array<ArrayBuffer>; ate: Float32Array<ArrayBuffer> }[]; escala: number; divididos: string[] }

/** A árvore que tomba. */
export interface Tombo {
  /** Desenha-a no ponto do caminho (`girarNaQueda`). */
  por(caminho: { angulo: number; parte: number }): void;
  /** Já no chão, `t` s depois da batida. */
  balancar(b: Balanco, t: number): void;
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
  function separar(inst: THREE.InstancedMesh, eCopa: boolean, medida: MedidaCortada, { queda, desenho }: Cortada): PecaCaindo | null {
    const comum = inst.geometry, emPe = comum.userData.emPe as Float32Array | undefined, p = comum.getAttribute('position');
    if (!emPe || p.count * 3 !== emPe.length) return null;
    const ate = new Float32Array(emPe.length);
    for (let i = 0; i < p.count; i++) ate.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
    const { k, sobra } = giroCortado(desenho.giro, Math.atan2(-Math.sin(queda.rumo), Math.cos(queda.rumo)));
    const curva = desenho.curva && { ...desenho.curva, comprimento: eCopa ? -desenho.curva.comprimento : desenho.curva.comprimento };
    const deitada = queda.escala * medida.k, de = vestirEmPe(emPe, medida, { largura: desenho.largura / deitada, altura: desenho.altura / deitada, sobra, curva, giro: k }) as Float32Array<ArrayBuffer>, escala = eCopa ? deitada : queda.escala;
    // A malha da copa é a do tamanho de pé.
    if (eCopa) for (let i = 0; i < de.length; i++) de[i] /= medida.k;
    const geo = new THREE.BufferGeometry(), passa: PecaCaindo['passa'] = [{ nome: 'position', de, ate }];
    // A luz da copa em massa (ARTÍSTICO) também vai da de pé à da deitada; feita sempre, porque o MODO pode trocar no meio.
    if (comum.hasAttribute('aT3')) passa.push({ nome: 'aMassaT3', de: massaDeLado(de), ate: massaDaCopa(new THREE.BufferAttribute(ate, 3)).array as Float32Array<ArrayBuffer> });
    const divididos = Object.keys(comum.attributes).filter((nome) => !passa.some((p) => p.nome === nome));
    geo.name = `${comum.name}:tomba`;
    for (const nome of divididos) geo.setAttribute(nome, comum.getAttribute(nome));
    for (const p of passa) geo.setAttribute(p.nome, new THREE.BufferAttribute(p.de.slice(), p.nome === 'position' ? 3 : 4).setUsage(THREE.DynamicDrawUsage));
    const malha = new THREE.InstancedMesh(geo, inst.material, 1);
    malha.name = `corte:${comum.name}`;
    malha.instanceColor = new THREE.InstancedBufferAttribute((inst.instanceColor!.array as Float32Array).slice(0, 3), 3);
    if (inst.customDepthMaterial) malha.customDepthMaterial = inst.customDepthMaterial;
    malha.castShadow = malha.receiveShadow = true;
    malha.frustumCulled = false;
    // A sombra dela se redesenha todo quadro, só no lugar dela: o mapa do sol segue no ritmo dele.
    malha.userData.sombraDinamica = true;
    palco.add(malha);
    return { malha, passa, escala, divididos };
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
      const [, ...itens] = itensDaCortada(c.queda, c.desenho), comum = montar(itens);
      if (!comum) return null;
      const pecas: PecaCaindo[] = [];
      for (const { malha, tipo } of itens) {
        const inst = comum.grupo.children.find((o) => o.userData.malha === malha) as THREE.InstancedMesh | undefined, peca = inst && separar(inst, tipo === 'copa_caida', medida, c);
        if (peca) pecas.push(peca);
      }
      comum.descartar();
      let forma = -1, campos: Float32Array[] | null = null;
      /** Onde ela está agora: é por aqui que a sombra sabe o lugar dela no mapa. */
      const medir = (p: PecaCaindo, outraForma: boolean): void => {
        if (outraForma) p.malha.geometry.computeBoundingBox();
        p.malha.computeBoundingBox();
        p.malha.boundingBox!.expandByScalar(FOLGA_DA_CAIXA);
      };
      return {
        por(caminho) {
          const b = deitando(caminho.parte);
          const { x, y, z, giro, inclina } = poseNaQueda(c.queda, c.desenho, medida, caminho), { x: px, z: pz } = c.desenho;
          for (const p of pecas) {
            const e = p.escala;
            // A instância não sai do pé: é pelo lugar dela que o shader sorteia as folhas que o outono tira. Quem anda é a malha.
            comporInclinado(p.malha.instanceMatrix.array as Float32Array, 0, px, 0, pz, giro, ...inclina, e, e, e);
            p.malha.instanceMatrix.needsUpdate = true;
            p.malha.position.set(x - px, y, z - pz);
            if (b !== forma) for (const { nome, de, ate } of p.passa) {
              const a = p.malha.geometry.getAttribute(nome) as THREE.BufferAttribute, v = a.array as Float32Array;
              for (let i = 0; i < v.length; i++) v[i] = de[i] + (ate[i] - de[i]) * b;
              a.needsUpdate = true;
            }
            medir(p, b !== forma);
          }
          forma = b;
        },
        balancar(b, t) {
          campos ??= pecas.map((p) => campoDaMalha(b, p.passa[0].ate, p.escala));
          for (const [k, p] of pecas.entries()) {
            const a = p.malha.geometry.getAttribute('position') as THREE.BufferAttribute;
            balancar(b, t, p.passa[0].ate, campos[k], p.escala, a.array as Float32Array);
            a.needsUpdate = true;
            medir(p, true);
          }
        },
        soltar() {
          for (const p of pecas) {
            p.malha.removeFromParent();
            // Os atributos divididos são da malha comum: só os que passam são daqui.
            for (const nome of p.divididos) p.malha.geometry.deleteAttribute(nome);
            p.malha.geometry.dispose();
            p.malha.dispose();
          }
        },
      };
    },
  };
}
