import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { criarCamadasFruto, estadoRecorteFrutos, recortarFrutos } from '../src/frutos_view';
import { ESPECIES_FRUTO, PASSO_FRUTO, pontosDoFruto, preencherFrutos, novosBuffersFruto } from '../src/sim/frutos';

/** Árvores de fruto numa fila em x (0..60 u), com âncoras de mentira. */
function pontos(): Float32Array {
  const saida: number[] = [];
  const ancoras = [[0, 3, 0], [1, 3.2, 0.5], [-1, 2.8, -0.5], [0.5, 3.5, -1]];
  for (let i = 0; i < 16; i++) {
    pontosDoFruto({ especie: ESPECIES_FRUTO[0], ancoras, x: i * 4, y: 0, z: 0, giro: i, escala: [1, 1, 1] }, () => 0, null, saida);
  }
  return Float32Array.from(saida);
}

describe('recorte dos frutos pela vista (lote 6)', () => {
  it('a malha fica só com os frutos da vista, na ordem do calendário', () => {
    const p = pontos();
    // Uma época com fruto à vista na árvore.
    let fracao = 0;
    const buf = novosBuffersFruto(p.length / PASSO_FRUTO);
    for (let t = 0; t < 1; t += 0.02) if (preencherFrutos(p, t, buf) > p.length / PASSO_FRUTO / 2) { fracao = t; break; }
    const [camada] = criarCamadasFruto(p, new THREE.MeshLambertMaterial(), null);
    // `atualizarFrutos` é global: a camada nova nasce sem fração; força pelo caminho público.
    (camada as unknown as { atualizar(f: number): void }).atualizar(fracao);
    // A gêmea que nenhum recorte alcança: fica com todos os visíveis, na ordem do calendário.
    const [inteira] = criarCamadasFruto(p, new THREE.MeshLambertMaterial(), null);
    (inteira as unknown as { atualizar(f: number): void }).atualizar(fracao);
    const malha = camada.malha;
    // Como no jogo: sob o grupo do chunk (camada sem pai ou com pai escondido não é recortada).
    const chunk = new THREE.Group();
    chunk.add(malha);
    chunk.updateMatrixWorld(true);
    const todos = camada.visiveis;
    expect(todos).toBeGreaterThan(20);
    const fonte = Float32Array.from(malha.instanceMatrix.array.subarray(0, todos * 16));
    // Câmera ortográfica de cima vendo só x ∈ [−6, 10].
    const cam = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
    cam.position.set(2, 50, 0);
    cam.up.set(0, 0, -1);
    cam.lookAt(2, 0, 0);
    cam.updateMatrixWorld();
    recortarFrutos(chunk, cam);
    const n = malha.count;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(todos);
    expect(estadoRecorteFrutos.naVista).toBe(n);
    // Os escolhidos: a esfera de cada fruto (raio × 1,2 + 3 u) tocando o quadrado da vista, na ordem de antes.
    const esperados: number[] = [];
    for (let i = 0; i < todos; i++) {
      const o = i * 16;
      const r = 1.2 * Math.max(Math.hypot(fonte[o], fonte[o + 1], fonte[o + 2]), Math.hypot(fonte[o + 4], fonte[o + 5], fonte[o + 6]), Math.hypot(fonte[o + 8], fonte[o + 9], fonte[o + 10])) + 3;
      if (Math.abs(fonte[o + 12] - 2) <= 8 + r && Math.abs(fonte[o + 14]) <= 8 + r) esperados.push(i);
    }
    const xs = Array.from({ length: n }, (_, j) => malha.instanceMatrix.array[j * 16 + 12]);
    expect(xs).toEqual(esperados.map((i) => fonte[i * 16 + 12]));
    // Nada mudou: não sobe de novo.
    let subidas = estadoRecorteFrutos.subidas;
    recortarFrutos(chunk, cam);
    expect(estadoRecorteFrutos.subidas).toBe(subidas);
    expect(estadoRecorteFrutos.naVista).toBe(n);
    // DS27: com a câmera parada, o que muda nos frutos recorta de novo: refeitos (comido, queda, fogo, estação)…
    const desenhados = (): number[] => Array.from({ length: malha.count }, (_, j) => malha.instanceMatrix.array[j * 16 + 12]);
    const aqui = desenhados();
    const atualizar = (f: number): void => { for (const c of [camada, inteira]) (c as unknown as { atualizar(f: number): void }).atualizar(f); };
    const daForcaBruta = (): number[] => {
      const m = inteira.malha.instanceMatrix.array, xs: number[] = [];
      for (let o = 0; o < inteira.malha.count * 16; o += 16) {
        const r = 1.2 * Math.max(...[0, 4, 8].map((c) => Math.hypot(m[o + c], m[o + c + 1], m[o + c + 2]))) + 3;
        if (Math.abs(m[o + 12] - 2) <= 8 + r && Math.abs(m[o + 14]) <= 8 + r) xs.push(m[o + 12]);
      }
      return xs;
    };
    let outras = 0, sumiram = 0;
    const atributos = (c: typeof camada) => [c.malha.instanceMatrix, c.malha.instanceColor!, ...['aBase', 'aHaste', 'aDestaque', 'aOclusaoFruto'].map((a) => c.malha.geometry.getAttribute(a))];
    for (let f = 0; f < 1; f += 0.02) {
      const antes = desenhados();
      atualizar(f);
      expect(inteira.malha.count).toBe(camada.visiveis);
      // Só o recorte copia: refeitos, a malha fica como estava até ele — e, sem fruto nenhum, some na hora.
      if (camada.visiveis === 0) {
        expect([malha.count, malha.visible]).toEqual([0, false]);
        recortarFrutos(chunk, cam);
        expect(estadoRecorteFrutos.naVista).toBe(0);
        sumiram++;
      } else expect(desenhados()).toEqual(antes);
      const certos = daForcaBruta();
      recortarFrutos(chunk, cam);
      expect(desenhados().length).toBe(malha.visible ? certos.length : 0);
      expect(malha.visible ? desenhados() : []).toEqual(certos);
      if (certos.length > 0 && certos.length !== aqui.length) outras++;
    }
    expect(outras).toBeGreaterThan(0);
    expect(sumiram).toBeGreaterThan(0);
    atualizar(fracao);
    recortarFrutos(chunk, cam);
    expect(desenhados()).toEqual(aqui);
    // … ou o chunk em outro lugar.
    chunk.position.x = 400;
    chunk.updateMatrixWorld(true);
    recortarFrutos(chunk, cam);
    expect(malha.count).toBe(0);
    expect(malha.visible).toBe(false);
    chunk.position.x = 0;
    chunk.updateMatrixWorld(true);
    recortarFrutos(chunk, cam);
    expect(desenhados()).toEqual(aqui);
    // A câmera anda: a escolha é a da vista nova; o chunk escondido fica como estava.
    cam.position.x = 40;
    cam.updateMatrixWorld();
    chunk.visible = false;
    subidas = estadoRecorteFrutos.subidas;
    recortarFrutos(chunk, cam);
    expect(estadoRecorteFrutos.subidas).toBe(subidas);
    chunk.visible = true;
    recortarFrutos(chunk, cam);
    expect(Math.min(...desenhados())).toBeGreaterThan(25);
    expect(malha.count).toBeGreaterThan(0);
    // Com a vista tomando tudo, os seis atributos são os da gêmea.
    cam.left = cam.bottom = -200;
    cam.right = cam.top = 200;
    cam.updateProjectionMatrix();
    for (let f = 0; f < 1; f += 0.05) {
      atualizar(f);
      recortarFrutos(chunk, cam);
      expect([malha.count, malha.visible]).toEqual([inteira.malha.count, inteira.malha.visible]);
      atributos(camada).forEach((a, i) => {
        const fim = malha.count * a.itemSize;
        expect(a.array.slice(0, fim)).toEqual(atributos(inteira)[i].array.slice(0, fim));
      });
    }
    camada.descartar();
    inteira.descartar();
  });
});
