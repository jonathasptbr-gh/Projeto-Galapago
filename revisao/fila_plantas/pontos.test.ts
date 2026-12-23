// 1) grama alta onde não há grama desenhada; 2) quanto da samambaia/arbusto entra no chão ao tombar; 3) CLARO da casca.
import { expect, it } from 'vitest';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { chunksDaJanela } from '../src/sim/mapa/preparo';
import { campoGramaAlta } from '../src/sim/mapa/grama_alta';
import { floraDoJogo } from './apoio/flora';
import { FORMAS_FLORA } from '../src/flora_vento';
import { FORMAS_F2 } from '../src/flora_detalhada';
import { TOMBA_PE } from '../src/sim/tomba_planta';
it('grama alta sem grama', () => {
  expect(1).toBe(1);
  let n = 0, sem = 0; const por: Record<string, [number, number]> = {}; const ex: string[] = [];
  for (const [s, x, z] of [[42, 0, 0], [42, 96, 144], [7, 48, 48], [1234, -64, 32], [99, 160, -96], [2024, 320, 320]] as const) {
    const mapa = gerarJanela(x, z, s), alta = campoGramaAlta(s), pe = new Map<string, number>();
    for (const g of gramaDosChunks(chunksDaJanela(x, z), s)) for (const [m, q] of [[g.lote.matrizesCartoes, g.lote.cartoes], [g.lote.matrizesTufos, g.lote.tufos]] as const)
      for (let i = 0; i < q; i++) { const k = `${Math.floor(m[i * 16 + 12] * 2)},${Math.floor(m[i * 16 + 14] * 2)}`; pe.set(k, (pe.get(k) ?? 0) + 1); }
    for (let i = 2; i < 156; i++) for (let k = 2; k < 156; k++) {
      const px = x + i / 2 + .25, pz = z + k / 2 + .25; if (alta(px, pz) < 1.7) continue;
      const cel = mapa.celulas[Math.floor(pz) - z][Math.floor(px) - x], b = mapa.biomas?.[Math.floor(pz) - z]?.[Math.floor(px) - x] ?? '?';
      let perto = 0; for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) perto += pe.get(`${Math.floor(px * 2) + a},${Math.floor(pz * 2) + c}`) ?? 0;
      const p = (por[`${b} '${cel}'`] ??= [0, 0]); n++; p[0]++; if (!perto) { sem++; p[1]++; if (ex.length < 6) ex.push(`${s}:${px},${pz}`); }
    }
  }
  console.log('pontos (0,5 u) com fator ≥1,7:', n, 'sem nenhuma grama a 0,5–0,75 u:', sem, JSON.stringify(por), ex.join(' '));
});
it('planta no chão ao tombar', () => {
  expect(1).toBe(1);
  const asset = floraDoJogo();
  for (const [nome, f] of [['Samambaias_0', FORMAS_FLORA.samambaia], ['Sub_bosque_0', FORMAS_FLORA.sub_bosque], ['F2_Amora_0', FORMAS_F2.arbusto], ['F2_Azevinho_0', FORMAS_F2.perene], ['F2_Rosa_mosqueta_0', FORMAS_F2.arbusto]] as const) {
    const v = asset.meshes[nome].v as unknown as number[]; const L = Math.max(f.altura, f.raio);
    for (const [q, d] of [['repouso', 0], ['vento no teto', f.porte.teto], ['pulo força 1', .3 * f.altura], ['teto do pulo', .85 * f.altura]] as const) {
      let ab = 0, fundo = 0, tot = v.length / 3;
      for (let i = 0; i < v.length; i += 3) { const a = d / L * (TOMBA_PE + (1 - TOMBA_PE) * Math.min(1, Math.max(0, v[i + 1] / f.altura))); const y = v[i + 1] * Math.cos(a) - v[i] * Math.sin(a); if (y < -.02) { ab++; fundo = Math.min(fundo, y); } }
      console.log(nome, q, 'd', d.toFixed(2), 'vértices abaixo do chão', (100 * ab / tot).toFixed(1) + '%', 'até', fundo.toFixed(2));
    }
  }
});
