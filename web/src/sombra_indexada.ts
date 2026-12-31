import * as THREE from 'three';
import { tirarFolhaCaida } from './folha_caida';
import { geometriaNaTela } from './folha_perto';
import { novoTipo, percorrerTipo } from './percurso_cena';

/*
 * GEOMETRIA DE SOMBRA INDEXADA (lote 6, chave `sombraIndexada`, 2026-12-15).
 *
 * A flora vem do asset como triângulos soltos (sem índice): cada vértice é
 * calculado uma vez por triângulo. No passe de sombra o programa de
 * profundidade só lê a posição e poucos atributos (`aCurva` de instância, o
 * billboard da T3); sem a normal e a cor, os vértices dos troncos repetem o
 * mesmo dado ~4 vezes (24 % únicos) e os das samambaias ~2 (52 %).
 *
 * Aqui, durante o passe de sombra, cada malha sem índice desenha uma gêmea
 * indexada: só os atributos por vértice que o programa de profundidade LÊ
 * (os ativos do programa já compilado), sem repetidos, e um índice na MESMA
 * ordem dos triângulos de antes; os atributos de instância são os mesmos
 * objetos (o fogo e os blocos os atualizam e a gêmea vê). O vértice roda a
 * mesma conta sobre os mesmos números e os triângulos saem na mesma ordem e
 * no mesmo sentido: o mapa sai igual. A gêmea só existe no passe; a cena, o
 * corte, o cache e a assinatura veem a geometria original.
 */

/** O resultado da remoção dos repetidos: o índice e os atributos compactos. */
export interface Compactada {
  indice: Uint16Array | Uint32Array;
  /** Um por atributo de entrada, na mesma ordem e no mesmo tipo, com só os vértices únicos. */
  atributos: CompactavelArray[];
  unicos: number;
}

/**
 * Os tipos que a compactação aceita: Float32 (comparado bit a bit) e os
 * inteiros dos atributos compactos do AC9 (`atributos_compactos`: f16 em
 * Uint16, int8/uint8/uint16 normalizados), comparados pelo valor guardado.
 */
export type CompactavelArray = Float32Array | Uint16Array | Int16Array | Uint8Array | Int8Array;

/**
 * Remove os vértices repetidos de `n` vértices descritos pelos `arrays`
 * (`tamanhos[k]` números por vértice): dois vértices são o mesmo só
 * se TODOS os números são iguais bit a bit. O índice aponta, para cada
 * vértice de entrada (na ordem), o único dele; o primeiro de cada valor fica
 * com o menor número. Pura (testada).
 */
export function compactarVertices(arrays: readonly CompactavelArray[], tamanhos: readonly number[], n: number): Compactada {
  const bits = arrays.map((a) => (a instanceof Float32Array ? new Uint32Array(a.buffer, a.byteOffset, a.length) : a));
  let cap = 1;
  while (cap < n * 2) cap <<= 1;
  const tabela = new Int32Array(cap).fill(-1);
  const indice = n < 65536 ? new Uint16Array(n) : new Uint32Array(n);
  const origem = new Int32Array(n);
  let unicos = 0;
  const igual = (i: number, j: number): boolean => {
    for (let k = 0; k < bits.length; k++) {
      const b = bits[k], t = tamanhos[k];
      for (let c = 0; c < t; c++) if (b[i * t + c] !== b[j * t + c]) return false;
    }
    return true;
  };
  for (let i = 0; i < n; i++) {
    let h = 0x811c9dc5;
    for (let k = 0; k < bits.length; k++) {
      const b = bits[k], t = tamanhos[k];
      for (let c = 0; c < t; c++) h = Math.imul(h ^ b[i * t + c], 0x01000193);
    }
    let s = (h >>> 0) & (cap - 1);
    let achado = -1;
    while (tabela[s] !== -1) {
      const u = tabela[s];
      if (igual(origem[u], i)) {
        achado = u;
        break;
      }
      s = (s + 1) & (cap - 1);
    }
    if (achado === -1) {
      achado = unicos++;
      origem[achado] = i;
      tabela[s] = achado;
    }
    indice[i] = achado;
  }
  const atributos = arrays.map((a, k) => {
    const t = tamanhos[k];
    const Tipo = a.constructor as new (n: number) => CompactavelArray;
    const saida = new Tipo(unicos * t);
    for (let u = 0; u < unicos; u++) for (let c = 0; c < t; c++) saida[u * t + c] = a[origem[u] * t + c];
    return saida;
  });
  return { indice, atributos, unicos };
}

export function ehInstancia(a: unknown): a is THREE.InstancedBufferAttribute {
  return (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute === true;
}

/** Solta uma geometria montada sem apagar os buffers que ela divide (atributos e índice saem antes). */
export function soltarGeometria(geo: THREE.BufferGeometry): void {
  for (const nome of Object.keys(geo.attributes)) geo.deleteAttribute(nome);
  geo.setIndex(null);
  geo.dispose();
}

/** Chama `f` uma vez, no `dispose` de `geo`. */
export function aoMorrer(geo: THREE.BufferGeometry, f: () => void): void {
  const ouvinte = (): void => {
    geo.removeEventListener('dispose', ouvinte);
    f();
  };
  geo.addEventListener('dispose', ouvinte);
}

/** A compactação de um conjunto de atributos por vértice (as referências e versões de que veio). */
interface Feita {
  fontes: THREE.BufferAttribute[];
  versoes: number[];
  indice: THREE.BufferAttribute;
  atributos: THREE.BufferAttribute[];
}

/** A gêmea de uma geometria (por geometria original). */
interface Gemea {
  geo: THREE.BufferGeometry;
  feita: Feita;
  nomes: string;
  /** Atributos de instância ligados na gêmea (os mesmos objetos da original). */
  instancias: Array<[string, THREE.BufferAttribute]>;
}

/** Compactações por atributo de posição (a mesma geometria da espécie serve todos os chunks e blocos). */
const feitas = new WeakMap<THREE.BufferAttribute, Feita[]>();
/** As gêmeas de cada geometria, por conjunto de atributos lidos (a da sombra e a da tela). */
const gemeas = new WeakMap<THREE.BufferGeometry, Map<string, Gemea>>();

/** Contadores do último passe (captura, testes). */
export const estadoSombraIndexada = { trocadas: 0, gemeas: 0, compactadas: 0, msCompactar: 0 };

function compactacao(fontes: THREE.BufferAttribute[]): Feita | null {
  const pos = fontes[0];
  const lista = feitas.get(pos) ?? [];
  for (const f of lista) {
    if (f.fontes.length !== fontes.length) continue;
    let mesmo = true;
    for (let k = 0; mesmo && k < fontes.length; k++) mesmo = f.fontes[k] === fontes[k] && f.versoes[k] === fontes[k].version;
    if (mesmo) return f;
  }
  for (const a of fontes) if (!aceita(a)) return null;
  const t0 = performance.now();
  const c = compactarVertices(fontes.map((a) => a.array as CompactavelArray), fontes.map((a) => a.itemSize), pos.count);
  estadoSombraIndexada.msCompactar += performance.now() - t0;
  estadoSombraIndexada.compactadas++;
  const f: Feita = {
    fontes: fontes.slice(),
    versoes: fontes.map((a) => a.version),
    indice: new THREE.BufferAttribute(c.indice, 1),
    atributos: c.atributos.map((arr, k) => comoAFonte(arr, fontes[k])),
  };
  // Uma compactação velha da mesma posição (atributo trocado) sai da lista.
  feitas.set(pos, [...lista.filter((x) => x.fontes.every((a, k) => a.version === x.versoes[k])), f].slice(-4));
  return f;
}

/** O three marca o f16 (`HALF_FLOAT` no upload) com este campo, que os tipos não declaram. */
function ehF16(a: THREE.BufferAttribute): boolean {
  return (a as unknown as { isFloat16BufferAttribute?: boolean }).isFloat16BufferAttribute === true;
}

/** Float32 simples, ou um formato compacto do AC9 (inteiro normalizado ou f16). */
function aceita(a: THREE.BufferAttribute): boolean {
  const arr = a.array;
  if (arr instanceof Float32Array) return !a.normalized;
  if (ehF16(a)) return arr instanceof Uint16Array && !a.normalized;
  return a.normalized && (arr instanceof Uint16Array || arr instanceof Int16Array || arr instanceof Uint8Array || arr instanceof Int8Array);
}

/** O atributo compactado no mesmo formato da fonte (f16 continua f16; normalizado continua normalizado). */
function comoAFonte(arr: CompactavelArray, fonte: THREE.BufferAttribute): THREE.BufferAttribute {
  if (ehF16(fonte)) return new THREE.Float16BufferAttribute(arr as Uint16Array, fonte.itemSize);
  return new THREE.BufferAttribute(arr, fonte.itemSize, fonte.normalized);
}

/**
 * A gêmea indexada de `geo` para um programa que lê os atributos `ativos`
 * (nomes), ou `null` (geometria já indexada, sem posição, atributo que não
 * é Float32 simples, morph, ou nada a ganhar).
 */
export function gemeaDeSombra(geo: THREE.BufferGeometry, ativos: readonly string[]): THREE.BufferGeometry | null {
  // Lote 9 (pedido da gerência, CPU do quadro): a mesma geometria com os mesmos
  // atributos (objetos e versões) e a mesma lista de ativos dá a mesma resposta
  // da última vez — sem montar listas, nomes nem procurar a compactação.
  const lembradas = _rapido.get(geo);
  if (lembradas !== undefined && geo.index === null) {
    for (const r of lembradas) {
      if (r.ativos !== ativos || !mesmosAtributos(geo, r)) continue;
      if (r.gemea !== null) copiarDaOriginal(r.gemea, geo);
      return r.gemea;
    }
  }
  const g = gemeaLenta(geo, ativos);
  lembrar(geo, ativos, g);
  return g;
}

/** O que a última chamada viu e respondeu, por lista de ativos (a lista do `ativosDoMaterial`, guardada). */
interface Lembrada {
  ativos: readonly string[];
  attrs: unknown[];
  versoes: number[];
  gemea: THREE.BufferGeometry | null;
}
const _rapido = new WeakMap<THREE.BufferGeometry, Lembrada[]>();
function mesmosAtributos(geo: THREE.BufferGeometry, r: Lembrada): boolean {
  let k = 0;
  for (const nome in geo.attributes) {
    const a = geo.attributes[nome] as THREE.BufferAttribute;
    if (k >= r.attrs.length || r.attrs[k] !== a || r.versoes[k] !== a.version) return false;
    k++;
  }
  return k === r.attrs.length;
}
function lembrar(geo: THREE.BufferGeometry, ativos: readonly string[], gemea: THREE.BufferGeometry | null): void {
  const attrs: unknown[] = [], versoes: number[] = [];
  for (const nome in geo.attributes) {
    const a = geo.attributes[nome] as THREE.BufferAttribute;
    attrs.push(a);
    versoes.push(a.version);
  }
  const lista = (_rapido.get(geo) ?? []).filter((r) => r.ativos !== ativos);
  lista.push({ ativos, attrs, versoes, gemea });
  _rapido.set(geo, lista.slice(-4));
}
/**
 * Solta as gêmeas de `geo`, que passou a ter outros atributos (o MODO veste e despe a copa em massa): sem isto a do
 * modo de antes fica na memória. `compactacoes`: também os vértices compactados, que as envoltas da espécie dividem.
 */
export function soltarGemeas(geo: THREE.BufferGeometry, compactacoes = false): void {
  const porNomes = gemeas.get(geo);
  for (const g of porNomes?.values() ?? []) soltarGeometria(g.geo);
  porNomes?.clear();
  _rapido.delete(geo);
  if (compactacoes) feitas.delete(geo.attributes.position as THREE.BufferAttribute);
}

/** O que o three lê da geometria no desenho: a esfera e a caixa (corte), o trecho e os grupos. */
export function copiarDaOriginal(ng: THREE.BufferGeometry, geo: THREE.BufferGeometry): void {
  ng.boundingSphere = geo.boundingSphere;
  ng.boundingBox = geo.boundingBox;
  ng.drawRange.start = geo.drawRange.start;
  ng.drawRange.count = geo.drawRange.count;
  if (ng.groups !== geo.groups) ng.groups = geo.groups;
}

function gemeaLenta(geo: THREE.BufferGeometry, ativos: readonly string[]): THREE.BufferGeometry | null {
  if (geo.index !== null || !geo.attributes.position || Object.keys(geo.morphAttributes).length !== 0) return null;
  const porVertice: string[] = [];
  for (const nome of ativos) {
    const a = geo.attributes[nome] as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
    if (a === undefined) continue;
    if ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return null;
    if (!ehInstancia(a)) porVertice.push(nome);
  }
  if (porVertice[0] !== 'position') {
    const i = porVertice.indexOf('position');
    if (i < 0) return null;
    porVertice.splice(i, 1);
    porVertice.unshift('position');
  }
  const nomes = porVertice.join(',');
  const fontes = porVertice.map((n) => geo.attributes[n] as THREE.BufferAttribute);
  let porNomes = gemeas.get(geo);
  let g = porNomes?.get(nomes);
  const feita = compactacao(fontes);
  if (feita === null) return null;
  // Nada a ganhar (≥ 97 % únicos): o índice só custaria.
  if (feita.atributos[0].count * 100 >= fontes[0].count * 97) return null;
  const instancias: Array<[string, THREE.BufferAttribute]> = [];
  for (const nome in geo.attributes) {
    const a = geo.attributes[nome];
    if (ehInstancia(a)) instancias.push([nome, a]);
  }
  let valida = g !== undefined && g.feita === feita && g.nomes === nomes && g.instancias.length === instancias.length;
  for (let i = 0; valida && i < instancias.length; i++) {
    valida = g!.instancias[i][0] === instancias[i][0] && g!.instancias[i][1] === instancias[i][1];
  }
  if (!valida) {
    if (g !== undefined) soltarGeometria(g.geo);
    const nova = new THREE.BufferGeometry();
    nova.name = `${geo.name}|sombra-indexada`;
    nova.setIndex(feita.indice);
    porVertice.forEach((n, k) => nova.setAttribute(n, feita.atributos[k]));
    for (const [n, a] of instancias) nova.setAttribute(n, a);
    g = { geo: nova, feita, nomes, instancias };
    estadoSombraIndexada.gemeas++;
    if (porNomes === undefined) {
      porNomes = new Map();
      gemeas.set(geo, porNomes);
      aoMorrer(geo, () => {
        for (const atual of gemeas.get(geo)?.values() ?? []) soltarGeometria(atual.geo);
        gemeas.delete(geo);
      });
    }
    porNomes.set(nomes, g);
  }
  // O trecho e os grupos valem na gêmea: um vértice de antes = uma posição do índice.
  copiarDaOriginal(g!.geo, geo);
  return g!.geo;
}

/** Os atributos que os programas já compilados de `mat` leem (a união, se há mais de um); `null` sem programa. */
export function ativosDoMaterial(renderer: THREE.WebGLRenderer, mat: THREE.Material): string[] | null {
  if (!renderer.properties) return null;
  const props = renderer.properties.get(mat) as { programs?: Map<unknown, { getAttributes(): Record<string, unknown> }> };
  const programas = props.programs;
  if (!programas || programas.size === 0) return null;
  // Lote 9: a lista fica guardada enquanto o mapa de programas do material não muda
  // (a mesma lista, o mesmo objeto: é a chave do caminho rápido da gêmea).
  const guardada = _ativos.get(mat);
  if (guardada !== undefined && guardada.programas === programas && guardada.n === programas.size) return guardada.nomes;
  const nomes = new Set<string>();
  for (const p of programas.values()) for (const n of Object.keys(p.getAttributes())) nomes.add(n);
  const lista = [...nomes];
  _ativos.set(mat, { programas, n: programas.size, nomes: lista });
  return lista;
}
const _ativos = new WeakMap<THREE.Material, { programas: unknown; n: number; nomes: string[] }>();

/*
 * NA TELA (lote 6, chave `floraIndexadaTela`, decisão 5 do operador): a
 * mesma gêmea, agora com TODOS os atributos que o programa da tela lê
 * (normal e cor incluídas). Os cartões e os billboards da copa T3 repetem
 * vértices iguais (o billboard de 6 vira 4), samambaias, salgueiro e os
 * troncos de normal macia também. A moita perto da câmera entra na forma de
 * perto (`folha_perto`). A troca é feita no `onBeforeRender` da cena (o three guarda a
 * geometria de cada desenho ao montar a lista); o passe de sombra e o fim do
 * desenho devolvem as originais.
 */
const _tela: THREE.Mesh[] = [];
const _telaOriginais: THREE.BufferGeometry[] = [];
/** DS33: as copas sem folha nenhuma, escondidas até o passe de sombra ou o fim do desenho. */
const _nuas: THREE.Mesh[] = [];
const _flora = novoTipo((o) => {
  const m = o as THREE.SkinnedMesh;
  return m.isMesh && !m.isSkinnedMesh && o.name.startsWith('flora:') ? (m as THREE.Mesh) : null;
});

/** Medição: malhas da tela com gêmea no último quadro. */
export const estadoIndexadaTela = { trocadas: 0 };

/** Devolve as geometrias originais e as copas nuas da tela (no passe de sombra e no fim do desenho). */
export function restaurarGemeasDaTela(): void {
  for (let i = 0; i < _tela.length; i++) _tela[i].geometry = _telaOriginais[i];
  _tela.length = 0;
  _telaOriginais.length = 0;
  for (const m of _nuas) m.visible = true;
  _nuas.length = 0;
}

/** Liga a gêmea indexada da flora nos desenhos de `cena` com a câmera principal. */
export function ligarIndexadaNaTela(
  renderer: THREE.WebGLRenderer,
  cena: THREE.Scene,
  cameraPrincipal: () => THREE.Camera | null,
  ligada: () => boolean,
): void {
  const trocar = (m: THREE.Mesh, camera: THREE.Camera): void => {
    if (!m.visible || Array.isArray(m.material)) return;
    // Material que mudou e ainda vai compilar: a lista é a do programa de antes, e a gêmea dela não teria o atributo novo.
    if (((renderer.properties.get(m.material) as { __version?: number }).__version ?? m.material.version) !== m.material.version) return;
    const ativos = ativosDoMaterial(renderer, m.material);
    if (ativos === null) return;
    const daTela = geometriaNaTela(m, camera), g = gemeaDeSombra(daTela, ativos) ?? daTela;
    if (g === m.geometry) return;
    _tela.push(m);
    _telaOriginais.push(m.geometry);
    m.geometry = g;
    if (!tirarFolhaCaida(g, m, m.material)) {
      m.visible = false;
      _nuas.push(m);
    }
  };
  const antes = cena.onBeforeRender;
  cena.onBeforeRender = function (this: THREE.Scene, ...args: Parameters<THREE.Object3D['onBeforeRender']>): void {
    antes.apply(this, args);
    restaurarGemeasDaTela();
    if (!ligada() || args[2] !== cameraPrincipal()) return;
    const camera = args[2];
    percorrerTipo(cena, _flora, (m) => trocar(m, camera));
    estadoIndexadaTela.trocadas = _tela.length;
  };
  const depois = cena.onAfterRender;
  cena.onAfterRender = function (this: THREE.Scene, ...args: Parameters<THREE.Object3D['onAfterRender']>): void {
    restaurarGemeasDaTela();
    depois.apply(this, args);
  };
}
