import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { configurarEstiloAgua, materialAguaRasa, setEstiloAgua } from '../src/agua_relevo_view';
import { ESTILO_PADRAO } from '../src/estilo';
import { comSombraDeNuvens, criarNuvens } from '../src/nuvens';
import { Ceu } from '../src/ceu_view';
import type { World } from '../src/world';
import { Tempo } from '../src/sim/tempo';
import type { EstadoClima } from '../src/sim/clima';
import calendario from '../src/data/calendario.json';
import { PALETA_AGUA_INTERIOR } from '../src/terreno_relevo_view';

/**
 * ÁGUA E CÉU NO ESTILO NOVO (E6). Sem GPU: o patch roda sobre o fonte real do
 * Lambert e confere âncoras, ligação de uniforms e a troca de estilo por
 * valor (sem recompilar). A imagem e o FPS não são provados aqui.
 */

interface ShaderFalso {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

function compilar(mat: THREE.Material): ShaderFalso {
  const shader: ShaderFalso = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.lambert.vertexShader,
    fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
  };
  mat.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    null as unknown as THREE.WebGLRenderer
  );
  return shader;
}

describe('estilo E6 — água e céu', () => {
  it('a água troca de paleta por uniform: antigo idêntico, novo com a cor dos dados', () => {
    const s = compilar(materialAguaRasa());
    expect(s.fragmentShader).toContain('mix(uAguaRasa, uAguaFunda, profCor)');
    expect(s.fragmentShader).toContain('uAguaReflexo * diffuseColor.a');
    expect(s.fragmentShader).toContain('reflexoSol');
    const u = s.uniforms;
    setEstiloAgua(false);
    configurarEstiloAgua(ESTILO_PADRAO.agua);
    expect(u.uAguaEstilo.value).toBe(0);
    expect(u.uAguaEspumaForca.value).toBe(0.22);
    expect(u.uAguaReflexo.value).toBe(1);
    expect((u.uAguaRasa.value as THREE.Color).equals(u.uAguaRasaAntiga.value as THREE.Color)).toBe(true);
    setEstiloAgua(true);
    expect(u.uAguaEstilo.value).toBe(1);
    expect((u.uAguaRasa.value as THREE.Color).getHexString()).toBe(ESTILO_PADRAO.agua.rasa.slice(1));
    expect((u.uAguaFunda.value as THREE.Color).getHexString()).toBe(ESTILO_PADRAO.agua.funda.slice(1));
    expect(u.uAguaEspumaForca.value).toBe(ESTILO_PADRAO.agua.espumaForca);
    expect(u.uAguaReflexo.value).toBe(ESTILO_PADRAO.agua.reflexo);
    // Um material novo divide os MESMOS uniforms (rio, lago e poças).
    expect(compilar(materialAguaRasa()).uniforms.uAguaEstilo).toBe(u.uAguaEstilo);
    setEstiloAgua(false);
    expect(u.uAguaEstilo.value).toBe(0);
    expect((u.uAguaEspuma.value as THREE.Color).toArray()).toEqual([0.62, 0.79, 0.83]);
    expect(u.uAguaEspumaForca.value).toBe(0.22);
    expect(u.uAguaReflexo.value).toBe(1);
    expect((u.uAguaFunda.value as THREE.Color).equals(u.uAguaFundaAntiga.value as THREE.Color)).toBe(true);
  });

  it('cada malha recupera a profundidade pela própria reta antiga (lago ≠ poça)', () => {
    const poca = compilar(materialAguaRasa()).uniforms;
    const lago = compilar(materialAguaRasa(PALETA_AGUA_INTERIOR)).uniforms;
    expect(lago.uAguaRasaAntiga.value).toBe(PALETA_AGUA_INTERIOR[0]);
    expect(lago.uAguaFundaAntiga.value).toBe(PALETA_AGUA_INTERIOR[1]);
    expect((lago.uAguaRasaAntiga.value as THREE.Color).equals(poca.uAguaRasaAntiga.value as THREE.Color)).toBe(false);
    expect(lago.uAguaRasa).toBe(poca.uAguaRasa);
    for (const u of [poca, lago]) {
      const rasa = u.uAguaRasaAntiga.value as THREE.Color;
      const funda = u.uAguaFundaAntiga.value as THREE.Color;
      const eixo = new THREE.Vector3(funda.r - rasa.r, funda.g - rasa.g, funda.b - rasa.b);
      for (const t of [0, 0.3, 0.75, 1]) {
        const c = rasa.clone().lerp(funda, t);
        const d = new THREE.Vector3(c.r - rasa.r, c.g - rasa.g, c.b - rasa.b);
        expect(d.dot(eixo) / eixo.lengthSq()).toBeCloseTo(t, 5);
      }
    }
  });

  it('céu, nuvens e névoa seguem a paleta; a volta ao antigo restaura o calendário', () => {
    // Só a criação da textura radial pede canvas; nenhuma imagem é renderizada.
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    try {
      const scene = new THREE.Scene();
      const world = {
        sun: new THREE.DirectionalLight(),
        hemi: new THREE.HemisphereLight(),
        sunDir: new THREE.Vector3(),
        waterUniforms: { uLuz: { value: new THREE.Color() } },
      } as unknown as World;
      const ceu = new Ceu(scene, world, calendario, criarNuvens(), ESTILO_PADRAO.luz, ESTILO_PADRAO.ceu);
      const domo = scene.getObjectByName('ceu_domo') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      const u = domo.material.uniforms;
      const versao = domo.material.version;
      const tempo = new Tempo(calendario);
      tempo.pularPara({ hora: 12 });
      const clima: EstadoClima = {
        nuvens: 0, precipitacao: 0, vento: 0.5, neblina: 0, temperatura: 0,
        tipo: 'limpo', rotulo: 'limpo', chuva: 0, neve: 0,
      };
      const atualizar = () => ceu.atualizar(tempo.estado(), clima, new THREE.Vector3());
      atualizar();
      const fog = scene.fog as THREE.Fog;
      const corAntiga = fog.color.clone();
      expect(corAntiga.equals(new THREE.Color(calendario.ceu.horizonte_dia))).toBe(true);
      const distancias = [fog.near, fog.far];
      ceu.setEstilo(true);
      atualizar();
      expect(fog.color.equals(new THREE.Color(ESTILO_PADRAO.ceu.horizonteDia))).toBe(true);
      expect((scene.background as THREE.Color).equals(fog.color)).toBe(true);
      expect((u.uZenite.value as THREE.Color).equals(new THREE.Color(ESTILO_PADRAO.ceu.zeniteDia))).toBe(true);
      expect([fog.near, fog.far]).toEqual(distancias);
      clima.nuvens = 0.75;
      clima.neblina = 0.8;
      atualizar();
      const nublado = new THREE.Color(ESTILO_PADRAO.ceu.horizonteDia)
        .lerp(new THREE.Color(ESTILO_PADRAO.ceu.nubladoHorizonte), clima.nuvens * 0.65);
      expect(fog.color.equals(nublado)).toBe(true);
      expect(fog.far).toBeLessThan(distancias[1]);
      const distanciasNeblina = [fog.near, fog.far];
      ceu.setEstilo(false);
      atualizar();
      expect([fog.near, fog.far]).toEqual(distanciasNeblina);
      clima.nuvens = 0;
      clima.neblina = 0;
      atualizar();
      expect(fog.color.equals(corAntiga)).toBe(true);
      expect([fog.near, fog.far]).toEqual(distancias);
      // A paleta noturna do horizonte continua a do calendário nos dois estilos.
      tempo.pularPara({ hora: 0 });
      atualizar();
      const noite = fog.color.clone();
      ceu.setEstilo(true);
      atualizar();
      expect(fog.color.equals(noite)).toBe(true);
      expect(domo.material.version).toBe(versao);
      expect(domo.material.uniforms).toBe(u);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('sombra da nuvem: tinta preta de partida (como era) e ligada no shader', () => {
    const nuvens = criarNuvens();
    expect(nuvens.uNuvemTinta.value.getHex()).toBe(0);
    const mat = new THREE.MeshLambertMaterial();
    comSombraDeNuvens(mat, nuvens);
    const s = compilar(mat);
    expect(s.uniforms.uNuvemTinta).toBe(nuvens.uNuvemTinta);
    expect(s.fragmentShader).toContain('mix(vec3(1.0), uNuvemTinta, uNuvemForca * sombraNuvem)');
  });
});
