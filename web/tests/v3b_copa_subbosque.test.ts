/**
 * V3b (operador, 2026-12-14): (2b) a planta do sub-bosque abre na passagem em
 * hastes rígidas que tombam pela base, como a samambaia do L15; (3) as copas,
 * os troncos e os frutos leem os sopros de brisa e o vento forte em ondas
 * pela lei da altura do V2c, mais rígidos que a vegetação fina, e a copa
 * continua de pé. Regras puras em várias sementes, janelas e instantes.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import camera3dJson from '../src/data/camera3d.json';
import folhagemJson from '../src/data/folhagem.json';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import { comFrondes, criarMateriaisFlora } from '../src/flora_detalhada';
import { FORMAS_FLORA, atributoFronde, criarUniformesPassagem } from '../src/flora_vento';
import { criarMaterialFruto } from '../src/frutos_view';
import { FRONDE_GIRO, GLSL_FRONDE, giroDaFronde, verticeDaFronde, type InstanciaFronde, type V3 } from '../src/sim/fronde';
import { ANIMAL_MEIA_LARGURA, GLSL_PASSAGEM, Passagem, PASSAGEM_RAIO_BAIXA, PASSAGEM_VIDA, contatoBaixo, molaBaixa } from '../src/sim/passagem';
import { GLSL_TRILHA_BAIXA, RIGIDEZ_BAIXA, aberturaBaixa, empurraoBaixo, pontaDaTrilha } from '../src/sim/trilha_baixa';
import { BRISA_CAUDA, BRISA_DURACAO, BRISAS_MAX } from '../src/sim/brisas';
import { GLSL_RESPOSTA_ALTURA, envelopeDoSopro, leiDaAltura, respostaBrisaEm } from '../src/sim/resposta_altura';
import {
  ALTURA_COPA,
  COPA_TETO,
  GLSL_VENTO_COPA,
  RIGIDEZ_LENHOSA,
  TRONCO_ENCAIXE,
  brisaNaCopa,
  ondaDaCopa,
  pesoNoTronco,
} from '../src/sim/vento_copa';
import floraJson from '../public/data/flora.json';
// @ts-expect-error — módulo da oficina em JS puro
import { SUB_BOSQUE_HASTES, SUB_BOSQUE_PIVO, hastesDoSubBosque, sub_bosque } from '../../tools/flora/geometry.mjs';

interface MalhaF { v: number[]; c: string[]; tri: number; fr: number[]; frondes: number[][]; pivo: number[] }
const antigo = floraJson.meshes as unknown as Record<string, MalhaF>;
const NOMES = ['Sub_bosque_0', 'Sub_bosque_1', 'Sub_bosque_2'];

function instancia(x: number, y: number, z: number, giro: number, s: V3): InstanciaFronde {
  const c = Math.cos(giro), sn = Math.sin(giro);
  return { base: [x, y, z], c0: [c * s[0], 0, -sn * s[0]], c1: [0, s[1], 0], c2: [sn * s[2], 0, c * s[2]] };
}
const mundo = (inst: InstanciaFronde, p: V3): V3 => [
  inst.base[0] + inst.c0[0] * p[0] + inst.c1[0] * p[1] + inst.c2[0] * p[2],
  inst.base[1] + inst.c0[1] * p[0] + inst.c1[1] * p[1] + inst.c2[1] * p[2],
  inst.base[2] + inst.c0[2] * p[0] + inst.c1[2] * p[1] + inst.c2[2] * p[2],
];
const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const vert = (m: MalhaF, i: number): V3 => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];

/** Janelas longe da origem, giros e as escalas do plano do sub-bosque (0,55–1,3). */
const INSTANCIAS: InstanciaFronde[] = [
  instancia(157.2, 3.1, 205.6, 0.4, [1.3, 1.3, 1.3]),
  instancia(-812.5, 12.4, 33.9, 2.7, [0.55, 0.55, 0.55]),
  instancia(4021.7, -1.5, -2960.3, -1.9, [0.85, 0.95, 0.85]),
];
function animalEm(x: number, z: number): Passagem {
  const p = new Passagem();
  p.atualizar(10, x, z, true);
  return p;
}
const emp = (p: Passagem) => (x: number, z: number) => p.empurraoEm(x, z);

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

  it('cada haste gira rígida: a distância ao pivô e entre vértices fica (malhas × janelas × animal)', () => {
    for (const nome of NOMES) {
      const m = antigo[nome];
      for (const inst of INSTANCIAS) {
        for (const [ax, az] of [[0.15, 0.05], [-0.3, 0.2], [0, 0], [0.5, -0.4]]) {
          const pa = mundo(inst, [ax, 0, az]);
          const p = animalEm(pa[0], pa[2]);
          for (let g = 0; g < SUB_BOSQUE_HASTES; g++) {
            const w = giroDaFronde(inst, m.frondes[g] as V3, 0, emp(p), true);
            expect(Math.hypot(...w)).toBeLessThanOrEqual(FRONDE_GIRO + 1e-9);
            const idx = m.fr.map((x, t) => (x === g ? t : -1)).filter((t) => t >= 0).flatMap((t) => [t * 3, t * 3 + 1, t * 3 + 2]);
            const pivo = mundo(inst, [0, 0, 0]);
            const antes = idx.map((i) => mundo(inst, vert(m, i)));
            const depois = idx.map((i) => mundo(inst, verticeDaFronde(inst, vert(m, i), w, 0)));
            for (let k = 0; k < idx.length; k += 7) {
              expect(Math.abs(dist(depois[k], pivo) - dist(antes[k], pivo))).toBeLessThan(1e-6);
              const j = (k + 11) % idx.length;
              expect(Math.abs(dist(depois[k], depois[j]) - dist(antes[k], antes[j]))).toBeLessThan(1e-6);
            }
          }
        }
      }
    }
  });

  it('ao lado, a haste tocada tomba para longe do animal; longe, nada se mexe', () => {
    const m = antigo.Sub_bosque_0;
    for (const inst of INSTANCIAS) {
      for (let g = 0; g < SUB_BOSQUE_HASTES; g++) {
        // O animal do lado de fora da haste, além do centro dela.
        const c = mundo(inst, m.frondes[g] as V3);
        const pivo = mundo(inst, [0, 0, 0]);
        const fora: V3 = [c[0] - pivo[0], 0, c[2] - pivo[2]];
        const l = Math.hypot(fora[0], fora[2]);
        const a: [number, number] = [c[0] + (fora[0] / l) * 0.35, c[2] + (fora[2] / l) * 0.35];
        const w = giroDaFronde(inst, m.frondes[g] as V3, 0, emp(animalEm(a[0], a[1])), true);
        expect(Math.hypot(...w)).toBeGreaterThan(0.05);
        const topoLocal = m.frondes[g] as V3;
        const antes = mundo(inst, topoLocal);
        const depois = mundo(inst, verticeDaFronde(inst, topoLocal, w, 0));
        // O centro da haste se afasta do animal (mesmo vindo de fora: tomba para dentro).
        const d0 = Math.hypot(antes[0] - a[0], antes[2] - a[1]);
        const d1 = Math.hypot(depois[0] - a[0], depois[2] - a[1]);
        expect(d1, `haste ${g}`).toBeGreaterThan(d0);
      }
      const longe = animalEm(inst.base[0] + 5, inst.base[2] - 5);
      for (let g = 0; g < SUB_BOSQUE_HASTES; g++) expect(Math.hypot(...giroDaFronde(inst, m.frondes[g] as V3, 0, emp(longe), true))).toBe(0);
    }
  });

  it('com o animal em cima, a touceira se abre: as hastes tocadas deitam para fora', () => {
    for (const nome of NOMES) {
      const m = antigo[nome];
      for (const inst of INSTANCIAS) {
        const p = animalEm(inst.base[0], inst.base[2]);
        let deitadas = 0;
        for (let g = 0; g < SUB_BOSQUE_HASTES; g++) {
          const w = giroDaFronde(inst, m.frondes[g] as V3, 0, emp(p), true);
          const c = m.frondes[g] as V3;
          const antes = mundo(inst, c), depois = mundo(inst, verticeDaFronde(inst, c, w, 0));
          const r0 = Math.hypot(antes[0] - inst.base[0], antes[2] - inst.base[2]);
          const r1 = Math.hypot(depois[0] - inst.base[0], depois[2] - inst.base[2]);
          expect(r1).toBeGreaterThanOrEqual(r0 - 1e-9);
          if (r1 > r0 + 0.05) deitadas++;
        }
        expect(deitadas, nome).toBeGreaterThanOrEqual(5);
      }
    }
  });

  it('volta ao repouso com a mola, sem trilho', () => {
    const m = antigo.Sub_bosque_2;
    const inst = INSTANCIAS[0];
    const p = new Passagem();
    p.atualizar(10, inst.base[0], inst.base[2], true);
    p.atualizar(10.5, inst.base[0] + 3, inst.base[2], true);
    p.atualizar(10.5 + PASSAGEM_VIDA + 0.1, inst.base[0] + 20, inst.base[2], true);
    for (let g = 0; g < SUB_BOSQUE_HASTES; g++) expect(Math.hypot(...giroDaFronde(inst, m.frondes[g] as V3, 0, emp(p), true))).toBe(0);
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

  it('a brisa na copa: zero fora do sopro, no teto, e varia com o lugar (cada árvore no seu tempo)', () => {
    const vazio = new Float32Array(BRISAS_MAX * 4);
    for (const [x, z] of [[0, 0], [153, 206], [-4000, 812]]) {
      expect(brisaNaCopa(vazio, x, z, 0.2)).toBe(0);
      let pico = 0;
      for (let s = 0; s < BRISA_DURACAO + BRISA_CAUDA; s += 0.05) {
        const d = brisaNaCopa(sopro(x, z, s), x, z, 0.2);
        expect(Math.abs(d)).toBeLessThanOrEqual(COPA_TETO);
        pico = Math.max(pico, d);
      }
      // Anda de verdade (alguns centímetros na copa), mas pouco.
      expect(pico).toBeGreaterThan(0.05);
      expect(pico).toBeLessThan(COPA_TETO);
      // Fora do disco do sopro, nada.
      expect(brisaNaCopa(sopro(x, z, 2), x + 8, z, 0.2)).toBe(0);
    }
  });

  it('no dia limpo o vaivém é o de antes; no vento forte segue as ondas, sem uníssono', () => {
    for (const t of [0, 3.3, 41.7]) {
      for (const [x, z] of [[0, 0], [153, 206]]) {
        expect(ondaDaCopa(x, z, x, z, t, 0.5)).toBeCloseTo(0.75 + 0.25 * Math.sin(t + x * 0.45 + z * 0.33), 9);
      }
    }
    // Tempestade: árvores ao longo do rumo do vento em instantes diferentes não andam juntas.
    const serie = (ao: number): number[] => Array.from({ length: 400 }, (_, i) => ondaDaCopa(0, 0, ao, 0, i * 0.05, 2));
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

  it('o tronco curva por baixo até a translação da copa: 0 no pé, 1 no encaixe, reto no alto', () => {
    expect(pesoNoTronco(0)).toBe(0);
    expect(pesoNoTronco(TRONCO_ENCAIXE)).toBe(1);
    expect(pesoNoTronco(TRONCO_ENCAIXE * 3)).toBe(1);
    const e = 1e-3;
    expect((pesoNoTronco(TRONCO_ENCAIXE) - pesoNoTronco(TRONCO_ENCAIXE - e)) / e).toBeLessThan(0.01);
    expect((pesoNoTronco(e) - pesoNoTronco(0)) / e).toBeLessThan(0.01);
  });

  it('a copa fica de pé (o deslocamento é um só por árvore) e os frutos andam com ela', () => {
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
      // O trecho da copa só lê a base da instância, nunca o vértice.
      const trecho = v.slice(v.indexOf('vec3 baseCopaMundo'), v.indexOf('transformed.xz += dirCopa * windSway;'));
      expect(trecho).toContain('copaBrisa(baseCopaMundo.xz)');
      expect(trecho).toContain('copaOnda(baseCopaMundo)');
      expect(trecho).not.toMatch(/position|transformed/);
      // Uma declaração só, mesmo com o pêndulo do salgueiro.
      expect(v.split('float copaBrisa(').length).toBe(2);
      expect(v.split('float ventoPorte(vec2 p, float fase, float ritmo, float altura)').length).toBe(2);
      expect((sh.uniforms as Record<string, unknown>).uBrisas).toBeDefined();
    }
    expect(compilar(m.copaSalgueiro).vertexShader).toContain('attribute vec3 aPendulo;');
    const tronco = compilar(m.cascaArvore).vertexShader;
    expect(tronco).toContain('copaBrisa(baseArvoreMundo.xz) * copaPesoTronco(position.y * length(rotBase[1]))');
    const fruto = compilar(criarMaterialFruto(wind, criarUniformesPassagem())).vertexShader;
    expect(fruto).toContain('float ondaCopa = copaOnda(baseCopa);');
    // B38: o sopro do bote soma por cima, como na copa.
    expect(fruto).toContain('vec2 desl = dirV * (windSway * aBase.w + copaBrisa(baseCopa.xz)) + soproCopa(baseCopa.xz);');
    // A regra do shader é a do TS.
    expect(GLSL_VENTO_COPA).toContain(`brisaResposta(p, ${ALTURA_COPA.toFixed(4)}, ${RIGIDEZ_LENHOSA.toFixed(4)})`);
    expect(GLSL_RESPOSTA_ALTURA).toContain('float brisaResposta(vec2 p, float altura, float rigidez)');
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
