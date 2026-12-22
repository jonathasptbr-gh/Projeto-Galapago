import { expect, it } from 'vitest';
import * as THREE from 'three';
import { arvoresDeFrutoPerto, atualizarFrutos, balancarArvores, criarCamadasFruto } from '../../src/frutos_view';
import { DIAS_POR_ANO, ESPECIES_FRUTO, PASSO_FRUTO, contagemVazia, novosBuffersFruto, pontosDoFruto, preencherFrutos } from '../../src/sim/frutos';
// Controle: derrubado NO passo do calendário (atraso 0) o fruto continua desenhado; com qualquer atraso, some.
it('derrubar em vários atrasos desde o último passo do calendário', () => {
  const r: Record<string, string> = {}; let ok = true;
  [0, 1e-4, 0.02, 0.06, 0.12].forEach((atraso, n) => {
    const saida: number[] = [];
    const anc = Array.from({ length: 24 }, (_, i) => [Math.cos(i) * 1.2, 3, Math.sin(i) * 1.2]);
    pontosDoFruto({ especie: ESPECIES_FRUTO[1], ancoras: anc, x: 50 * n, y: 0, z: 7, giro: 0, escala: [1, 1, 1] }, () => 0, null, saida);
    const p = Float32Array.from(saida), buf = novosBuffersFruto(p.length / PASSO_FRUTO);
    let base = 0, m = 0;
    for (let t = 0; t < 1; t += 1 / 400) { const c = contagemVazia(); preencherFrutos(p, t, buf, c); if (c.maduro > m) { m = c.maduro; base = t; } }
    const g = new THREE.Group(), [cam] = criarCamadasFruto(p, new THREE.MeshLambertMaterial(), null);
    g.add(cam.malha); g.updateMatrixWorld(true);
    atualizarFrutos((base + 0.5) % 1); atualizarFrutos(base);
    const antes = cam.visiveis, agora = base + atraso / DIAS_POR_ANO;
    atualizarFrutos(agora);
    const cai = balancarArvores(arvoresDeFrutoPerto(50 * n, 7, 5), agora, 'corrida');
    r[`atraso ${atraso} dia`] = `antes ${antes}, caíram ${cai}, desenhados ${cam.visiveis}`;
    if (cam.visiveis !== antes) ok = false;
  });
  console.log(r);
  expect(ok).toBe(true);
});
