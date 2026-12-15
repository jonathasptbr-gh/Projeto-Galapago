import * as THREE from 'three';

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
  /** Um por atributo de entrada, na mesma ordem, com só os vértices únicos. */
  atributos: Float32Array[];
  unicos: number;
}

/**
 * Remove os vértices repetidos de `n` vértices descritos pelos `arrays`
 * (Float32, `tamanhos[k]` números por vértice): dois vértices são o mesmo só
 * se TODOS os números são iguais bit a bit. O índice aponta, para cada
 * vértice de entrada (na ordem), o único dele; o primeiro de cada valor fica
 * com o menor número. Pura (testada).
 */
export function compactarVertices(arrays: readonly Float32Array[], tamanhos: readonly number[], n: number): Compactada {
  const bits = arrays.map((a) => new Uint32Array(a.buffer, a.byteOffset, a.length));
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
    const saida = new Float32Array(unicos * t);
    for (let u = 0; u < unicos; u++) for (let c = 0; c < t; c++) saida[u * t + c] = a[origem[u] * t + c];
    return saida;
  });
  return { indice, atributos, unicos };
}

function ehInstancia(a: unknown): boolean {
  return (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute === true;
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
const gemeas = new WeakMap<THREE.BufferGeometry, Gemea>();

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
  for (const a of fontes) if (!(a.array instanceof Float32Array) || a.normalized) return null;
  const t0 = performance.now();
  const c = compactarVertices(fontes.map((a) => a.array as Float32Array), fontes.map((a) => a.itemSize), pos.count);
  estadoSombraIndexada.msCompactar += performance.now() - t0;
  estadoSombraIndexada.compactadas++;
  const f: Feita = {
    fontes: fontes.slice(),
    versoes: fontes.map((a) => a.version),
    indice: new THREE.BufferAttribute(c.indice, 1),
    atributos: c.atributos.map((arr, k) => new THREE.BufferAttribute(arr, fontes[k].itemSize)),
  };
  // Uma compactação velha da mesma posição (atributo trocado) sai da lista.
  feitas.set(pos, [...lista.filter((x) => x.fontes.every((a, k) => a.version === x.versoes[k])), f].slice(-4));
  return f;
}

/** Solta a gêmea sem apagar os buffers que ela divide (os da compactação e os de instância). */
function soltarGemea(g: Gemea): void {
  const geo = g.geo;
  for (const nome of Object.keys(geo.attributes)) geo.deleteAttribute(nome);
  geo.setIndex(null);
  geo.dispose();
}

/**
 * A gêmea indexada de `geo` para um programa que lê os atributos `ativos`
 * (nomes), ou `null` (geometria já indexada, sem posição, atributo que não
 * é Float32 simples, morph, ou nada a ganhar).
 */
export function gemeaDeSombra(geo: THREE.BufferGeometry, ativos: readonly string[]): THREE.BufferGeometry | null {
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
  let g = gemeas.get(geo);
  const feita = compactacao(fontes);
  if (feita === null) return null;
  // Nada a ganhar (≥ 90 % únicos): o índice só custaria.
  if (feita.atributos[0].count * 10 >= fontes[0].count * 9) return null;
  const instancias: Array<[string, THREE.BufferAttribute]> = [];
  for (const nome in geo.attributes) {
    const a = geo.attributes[nome];
    if (ehInstancia(a)) instancias.push([nome, a as THREE.BufferAttribute]);
  }
  let valida = g !== undefined && g.feita === feita && g.nomes === nomes && g.instancias.length === instancias.length;
  for (let i = 0; valida && i < instancias.length; i++) {
    valida = g!.instancias[i][0] === instancias[i][0] && g!.instancias[i][1] === instancias[i][1];
  }
  if (!valida) {
    if (g !== undefined) soltarGemea(g);
    const nova = new THREE.BufferGeometry();
    nova.name = `${geo.name}|sombra-indexada`;
    nova.setIndex(feita.indice);
    porVertice.forEach((n, k) => nova.setAttribute(n, feita.atributos[k]));
    for (const [n, a] of instancias) nova.setAttribute(n, a);
    g = { geo: nova, feita, nomes, instancias };
    gemeas.set(geo, g);
    estadoSombraIndexada.gemeas++;
    const original = geo;
    const aoSoltar = (): void => {
      original.removeEventListener('dispose', aoSoltar);
      const atual = gemeas.get(original);
      if (atual) soltarGemea(atual);
      gemeas.delete(original);
    };
    geo.addEventListener('dispose', aoSoltar);
  }
  const ng = g!.geo;
  // O que o three lê da geometria no passe: a esfera e a caixa (corte), o trecho e os grupos (no mesmo índice: um vértice de antes = uma posição do índice).
  ng.boundingSphere = geo.boundingSphere;
  ng.boundingBox = geo.boundingBox;
  ng.drawRange.start = geo.drawRange.start;
  ng.drawRange.count = geo.drawRange.count;
  if (ng.groups !== geo.groups) ng.groups = geo.groups;
  return ng;
}
