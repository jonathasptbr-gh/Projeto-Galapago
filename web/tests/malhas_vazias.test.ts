import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mostrarSeTem } from '../src/malhas_vazias';
import { aquecerJanelaInteira } from '../src/aquecer_boot';
import { PathView } from '../src/path_view';
import { criarChamaFacetada } from '../src/chama_facetada_view';
import { criarFogoView } from '../src/fogo_view';
import { criarPocas } from '../src/agua_relevo_view';

describe('malhas vazias fora da lista de desenho', () => {
  it('visível só com instâncias', () => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4);
    m.count = 0;
    mostrarSeTem(m);
    expect(m.visible).toBe(false);
    m.count = 3;
    mostrarSeTem(m);
    expect(m.visible).toBe(true);
    m.count = 0;
    mostrarSeTem(m);
    expect(m.visible).toBe(false);
  });

  it('fogo, rota e poças nascem invisíveis e aparecem no desenho de aquecimento', () => {
    const cena = new THREE.Scene();
    const cima = new THREE.Scene();
    const fogo = criarFogoView(cena);
    criarChamaFacetada(cena);
    const rota = new PathView(cima);
    const pocas = criarPocas(cena);
    const nomes = ['caminho-pontos', 'fogo:chamas', 'fogo:brasas', 'pocas_relevo'];
    const vazias = nomes.map((n) => (cena.getObjectByName(n) ?? cima.getObjectByName(n))!);
    for (const o of vazias) expect(o.visible).toBe(false);
    const desfazer = aquecerJanelaInteira(cena, cima);
    for (const o of vazias) expect(o.visible).toBe(true);
    desfazer();
    for (const o of vazias) expect(o.visible).toBe(false);
    // Objeto já visível continua visível depois.
    rota.update([{ x: 0, y: 0 }, { x: 40, y: 0 }], 0, (q) => ({ x: q.x, z: q.y }));
    expect(rota.dots.visible).toBe(true);
    aquecerJanelaInteira(cena, cima)();
    expect(rota.dots.visible).toBe(true);
    rota.update([], 0, (q) => ({ x: q.x, z: q.y }));
    expect(rota.dots.visible).toBe(false);
    fogo.atualizar(null, 0, 0.016, { x: 0, z: 0 }, () => 0);
    pocas.dispose();
  });
});
