import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { esconderAposAquecer, mostrarParaAquecer, mostrarSeTem } from '../src/malhas_vazias';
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
    const marcadas: THREE.Object3D[] = [];
    cena.traverse((o) => {
      if (o.userData.aquecer === true) marcadas.push(o);
    });
    expect(marcadas.map((o) => o.name).sort()).toEqual(['caminho-contorno', 'caminho-pontos', 'fogo:chamas', 'fogo:chao', 'pocas_relevo']);
    for (const o of marcadas) expect(o.visible).toBe(false);
    const mostradas = mostrarParaAquecer(cena);
    expect(mostradas).toHaveLength(5);
    for (const o of marcadas) expect(o.visible).toBe(true);
    esconderAposAquecer(mostradas);
    for (const o of marcadas) expect(o.visible).toBe(false);
    // Objeto já visível não entra (nem sai depois).
    rota.update([{ x: 0, y: 0 }, { x: 40, y: 0 }], 0, (q) => ({ x: q.x, z: q.y }));
    expect(rota.dots.visible).toBe(true);
    expect(mostrarParaAquecer(cena).includes(rota.dots)).toBe(false);
    rota.update([], 0, (q) => ({ x: q.x, z: q.y }));
    expect(rota.dots.visible).toBe(false);
    fogo.atualizar(null, 0, 0.016, { x: 0, z: 0 }, () => 0);
    pocas.dispose();
    fogo.descartar();
  });
});
