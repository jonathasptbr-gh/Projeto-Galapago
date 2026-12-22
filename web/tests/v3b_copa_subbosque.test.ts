/**
 * V3b (operador, 2026-12-14): (2b) a planta do sub-bosque abre na passagem em
 * hastes rígidas que tombam pela base, como a samambaia do L15; (3) as copas,
 * os troncos e os frutos leem os sopros de brisa e o vento forte em ondas
 * pela lei da altura do V2c, mais rígidos que a vegetação fina, e a copa
 * continua de pé. Regras puras em várias sementes, janelas e instantes.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import camera3dJson from '../../dados/camera3d.json';
import folhagemJson from '../../dados/folhagem.json';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import { comFrondes, criarMateriaisFlora } from '../src/flora_detalhada';
import { FORMAS_FLORA, atributoFronde, criarUniformesPassagem } from '../src/flora_vento';
import { criarMaterialFruto } from '../src/frutos_view';
import { GLSL_FRONDE } from '../src/sim/fronde';
import { GLSL_PASSAGEM, Passagem, PASSAGEM_RAIO_BAIXA, PASSAGEM_VIDA, contatoBaixo, molaBaixa } from '../src/sim/passagem';
import { GLSL_TRILHA_BAIXA, RIGIDEZ_BAIXA, aberturaBaixa, empurraoBaixo, pontaDaTrilha } from '../src/sim/trilha_baixa';
import { BRISA_CAUDA, BRISA_DURACAO, BRISAS_MAX } from '../src/sim/brisas';
import { envelopeDoSopro, leiDaAltura, respostaBrisaEm } from '../src/sim/resposta_altura';
import { CampoVentoArvores } from '../src/sim/vento_arvores';
import { RAJADAS_MAX, partesDoVento } from '../src/sim/vento_porte';
import {
  ALTURA_COPA,
  COPA_TETO,
  RIGIDEZ_LENHOSA,
  ondaDaCopa,
} from '../src/sim/vento_copa';
import floraJson from '../public/data/flora.json';
// @ts-expect-error — módulo da oficina em JS puro
import { SUB_BOSQUE_HASTES, SUB_BOSQUE_PIVO, hastesDoSubBosque, sub_bosque } from '../../tools/flora/geometry.mjs';

interface MalhaF { v: number[]; c: string[]; tri: number; fr: number[]; frondes: number[][]; pivo: number[] }
const antigo = floraJson.meshes as unknown as Record<string, MalhaF>;
const NOMES = ['Sub_bosque_0', 'Sub_bosque_1', 'Sub_bosque_2'];
/** Metade da largura do lobo medida no jogo (~0,27 u): a régua da abertura da grama baixa. */
const ANIMAL_MEIA_LARGURA = 0.135;

type V3 = [number, number, number];
const vert = (m: MalhaF, i: number): V3 => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];

describe('V3b (2b) — a planta do sub-bosque em hastes', () => {
  it('é a malha do sub-bosque (~1,05 × 0,68 u) e cada uma tem 7 hastes de pé com pivô no pé', () => {
    for (const nome of NOMES) {
      const m = antigo[nome];
      expect(comFrondes(nome)).toBe(true);
      expect(m.tri).toBe(119);
      expect(m.fr.length).toBe(m.tri);
      expect(m.frondes.length).toBe(SUB_BOSQUE_HASTES);
      expect(m.pivo).toEqual(SUB_BOSQUE_PIVO);
      // O pack é a regra aplicada à geometria (que não muda).
      expect(hastesDoSubBosque({ v: m.v, c: m.c, tri: m.tri })).toEqual(m);
      for (const [x, y, z] of m.frondes) {
        // De pé: o centro do grupo sobe mais do que se afasta do pé.
        expect(y).toBeGreaterThan(Math.hypot(x, z));
      }
      // O primeiro triângulo de cada haste sai do pé (o ramo começa na origem).
      const porHaste = m.tri / SUB_BOSQUE_HASTES;
      for (let g = 0; g < SUB_BOSQUE_HASTES; g++) {
        const t = g * porHaste;
        const menor = Math.min(...[0, 1, 2].map((k) => Math.hypot(...vert(m, t * 3 + k))));
        expect(menor, `${nome} haste ${g}`).toBeLessThan(0.02);
      }
    }
    expect(FORMAS_FLORA.sub_bosque).toMatchObject({ frondes: true, dePe: true });
  });

  it('o gerador também dá os grupos (várias sementes)', () => {
    for (const seed of [1, 42, 20261126, 987654]) {
      const m = sub_bosque(seed) as MalhaF;
      expect(m.fr.length).toBe(m.tri);
      expect(new Set(m.fr).size).toBe(SUB_BOSQUE_HASTES);
      expect(m.frondes.length).toBe(SUB_BOSQUE_HASTES);
    }
  });

  it('o atributo aFronde leva o centro da haste e o pivô', () => {
    const m = antigo.Sub_bosque_1;
    const a = atributoFronde(m);
    for (const i of [0, 50, 200, 356]) {
      const g = m.fr[Math.floor(i / 3)];
      expect([a.getX(i), a.getY(i), a.getZ(i), a.getW(i)].map((x) => Math.round(x * 1000) / 1000)).toEqual([...m.frondes[g], 0]);
    }
  });



  it('o shader gerado tomba a haste (up × Σp) e o sub-bosque usa o giro de pé', () => {
    expect(GLSL_FRONDE).toContain('vec3 frondeGiroDePe(vec4 fronde, vec3 base, mat3 rot)');
    expect(GLSL_FRONDE).toContain('vec3 w = vec3(soma.y, 0.0, -soma.x) * 0.600;');
    const m = criarMateriaisFlora({
      wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.3 } },
      folhagem: criarFolhagem(folhagemJson),
      oclusao: criarOclusao(camera3dJson),
      chao: {} as ChaoUniforms,
      passagem: criarUniformesPassagem(),
    });
    const sh = { vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
    m.subBosque.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
    expect(sh.vertexShader).toContain('attribute vec4 aFronde;');
    expect(sh.vertexShader).toContain('girarFronde(transformed, aFronde, frondeGiroDePe(aFronde, plantaBaseMundo, plantaRot), plantaRot)');
  });
});

/** Um sopro de força 1 centrado em (x, z), `s` s depois de começar. */
function sopro(x: number, z: number, s: number): Float32Array {
  const b = new Float32Array(BRISAS_MAX * 4);
  b.set([x, z, 1, s]);
  return b;
}
/** A resposta ao longo do sopro inteiro (passo de 10 ms). */
function curva(h: number, r: number): number[] {
  const out: number[] = [];
  for (let s = 0; s < BRISA_DURACAO + BRISA_CAUDA; s += 0.01) out.push(respostaBrisaEm(sopro(3, 4, s), 3, 4, h, r));
  return out;
}
/** Medido: o último instante (s) em que a oscilação (a resposta menos a parte deitada) passa de 10% do próprio pico. */
function assenta(h: number, r: number): number {
  const lei = leiDaAltura(h, r);
  const osc = curva(h, r).map((x, i) => x - lei.amplitude * lei.deita * envelopeDoSopro(i * 0.01));
  const pico = Math.max(...osc.map(Math.abs));
  let ultimo = 0;
  osc.forEach((x, i) => { if (Math.abs(x) > 0.1 * pico) ultimo = i * 0.01; });
  return ultimo;
}

describe('V3b (3) — copas na lei da altura, rígidas', () => {
  it('a rigidez é contínua: amplitude, τ e período caem juntos de 0 a 1', () => {
    for (const h of [3, 6, 9]) {
      let antes = leiDaAltura(h, 0);
      for (let r = 0.1; r <= 1.0001; r += 0.1) {
        const l = leiDaAltura(h, r);
        expect(l.amplitude).toBeLessThan(antes.amplitude);
        expect(l.tau).toBeLessThan(antes.tau);
        expect(l.periodo).toBeLessThan(antes.periodo);
        expect(antes.amplitude - l.amplitude).toBeLessThan(0.2);
        antes = l;
      }
      expect(leiDaAltura(h, 0)).toEqual(leiDaAltura(h));
    }
  });

  it('a copa responde menos e assenta mais rápido que a planta fina da mesma altura', () => {
    for (const h of [2, 4, ALTURA_COPA, 9]) {
      const fina = curva(h, 0), copa = curva(h, RIGIDEZ_LENHOSA);
      const pf = Math.max(...fina.map(Math.abs)), pc = Math.max(...copa.map(Math.abs));
      expect(pc, `h ${h}`).toBeLessThan(0.5 * pf);
      expect(assenta(h, RIGIDEZ_LENHOSA), `h ${h}`).toBeLessThan(0.75 * assenta(h, 0));
    }
  });

  it('a brisa na copa (pelo campo das árvores): zero fora do sopro, no teto, e varia com o lugar', () => {
    const RAJ = new Float32Array(RAJADAS_MAX * 4);
    /** O pico do tronco no campo em (x, z) ao longo de um sopro de brisa centrado em (bx, bz). */
    const picoNoCampo = (x: number, z: number, bx: number, bz: number, comSopro = true): number => {
      const c = new CampoVentoArvores();
      let pico = 0;
      for (let s = 0; s < BRISA_DURACAO + BRISA_CAUDA; s += 1 / 30) {
        c.passo(1 / 30, {
          fundo: 0.2, dir: { x: 1, z: 0 }, tempo: s, rajadas: RAJ,
          brisas: comSopro ? sopro(bx, bz, s) : new Float32Array(BRISAS_MAX * 4),
          sopro: new Float32Array(8), batida: null, centro: { x, z },
        });
        const a = c.amostra(x, z);
        const t = Math.hypot(a.tronco.x, a.tronco.z);
        expect(t).toBeLessThanOrEqual(COPA_TETO);
        pico = Math.max(pico, t);
      }
      return pico;
    };
    for (const [x, z] of [[0, 0], [153, 206], [-4000, 812]]) {
      expect(picoNoCampo(x, z, x, z, false)).toBe(0);
      const pico = picoNoCampo(x, z, x, z);
      // Anda de verdade, mas pouco.
      expect(pico).toBeGreaterThan(0.01);
      expect(pico).toBeLessThan(COPA_TETO);
      // Fora do disco do sopro, nada.
      expect(picoNoCampo(x + 8, z, x, z)).toBe(0);
    }
  });

  it('no dia limpo o vaivém é o de antes; no vento forte segue as ondas, sem uníssono', () => {
    for (const t of [0, 3.3, 41.7]) {
      for (const [x, z] of [[0, 0], [153, 206]]) {
        expect(ondaDaCopa(x, z, x, z, t, partesDoVento(0.5).forte)).toBeCloseTo(0.75 + 0.25 * Math.sin(t + x * 0.45 + z * 0.33), 9);
      }
    }
    // Tempestade: árvores ao longo do rumo do vento em instantes diferentes não andam juntas.
    const serie = (ao: number): number[] => Array.from({ length: 400 }, (_, i) => ondaDaCopa(0, 0, ao, 0, i * 0.05, 1));
    const corr = (a: number[], b: number[]): number => {
      const ma = a.reduce((s, x) => s + x, 0) / a.length, mb = b.reduce((s, x) => s + x, 0) / b.length;
      let num = 0, da = 0, db = 0;
      for (let i = 0; i < a.length; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
      return num / Math.sqrt(da * db);
    };
    expect(corr(serie(0), serie(10))).toBeLessThan(0.9);
    for (const v of serie(5)) {
      expect(v).toBeGreaterThanOrEqual(0.5 - 1e-9);
      expect(v).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('B50: o termo da árvore é um só (só da base) e tronco, copa e frutos dobram com ele', () => {
    const wind = { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.3 } };
    const m = criarMateriaisFlora({
      wind,
      folhagem: criarFolhagem(folhagemJson),
      oclusao: criarOclusao(camera3dJson),
      chao: {} as ChaoUniforms,
      passagem: criarUniformesPassagem(),
    }, true);
    const compilar = (mat: THREE.Material) => {
      const sh = { vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
      mat.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
      return sh;
    };
    for (const mat of [m.copa, m.copaSalgueiro, m.copaPerene!]) {
      const sh = compilar(mat);
      const v = sh.vertexShader;
      // B50: o termo por árvore só lê a base e a escala da instância, nunca o vértice.
      expect(v).toContain('vec4 dobraArv = dobraDaArvore(baseCopaMundo, rotCopa);');
      const termo = v.slice(v.indexOf('vec4 dobraDaArvoreK('), v.indexOf('vec3 dobraNoMundo('));
      // B50c (AC14 nº 1): a brisa, as ondas, a rajada e o sopro foram ao campo (sim/vento_arvores); o termo o lê.
      expect(termo).toContain('campoArvores(dBase.xz, dA, dB)');
      expect(termo).not.toMatch(/position|transformed/);
      // Uma declaração só, mesmo com o pêndulo do salgueiro.
      expect(v.split('float ventoPorte(vec2 p, float fase, float ritmo, float altura)').length).toBe(2);
      expect((sh.uniforms as Record<string, unknown>).uBrisas).toBeDefined();
    }
    expect(compilar(m.copaSalgueiro).vertexShader).toContain('attribute vec3 aPendulo;');
    const tronco = compilar(m.cascaArvore).vertexShader;
    expect(tronco).toContain('vec4 dobraArv = dobraDaArvore(baseArvoreMundo, rotBase);');
    expect(tronco).toContain('transformed += dobraNoVertice(position, position.y, dobraArv, rotBase);');
    const fruto = compilar(criarMaterialFruto(wind, criarUniformesPassagem())).vertexShader;
    // B50: o fruto dobra com a árvore dele (a rigidez vem no aBase.w).
    expect(fruto).toContain('dobraDaArvoreK(aBase.xyz, aBase.w)');
  });
});

describe('V3b — grama baixa mais rígida e trilho na largura do animal', () => {
  /** O animal anda em linha reta no eixo x (passo de 0,05 u a 1,2 u/s) e para em x = 0. */
  function andando(z0: number): Passagem {
    const p = new Passagem();
    let t = 0;
    for (let x = -3; x <= 0 + 1e-9; x += 0.05) { p.atualizar(t, x, z0, true); t += 0.05 / 1.2; }
    return p;
  }
  /** A meia-largura (u) em que o empurrão cai abaixo de `frac` do máximo, de través, atrás do animal. */
  function meiaLargura(emp: (x: number, z: number) => [number, number], x: number, z0: number, frac: number): number {
    let max = 0;
    const perfil: [number, number][] = [];
    for (let d = 0.01; d <= 1; d += 0.005) {
      const m = Math.hypot(...emp(x, z0 + d));
      perfil.push([d, m]);
      max = Math.max(max, m);
    }
    let ultimo = 0;
    if (max < 1e-6) return 0; // a mola já fechou (nada aberto nesse ponto)
    for (const [d, m] of perfil) if (m >= frac * max) ultimo = d;
    return ultimo;
  }

  it('o caminho aberto tem a largura do animal (várias janelas e pontos da passada); a alta segue larga', () => {
    for (const z0 of [0, 206.3, -2960.7]) {
      const p = andando(z0);
      for (const x of [-0.2, -0.45, -0.8]) {
        const baixa = meiaLargura((a, b) => p.empurraoBaixoEm(a, b), x, z0, 0.5);
        const toca = meiaLargura((a, b) => p.empurraoBaixoEm(a, b), x, z0, 0.02);
        const alta = meiaLargura((a, b) => p.empurraoEm(a, b), x, z0, 0.5);
        // Metade da abertura dentro de ~1,3× a meia-largura do corpo; nada além de 2×.
        expect(baixa, `x ${x}`).toBeLessThanOrEqual(1.3 * ANIMAL_MEIA_LARGURA);
        expect(toca, `x ${x}`).toBeLessThanOrEqual(2 * ANIMAL_MEIA_LARGURA);
        expect(alta).toBeGreaterThan(2 * baixa);
      }
    }
  });

  it('rígida: a baixa nunca volta para o lado do animal (sem o balancinho) e abre menos que a pegada', () => {
    for (let a = 0; a < PASSAGEM_VIDA + 0.2; a += 0.01) {
      expect(molaBaixa(a)).toBeGreaterThanOrEqual(0);
      expect(molaBaixa(a)).toBeLessThanOrEqual(1);
    }
    const p = andando(0);
    for (let t = 0; t < 2.5; t += 0.05) {
      p.atualizar(1e3 + t, 0, 0, true);
      for (const d of [0.05, 0.12, 0.2]) {
        const [, ez] = p.empurraoBaixoEm(-0.5, d);
        expect(ez).toBeGreaterThanOrEqual(-1e-9);
      }
    }
    for (const h of [0.15, 0.3, 0.45]) {
      expect(Math.hypot(...empurraoBaixo([1, 0], [0, 1], 0, h))).toBeCloseTo(RIGIDEZ_BAIXA * aberturaBaixa(h), 9);
      expect(RIGIDEZ_BAIXA * aberturaBaixa(h)).toBeLessThan(pontaDaTrilha(1, h));
    }
    expect(contatoBaixo(PASSAGEM_RAIO_BAIXA[1])).toBe(0);
  });

  it('o tempo aberto é o de hoje: depois da mola, quem segura é a pegada, igual', () => {
    for (const h of [0.2, 0.35]) for (const a of [0.05, 0.3, 0.8]) {
      expect(Math.hypot(...empurraoBaixo([0, 0], [0, 1], a, h))).toBeCloseTo(pontaDaTrilha(a, h), 12);
    }
  });

  it('o shader da grama lê a passada baixa no mesmo laço', () => {
    expect(GLSL_PASSAGEM).toContain('vec2 passagemEm(vec2 q, out vec2 baixa)');
    expect(GLSL_PASSAGEM).toContain(`smoothstep(${PASSAGEM_RAIO_BAIXA[0].toFixed(3)}, ${PASSAGEM_RAIO_BAIXA[1].toFixed(3)}, r)) * max(volta, 0.0)`);
    expect(GLSL_TRILHA_BAIXA).toContain(`* ${RIGIDEZ_BAIXA.toFixed(3)};`);
  });
});
