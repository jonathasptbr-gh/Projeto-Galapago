import { test } from 'vitest';
import * as THREE from 'three';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { campoAguaDaJanela } from '../../src/mundo_chunks';
import { geometriaPocas } from '../../src/agua_relevo_view';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
import { chuva } from '../apoio/agua';
/** margem interpolada da malha em pontos de uma grade de 0,25 */
export function raster(geo: THREE.BufferGeometry, ox: number, oz: number, n: number, passo: number) {
  const m = new Float32Array(n * n).fill(-9), y = new Float32Array(n*n).fill(NaN);
  const p = geo.getAttribute('position'), mg = geo.getAttribute('margemAgua'), id = geo.index!;
  for (let t = 0; t < id.count; t += 3) {
    const [a, b, c] = [id.getX(t), id.getX(t + 1), id.getX(t + 2)];
    const ax = p.getX(a), az = p.getZ(a), bx = p.getX(b), bz = p.getZ(b), cx = p.getX(c), cz = p.getZ(c);
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    const i0 = Math.floor((Math.min(ax, bx, cx) - ox) / passo - 0.5), i1 = Math.ceil((Math.max(ax, bx, cx) - ox) / passo);
    const j0 = Math.floor((Math.min(az, bz, cz) - oz) / passo - 0.5), j1 = Math.ceil((Math.max(az, bz, cz) - oz) / passo);
    for (let j = Math.max(0, j0); j < Math.min(n, j1 + 1); j++) for (let i = Math.max(0, i0); i < Math.min(n, i1 + 1); i++) {
      const x = ox + (i + 0.5) * passo, z = oz + (j + 0.5) * passo;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, w = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      m[j * n + i] = u * mg.getX(a) + v * mg.getX(b) + w * mg.getX(c);
      y[j*n+i] = u * p.getY(a) + v * p.getY(b) + w * p.getY(c);
    }
  }
  return { m, y };
}
test('cheia', () => {
  for (const s of [42, 7, 1]) for (const [ox, oz] of [[-48, -48], [32, -48], [-48, 32], [112, 32]]) {
    const mapa = gerarJanela(ox, oz, s);
    const g = campoAguaDaJanela(mapa, aguaJson);
    if (g.rios.size < 30) { console.log(s, ox, oz, 'rios', g.rios.size); continue; }
    g.encharque = 1; g.cheia = 1; chuva(g, 1, 8);
    const { m } = raster(geometriaPocas(g, mapa), ox, oz, 320, 0.25);
    let agua = 0, some = 0, forac = 0; const ex: string[] = [];
    for (let j = 4; j < 316; j++) for (let i = 4; i < 316; i++) {
      const x = ox + (i + .5) * .25, z = oz + (j + .5) * .25;
      const b = aguaComBordaEm(x, z, s);
      if (!b.agua || b.borda < 0.12) continue;
      agua++;
      if (mapa.celulas[Math.floor(z - oz)][Math.floor(x - ox)] !== '~') forac++;
      if (m[j * 320 + i] < 0.02) { some++; if (some % 40 === 1) ex.push(`${x},${z} b${b.borda.toFixed(2)} ${b.agua.tipo}`); }
    }
    console.log(s, ox, oz, 'sobe', g.sobeCheia, 'rios', g.rios.size, 'area agua', agua / 16, 'fora de ~', forac / 16, 'SOME na cheia', some / 16, ex.slice(0, 6).join(' | '));
  }
}, 160000);
