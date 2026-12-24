import { CARTAO_INCLINA, pontosCerdas, LAMINAS_CERDA } from '../../src/sim/grama_caixas';
import { CARTAO_CONTORNO, texturaCartaoPintada } from '../../src/grama_textura';
import type { LoteGrama } from '../../src/sim/grama_lote';
import superficie from '../../../dados/superficie.json';
import estilo from '../../../dados/estilo.json';
import { lerGrama } from '../../src/sim/vegetacao';
import { alfaBilinear, mipsDoAlfa, type NivelAlfa } from '../ferramentas/contorno_cartao';

/**
 * O CHÃO À VISTA, medido sem GPU: rasteriza com profundidade o chão, os cartões
 * (com o recorte do alfa) e as cerdas em repouso num quadro ortográfico com a
 * inclinação da câmera, e conta os pixels em que o chão ficou na frente.
 */
export interface Vista { pitch: number; yaw: number }
export interface Cobertura {
  /** Fração do quadro em que se vê o chão. */
  nu: number;
  /** Área (u² na tela) do maior vão contínuo de chão. */
  maiorVao: number;
}

let alfa: NivelAlfa | null = null;
/** O mip do cartão no zoom de partida: 1 u são ~50 px, o cartão tem 128. */
const NIVEL = 1;
const CORTE = 0.3;

export function coberturaDaGrama(
  lote: Pick<LoteGrama, 'matrizesCartoes' | 'cartoes' | 'matrizesTufos' | 'tufos'>,
  chao: (x: number, z: number) => number,
  cx: number,
  cz: number,
  vista: Vista,
  meio = 2,
  px = 0.03,
): Cobertura {
  alfa ??= mipsDoAlfa(texturaCartaoPintada(), NIVEL)[NIVEL];
  const nivel = alfa;
  const n = Math.round((2 * meio) / px);
  const prof = new Float32Array(n * n).fill(Infinity);
  const quem = new Uint8Array(n * n);
  const cp = Math.cos(vista.pitch), sp = Math.sin(vista.pitch), cy = Math.cos(vista.yaw), sy = Math.sin(vista.yaw);
  // d: para onde a câmera olha; r: direita; u: cima da tela.
  const d = [cp * sy, -sp, cp * cy], r = [cy, 0, -sy], u = [sp * sy, cp, sp * cy];
  const y0 = chao(cx, cz);
  const tela = (x: number, y: number, z: number, o: number[]): void => {
    const a = x - cx, b = y - y0, c = z - cz;
    o[0] = (a * r[0] + c * r[2] + meio) / px;
    o[1] = (a * u[0] + b * u[1] + c * u[2] + meio) / px;
    o[2] = a * d[0] + b * d[1] + c * d[2];
  };
  const tri = (a: number[], b: number[], c: number[], id: number, uv?: number[][]): void => {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) return;
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)), x1 = Math.min(n - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5));
    const v0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)), v1 = Math.min(n - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
    for (let j = v0; j <= v1; j++) for (let i = x0; i <= x1; i++) {
      const X = i + 0.5, Y = j + 0.5;
      const wa = ((b[0] - X) * (c[1] - Y) - (b[1] - Y) * (c[0] - X)) / area;
      const wb = ((c[0] - X) * (a[1] - Y) - (c[1] - Y) * (a[0] - X)) / area;
      const wc = 1 - wa - wb;
      if (wa < 0 || wb < 0 || wc < 0) continue;
      const k = j * n + i, z = wa * a[2] + wb * b[2] + wc * c[2];
      if (z >= prof[k]) continue;
      if (uv && alfaBilinear(nivel, wa * uv[0][0] + wb * uv[1][0] + wc * uv[2][0], wa * uv[0][1] + wb * uv[1][1] + wc * uv[2][1]) < CORTE) continue;
      prof[k] = z;
      quem[k] = id;
    }
  };
  const P = Array.from({ length: 24 }, () => [0, 0, 0]);
  // Chão: a treliça de 0,5 u da malha, com a mesma diagonal.
  const R = meio * 2.5;
  for (let z = Math.floor((cz - R) * 2) / 2; z < cz + R; z += 0.5) for (let x = Math.floor((cx - R) * 2) / 2; x < cx + R; x += 0.5) {
    tela(x, chao(x, z), z, P[0]); tela(x + 0.5, chao(x + 0.5, z), z, P[1]);
    tela(x, chao(x, z + 0.5), z + 0.5, P[2]); tela(x + 0.5, chao(x + 0.5, z + 0.5), z + 0.5, P[3]);
    tri(P[0], P[1], P[3], 1); tri(P[0], P[3], P[2], 1);
  }
  const kx = estilo.chao.grama_largura, ky = estilo.chao.grama_altura;
  const c = Math.cos(CARTAO_INCLINA), s = Math.sin(CARTAO_INCLINA);
  const poe = (m: Float32Array, i: number, x: number, y: number, z: number, o: number[]): void => {
    const q = i * 16;
    tela(m[q] * x + m[q + 4] * y + m[q + 8] * z + m[q + 12], m[q + 1] * x + m[q + 5] * y + m[q + 9] * z + m[q + 13], m[q + 2] * x + m[q + 6] * y + m[q + 10] * z + m[q + 14], o);
  };
  const longe = (m: Float32Array, i: number): boolean => Math.abs(m[i * 16 + 12] - cx) > R || Math.abs(m[i * 16 + 14] - cz) > R;
  const uvs = CARTAO_CONTORNO.map(([a, b]) => [a, b]);
  for (let i = 0; i < lote.cartoes; i++) {
    if (longe(lote.matrizesCartoes, i)) continue;
    for (const plano of [0, 1]) {
      CARTAO_CONTORNO.forEach(([a, b], k) => (plano ? poe(lote.matrizesCartoes, i, b * s, b * c * ky, a - 0.5, P[k]) : poe(lote.matrizesCartoes, i, a - 0.5, b * c * ky, -b * s, P[k])));
      tri(P[0], P[1], P[2], 2, [uvs[0], uvs[1], uvs[2]]);
      tri(P[0], P[2], P[3], 2, [uvs[0], uvs[2], uvs[3]]);
    }
  }
  const cerdas = pontosCerdas(lerGrama(superficie).largura);
  for (let i = 0; i < lote.tufos; i++) {
    if (longe(lote.matrizesTufos, i)) continue;
    for (let l = 0; l < LAMINAS_CERDA; l++) {
      for (let k = 0; k < 5; k++) { const o = (l * 5 + k) * 3; poe(lote.matrizesTufos, i, cerdas[o] * kx, cerdas[o + 1] * ky, cerdas[o + 2] * kx, P[k]); }
      tri(P[0], P[1], P[2], 3); tri(P[2], P[1], P[3], 3); tri(P[2], P[3], P[4], 3);
    }
  }
  let nus = 0, maior = 0;
  const visto = new Uint8Array(n * n), pilha: number[] = [];
  for (let k = 0; k < n * n; k++) {
    if (quem[k] !== 1) continue;
    nus++;
    if (visto[k]) continue;
    let area = 0;
    pilha.push(k); visto[k] = 1;
    while (pilha.length) {
      const q = pilha.pop()!; area++;
      const x = q % n;
      for (const v of [x > 0 ? q - 1 : -1, x < n - 1 ? q + 1 : -1, q - n, q + n]) if (v >= 0 && v < n * n && quem[v] === 1 && !visto[v]) { visto[v] = 1; pilha.push(v); }
    }
    maior = Math.max(maior, area);
  }
  return { nu: nus / (n * n), maiorVao: maior * px * px };
}
