import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import calendario from '../../dados/calendario.json';
import estiloJson from '../../dados/estilo.json';
import folhagemJson from '../../dados/folhagem.json';
import { atualizarLuzDaAgua, configurarEstiloAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { Ceu } from '../src/ceu_view';
import { corDaTela, lerEstilo } from '../src/estilo';
import { atualizarFolhagem, criarFolhagem } from '../src/folhagem_view';
import { criarNuvens } from '../src/nuvens';
import type { EstadoClima } from '../src/sim/clima';
import { GLSL_LUZ_DOS_ELEMENTOS, LUZ_DOS_ELEMENTOS, comLuzDaNoite, comSombraDaNoite } from '../src/luz_dos_elementos';
import { criarMicrofaunaView } from '../src/microfauna_view';
import { ArVentoView } from '../src/ar_vento_view';
import { criarCenarioVivoView } from '../src/cenario_vivo_view';
import { criarMaterialFruto } from '../src/frutos_view';
import { Particulas } from '../src/particulas_view';
import { criarPerigoView } from '../src/perigo_view';
import { Pipeline } from '../src/render';
import { HORAS_ANTES_DO_OCASO, NOITES_DE_LUA, Tempo } from '../src/sim/tempo';
import type { World } from '../src/world';
import particulasJson from '../../dados/particulas.json';
import { Glsl, trecho } from './apoio/glsl';
import { GLSL_UNIFORMS_MISTURA } from '../src/sombra_mistura';
import { compilar } from './apoio/shader';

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

  it('a lua alta clareia o céu inteiro, que a água reflete e a névoa repete', () => {
    const { em } = noite();
    const cor = (dia: number) => { const c = em(dia, 23); return [lum(c.corZenite), lum(c.corHorizonte)]; };
    const [zc, hc] = cor(14), [zn, hn] = cor(27);
    expect(zc / zn).toBeGreaterThan(1.5);
    expect(hc / hn).toBeGreaterThan(1.5);
  });

  it('a cor da tela: de dia a do tempo; de noite cai, e mais sem lua, com qualquer céu', () => {
    const p = { ...E.pos, saturacao: 1.1, saturacaoNublado: 0.8, saturacaoLuaCheia: 0.6, saturacaoLuaNova: 0.4 };
    const s = (fechado: number, noite: number, semLua: number): number =>
      corDaTela(p, { dourado: 0, neve: 0, fechado, noite, semLua }, { exposicao: 0, contraste: 0, saturacao: 0, forcaSombra: 0, forcaLuz: 0 }).saturacao;
    expect([s(0, 0, 0), s(1, 0, 0)]).toEqual([1.1, 0.8]);
    for (const fechado of [0, 1]) {
      expect(s(fechado, 1, 0)).toBeCloseTo(0.6, 9);
      expect(s(fechado, 1, 1)).toBeCloseTo(0.4, 9);
      expect(s(fechado, 1, 0.5)).toBeCloseTo(0.5, 9);
    }
    expect(E.pos.saturacaoLuaNova).toBeLessThan(E.pos.saturacaoLuaCheia);
  });

  it('com neve na vista, o sol e o céu de dia perdem o quente, sem salto; a noite é a mesma', () => {
    const frio = (c: THREE.Color): number => c.b / c.r;
    const { em, world, tempo } = noite();
    const com = (neve: number, hora: number, nuvens = 0): number[] => {
      const ceu = em(14, 12);
      ceu.neve = neve;
      tempo.pularPara({ estacao: 0, diaDaEstacao: 14, hora });
      ceu.atualizar(tempo.estado(), { ...limpo, nuvens }, new THREE.Vector3());
      return [frio(world.sun.color), frio(world.hemi.color), frio(world.hemi.groundColor)];
    };
    const passos = [0, 0.25, 0.5, 0.75, 1].map((k) => com(k, 12));
    for (let i = 1; i < passos.length; i++) for (let j = 0; j < 3; j++) {
      expect(passos[i][j]).toBeGreaterThan(passos[i - 1][j]);
      // Um quarto de neve leva perto de um quarto do caminho: nada pula.
      expect((passos[i][j] - passos[i - 1][j]) / (passos[4][j] - passos[0][j])).toBeLessThan(0.6);
    }
    // Céu fechado e noite têm a luz deles, com ou sem neve.
    const igual = (a: number[], b: number[]): void => a.forEach((v, j) => expect(v).toBeCloseTo(b[j], 9));
    igual(com(1, 12, 1).slice(1), com(0, 12, 1).slice(1));
    igual(com(1, 23), com(0, 23));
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

describe('a hora do botão PÔR DO SOL', () => {
  it('em qualquer estação: a 1×, meio minuto de sol baixo, até quase se pôr', () => {
    const { tempo } = noite();
    for (let estacao = 0; estacao < 4; estacao++) {
      tempo.pularPara({ estacao, diaDaEstacao: 14, hora: 12 });
      tempo.pularPara({ estacao, diaDaEstacao: 14, hora: tempo.estado().porDoSol - HORAS_ANTES_DO_OCASO });
      const sol = tempo.estado().elevacaoSol;
      expect(sol, `estação ${estacao}`).toBeGreaterThan(15);
      expect(sol, `estação ${estacao}`).toBeLessThan(30);
      tempo.avancar(30);
      expect(tempo.estado().elevacaoSol, `estação ${estacao}`).toBeGreaterThan(0);
      expect(tempo.estado().elevacaoSol, `estação ${estacao}`).toBeLessThan(5);
    }
  });
});

describe('quem fica fora da sombra', () => {
  /** `luminarEm` e `luzDoElemento` do jogo; o mapa tem um obstáculo na profundidade 0,5. */
  const luzEm = (noite: number, forca: number, peso = 0) => {
    const g = GLSL_LUZ_DOS_ELEMENTOS.replace('uniform highp sampler2DShadow tElSombra;', 'float noMapa(vec3 q) { return q.z <= 0.5 ? 1.0 : 0.0; }')
      .replace('textureLod(tElSombra, vec3(s.xy, s.z + uElSombra.x), 0.0)', 'noMapa(vec3(s.xy, s.z + uElSombra.x))')
      // A mistura: no mapa de antes, o obstáculo está 0,2 mais longe.
      .replace(GLSL_UNIFORMS_MISTURA, 'uniform mat4 uAntes;\nuniform float uPeso;\n').replaceAll('uSombraAntes[0]', 'uAntes').replaceAll('uPesoAntes[0]', 'uPeso')
      .replace('textureLod(tSombraAntes[0], vec3(a.xy, a.z + uElSombra.x), 0.0)', 'noMapa(vec3(a.xy, a.z + uElSombra.x))');
    const glsl = new Glsl(g).por({ uElNoite: noite, uElSemLua: 0, uElCeu: [0.1, 0.1, 0.2], uElLuminar: [0.3, 0.4, 0.5], uElMatriz: new THREE.Matrix4().toArray(), uElSombra: [-0.01, forca], uAntes: new THREE.Matrix4().makeTranslation(0, 0, -0.2).toArray(), uPeso: peso });
    return { aceso: glsl.funcao<number>('luminarEm'), luz: glsl.funcao<number[]>('luzDoElemento') };
  };

  it('atrás do obstáculo o luminar cai pela força da sombra; à frente e fora do mapa, inteiro; de dia, sempre 1', () => {
    const n = luzEm(1, 0.6), d = luzEm(0, 0.6);
    expect(n.aceso([0.5, 0.5, 0.8])).toBeCloseTo(0.4, 6);
    expect(n.aceso([0.5, 0.5, 0.505])).toBeCloseTo(1, 6); // O viés.
    for (const p of [[0.5, 0.5, 0.3], [1.2, 0.5, 0.8], [0.5, -0.1, 0.8], [0.5, 0.5, 1.1]]) expect(n.aceso(p)).toBe(1);
    expect(luzEm(1, 0).aceso([0.5, 0.5, 0.8])).toBe(1);
    expect(d.aceso([0.5, 0.5, 0.8])).toBe(1);
    [0.1 + 0.3 * 0.4, 0.1 + 0.4 * 0.4, 0.2 + 0.5 * 0.4].forEach((v, i) => expect(n.luz(0.4)[i]).toBeCloseTo(v, 6));
    for (const aceso of [0, 1]) expect([...d.luz(aceso)]).toEqual([1, 1, 1]);
  });

  it('na mistura, os dois mapas se somam pelo peso, cada um na sua matriz', () => {
    // A 0,6 o mapa novo faz sombra, e o de antes (0,2 mais raso ali), não; a 0,8 os dois fazem.
    for (const [peso, luz] of [[0, 0.4], [0.25, 0.55], [1, 1]]) expect(luzEm(1, 0.6, peso).aceso([0.5, 0.5, 0.6])).toBeCloseTo(luz, 6);
    expect(luzEm(1, 0.6, 0.5).aceso([0.5, 0.5, 0.8])).toBeCloseTo(0.4, 6);
  });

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
    expect(lambert.search(cinza)).toBeLessThan(lambert.indexOf('#include <emissivemap_fragment>'));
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
    // Os dois ramos, com e sem instância.
    expect(sh.vertexShader).toMatch(/#ifdef USE_INSTANCING\s+float elAceso = uElNoite > 0\.0 \? luminarEm\(\(modelMatrix \* \(instanceMatrix [^\n]+\) : 1\.0;\s+#else\s+float elAceso = uElNoite > 0\.0 \? luminarEm\([^\n]+\) : 1\.0;\s+#endif\s+vElAceso = elAceso;/);
    const f = sh.fragmentShader;
    expect(f.indexOf('totalEmissiveRadiance *= luzDoElemento(vElAceso);')).toBeGreaterThan(f.indexOf('#include <emissivemap_fragment>'));
    expect(f.indexOf('totalEmissiveRadiance *=')).toBeLessThan(f.indexOf('#include <lights_lambert_fragment>'));
    expect(f.indexOf('reflectedLight.directDiffuse *= vElAceso;')).toBeGreaterThan(f.indexOf('#include <lights_fragment_end>'));
    expect(sh.uniforms.uElNoite).toBe(LUZ_DOS_ELEMENTOS.uElNoite);
  });

  it('uma leitura do mapa por vértice, e nenhuma de dia', () => {
    for (const sh of [compilar(comLuzDaNoite(new THREE.PointsMaterial()), THREE.ShaderLib.points), compilar(comLuzDaNoite(new THREE.MeshBasicMaterial()), THREE.ShaderLib.basic), compilar(comSombraDaNoite(new THREE.MeshLambertMaterial()), THREE.ShaderLib.lambert)]) {
      expect(sh.uniforms.tElSombra).toBe(LUZ_DOS_ELEMENTOS.tElSombra);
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
    // Na mesma luz, o peixe da noite é bem mais escuro que o do dia: a silhueta.
    const corpo = `uniform vec3 uLuz; uniform float uElNoite; varying float vTom; varying float vLuzFace; varying vec3 vLuzNoite;
      vec3 peixe() { vec3 cor; float luz = clamp(max(max(uLuz.r, uLuz.g), uLuz.b), 0.0, 1.0);\n${trecho(peixe.fragmentShader, 'if (vTom < 0.5) cor =', '// O arranque acende')}\nreturn cor; }`;
    const cor = (n: number): number => new Glsl(corpo).por({ uLuz: [1, 1, 1], uElNoite: n, vTom: 1, vLuzFace: 0.5, vLuzNoite: [1, 1, 1] }).funcao<number[]>('peixe')()[1];
    expect(cor(1) / cor(0)).toBeGreaterThan(0.2);
    expect(cor(1) / cor(0)).toBeLessThan(0.5);
  });

  it('flor, borboleta, esquilo, corpos e caçadores também; o vagalume segue aceso', () => {
    const cena = new THREE.Scene();
    criarCenarioVivoView(cena, 7);
    const chave = (nome: string): string => ((cena.getObjectByName(nome) as THREE.Mesh).material as THREE.Material).customProgramCacheKey();
    for (const n of ['cenario-formas', 'cenario-asas', 'cenario-rasteira']) expect(chave(n), n).toMatch(/\|sombra-noite$/);
    expect(chave('cenario-pontos')).toMatch(/\|luz-noite$/);
    expect(chave('cenario-vagalumes')).not.toMatch(/noite/);
    const perigo = new THREE.Scene();
    criarPerigoView(perigo, {} as never, 1);
    let corpos = 0;
    perigo.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!(m instanceof THREE.MeshLambertMaterial)) return;
      corpos++;
      expect(m.customProgramCacheKey()).toMatch(/\|sombra-noite$/);
    });
    expect(corpos).toBeGreaterThan(10);
  });

  it('o destaque do fruto, o véu do vento, a chuva e a neve perdem de noite o piso do dia', () => {
    const fruto = compilar(criarMaterialFruto({} as never, {} as never));
    expect(fruto.fragmentShader).toContain('totalEmissiveRadiance += mix(vec3(1.0), uElCeu, uElNoite) * vDestaque *');
    expect(fruto.uniforms.uElCeu).toBe(LUZ_DOS_ELEMENTOS.uElCeu);
    const vento = new THREE.Scene();
    new ArVentoView(vento, [] as never);
    const veus: THREE.ShaderMaterial[] = [];
    vento.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial; if (m?.uniforms?.uElNoite) veus.push(m); });
    expect(veus.length).toBeGreaterThan(0);
    const piso = (n: number): number => new Glsl(`uniform vec3 uLuz; uniform float uElNoite; float veu() { ${trecho(veus[0].fragmentShader, 'float luz = clamp(', '\n')} return luz; }`)
      .por({ uLuz: [0, 0, 0], uElNoite: n }).funcao('veu')();
    expect([piso(0), piso(1)]).toEqual([Math.fround(0.3), 0]);
    const cena = new THREE.Scene(), p = new Particulas(cena, particulasJson as never), tempo = new Tempo(calendario as never);
    const forca = (n: number): number[] => {
      p.atualizar(0.1, tempo.estado(), { ...limpo, tipo: 'chuva', chuva: 1, precipitacao: 1 }, new THREE.Vector3(), { x: 0, y: 0, forca: 0 }, new THREE.Color(0.1, 0.1, 0.1), 1, n);
      const f: number[] = [];
      cena.traverse((o) => { const u = ((o as THREE.Mesh).material as THREE.ShaderMaterial)?.uniforms?.uLuzForca; if (u && o.visible) f.push(u.value as number); });
      return f;
    };
    expect(forca(0).length).toBeGreaterThan(0);
    for (const f of forca(0)) expect(f).toBeCloseTo(0.1, 6);
    for (const f of forca(1)) expect(f).toBeCloseTo(1, 6);
  });

  it('os alvos da cena e do fundo da água têm o mesmo formato, em sRGB, e o jogo passa a noite a quem a lê', () => {
    const p = Pipeline.prototype as unknown as { makeTarget(w: number, h: number): THREE.WebGLRenderTarget; makeFundo(w: number, h: number): THREE.Texture; makeMeio(w: number, h: number): THREE.WebGLRenderTarget };
    expect(p.makeTarget(4, 4).texture.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(p.makeMeio(4, 4).texture.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(p.makeFundo(4, 4).colorSpace).toBe(THREE.SRGBColorSpace);
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/atualizarLuzDaAgua\([^;]*ceu\.semLuaAgora\);/);
    expect(main).toMatch(/particulas\.atualizar\([^;]*ceu\.noiteAgora,?\s*\);/);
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
