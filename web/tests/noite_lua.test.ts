import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import calendario from '../../dados/calendario.json';
import estiloJson from '../../dados/estilo.json';
import folhagemJson from '../../dados/folhagem.json';
import { atualizarLuzDaAgua, configurarEstiloAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { Ceu } from '../src/ceu_view';
import { lerEstilo } from '../src/estilo';
import { atualizarFolhagem, criarFolhagem } from '../src/folhagem_view';
import { criarNuvens } from '../src/nuvens';
import type { EstadoClima } from '../src/sim/clima';
import { LUZ_DOS_ELEMENTOS, comLuzDaNoite, comSombraDaNoite } from '../src/luz_dos_elementos';
import { criarMicrofaunaView } from '../src/microfauna_view';
import { NOITES_DE_LUA, Tempo } from '../src/sim/tempo';
import type { World } from '../src/world';

/** LC7 — a claridade da noite vem da lua, com piso das estrelas; o dia não muda. */

beforeEach(() => { vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) }); });
afterEach(() => vi.unstubAllGlobals());

const E = lerEstilo(estiloJson);
const limpo: EstadoClima = { nuvens: 0, precipitacao: 0, vento: 0.5, neblina: 0, temperatura: 18, tipo: 'limpo', rotulo: 'limpo', chuva: 0, neve: 0 };
const lum = (c: THREE.Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

function noite(cal: unknown = calendario) {
  const world = { sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(), sunDir: new THREE.Vector3(), waterUniforms: { uLuz: { value: new THREE.Color() } } } as unknown as World;
  const cena = new THREE.Scene();
  const ceu = new Ceu(cena, world, cal as never, criarNuvens(), E.luz, E.ceu);
  const tempo = new Tempo(calendario as never);
  const em = (dia: number, hora: number, nuvens = 0): Ceu => {
    tempo.pularPara({ estacao: 0, diaDaEstacao: dia, hora });
    ceu.atualizar(tempo.estado(), { ...limpo, nuvens }, new THREE.Vector3());
    return ceu;
  };
  return { em, tempo, world, cena };
}

describe('a luz da noite', () => {
  it('cheia, meia e nova: três degraus bem separados, e a nova ainda deixa ver', () => {
    const { em } = noite();
    const cheia = lum(em(14, 23).luzNoChao), meia = lum(em(21, 3.8).luzNoChao), nova = lum(em(27, 23).luzNoChao);
    const dia = lum(em(12, 11).luzNoChao);
    expect(cheia).toBeGreaterThan(meia * 1.5);
    expect(meia).toBeGreaterThan(nova * 1.5);
    expect(nova / dia).toBeGreaterThan(0.05);
    expect(cheia / dia).toBeLessThan(0.45);
  });

  it('com a lua no alto, cresce com a parte iluminada, dia após dia', () => {
    const { em, tempo } = noite();
    const altas: { parte: number; luz: number }[] = [];
    for (let dia = 0; dia < 28; dia++) for (let hora = 0; hora < 24; hora++) {
      const luz = lum(em(dia, hora).luzNoChao), e = tempo.estado();
      if (e.elevacaoSol < -8 && e.elevacaoLua > 35 && e.elevacaoLua < 45) altas.push({ parte: e.iluminacaoLua, luz });
    }
    altas.sort((a, b) => a.parte - b.parte);
    expect(altas.length).toBeGreaterThan(10);
    expect(altas.at(-1)!.parte - altas[0].parte).toBeGreaterThan(0.4);
    // A altura ainda varia 10° na amostra: a folga de 12% é dela.
    for (let i = 1; i < altas.length; i++) expect(altas[i].luz).toBeGreaterThan(altas[i - 1].luz * 0.88);
    expect(altas.at(-1)!.luz).toBeGreaterThan(altas[0].luz * 1.4);
  });

  it('as nuvens escurecem a cheia e a nova', () => {
    const { em } = noite();
    for (const [dia, hora] of [[14, 23], [27, 23]]) {
      const aberta = lum(em(dia, hora).luzNoChao);
      expect(lum(em(dia, hora, 0.9).luzNoChao)).toBeLessThan(aberta * 0.8);
    }
  });

  it('quem não é iluminado recebe a luz do chão, e o céu diz quanto da noite está sem lua', () => {
    const { em } = noite();
    for (const [dia, semLua] of [[14, 0], [27, 1]]) {
      const ceu = em(dia, 23);
      expect(ceu.noiteAgora).toBe(1);
      expect(ceu.semLuaAgora).toBeCloseTo(semLua, 0);
      expect(ceu.luzCena.toArray()).toEqual(ceu.luzNoChao.toArray());
    }
  });

  it('de dia nada disto entra: outra lua, outras estrelas e outro piso dão a mesma luz', () => {
    const outro = { ...calendario, lua: { ...calendario.lua, intensidade_max: 9, intensidade_min: 5, ceu_no_luar: 7 }, ceu: { ...calendario.ceu, luz_minima_noite: 8, luz_estrelas: 9 } };
    const a = noite(), b = noite(outro);
    for (const dia of [0, 7, 14, 21]) for (const hora of [8, 11, 15, 17]) for (const nuvens of [0, 0.5, 1]) {
      const x = a.em(dia, hora, nuvens), y = b.em(dia, hora, nuvens);
      if (a.tempo.estado().elevacaoSol <= 4) continue;
      expect([x.noiteAgora, x.semLuaAgora]).toEqual([0, 0]);
      for (const k of ['luzCena', 'luzNoChao', 'luzGotas', 'luzBrilho', 'corZenite'] as const) expect(x[k].toArray(), `${k}, dia ${dia}, ${hora} h`).toEqual(y[k].toArray());
      expect(a.world.hemi.intensity).toBe(b.world.hemi.intensity);
      expect(a.world.sun.intensity).toBe(b.world.sun.intensity);
    }
  });
});

describe('os botões das três luas', () => {
  it('em qualquer estação: noite fechada, a cheia e a meia altas, a nova ausente', () => {
    const { em, tempo } = noite();
    for (let estacao = 0; estacao < 4; estacao++) for (const [lua, quando] of Object.entries(NOITES_DE_LUA)) {
      tempo.pularPara({ estacao, ...quando });
      const e = tempo.estado(), onde = `${lua}, estação ${estacao}`;
      expect(e.elevacaoSol, onde).toBeLessThan(-12);
      if (lua === 'nova') expect(e.iluminacaoLua, onde).toBeLessThan(0.05);
      else expect(e.elevacaoLua, onde).toBeGreaterThan(20);
      if (lua === 'cheia') expect(e.iluminacaoLua, onde).toBeGreaterThan(0.95);
      if (lua === 'meia') expect(Math.abs(e.iluminacaoLua - 0.5), onde).toBeLessThan(0.06);
    }
    expect(em(14, 23).noiteAgora).toBe(1);
  });
});

describe('quem fica fora da sombra', () => {
  const compilar = (mat: THREE.Material, fonte: { vertexShader: string; fragmentShader: string }) => {
    const sh = { uniforms: {} as Record<string, { value: unknown }>, ...fonte };
    mat.onBeforeCompile(sh as never, null as never);
    return sh;
  };

  it('a luz do céu e a do luminar somam a do chão, e a força da sombra é a do luminar', () => {
    const { em, world } = noite();
    const ceu = em(14, 23), L = LUZ_DOS_ELEMENTOS;
    expect(L.uElNoite.value).toBe(1);
    L.uElCeu.value.clone().add(L.uElLuminar.value).toArray().forEach((v, i) => expect(v).toBeCloseTo(ceu.luzNoChao.toArray()[i], 10));
    expect(lum(L.uElLuminar.value)).toBeGreaterThan(lum(L.uElCeu.value));
    // Sem mapa não há sombra a ler; com ele, a força é a de `shadow.intensity` (nuvem e troca de luminar já nela).
    expect(L.uElSombra.value.y).toBe(0);
    world.sun.shadow.map = { depthTexture: new THREE.DepthTexture(4, 4) } as never;
    world.sun.shadow.intensity = 0.4;
    expect(L.uElSombra.value.y).toBe(0.4);
    expect(L.uElMatriz.value).toBe(world.sun.shadow.matrix);
    expect(L.uElSemLua.value).toBeLessThan(0.1);
    em(27, 23);
    expect(L.uElSemLua.value).toBeGreaterThan(0.9);
    em(12, 11);
    expect([L.uElNoite.value, L.uElSemLua.value]).toEqual([0, 0]);
  });

  it('sem lua a cor própria se apaga antes de receber a luz, no Lambert e no ponto', () => {
    const cinza = /diffuseColor\.rgb = mix\(diffuseColor\.rgb, vec3\(dot\(diffuseColor\.rgb, vec3\(0\.2126, 0\.7152, 0\.0722\)\)\), 0\.\d+ \* uElSemLua\);/;
    const lambert = compilar(comSombraDaNoite(new THREE.MeshLambertMaterial()), THREE.ShaderLib.lambert).fragmentShader;
    expect(lambert.search(cinza)).toBeGreaterThan(lambert.indexOf('#include <color_fragment>'));
    expect(lambert.search(cinza)).toBeLessThan(lambert.indexOf('#include <lights_lambert_fragment>'));
    const ponto = compilar(comLuzDaNoite(new THREE.PointsMaterial()), THREE.ShaderLib.points).fragmentShader;
    expect(ponto.search(cinza)).toBeGreaterThan(ponto.indexOf('#include <color_fragment>'));
    expect(ponto.search(cinza)).toBeLessThan(ponto.indexOf('diffuseColor.rgb *= vElLuz;'));
  });

  it('Lambert: a sombra só tira a luz direta, o brilho próprio segue a luz do lugar e o remendo de antes fica', () => {
    const mat = new THREE.MeshLambertMaterial();
    mat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n// de antes'); };
    mat.customProgramCacheKey = () => 'antes';
    const sh = compilar(comSombraDaNoite(mat), THREE.ShaderLib.lambert);
    expect(mat.customProgramCacheKey()).toBe('antes|sombra-noite');
    expect(sh.vertexShader).toContain('// de antes');
    expect(sh.vertexShader).toMatch(/float elAceso = uElNoite > 0\.0 \? luminarEm\([^\n]+\) : 1\.0;[\s\S]*vElAceso = elAceso;/);
    const f = sh.fragmentShader;
    expect(f.indexOf('totalEmissiveRadiance *= luzDoElemento(vElAceso);')).toBeGreaterThan(f.indexOf('#include <emissivemap_fragment>'));
    expect(f.indexOf('totalEmissiveRadiance *=')).toBeLessThan(f.indexOf('#include <lights_lambert_fragment>'));
    expect(f.indexOf('reflectedLight.directDiffuse *= vElAceso;')).toBeGreaterThan(f.indexOf('#include <lights_fragment_end>'));
    expect(sh.uniforms.uElNoite).toBe(LUZ_DOS_ELEMENTOS.uElNoite);
  });

  it('uma leitura do mapa por vértice, e nenhuma de dia', () => {
    for (const sh of [compilar(comLuzDaNoite(new THREE.PointsMaterial()), THREE.ShaderLib.points), compilar(comLuzDaNoite(new THREE.MeshBasicMaterial()), THREE.ShaderLib.basic), compilar(comSombraDaNoite(new THREE.MeshLambertMaterial()), THREE.ShaderLib.lambert)]) {
      expect(sh.vertexShader.split('textureLod(tElSombra').length - 1).toBe(1);
      expect(sh.vertexShader.indexOf('if (forca <= 0.0) return 1.0;')).toBeLessThan(sh.vertexShader.indexOf('textureLod(tElSombra'));
      expect(sh.fragmentShader).not.toContain('tElSombra');
    }
  });

  it('peixe, inseto, buraco e bichos do chão leem a luz da noite', () => {
    const cena = new THREE.Scene();
    criarMicrofaunaView(cena, 42);
    const mat = (nome: string): THREE.Material => (cena.getObjectByName(nome) as THREE.Mesh).material as THREE.Material;
    for (const n of ['microfauna-pontos', 'microfauna-buracos']) expect(mat(n).customProgramCacheKey()).toMatch(/\|luz-noite$/);
    expect(mat('microfauna-formas').customProgramCacheKey()).toMatch(/\|sombra-noite$/);
    const peixe = mat('microfauna-agua') as THREE.ShaderMaterial;
    expect(peixe.uniforms.uElNoite).toBe(LUZ_DOS_ELEMENTOS.uElNoite);
    expect(peixe.vertexShader).toContain('luminarEm(');
  });
});

describe('sem lua, o azul e o verde não acendem sobre o chão', () => {
  it('o corpo da água escurece com a noite sem lua e volta inteiro', () => {
    const mat = materialAguaRasa();
    const shader = { uniforms: {} as Record<string, { value: THREE.Color }>, vertexShader: '', fragmentShader: '' };
    mat.onBeforeCompile(shader as never, null as never);
    configurarEstiloAgua(E.agua);
    const luz = new THREE.Color(1, 1, 1), cam = new THREE.OrthographicCamera();
    const corpo = (semLua?: number): number[] => {
      atualizarLuzDaAgua(0, luz, luz, cam, undefined, undefined, undefined, semLua);
      return [...shader.uniforms.uAguaRasa.value.toArray(), ...shader.uniforms.uAguaFunda.value.toArray()];
    };
    const inteiro = corpo(), semLua = corpo(1), meia = corpo(0.5);
    inteiro.forEach((v, i) => { expect(semLua[i]).toBeLessThan(v * 0.6); expect(meia[i]).toBeLessThan(v); expect(meia[i]).toBeGreaterThan(semLua[i]); });
    expect(corpo(0)).toEqual(inteiro);
    expect(inteiro.slice(0, 3)).toEqual(new THREE.Color(E.agua.rasa).toArray());
  });

  it('a folha escurece no vértice e na cor da estação, e volta inteira', () => {
    const u = criarFolhagem(folhagemJson), sol = new THREE.Vector3(0, 1, 0), luz = new THREE.Color(1, 1, 1);
    const copa = (semLua?: number): number[] => {
      atualizarFolhagem(u, 1, null, 0, 0, sol, luz, 0.4, semLua);
      expect(u.uSemLua.value).toBe(semLua ?? 0);
      return u.uCopaA.value.toArray();
    };
    const inteira = copa(), escura = copa(1);
    inteira.forEach((v, i) => expect(escura[i]).toBeLessThan(v * 0.8));
    expect(copa(0)).toEqual(inteira);
  });
});
