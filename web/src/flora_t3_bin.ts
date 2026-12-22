import type { ContornosT3, MalhaT3 } from './copa_t3_view';

/*
 * O pacote da copa T3 (`public/data/flora_t3.bin`), gravado pela oficina
 * (`binarioT3` em `tools/flora/t3_pack.mjs`), já descomprimido:
 *
 * - `T3B1`, o tamanho do cabeçalho (uint32) e o cabeçalho em JSON: contornos,
 *   paleta, lado do atlas e, por malha, nome, vértices e se tem pêndulo;
 * - as colunas (uma por componente, com as malhas em sequência): cor na paleta,
 *   `v`, `n`, `uv`, `b` e `p`, em milésimos (int16). Cada coluna vai como a
 *   diferença para o vértice anterior, todos os bytes baixos e depois os altos:
 *   é o que o gzip comprime melhor;
 * - o atlas, um canal depois do outro: brilho e alfa.
 *
 * Fica guardado em int16; a malha em números comuns nasce quando é pedida, com
 * os mesmos valores do JSON da oficina (3 casas). Sem `three`: a oficina lê por aqui.
 */
export interface FloraT3 {
  readonly nomes: readonly string[];
  readonly contornos: ContornosT3;
  /** Dois canais intercalados por pixel: brilho e alfa. */
  readonly atlas: { readonly largura: number; readonly altura: number; readonly dados: Uint8Array<ArrayBuffer> };
  /** A malha da copa, feita na hora (`null`: não há essa copa). */
  malha(nome: string): MalhaT3 | null;
}

interface Cabecalho {
  contornos: ContornosT3;
  paleta: string[];
  atlas: { largura: number; altura: number };
  malhas: { nome: string; vertices: number; pendulo?: boolean }[];
}

export function lerFloraT3(bytes: Uint8Array): FloraT3 {
  if (bytes.length < 8 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'T3B1') throw new Error('flora_t3.bin: formato desconhecido');
  let o = 8 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true);
  const { contornos, paleta, atlas, malhas } = JSON.parse(new TextDecoder().decode(bytes.subarray(8, o))) as Cabecalho;
  const inicios = new Map<string, Lugar>();
  let total = 0;
  let comPendulo = 0;
  for (const m of malhas) {
    if (!m.nome.startsWith('Folhas_') || !(m.vertices > 0) || m.vertices % 3 !== 0) throw new Error(`flora_t3.bin: ${m.nome} não é copa`);
    inicios.set(m.nome, { inicio: total, vertices: m.vertices, pendulo: m.pendulo ? comPendulo : -1 });
    total += m.vertices;
    if (m.pendulo) comPendulo += m.vertices;
  }
  const pixels = atlas.largura * atlas.altura;
  if (bytes.length !== o + total * 2 * 13 + comPendulo * 2 * 3 + pixels * 2) throw new Error('flora_t3.bin: tamanho errado');

  const coluna = (n: number): Int16Array => {
    const c = new Int16Array(n);
    let x = 0;
    for (let i = 0; i < n; i++) c[i] = x += bytes[o + i] | (bytes[o + n + i] << 8);
    o += n * 2;
    return c;
  };
  const colunas = (k: number, n: number): Int16Array[] => Array.from({ length: k }, () => coluna(n));
  const [cor] = colunas(1, total);
  const v = colunas(3, total);
  const n = colunas(3, total);
  const uv = colunas(2, total);
  const b = colunas(4, total);
  const p = colunas(3, comPendulo);
  const dados = new Uint8Array(pixels * 2);
  for (let i = 0; i < pixels; i++) {
    dados[i * 2] = bytes[o + i];
    dados[i * 2 + 1] = bytes[o + pixels + i];
  }

  return copas(inicios, contornos, { largura: atlas.largura, altura: atlas.altura, dados }, paleta, { cor, v, n, uv, b, p });
}

interface Lugar { inicio: number; vertices: number; pendulo: number }

const juntar = (cs: Int16Array[], inicio: number, vertices: number): number[] => {
  const k = cs.length;
  const out = new Array<number>(vertices * k);
  for (let i = 0; i < vertices; i++) for (let j = 0; j < k; j++) out[i * k + j] = cs[j][inicio + i] / 1000;
  return out;
};

/** Fora de `lerFloraT3` de propósito: uma função criada lá dentro seguraria o arquivo inteiro (4,4 MB) na memória. */
function copas(
  lugares: ReadonlyMap<string, Lugar>, contornos: ContornosT3, atlas: FloraT3['atlas'], paleta: readonly string[],
  { cor, v, n, uv, b, p }: { cor: Int16Array } & Record<'v' | 'n' | 'uv' | 'b' | 'p', Int16Array[]>,
): FloraT3 {
  return {
    nomes: [...lugares.keys()],
    contornos,
    atlas,
    malha(nome) {
      const m = lugares.get(nome);
      if (!m) return null;
      return {
        v: juntar(v, m.inicio, m.vertices),
        c: Array.from(cor.subarray(m.inicio, m.inicio + m.vertices), (i) => paleta[i]),
        n: juntar(n, m.inicio, m.vertices),
        uv: juntar(uv, m.inicio, m.vertices),
        b: juntar(b, m.inicio, m.vertices),
        ...(m.pendulo >= 0 ? { p: juntar(p, m.pendulo, m.vertices) } : {}),
        tri: m.vertices / 3,
      };
    },
  };
}
