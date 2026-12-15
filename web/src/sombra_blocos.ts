import * as THREE from 'three';
import type { BlocosDaSombra } from './sombra_tela';

/**
 * SOMBRA DA FLORA POR BLOCO DE 2×2 CHUNKS (L3.3, 2026-12-15).
 *
 * Cada espécie de flora é um `InstancedMesh` por chunk: o passe de sombra
 * fazia uma chamada para cada um (as samambaias de 3 instâncias, os troncos e
 * as copas T3 de cada chunk). Aqui, para cada bloco de 2×2 chunks e cada
 * malha, há uma malha SÓ DE SOMBRA com as instâncias dos chunks do bloco
 * concatenadas: as mesmas matrizes, cores e `aCurva` (cópia número a número),
 * a mesma geometria (ou os mesmos atributos dela), o mesmo material e o mesmo
 * material de profundidade. O vértice roda a mesma conta sobre os mesmos
 * números (a queda da T3 e da copa usam a posição da instância, que é a
 * mesma; vento não há em nenhum material de profundidade) e a profundidade
 * do mapa é o mínimo, sem depender da ordem: o mapa sai igual.
 *
 * No passe (`sombra_tela`), o bloco só entra no lugar dos originais quando:
 * - os originais vistos nesta volta são exatamente os do bloco (nem a mais,
 *   nem a menos: um chunk que entrou, saiu ou foi refeito por cratera muda o
 *   conjunto) e os dados conferem (versão das instâncias, que o fogo mexe,
 *   atributos da geometria, que a copa T3 troca ao chegar, material);
 * - vale a troca: o bloco desenha também as instâncias que o corte da tela
 *   tirou (desenhar a mais é o de antes do corte, sem mudar a imagem), e só
 *   se usa quando esses triângulos a mais custam menos que as chamadas
 *   poupadas (`usarBloco`).
 * Opção `niveis: 2` (fora do padrão: medido no r33, poupa poucas chamadas a
 * mais que o 2×2 e dobraria a memória): os blocos de 2×2 também se juntam de
 * quatro em quatro (4×4 chunks); esse entra quando junta originais soltos de
 * blocos vizinhos e o custo (chamadas × `TRIS_POR_CHAMADA` + triângulos a
 * mais) fica menor. Os 2×2 só são montados onde o 4×4 foi recusado e um 4×4
 * pronto solta os 2×2 de dentro dele (nenhuma instância em dois blocos).
 * Senão, os originais vão como antes. Um bloco que não confere é remontado
 * depois do passe, AOS PEDAÇOS: cada passo copia um original (um chunk de
 * uma malha) e o orçamento do quadro é conferido antes de cada passo, então
 * nenhum quadro passa do orçamento por mais que uma cópia dessas. A
 * montagem é retomada no quadro seguinte; se o conjunto de originais, a forma
 * ou o material mudarem no meio ela recomeça, e um original já copiado cuja
 * versão ou referência mudou é copiado de novo. O bloco só vai ao passe
 * completo e conferido; enquanto isso o quadro usa os originais.
 *
 * As malhas de bloco moram num grupo invisível (a câmera principal, a da água
 * e qualquer outra nunca as veem) que só fica visível durante o passe de
 * sombra, e só com os blocos escolhidos com `castShadow`. A matriz é feita
 * uma vez (C9).
 */

/** Chunks por lado de um bloco. */
export const LADO_BLOCO_SOMBRA = 2;

/** A chave do bloco do chunk `(cx, cz)` (o `userData.blocoSombra` do grupo do chunk). */
export function chaveDoBloco(cx: number, cz: number): string {
  return `${Math.floor(cx / LADO_BLOCO_SOMBRA)},${Math.floor(cz / LADO_BLOCO_SOMBRA)}`;
}

/**
 * Uma chamada a menos no passe vale até este tanto de triângulos a mais (os
 * das instâncias que o corte da tela teria tirado e o bloco desenha).
 */
export const TRIS_POR_CHAMADA = 2000;

/**
 * Orçamento de montar blocos depois de um passe (ms; conferido antes de cada
 * passo, que copia um original; pelo menos um passo sempre).
 */
export const ORCAMENTO_MS = 1;

/** Níveis de bloco por padrão: 1, só os de 2×2 (o de 4×4 é a opção `niveis: 2`). */
export const NIVEIS_PADRAO: 1 | 2 = 1;

/**
 * Vale desenhar o bloco no lugar dos `sobreviventes` originais (os que o
 * corte deixou), desenhando também `trisCortados` triângulos a mais?
 */
export function usarBloco(sobreviventes: number, trisCortados: number, trisPorChamada = TRIS_POR_CHAMADA): boolean {
  return sobreviventes >= 2 && trisCortados <= (sobreviventes - 1) * trisPorChamada;
}

/** Triângulos que o passe desenha para a malha instanciada. */
export function triangulosDe(malha: THREE.InstancedMesh): number {
  const geo = malha.geometry;
  const n = geo.index ? geo.index.count : (geo.getAttribute('position')?.count ?? 0);
  return Math.floor(Math.min(n, geo.drawRange.count) / 3) * malha.count;
}

/** Onde as instâncias de um original estão no bloco e as versões copiadas. */
interface Fatia {
  inicio: number;
  n: number;
  matriz: THREE.InstancedBufferAttribute;
  vMatriz: number;
  cor: THREE.InstancedBufferAttribute | null;
  vCor: number;
  /** Atributos de instância da geometria (`aCurva`): referência e versão copiadas. */
  inst: Array<{ nome: string; ref: THREE.BufferAttribute; versao: number }>;
  /** Na montagem: já copiada (e ainda em dia). */
  copiada: boolean;
}

interface Bloco {
  malha: THREE.InstancedMesh;
  /** Geometria própria (os originais têm atributo de instância nela) ou a dos originais. */
  propria: boolean;
  fatias: Map<THREE.InstancedMesh, Fatia>;
  /** Bytes dos atributos de instância que são só do bloco (a memória duplicada). */
  bytes: number;
}

/** Um bloco em montagem (aos pedaços, fora do passe e fora do grupo). */
interface Montagem {
  bloco: Bloco;
  /** Os originais, na ordem das fatias. */
  lista: THREE.InstancedMesh[];
  /**
   * Onde a próxima cópia começa a procurar (ordem circular): um original que
   * muda todo quadro (fogo) não prende a montagem nele quando só cabe um passo.
   */
  proxima: number;
}

interface Registro {
  chave: string;
  /** 1: bloco de 2×2 chunks; 2: de 4×4 (os quatro de 2×2 juntos). */
  nivel: 1 | 2;
  /** Nível 1: o de 4×4 que o contém. */
  pai: Registro | null;
  /** Nível 2: os de 2×2 vistos nesta volta. */
  filhos: Registro[];
  /** Nesta volta: o bloco é dos originais vistos; sobreviventes do corte e triângulos cortados. */
  pronto: boolean;
  vivos: number;
  cortados: number;
  /** Volta em que um bloco de 4×4 já desenhou estes originais. */
  coberto: number;
  /** Última volta em que algum original foi visto. */
  passe: number;
  /** Os originais vistos nessa volta. */
  vistos: THREE.InstancedMesh[];
  bloco: Bloco | null;
  /** O bloco novo, em montagem (até ficar completo, `bloco` é `null`). */
  montagem: Montagem | null;
  /** Conjunto que já foi tentado e não deu bloco (menos de 2, incompatível). */
  recusados: THREE.InstancedMesh[] | null;
  morto: boolean;
}

/** Contadores (`__GALAPAGO__.blocosSombra`). */
export interface EstadoBlocosSombra {
  /** Blocos montados agora. */
  blocos: number;
  /** No último passe: blocos desenhados (os de 4×4 entre eles) e originais que eles substituíram. */
  ligados: number;
  ligados2: number;
  trocados: number;
  /** No último passe: triângulos a mais (instâncias que o corte tiraria). */
  trisAMais: number;
  /** No último passe: grupos que não conferiam (refazer) e os ainda na fila. */
  naoConferem: number;
  /** No último passe: blocos que não valeram (1 sobrevivente; 2 ou mais, mas triângulos a mais demais). */
  sozinhos: number;
  caros: number;
  pendentes: number;
  /** Total de blocos montados (completos) e de sincronizações de fatia (fogo). */
  refeitos: number;
  sincronias: number;
  /** Montagens em curso; total de passos e de instâncias copiadas (montagem e sincronia). */
  montando: number;
  passos: number;
  copiadas: number;
  /** Nos blocos montados agora: instâncias e bytes só deles (a memória duplicada). */
  instancias: number;
  bytes: number;
  /** Tempo de montar depois do último passe que montou, o maior de um quadro e o maior de um passo (ms). */
  msRefazer: number;
  msRefazerMax: number;
  msPassoMax: number;
}

export interface OpcoesBlocos {
  orcamentoMs?: number;
  trisPorChamada?: number;
  agora?: () => number;
  /** 1 (padrão, `NIVEIS_PADRAO`): só os blocos de 2×2; 2: também os de 4×4. */
  niveis?: 1 | 2;
}

export interface GerenteBlocosSombra extends BlocosDaSombra {
  /** O grupo das malhas de bloco (vai na cena; fica invisível fora do passe). */
  readonly grupo: THREE.Group;
  readonly estado: EstadoBlocosSombra;
  /** Solta todos os blocos. */
  descartar(): void;
}

function mesmasMatrizes(a: THREE.Matrix4, b: THREE.Matrix4): boolean {
  const x = a.elements, y = b.elements;
  for (let k = 0; k < 16; k++) if (x[k] !== y[k]) return false;
  return true;
}

function ehInstancia(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): a is THREE.InstancedBufferAttribute {
  return (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute === true;
}

/** Mesmo conjunto (sem repetição) de malhas? */
function mesmoConjunto(a: readonly THREE.InstancedMesh[], b: readonly THREE.InstancedMesh[]): boolean {
  if (a.length !== b.length) return false;
  for (const m of a) if (!b.includes(m)) return false;
  return true;
}

export function criarBlocosDaSombra(opcoes: OpcoesBlocos = {}): GerenteBlocosSombra {
  const orcamento = opcoes.orcamentoMs ?? ORCAMENTO_MS;
  const trisPorChamada = opcoes.trisPorChamada ?? TRIS_POR_CHAMADA;
  const agora = opcoes.agora ?? ((): number => performance.now());
  const niveis = opcoes.niveis ?? NIVEIS_PADRAO;
  const grupo = new THREE.Group();
  grupo.name = 'sombra_blocos';
  grupo.visible = false;
  grupo.matrixAutoUpdate = false;
  grupo.updateMatrix();
  const porChave = new Map<string, Registro>();
  const porMalha = new WeakMap<THREE.InstancedMesh, Registro>();
  const ativos: Registro[] = [];
  const pendentes = new Set<Registro>();
  const ligados: THREE.InstancedMesh[] = [];
  let passe = 0;
  const estado: EstadoBlocosSombra = {
    blocos: 0, ligados: 0, ligados2: 0, trocados: 0, trisAMais: 0, naoConferem: 0, sozinhos: 0, caros: 0, pendentes: 0, refeitos: 0, sincronias: 0,
    montando: 0, passos: 0, copiadas: 0, instancias: 0, bytes: 0, msRefazer: 0, msRefazerMax: 0, msPassoMax: 0,
  };

  /** Solta a malha de um bloco (montado ou em montagem). */
  const soltarMalha = (b: Bloco): void => {
    const m = b.malha;
    m.removeFromParent();
    m.dispose();
    if (b.propria) {
      // Só os atributos de instância são do bloco: os outros (e o índice) são
      // da geometria compartilhada da flora e continuam na GPU.
      const geo = m.geometry;
      for (const nome of Object.keys(geo.attributes)) if (!ehInstancia(geo.attributes[nome])) geo.deleteAttribute(nome);
      geo.setIndex(null);
      geo.dispose();
    }
  };

  const descartarBloco = (b: Bloco | null): void => {
    if (!b) return;
    soltarMalha(b);
    estado.blocos--;
    estado.instancias -= b.malha.count;
    estado.bytes -= b.bytes;
  };

  const largarMontagem = (r: Registro): void => {
    if (!r.montagem) return;
    soltarMalha(r.montagem.bloco);
    r.montagem = null;
    estado.montando--;
  };

  /** Solta o bloco e a montagem do grupo e o tira da fila. */
  const soltarRegistro = (r: Registro): void => {
    descartarBloco(r.bloco);
    r.bloco = null;
    largarMontagem(r);
    pendentes.delete(r);
  };

  /** Os atributos que não são de instância (os da forma), iguais aos da referência? */
  const mesmaForma = (geo: THREE.BufferGeometry, ref: THREE.BufferGeometry): boolean => {
    if (geo.index !== ref.index || geo.drawRange.start !== ref.drawRange.start || geo.drawRange.count !== ref.drawRange.count) return false;
    if (geo.groups.length !== 0 || ref.groups.length !== 0) return false;
    let n = 0;
    for (const nome in ref.attributes) {
      const a = ref.attributes[nome];
      const b = geo.attributes[nome];
      if (!b) return false;
      if (ehInstancia(a)) {
        if (!ehInstancia(b) || a.itemSize !== b.itemSize || a.normalized !== b.normalized || a.array.constructor !== b.array.constructor) return false;
      } else if (a !== b) return false;
      n++;
    }
    return n === Object.keys(geo.attributes).length && Object.keys(geo.morphAttributes).length === 0;
  };

  /** Os originais podem virar um bloco só (mesmo material, mesma forma, mesma matriz de mundo)? */
  const compativeis = (lista: readonly THREE.InstancedMesh[]): boolean => {
    const ref = lista[0];
    if (Array.isArray(ref.material) || ref.morphTexture !== null || !mesmasMatrizes(ref.matrixWorld, grupo.matrixWorld)) return false;
    let instancia = false;
    for (const nome in ref.geometry.attributes) if (ehInstancia(ref.geometry.attributes[nome])) instancia = true;
    for (const m of lista) {
      if (m.material !== ref.material || m.morphTexture !== null || (m.instanceColor === null) !== (ref.instanceColor === null)) return false;
      if (!mesmasMatrizes(m.matrixWorld, ref.matrixWorld)) return false;
      if (instancia ? !mesmaForma(m.geometry, ref.geometry) : m.geometry !== ref.geometry) return false;
      if ((m.instanceMatrix as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) return false;
    }
    return true;
  };

  const copiarFatia = (b: Bloco, m: THREE.InstancedMesh, f: Fatia): void => {
    const alvo = b.malha;
    (alvo.instanceMatrix.array as Float32Array).set(m.instanceMatrix.array.subarray(0, f.n * 16) as Float32Array, f.inicio * 16);
    f.matriz = m.instanceMatrix;
    f.vMatriz = m.instanceMatrix.version;
    if (m.instanceColor && alvo.instanceColor) {
      (alvo.instanceColor.array as Float32Array).set(m.instanceColor.array.subarray(0, f.n * 3) as Float32Array, f.inicio * 3);
      f.cor = m.instanceColor;
      f.vCor = m.instanceColor.version;
    }
    f.inst.length = 0;
    for (const nome in m.geometry.attributes) {
      const a = m.geometry.attributes[nome];
      if (!ehInstancia(a)) continue;
      const destino = alvo.geometry.attributes[nome] as THREE.InstancedBufferAttribute;
      const tam = a.itemSize;
      (destino.array as Float32Array).set(a.array.subarray(0, f.n * tam) as Float32Array, f.inicio * tam);
      f.inst.push({ nome, ref: a, versao: a.version });
    }
    f.copiada = true;
    estado.copiadas += f.n;
  };

  /** O original mudou (dados ou referência) desde a cópia da fatia? */
  const mudou = (m: THREE.InstancedMesh, f: Fatia): boolean => {
    if (m.instanceMatrix !== f.matriz || m.instanceMatrix.version !== f.vMatriz) return true;
    if (m.instanceColor && (m.instanceColor !== f.cor || m.instanceColor.version !== f.vCor)) return true;
    for (const e of f.inst) {
      const a = m.geometry.attributes[e.nome];
      if (a !== e.ref || a.version !== e.versao) return true;
    }
    return false;
  };

  /**
   * Primeiro passo de uma montagem: solta o bloco velho e cria a malha do
   * novo (sem copiar nada). Conjunto sem bloco possível: `recusados`.
   */
  const iniciar = (r: Registro): void => {
    descartarBloco(r.bloco);
    r.bloco = null;
    largarMontagem(r);
    r.recusados = null;
    const lista = r.vistos.slice();
    if (lista.length < 2 || !compativeis(lista)) {
      r.recusados = lista;
      return;
    }
    const ref = lista[0];
    let total = 0;
    for (const m of lista) total += m.count;
    let geo: THREE.BufferGeometry;
    let propria = false;
    const instNomes: string[] = [];
    for (const nome in ref.geometry.attributes) if (ehInstancia(ref.geometry.attributes[nome])) instNomes.push(nome);
    if (instNomes.length === 0) {
      geo = ref.geometry;
    } else {
      propria = true;
      geo = new THREE.BufferGeometry();
      geo.name = `sombra-bloco:${ref.geometry.name}`;
      for (const nome in ref.geometry.attributes) {
        const a = ref.geometry.attributes[nome];
        if (!ehInstancia(a)) {
          geo.setAttribute(nome, a);
          continue;
        }
        const Tipo = a.array.constructor as new (n: number) => THREE.TypedArray;
        geo.setAttribute(nome, new THREE.InstancedBufferAttribute(new Tipo(total * a.itemSize), a.itemSize, a.normalized, a.meshPerAttribute));
      }
      geo.setIndex(ref.geometry.index);
      geo.setDrawRange(ref.geometry.drawRange.start, ref.geometry.drawRange.count);
    }
    const malha = new THREE.InstancedMesh(geo, ref.material, 0);
    malha.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(total * 16), 16);
    malha.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    if (ref.instanceColor) malha.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3);
    malha.count = total;
    malha.name = `sombra-bloco:${r.chave}`;
    malha.userData.sombraBloco = true;
    // O passe desenha o bloco inteiro: o three não o recorta (o que cai fora
    // da câmera da sombra é cortado pelo próprio raster, sem pixel).
    malha.frustumCulled = false;
    malha.castShadow = false;
    malha.receiveShadow = ref.receiveShadow;
    malha.matrixAutoUpdate = false;
    malha.updateMatrix();
    let bytes = malha.instanceMatrix.array.byteLength + (malha.instanceColor?.array.byteLength ?? 0);
    if (propria) for (const nome in geo.attributes) if (ehInstancia(geo.attributes[nome])) bytes += geo.attributes[nome].array.byteLength;
    const b: Bloco = { malha, propria, fatias: new Map(), bytes };
    let inicio = 0;
    for (const m of lista) {
      b.fatias.set(m, { inicio, n: m.count, matriz: m.instanceMatrix, vMatriz: -1, cor: null, vCor: -1, inst: [], copiada: false });
      inicio += m.count;
    }
    r.montagem = { bloco: b, lista, proxima: 0 };
    estado.montando++;
  };

  /**
   * A montagem ainda é a dos originais vistos (mesmo conjunto, mesmas
   * contagens, compatíveis entre si e com o material do bloco)? As fatias
   * copiadas cujo original mudou voltam a ser copiadas.
   */
  const emDia = (r: Registro, mo: Montagem): boolean => {
    if (!mesmoConjunto(r.vistos, mo.lista) || !compativeis(mo.lista)) return false;
    if (mo.lista[0].material !== mo.bloco.malha.material) return false;
    for (const m of mo.lista) {
      const f = mo.bloco.fatias.get(m)!;
      if (m.count !== f.n) return false;
      if (f.copiada && mudou(m, f)) f.copiada = false;
    }
    return true;
  };

  /** Sem bloco nem montagem, e o conjunto visto já foi tentado e não deu bloco. */
  const recusado = (r: Registro): boolean =>
    r.bloco === null && r.montagem === null && r.recusados !== null && mesmoConjunto(r.vistos, r.recusados);

  /** O índice do próximo original a copiar, a partir de `mo.proxima` (circular); -1: todos copiados. */
  const aCopiar = (mo: Montagem): number => {
    const n = mo.lista.length;
    for (let k = 0; k < n; k++) {
      const i = (mo.proxima + k) % n;
      if (!mo.bloco.fatias.get(mo.lista[i])!.copiada) return i;
    }
    return -1;
  };

  /** A montagem completa vira o bloco do grupo. */
  const concluir = (r: Registro, mo: Montagem): void => {
    r.montagem = null;
    estado.montando--;
    const b = mo.bloco;
    grupo.add(b.malha);
    b.malha.updateMatrixWorld();
    r.bloco = b;
    estado.blocos++;
    estado.refeitos++;
    estado.instancias += b.malha.count;
    estado.bytes += b.bytes;
    // Um 4×4 pronto solta os 2×2 de dentro dele (nenhuma instância em dois blocos).
    if (r.nivel === 2) for (const f of r.filhos) soltarRegistro(f);
  };

  /**
   * Um passo da montagem do grupo: começar (criar a malha) ou copiar UM
   * original; o último copiado conclui. 'saiu': o grupo saiu da fila (bloco
   * pronto ou conjunto recusado); 'recomecou': a montagem em curso não valia
   * mais e começou de novo (o grupo vai para o fim da fila); 'segue'.
   */
  const passo = (r: Registro): 'saiu' | 'recomecou' | 'segue' => {
    const mo = r.montagem;
    if (!mo || !emDia(r, mo)) {
      iniciar(r);
      if (r.montagem === null) return 'saiu';
      return mo ? 'recomecou' : 'segue';
    }
    const i = aCopiar(mo);
    if (i >= 0) {
      const m = mo.lista[i];
      copiarFatia(mo.bloco, m, mo.bloco.fatias.get(m)!);
      mo.proxima = (i + 1) % mo.lista.length;
    }
    if (aCopiar(mo) >= 0) return 'segue';
    concluir(r, mo);
    return 'saiu';
  };

  /**
   * O bloco ainda é o dos originais vistos? Traz para ele o que mudou neles
   * sem mudar o conjunto (instâncias que o fogo mexeu, atributos da forma que
   * a copa trocou). `false`: refazer.
   */
  const conferir = (r: Registro, b: Bloco): boolean => {
    const vistos = r.vistos;
    if (vistos.length !== b.fatias.size) return false;
    const ref = vistos[0];
    const alvo = b.malha;
    if (Array.isArray(ref.material)) return false;
    for (const m of vistos) {
      if (!b.fatias.has(m)) return false;
      if (m.material !== ref.material || m.customDepthMaterial !== ref.customDepthMaterial) return false;
      if ((m.instanceColor === null) !== (alvo.instanceColor === null) || m.morphTexture !== null) return false;
      if (!mesmasMatrizes(m.matrixWorld, alvo.matrixWorld)) return false;
    }
    if (b.propria) {
      // A forma da referência vai para o bloco (a copa T3 chega depois e troca
      // os atributos de todas as geometrias da malha juntas).
      const geo = alvo.geometry;
      if (!mesmaForma(geo, ref.geometry)) {
        for (const nome in ref.geometry.attributes) {
          const a = ref.geometry.attributes[nome];
          if (!ehInstancia(a)) geo.setAttribute(nome, a);
          else if (!geo.attributes[nome]) return false;
        }
        for (const nome of Object.keys(geo.attributes)) if (!ref.geometry.attributes[nome]) geo.deleteAttribute(nome);
        geo.setIndex(ref.geometry.index);
        geo.setDrawRange(ref.geometry.drawRange.start, ref.geometry.drawRange.count);
        if (!mesmaForma(geo, ref.geometry)) return false;
      }
      for (const m of vistos) if (!mesmaForma(m.geometry, geo)) return false;
    } else {
      for (const m of vistos) if (m.geometry !== alvo.geometry) return false;
    }
    for (const m of vistos) {
      const f = b.fatias.get(m)!;
      if (m.count !== f.n) return false;
      if (mudou(m, f)) {
        copiarFatia(b, m, f);
        alvo.instanceMatrix.needsUpdate = true;
        if (alvo.instanceColor) alvo.instanceColor.needsUpdate = true;
        for (const e of f.inst) (alvo.geometry.attributes[e.nome] as THREE.BufferAttribute).needsUpdate = true;
        estado.sincronias++;
      }
    }
    return true;
  };

  const registro = (chave: string, nivel: 1 | 2): Registro => {
    const k = `${nivel}:${chave}`;
    let r = porChave.get(k);
    if (!r) {
      r = {
        chave: k, nivel, pai: null, filhos: [], passe: -1, vistos: [], bloco: null, montagem: null, recusados: null, morto: false,
        pronto: false, vivos: 0, cortados: 0, coberto: -1,
      };
      porChave.set(k, r);
    }
    return r;
  };

  const visto = (r: Registro, malha: THREE.InstancedMesh): void => {
    if (r.passe !== passe) {
      r.passe = passe;
      r.vistos.length = 0;
      r.filhos.length = 0;
      ativos.push(r);
    }
    r.vistos.push(malha);
  };

  /** Desenha o bloco no lugar dos originais que o corte deixou (se ainda confere). */
  const ligar = (r: Registro, desligados: THREE.Object3D[]): boolean => {
    const b = r.bloco!;
    if (!conferir(r, b)) {
      estado.naoConferem++;
      pendentes.add(r);
      return false;
    }
    const ref = r.vistos[0];
    b.malha.material = ref.material;
    b.malha.customDepthMaterial = ref.customDepthMaterial;
    for (const m of r.vistos) {
      if (!m.castShadow) continue;
      m.castShadow = false;
      desligados.push(m);
    }
    b.malha.castShadow = true;
    ligados.push(b.malha);
    estado.ligados++;
    estado.trocados += r.vivos;
    estado.trisAMais += r.cortados;
    return true;
  };

  const gerente: GerenteBlocosSombra = {
    grupo,
    estado,
    comecar(): void {
      passe++;
      ativos.length = 0;
    },
    candidata(malha: THREE.InstancedMesh, bloco: string): void {
      if (!malha.name.startsWith('flora:')) return;
      let r = porMalha.get(malha);
      if (!r || r.morto) {
        r = registro(`${bloco}|${String(malha.userData.malha ?? malha.name)}`, 1);
        porMalha.set(malha, r);
      }
      visto(r, malha);
      if (niveis < 2) return;
      if (!r.pai || r.pai.morto) {
        // O bloco de 4×4 chunks que contém este (as chaves do bloco de 2×2 divididas por 2).
        const [bx, bz] = bloco.split(',').map(Number);
        r.pai = registro(`${Math.floor(bx / 2)},${Math.floor(bz / 2)}|${String(malha.userData.malha ?? malha.name)}`, 2);
      }
      visto(r.pai, malha);
      if (!r.pai.filhos.includes(r)) r.pai.filhos.push(r);
    },
    ativar(desligados: THREE.Object3D[]): void {
      estado.ligados = 0;
      estado.ligados2 = 0;
      estado.trocados = 0;
      estado.trisAMais = 0;
      estado.naoConferem = 0;
      estado.sozinhos = 0;
      estado.caros = 0;
      // 1. Cada grupo: o bloco existe e é dos originais vistos? Os votos.
      for (const r of ativos) {
        r.pronto = false;
        r.vivos = 0;
        r.cortados = 0;
        for (const m of r.vistos) {
          if (m.castShadow) r.vivos++;
          else r.cortados += triangulosDe(m);
        }
        const b = r.bloco;
        if (!b) continue;
        // O conjunto (barato); a conferência dos dados só quando o bloco vai
        // ser desenhado.
        let mesmo = r.vistos.length === b.fatias.size;
        for (let i = 0; mesmo && i < r.vistos.length; i++) mesmo = b.fatias.has(r.vistos[i]);
        if (!mesmo) {
          estado.naoConferem++;
          continue;
        }
        r.pronto = true;
      }
      // A fila de montagem: os grupos sem bloco do conjunto visto (menos os
      // recusados e, com dois níveis, os 2×2 de um 4×4 que não foi recusado:
      // nenhuma instância em dois blocos).
      for (const r of ativos) {
        if (r.pronto) {
          if (!r.montagem) pendentes.delete(r);
          continue;
        }
        if (recusado(r)) continue;
        if (r.nivel === 1 && r.pai !== null && !recusado(r.pai)) {
          soltarRegistro(r);
          continue;
        }
        pendentes.add(r);
      }
      // 2. O bloco de 4×4 entra quando custa menos (chamadas × peso + triângulos
      // a mais) que o melhor dos de 2×2 e dos originais juntos.
      for (const r of ativos) {
        if (r.nivel !== 2 || !r.pronto || r.vivos < 2) continue;
        let custoFilhos = 0;
        for (const f of r.filhos) {
          if (f.vivos === 0) continue;
          custoFilhos += f.pronto && usarBloco(f.vivos, f.cortados, trisPorChamada) ? trisPorChamada + f.cortados : f.vivos * trisPorChamada;
        }
        if (trisPorChamada + r.cortados >= custoFilhos) continue;
        if (!ligar(r, desligados)) continue;
        estado.ligados2++;
        for (const f of r.filhos) f.coberto = passe;
      }
      // 3. Os de 2×2 que sobraram.
      for (const r of ativos) {
        if (r.nivel !== 1 || r.coberto === passe || !r.pronto) continue;
        if (!usarBloco(r.vivos, r.cortados, trisPorChamada)) {
          if (r.vivos === 1) estado.sozinhos++;
          else if (r.vivos > 1) estado.caros++;
          continue;
        }
        ligar(r, desligados);
      }
      if (ligados.length > 0) grupo.visible = true;
    },
    terminar(): void {
      for (const m of ligados) m.castShadow = false;
      ligados.length = 0;
      grupo.visible = false;
      // O que não apareceu nesta volta saiu da cena (o chunk saiu da janela).
      for (const [chave, r] of porChave) {
        if (r.passe === passe) continue;
        soltarRegistro(r);
        r.morto = true;
        porChave.delete(chave);
      }
      // A montagem aos pedaços: o orçamento é conferido antes de cada passo
      // (o quadro passa dele por no máximo um passo: uma cópia de um original).
      const t0 = agora();
      let passos = 0;
      fila: for (const r of pendentes) {
        for (;;) {
          if (passos > 0 && agora() - t0 >= orcamento) break fila;
          const t = agora();
          const fim = passo(r);
          estado.msPassoMax = Math.max(estado.msPassoMax, agora() - t);
          passos++;
          if (fim === 'saiu') {
            pendentes.delete(r);
            break;
          }
          if (fim === 'recomecou') {
            // Um grupo cujo conjunto pisca não prende a fila: vai para o fim
            // (o Set o visita de novo nesta volta só se o orçamento deixar).
            pendentes.delete(r);
            pendentes.add(r);
            break;
          }
        }
      }
      if (passos > 0) {
        estado.msRefazer = agora() - t0;
        estado.msRefazerMax = Math.max(estado.msRefazerMax, estado.msRefazer);
        estado.passos += passos;
      }
      estado.pendentes = pendentes.size;
    },
    descartar(): void {
      for (const r of porChave.values()) {
        soltarRegistro(r);
        r.morto = true;
      }
      porChave.clear();
      pendentes.clear();
      ativos.length = 0;
    },
  };
  return gerente;
}
