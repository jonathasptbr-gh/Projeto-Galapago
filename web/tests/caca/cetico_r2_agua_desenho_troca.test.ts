import { test } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../../src/mundo_chunks';
import { geometriaPocas } from '../../src/agua_relevo_view';
import { aplicarEdicoes } from '../../src/sim/mapa/edicao_relevo';
import { chuva } from '../apoio/agua';
import { raster } from './r2agua_raster';
test('AGD7 amostra não escolhida, com controle sem cratera', () => {
  for (const [s, ox, oz] of [[42, 32, -48], [7, 112, 32], [1, 112, 32]]) for (const com of [true, false]) {
    const selos = []; for (let z = 24; z <= 56; z += 8) for (let x = 28; x <= 60; x += 8) selos.push({ x: ox + x + .5, z: oz + z + .5, raio: 3, altura: -.8 });
    const mapa = gerarJanela(ox, oz, s), g = campoAguaDaJanela(mapa, aguaJson);
    const us = selos.filter((e) => { const i = Math.floor(e.z - oz) * 80 + Math.floor(e.x - ox); for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) if (g.rios.has(i + a * 80 + b)) return false; return true; });
    if (com) { aplicarEdicoes(mapa.relevo!, us); for (const e of us) aguaSobreSelo(g, mapa, e); } chuva(g, .55, 200);
    const m2 = gerarJanela(ox + 16, oz, s); if (com) aplicarEdicoes(m2.relevo!, us); const g2 = campoAguaDaJanela(m2, aguaJson); g2.copiarSobreposicaoDe(g, 16, 0);
    const A = raster(geometriaPocas(g, mapa), ox, oz, 320, .25), B = raster(geometriaPocas(g2, m2), ox + 16, oz, 320, .25);
    const mx = us.map((e) => { let m = 0; for (let j = 0; j < 320; j++) for (let i = 0; i < 256; i++) { if (Math.hypot(ox + 16 + (i + .5) * .25 - e.x, oz + (j + .5) * .25 - e.z) > 3) continue; const k = j * 320 + i; if (A.m[k + 64] > .05 && B.m[k] > .05) m = Math.max(m, Math.abs(A.y[k + 64] - B.y[k])); } return +m.toFixed(3); });
    console.log('semente', s, com ? 'COM crateras' : 'controle', 'saltos do nível (u):', mx.sort((a, b) => b - a).join(' '));
  }
}, 150000);
