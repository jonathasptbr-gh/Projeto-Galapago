import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Ceu } from '../src/ceu_view';
import { atualizarLuzDaAgua, configurarEstiloAgua, configurarQualidadeAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { ESTILO_PADRAO, feixesDoHorario, lerEstilo } from '../src/estilo';
import { criarNuvens } from '../src/nuvens';
import { direcaoDoLuminar, Tempo } from '../src/sim/tempo';
import type { EstadoClima } from '../src/sim/clima';
import type { World } from '../src/world';
import calendario from '../src/data/calendario.json';

function preparar() {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  const scene = new THREE.Scene();
  const world = {
    sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(),
    sunDir: new THREE.Vector3(), waterUniforms: { uLuz: { value: new THREE.Color() } },
  } as unknown as World;
  const ceu = new Ceu(scene, world, calendario, criarNuvens(), ESTILO_PADRAO.luz, ESTILO_PADRAO.ceu);
  const tempo = new Tempo(calendario);
  const clima: EstadoClima = {
    nuvens: 0, precipitacao: 0, vento: 0.5, neblina: 0, temperatura: 18,
    tipo: 'limpo', rotulo: 'limpo', chuva: 0, neve: 0,
  };
  const atualizar = (dia: number, hora: number) => {
    tempo.pularPara({ estacao: 0, diaDaEstacao: dia, hora });
    const estado = tempo.estado();
    ceu.atualizar(estado, clima, new THREE.Vector3());
    return estado;
  };
  return { ceu, clima, atualizar };
}

afterEach(() => {
  vi.unstubAllGlobals();
  configurarEstiloAgua(ESTILO_PADRAO.agua);
  configurarQualidadeAgua(true, true, 'cheio');
});

describe('água A4 — B2 (ligação sem GPU, não prova imagem/FPS)', () => {
  it('usa os astros reais do calendário, sem piso de elevação nem direção misturada', () => {
    const { ceu, atualizar } = preparar();
    const estado = atualizar(14, 0);
    for (const [vetor, az, el] of [
      [ceu.luminaresAgua.sol, estado.azimuteSol, estado.elevacaoSol],
      [ceu.luminaresAgua.lua, estado.azimuteLua, estado.elevacaoLua],
    ] as const) {
      const d = direcaoDoLuminar(az, el);
      expect(vetor.toArray()).toEqual([d.x, d.y, d.z]);
    }
    expect(ceu.luminaresAgua.sol.y).toBeLessThan(0);
    expect(ceu.luminaresAgua.forcaSol).toBe(0);
    expect(ceu.luminaresAgua.forcaLua).toBeGreaterThan(0);
    atualizar(14, 12);
    expect(ceu.luminaresAgua.forcaSol).toBeGreaterThan(0);
    expect(ceu.luminaresAgua.lua.y).toBeLessThan(0);
    expect(ceu.luminaresAgua.forcaLua).toBe(0);
  });

  it('não reflete lua oculta/quase nova nem astros abaixo do horizonte', () => {
    const { ceu, atualizar } = preparar();
    atualizar(0, 0);
    expect(ceu.luminaresAgua.forcaSol).toBe(0);
    expect(ceu.luminaresAgua.forcaLua).toBe(0);
    const e = atualizar(0, 18.5);
    expect(e.elevacaoLua).toBeGreaterThan(0);
    expect(e.luzLua).toBeLessThan(0.015);
    // A luz lunar tem piso, mas o disco não está visível: B2 precisa ser zero.
    expect(ceu.forcaFeixesLua).toBeGreaterThan(0);
    expect(ceu.luminaresAgua.forcaLua).toBe(0);
    expect(ceu.luminaresAgua.forcaSol).toBe(0);
  });

  it('o raio do reflexo sai do tamanho desenhado do sol e da lua no calendário', () => {
    const { ceu, atualizar } = preparar();
    atualizar(14, 12);
    expect(ceu.luminaresAgua.raioSol).toBeCloseTo((calendario.ceu.tamanho_sol * 0.5 * 0.4) / 90, 6);
    expect(ceu.luminaresAgua.raioSol).toBeGreaterThan(0.012);
    expect(ceu.luminaresAgua.raioSol).toBeLessThan(0.015);
    const e = atualizar(14, 0);
    const escala = calendario.ceu.tamanho_lua * (0.85 + 0.15 * e.iluminacaoLua);
    expect(ceu.luminaresAgua.raioLua).toBeCloseTo((escala * 0.5 * 0.46) / 90, 6);
    expect(ceu.luminaresAgua.raioLua).toBeLessThan(ceu.luminaresAgua.raioSol);
    const cam = new THREE.OrthographicCamera(-8, 8, 4, -4, 1, 200);
    atualizarLuzDaAgua(1, ceu.luzCena, new THREE.Vector3(0, 1, 0), ceu.corHorizonte, cam, ceu.corZenite, ceu.luminaresAgua);
    const mat = materialAguaRasa(undefined, { contorno: true });
    const shader = { uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    mat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
    expect(shader.uniforms.uAguaRaioSol.value).toBe(ceu.luminaresAgua.raioSol);
    expect(shader.uniforms.uAguaRaioLua.value).toBe(ceu.luminaresAgua.raioLua);
    mat.dispose();
  });

  it('céu fechado e precipitação apagam B2 de dia e de noite, sem alterar o ambiente', () => {
    const { ceu, clima, atualizar } = preparar();
    for (const hora of [0, 12]) {
      for (const [nuvens, precipitacao] of [[1, 0], [0, 0.3]]) {
        clima.nuvens = nuvens;
        clima.precipitacao = precipitacao;
        atualizar(14, hora);
        expect(ceu.luminaresAgua.forcaSol).toBe(0);
        expect(ceu.luminaresAgua.forcaLua).toBe(0);
        expect(ceu.luzCena.r + ceu.luzCena.g + ceu.luzCena.b).toBeGreaterThan(0);
      }
    }
  });

  it('liga cor, intensidade e vista ortográfica por uniforms em todos os perfis', () => {
    const { ceu, atualizar } = preparar();
    const mat = materialAguaRasa(undefined, { contorno: true });
    const shader = { uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    mat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
    const u = shader.uniforms;
    const cam = new THREE.OrthographicCamera(-8, 8, 4, -4, 1, 200);
    cam.position.set(0, 20, 15);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const versao = mat.version;
    for (const modo of ['cheio', 'reduzido', 'ceu'] as const) {
      configurarQualidadeAgua(modo === 'cheio', modo !== 'ceu', modo);
      atualizar(14, 12);
      atualizarLuzDaAgua(5, ceu.luzCena, new THREE.Vector3(0, 1, 0), ceu.corHorizonte, cam, ceu.corZenite, ceu.luminaresAgua);
      expect(u.uAguaAstroSol.value).toEqual(ceu.luminaresAgua.sol);
      expect((u.uAguaBrilhoSol.value as THREE.Color).r).toBeGreaterThan(0);
      expect((u.uAguaBrilhoLua.value as THREE.Color).r).toBe(0);
      expect((u.uAguaCamDir.value as THREE.Vector3).y).toBeLessThan(0);
      expect(mat.version).toBe(versao);
    }
    // A hora dourada usa a rampa existente; manhã/tarde vêm da mesma paleta.
    const e = atualizar(14, 18);
    const dourado = feixesDoHorario(e.elevacaoSol, ESTILO_PADRAO.atmosfera);
    expect(dourado.dourado).toBeGreaterThan(0.5);
    const cor = new THREE.Color(ESTILO_PADRAO.atmosfera.feixesCorTarde);
    atualizarLuzDaAgua(6, ceu.luzCena, new THREE.Vector3(0, 1, 0), ceu.corHorizonte, cam, ceu.corZenite, ceu.luminaresAgua, cor);
    expect(u.uAguaBrilhoSol.value).toEqual(cor.clone().multiplyScalar(ceu.luminaresAgua.forcaSol));
    atualizar(14, 0);
    atualizarLuzDaAgua(7, ceu.luzCena, new THREE.Vector3(0, 1, 0), ceu.corHorizonte, cam, ceu.corZenite, ceu.luminaresAgua);
    const luar = u.uAguaBrilhoLua.value as THREE.Color;
    expect(luar.r).toBeGreaterThan(0);
    expect(luar.b / luar.r).toBeLessThan(1.4); // prateado frio, não azul ambiente
    atualizarLuzDaAgua(8, ceu.luzCena, new THREE.Vector3(0, 1, 0), ceu.corHorizonte, cam);
    expect((u.uAguaBrilhoSol.value as THREE.Color).r).toBe(0);
    expect((u.uAguaBrilhoLua.value as THREE.Color).r).toBe(0);
    configurarEstiloAgua({ ...ESTILO_PADRAO.agua, brilho: 0 });
    expect(u.uAguaBrilho.value).toBe(0);
    const fs = shader.fragmentShader;
    expect(fs).toContain('vec3 vistaAgua = -uAguaCamDir;');
    // Revisão da A4: sem trilha pintada nem envelope colado à tela.
    expect(fs).not.toContain('aguaTrilha');
    expect(fs).not.toContain('encontro');
    // Ondulações capilares em coordenadas de MUNDO, somadas à inclinação macro.
    expect(fs).toContain('aguaCapilar(vAguaXZ, uAguaTempo)');
    // Ritmo calmo escolhido pelo operador: as ondulações correm a 0,4 do tempo.
    expect(fs).toContain('t *= 0.4;');
    expect(fs).toContain('-normalAgua.xz / normalAgua.y + aguaCapilar');
    // Refração, cáusticas e R2 seguem a normalAgua, não a capilar.
    expect(fs).toContain('vec2 desvio = normalAgua.xz * uAguaRefracaoForca');
    expect(fs).toContain('vec2 pn = vAguaXZ * 0.3 + normalAgua.xz * 0.18;');
    expect(fs).toContain('normalize(vec3(normalAgua.x * calma, 1.0, normalAgua.z * calma))');
    // Disco do astro anisotrópico (c² ao longo, c no lado) pelo raio desenhado.
    expect(fs).toContain('dot(d, eixo) * c * c, dot(d, vec2(-eixo.y, eixo.x)) * c) / (0.5 * max(raio');
    expect(fs).toContain('aguaReflexoAstro(uAguaAstroSol, uAguaRaioSol');
    expect(fs).toContain('aguaReflexoAstro(uAguaAstroLua, uAguaRaioLua');
    // Energia conservada pelo tamanho do pixel no disco, Fresnel por F0.
    expect(fs).toContain('fwidth(dl)');
    expect(fs).toContain('/ ((1.0 + w) * (1.0 + w))');
    expect(fs).toContain('1.0 + 49.0 * x2 * x2 * x');
    // GLSL ES: pow com base negativa é indefinido; o brilho não usa pow.
    const brilhoGlsl = fs.slice(fs.indexOf('vec2 aguaOnda('), fs.indexOf('float aguaProfCena('));
    expect(brilhoGlsl.length).toBeGreaterThan(100);
    expect(brilhoGlsl).not.toContain('pow(');
    expect(fs).toContain('uAguaBrilho * semEspuma');
    expect(shader.vertexShader).not.toContain('uAguaBrilho');
    expect(lerEstilo({ agua: { brilho: 9 } }).agua.brilho).toBe(3);
    expect(lerEstilo({ agua: { brilho: -1 } }).agua.brilho).toBe(0);
    expect(lerEstilo({ agua: { brilho: 'x' } }).agua.brilho).toBe(ESTILO_PADRAO.agua.brilho);
    mat.dispose();
  });
});
