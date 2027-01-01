/**
 * Desenho do FOGO de grade: a queimada, a flora que ele leva e as chamas do Artístico.
 *
 * Só lê a simulação (`sim/fogo.ts`); nenhuma regra mora aqui.
 *
 * 1. **Chão queimado:** a cor da marca vai ao material do chão
 *    (`queima_chao`), sem malha própria. O capim em cima some por sorteio no
 *    Natural e encurta no Artístico (`queima_grama`).
 * 2. **Chamas**, só no Artístico (no Natural, `chama_view`): poucas (teto `MAX_CHAMAS`), nas células queimando mais perto
 *    do foco da câmera; duas lâminas cruzadas aditivas que tremulam. A análise
 *    do P27 pede um teto fixo de chamas visíveis; o resto é cor no chão. A brasa no ar é a mesma malha, miúda e em arco. Fora
 *    da vista, nada disso é desenhado.
 * 3. **Flora:** a árvore que queima perde a copa (encolhe até sumir, escurece
 *    enquanto arde, no lugar dela: em torno do meio, não do pé) e o tronco
 *    fica carbonizado; o sub-bosque encolhe com o arbusto. O fruto do galho
 *    some com a folhagem (`queimarFrutos`). Volta com a rebrota. Mexe só nas matrizes/cores de instância dos
 *    `InstancedMesh` da flora (nome `flora:*`), guardando as originais, e só
 *    sobe à GPU o buffer da malha em que uma célula mudou. A sombra da moita
 *    de cartões (`mancha_contato_view`) sai e volta com ela.
 */

import * as THREE from 'three';
import type { Fogo } from './sim/fogo';
import { queimarFrutos } from './frutos_view';
import { UNIFORMES_QUEIMA, criarPinturaDoCapim } from './queima_grama';
import { criarPinturaDoChao } from './queima_chao';
import { moitaQueimada } from './sim/fogo_janela';
import { mostrarSeTem } from './malhas_vazias';
import { subirAte } from './subir_atributo';

/** Lista vazia de chamas escolhidas (só lida; trocada inteira quando há fogo). */
const SEM_CHAMAS: readonly number[] = [];

export const MAX_CHAMAS = 48;
const REFRESCO_CHAMAS_S = 1 / 6;
/** Brasas desenhadas ao mesmo tempo, na mesma malha das chamas. */
const MAX_BRASAS = 24;
/** A altura (m) do arco da brasa: sai da chama, sobe e cai. */
const ARCO_BRASA = 2.6;
const REFRESCO_FLORA_S = 1 / 3;
const REFRESCO_CHAO_S = 1 / 5;
const REFRESCO_BRASA_S = 1;

type AlturaChao = (x: number, z: number) => number;

export interface FogoView {
  /** Desenha o estado atual. `foco` em coordenadas de mundo (x/z). */
  atualizar(fogo: Fogo | null, tempo: number, dt: number, foco: { x: number; z: number }, alturaChao: AlturaChao): void;
  /** Um chunk entrou na cena com a flora inteira: a queima chega a ela no próximo `atualizar`, antes do desenho. */
  floraMudou(): void;
  /** Desenha também a chama facetada (o ARTÍSTICO); no NATURAL a chama é a de grumos (`chama_view`). */
  facetada(sim: boolean): void;
}

function hash01(x: number, z: number, s: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function geometriaChama(): THREE.BufferGeometry {
  // Duas lâminas verticais cruzadas, base larga e ponta fina (losango alto).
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

interface Original {
  matriz: THREE.Matrix4;
  cor: THREE.Color;
}

/** O que o fogo mostra de uma célula na flora: o que resta da copa e do arbusto (0..1). */
interface EstadoCelula {
  copa: number;
  arbusto: number;
  queimando: boolean;
  carbonizado: boolean;
}

/** A célula sem marca de fogo. */
const VIVA: EstadoCelula = { copa: 1, arbusto: 1, queimando: false, carbonizado: false };

/** Como a instância aparece: a escala e o tom sobre a original. */
interface Aparencia {
  s: number;
  tom: number;
}
const INTEIRA: Aparencia = { s: 1, tom: 1 };

/**
 * Quanto a escala pode se afastar da desenhada antes de a malha subir de novo:
 * a rebrota anda um fio por vez, e isto é no máximo ~meio pixel na câmera mais
 * próxima (a copa vai a ~9 u do pé, a planta baixa a ~1,5 u).
 */
const TOLERANCIA_COPA = 1 / 4096;
const TOLERANCIA_BAIXA = 1 / 1024;

interface IndiceMalha {
  /** Célula de mundo `x,z` → instâncias. */
  celulas: Map<string, number[]>;
  originais: Map<number, Original>;
  /** Célula → a aparência escrita nos buffers DESTA malha; fora daqui, a original. */
  aplicadas: Map<string, Aparencia>;
  tipo: string;
}

export function criarFogoView(raiz: THREE.Object3D): FogoView {
  const grupo = new THREE.Group();
  grupo.name = 'fogo';
  raiz.add(grupo);

  // --- chamas ----------------------------------------------------------------
  const matChama = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const chamas = new THREE.InstancedMesh(geometriaChama(), matChama, MAX_CHAMAS + MAX_BRASAS);
  chamas.name = 'fogo:chamas';
  chamas.setColorAt(0, new THREE.Color(1, 1, 1));
  chamas.count = 0;
  mostrarSeTem(chamas);
  // A esfera segue as chamas de agora: o fogo fora da vista não custa desenho.
  const caixa = new THREE.Box3(), esfera = (chamas.boundingSphere = new THREE.Sphere());
  chamas.renderOrder = 3;
  grupo.add(chamas);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const eixoY = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const esc = new THREE.Vector3();
  const cor = new THREE.Color();

  let comChama = true;
  let escolhidas: readonly number[] = [];
  let tChamas = 0;
  let tFlora = 0;
  const pintarQueima = criarPinturaDoCapim(), pintarQueimaChao = criarPinturaDoChao();
  let tChao = 0;
  let tBrasa = 0;
  let tGrama = 0;
  let versaoChao = -1;
  let fogoChao: Fogo | null = null;

  // --- flora -----------------------------------------------------------------
  const indices = new WeakMap<THREE.InstancedMesh, IndiceMalha>();
  /** Já houve fogo nesta sessão (sem nenhum até aqui, a flora nem é percorrida). */
  let houveFogo = false;
  /** Pode haver marca do fogo em malha da cena: a passada sem nada queimado a tira e para a procura, e o chunk que entra a retoma. */
  let procurar = false;

  const indiceDe = (inst: THREE.InstancedMesh): IndiceMalha => {
    let idx = indices.get(inst);
    if (idx) return idx;
    idx = { celulas: new Map(), originais: new Map(), aplicadas: new Map(), tipo: String(inst.userData?.tipo ?? '') };
    for (let i = 0; i < inst.count; i++) {
      inst.getMatrixAt(i, m);
      const chave = `${Math.floor(m.elements[12])},${Math.floor(m.elements[14])}`;
      const lista = idx.celulas.get(chave);
      if (lista) lista.push(i);
      else idx.celulas.set(chave, [i]);
    }
    indices.set(inst, idx);
    return idx;
  };

  /** As malhas que a queima muda: as instâncias da flora e a sombra das moitas de cada chunk. */
  const malhasQueQueimam = (): { flora: THREE.InstancedMesh[]; sombras: THREE.Mesh[] } => {
    const flora: THREE.InstancedMesh[] = [], sombras: THREE.Mesh[] = [];
    raiz.traverse((o) => {
      const inst = o as THREE.InstancedMesh;
      if (inst.isInstancedMesh && inst.name.startsWith('flora:')) flora.push(inst);
      else if (o.name === 'sombra-moita-beira') sombras.push(o as THREE.Mesh);
    });
    return { flora, sombras };
  };

  /** Malha de sombra das moitas → a posição original e os quadriláteros recolhidos agora. */
  const sombrasMexidas = new WeakMap<THREE.Mesh, { original: Float32Array; fora: Set<number>; lida: string }>();

  /**
   * A moita que o fogo levou não faz sombra: os cartões dela (4 vértices cada,
   * o meio no centro do tufo) se recolhem a um ponto e voltam com a rebrota.
   */
  const aplicarSombraMoitas = (malha: THREE.Mesh, fogo: Fogo, haQueima: boolean): void => {
    let m = sombrasMexidas.get(malha);
    if (!haQueima && !m?.fora.size) return;
    const attr = malha.geometry.getAttribute('position') as THREE.BufferAttribute;
    if (!m) sombrasMexidas.set(malha, (m = { original: (attr.array as Float32Array).slice(), fora: new Set(), lida: '' }));
    // A queimada fria passa dias parada: sem byte novo na textura do capim, nenhum cartão muda.
    const capim = UNIFORMES_QUEIMA.tQueima.value, ha = UNIFORMES_QUEIMA.uQueimaCaixa.value.z > 0;
    const lida = `${haQueima} ${ha} ${capim.uuid} ${capim.version} ${fogo.origem}`;
    if (m.lida === lida) return;
    m.lida = lida;
    const p = m.original, atual = attr.array as Float32Array;
    let mudou = false;
    for (let o = 0; o < p.length; o += 12) {
      const x = (p[o] + p[o + 3] + p[o + 6] + p[o + 9]) / 4, z = (p[o + 2] + p[o + 5] + p[o + 8] + p[o + 11]) / 4;
      const some = moitaQueimada(fogo, x, z);
      if (some === m.fora.has(o)) continue;
      mudou = true;
      if (some) {
        m.fora.add(o);
        for (let k = o; k < o + 12; k += 3) atual.set([x, p[o + 1], z], k);
      } else {
        m.fora.delete(o);
        atual.set(p.subarray(o, o + 12), o);
      }
    }
    if (mudou) attr.needsUpdate = true;
  };

  /** O estado de uma célula queimada nas instâncias do `tipo`; `null` = o fogo não mexe neste tipo. */
  const aparenciaDe = (tipo: string, e: EstadoCelula): Aparencia | null => {
    let s = 1;
    let tom = 1;
    if (tipo === 'copa') {
      s = e.copa;
      tom = e.queimando ? 0.35 + 0.4 * e.copa : 1;
    } else if (tipo === 'tronco') {
      tom = e.carbonizado ? 0.16 : e.queimando ? 0.45 : 1;
    } else if (tipo === 'samambaia' || tipo === 'sub_bosque' || tipo === 'arbusto' || tipo === 'urze') {
      s = e.arbusto;
      tom = e.queimando ? 0.4 : 1;
    } else {
      return null;
    }
    return s >= 0.999 && tom >= 0.999 ? INTEIRA : { s: Math.max(0, s), tom };
  };

  /** Altura do meio da copa na malha (escala 1): em torno dele ela encolhe. */
  const meioDaCopa = (geo: THREE.BufferGeometry): number => {
    if (!geo.boundingBox) geo.computeBoundingBox();
    const caixa = geo.boundingBox!;
    return caixa.isEmpty() ? 0 : (caixa.min.y + caixa.max.y) / 2;
  };

  /** Escreve a aparência nas instâncias da célula (a inteira devolve a original, exata). */
  const aplicarCelula = (
    inst: THREE.InstancedMesh,
    idx: IndiceMalha,
    ids: number[],
    a: Aparencia,
    matriz: boolean,
    tinta: boolean,
  ): void => {
    for (const id of ids) {
      let orig = idx.originais.get(id);
      if (!orig) {
        const om = new THREE.Matrix4();
        inst.getMatrixAt(id, om);
        const oc = new THREE.Color(1, 1, 1);
        if (inst.instanceColor) inst.getColorAt(id, oc);
        orig = { matriz: om, cor: oc };
        idx.originais.set(id, orig);
      }
      if (matriz) {
        if (a.s === 1) inst.setMatrixAt(id, orig.matriz);
        else {
          orig.matriz.decompose(pos, q, esc);
          // Só a altura anda: o lugar da instância é a base da árvore para o vento e o outono.
          if (idx.tipo === 'copa') pos.y += meioDaCopa(inst.geometry) * esc.y * (1 - a.s);
          esc.multiplyScalar(a.s);
          m.compose(pos, q, esc);
          inst.setMatrixAt(id, m);
        }
      }
      if (tinta) inst.setColorAt(id, a.tom === 1 ? orig.cor : cor.copy(orig.cor).multiplyScalar(a.tom));
    }
  };

  /**
   * Leva o estado das células (`alvo`) à malha. Só sobe à GPU o buffer que
   * mudou (escala na matriz, tom na cor): a versão dele é o que invalida o
   * cache da sombra e o recorte da flora.
   */
  const aplicarMalha = (inst: THREE.InstancedMesh, alvo: Map<string, EstadoCelula>): void => {
    // Nada queimado: só a malha com marca tem o que devolver, e as outras nem ganham índice.
    if (!alvo.size && !indices.get(inst)?.aplicadas.size) return;
    const idx = indiceDe(inst);
    const tol = idx.tipo === 'copa' ? TOLERANCIA_COPA : TOLERANCIA_BAIXA;
    const mudancas: { chave: string; ids: number[]; a: Aparencia; antes: Aparencia }[] = [];
    let subir = false;
    const conferir = (chave: string, e: EstadoCelula): void => {
      const ids = idx.celulas.get(chave);
      if (!ids) return;
      const a = aparenciaDe(idx.tipo, e);
      if (!a) return;
      const antes = idx.aplicadas.get(chave) ?? INTEIRA;
      if (a.s === antes.s && a.tom === antes.tom) return;
      mudancas.push({ chave, ids, a, antes });
      subir ||= a.tom !== antes.tom || a.s === 0 || a.s === 1 || Math.abs(a.s - antes.s) > tol;
    };
    // Pelo lado menor: num incêndio, a malha tem bem menos células que a queimada.
    if (idx.celulas.size < alvo.size) {
      for (const chave of idx.celulas.keys()) {
        const e = alvo.get(chave);
        if (e) conferir(chave, e);
      }
    } else for (const [chave, e] of alvo) conferir(chave, e);
    // As que o fogo já deu como vivas voltam pela memória DESTA malha: fora de cena
    // na hora da rebrota (B73), ela se acerta quando volta.
    for (const chave of idx.aplicadas.keys()) if (!alvo.has(chave)) conferir(chave, VIVA);
    if (!subir) return;
    // Uma célula passou da tolerância: as outras da malha vão na mesma subida.
    let matriz = false;
    let tinta = false;
    for (const { chave, ids, a, antes } of mudancas) {
      const mudaS = a.s !== antes.s, mudaTom = a.tom !== antes.tom && inst.instanceColor !== null;
      aplicarCelula(inst, idx, ids, a, mudaS, mudaTom);
      if (a === INTEIRA) idx.aplicadas.delete(chave);
      else idx.aplicadas.set(chave, a);
      matriz ||= mudaS;
      tinta ||= mudaTom;
    }
    if (matriz) inst.instanceMatrix.needsUpdate = true;
    if (tinta && inst.instanceColor) inst.instanceColor.needsUpdate = true;
  };

  /** As chaves `x,z` das células da grade de agora, feitas uma vez. */
  let chaves: string[] = [];
  let fogoDasChaves: Fogo | null = null;

  const atualizarFlora = (fogo: Fogo): void => {
    const [ox, oz] = fogo.origem;
    if (fogo !== fogoDasChaves) {
      fogoDasChaves = fogo;
      chaves = [];
    }
    const alvo = new Map<string, EstadoCelula>();
    for (const i of fogo.ativos()) {
      const x = i % fogo.largura, z = Math.floor(i / fogo.largura);
      const queimando = fogo.calor[i] > 0;
      if (!queimando && fogo.queimado[i] <= 0) continue;
      const ca = fogo.carga.arvore[i], cb = fogo.carga.arbusto[i];
      alvo.set((chaves[i] ??= `${ox + x},${oz + z}`), {
        copa: ca > 0 ? fogo.resta.arvore[i] / ca : 1,
        arbusto: cb > 0 ? fogo.resta.arbusto[i] / cb : 1,
        queimando,
        carbonizado: fogo.copaQueimada(i),
      });
    }
    queimarFrutos(alvo);
    if (alvo.size) houveFogo = procurar = true;
    if (!procurar) return;
    // Sem nada queimado, uma passada devolve tudo o que está em cena.
    procurar = alvo.size > 0;
    const { flora, sombras } = malhasQueQueimam();
    for (const inst of flora) aplicarMalha(inst, alvo);
    for (const s of sombras) aplicarSombraMoitas(s, fogo, alvo.size > 0);
  };

  const escolherChamas = (fogo: Fogo, foco: { x: number; z: number }): void => {
    const [ox, oz] = fogo.origem;
    const cand: Array<[number, number]> = [];
    for (const i of fogo.quentes()) {
      if (fogo.calor[i] <= 0) continue;
      const x = ox + (i % fogo.largura) + 0.5, z = oz + Math.floor(i / fogo.largura) + 0.5;
      cand.push([i, (x - foco.x) ** 2 + (z - foco.z) ** 2]);
    }
    // L1.6: fogo apagado, nenhuma candidata.
    if (!cand.length) {
      escolhidas = SEM_CHAMAS;
      return;
    }
    cand.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    escolhidas = cand.slice(0, MAX_CHAMAS).map((c) => c[0]);
  };

  const desenharChamas = (fogo: Fogo, tempo: number, alturaChao: AlturaChao): void => {
    const [ox, oz] = fogo.origem;
    let n = 0;
    caixa.makeEmpty();
    for (const i of escolhidas) {
      const calor = fogo.calor[i];
      if (calor <= 0) continue;
      const cx = ox + (i % fogo.largura), cz = oz + Math.floor(i / fogo.largura);
      const x = cx + 0.25 + 0.5 * hash01(cx, cz, 11), z = cz + 0.25 + 0.5 * hash01(cx, cz, 17);
      const fase = hash01(cx, cz, 23) * 6.28;
      const treme = 0.8 + 0.2 * Math.sin(tempo * 9 + fase) + 0.1 * Math.sin(tempo * 23 + fase * 2);
      const arvore = fogo.carga.arvore[i] > 0 && fogo.resta.arvore[i] > 0.05 * fogo.carga.arvore[i];
      const alto = (arvore ? 1.8 : 0.7) * calor * treme;
      pos.set(x, alturaChao(x, z) - 0.02, z);
      q.setFromAxisAngle(eixoY, fase + tempo * 0.6);
      esc.set(0.55 + 0.35 * calor, Math.max(0.05, alto), 0.55 + 0.35 * calor);
      m.compose(pos, q, esc);
      chamas.setMatrixAt(n, m);
      caixa.expandByPoint(pos);
      cor.setRGB(1.0, 0.45 + 0.25 * treme * 0.5, 0.08);
      chamas.setColorAt(n, cor);
      n++;
    }
    for (const b of fogo.brasas.voando.slice(0, MAX_BRASAS)) {
      const t = b.idade / b.vida;
      pos.set(b.x, alturaChao(b.x, b.z) + 0.6 * (1 - t) + 4 * ARCO_BRASA * t * (1 - t), b.z);
      q.setFromAxisAngle(eixoY, tempo * 7 + b.vida * 9);
      m.compose(pos, q, esc.set(0.13, 0.2, 0.13));
      chamas.setMatrixAt(n, m);
      caixa.expandByPoint(pos);
      chamas.setColorAt(n++, cor.setRGB(1.0, 0.5, 0.12));
    }
    // A chama mais alta cabe na folga.
    if (n) caixa.getBoundingSphere(esfera).radius += 3;
    chamas.count = n;
    mostrarSeTem(chamas);
    subirAte(chamas.instanceMatrix, n);
    subirAte(chamas.instanceColor, n);
  };

  return {
    facetada(sim) {
      if (comChama !== sim) versaoChao = -1; // O chão queimado e o capim têm outro desenho em cada MODO.
      comChama = sim;
      tChao = tGrama = tChamas = 0;
      if (!sim) escolhidas = SEM_CHAMAS;
    },
    floraMudou() {
      tFlora = 0;
      // A malha que volta pode trazer a marca de um fogo que já rebrotou (B73).
      procurar ||= houveFogo;
    },
    atualizar(fogo, tempo, dt, foco, alturaChao) {
      if (!fogo) {
        pintarQueima(null);
        pintarQueimaChao(null);
        chamas.count = 0;
        mostrarSeTem(chamas);
        return;
      }
      // Janela nova: os índices de célula são outros; o chão e as chamas são refeitos já.
      const trocou = fogo !== fogoChao;
      tChao -= dt;
      tBrasa -= dt;
      // A marca que se abre com a chama, a brasa que esfria e a célula apagada no meio andam sem mudar a versão do fogo.
      if (trocou || ((fogo.versao !== versaoChao || fogo.temQuentes || tBrasa <= 0) && tChao <= 0)) {
        tChao = REFRESCO_CHAO_S;
        tBrasa = REFRESCO_BRASA_S;
        pintarQueimaChao(fogo, !comChama);
        versaoChao = fogo.versao;
        fogoChao = fogo;
        tGrama = 0;
      }
      // O capim que arde some sem mudar a versão do fogo: com célula ativa, a grama relê.
      if ((tGrama -= dt) <= 0) {
        tGrama = REFRESCO_CHAO_S;
        pintarQueima(fogo, !comChama);
      }
      tChamas -= dt;
      if (comChama && (trocou || tChamas <= 0)) {
        escolherChamas(fogo, foco);
        tChamas = REFRESCO_CHAMAS_S;
      }
      // Sem a facetada, a malha leva só as brasas no ar: elas se veem nos dois MODOS.
      desenharChamas(fogo, tempo, alturaChao);
      tFlora -= dt;
      if (tFlora <= 0) {
        atualizarFlora(fogo);
        tFlora = REFRESCO_FLORA_S;
      }
    },
  };
}
