/**
 * Desenho do FOGO de grade: a queimada, a flora que ele leva e as brasas no ar. A chama é de outro sistema (`sistemas/chama`).
 *
 * Só lê a simulação (`sim/fogo.ts`); nenhuma regra mora aqui.
 *
 * 1. **Chão queimado:** a cor da marca vai ao material do chão
 *    (`queima_chao`), sem malha própria. O capim em cima some por sorteio no
 *    Natural e encurta no Artístico (`queima_grama`).
 * 2. **Brasas** no ar, em arco: a lâmina da chama do Artístico, miúda (até `MAX_BRASAS`). Fora da vista, não se desenham.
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
import { malhaDeLaminas } from './chama_facetada_view';
import { queimarFrutos } from './frutos_view';
import { UNIFORMES_QUEIMA, criarPinturaDoCapim } from './queima_grama';
import { criarPinturaDoChao } from './queima_chao';
import { moitaQueimada } from './sim/fogo_janela';
import { clamp01 } from './sim/rng';
import { mostrarSeTem } from './malhas_vazias';
import { subirAte } from './subir_atributo';

/** Brasas desenhadas ao mesmo tempo. */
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
  /** O chão queimado e o capim debaixo da chama facetada (o ARTÍSTICO) ou da líquida (o NATURAL). */
  facetada(sim: boolean): void;
}

/** O que o corte tirou (`sistemas/corte`): as células de mundo (`x,z`) de árvore derrubada, de árvore de pé com o tronco entalhado e de mato cortado. */
export interface CorteNoDesenho { versao: number; derrubadas: ReadonlySet<string>; entalhadas: ReadonlySet<string>; mato: ReadonlySet<string> }
/** As células de onde saíram os troncos caídos que alguém levou. */
export interface LevadosNoDesenho { readonly versao: number; readonly celulas: ReadonlyMap<string, boolean>; readonly copas: ReadonlySet<string> }
const SEM_LEVADOS: LevadosNoDesenho = { versao: 0, celulas: new Map(), copas: new Set() };
const SEM_CORTE: CorteNoDesenho = { versao: 0, derrubadas: new Set(), entalhadas: new Set(), mato: new Set() };

interface Original {
  matriz: THREE.Matrix4;
  cor: THREE.Color;
}

/** O que o fogo e o corte mostram de uma célula na flora: o que resta da copa e do arbusto (0..1). */
interface EstadoCelula {
  /** A árvore foi cortada: o tronco de pé some com a copa. */
  derrubada?: boolean;
  /** A árvore tem o corte aberto: o tronco da espécie some e fica o do corte (`corte_view`). */
  entalhada?: boolean;
  /** O mato foi cortado: vai também o que o fogo não leva (a taboa e o galho). */
  rocada?: boolean;
  /** O tronco caído daqui foi levado, e os cogumelos da casca se soltaram. */
  levado?: boolean;
  /** A copa deitada daqui foi com o tronco dela. */
  copaLevada?: boolean;
  copa: number;
  arbusto: number;
  queimando: boolean;
  carbonizado: boolean;
  /** No Natural, como a folha da copa e a do arbusto se veem; sem isto, do tamanho do que resta e verdes. */
  folhaCopa?: Aparencia;
  folhaArbusto?: Aparencia;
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

/** A folha que arde: amarela, torrada e preta. O tronco só escurece. */
const TORRA: readonly (readonly [number, number, number, number])[] = [[0, 0.13, 0.11, 0.1], [0.4, 1.1, 0.26, 0.1], [0.75, 3, 0.85, 0.2], [1, 1, 1, 1]];
function torrar(c: THREE.Color, tom: number): THREE.Color {
  let k = 1;
  while (k < TORRA.length - 1 && TORRA[k][0] < tom) k++;
  const a = TORRA[k - 1], b = TORRA[k], t = (tom - a[0]) / (b[0] - a[0]), v = (j: number): number => a[j] + (b[j] - a[j]) * t;
  return c.setRGB(c.r * v(1), c.g * v(2), c.b * v(3));
}

/** A folhagem de uma camada numa célula: como se vê agora e de onde partiu quando o fogo pegou ou apagou. */
interface Folha { vista: Aparencia; queimando: boolean; resta0: number; de: Aparencia }
/** A folha que arde fica inteira enquanto torra e some entre estas partes do que restava; queima de todo nesta parte. */
const MURCHA = { copa: { some: 0.3, inteira: 0.65, preta: 0.6 }, arbusto: { some: 0, inteira: 0.5, preta: 0.7 } } as const;
/** Quanto precisa rebrotar para o verde cobrir a folha torrada que sobrou, e em quantos passos de cor: cada um sobe os buffers. */
const REVERDE = 0.15, TONS = 64;

/** A folhagem com `resta` (0..1) da camada, a partir de como estava: pegar fogo, apagar no meio e rebrotar não a mudam de tamanho de uma vez. */
export function folhaQueima(antes: Folha | undefined, resta: number, queimando: boolean, murcha: { some: number; inteira: number; preta: number }): Folha {
  const { some, inteira, preta } = murcha;
  // A que arde sem ninguém a ter visto antes estava inteira: a que rebrotava já tinha memória.
  let f = antes ?? (queimando ? folhaQueima({ vista: { s: 1, tom: 1 }, queimando: false, resta0: 1, de: { s: 1, tom: 1 } }, 1, true, murcha) : undefined);
  if (!f || f.queimando !== queimando) {
    const de = f?.vista ?? { s: resta, tom: 1 };
    f = { vista: de, queimando, resta0: resta, de: de.s < 0.05 && !queimando ? { s: de.s, tom: 1 } : de };
  }
  // Sumiu sem arder (a queimada de teste, o combustível tirado): vale só o que resta.
  if (!queimando && resta < f.resta0) f = { vista: f.vista, queimando, resta0: resta, de: { s: resta, tom: 1 } };
  const { resta0, de } = f;
  if (queimando) {
    const r = resta0 > 0 ? resta / resta0 : 0;
    f.vista = { s: de.s * clamp01((r - some) / (inteira - some)), tom: Math.min(de.tom, 0.99 - 0.9 * Math.min(1, (1 - r) / preta)) };
  } else {
    const k = resta0 < 1 ? clamp01((resta - resta0) / (1 - resta0)) : 1;
    const verde = resta0 < 1 ? clamp01((resta - resta0) / Math.min(REVERDE, 1 - resta0)) : 1;
    f.vista = { s: de.s + (1 - de.s) * k, tom: Math.round((de.tom + (1 - de.tom) * verde) * TONS) / TONS };
  }
  return f;
}

interface IndiceMalha {
  /** Célula de mundo `x,z` → instâncias. */
  celulas: Map<string, number[]>;
  originais: Map<number, Original>;
  /** Célula → a aparência escrita nos buffers DESTA malha; fora daqui, a original. */
  aplicadas: Map<string, Aparencia>;
  tipo: string;
  /** O tronco com o corte aberto, que aparece no lugar do da espécie. */
  doCorte: boolean;
  /** A de um tronco levado: está no lugar novo. */
  doLevado: boolean;
}

/** `corte`: as matrizes de instância da flora têm um dono só, e o que o corte tirou se esconde por aqui também. */
export function criarFogoView(raiz: THREE.Object3D, corte: () => CorteNoDesenho = () => SEM_CORTE, levados: () => LevadosNoDesenho = () => SEM_LEVADOS): FogoView {
  const grupo = new THREE.Group();
  grupo.name = 'fogo';
  raiz.add(grupo);

  // --- brasas ----------------------------------------------------------------
  const brasas = malhaDeLaminas('fogo:brasas', MAX_BRASAS), caixa = new THREE.Box3();
  grupo.add(brasas);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const eixoY = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const esc = new THREE.Vector3();
  const cor = new THREE.Color();

  let comFacetada = true;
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
  let versaoCorte = -1, versaoLevados = 0;

  const indiceDe = (inst: THREE.InstancedMesh): IndiceMalha => {
    let idx = indices.get(inst);
    if (idx) return idx;
    idx = { celulas: new Map(), originais: new Map(), aplicadas: new Map(), tipo: String(inst.userData?.tipo ?? ''), doCorte: !!inst.userData?.entalhada, doLevado: !!inst.userData?.levado };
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
    const p = m.original, atual = attr.array as Float32Array, { mato } = corte();
    let mudou = false;
    for (let o = 0; o < p.length; o += 12) {
      const x = (p[o] + p[o + 3] + p[o + 6] + p[o + 9]) / 4, z = (p[o + 2] + p[o + 5] + p[o + 8] + p[o + 11]) / 4;
      const some = moitaQueimada(fogo, x, z) || mato.has(`${Math.floor(x)},${Math.floor(z)}`);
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
  const aparenciaDe = ({ tipo, doCorte, doLevado }: IndiceMalha, e: EstadoCelula): Aparencia | null => {
    let s = 1;
    let tom = 1;
    if (tipo === 'copa') {
      s = e.folhaCopa?.s ?? e.copa;
      tom = e.folhaCopa?.tom ?? (e.queimando && comFacetada ? 0.35 + 0.4 * e.copa : 1);
    } else if (tipo === 'tronco') {
      s = e.derrubada || (e.entalhada && !doCorte) ? 0 : 1;
      tom = e.carbonizado ? 0.16 : e.queimando ? 0.45 : 1;
    } else if (tipo === 'samambaia' || tipo === 'sub_bosque' || tipo === 'arbusto' || tipo === 'urze') {
      s = e.folhaArbusto?.s ?? e.arbusto;
      tom = e.folhaArbusto?.tom ?? (e.queimando && comFacetada ? 0.4 : 1);
    } else if (tipo === 'tronco_caido') {
      s = e.levado && !doLevado ? 0 : 1;
    } else if (tipo === 'copa_caida') {
      s = e.copaLevada && !doLevado ? 0 : 1;
    } else if (e.rocada && (tipo === 'beira' || tipo === 'galho')) {
      s = 0;
    } else if (tipo === 'beira' || tipo === 'galho') {
      return INTEIRA;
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
      if (tinta) inst.setColorAt(id, a.tom === 1 ? orig.cor : comFacetada || idx.tipo === 'tronco' ? cor.copy(orig.cor).multiplyScalar(a.tom) : torrar(cor.copy(orig.cor), a.tom));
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
      const a = aparenciaDe(idx, e);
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
  /** A folhagem das células queimadas, por célula de mundo; só no Natural. */
  let folhas = new Map<string, { copa: Folha; arbusto: Folha }>();

  const atualizarFlora = (fogo: Fogo): void => {
    const [ox, oz] = fogo.origem;
    if (fogo !== fogoDasChaves) {
      fogoDasChaves = fogo;
      chaves = [];
    }
    const alvo = new Map<string, EstadoCelula>(), agora: typeof folhas = new Map();
    for (const i of fogo.ativos()) {
      const x = i % fogo.largura, z = Math.floor(i / fogo.largura);
      const queimando = fogo.calor[i] > 0;
      if (!queimando && fogo.queimado[i] <= 0) continue;
      const ca = fogo.carga.arvore[i], cb = fogo.carga.arbusto[i];
      const chave = (chaves[i] ??= `${ox + x},${oz + z}`), copa = ca > 0 ? fogo.resta.arvore[i] / ca : 1, arbusto = cb > 0 ? fogo.resta.arbusto[i] / cb : 1;
      const e: EstadoCelula = { copa, arbusto, queimando, carbonizado: fogo.copaQueimada(i) };
      if (!comFacetada) {
        const antes = folhas.get(chave), f = { copa: folhaQueima(antes?.copa, copa, queimando, MURCHA.copa), arbusto: folhaQueima(antes?.arbusto, arbusto, queimando, MURCHA.arbusto) };
        agora.set(chave, f);
        e.folhaCopa = f.copa.vista;
        e.folhaArbusto = f.arbusto.vista;
      }
      alvo.set(chave, e);
    }
    folhas = agora;
    const { versao, derrubadas, entalhadas, mato } = corte(), { versao: vLevados, celulas: fora, copas } = levados(), haFogo = alvo.size > 0;
    // Só cortada, a mata passa dias igual: sem fogo nem malha nova, nada a conferir.
    if (!haFogo && !procurar && versao === versaoCorte && vLevados === versaoLevados && (derrubadas.size || entalhadas.size || mato.size || fora.size)) return;
    // O último a voltar ao lugar não deixa célula: a passada que o devolve é esta.
    if (vLevados !== versaoLevados) procurar = true;
    versaoCorte = versao;
    versaoLevados = vLevados;
    for (const c of mato) alvo.set(c, { ...(alvo.get(c) ?? VIVA), arbusto: 0, folhaArbusto: undefined, rocada: true });
    for (const c of entalhadas) alvo.set(c, { ...(alvo.get(c) ?? VIVA), entalhada: true });
    for (const c of derrubadas) alvo.set(c, { ...(alvo.get(c) ?? VIVA), copa: 0, folhaCopa: undefined, derrubada: true });
    // A copa da árvore da mesma célula fica: é só o que dava na casca que se perde.
    for (const [c, saiu] of fora) { const e = alvo.get(c) ?? VIVA; alvo.set(c, saiu ? { ...e, copa: 0, folhaCopa: e.folhaCopa ?? { s: e.copa, tom: 1 }, levado: true } : { ...e, levado: true }); }
    for (const c of copas) alvo.set(c, { ...(alvo.get(c) ?? VIVA), copaLevada: true });
    queimarFrutos(alvo);
    if (alvo.size) houveFogo = procurar = true;
    if (!procurar) return;
    // Sem nada queimado, uma passada devolve tudo o que está em cena e esconde o que foi cortado.
    procurar = haFogo;
    const { flora, sombras } = malhasQueQueimam();
    for (const inst of flora) aplicarMalha(inst, alvo);
    for (const s of sombras) aplicarSombraMoitas(s, fogo, alvo.size > 0);
  };

  const desenharBrasas = (fogo: Fogo, tempo: number, alturaChao: AlturaChao): void => {
    let n = 0;
    caixa.makeEmpty();
    for (const b of fogo.brasas.voando.slice(0, MAX_BRASAS)) {
      const t = b.idade / b.vida;
      pos.set(b.x, alturaChao(b.x, b.z) + 0.6 * (1 - t) + 4 * ARCO_BRASA * t * (1 - t), b.z);
      q.setFromAxisAngle(eixoY, tempo * 7 + b.vida * 9);
      m.compose(pos, q, esc.set(0.13, 0.2, 0.13));
      brasas.setMatrixAt(n, m);
      caixa.expandByPoint(pos);
      brasas.setColorAt(n++, cor.setRGB(1.0, 0.5, 0.12));
    }
    if (n) caixa.getBoundingSphere(brasas.boundingSphere!).radius += 0.5;
    brasas.count = n;
    mostrarSeTem(brasas);
    subirAte(brasas.instanceMatrix, n);
    subirAte(brasas.instanceColor, n);
  };

  return {
    facetada(sim) {
      if (comFacetada !== sim) versaoChao = -1; // O chão queimado, o capim e a folha que arde têm outro desenho em cada MODO.
      comFacetada = sim;
      tChao = tGrama = tFlora = 0;
    },
    floraMudou() {
      tFlora = 0;
      // A malha que volta pode trazer a marca de um fogo que já rebrotou (B73).
      procurar ||= houveFogo;
    },
    atualizar(fogo, tempo, dt, _foco, alturaChao) {
      if (!fogo) {
        pintarQueima(null);
        pintarQueimaChao(null);
        brasas.count = 0;
        mostrarSeTem(brasas);
        return;
      }
      // Janela nova: os índices de célula são outros; o chão é refeito já.
      const trocou = fogo !== fogoChao;
      // A árvore de pé some no quadro em que a que tomba aparece.
      if (corte().versao !== versaoCorte) tFlora = tGrama = 0;
      if (levados().versao !== versaoLevados) tFlora = 0;
      tChao -= dt;
      tBrasa -= dt;
      // A marca que se abre com a chama, a brasa que esfria e a célula apagada no meio andam sem mudar a versão do fogo.
      if (trocou || ((fogo.versao !== versaoChao || fogo.temQuentes || tBrasa <= 0) && tChao <= 0)) {
        tChao = REFRESCO_CHAO_S;
        tBrasa = REFRESCO_BRASA_S;
        pintarQueimaChao(fogo, !comFacetada);
        versaoChao = fogo.versao;
        fogoChao = fogo;
        tGrama = 0;
      }
      // O capim que arde some sem mudar a versão do fogo: com célula ativa, a grama relê.
      if ((tGrama -= dt) <= 0) {
        tGrama = REFRESCO_CHAO_S;
        pintarQueima(fogo, !comFacetada, corte());
      }
      desenharBrasas(fogo, tempo, alturaChao);
      tFlora -= dt;
      if (tFlora <= 0) {
        atualizarFlora(fogo);
        tFlora = REFRESCO_FLORA_S;
      }
    },
  };
}
