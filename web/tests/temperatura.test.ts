import { describe, expect, it } from 'vitest';
import { PASSO_BACIA } from '../src/sim/mapa/bacia';
import { SEMENTE_MUNDO, TAMANHO_CHUNK, elevacao, nivelContinuo, nivelDeJogo } from '../src/sim/mapa/campo';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import {
  DELTA_CALOTA,
  DELTA_FATOR_MAX,
  DESVIO_MAX,
  DIST_POLO,
  ESFRIA_POR_NIVEL,
  FATOR_ALTITUDE_MAX,
  FIM_AMENA,
  PERFIL_LATITUDE,
  deltaAltitude,
  deltaLatitude,
  desvioLatitude,
  faixaDaLatitude,
  fatorAltitude,
  latitudeEfetiva,
  temperaturaDoLugar,
  temperaturaMedia,
} from '../src/sim/mapa/temperatura';

const SEMENTES = [SEMENTE_MUNDO, 1, 42, 777, 20260101, -5];

describe('GL1 — temperatura média por lugar', () => {
  it('escala do GL0: polo a ~390 bacias, faixa amena até ~19% do caminho', () => {
    expect(DIST_POLO / PASSO_BACIA).toBeGreaterThan(380);
    expect(DIST_POLO / PASSO_BACIA).toBeLessThan(400);
    // ~8,2 h de trote a 110 px/s (32 px por célula).
    const horas = DIST_POLO / (110 / 32) / 3600;
    expect(horas).toBeGreaterThan(7.9);
    expect(horas).toBeLessThan(8.4);
    expect(FIM_AMENA).toBeCloseTo(0.1875, 6);
    expect(DELTA_CALOTA).toBe(-30);
  });

  it('o perfil da latitude é contínuo, monótono e satura na calota infinita', () => {
    let antes = deltaLatitude(0);
    expect(antes).toBe(0);
    for (let f = 0; f <= 3; f += 0.001) {
      const t = deltaLatitude(f);
      expect(t).toBeLessThanOrEqual(antes);
      expect(antes - t).toBeLessThan(0.05);
      antes = t;
    }
    for (const [f, t] of PERFIL_LATITUDE) expect(deltaLatitude(f)).toBeCloseTo(t, 9);
    expect(deltaLatitude(1)).toBe(DELTA_CALOTA);
    expect(deltaLatitude(50)).toBe(DELTA_CALOTA);
    expect(faixaDaLatitude(0)).toBe('amena');
    expect(faixaDaLatitude(0.3)).toBe('temperada_fria');
    expect(faixaDaLatitude(0.5)).toBe('boreal');
    expect(faixaDaLatitude(0.9)).toBe('tundra');
    expect(faixaDaLatitude(1.2)).toBe('calota');
  });

  it('o desvio entorta a faixa dentro do limite e muda com a semente', () => {
    let min = Infinity, max = -Infinity;
    for (let x = -200_000; x <= 200_000; x += 9_973) {
      for (let z = -200_000; z <= 200_000; z += 7_919) {
        const d = desvioLatitude(x, z);
        min = Math.min(min, d);
        max = Math.max(max, d);
        expect(Math.abs(d)).toBeLessThanOrEqual(DESVIO_MAX);
      }
    }
    // É uma língua, não uma régua: o desvio varia de verdade.
    expect(max - min).toBeGreaterThan(4_000);
    expect(desvioLatitude(5000, 5000, 1)).not.toBe(desvioLatitude(5000, 5000, 2));
  });

  it('a região do início é amena em toda semente: ΔT da latitude é exatamente 0', () => {
    for (const s of SEMENTES) {
      const [ix, iz] = inicioDoMundo(s);
      const t = temperaturaDoLugar(ix, iz, s);
      expect(t.faixa).toBe('amena');
      expect(t.deltaLatitude).toBe(0);
      // Toda a vizinhança larga (±8 192 células, 32 bacias) também.
      for (let x = -8192; x <= 8192; x += 512) {
        for (let z = -8192; z <= 8192; z += 512) {
          expect(deltaLatitude(latitudeEfetiva(ix + x, iz + z, s))).toBe(0);
        }
      }
    }
    // Garantia por construção: a borda da amena menos o maior desvio fica longe.
    expect(FIM_AMENA * DIST_POLO - DESVIO_MAX).toBeGreaterThan(8192 + 4 * PASSO_BACIA);
  });

  it('no fundo de bacia da faixa amena o desvio total é 0 (o mundo de hoje)', () => {
    expect(deltaAltitude(0)).toBe(0);
    // Abaixo do nível 2 a altitude não esfria.
    for (let h = 0; h <= 1 / 7; h += 0.01) expect(deltaAltitude(h)).toBe(0);
    for (const s of SEMENTES) {
      const [ix, iz] = inicioDoMundo(s);
      const t = temperaturaDoLugar(ix, iz, s);
      // O início é baixo (nível 1 a 2,5): quase nada esfria ali.
      expect(nivelDeJogo(elevacao(ix, iz, s))).toBeLessThanOrEqual(2.5);
      expect(t.media).toBeGreaterThan(-0.8);
    }
  });

  it('a altitude esfria de forma contínua e monótona, −1,5 °C por nível na amena', () => {
    let antes = deltaAltitude(0);
    for (let h = 0; h <= 1; h += 0.001) {
      const t = deltaAltitude(h);
      expect(t).toBeLessThanOrEqual(antes);
      expect(antes - t).toBeLessThan(0.02);
      antes = t;
    }
    // Do fundo (nível 2) ao teto (nível 8): 9 °C, a serra 6–8 °C mais fria.
    expect(deltaAltitude(1)).toBeCloseTo(-ESFRIA_POR_NIVEL * 6, 9);
    expect(deltaAltitude((5 - 1) / 7)).toBeCloseTo(-4.5, 9);
    expect(nivelContinuo(0.5)).toBeCloseTo(4.5, 9);
  });

  it('GL1b: na faixa amena a altitude é a de antes, bit a bit (−1,5 °C por nível)', () => {
    const antiga = (h: number): number => {
      const acima = nivelContinuo(h) - 2;
      return acima > 0 ? -1.5 * acima : 0;
    };
    for (let h = 0; h <= 1; h += 0.0007) {
      expect(deltaAltitude(h, 0)).toBe(antiga(h));
      expect(deltaAltitude(h)).toBe(antiga(h));
    }
    for (const s of SEMENTES) {
      const [ix, iz] = inicioDoMundo(s);
      for (let x = -8192; x <= 8192; x += 1024) {
        for (let z = -8192; z <= 8192; z += 1024) {
          const t = temperaturaDoLugar(ix + x, iz + z, s);
          expect(t.faixa).toBe('amena');
          expect(t.deltaAltitude).toBe(antiga(elevacao(ix + x, iz + z, s)));
        }
      }
    }
  });

  it('GL1b: a taxa de altitude cresce com o frio, sem degrau, até 2× no fim da tundra', () => {
    expect(fatorAltitude(0)).toBe(1);
    expect(fatorAltitude(DELTA_FATOR_MAX)).toBe(FATOR_ALTITUDE_MAX);
    expect(fatorAltitude(DELTA_CALOTA)).toBe(FATOR_ALTITUDE_MAX);
    // Pela latitude: contínuo e monótono, atravessando todas as bordas de faixa.
    let antes = fatorAltitude(deltaLatitude(0));
    for (let f = 0; f <= 1.5; f += 0.0005) {
      const k = fatorAltitude(deltaLatitude(f));
      expect(k).toBeGreaterThanOrEqual(antes);
      expect(k - antes).toBeLessThan(0.005);
      antes = k;
    }
    // Topo de serra (nível 8, 6 acima do fundo) em cada borda de faixa.
    const topo = (dLat: number): number => dLat + deltaAltitude(1, dLat);
    expect(topo(0)).toBeCloseTo(-9, 9);
    expect(topo(-9)).toBeCloseTo(-21.24, 9);
    expect(topo(-17)).toBeCloseTo(-32.12, 9);
    expect(topo(-25)).toBeCloseTo(-43, 9);
    expect(topo(-30)).toBeCloseTo(-48, 9);
  });

  it('GL1b: a soma é monótona na altitude e na latitude, em várias sementes', () => {
    for (let f = 0; f <= 1.3; f += 0.01) {
      const dLat = deltaLatitude(f);
      let antes = Infinity;
      for (let h = 0; h <= 1; h += 0.01) {
        const t = dLat + deltaAltitude(h, dLat);
        expect(t).toBeLessThanOrEqual(antes);
        antes = t;
      }
    }
    for (let h = 0; h <= 1; h += 0.05) {
      let antes = Infinity;
      for (let f = 0; f <= 1.3; f += 0.001) {
        const dLat = deltaLatitude(f);
        const t = dLat + deltaAltitude(h, dLat);
        expect(t).toBeLessThanOrEqual(antes);
        antes = t;
      }
    }
    // No mundo: com o mesmo `h`, andar para o polo nunca esquenta.
    const passo = 2 * DESVIO_MAX + 1;
    for (const s of SEMENTES) {
      for (const h of [0, 0.4, 1]) {
        let antes = Infinity;
        for (let d = 0; d <= 1.2 * DIST_POLO; d += passo) {
          const t = temperaturaMedia(777, d, s, h);
          expect(t).toBeLessThanOrEqual(antes);
          antes = t;
        }
        // Na calota a serra esfria 2×.
        const calota = temperaturaDoLugar(0, 3 * DIST_POLO, s, h);
        expect(calota.deltaAltitude).toBeCloseTo(FATOR_ALTITUDE_MAX * deltaAltitude(h), 9);
      }
    }
  });

  it('a elevação entra por função: um relevo trocado muda a temperatura sem constante espalhada', () => {
    const plano = (): number => 0;
    const alto = (): number => 1;
    expect(temperaturaMedia(100, 100, SEMENTE_MUNDO, undefined, plano)).toBe(0);
    expect(temperaturaMedia(100, 100, SEMENTE_MUNDO, undefined, alto)).toBeCloseTo(-9, 9);
    // `h` pronto vence a função.
    expect(temperaturaMedia(100, 100, SEMENTE_MUNDO, 0, alto)).toBe(0);
    // O padrão é o relevo do campo.
    const h = elevacao(3000, -700);
    expect(temperaturaMedia(3000, -700)).toBe(temperaturaMedia(3000, -700, SEMENTE_MUNDO, h));
  });

  it('esfria para os dois lados do eixo: monótona com |z| na escala do desvio, em várias sementes', () => {
    const passo = 2 * DESVIO_MAX + 1;
    for (const s of SEMENTES) {
      for (const x of [-123_456, -4_000, 0, 777, 90_001]) {
        for (const lado of [1, -1]) {
          let antes = 1;
          for (let d = 0; d <= 2 * DIST_POLO; d += passo) {
            const t = deltaLatitude(latitudeEfetiva(x, lado * d, s));
            expect(t).toBeLessThanOrEqual(antes);
            antes = t;
          }
          expect(antes).toBe(DELTA_CALOTA);
        }
      }
    }
  });

  it('chega a cada faixa e à calota infinita longe da origem', () => {
    const faixas = new Set<string>();
    for (let z = 0; z <= 1.6 * DIST_POLO; z += 997) faixas.add(temperaturaDoLugar(0, z, SEMENTE_MUNDO, 0).faixa);
    expect([...faixas]).toEqual(['amena', 'temperada_fria', 'boreal', 'tundra', 'calota']);
    for (const z of [DIST_POLO + DESVIO_MAX, 3 * DIST_POLO, -(DIST_POLO + DESVIO_MAX), 1_000_000]) {
      for (const x of [0, 54_321, -999_999]) {
        expect(temperaturaDoLugar(x, z, SEMENTE_MUNDO, 0).deltaLatitude).toBe(DELTA_CALOTA);
      }
    }
  });

  it('é contínua entre chunks e bacias (sem salto na emenda), em várias sementes', () => {
    for (const s of [SEMENTE_MUNDO, 42, 777]) {
      for (const z0 of [0, 30_000, -61_000, 99_500]) {
        // Linhas cruzando emendas de chunk (múltiplos de 16) e de bacia (256).
        for (let x = -2 * PASSO_BACIA; x <= 2 * PASSO_BACIA; x += 0.5) {
          const a = temperaturaMedia(x, z0, s);
          const b = temperaturaMedia(x + 0.5, z0, s);
          // A encosta esfria até 2× mais rápido no frio (GL1b): o teto escala junto.
          expect(Math.abs(b - a)).toBeLessThan(0.6 * FATOR_ALTITUDE_MAX);
        }
        for (let k = -4; k <= 4; k++) {
          const xe = k * TAMANHO_CHUNK * 16;
          const ze = z0 + k * TAMANHO_CHUNK;
          for (const e of [1e-6, 1e-3]) {
            expect(Math.abs(temperaturaMedia(xe - e, ze, s) - temperaturaMedia(xe + e, ze, s))).toBeLessThan(1e-2);
            expect(Math.abs(temperaturaMedia(xe, ze - e, s) - temperaturaMedia(xe, ze + e, s))).toBeLessThan(1e-2);
          }
        }
      }
    }
  });

  it('é pura: mesma resposta em qualquer ordem, sem estado entre chamadas', () => {
    const pontos: Array<[number, number, number]> = [
      [0, 0, SEMENTE_MUNDO], [100_000, -100_000, 42], [-3, 50_000, 7], [12_345, 67_890, SEMENTE_MUNDO],
    ];
    const ida = pontos.map(([x, z, s]) => temperaturaDoLugar(x, z, s));
    const volta = [...pontos].reverse().map(([x, z, s]) => temperaturaDoLugar(x, z, s)).reverse();
    expect(volta).toEqual(ida);
  });
});
