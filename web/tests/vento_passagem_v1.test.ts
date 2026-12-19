import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  PASSAGEM_AMOSTRAS,
  PASSAGEM_PASSO,
  PASSAGEM_RAIO,
  PASSAGEM_VIDA,
  Passagem,
  mola,
} from '../src/sim/passagem';
import { PORTES, RAJADAS_MAX, balancoDaPonta, partesDoVento } from '../src/sim/vento_porte';
import { picoDaResposta } from '../src/sim/resposta_altura';
import { ABRE_PASSAGEM, DESLOCA_TRILHA, GRAMA_ALTA, criarSistemaGrama } from '../src/grama_view';

/**
 * V1 (vento e passagem na vegetação alta) e B16 (trilho na grama alta), lote
 * L8: a passada do animal abre e volta sem deixar trilho, o vento balança
 * cada porte com a sua força e a grama alta não penteia.
 */

/** Uma passada em linha reta ao longo de x, de x0 a x1, a `v` u/s, até o instante `fim`. */
function passada(p: Passagem, x0: number, x1: number, v: number, fim: number): void {
  const dt = 1 / 60;
  const dur = (x1 - x0) / v;
  for (let t = 0; t <= dur + 1e-9; t += dt) p.atualizar(t, x0 + v * t, 0, true);
  for (let t = dur + dt; t <= fim; t += dt) p.atualizar(t, x1, 0, false);
}

describe('V1/B16 — a passada abre e volta', () => {
  it('a mola abre inteira na hora, volta com um balanço curto e some na vida', () => {
    expect(mola(0)).toBe(1);
    expect(Math.min(...[0.3, 0.4, 0.5, 0.6].map(mola))).toBeLessThan(0);
    for (let a = 1.0; a < PASSAGEM_VIDA; a += 0.05) expect(Math.abs(mola(a))).toBeLessThan(0.12);
    expect(Math.abs(mola(PASSAGEM_VIDA))).toBe(0);
    expect(Math.abs(mola(10))).toBe(0);
  });

  it('logo depois da passada a planta ao lado abre para fora e a longe não se mexe', () => {
    const p = new Passagem();
    // O animal anda de x = 0 a 4 a 3 u/s e sai da superfície (pulo) no fim.
    passada(p, 0, 4, 3, 4 / 3);
    const [ax, az] = p.empurraoEm(3.6, 0.25);
    expect(az).toBeGreaterThan(0.5);
    expect(Math.abs(ax)).toBeLessThan(az);
    const [bx, bz] = p.empurraoEm(3.6, -0.25);
    expect(bz).toBeLessThan(-0.5);
    expect(Math.abs(bx)).toBeLessThan(-bz);
    // Longe do contato: nada (dobra por contato, não um corredor largo).
    expect(p.empurraoEm(3.6, PASSAGEM_RAIO[1] + 0.05)).toEqual([0, 0]);
    expect(p.empurraoEm(2, 1.5)).toEqual([0, 0]);
    // O empurrão nunca passa de 1 (a soma das amostras é limitada).
    for (let x = 0; x <= 4; x += 0.1) for (let z = -0.6; z <= 0.6; z += 0.05) {
      const [ex, ez] = p.empurraoEm(x, z);
      expect(Math.hypot(ex, ez)).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('sem trilho permanente: passada a vida, nada empurra em lugar nenhum', () => {
    const p = new Passagem();
    passada(p, 0, 4, 3, 4 / 3 + PASSAGEM_VIDA + 0.05);
    for (let x = -1; x <= 5; x += 0.1) for (let z = -1; z <= 1; z += 0.1) expect(p.empurraoEm(x, z)).toEqual([0, 0]);
    expect(p.caixa[2]).toBeLessThan(0);
  });

  it('o trecho de trás já voltou enquanto o da frente está aberto', () => {
    const p = new Passagem();
    passada(p, 0, 6, 3, 2);
    const frente = Math.hypot(...p.empurraoEm(5.8, 0.3));
    const tras = Math.hypot(...p.empurraoEm(1, 0.3));
    expect(frente).toBeGreaterThan(0.5);
    expect(tras).toBeLessThan(0.05);
  });

  it('parado, a planta encostada continua aberta; no ar, o animal não toca', () => {
    const p = new Passagem();
    for (let t = 0; t < 5; t += 1 / 60) p.atualizar(t, 1, 1, true);
    expect(Math.hypot(...p.empurraoEm(1.2, 1))).toBeGreaterThan(0.5);
    const q = new Passagem();
    for (let t = 0; t < 1; t += 1 / 60) q.atualizar(t, 1 + t, 1, false);
    expect(q.empurraoEm(1.5, 1.2)).toEqual([0, 0]);
  });

  it('guarda no máximo as amostras do uniforme e a caixa cobre todas as vivas', () => {
    const p = new Passagem();
    passada(p, 0, 30, 20, 1.5);
    let vivas = 0;
    for (let i = 0; i < PASSAGEM_AMOSTRAS; i++) {
      if (p.dados[i * 4 + 3] < 0.5) continue;
      vivas++;
      const d = Math.hypot(p.dados[i * 4] - p.caixa[0], p.dados[i * 4 + 1] - p.caixa[1]);
      expect(d + PASSAGEM_RAIO[1]).toBeLessThanOrEqual(p.caixa[2] + 1e-6);
      expect(p.dados[i * 4 + 2]).toBeLessThan(PASSAGEM_VIDA);
    }
    expect(vivas).toBeLessThanOrEqual(PASSAGEM_AMOSTRAS);
    expect(vivas).toBeGreaterThan(1);
    expect(PASSAGEM_PASSO).toBeLessThan(PASSAGEM_RAIO[1]);
  });
});

describe('V1 — vento por porte', () => {
  /** O maior deslocamento da ponta em 30 s, numa fileira de 40 u no rumo do vento. */
  // V2b: dentro de um sopro de brisa (brisa 1 no ponto); fora dele a planta
  // fica quase parada (vento_v2.test.ts).
  const pico = (porte: (typeof PORTES)[keyof typeof PORTES], altura: number, forca: number): number => {
    let m = 0;
    const sopro = picoDaResposta(altura);
    for (let t = 0; t < 30; t += 0.1) for (let ao = 0; ao < 40; ao += 2) {
      // V2c: dentro de um sopro cheio, no pico da resposta pela altura.
      m = Math.max(m, Math.abs(balancoDaPonta(porte, altura, forca, t, ao, ao * 0.7, 0, sopro)));
    }
    return m;
  };

  it('a brisa já balança o capim (antes só a partir de força 0,35), sem virar tempestade', () => {
    // V2: a brisa ficou ~5× maior (o vaivém do V1 não se via); a medida da
    // brisa visível está em vento_v2.test.ts.
    const brisa = pico(PORTES.capim, 0.35, 0.15);
    expect(brisa).toBeGreaterThan(0.01);
    expect(brisa).toBeLessThan(PORTES.capim.teto / 2);
  });

  it('vento forte e tempestade balançam mais, com teto por porte', () => {
    // V2: a brisa cresceu e o capim de 1 u já bate no teto com vento forte;
    // medido numa altura de campo (0,6 u). A rajada comum é a banda local
    // (vento_v2.test.ts).
    for (const porte of Object.values(PORTES)) {
      const brisa = pico(porte, 0.6, 0.2);
      const forte = pico(porte, 0.6, 1.2);
      const tempestade = pico(porte, 0.6, 2.3);
      // V2b: o sopro de brisa já deita bem; o vento forte soma por cima.
      expect(forte).toBeGreaterThan(brisa * 1.15);
      expect(tempestade).toBeGreaterThan(forte);
      expect(tempestade).toBeGreaterThan(brisa * 1.5);
      expect(tempestade).toBeLessThanOrEqual(porte.teto + 1e-9);
    }
  });

  it('cada porte com a sua força: capim > ciperácea > junco > arbusto na mesma altura', () => {
    // A média do deslocamento em 60 s: o pico amostrado depende do ritmo.
    const t = (p: (typeof PORTES)[keyof typeof PORTES]): number => {
      let s = 0;
      let n = 0;
      for (let k = 0; k < 6000; k++) {
        s += Math.abs(balancoDaPonta(p, 0.9, 1.2, k * 0.01, (k % 20) * 2, k % 7, 0, 1));
        n++;
      }
      return s / n;
    };
    expect(t(PORTES.capim)).toBeGreaterThan(t(PORTES.ciperacea));
    expect(t(PORTES.ciperacea)).toBeGreaterThan(t(PORTES.junco));
    expect(t(PORTES.junco)).toBeGreaterThan(2 * t(PORTES.arbusto));
    // A planta alta anda mais em distância que a baixa do mesmo porte.
    expect(pico(PORTES.capim, 0.9, 1.2)).toBeGreaterThan(pico(PORTES.capim, 0.3, 1.2));
  });

  it('o vento forte só entra acima da brisa comum (V2b: sem cristas correndo)', () => {
    expect(partesDoVento(0.6).forte).toBe(0);
    expect(partesDoVento(1.6).forte).toBeGreaterThan(0.5);
    expect(partesDoVento(0.3).forte).toBe(0);
    expect(partesDoVento(Number.NaN)).toEqual({ brisa: 0, forte: 0 });
  });
});

describe('V1/B16 — os shaders da grama', () => {
  interface ShaderFalso {
    uniforms: Record<string, THREE.IUniform>;
    vertexShader: string;
    fragmentShader: string;
  }
  const sistema = criarSistemaGrama({}, {});
  const patch = (nome: string): ShaderFalso => {
    // Os materiais saem das malhas de um lote vazio de cada camada: aqui basta
    // compilar o patch do material pelo nome do programa.
    const lote = {
      tufos: 1, cartoes: 1, flores: 0, beira: 1,
      matrizesTufos: new Float32Array(16), matrizesCartoes: new Float32Array(16), matrizesFlores: new Float32Array(0),
      matrizesBeira: new Float32Array(16), tonsBeira: new Float32Array(3),
      baldes: { colunas: 1, lado: 16, yMin: [0], yMax: [0],
        cortesTufos: Uint32Array.of(0, 1), cortesCartoes: Uint32Array.of(0, 1), cortesFlores: Uint32Array.of(0, 0), cortesBeira: Uint32Array.of(0, 1) },
    };
    const m = sistema.malhas(lote as never, [0, 0]);
    const camada = nome === 'cartao' ? m.camadas.cartoes : nome === 'cerda' ? m.camadas.tufos : m.camadas.beira;
    const sh: ShaderFalso = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    (camada[0].material as THREE.Material).onBeforeCompile(sh as never, null as never);
    return sh;
  };

  it('as três camadas leem o vento por porte e a passagem no próprio vértice', () => {
    for (const nome of ['cartao', 'cerda', 'beira']) {
      const sh = patch(nome);
      expect(sh.vertexShader).toContain(`uniform vec4 uPassagem[${PASSAGEM_AMOSTRAS}];`);
      expect(sh.vertexShader).toContain('float ventoPorte(vec2 p, float fase, float ritmo, float altura)');
      expect(sh.vertexShader).toContain(`uniform vec4 uRajadas[${RAJADAS_MAX}];`);
      expect(sh.uniforms.uRajadas).toBe(sistema.uniforms.uRajadas);
      expect(sh.vertexShader).toMatch(/passagemEm\(\w+Repouso\w*\.xz(, \w+)?\)/);
      expect(sh.uniforms.uPassagem.value).toBeInstanceOf(Float32Array);
      expect((sh.uniforms.uPassagem.value as Float32Array).length).toBe(PASSAGEM_AMOSTRAS * 4);
    }
    // O junco não balança mais só no topo, num movimento fixo.
    expect(patch('beira').vertexShader).not.toContain('uCartaoVento * 0.7 * beiraForca');
    expect(patch('beira').vertexShader).toContain('inverse(beiraRot)');
  });

  it('B16: a dobra da trilha tem teto em distância e a grama alta não penteia', () => {
    expect(DESLOCA_TRILHA).toBeGreaterThanOrEqual(0.2);
    expect(DESLOCA_TRILHA).toBeLessThanOrEqual(0.25);
    const cerda = patch('cerda').vertexShader;
    expect(cerda).toContain(`asin(min(1.0, ${DESLOCA_TRILHA.toFixed(3)} / max(h, 1e-3)))`);
    expect(cerda).toContain(`smoothstep(${GRAMA_ALTA[0].toFixed(3)}, ${GRAMA_ALTA[1].toFixed(3)}, h)`);
    expect(cerda).toContain(`gramaPassa * (${ABRE_PASSAGEM.capim.toFixed(3)} * gramaAltaK)`);
    // A ponta da grama ×2,2 (~0,9 u) anda ≤ DESLOCA_TRILHA; a baixa (0,3 u) dobra como antes.
    const ponta = (h: number) => h * Math.sin(Math.min(0.6, Math.asin(Math.min(1, DESLOCA_TRILHA / h))));
    expect(ponta(0.9)).toBeCloseTo(DESLOCA_TRILHA, 6);
    expect(ponta(0.3)).toBeCloseTo(0.3 * Math.sin(0.6), 6);
    // A passagem abre a ponta da grama na faixa pedida.
    expect(ABRE_PASSAGEM.capim).toBeGreaterThanOrEqual(0.2);
    expect(ABRE_PASSAGEM.capim).toBeLessThanOrEqual(0.25);
  });
});
