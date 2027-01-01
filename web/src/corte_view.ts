/**
 * O DESENHO DO CORTE (VF1e): o entalhe no tronco de pé, a árvore que tomba e o que fica no chão. Nenhuma regra mora aqui.
 *
 * - **De pé, com o corte aberto:** o tronco dela, com a malha própria (`sim/entalhe`), no lugar do da espécie; a copa é a de sempre.
 * - **No chão:** o toco, o tronco e a copa são itens da flora, com as malhas de `sim/arvore_cortada`, num grupo só.
 * - **Tombando:** as mesmas malhas, com os vértices numa cópia: começam na árvore de pé e, perto do chão, passam à forma
 *   deitada. Depois da batida balançam (`sim/balanco_baque`); no fim os dois desenhos são iguais, e um dá lugar ao outro.
 */
import * as THREE from 'three';
import { massaDaCopa } from './copa_t3_view';
import { geometriaDaCasca, type CenaFlora } from './flora_detalhada';
import { balancar, campoDaMalha, type Balanco } from './sim/balanco_baque';
import { deitando, giroCortado, vestirEmPe, type MedidaCortada } from './sim/arvore_cortada';
import { itensDaCortada, poseNaQueda, troncoDePeDe, type Desenhada, type Queda } from './sim/corte';
import type { Teto } from './sim/entalhe';
import { comporInclinado, type ItemFlora } from './sim/flora_plano';
import { invalidarSombra } from './sombra_cache';


/** Uma árvore derrubada: como caiu e como se desenhava; na que acaba de ser cortada, também o corte (`tetosDoEntalhe`). */
export interface Cortada { queda: Queda; desenho: Desenhada; tetos?: readonly Teto[] }
/** Uma de pé com o corte aberto: a célula dela, quantos golpes levou, e como se desenha com ele. `corte`: o que decide a malha, que só se faz (`malhaEntalhada`) quando ele muda. */
export interface Entalhada { chave: string; golpes: number; feita: () => { desenho: Desenhada; corte: string; malha: () => { v: number[]; c: string[] } } | null }

type Montar = (itens: readonly ItemFlora[]) => CenaFlora | null;
/** Folga (m) da caixa da que tomba em volta da malha: o cartão da copa é maior na sombra que na tela. */
const FOLGA_DA_CAIXA = 0.4;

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

/** Uma de pé com o corte aberto, no desenho: a malha é só dela. */
interface DePe { golpes: number; corte: string; malha: THREE.BufferGeometry; cena: CenaFlora }

export function criarCorteView(palco: THREE.Object3D) {
  let noChao: CenaFlora | null = null;
  const entalhadas = new Map<string, DePe>();

  /** O tronco de pé com o corte: o item comum da flora, com a malha própria no lugar da da espécie. A de `antes` serve se o corte é o mesmo. */
  function entalhar({ feita, golpes }: Entalhada, antes: DePe | undefined, montar: Montar): DePe | null {
    const f = feita(), cena = f && montar([troncoDePeDe(f.desenho)]), inst = cena?.grupo.children[0] as THREE.InstancedMesh | undefined;
    if (!f || !cena || !inst) return null;
    const malha = antes?.corte === f.corte ? antes.malha : geometriaDaCasca(f.malha());
    for (const nome of ['position', 'color', 'normal'] as const) inst.geometry.setAttribute(nome, malha.getAttribute(nome));
    // O fogo a escurece como às outras; quem ele esconde é a da espécie (`fogo_view`).
    inst.userData.entalhada = true;
    cena.grupo.name = 'corte:entalhada';
    palco.add(cena.grupo);
    return { golpes, corte: f.corte, malha, cena };
  }
  function soltarEntalhada({ cena, malha }: DePe, serve: boolean): void {
    // Antes do descarte comum, que tira da geometria os atributos da espécie: aqui eles são só desta, e ficam se a malha segue em uso.
    if (!serve) { for (const o of cena.grupo.children) (o as THREE.InstancedMesh).geometry.dispose(); malha.dispose(); }
    cena.descartar();
  }

  /** A peça do item, tirada do desenho comum da flora: divide tudo com ele, menos a posição. */
  function separar(inst: THREE.InstancedMesh, eCopa: boolean, medida: MedidaCortada, { queda, desenho, tetos }: Cortada): PecaCaindo | null {
    const comum = inst.geometry, emPe = comum.userData.emPe as Float32Array | undefined, p = comum.getAttribute('position');
    if (!emPe || p.count * 3 !== emPe.length) return null;
    const ate = new Float32Array(emPe.length);
    for (let i = 0; i < p.count; i++) ate.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
    const { k, sobra } = giroCortado(desenho.giro, Math.atan2(-Math.sin(queda.rumo), Math.cos(queda.rumo)));
    const curva = desenho.curva && { ...desenho.curva, comprimento: eCopa ? -desenho.curva.comprimento : desenho.curva.comprimento };
    const deitada = queda.escala * medida.k, de = vestirEmPe(emPe, medida, { largura: desenho.largura / deitada, altura: desenho.altura / deitada, sobra, curva, giro: k, tetos: eCopa ? undefined : tetos }) as Float32Array<ArrayBuffer>, escala = eCopa ? deitada : queda.escala;
    // A malha da copa é a do tamanho de pé.
    if (eCopa) for (let i = 0; i < de.length; i++) de[i] /= medida.k;
    const geo = new THREE.BufferGeometry(), passa: PecaCaindo['passa'] = [{ nome: 'position', de, ate }];
    // A luz da copa em massa (ARTÍSTICO) também vai da de pé à da deitada; feita sempre, porque o MODO pode trocar no meio.
    if (comum.hasAttribute('aT3')) passa.push({ nome: 'aMassaT3', de: massaDeLado(de), ate: massaDaCopa(new THREE.BufferAttribute(ate, 3)).array as Float32Array<ArrayBuffer> });
    // O vento da deitada entra com a queda: de pé, o galho comprido pularia para o lugar dele no chão.
    const solto = comum.getAttribute('aSolto');
    if (solto) {
      const fica = new Float32Array(solto.count * 4);
      // Um a um: no formato compacto, `getComponent` do three devolve o número ainda codificado.
      for (let i = 0; i < solto.count; i++) fica.set([solto.getX(i), solto.getY(i), solto.getZ(i), solto.getW(i)], i * 4);
      passa.push({ nome: 'aSolto', de: new Float32Array(fica.length), ate: fica });
    }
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
    /** As de pé com o corte aberto: só a que levou golpe refaz a malha; `tudo`: o chão ou a janela são outros, e o lugar delas também. */
    entalhes(lista: readonly Entalhada[], tudo: boolean, montar: Montar): void {
      const antes = new Map(entalhadas);
      entalhadas.clear();
      for (const e of lista) {
        const tem = antes.get(e.chave), fica = !tudo && tem?.golpes === e.golpes, agora = fica ? tem! : entalhar(e, tem, montar);
        if (fica) antes.delete(e.chave);
        if (agora) entalhadas.set(e.chave, agora);
      }
      for (const [chave, d] of antes) soltarEntalhada(d, entalhadas.get(chave)?.malha === d.malha);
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
