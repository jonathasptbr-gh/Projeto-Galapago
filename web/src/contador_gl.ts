/**
 * CONTADOR DE ENVIOS À GPU (2026-12-15, registro detalhado).
 *
 * Invólucros finos em cima do contexto WebGL: cada `bufferData`,
 * `bufferSubData`, `texImage*`, `texSubImage*` e `compressed*` soma uma
 * chamada e os bytes que leva; `createBuffer`/`createTexture` e `linkProgram`
 * (um programa compilado) também contam. Só contadores: nada lê de volta da
 * GPU nem força sincronização, e o invólucro não aloca (os argumentos vão por
 * posição, sem `...rest` nem `arguments`). O `three` chama `gl.<função>` pelo
 * objeto do contexto a cada vez, então trocar a propriedade da instância basta.
 *
 * `bytesDoEnvio` é pura (testada): o tamanho do dado em cada assinatura do
 * WebGL 1/2. Fonte de imagem (`ImageBitmap`, `<img>`, `<canvas>`, vídeo) conta
 * largura × altura × 4; `null` (só reserva) e deslocamento de PBO contam 0.
 */

export const FUNCOES_ENVIO = [
  'bufferData', 'bufferSubData',
  'texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D',
  'compressedTexImage2D', 'compressedTexSubImage2D', 'compressedTexImage3D', 'compressedTexSubImage3D',
] as const;
export type FuncaoEnvio = (typeof FUNCOES_ENVIO)[number];

interface ComTamanho {
  width?: number;
  height?: number;
  videoWidth?: number;
  videoHeight?: number;
  naturalWidth?: number;
  naturalHeight?: number;
}

function ehVista(v: unknown): v is ArrayBufferView {
  return typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(v);
}

/** Bytes de um dado de buffer/textura (vista tipada, ArrayBuffer, número). */
function bytesDe(dado: unknown, srcOffset: unknown, comprimento: unknown): number {
  if (dado === null || dado === undefined) return 0;
  if (typeof dado === 'number') return 0;
  if (dado instanceof ArrayBuffer) return dado.byteLength;
  if (ehVista(dado)) {
    const bpe = (dado as unknown as { BYTES_PER_ELEMENT?: number }).BYTES_PER_ELEMENT ?? 1;
    const c = typeof comprimento === 'number' ? comprimento : 0;
    if (c > 0) return c * bpe;
    const o = typeof srcOffset === 'number' ? srcOffset : 0;
    return Math.max(0, dado.byteLength - o * bpe);
  }
  return 0;
}

/** Bytes de uma fonte de imagem (largura × altura × 4). */
function bytesDeImagem(fonte: unknown, profundidade = 1): number {
  if (!fonte || typeof fonte !== 'object') return 0;
  const f = fonte as ComTamanho;
  const w = f.videoWidth || f.naturalWidth || f.width || 0;
  const h = f.videoHeight || f.naturalHeight || f.height || 0;
  return w * h * 4 * profundidade;
}

/**
 * Bytes que uma chamada de envio leva (`a`: os `n` argumentos, na ordem do GL).
 * Assinaturas: WebGL 1 (fonte de imagem com 6/7 argumentos) e WebGL 2
 * (dimensões explícitas, `srcOffset` e comprimento opcionais, PBO).
 */
export function bytesDoEnvio(nome: FuncaoEnvio, a: ArrayLike<unknown>, n = a.length): number {
  switch (nome) {
    case 'bufferData':
      // (alvo, tamanho | dado, uso, srcOffset?, comprimento?) — o tamanho só reserva.
      return typeof a[1] === 'number' ? a[1] : bytesDe(a[1], a[3], a[4]);
    case 'bufferSubData':
      // (alvo, dstByteOffset, dado, srcOffset?, comprimento?)
      return bytesDe(a[2], a[3], a[4]);
    case 'texImage2D':
      // WebGL 1: (alvo, nível, fmt, formato, tipo, fonte)
      if (n === 6) return bytesDeImagem(a[5]);
      // (alvo, nível, fmt, w, h, borda, formato, tipo, pixels | fonte | pboOffset, srcOffset?)
      return ehVista(a[8]) ? bytesDe(a[8], a[9], undefined) : typeof a[8] === 'number' || a[8] == null
        ? 0 : (Number(a[3]) || 0) * (Number(a[4]) || 0) * 4;
    case 'texSubImage2D':
      // WebGL 1: (alvo, nível, x, y, formato, tipo, fonte)
      if (n === 7) return bytesDeImagem(a[6]);
      return ehVista(a[8]) ? bytesDe(a[8], a[9], undefined) : typeof a[8] === 'number' || a[8] == null
        ? 0 : (Number(a[4]) || 0) * (Number(a[5]) || 0) * 4;
    case 'texImage3D':
      // (alvo, nível, fmt, w, h, d, borda, formato, tipo, pixels | fonte, srcOffset?)
      return ehVista(a[9]) ? bytesDe(a[9], a[10], undefined) : typeof a[9] === 'number' || a[9] == null
        ? 0 : (Number(a[3]) || 0) * (Number(a[4]) || 0) * (Number(a[5]) || 0) * 4;
    case 'texSubImage3D':
      // (alvo, nível, x, y, z, w, h, d, formato, tipo, pixels | fonte, srcOffset?)
      return ehVista(a[10]) ? bytesDe(a[10], a[11], undefined) : typeof a[10] === 'number' || a[10] == null
        ? 0 : (Number(a[5]) || 0) * (Number(a[6]) || 0) * (Number(a[7]) || 0) * 4;
    case 'compressedTexImage2D':
      // (alvo, nível, fmt, w, h, borda, dado, srcOffset?, comprimento?) | (…, imageSize, pboOffset)
      return typeof a[6] === 'number' ? a[6] : bytesDe(a[6], a[7], a[8]);
    case 'compressedTexSubImage2D':
      // (alvo, nível, x, y, w, h, formato, dado, srcOffset?, comprimento?)
      return typeof a[7] === 'number' ? a[7] : bytesDe(a[7], a[8], a[9]);
    case 'compressedTexImage3D':
      // (alvo, nível, fmt, w, h, d, borda, dado, srcOffset?, comprimento?)
      return typeof a[7] === 'number' ? a[7] : bytesDe(a[7], a[8], a[9]);
    case 'compressedTexSubImage3D':
      // (alvo, nível, x, y, z, w, h, d, formato, dado, srcOffset?, comprimento?)
      return typeof a[9] === 'number' ? a[9] : bytesDe(a[9], a[10], a[11]);
  }
  return 0;
}

export type Fn = (...a: unknown[]) => unknown;

/** Chama `f` com exatamente `n` argumentos (o WebGL escolhe a assinatura pelo número). */
export function chamar(f: Fn, gl: unknown, n: number, a: unknown, b: unknown, c: unknown, d: unknown, e: unknown,
  g: unknown, h: unknown, i: unknown, j: unknown, k: unknown, l: unknown, m: unknown): unknown {
  switch (n) {
    case 0: return f.call(gl);
    case 1: return f.call(gl, a);
    case 2: return f.call(gl, a, b);
    case 3: return f.call(gl, a, b, c);
    case 4: return f.call(gl, a, b, c, d);
    case 5: return f.call(gl, a, b, c, d, e);
    case 6: return f.call(gl, a, b, c, d, e, g);
    case 7: return f.call(gl, a, b, c, d, e, g, h);
    case 8: return f.call(gl, a, b, c, d, e, g, h, i);
    case 9: return f.call(gl, a, b, c, d, e, g, h, i, j);
    case 10: return f.call(gl, a, b, c, d, e, g, h, i, j, k);
    case 11: return f.call(gl, a, b, c, d, e, g, h, i, j, k, l);
    default: return f.call(gl, a, b, c, d, e, g, h, i, j, k, l, m);
  }
}

export class ContadorGl {
  /** Desligado: os invólucros só repassam. */
  ativo = true;
  /** Contadores do quadro corrente (zerados por `zerarQuadro`). */
  envios = 0;
  bytes = 0;
  programas = 0;
  buffers = 0;
  texturas = 0;
  /** Totais da sessão. */
  totalEnvios = 0;
  totalBytes = 0;
  totalProgramas = 0;

  zerarQuadro(): void {
    this.envios = 0;
    this.bytes = 0;
    this.programas = 0;
    this.buffers = 0;
    this.texturas = 0;
  }

  /** Instala os invólucros no contexto (uma vez por contexto). */
  static instalar(gl: object): ContadorGl {
    const c = new ContadorGl();
    const alvo = gl as Record<string, unknown>;
    // Argumentos reaproveitados para `bytesDoEnvio` (sem alocar por chamada).
    const args: unknown[] = new Array(13).fill(undefined);
    for (const nome of FUNCOES_ENVIO) {
      const original = alvo[nome] as Fn | undefined;
      if (typeof original !== 'function') continue;
      alvo[nome] = function (this: unknown, a?: unknown, b?: unknown, cc?: unknown, d?: unknown, e?: unknown,
        g?: unknown, h?: unknown, i?: unknown, j?: unknown, k?: unknown, l?: unknown, m?: unknown) {
        // eslint-disable-next-line prefer-rest-params
        const n = arguments.length;
        if (c.ativo) {
          args[0] = a; args[1] = b; args[2] = cc; args[3] = d; args[4] = e; args[5] = g;
          args[6] = h; args[7] = i; args[8] = j; args[9] = k; args[10] = l; args[11] = m;
          const bytes = bytesDoEnvio(nome, args, n);
          for (let x = 0; x < 12; x++) args[x] = undefined;
          c.envios++;
          c.bytes += bytes;
          c.totalEnvios++;
          c.totalBytes += bytes;
        }
        return chamar(original, gl, n, a, b, cc, d, e, g, h, i, j, k, l, m);
      };
    }
    const contar = (nome: string, somar: () => void): void => {
      const original = alvo[nome] as Fn | undefined;
      if (typeof original !== 'function') return;
      alvo[nome] = function (this: unknown, a?: unknown) {
        if (c.ativo) somar();
        // eslint-disable-next-line prefer-rest-params
        return arguments.length ? original.call(gl, a) : original.call(gl);
      };
    };
    contar('createBuffer', () => c.buffers++);
    contar('createTexture', () => c.texturas++);
    contar('linkProgram', () => {
      c.programas++;
      c.totalProgramas++;
    });
    return c;
  }
}
