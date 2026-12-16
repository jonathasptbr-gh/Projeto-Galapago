/**
 * AC5 — `mediump` no fragmento da grama, da copa T3 e do chão. Prova por
 * leitura: (1) com a chave, a ÚNICA mudança do fragmento é o qualificador
 * `mediump` nos nomes da lista (tirando-o, o texto volta ao de antes); (2) o
 * vértice é o mesmo texto com e sem a chave; (3) posição, UV, sombra, névoa,
 * hashes e tudo o que decide `discard` seguem `highp`; (4) nenhum uniform em
 * `mediump` aparece no vértice; (5) o pré-passe da copa T3 recorta com o mesmo
 * texto; (6) a chave e a emulação entram na chave do programa e trocar
 * recompila. A imagem e a precisão real são a captura e o aparelho.
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import superficieJson from '../src/data/superficie.json';
import camera3dJson from '../src/data/camera3d.json';
import folhagemJson from '../src/data/folhagem.json';
import { criarSistemaGrama } from '../src/grama_view';
import { comSombraDeNuvens, criarNuvens } from '../src/nuvens';
import { criarChao, type ChaoUniforms } from '../src/chao_view';
import { comBiomasRelevo } from '../src/terreno_relevo_view';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import { criarMateriaisFlora } from '../src/flora_detalhada';
import { criarUniformesPassagem } from '../src/flora_vento';
import { fragmentoDePrepasseT3 } from '../src/copa_t3_view';
import {
  EMULACAO_MEDIUMP,
  MEDIUMP_CHAO,
  ULTIMO_MEDIUMP,
  aplicarMediump,
  comMediumpNoFragmento,
  expandirTrechos,
} from '../src/fragmento_mediump';
import { OTIM } from '../src/otim';

type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };

function compilar(mat: THREE.Material): Shader {
  const sh: Shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  mat.onBeforeCompile(sh as never, null as never);
  return sh;
}
const quadro = (mat: THREE.Material): void =>
  mat.onBeforeRender(null as never, null as never, null as never, null as never, null as never, null as never);

function grama(): THREE.Material[] {
  const sis = criarSistemaGrama({}, superficieJson, criarNuvens());
  // Um lote mínimo com uma instância de cada camada (a beira só nasce perto da água).
  const lote = {
    tufos: 1, cartoes: 1, flores: 1, beira: 1,
    matrizesTufos: new Float32Array(16), matrizesCartoes: new Float32Array(16), matrizesFlores: new Float32Array(16),
    matrizesBeira: new Float32Array(16), tonsBeira: new Float32Array(3),
    baldes: { colunas: 1, lado: 16, yMin: [0], yMax: [0],
      cortesTufos: Uint32Array.of(0, 1), cortesCartoes: Uint32Array.of(0, 1), cortesFlores: Uint32Array.of(0, 1), cortesBeira: Uint32Array.of(0, 1) },
  };
  const c = sis.malhas(lote as never, [0, 0]).camadas;
  return [c.tufos[0], c.cartoes[0], c.flores[0], c.beira[0]].map((m) => m.material as THREE.Material);
}

function copas() {
  return criarMateriaisFlora({
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.4 } },
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
    passagem: criarUniformesPassagem(),
  }, true).t3;
}

/** O chão como em `mundo_chunks`: nuvem, chão, biomas e o mediump por último. */
function chao(): THREE.Material {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.name = 'chao';
  const nuvens = criarNuvens();
  comSombraDeNuvens(mat, nuvens);
  criarChao(mat, superficieJson, nuvens);
  comBiomasRelevo(mat);
  comMediumpNoFragmento(mat, MEDIUMP_CHAO);
  return mat;
}

function todos(): THREE.Material[] {
  const t3 = copas();
  return [...grama(), t3.copa, t3.copaSalgueiro, chao()];
}

/** Os dois lados de um material: chave desligada e ligada. */
function lados(mat: THREE.Material): { hp: Shader; mp: Shader } {
  OTIM.mediumpFragmento = false;
  const hp = compilar(mat);
  OTIM.mediumpFragmento = true;
  const mp = compilar(mat);
  return { hp, mp };
}

/** Nomes que não podem cair em 16 bits (posição, UV, sombra, névoa, hash, recorte). */
const HIGHP = [
  'vBase', 'vChaoXZ', 'chaoUv', 'vNuvemXZ', 'vFogDepth', 'vViewPosition', 'vDirectionalShadowCoord',
  'shadowCoord', 'vMapUv', 'vUvT3', 't3Tex', 't3Px', 't3Lod', 'vOclusaoMundo', 'oclusaoDist', 'oclusaoPerp',
  'vFolhaXZ', 'vChaoY', 'dAguaBruta', 'distTerra', 'hAgua', 'hRec', 'relevoPeso', 'topoPeso', 'pesoFino',
  'beiraRuido', 'vBeiraLado', 'normal', 'geometryPosition', 'folhaEsp', 'vLaminaLarg',
];

afterEach(() => {
  OTIM.mediumpFragmento = true;
  EMULACAO_MEDIUMP.bits = 0;
});

describe('AC5 — mediump no fragmento', () => {
  it('a chave nasce ligada e a emulação desligada', () => {
    expect(OTIM.mediumpFragmento).toBe(true);
    expect(EMULACAO_MEDIUMP.bits).toBe(0);
  });

  it('desligada, o fragmento não ganha nenhum mediump; ligada, só o qualificador muda; o vértice é o mesmo', () => {
    const mats = todos();
    expect(mats.map((m) => m.name).sort()).toEqual(['chao', 'copa-t3', 'copa-t3', 'flor', 'grama', 'grama-beira', 'grama-cartao']);
    for (const mat of mats) {
      const { hp, mp } = lados(mat);
      expect(hp.fragmentShader, mat.name).not.toContain('mediump');
      expect(mp.vertexShader, mat.name).toBe(hp.vertexShader);
      expect(mp.fragmentShader.replace(/mediump /g, ''), mat.name).toBe(expandirTrechos(hp.fragmentShader));
      expect(mp.fragmentShader).toContain('mediump vec3 outgoingLight');
      expect(mp.fragmentShader).toContain('mediump float fogFactor');
      expect(ULTIMO_MEDIUMP.get(mat.name)?.doVertice, mat.name).toEqual([]);
    }
  });

  it('posição, UV, sombra, névoa, hashes e o que decide discard seguem highp', () => {
    for (const mat of todos()) {
      const { mp } = lados(mat);
      for (const nome of HIGHP) {
        expect(mp.fragmentShader, `${mat.name}: ${nome}`).not.toMatch(new RegExp(`mediump \\w+ ${nome}\\b`));
      }
      // O diffuseColor do main (alfa do recorte) fica highp; só o campo do LambertMaterial é mediump.
      expect(mp.fragmentShader).toContain('vec4 diffuseColor = vec4( diffuse, opacity );');
      expect(mp.fragmentShader).not.toContain('mediump vec4 diffuseColor');
      // As funções de hash, ruído e sombra não mudam (entrada e conta em highp).
      expect(mp.fragmentShader).not.toMatch(/mediump \w+ \w+\s*\(/);
    }
  });

  it('cada material põe em mediump os nomes esperados', () => {
    for (const mat of todos()) lados(mat);
    const visto = (nome: string) => ULTIMO_MEDIUMP.get(nome)!;
    expect(visto('grama').locais).toEqual(expect.arrayContaining(['outgoingLight', 'corPintada', 'laminaFundo', 'corGrama', 'gramaHash', 'sombraNuvem']));
    expect(visto('grama').varyings).toEqual(['vUvY', 'vNeve', 'vUmido', 'vQuente', 'vNormalCima']);
    expect(visto('grama-cartao').locais).toEqual(expect.arrayContaining(['corCartao', 'cartaoHash']));
    expect(visto('flor').uniformes).toEqual(['uFlorA', 'uFlorB', 'uFlorC']);
    expect(visto('grama-beira').locais).toEqual(expect.arrayContaining(['beiraCor', 'beiraPalha']));
    expect(visto('copa-t3').uniformes).toEqual(['uCopaA', 'uCopaB', 'uMistura', 'uNeveCopa', 'uTomT3']);
    expect(visto('copa-t3').locais).toEqual(expect.arrayContaining(['folhaAlvo', 'folhaNeve']));
    const c = visto('chao');
    expect(c.uniformes).toEqual(expect.arrayContaining(['uBiomaA', 'uTinta', 'uNuvemTinta', 'uChaoTerra']));
    expect(c.locais).toEqual(expect.arrayContaining(['cor', 'corBioma', 'corPraia', 'neveChao', 'sombraNuvem', 'dotNL', 'irradiance']));
    // Nome que não existe no programa é ignorado, não inventado.
    for (const r of ULTIMO_MEDIUMP.values()) for (const n of r.locais) expect(n).toMatch(/^\w+$/);
  });

  it('copa T3: o pré-passe recorta com o mesmo texto (dither e atlas highp)', () => {
    const t3 = copas();
    for (const mat of [t3.copa, t3.copaSalgueiro]) {
      const { hp, mp } = lados(mat);
      const linhasDiscard = (f: string) => fragmentoDePrepasseT3(f).split('\n').filter((l) => /discard|oclusao|t3/.test(l));
      expect(linhasDiscard(mp.fragmentShader)).toEqual(linhasDiscard(hp.fragmentShader));
    }
  });

  it('a chave e a emulação entram na chave do programa; trocar pede recompilar', () => {
    const mat = chao();
    const ligada = mat.customProgramCacheKey();
    OTIM.mediumpFragmento = false;
    const desligada = mat.customProgramCacheKey();
    expect(desligada).not.toBe(ligada);
    const v0 = mat.version;
    quadro(mat);
    expect(mat.version).toBeGreaterThan(v0);
    const v1 = mat.version;
    quadro(mat);
    expect(mat.version).toBe(v1);
    OTIM.mediumpFragmento = true;
    EMULACAO_MEDIUMP.bits = 10;
    expect(mat.customProgramCacheKey()).not.toBe(ligada);
    quadro(mat);
    expect(mat.version).toBeGreaterThan(v1);
  });

  it('emulação: arredonda cada escrita, uniform e varying em mediump; nomes ativos iguais', () => {
    const f = `uniform vec3 uCor;\nuniform vec3 uVet[4];\nvarying float vT;\nvoid main() {\n  vec3 cor = uCor * vT;\n  cor *= 0.5;\n  if (cor.x == 0.0) cor = uVet[0];\n}\n`;
    const r = aplicarMediump(f, '', { uniformes: ['uCor', 'uVet'], varyings: ['vT'], locais: ['cor'] }, 10);
    expect(r.fragmento).toContain('uniform mediump vec3 uCor;\n#define uCor mpq(uCor)');
    expect(r.fragmento).toContain('uniform mediump vec3 uVet[4];\nvarying');
    expect(r.fragmento).toContain('varying mediump float vT;\n#define vT mpq(vT)');
    expect(r.fragmento).toContain('mediump vec3 cor = mpq(uCor * vT);');
    expect(r.fragmento).toContain('cor = mpq(cor * (0.5));');
    expect(r.fragmento).toContain('if (cor.x == 0.0) cor = mpq(uVet[0]);');
    expect(r.fragmento).toContain('round(x / e * 1024.0) / 1024.0 * e');
    // Uniform que o vértice declara fica highp.
    const v = aplicarMediump(f, 'uniform vec3 uCor;', { uniformes: ['uCor'], varyings: [], locais: [] });
    expect(v.doVertice).toEqual(['uCor']);
    expect(v.fragmento).toContain('uniform vec3 uCor;');
  });
});
