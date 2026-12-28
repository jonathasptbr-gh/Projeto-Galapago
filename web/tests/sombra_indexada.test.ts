import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { compactarVertices, gemeaDeSombra, soltarGemeas } from '../src/sombra_indexada';

describe('geometria de sombra indexada (lote 6)', () => {
  it('compactarVertices: índice na ordem de entrada, iguais bit a bit viram um', () => {
    // 2 triângulos soltos de um quad: 6 vértices, 4 posições; a normal (fora) não conta.
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]);
    const c = compactarVertices([pos], [3], 6);
    expect(c.unicos).toBe(4);
    expect([...c.indice]).toEqual([0, 1, 2, 0, 2, 3]);
    // Reconstruir pelo índice dá exatamente a entrada.
    for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) expect(c.atributos[0][c.indice[i] * 3 + k]).toBe(pos[i * 3 + k]);
    // Um segundo atributo diferente separa vértices de posição igual; −0 ≠ 0 (bits).
    const extra = new Float32Array([1, 2, 3, 9, 3, -0]);
    const d = compactarVertices([pos, extra], [3, 1], 6);
    expect(d.unicos).toBe(5);
    expect([...d.indice]).toEqual([0, 1, 2, 3, 2, 4]);
    const e = compactarVertices([new Float32Array([0, -0, 0])], [1], 3);
    expect([...e.indice]).toEqual([0, 1, 0]);
  });

  it('compactarVertices: muitos vértices aleatórios com repetidos reconstroem a entrada', () => {
    const n = 70000;
    const base = new Float32Array(500 * 4);
    let s = 7;
    for (let i = 0; i < base.length; i++) base[i] = ((s = (s * 16807) % 2147483647) % 1000) / 7;
    const a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const j = (i * 7919) % 500; a.set(base.subarray(j * 4, j * 4 + 4), i * 4); }
    const c = compactarVertices([a], [4], n);
    expect(c.indice).toBeInstanceOf(Uint32Array);
    expect(c.unicos).toBeLessThanOrEqual(500);
    for (let i = 0; i < n; i += 97) for (let k = 0; k < 4; k++) expect(c.atributos[0][c.indice[i] * 4 + k]).toBe(a[i * 4 + k]);
  });

  it('gemeaDeSombra: só os atributos lidos, os de instância por referência, nula sem ganho ou já indexada', () => {
    const geo = new THREE.BoxGeometry(1, 2, 1).toNonIndexed();
    const curva = new THREE.InstancedBufferAttribute(new Float32Array(8), 4);
    geo.setAttribute('aCurva', curva);
    const g = gemeaDeSombra(geo, ['position', 'aCurva', 'instanceMatrix'])!;
    expect(g).not.toBeNull();
    expect(Object.keys(g.attributes).sort()).toEqual(['aCurva', 'position']);
    expect(g.attributes.aCurva).toBe(curva);
    expect(g.attributes.position.count).toBe(8);
    expect(g.index!.count).toBe(36);
    // A mesma gêmea no quadro seguinte; com a normal lida, nada a ganhar.
    expect(gemeaDeSombra(geo, ['position', 'aCurva'])).toBe(g);
    const solto = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
    expect(gemeaDeSombra(solto, ['position'])).toBeNull();
    expect(gemeaDeSombra(new THREE.BoxGeometry(), ['position'])).toBeNull();
    // A posição mudou (versão): compactada de novo.
    geo.attributes.position.needsUpdate = true;
    const g2 = gemeaDeSombra(geo, ['position', 'aCurva'])!;
    expect(g2).not.toBe(g);
  });
});

describe('flora indexada na tela (lote 6)', () => {
  it('troca no onBeforeRender da cena com a câmera principal e devolve no fim; desligada, nada', async () => {
    const { ligarIndexadaNaTela, restaurarGemeasDaTela, estadoIndexadaTela } = await import('../src/sombra_indexada');
    const mat = new THREE.MeshLambertMaterial();
    const programa = { getAttributes: () => ({ position: 0, normal: 1 }) };
    const renderer = { properties: { get: (m: unknown) => (m === mat ? { programs: new Map([[1, programa]]) } : {}) } } as unknown as THREE.WebGLRenderer;
    const cena = new THREE.Scene();
    const geo = new THREE.BoxGeometry().toNonIndexed();
    const flora = new THREE.Mesh(geo, mat);
    flora.name = 'flora:Teste_0';
    const outra = new THREE.Mesh(new THREE.BoxGeometry().toNonIndexed(), mat);
    cena.add(flora, outra);
    const cam = new THREE.OrthographicCamera();
    let ligada = true;
    ligarIndexadaNaTela(renderer, cena, () => cam, () => ligada);
    cena.onBeforeRender(renderer, cena, cam, null as never, null as never, null as never);
    expect(flora.geometry).not.toBe(geo);
    expect(flora.geometry.index!.count).toBe(36);
    expect(flora.geometry.attributes.position.count).toBe(24);
    expect(outra.geometry.index).toBeNull();
    expect(estadoIndexadaTela.trocadas).toBe(1);
    // O passe de sombra devolve; o fim do desenho também.
    restaurarGemeasDaTela();
    expect(flora.geometry).toBe(geo);
    cena.onBeforeRender(renderer, cena, cam, null as never, null as never, null as never);
    cena.onAfterRender(renderer, cena, cam, null as never, null as never, null as never);
    expect(flora.geometry).toBe(geo);
    // Outra câmera ou chave desligada: nada.
    cena.onBeforeRender(renderer, cena, new THREE.OrthographicCamera(), null as never, null as never, null as never);
    expect(flora.geometry).toBe(geo);
    ligada = false;
    cena.onBeforeRender(renderer, cena, cam, null as never, null as never, null as never);
    expect(flora.geometry).toBe(geo);
  });
});

describe('a gêmea na troca do MODO', () => {
  const quad = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]);
  const comPosicao = (p = new THREE.BufferAttribute(quad.slice(), 3)) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', p); return g; };

  it('soltar larga a gêmea de antes; as compactações, que outras geometrias dividem, só quando se pede', () => {
    const geo = comPosicao(), irma = comPosicao(geo.getAttribute('position') as THREE.BufferAttribute), ativos = ['position'];
    const a = gemeaDeSombra(geo, ativos)!, buffer = a.attributes.position;
    let soltas = 0;
    a.addEventListener('dispose', () => soltas++);
    soltarGemeas(irma);
    expect(gemeaDeSombra(geo, ativos)).toBe(a);
    soltarGemeas(geo);
    expect([soltas, Object.keys(a.attributes)]).toEqual([1, []]);
    const b = gemeaDeSombra(geo, ativos)!;
    expect(b).not.toBe(a);
    expect(b.attributes.position).toBe(buffer);
    soltarGemeas(geo, true);
    expect(gemeaDeSombra(geo, ativos)!.attributes.position).not.toBe(buffer);
  });

  it('material que mudou e ainda não compilou desenha a original, que tem o atributo novo', async () => {
    const { ligarIndexadaNaTela } = await import('../src/sombra_indexada');
    const mat = new THREE.MeshLambertMaterial(), props = { programs: new Map([[1, { getAttributes: () => ({ position: 0 }) }]]), __version: mat.version };
    const renderer = { properties: { get: () => props } } as unknown as THREE.WebGLRenderer;
    const cena = new THREE.Scene(), geo = comPosicao(), flora = new THREE.Mesh(geo, mat), cam = new THREE.OrthographicCamera();
    flora.name = 'flora:Teste_1';
    cena.add(flora);
    ligarIndexadaNaTela(renderer, cena, () => cam, () => true);
    const desenhada = () => { cena.onBeforeRender(renderer, cena, cam, null as never, null as never, null as never); const g = flora.geometry; cena.onAfterRender(renderer, cena, cam, null as never, null as never, null as never); return g; };
    expect(desenhada()).not.toBe(geo);
    mat.needsUpdate = true;
    expect(desenhada()).toBe(geo);
    props.__version = mat.version;
    expect(desenhada()).not.toBe(geo);
  });
});

describe('caminho rápido da gêmea (lote 9, CPU do quadro)', () => {
  it('mesma geometria e mesma lista de ativos: a mesma gêmea; atributo trocado ou com versão nova: refeita', () => {
    const quad = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(quad.slice(), 3));
    const ativos = ['position'];
    const a = gemeaDeSombra(geo, ativos);
    expect(a).not.toBeNull();
    expect(gemeaDeSombra(geo, ativos)).toBe(a);
    geo.drawRange.count = 3;
    expect(gemeaDeSombra(geo, ativos)!.drawRange.count).toBe(3);
    // Versão nova do mesmo atributo: a compactação é refeita (outra gêmea, mesmo resultado).
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    const b = gemeaDeSombra(geo, ativos);
    expect(b).not.toBe(a);
    expect([...(b!.index!.array as Uint16Array)]).toEqual([0, 1, 2, 0, 2, 3]);
    // Atributo trocado por um sem repetidos: sem ganho, nula.
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18).map((_, i) => i), 3));
    expect(gemeaDeSombra(geo, ativos)).toBeNull();
  });
});
