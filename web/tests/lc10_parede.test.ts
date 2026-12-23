/** LC10: a parede de terra (barranco do rio, do RELEVO NOVO e ravina) sai do ladrilho dos restos, sem faixa por altura. */
import * as THREE from 'three';
import { afterEach, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import { criarChao } from '../src/chao_view';
import { ladrilhoDosRestos } from '../src/sim/chao_restos';
import { RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { comBiomasRelevo } from '../src/terreno_relevo_view';
import { compilar } from './apoio/shader';

it('o ladrilho da parede não tem raiz, graveto nem folha, que pintados em pé foram recusados', () => {
  const d = ladrilhoDosRestos(true);
  let pedra = 0;
  for (let k = 0; k < d.length; k += 4) {
    if (d[k + 1] > 128) pedra++;
    expect(d[k + 2] === 0 && d[k + 3] <= 128).toBe(true);
  }
  expect(pedra / (d.length / 4)).toBeGreaterThan(0.01);
});

afterEach(() => { RELEVO_NOVO.ligada = false; });

it.each([[false, 1], [true, 2]] as const)('RELEVO NOVO %s: a terra vem de `terraDaParede`, declarada uma vez e antes do uso', (novo, usos) => {
  RELEVO_NOVO.ligada = novo;
  const mat = new THREE.MeshLambertMaterial();
  criarChao(mat, superficieJson);
  comBiomasRelevo(mat);
  const sh = compilar(mat), f = sh.fragmentShader;
  expect(f.split('vec4 terraDaParede(').length + f.split('vec3 terraDaParede(').length).toBe(3);
  expect(f.split(' terraDaParede(tParede').length - 1).toBe(usos);
  expect(f).not.toMatch(/RESTO_ESCALA|LUZ_DO_RESTO/);
  expect(sh.uniforms.tParede).toBeDefined();
  // Nenhuma onda por altura na cor da terra (a da rocha da serra continua).
  expect(f).not.toMatch(/onda = 0\.5 \+ 0\.5 \* cos/);
  expect(f.match(/terraDaParede\(tParede[^;]*/g)!.join()).not.toMatch(/cos\(|btFaixa/);
});
