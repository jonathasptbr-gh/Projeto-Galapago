/**
 * DS17 — as etapas do TESTE DE GPU que tiram uma parte do material do chão e a cópia da cena da água.
 * As do chão cortam o texto do shader pronto: se o shader do chão mudar, é aqui que se vê.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import superficieJson from '../../dados/superficie.json';
import { luzAgua } from '../src/agua_relevo_view';
import { criarChao } from '../src/chao_view';
import { comMediumpNoFragmento, MEDIUMP_CHAO } from '../src/fragmento_mediump';
import { PERFIS } from '../src/qualidade';
import { comBiomasRelevo } from '../src/terreno_relevo_view';
import { PARTES_DO_CHAO, etapasDoJogo, type ContextoTesteGpu } from '../src/teste_gpu_jogo';
import { compilar, contar } from './apoio/shader';

const etapa = (id: string, cena: THREE.Scene, pipeline: object = {}) => etapasDoJogo({
  pipeline: { dpr: 1, ...pipeline }, cena, perfil: () => PERFIS.alta, sol: () => null, lobo: () => null, camera: () => new THREE.OrthographicCamera(),
} as unknown as ContextoTesteGpu).find((e) => e.id === id)!;

function chao(): { mat: THREE.Material; cena: THREE.Scene } {
  const mat = new THREE.MeshLambertMaterial();
  mat.name = 'chao';
  criarChao(mat, superficieJson);
  comBiomasRelevo(mat);
  comMediumpNoFragmento(mat, MEDIUMP_CHAO);
  const cena = new THREE.Scene(), malha = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  malha.name = 'terreno_gerado';
  cena.add(malha);
  return { mat, cena };
}

describe('DS17 — etapas do material do chão', () => {
  it.each(Object.entries(PARTES_DO_CHAO))('%s: cada trecho existe uma vez no shader, sai na etapa e volta', (parte, { cortes }) => {
    const { mat, cena } = chao(), antes = compilar(mat).fragmentShader, chave = mat.customProgramCacheKey(), versao = mat.version;
    for (const [re] of cortes) expect(antes.match(new RegExp(re, 'g')), String(re)).toHaveLength(1);
    const desfazer = etapa(`chao-sem-${parte}`, cena).aplicar(), sem = compilar(mat).fragmentShader;
    expect(mat.version).toBe(versao + 1);
    expect(mat.customProgramCacheKey()).not.toBe(chave);
    for (const [re, por] of cortes) expect(sem.match(re)?.[0] ?? por).toBe(por);
    // Só o trecho saiu: as chaves continuam casadas e o resto do shader está lá.
    for (const c of ['{', '}']) expect(contar(sem, c)).toBe(contar(antes, c));
    expect(antes.length - sem.length).toBeLessThan(600);
    desfazer();
    expect(compilar(mat).fragmentShader).toBe(antes);
    expect(mat.customProgramCacheKey()).toBe(chave);
    expect(mat.version).toBe(versao + 2);
  });
});

describe('DS17 — a refração e a cópia da cena', () => {
  it('sem a refração, a cáustica segue', () => {
    const caustica = luzAgua.uAguaCausticas.value;
    luzAgua.uAguaRefracao.value = 1;
    const desfazer = etapa('agua-sem-refracao', new THREE.Scene()).aplicar();
    expect(luzAgua.uAguaRefracao.value).toBe(0);
    expect(luzAgua.uAguaCausticas.value).toBe(caustica);
    desfazer();
  });

  it('na etapa o quadro não a refaz, mesmo depois de a pipeline zerar a marca; no fim, volta a refazer', () => {
    const fundoAgua = { copiado: false, textura: {} }, desfazer = etapa('agua-copia', new THREE.Scene(), { fundoAgua }).aplicar();
    fundoAgua.copiado = false;
    expect(fundoAgua.copiado).toBe(true);
    // A tela girou no meio: a textura nova está vazia e se copia.
    fundoAgua.textura = {};
    expect(fundoAgua.copiado).toBe(false);
    desfazer();
    expect(fundoAgua.copiado).toBe(false);
    fundoAgua.copiado = true;
    expect(Object.getOwnPropertyDescriptor(fundoAgua, 'copiado')).toEqual({ value: true, writable: true, enumerable: true, configurable: true });
  });
});

describe('EP1 — a etapa que tira tronco, sub-bosque e rocha da sombra', () => {
  it('tira só eles, e devolve quem projetava e quem não projetava', () => {
    const cena = new THREE.Scene(), malha = (name: string, tipo?: string, projeta = true) => {
      const m = new THREE.Mesh();
      m.name = name;
      m.castShadow = projeta;
      if (tipo) m.userData.tipo = tipo;
      cena.add(m);
      return m;
    };
    const saem = [malha('flora:Troncos_Mata_0', 'tronco'), malha('flora:Samambaia_0'), malha('flora:Rochas_1', 'rocha')];
    const ficam = ['flora:Folhas_Mata_0', 'sombra-moita-beira', 'pedra-chao:0', 'terreno_gerado', 'lobo'].map((n) => malha(n));
    const semSombra = malha('flora:Rochas_2', 'rocha', false);
    const projeta = () => [saem, ficam, [semSombra]].map((l) => l.map((o) => o.castShadow));
    const antes = projeta(), desfazer = etapa('sombra-troncos', cena).aplicar();
    expect(projeta()).toEqual([saem.map(() => false), ficam.map(() => true), [false]]);
    expect([...saem, ...ficam].every((o) => o.visible)).toBe(true);
    desfazer();
    expect(projeta()).toEqual(antes);
  });
});
