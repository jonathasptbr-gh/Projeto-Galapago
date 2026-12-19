import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mostrarSeTem } from '../src/malhas_vazias';
import { aquecerJanelaInteira } from '../src/aquecer_boot';
import { OTIM } from '../src/otim';
import { PathView } from '../src/path_view';
import { criarFogoView } from '../src/fogo_view';
import { criarPocas } from '../src/agua_relevo_view';

describe('malhas vazias fora da lista de desenho (L1.3b, L1.7)', () => {
  afterEach(() => {
    OTIM.esconderVazias = true;
    OTIM.pocasVaziasInvisiveis = true;
  });

  it('visível só com instâncias; a chave desligada volta ao de antes', () => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4);
    m.count = 0;
    mostrarSeTem(m);
    expect(m.visible).toBe(false);
    m.count = 3;
    mostrarSeTem(m);
    expect(m.visible).toBe(true);
    OTIM.esconderVazias = false;
    m.count = 0;
    mostrarSeTem(m);
    expect(m.visible).toBe(true);
  });

  it('fogo, rota e poças nascem invisíveis e aparecem no desenho de aquecimento', () => {
    const cena = new THREE.Scene();
    const fogo = criarFogoView(cena);
    const rota = new PathView(cena);
    const pocas = criarPocas(cena);
    const nomes = ['caminho-pontos', 'fogo:chamas', 'fogo:chao', 'pocas_relevo'];
    const vazias = nomes.map((n) => cena.getObjectByName(n)!);
    for (const o of vazias) expect(o.visible).toBe(false);
    const desfazer = aquecerJanelaInteira(cena);
    for (const o of vazias) expect(o.visible).toBe(true);
    desfazer();
    for (const o of vazias) expect(o.visible).toBe(false);
    // Objeto já visível continua visível depois.
    rota.update([{ x: 0, y: 0 }, { x: 40, y: 0 }], 0, (q) => ({ x: q.x, z: q.y }));
    expect(rota.dots.visible).toBe(true);
    aquecerJanelaInteira(cena)();
    expect(rota.dots.visible).toBe(true);
    rota.update([], 0, (q) => ({ x: q.x, z: q.y }));
    expect(rota.dots.visible).toBe(false);
    fogo.atualizar(null, 0, 0.016, { x: 0, z: 0 }, () => 0);
    pocas.dispose();
    fogo.descartar();
  });
});
