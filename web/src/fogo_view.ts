/**
 * Desenho do FOGO de grade (P27, 2026-12-04) — visual SIMPLES de teste.
 *
 * Só lê a simulação (`sim/fogo.ts`); nenhuma regra mora aqui.
 *
 * 1. **Chão queimado:** um quadrado escuro deitado por célula atingida
 *    (queimando: brasa; carbonizada: preto; cinza: cinza; rebrota: encolhe
 *    com a marca). Um `InstancedMesh`.
 * 2. **Chamas:** poucas (teto `MAX_CHAMAS`), nas células queimando mais perto
 *    do foco da câmera; duas lâminas cruzadas aditivas que tremulam. A análise
 *    do P27 pede um teto fixo de chamas visíveis; o resto é cor no chão.
 * 3. **Flora:** a árvore que queima perde a copa (encolhe até sumir, escurece
 *    enquanto arde) e o tronco fica carbonizado; o sub-bosque encolhe com o
 *    arbusto. Volta com a rebrota. Mexe só nas matrizes/cores de instância dos
 *    `InstancedMesh` da flora (nome `flora:*`), guardando as originais.
 */

import * as THREE from 'three';
import type { Fogo } from './sim/fogo';
import { mostrarSeTem } from './malhas_vazias';
import { OTIM } from './otim';

/** Lista vazia de chamas escolhidas (só lida; trocada inteira quando há fogo). */
const SEM_CHAMAS: readonly number[] = [];

export const MAX_CHAMAS = 48;
const MAX_CHAO = 2400;
const REFRESCO_CHAMAS_S = 1 / 6;
const REFRESCO_FLORA_S = 1 / 3;
const REFRESCO_CHAO_S = 1 / 5;

type AlturaChao = (x: number, z: number) => number;

export interface FogoView {
  /** Desenha o estado atual. `foco` em coordenadas de mundo (x/z). */
  atualizar(fogo: Fogo | null, tempo: number, dt: number, foco: { x: number; z: number }, alturaChao: AlturaChao): void;
  descartar(): void;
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

interface IndiceMalha {
  /** Célula de mundo `x,z` → instâncias. */
  celulas: Map<string, number[]>;
  originais: Map<number, Original>;
  tipo: string;
}

export function criarFogoView(raiz: THREE.Object3D): FogoView {
  const grupo = new THREE.Group();
  grupo.name = 'fogo';
  raiz.add(grupo);

  // --- chão ------------------------------------------------------------------
  const geoChao = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const matChao = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const chao = new THREE.InstancedMesh(geoChao, matChao, MAX_CHAO);
  chao.name = 'fogo:chao';
  // O atributo de cor por instância precisa existir antes do 1º desenho.
  chao.setColorAt(0, new THREE.Color(1, 1, 1));
  chao.count = 0;
  mostrarSeTem(chao);
  // Invisível sem fogo, mas o programa compila no desenho de aquecimento do boot.
  chao.userData.aquecer = true;
  chao.frustumCulled = false;
  chao.renderOrder = 2;
  grupo.add(chao);

  // --- chamas ----------------------------------------------------------------
  const matChama = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const chamas = new THREE.InstancedMesh(geometriaChama(), matChama, MAX_CHAMAS);
  chamas.name = 'fogo:chamas';
  chamas.setColorAt(0, new THREE.Color(1, 1, 1));
  chamas.count = 0;
  mostrarSeTem(chamas);
  chamas.userData.aquecer = true;
  chamas.frustumCulled = false;
  chamas.renderOrder = 3;
  grupo.add(chamas);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const eixoY = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const esc = new THREE.Vector3();
  const cor = new THREE.Color();

  let escolhidas: readonly number[] = [];
  let tChamas = 0;
  let tFlora = 0;
  let tChao = 0;
  let versaoChao = -1;
  let fogoChao: Fogo | null = null;

  // --- flora -----------------------------------------------------------------
  const indices = new WeakMap<THREE.InstancedMesh, IndiceMalha>();
  /** Células de mundo que a view já alterou (para restaurar na rebrota). */
  const tocadas = new Set<string>();

  const indiceDe = (inst: THREE.InstancedMesh): IndiceMalha => {
    let idx = indices.get(inst);
    if (idx) return idx;
    idx = { celulas: new Map(), originais: new Map(), tipo: String(inst.userData?.tipo ?? '') };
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

  const malhasFlora = (): THREE.InstancedMesh[] => {
    const out: THREE.InstancedMesh[] = [];
    raiz.traverse((o) => {
      const inst = o as THREE.InstancedMesh;
      if (inst.isInstancedMesh && inst.name.startsWith('flora:')) out.push(inst);
    });
    return out;
  };

  /** Aplica (ou restaura, com fração 1 e sem marca) o estado de uma célula às instâncias. */
  const aplicarCelula = (
    inst: THREE.InstancedMesh,
    idx: IndiceMalha,
    ids: number[],
    copa: number,
    arbusto: number,
    queimando: boolean,
    carbonizado: boolean,
  ): boolean => {
    let mudou = false;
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
      let s = 1;
      let tom = 1;
      if (idx.tipo === 'copa') {
        s = copa;
        tom = queimando ? 0.35 + 0.4 * copa : 1;
      } else if (idx.tipo === 'tronco') {
        tom = carbonizado ? 0.16 : queimando ? 0.45 : 1;
      } else if (idx.tipo === 'samambaia' || idx.tipo === 'sub_bosque' || idx.tipo === 'arbusto') {
        s = arbusto;
        tom = queimando ? 0.4 : 1;
      } else {
        continue;
      }
      if (s >= 0.999 && tom >= 0.999) {
        inst.setMatrixAt(id, orig.matriz);
        if (inst.instanceColor) inst.setColorAt(id, orig.cor);
      } else {
        orig.matriz.decompose(pos, q, esc);
        esc.multiplyScalar(Math.max(0, s));
        m.compose(pos, q, esc);
        inst.setMatrixAt(id, m);
        if (inst.instanceColor) inst.setColorAt(id, cor.copy(orig.cor).multiplyScalar(tom));
      }
      mudou = true;
    }
    return mudou;
  };

  const atualizarFlora = (fogo: Fogo): void => {
    const [ox, oz] = fogo.origem;
    const alvo = new Map<string, { copa: number; arbusto: number; queimando: boolean; carbonizado: boolean }>();
    for (const i of fogo.ativos()) {
      const x = i % fogo.largura, z = Math.floor(i / fogo.largura);
      const queimando = fogo.calor[i] > 0;
      if (!queimando && fogo.queimado[i] <= 0) continue;
      const ca = fogo.carga.arvore[i], cb = fogo.carga.arbusto[i];
      alvo.set(`${ox + x},${oz + z}`, {
        copa: ca > 0 ? fogo.resta.arvore[i] / ca : 1,
        arbusto: cb > 0 ? fogo.resta.arbusto[i] / cb : 1,
        queimando,
        carbonizado: ca > 0 && fogo.resta.arvore[i] < 0.5 * ca && fogo.queimado[i] > 0,
      });
    }
    // Células antes alteradas que já voltaram: restaurar.
    for (const chave of tocadas) {
      if (!alvo.has(chave)) alvo.set(chave, { copa: 1, arbusto: 1, queimando: false, carbonizado: false });
    }
    if (!alvo.size) return;
    for (const inst of malhasFlora()) {
      const idx = indiceDe(inst);
      if (idx.tipo !== 'copa' && idx.tipo !== 'tronco' && idx.tipo !== 'samambaia' && idx.tipo !== 'sub_bosque' && idx.tipo !== 'arbusto') continue;
      let mudou = false;
      for (const [chave, e] of alvo) {
        const ids = idx.celulas.get(chave);
        if (!ids) continue;
        mudou = aplicarCelula(inst, idx, ids, e.copa, e.arbusto, e.queimando, e.carbonizado) || mudou;
      }
      if (mudou) {
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      }
    }
    tocadas.clear();
    for (const [chave, e] of alvo) {
      if (e.copa < 0.999 || e.arbusto < 0.999 || e.queimando || e.carbonizado) tocadas.add(chave);
    }
  };

  const atualizarChao = (fogo: Fogo, alturaChao: AlturaChao): void => {
    const [ox, oz] = fogo.origem;
    let n = 0;
    for (const i of fogo.ativos()) {
      if (n >= MAX_CHAO) break;
      const queimando = fogo.calor[i] > 0;
      const marca = fogo.queimado[i];
      if (!queimando && marca <= 0) continue;
      const x = ox + (i % fogo.largura) + 0.5, z = oz + Math.floor(i / fogo.largura) + 0.5;
      const estado = fogo.estado({ x: i % fogo.largura, y: Math.floor(i / fogo.largura) });
      const s = queimando ? 1.05 : 0.45 + 0.6 * Math.min(1, marca);
      pos.set(x, alturaChao(x, z) + 0.04, z);
      esc.set(s, 1, s);
      q.setFromAxisAngle(eixoY, hash01(x, z, 3) * Math.PI);
      m.compose(pos, q, esc);
      chao.setMatrixAt(n, m);
      if (estado === 'queimando') cor.setRGB(0.32, 0.09, 0.03);
      else if (estado === 'carbonizada') cor.setRGB(0.05, 0.045, 0.04);
      else if (estado === 'cinza') cor.setRGB(0.3, 0.29, 0.27);
      else cor.setRGB(0.22, 0.2, 0.15);
      chao.setColorAt(n, cor);
      n++;
    }
    chao.count = n;
    mostrarSeTem(chao);
    chao.instanceMatrix.needsUpdate = true;
    if (chao.instanceColor) chao.instanceColor.needsUpdate = true;
  };

  const escolherChamas = (fogo: Fogo, foco: { x: number; z: number }): void => {
    // L1.6: fogo apagado, nenhuma candidata (sem copiar a lista vazia).
    if (fogo.nAtivos === 0 && OTIM.fogoApagado) {
      escolhidas = SEM_CHAMAS;
      return;
    }
    const [ox, oz] = fogo.origem;
    const cand: Array<[number, number]> = [];
    for (const i of fogo.ativos()) {
      if (fogo.calor[i] <= 0) continue;
      const x = ox + (i % fogo.largura) + 0.5, z = oz + Math.floor(i / fogo.largura) + 0.5;
      cand.push([i, (x - foco.x) ** 2 + (z - foco.z) ** 2]);
    }
    cand.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    escolhidas = cand.slice(0, MAX_CHAMAS).map((c) => c[0]);
  };

  const desenharChamas = (fogo: Fogo, tempo: number, alturaChao: AlturaChao): void => {
    const [ox, oz] = fogo.origem;
    let n = 0;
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
      cor.setRGB(1.0, 0.45 + 0.25 * treme * 0.5, 0.08);
      chamas.setColorAt(n, cor);
      n++;
    }
    // L1.6: sem chama agora nem no quadro anterior não há o que subir (os
    // buffers não mudaram desde a última subida, e 0 instâncias não pintam).
    const vazioDeNovo = n === 0 && chamas.count === 0 && OTIM.fogoApagado;
    chamas.count = n;
    mostrarSeTem(chamas);
    if (vazioDeNovo) return;
    chamas.instanceMatrix.needsUpdate = true;
    if (chamas.instanceColor) chamas.instanceColor.needsUpdate = true;
  };

  return {
    atualizar(fogo, tempo, dt, foco, alturaChao) {
      if (!fogo) {
        chao.count = 0;
        chamas.count = 0;
        mostrarSeTem(chao);
        mostrarSeTem(chamas);
        return;
      }
      tChao -= dt;
      if (fogo !== fogoChao || (fogo.versao !== versaoChao && tChao <= 0)) {
        tChao = REFRESCO_CHAO_S;
        atualizarChao(fogo, alturaChao);
        versaoChao = fogo.versao;
        fogoChao = fogo;
      }
      tChamas -= dt;
      if (tChamas <= 0) {
        escolherChamas(fogo, foco);
        tChamas = REFRESCO_CHAMAS_S;
      }
      desenharChamas(fogo, tempo, alturaChao);
      tFlora -= dt;
      if (tFlora <= 0) {
        atualizarFlora(fogo);
        tFlora = REFRESCO_FLORA_S;
      }
    },
    descartar() {
      grupo.removeFromParent();
      chao.dispose();
      chamas.dispose();
      geoChao.dispose();
      matChao.dispose();
      matChama.dispose();
    },
  };
}
