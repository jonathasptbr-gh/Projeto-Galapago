import * as THREE from 'three';

/** Lado da textura da cáustica e número de células por lado (repete sem emenda). */
export const CAUSTICA_LADO = 128;
export const CAUSTICA_CELULAS = 8;

/**
 * A rede da cáustica (pura, testada): para cada texel, a distância à
 * borda entre as duas células de Voronoi mais perto (F2 − F1, com pontos
 * sorteados por célula numa grade que dá a volta), virada em linha clara:
 * fina e forte na borda, apagando para dentro da célula. A grade dá a volta,
 * então a textura repete sem emenda. Valores em 0–255.
 */
export function pixelsCaustica(lado = CAUSTICA_LADO, celulas = CAUSTICA_CELULAS, semente = 7): Uint8Array {
  const sorteio = (i: number, k: number, eixo: number): number => {
    let h = Math.imul(i + 1, 374761393) ^ Math.imul(k + 1, 668265263) ^ Math.imul(eixo + 1, 1442695041) ^ Math.imul(semente, 144665);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const pontos: number[] = [];
  for (let k = 0; k < celulas; k++) {
    for (let i = 0; i < celulas; i++) pontos.push(i + 0.15 + 0.7 * sorteio(i, k, 0), k + 0.15 + 0.7 * sorteio(i, k, 1));
  }
  const px = new Uint8Array(lado * lado);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const u = ((x + 0.5) / lado) * celulas, v = ((y + 0.5) / lado) * celulas;
      const ci = Math.floor(u), ck = Math.floor(v);
      let f1 = Infinity, f2 = Infinity;
      for (let dk = -1; dk <= 1; dk++) {
        for (let di = -1; di <= 1; di++) {
          const i = ci + di, k = ck + dk;
          const iw = ((i % celulas) + celulas) % celulas, kw = ((k % celulas) + celulas) % celulas;
          const p = (kw * celulas + iw) * 2;
          const pxw = pontos[p] + (i - iw), pyw = pontos[p + 1] + (k - kw);
          const d = Math.hypot(u - pxw, v - pyw);
          if (d < f1) {
            f2 = f1;
            f1 = d;
          } else if (d < f2) f2 = d;
        }
      }
      // Borda (F2 − F1 ≈ 0) clara, em ~0,12 da célula; um véu fraco dentro dela.
      const q = (f2 - f1) / 0.12;
      const borda = Math.exp(-q * q);
      const veu = 0.12 * Math.max(0, 1 - f1);
      px[y * lado + x] = Math.round(255 * Math.min(1, borda + veu));
    }
  }
  return px;
}

let texturaCaustica: THREE.DataTexture | null = null;

/** A textura da cáustica (feita uma vez; repete e tem mipmaps). */
export function texturaDaCaustica(): THREE.DataTexture {
  if (texturaCaustica) return texturaCaustica;
  const t = new THREE.DataTexture(pixelsCaustica(), CAUSTICA_LADO, CAUSTICA_LADO, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  texturaCaustica = t;
  return t;
}
