/**
 * B50f (operador, 2026-12-18): "as plantas menores estão sendo afetadas pelo
 * vento do pulo de forma instantânea [...] mais orgânicas e fluidas como as
 * árvores [...] são mais leves, como folhas, então seu movimento é mais
 * rápido que as árvores, mas deve ser mais contínuo".
 *
 * A causa: a ponta das plantas baixas (`soproPonta`) lia a CRISTA do B38
 * (`soproEm`), que nasce em cima da planta perto da linha, é apagada pela
 * idade por cima do balanço e tem uma vaga só (o pulo novo trocava o sopro e
 * a planta voltava de uma vez). Agora (`sim/sopro_baixo`) cada planta faz a
 * curva da onda e mola quando a onda chega, e os sopros seguidos somam.
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BAIXA_PICO, GLSL_SOPRO_BAIXO, SOPROS_BAIXOS, SOPRO_VIDA_BAIXA, SoprosBaixos, curvaBaixa, soproBaixoNaPonta,
  tetoBaixo,
} from '../src/sim/sopro_baixo';
import { SOPRO_PONTA_TETO, SOPRO_VELOCIDADE, dadosDoSopro } from '../src/sim/sopro';
import { GLSL_VENTO_PORTE } from '../src/sim/vento_porte';
import { GLSL_FLOR_VENTO, soproNaFlor } from '../src/sim/flor_vento';
import { UNIFORME_SOPRO_BAIXO, criarUniformesPassagem, makePlantaMaterial } from '../src/flora_vento';
import { criarSistemaGrama } from '../src/grama_view';
import { GLSL_RASTEIRA_VENTO } from '../src/cenario_vivo_view';
import { EMPURRAO_ARVORE } from '../src/sim/sopro';

const QUADRO = 1 / 60;
const LINHA = { a: { x: 9, y: 8 }, b: { x: 11, y: 8 } };
const FORCA = 2.2;

/** Saltos de posição e de velocidade (por quadro) de uma série. */
function saltos(v: number[]): { dx: number; dv: number } {
  const vel = v.slice(1).map((x, i) => x - v[i]);
  const dv = vel.slice(1).map((x, i) => Math.abs(x - vel[i]));
  return { dx: Math.max(...vel.map(Math.abs)), dv: Math.max(...dv) };
}

/**
 * Pulos na mesma linha em t = 0 e nos instantes `novos` (s), como o `main`:
 * o `soproBote` é TROCADO (idade 0) e o `SoprosBaixos` passa a cada quadro.
 * A série do deslocamento (m) da ponta de uma planta de `h` m a `r` m da
 * linha. `soHerdado` falso: o jeito de antes (só o sopro de agora).
 */
function pulos(novos: number[], r: number, h = 0.4, fim = 7, soHerdado = true): { v: number[]; s: SoprosBaixos } {
  const s = new SoprosBaixos();
  const sopro = new Float32Array(8);
  let inicio = 0;
  const v: number[] = [];
  for (let q = 0; q * QUADRO < fim; q++) {
    const t = q * QUADRO;
    for (const n of novos) if (Math.abs(t - n) < QUADRO / 2) inicio = t;
    dadosDoSopro(sopro, LINHA.a, LINHA.b, t - inicio, FORCA);
    s.passo(sopro, QUADRO);
    v.push(soproBaixoNaPonta(soHerdado ? s.dados : sopro, 10, 8 + r, h).z);
  }
  return { v, s };
}

describe('B50f — a curva da planta baixa: onda e mola', () => {
  const serie = Array.from({ length: Math.round(2.2 / 0.001) }, (_, i) => curvaBaixa(i * 0.001));

  it('dobra sem salto até o máximo em ~0,2 s', () => {
    expect(curvaBaixa(0)).toBe(0);
    // Sai parada: a velocidade no começo é ~0.
    expect(curvaBaixa(0.005) / 0.005).toBeLessThan(0.3);
    const iMax = serie.indexOf(Math.max(...serie));
    expect(iMax * 0.001).toBeCloseTo(BAIXA_PICO, 2);
    expect(BAIXA_PICO).toBeGreaterThanOrEqual(0.18);
    expect(BAIXA_PICO).toBeLessThanOrEqual(0.25);
    expect(Math.max(...serie)).toBeCloseTo(1, 3);
  });

  it('volta balançando 2–3 vezes, cada vez menos, e assenta em ~1,5 s', () => {
    // Os extremos depois do pico (> 3 % dele), alternando de lado e caindo.
    const ext: number[] = [];
    for (let i = 1; i < serie.length - 1; i++) {
      const a = serie[i - 1], b = serie[i], c = serie[i + 1];
      if (i * 0.001 > BAIXA_PICO + 0.01 && ((b > a && b >= c) || (b < a && b <= c)) && Math.abs(b) > 0.03) ext.push(b);
    }
    expect(ext.length).toBeGreaterThanOrEqual(2);
    expect(ext.length).toBeLessThanOrEqual(4);
    for (let k = 1; k < ext.length; k++) {
      expect(Math.sign(ext[k])).toBe(-Math.sign(ext[k - 1]));
      expect(Math.abs(ext[k])).toBeLessThan(Math.abs(ext[k - 1]));
    }
    expect(ext[0]).toBeLessThan(0);
    expect(ext[0]).toBeGreaterThan(-0.5);
    for (let t = 1.5; t < 2.2; t += 0.01) expect(Math.abs(curvaBaixa(t))).toBeLessThan(0.03);
    expect(curvaBaixa(1.95)).toBe(0);
  });

  it('é contínua em posição e velocidade, e mais rápida que a árvore', () => {
    const v = Array.from({ length: 140 }, (_, i) => curvaBaixa(i * QUADRO));
    const { dx, dv } = saltos(v);
    // Meia onda de 0,22 s (≈ 0,12 por quadro no meio) e a 1ª volta da mola, pouco mais rápida.
    expect(dx).toBeLessThan(0.15);
    expect(dv).toBeLessThan(0.05);
    // O tronco da árvore chega ao pico em ~1,2 s; a planta baixa em 0,22 s.
    expect(EMPURRAO_ARVORE.atraso + EMPURRAO_ARVORE.volta).toBeGreaterThan(4 * BAIXA_PICO);
  });

  it('o GLSL da curva dá os mesmos números (o corpo do shader traduzido)', () => {
    const corpo = /float curvaBaixa\(float t\) \{([\s\S]*?)\n\}/.exec(GLSL_SOPRO_BAIXO)![1]
      .replace(/float /g, 'let ').replace(/(\d)\.0\b/g, '$1');
    const smoothstep = (a: number, b: number, x: number): number => {
      const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return k * k * (3 - 2 * k);
    };
    const glsl = new Function('t', 'exp', 'sin', 'cos', 'smoothstep', corpo) as
      (t: number, ...f: unknown[]) => number;
    for (let t = -0.1; t < 2.1; t += 0.013) {
      expect(glsl(t, Math.exp, Math.sin, Math.cos, smoothstep)).toBeCloseTo(curvaBaixa(t), 3);
    }
  });

  it('o teto da ponta é macio: igual embaixo, nunca passa, sem quina', () => {
    expect(tetoBaixo(0.3, 0, 1)).toEqual({ x: 0.3, z: 0 });
    let antes = 0, dAntes = 1;
    for (let l = 0.01; l < 4; l += 0.01) {
      const m = Math.hypot(tetoBaixo(l, 0, 1).x, 0);
      expect(m).toBeLessThan(1);
      const d = (m - antes) / 0.01;
      // A inclinação muda aos poucos (curvatura ≤ 1/0,25 por u), sem quina.
      expect(Math.abs(d - dAntes)).toBeLessThan(0.05);
      antes = m;
      dAntes = d;
    }
  });
});

describe('B50f — o sopro do pulo nas plantas baixas', () => {
  it('a onda chega com atraso pela distância e a planta só começa então', () => {
    const picos: number[] = [];
    for (const r of [0.5, 1.5, 3]) {
      const { v } = pulos([], r);
      const chegada = r / SOPRO_VELOCIDADE;
      const ini = v.findIndex((x) => Math.abs(x) > 1e-6);
      expect(ini * QUADRO).toBeGreaterThanOrEqual(chegada - QUADRO);
      expect(ini * QUADRO).toBeLessThan(chegada + 2 * QUADRO);
      const pico = Math.max(...v);
      const iP = v.indexOf(pico);
      expect(iP * QUADRO - chegada).toBeCloseTo(BAIXA_PICO, 1);
      picos.push(iP * QUADRO);
    }
    expect(picos[1]).toBeGreaterThan(picos[0]);
    expect(picos[2]).toBeGreaterThan(picos[1]);
  });

  it('perto da linha não há tranco: o 1º quadro sai do zero devagar', () => {
    const { v } = pulos([], 0.3);
    const pico = Math.max(...v);
    expect(Math.abs(v[0])).toBeLessThan(0.02 * pico);
    expect(saltos(v).dx).toBeLessThan(0.15 * pico);
  });

  for (const r of [0.6, 2, 3.5]) {
    const so = pulos([], r);
    const base = saltos(so.v);
    const pico = Math.max(...so.v);

    it(`r ${r} m: dois pulos seguidos somam, sem degrau de posição nem de velocidade`, () => {
      for (const t2 of [0.15, 0.3, 0.5, 0.8, 1.2]) {
        const dois = pulos([t2], r);
        const s = saltos(dois.v);
        // Dois sopros somados andam no máximo o dobro de um por quadro; a troca de antes era um degrau do pico.
        expect(s.dx, `t2 ${t2}`).toBeLessThan(2 * base.dx);
        expect(s.dv, `t2 ${t2}`).toBeLessThan(2.2 * base.dv);
        // Onde estava: só o sopro de agora (sem herança) dá o degrau.
        const antes = saltos(pulos([t2], r, 0.4, 7, false).v);
        const q = Math.round(t2 / QUADRO);
        if (Math.abs(so.v[q - 1]) > 0.4 * pico) expect(antes.dx, `t2 ${t2}`).toBeGreaterThan(2.5 * base.dx);
        // Assenta, e o uniforme esvazia.
        expect(Math.abs(dois.v[dois.v.length - 1])).toBe(0);
        expect(dois.s.vivos).toBe(0);
      }
      expect(pico).toBeGreaterThan(0);
    });

    it(`r ${r} m: quatro pulos (e seis) seguidos continuam contínuos e não passam do teto`, () => {
      for (const novos of [[0.4, 0.8, 1.2], [0.3, 0.6, 0.9, 1.2, 1.5]]) {
        const r4 = pulos(novos, r, 0.4, 8);
        const s = saltos(r4.v);
        expect(s.dx).toBeLessThan(2 * base.dx);
        // Seis em 1,5 s: o mais velho sai apagando (0,3 s) — a velocidade muda aos poucos.
        expect(s.dv).toBeLessThan((novos.length > 3 ? 3 : 2.5) * base.dv);
        expect(Math.max(...r4.v.map(Math.abs))).toBeLessThan(SOPRO_PONTA_TETO * 0.4);
        expect(r4.v[r4.v.length - 1]).toBe(0);
      }
    });
  }

  it('as vagas: o sopro que perde a vaga do uSopro segue no uSoproBaixo até assentar', () => {
    const s = new SoprosBaixos();
    const d = new Float32Array(8);
    dadosDoSopro(d, LINHA.a, LINHA.b, 0.5, FORCA);
    s.passo(d, QUADRO);
    expect(s.vivos).toBe(1);
    dadosDoSopro(d, LINHA.a, LINHA.b, 0, FORCA);
    s.passo(d, QUADRO);
    expect(s.vivos).toBe(2);
    expect(s.dados[4]).toBe(0);
    expect(s.dados[12]).toBeCloseTo(0.5 + QUADRO, 5);
    // Sem sopro novo, todos saem até SOPRO_VIDA_BAIXA.
    d.fill(0);
    for (let t = 0; t < SOPRO_VIDA_BAIXA + 0.1; t += QUADRO) s.passo(d, QUADRO);
    expect(s.vivos).toBe(0);
    expect(SOPROS_BAIXOS).toBeGreaterThanOrEqual(5);
  });

  it('a flor e a rasteira fazem a mesma curva da grama', () => {
    const s = new SoprosBaixos();
    const d = new Float32Array(8);
    for (let t = 0; t < 2.5; t += QUADRO) {
      dadosDoSopro(d, LINHA.a, LINHA.b, t, FORCA);
      s.passo(d, QUADRO);
      expect(soproNaFlor(s.dados, 10, 10, 0.2)).toEqual(soproBaixoNaPonta(s.dados, 10, 10, 0.2));
    }
  });
});

interface ShaderFalso { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }
const compilar = (mat: THREE.Material): ShaderFalso => {
  const sh: ShaderFalso = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  mat.onBeforeCompile(sh as never, null as never);
  return sh;
};

describe('B50f — o shader soma os sopros em todas as plantas baixas', () => {
  it('o GLSL: a ponta lê o uSoproBaixo (vivos primeiro, para no 1º vazio)', () => {
    expect(GLSL_VENTO_PORTE).toContain(`uniform vec4 uSoproBaixo[${2 * SOPROS_BAIXOS}];`);
    expect(GLSL_VENTO_PORTE.split('vec2 soproPonta(vec2 p, float altura)').length - 1).toBe(1);
    expect(GLSL_SOPRO_BAIXO).toContain('vec2 s = soproBaixo(p) *');
    expect(GLSL_SOPRO_BAIXO).toContain('if (b.y <= 0.0) break;');
    expect(GLSL_SOPRO_BAIXO).toContain(`if (t < ${BAIXA_PICO.toFixed(4)})`);
    expect(GLSL_FLOR_VENTO).toContain('return soproPonta(p, max(altura, 0.050));');
    expect(GLSL_RASTEIRA_VENTO).toContain('florEmpurra(rasteiraBase.xz, rasteiraH)');
  });

  it('grama (cerda, cartão, beira com as moitas, flor), flora e rasteira ligam o MESMO uniforme', () => {
    const sistema = criarSistemaGrama({}, {});
    const lote = {
      tufos: 1, cartoes: 1, flores: 1, beira: 1,
      matrizesTufos: new Float32Array(16), matrizesCartoes: new Float32Array(16), matrizesFlores: new Float32Array(16),
      matrizesBeira: new Float32Array(16), tonsBeira: new Float32Array(3),
      baldes: { colunas: 1, lado: 16, yMin: [0], yMax: [0],
        cortesTufos: Uint32Array.of(0, 1), cortesCartoes: Uint32Array.of(0, 1), cortesFlores: Uint32Array.of(0, 1), cortesBeira: Uint32Array.of(0, 1) },
    };
    const m = sistema.malhas(lote as never, [0, 0]);
    for (const [nome, camada] of Object.entries({ cerda: m.camadas.tufos, cartao: m.camadas.cartoes, beira: m.camadas.beira, flor: m.camadas.flores })) {
      const sh = compilar(camada[0].material as THREE.Material);
      expect(sh.uniforms.uSoproBaixo, nome).toBe(UNIFORME_SOPRO_BAIXO);
      expect(sh.vertexShader, nome).toContain('uniform vec4 uSoproBaixo[');
    }
    const wind = { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.5 } };
    for (const forma of ['taboa', 'samambaia', 'sub_bosque']) {
      const sh = compilar(makePlantaMaterial(wind, criarUniformesPassagem(), forma as never));
      expect(sh.uniforms.uSoproBaixo, forma).toBe(UNIFORME_SOPRO_BAIXO);
    }
    const rasteira = readFileSync(new URL('../src/cenario_vivo_view.ts', import.meta.url), 'utf8');
    expect(rasteira).toContain('sh.uniforms.uSoproBaixo = UNIFORME_SOPRO_BAIXO;');
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toContain('SOPROS_BAIXOS_JOGO.passo(dSopro, dt);');
  });
});
