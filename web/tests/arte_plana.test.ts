import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import estiloJson from '../../dados/estilo.json';
import { LUZ_DA_PEDRA, LUZ_DA_ROCHA, LUZ_DO_LOBO, artePlana, comLuzPlana, criarChaveDeMaterial } from '../src/arte_plana';
import { criarSistemaPedras } from '../src/chao_pedras_view';
import { criarEstiloCriatura } from '../src/criatura_estilo';
import { lerEstilo } from '../src/estilo';
import { criarRochaDaMontanha } from '../src/flora_detalhada';
import { Glsl, trecho } from './apoio/glsl';
import { compilar } from './apoio/shader';

/** O programa que a GPU recebe com a chave ligada ou desligada. */
function ramo(fonte: string, plana: boolean): string {
  const pilha: (boolean | null)[] = [];
  return fonte.split('\n').filter((l) => {
    const t = l.trim();
    if (/^#if/.test(t)) {
      pilha.push(t === '#ifdef ARTE_PLANA' ? plana : null);
      if (t === '#ifdef ARTE_PLANA') return false;
    } else if (/^#else/.test(t) && pilha.at(-1) !== null) {
      pilha[pilha.length - 1] = !pilha.at(-1);
      return false;
    } else if (/^#endif/.test(t) && pilha.pop() !== null) return false;
    return !pilha.includes(false);
  }).join('\n');
}
const chao = () => ({ tSplat: { value: null }, tDetalhe: { value: null }, uChaoOrigem: { value: new THREE.Vector2() }, uChaoTam: { value: new THREE.Vector2(1, 1) } });
const rocha = (): THREE.Material => criarRochaDaMontanha(chao() as never);

describe('a chave', () => {
  it('liga e desliga o define, pede programa só quando muda, avisa quem pediu, e quem nasce depois já vem certo', () => {
    const chave = criarChaveDeMaterial('TESTE'), a = new THREE.MeshLambertMaterial(), avisos: boolean[] = [], v = a.version;
    chave.com(a, (l) => avisos.push(l));
    chave.definir(false);
    expect(a.version).toBe(v);
    chave.definir(true);
    chave.definir(true);
    const b = new THREE.MeshLambertMaterial();
    chave.com(b);
    expect([a.version - v, avisos, a.defines, b.defines]).toEqual([1, [true], { TESTE: '' }, { TESTE: '' }]);
    chave.definir(false);
    expect([a.version - v, avisos, a.defines, b.defines]).toEqual([2, [true, false], {}, {}]);
  });

  it('no NATURAL a rocha não leva nada da luz plana, e no ARTÍSTICO não lê a textura do grão', () => {
    const f = compilar(rocha()).fragmentShader, natural = ramo(f, false), plana = ramo(f, true);
    expect(natural).not.toMatch(/plana/i);
    expect(natural).toContain('texture2D(tRocha');
    expect(plana).toContain('RE_Direct_Plana');
    expect(plana).not.toContain('texture2D(tRocha');
    expect(plana).not.toContain('texture2D(tDetalhe');
  });
});

it('o cascalho: menos cartões, maiores, e cada pedra de uma cor só; no NATURAL, nada disso', () => {
  const s = criarSistemaPedras(chao() as never), mats = new Set<THREE.Material>();
  s.aquecer().grupo.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m?.name === 'chao-pedra-cartao') mats.add(m); });
  const sh = compilar([...mats][0]), marca = 'pdPonto *= fract(vPedra.y * 17.3)';
  expect([ramo(sh.vertexShader, false).includes(marca), ramo(sh.fragmentShader, false).includes('pdTexel.b =')]).toEqual([false, false]);
  const linha = (t: string, de: string): string => trecho(t, de, ';') + ';';
  const escala = new Glsl(`float escala(vec3 vPedra) { vec3 pdPonto = vec3(1.0); ${linha(ramo(sh.vertexShader, true), marca)} return pdPonto.x; }`).funcao('escala') as unknown as (p: number[]) => number;
  const e = Array.from({ length: 2000 }, (_, i) => escala([0, (i * 0.618034) % 1, 0])), ficam = e.filter((x) => x > 0);
  expect(ficam.length / e.length).toBeGreaterThan(0.3);
  expect(ficam.length / e.length).toBeLessThan(0.5);
  expect(Math.min(...ficam)).toBeGreaterThan(1.2);
  const tom = new Glsl(`float tom(float b) { vec4 pdTexel = vec4(b); ${linha(ramo(sh.fragmentShader, true), 'pdTexel.b =')} return pdTexel.b; }`).funcao('tom') as unknown as (b: number) => number;
  expect(new Set(Array.from({ length: 101 }, (_, i) => tom(i / 100))).size).toBe(2);
});

describe('a luz em dois tons', () => {
  /** Quanto do sol chega à face, com o cosseno e a sombra do mapa dados. */
  const solEm = (tons: typeof LUZ_DA_ROCHA) => {
    const m = new THREE.MeshLambertMaterial();
    comLuzPlana(m, tons);
    const f = ramo(compilar(m).fragmentShader, true);
    return new Glsl(`float sol(float cosseno, float planaSol) {
  ${trecho(f, 'float tom = mix(', 'r.directDiffuse +=').replace('dot(n, luz.direction)', 'cosseno')}
  return min(tom, planaSol) / planaSol * planaSol;
}`).funcao('sol') as unknown as (c: number, s: number) => number;
  };

  it.each([['rocha', LUZ_DA_ROCHA], ['pedra', LUZ_DA_PEDRA], ['lobo', LUZ_DO_LOBO]])('%s: só dois tons, com a passagem estreita', (_, tons) => {
    const sol = solEm(tons), n = 400;
    const passos = Array.from({ length: n + 1 }, (_x, i) => sol(-1 + (2 * i) / n, 1));
    expect(passos[0]).toBeCloseTo(tons.escuro, 5);
    expect(passos[n]).toBeCloseTo(1, 5);
    expect(passos.filter((x) => x > tons.escuro + 0.01 && x < 0.99).length / n).toBeLessThan(0.1);
  });

  it('a face de costas para o sol não escurece de novo com a sombra do mapa; a de frente, sim', () => {
    const sol = solEm(LUZ_DA_ROCHA);
    expect(sol(-0.5, 0.4)).toBeCloseTo(sol(-0.5, 1), 5);
    expect(sol(0.9, 0.4)).toBeCloseTo(0.4, 5);
  });
});

it('o lobo na neve: mais escuro no ARTÍSTICO que no NATURAL, longe da cor da neve, e o Natural é o de antes', () => {
  const e = lerEstilo(estiloJson), raiz = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ name: 'Main' });
  raiz.add(new THREE.Mesh(new THREE.BoxGeometry(), mat));
  const pelo = criarEstiloCriatura(raiz, e.criatura, e.artistico.loboNeve), cor = compilar(mat, THREE.ShaderLib.standard).uniforms.uCriaturaClaro.value as THREE.Color;
  const claro = (): number => 0.2126 * cor.r + 0.7152 * cor.g + 0.0722 * cor.b;
  try {
    pelo(1, 0);
    expect(`#${cor.getHexString()}`).toBe(e.criatura.claroNeve);
    const natural = claro();
    artePlana.definir(true);
    pelo(1, 0);
    expect(claro()).toBeLessThan(0.4 * natural);
    pelo(0, 0);
    expect(`#${cor.getHexString()}`).toBe(e.criatura.claro);
  } finally {
    artePlana.definir(false);
  }
});
