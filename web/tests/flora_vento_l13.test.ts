/**
 * L13 (B24): a taboa, a samambaia e a planta do sub-bosque (malhas da flora)
 * balançam pelo vento por porte e abrem na passagem do animal, como os
 * cartões do V1; as árvores (copa, tronco) e os frutos ficam como estavam.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import camera3dJson from '../src/data/camera3d.json';
import folhagemJson from '../src/data/folhagem.json';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import { criarMateriaisFlora } from '../src/flora_detalhada';
import { FORMAS_FLORA, criarUniformesPassagem, pesoDoVertice } from '../src/flora_vento';
import { criarMaterialFruto } from '../src/frutos_view';
import { malhasDaBeira } from '../src/sim/beira_malha';
import { Passagem, PASSAGEM_AMOSTRAS } from '../src/sim/passagem';
import { PORTES, balancoDaPonta } from '../src/sim/vento_porte';
import { picoDaResposta } from '../src/sim/resposta_altura';
import floraEstilo from '../public/data/flora_estilo.json';
import floraJson from '../public/data/flora.json';

type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };

const vento = () => ({
  time: { value: 0 },
  dir: { value: new THREE.Vector2(1, 0.18).normalize() },
  force: { value: 0.38 },
});

function compilar(mat: THREE.Material): Shader {
  const sh: Shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  mat.onBeforeCompile(sh as never, null as never);
  return sh;
}

function materiais() {
  const wind = vento();
  const passagem = criarUniformesPassagem();
  const m = criarMateriaisFlora({
    wind,
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
    passagem,
  }, true);
  return { wind, passagem, m };
}

/** Altura e raio máximos de uma malha (v plano: x, y, z…). */
function medida(v: readonly number[]): [number, number] {
  let h = 0, r = 0;
  for (let i = 0; i < v.length; i += 3) {
    h = Math.max(h, v[i + 1]);
    r = Math.max(r, Math.hypot(v[i], v[i + 2]));
  }
  return [h, r];
}

describe('L13 — materiais da taboa, samambaia e sub-bosque', () => {
  it('cada forma tem o seu material, com vento por porte e a passagem no próprio vértice', () => {
    const { wind, passagem, m } = materiais();
    const mats = { taboa: m.taboa, samambaia: m.samambaia, sub_bosque: m.subBosque };
    expect(new Set(Object.values(mats)).size).toBe(3);
    for (const [nome, mat] of Object.entries(mats)) {
      const forma = FORMAS_FLORA[nome as keyof typeof FORMAS_FLORA];
      const sh = compilar(mat);
      expect(sh.vertexShader).toContain('float ventoPorte(vec2 p, float fase, float ritmo)');
      expect(sh.uniforms.uRajadas).toBe(passagem.uRajadas);
      expect(sh.vertexShader).toContain(`uniform vec4 uPassagem[${PASSAGEM_AMOSTRAS}];`);
      expect(sh.vertexShader).toContain('passagemEm(plantaRepouso.xz)');
      expect(sh.vertexShader).toContain(`* ${forma.abre.toFixed(3)};`);
      expect(sh.vertexShader).toContain(`${forma.porte.flexivel.toFixed(3)} * plantaAltura`);
      // Os uniformes são os MESMOS objetos: o `main` enche os da grama e a flora lê.
      expect(sh.uniforms.uPassagem).toBe(passagem.uPassagem);
      expect(sh.uniforms.uPassagemCaixa).toBe(passagem.uPassagemCaixa);
      expect(sh.uniforms.uVentoForca).toBe(wind.force);
      expect(sh.uniforms.uVentoDir).toBe(wind.dir);
      // A folhagem da estação continua (neve, paleta).
      expect(sh.fragmentShader).toContain('float folhaNeve =');
      expect(mat.customProgramCacheKey()).toBe(`planta-${nome}|folhagem-f`);
    }
  });

  it('as árvores e os frutos não abrem na passagem; desde o V3b leem a brisa da copa (a casca comum não)', () => {
    const { wind, m } = materiais();
    for (const mat of [m.copa, m.copaPerene!, m.cascaArvore, m.casca, criarMaterialFruto(wind, criarUniformesPassagem())]) {
      expect(compilar(mat).vertexShader).not.toContain('passagemEm');
    }
    for (const mat of [m.copa, m.copaPerene!, m.cascaArvore, criarMaterialFruto(wind, criarUniformesPassagem())]) {
      expect(compilar(mat).vertexShader).toContain('copaBrisa(');
    }
    expect(compilar(m.casca).vertexShader).not.toContain('ventoPorte');
    expect(m.copa.customProgramCacheKey()).toBe('leaf-0.3-9-r-brisa|folhagem-r|copa-esferica|oclusao-folha|curva-arvore');
    expect(compilar(m.copa).vertexShader).toContain('float forcaTronco = clamp((uWindForce - 0.35) / 1.2, 0.0, 1.0) * 0.85;');
  });
});

describe('L13 — medida e porte', () => {
  it('a medida de cada forma é a das malhas (±15%)', () => {
    const medidas: Record<string, [number, number][]> = { taboa: [], samambaia: [], sub_bosque: [] };
    for (const mb of Object.values(malhasDaBeira())) medidas.taboa.push(medida((mb as { v: number[] }).v));
    const estilo = (floraEstilo as unknown as { meshes: Record<string, { v: number[] }> }).meshes;
    const antigo = (floraJson as unknown as { meshes: Record<string, { v: number[] }> }).meshes;
    for (const [k, mm] of Object.entries(estilo)) if (k.startsWith('Samambaias_')) medidas.samambaia.push(medida(mm.v));
    for (const [k, mm] of Object.entries(antigo)) if (k.startsWith('Sub_bosque_')) medidas.sub_bosque.push(medida(mm.v));
    for (const [nome, lista] of Object.entries(medidas)) {
      expect(lista.length, nome).toBeGreaterThan(0);
      const forma = FORMAS_FLORA[nome as keyof typeof FORMAS_FLORA];
      for (const [h, r] of lista) {
        expect(h / forma.altura, nome).toBeGreaterThan(0.85);
        expect(h / forma.altura, nome).toBeLessThan(1.15);
        expect(r / forma.raio, nome).toBeGreaterThan(0.85);
        expect(r / forma.raio, nome).toBeLessThan(1.15);
      }
    }
  });

  it('o pé fica preso e a ponta (alto da taboa, beira da fronde) solta', () => {
    const { taboa, samambaia } = FORMAS_FLORA;
    expect(pesoDoVertice(taboa, 0, 0, 0)).toBe(0);
    expect(pesoDoVertice(taboa, 0, 0.2, 0)).toBeLessThan(0.05);
    expect(pesoDoVertice(taboa, 0.05, 1.65, 0)).toBe(1);
    // A fronde deitada abre pela distância ao centro, não pela altura.
    expect(pesoDoVertice(samambaia, 1.2, 0.15, 0)).toBeGreaterThan(0.9);
    expect(pesoDoVertice(samambaia, 0.1, 0.1, 0)).toBeLessThan(0.1);
  });

  it('vento por porte: brisa pouco, tempestade até o teto; a taboa é firme como o junco', () => {
    const pico = (p: (typeof PORTES)[keyof typeof PORTES], h: number, f: number): number => {
      let m = 0;
      const sopro = picoDaResposta(h);
      for (let t = 0; t < 20; t += 0.1) for (let ao = 0; ao < 30; ao += 3) m = Math.max(m, Math.abs(balancoDaPonta(p, h, f, t, ao, ao * 0.7, 0, sopro)));
      return m;
    };
    for (const nome of ['taboa', 'samambaia', 'sub_bosque'] as const) {
      const h = FORMAS_FLORA[nome].altura;
      const brisa = pico(PORTES[nome], h, 0.2);
      const tempestade = pico(PORTES[nome], h, 2.3);
      expect(brisa, nome).toBeGreaterThan(0.005);
      // V2: a brisa se vê (era < 0,1 u), mas fica longe do teto da tempestade.
      // V2b: medida dentro de um sopro de brisa (fora dele, quase parada).
      expect(brisa, nome).toBeLessThan(0.25);
      expect(tempestade, nome).toBeGreaterThan(1.5 * brisa);
      expect(tempestade, nome).toBeLessThanOrEqual(PORTES[nome].teto + 1e-9);
    }
    expect(PORTES.taboa.flexivel).toBeLessThanOrEqual(PORTES.junco.flexivel);
    expect(PORTES.sub_bosque.flexivel).toBeGreaterThan(PORTES.arbusto.flexivel);
  });

  it('a passada abre a ponta da taboa ao lado e volta em ~1 s, sem trilho', () => {
    const p = new Passagem();
    // O animal passou por x de 0 a 2,1 (z 0) a 2 u/s.
    p.atualizar(10, 0, 0, true);
    for (let x = 0.3; x <= 2.11; x += 0.3) p.atualizar(10 + x / 2, x, 0, true);
    const abre = FORMAS_FLORA.taboa.abre;
    // Logo depois: a folha a 0,3 u do animal abre para fora (+z)...
    const [, ez] = p.empurraoEm(1.9, 0.3);
    expect(ez * abre).toBeGreaterThan(0.1);
    // ...e a de 1 s atrás já voltou (o balanço curto, bem menor).
    expect(Math.abs(p.empurraoEm(0.1, 0.3)[1] * abre)).toBeLessThan(0.03);
    // Longe não mexe.
    expect(Math.hypot(...p.empurraoEm(1.9, 1.2))).toBe(0);
    // Passada a vida, nada sobra.
    p.atualizar(13, 2, 0, false);
    expect(Math.hypot(...p.empurraoEm(1, 0.3))).toBe(0);
  });
});
