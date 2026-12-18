import * as THREE from 'three';

/*
 * AC9 · ATRIBUTOS DE VÉRTICE COMPACTOS (item 4 do estudo WEB, 2026-12-17).
 *
 * A flora e a grama mandavam tudo em `Float32`, inclusive a cor (hex → 3
 * floats). Aqui cada atributo por vértice conhecido vai ao menor formato que
 * o shader lê SEM mudar uma linha de GLSL (o tipo do `attribute` continua
 * `vec2/3/4` de float; o WebGL converte na busca do vértice):
 *
 * | atributo            | antes      | depois                         |
 * |---------------------|------------|--------------------------------|
 * | `position`          | 3 × f32    | 3 × f16 (`HALF_FLOAT`)         |
 * | `normal`            | 3 × f32    | 3 × int8 normalizado           |
 * | `color`             | 3 × f32    | 3 × uint8 normalizado (linear) |
 * | `uv`, `aUvT3`       | 2 × f32    | 2 × uint16 normalizado         |
 * | `aT3`               | 4 × f32    | 4 × f16                        |
 * | `aPendulo`, `aFronde`, `aLado` | f32 | f16                   |
 *
 * Erro: a posição local da flora vai até 14,6 u; o f16 guarda 11 bits de
 * mantissa, meio degrau de 0,004 u acima de 8 u (topo das árvores altas) e
 * ≤ 0,002 u abaixo. Na altura padrão da câmera (18,75 u na tela) é ~0,3 px;
 * no zoom mais perto (6 u), ~1 px físico só no topo das árvores. A cor em 8
 * bits lineares erra ≤ 1 nível sRGB em 99,6 % dos canais (2–3 nos verdes
 * mais escuros). O `uv` em [0, 1] erra 1/65535. O zero exato (aT3.z = 0, a
 * ponta sem lado) continua zero nos três formatos.
 *
 * A instância continua no `instanceMatrix` (mat4): trocar por 2 `vec4` mexe
 * em todo patch que lê a matriz (vento, oclusão, T3, frutos, sombra) — fica
 * como sobra do AC9.
 *
 * Chave: ⚙ › TESTES DA VERSÃO › ATRIBUTOS COMPACTOS (`?atributosCompactos=0`
 * volta ao Float32). Lida quando a geometria nasce: o botão grava e recarrega.
 */
export const ATRIBUTOS_COMPACTOS = {
  ligado: true,
  /**
   * B53 (S24, Adreno 750, 2026-12-18): com a copa T3 compacta, árvores de
   * várias espécies apareciam só com os galhos no aparelho (no SwiftShader,
   * certas); com ATRIBUTOS COMPACTOS desligado o operador não achou mais
   * nenhuma. A copa T3 (em pé, deitada e a forma simples da sombra) fica em
   * Float32 por padrão (~84 mil vértices × 36 B ≈ +3 MB, mais as gêmeas
   * indexadas); o resto segue compacto. Ligada: o caminho de antes (botão
   * COPA T3 COMPACTA, recarrega).
   */
  copaT3: false,
};

/** B53: a copa T3 compacta só com as duas chaves ligadas. */
export function compactaNaCopaT3(): boolean {
  return ATRIBUTOS_COMPACTOS.ligado && ATRIBUTOS_COMPACTOS.copaT3;
}

type Regra = 'f16' | 'snorm8' | 'unorm8' | 'unorm16';

/** O formato de cada atributo por nome (os que não estão aqui ficam como estão). */
export const REGRAS_COMPACTAS: Readonly<Record<string, Regra>> = {
  position: 'f16',
  normal: 'snorm8',
  color: 'unorm8',
  uv: 'unorm16',
  aUvT3: 'unorm16',
  aT3: 'f16',
  aPendulo: 'f16',
  aFronde: 'f16',
  aLado: 'f16',
};

const limitar = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

/**
 * f16 ao MAIS PRÓXIMO. O `DataUtils.toHalfFloat` do three trunca a mantissa
 * (para o zero): erro de até um degrau inteiro (0,008 u acima de 8 u). Aqui
 * o vizinho de módulo maior entra quando fica mais perto: meio degrau.
 */
export function paraF16(x: number): number {
  const h = THREE.DataUtils.toHalfFloat(x);
  if ((h & 0x7c00) === 0x7c00) return h;
  const prox = h + 1;
  if ((prox & 0x7c00) === 0x7c00) return h;
  const eh = Math.abs(THREE.DataUtils.fromHalfFloat(h) - x);
  const ep = Math.abs(THREE.DataUtils.fromHalfFloat(prox) - x);
  return ep < eh ? prox : h;
}

/** Um atributo Float32 simples no formato da regra (o mesmo `itemSize`); `null` se não couber. */
export function compactarAtributo(a: THREE.BufferAttribute, regra: Regra): THREE.BufferAttribute | null {
  const src = a.array;
  if (!(src instanceof Float32Array) || a.normalized) return null;
  const n = src.length;
  switch (regra) {
    case 'f16': {
      const out = new Uint16Array(n);
      for (let i = 0; i < n; i++) out[i] = paraF16(src[i]);
      return new THREE.Float16BufferAttribute(out, a.itemSize);
    }
    case 'snorm8': {
      const out = new Int8Array(n);
      for (let i = 0; i < n; i++) out[i] = Math.round(limitar(src[i], -1, 1) * 127);
      return new THREE.BufferAttribute(out, a.itemSize, true);
    }
    case 'unorm8': {
      for (let i = 0; i < n; i++) if (src[i] < -1e-6 || src[i] > 1 + 1e-6) return null;
      const out = new Uint8Array(n);
      for (let i = 0; i < n; i++) out[i] = Math.round(limitar(src[i], 0, 1) * 255);
      return new THREE.BufferAttribute(out, a.itemSize, true);
    }
    case 'unorm16': {
      for (let i = 0; i < n; i++) if (src[i] < -1e-6 || src[i] > 1 + 1e-6) return null;
      const out = new Uint16Array(n);
      for (let i = 0; i < n; i++) out[i] = Math.round(limitar(src[i], 0, 1) * 65535);
      return new THREE.BufferAttribute(out, a.itemSize, true);
    }
  }
}

/**
 * Troca, na geometria, cada atributo por vértice de `REGRAS_COMPACTAS` pelo
 * compacto (com a chave ligada). A esfera e a caixa já calculadas ficam (vêm
 * do Float32, mais exatas). Devolve a mesma geometria.
 */
export function compactarGeometria(geo: THREE.BufferGeometry, ligado = ATRIBUTOS_COMPACTOS.ligado): THREE.BufferGeometry {
  if (!ligado) return geo;
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  for (const nome of Object.keys(geo.attributes)) {
    const regra = REGRAS_COMPACTAS[nome];
    const a = geo.attributes[nome] as THREE.BufferAttribute;
    if (!regra || (a as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) continue;
    if ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) continue;
    const c = compactarAtributo(a, regra);
    if (c) geo.setAttribute(nome, c);
  }
  return geo;
}

/** Um atributo solto (fora de geometria) pela regra do nome, com a chave ligada. */
export function compactarSolto(nome: string, a: THREE.BufferAttribute, ligado = ATRIBUTOS_COMPACTOS.ligado): THREE.BufferAttribute {
  const regra = REGRAS_COMPACTAS[nome];
  if (!ligado || !regra) return a;
  return compactarAtributo(a, regra) ?? a;
}

/** Bytes por vértice dos atributos POR VÉRTICE da geometria (sem índice nem instância). */
export function bytesPorVertice(geo: THREE.BufferGeometry): number {
  let total = 0;
  for (const nome of Object.keys(geo.attributes)) {
    const a = geo.attributes[nome] as THREE.BufferAttribute;
    if ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) continue;
    total += a.itemSize * (a.array as THREE.TypedArray).BYTES_PER_ELEMENT;
  }
  return total;
}
