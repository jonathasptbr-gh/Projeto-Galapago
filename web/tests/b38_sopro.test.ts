import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { criarSistemaGrama } from '../src/grama_view';
import { criarUniformesPassagem, makePlantaMaterial } from '../src/flora_vento';
import { criarMaterialFruto } from '../src/frutos_view';
import { aplicarPendulo } from '../src/pendulo_view';
import { makeBarkMaterial, makeLeafMaterial } from '../src/world';
import { GLSL_VENTO_PORTE } from '../src/sim/vento_porte';
import {
  GLSL_SOPRO, SOPRO_ALCANCE, SOPRO_PONTA_TETO, SOPRO_VELOCIDADE, SOPRO_VIDA,
  dadosDoSopro, soproEm, soproNaCopa, soproNaPonta,
} from '../src/sim/sopro';
import { proximoSopro, rotuloSopro, soproInicial } from '../src/testes_versao';

// B38 — o vento do bote não movia nada: as fontes do bote só entravam no campo
// da CPU (Vento.vetor); os materiais da grama, da flora e das copas leem as
// bandas, as brisas e a força de fundo. Agora o bote solta um SOPRO local
// (sim/sopro) que chega a todos esses materiais por um uniforme (`uSopro`).

const FORCA = 2.2; // PULO_VENTO.forca no main
const A = { x: 10, y: 10 };
const B = { x: 13, y: 10 }; // o bote: 3 m para leste

function sopro(idade: number, forca = FORCA): Float32Array {
  const d = new Float32Array(8);
  dadosDoSopro(d, A, B, idade, forca);
  return d;
}

describe('B38 — o sopro do bote (lógica pura)', () => {
  it('sem sopro (força 0, idade além da vida, números inválidos) nada empurra', () => {
    expect(soproEm(sopro(0.2, 0), 11, 11)).toEqual({ x: 0, z: 0 });
    expect(soproEm(sopro(SOPRO_VIDA + 0.1), 11, 11)).toEqual({ x: 0, z: 0 });
    const d = new Float32Array(8);
    dadosDoSopro(d, { x: NaN, y: 0 }, B, 0.2, FORCA);
    expect(d[5]).toBe(0);
  });

  it('empurra PARA FORA da linha do bote, dos dois lados e na ponta', () => {
    const t = 1 / SOPRO_VELOCIDADE; // a crista a 1 m da linha
    const norte = soproEm(sopro(t), 11.5, 9);
    const sul = soproEm(sopro(t), 11.5, 11);
    const ponta = soproEm(sopro(t), 14, 10);
    expect(norte.z).toBeLessThan(-0.5);
    expect(sul.z).toBeGreaterThan(0.5);
    expect(ponta.x).toBeGreaterThan(0.5);
    expect(Math.abs(norte.x)).toBeLessThan(1e-6);
  });

  it('é uma ONDA que corre para fora: perto primeiro, longe depois, e some em ~1,7 s', () => {
    const forte = (t: number, r: number): number => {
      const s = soproEm(sopro(t), 11.5, 10 + r);
      return Math.hypot(s.x, s.z);
    };
    expect(forte(0.3, 1)).toBeGreaterThan(forte(0.3, 3.5) * 3);
    expect(forte(3.5 / SOPRO_VELOCIDADE, 3.5)).toBeGreaterThan(forte(0.3, 3.5) * 3);
    // atrás da crista, o balanço de volta (empurrão para dentro)
    expect(soproEm(sopro(2.5 / SOPRO_VELOCIDADE), 11.5, 11.2).z).toBeLessThan(0);
    expect(forte(SOPRO_VIDA * 0.99, SOPRO_VIDA * 0.99 * SOPRO_VELOCIDADE)).toBeLessThan(0.05);
    expect(forte(0.5, SOPRO_ALCANCE + 0.1)).toBe(0);
  });

  it('FORTE: na crista a grama deita (≥ metade da altura) e a copa anda ≥ 0,4 u', () => {
    const t = 1 / SOPRO_VELOCIDADE;
    const h = 0.5;
    const p = soproNaPonta(sopro(t), 11.5, 11, h);
    expect(Math.hypot(p.x, p.z)).toBeGreaterThanOrEqual(0.5 * h);
    expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(SOPRO_PONTA_TETO * h + 1e-9);
    // B41: a copa é elástica (sobe depois da crista); o PICO dela segue ≥ 0,4 u.
    let pico = 0;
    for (let s = t; s < t + 1.5; s += 0.02) {
      const c = soproNaCopa(sopro(s), 11.5, 11);
      pico = Math.max(pico, Math.hypot(c.x, c.z));
    }
    expect(pico).toBeGreaterThanOrEqual(0.4);
  });

  it('linha degenerada (bote parado no lugar) vira um ponto, sem NaN', () => {
    const d = new Float32Array(8);
    dadosDoSopro(d, A, A, 0.3, FORCA);
    const s = soproEm(d, 11, 10);
    expect(Number.isFinite(s.x) && Number.isFinite(s.z)).toBe(true);
    expect(s.x).toBeGreaterThan(0);
    expect(soproEm(d, A.x, A.y)).toEqual({ x: 0, z: 0 });
  });

  it('o GLSL usa os mesmos números e vai dentro do vento por porte', () => {
    expect(GLSL_SOPRO).toContain(SOPRO_VELOCIDADE.toFixed(4));
    expect(GLSL_SOPRO).toContain(SOPRO_VIDA.toFixed(4));
    expect(GLSL_VENTO_PORTE).toContain('uniform vec4 uSopro[2];');
    expect(GLSL_VENTO_PORTE.split('vec2 soproEm(vec2 p)').length - 1).toBe(1);
  });
});

interface ShaderFalso {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}
const compilar = (mat: THREE.Material, vs = THREE.ShaderLib.lambert.vertexShader): ShaderFalso => {
  const sh: ShaderFalso = { uniforms: {}, vertexShader: vs, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  mat.onBeforeCompile(sh as never, null as never);
  return sh;
};

describe('B38 — a rajada do bote CHEGA aos materiais de vento', () => {
  const wind = { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.5 } };

  it('grama: cerda, cartão, beira (junco, ciperácea, arbusto) e flor somam o sopro, com o uniforme da grama', () => {
    const sistema = criarSistemaGrama({}, {});
    const lote = {
      tufos: 1, cartoes: 1, flores: 1, beira: 1,
      matrizesTufos: new Float32Array(16), matrizesCartoes: new Float32Array(16), matrizesFlores: new Float32Array(16),
      matrizesBeira: new Float32Array(16), tonsBeira: new Float32Array(3),
      baldes: { colunas: 1, lado: 16, yMin: [0], yMax: [0],
        cortesTufos: Uint32Array.of(0, 1), cortesCartoes: Uint32Array.of(0, 1), cortesFlores: Uint32Array.of(0, 1), cortesBeira: Uint32Array.of(0, 1) },
    };
    const m = sistema.malhas(lote as never, [0, 0]);
    const camadas = { cerda: m.camadas.tufos, cartao: m.camadas.cartoes, beira: m.camadas.beira, flor: m.camadas.flores };
    for (const [nome, camada] of Object.entries(camadas)) {
      const sh = compilar(camada[0].material as THREE.Material);
      expect(sh.vertexShader, nome).toMatch(/soproPonta\(\w+\.?\w*, \w+\)/);
      expect(sh.uniforms.uSopro, nome).toBe(sistema.uniforms.uSopro);
    }
  });

  it('flora (taboa, samambaia, sub-bosque), copas, troncos, frutos e cortinas usam o MESMO uniforme', () => {
    const passagem = criarUniformesPassagem();
    const planta = compilar(makePlantaMaterial(wind, passagem, 'taboa' as never));
    expect(planta.vertexShader).toContain('soproPonta(plantaBaseMundo.xz, plantaAltura)');
    expect(planta.uniforms.uSopro).toBe(passagem.uSopro);

    const copa = makeLeafMaterial(wind, 0.3, 9, true, passagem);
    const shCopa = compilar(copa);
    expect(shCopa.vertexShader).toContain('vec2 dSopro = soproCopa(dBase.xz);');
    expect(shCopa.vertexShader).toContain('transformed += dobraCopa;');
    expect(shCopa.uniforms.uSopro).toBe(passagem.uSopro);

    const tronco = compilar(makeBarkMaterial(wind, passagem));
    expect(tronco.vertexShader).toContain('dobraDaArvore(baseArvoreMundo, rotBase)');
    expect(tronco.uniforms.uSopro).toBe(passagem.uSopro);

    const fruto = compilar(criarMaterialFruto(wind, passagem));
    expect(fruto.vertexShader).toContain('dobraDaArvoreK(aBase.xyz, aBase.w)');
    expect(fruto.uniforms.uSopro).toBe(passagem.uSopro);

    const salgueiro = makeLeafMaterial(wind, 0.3, 9, true, passagem);
    aplicarPendulo(salgueiro, wind, passagem);
    const shS = compilar(salgueiro);
    expect(shS.uniforms.uSopro).toBe(passagem.uSopro);
    expect(shS.vertexShader).toContain('transformed += dobraCopa;');
  });
});

describe('B38 — o botão de comparação (TESTES DA VERSÃO)', () => {
  it('SOPRO DO BOTE: 1× → 2× → DESLIGADO → 1×; URL vence o guardado', () => {
    expect(proximoSopro(1)).toBe(2);
    expect(proximoSopro(2)).toBe(0);
    expect(proximoSopro(0)).toBe(1);
    expect(proximoSopro(7)).toBe(1);
    expect(rotuloSopro(0)).toBe('SOPRO DO BOTE: DESLIGADO');
    expect(rotuloSopro(2)).toBe('SOPRO DO BOTE: 2×');
    expect(soproInicial('?soproBote=0', '2')).toBe(0);
    expect(soproInicial('', '2')).toBe(2);
    expect(soproInicial('', 'x')).toBe(1);
  });
});
