import { test } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../../src/mundo_chunks';
import { geometriaPocas } from '../../src/agua_relevo_view';
import { aplicarEdicoes } from '../../src/sim/mapa/edicao_relevo';
import { chuva } from '../apoio/agua';
import { raster } from './r2agua_raster';
test('cratera na troca', () => {
  const s = 42, ox = 32, oz = -48;
  for (const caso of ['bolsao', 'rio']) {
    const mapa = gerarJanela(ox, oz, s), g = campoAguaDaJanela(mapa, aguaJson);
    let c = -1, mel = 0;
    for (let z = 30; z < 66; z++) for (let x = 30; x < 66; x++) { const i = z * 80 + x;
      if (caso === 'bolsao') { let b = 0; for (let a = -2; a <= 2; a++) for (let d = -2; d <= 2; d++) b += g.bolsao![i + a * 80 + d]; if (b > mel) { mel = b; c = i; } }
      else if (g.rios.has(i) && !g.rios.has(i + 3)) c = i + 3; }
    const selo = { x: ox + (c % 80) + .5, z: oz + Math.floor(c / 80) + .5, raio: 3, altura: -.8 };
    aplicarEdicoes(mapa.relevo!, [selo]); aguaSobreSelo(g, mapa, selo);
    if (caso === 'bolsao') chuva(g, .95, 200); else { for (let t = 0; t <= 60; t += 10) { const i = c; console.log(caso, 't', t, 'prof no centro', g.agua[i].toFixed(3), 'nível', (g.chao[i] + g.agua[i]).toFixed(3)); chuva(g, 0, 10); } }
    const m2 = gerarJanela(ox + 16, oz, s); aplicarEdicoes(m2.relevo!, [selo]);
    const g2 = campoAguaDaJanela(m2, aguaJson); g2.copiarSobreposicaoDe(g, 16, 0);
    let dBol = 0, vol = 0; for (let a = -3; a <= 3; a++) for (let d = -3; d <= 3; d++) { const i = c + a * 80 + d; dBol = Math.max(dBol, Math.abs(g.bolsao![i] - g2.bolsao![i - 16])); vol += g.agua[i]; }
    const A = raster(geometriaPocas(g, mapa), ox, oz, 320, .25), B = raster(geometriaPocas(g2, m2), ox + 16, oz, 320, .25);
    chuva(g2, caso === 'bolsao' ? .95 : 0, 3); const C = raster(geometriaPocas(g2, m2), ox + 16, oz, 320, .25);
    const cmp = (M: typeof A, N: typeof A, dA: number) => { let mx = 0, mol = 0, n = 0; for (let j = 0; j < 320; j++) for (let i = 0; i < 256; i++) { const x = ox + 16 + (i + .5) * .25, z = oz + (j + .5) * .25; if (Math.hypot(x - selo.x, z - selo.z) > 3.5) continue; n++; const a = M.m[j * 320 + i + dA], b = N.m[j * 320 + i]; if ((a > 0) !== (b > 0)) mol++; if (a > .1 && b > .1) mx = Math.max(mx, Math.abs(M.y[j * 320 + i + dA] - N.y[j * 320 + i])); } return `mudou molhado/seco ${mol / 16} u² de ${n / 16}, maior salto do nível ${mx.toFixed(3)} u`; };
    console.log(caso, 'selo', selo.x, selo.z, 'dif bolsão', dBol.toFixed(3), 'água na cratera', vol.toFixed(2), '| no quadro da troca:', cmp(A, B, 64), '| 3 s depois:', cmp(A, C, 64));
  }
}, 100000);
