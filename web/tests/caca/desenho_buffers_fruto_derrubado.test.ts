import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { arvoresDeFrutoPerto, atualizarFrutos, balancarArvores, criarCamadasFruto } from '../../src/frutos_view';
import { DIAS_POR_ANO, ESPECIES_FRUTO, PASSO_FRUTO, contagemVazia, novosBuffersFruto, pontosDoFruto, preencherFrutos } from '../../src/sim/frutos';

/**
 * O fruto derrubado é marcado com a fração do ano de AGORA, mas a camada é
 * refeita com a do último passo do calendário (`ultimaFracao`, até 1/8 de dia
 * atrás): a queda fica "no futuro", `diasDesde` dá a volta (~1 ano) e o fruto some.
 */
describe('fruto derrubado entre dois passos do calendário', () => {
  it('o que sai do galho continua desenhado (caindo ou no chão)', () => {
    const saida: number[] = [];
    const ancoras = Array.from({ length: 24 }, (_, i) => [Math.cos(i) * 1.2, 3 + (i % 5) * 0.2, Math.sin(i) * 1.2]);
    pontosDoFruto({ especie: ESPECIES_FRUTO[0], ancoras, x: 0, y: 0, z: 0, giro: 0, escala: [1, 1, 1] }, () => 0, null, saida);
    const p = Float32Array.from(saida), buf = novosBuffersFruto(p.length / PASSO_FRUTO);
    // A época com mais maduros no galho.
    let base = 0, melhor = 0;
    for (let t = 0; t < 1; t += 1 / 400) { const c = contagemVazia(); preencherFrutos(p, t, buf, c); if (c.maduro > melhor) { melhor = c.maduro; base = t; } }
    const chunk = new THREE.Group();
    const [camada] = criarCamadasFruto(p, new THREE.MeshLambertMaterial(), null);
    chunk.add(camada.malha);
    chunk.updateMatrixWorld(true);
    atualizarFrutos(base);
    const antes = camada.visiveis;
    const dia = 1 / DIAS_POR_ANO;
    const agora = base + dia / 16; // meio passo do calendário depois (~24 s reais em 1×)
    atualizarFrutos(agora);
    const caidos = balancarArvores(arvoresDeFrutoPerto(0, 0, 5), agora, 'corrida');
    const depois = camada.visiveis;
    atualizarFrutos(base + dia / 8 + 1e-6);
    const noPasso = camada.visiveis;
    console.log({ maduros: melhor, antes, caidos, desenhadosLogoDepois: depois, desenhadosNoPassoSeguinte: noPasso, esperado: antes });
    expect(caidos).toBeGreaterThan(0);
    expect(depois).toBe(antes);
  });
});
