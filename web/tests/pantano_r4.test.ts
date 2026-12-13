import { describe, expect, it } from 'vitest';
import { aguaEm, descreverBacia, hidroEm } from '../src/sim/mapa/hidrografia';
import { baseJogo } from '../src/sim/mapa/relevo';
import { Superficie } from '../src/sim/superficie';
import { nevoaDoPantano, pesoDaHora } from '../src/sim/pantano';
import type { EstadoClima } from '../src/sim/clima';

/**
 * R4 — pântano completo: banhado em parte da volta de todo lago (anel inteiro
 * no terminal-pântano), poças fixas nele, chão úmido o tempo todo, lama que
 * atrasa 25% e névoa baixa de madrugada e manhã cedo (só visual).
 */
const BACIAS: Array<[number, number, number]> = [];
for (const s of [42, 7]) for (let gz = -2; gz <= 2; gz++) for (let gx = -2; gx <= 2; gx++) BACIAS.push([s, gx, gz]);

/**
 * Fração da volta do lago, a 3 u da beira, com banhado > 0,3. N4: a beira
 * segue o relevo (braços e pontas), então cada raio anda do centro até o
 * contorno ficar 3 u fora (era o círculo de raio + 3).
 */
function voltaComBanhado(s: number, gx: number, gz: number): number {
  const b = descreverBacia(gx, gz, s, baseJogo);
  let n = 0;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    let r = b.raioLago * 0.5;
    while (r < b.raioLago * 2.2 && aguaEm(b.lagoX + r * Math.cos(a), b.lagoZ + r * Math.sin(a), s, baseJogo).borda > -3) r += 0.25;
    const x = b.lagoX + r * Math.cos(a), z = b.lagoZ + r * Math.sin(a);
    if (hidroEm(x, z, s, baseJogo).banhado > 0.3) n++;
  }
  return n / 72;
}

describe('pântano R4 — banhado e poças em volta dos lagos', () => {
  it('todo lago tem banhado em parte da volta; o terminal-pântano, na volta inteira', () => {
    const comuns: number[] = [];
    for (const [s, gx, gz] of BACIAS) {
      const f = voltaComBanhado(s, gx, gz);
      if (descreverBacia(gx, gz, s, baseJogo).pantano) expect(f, `${s} ${gx},${gz}`).toBeGreaterThan(0.95);
      else comuns.push(f);
    }
    expect(comuns.length).toBeGreaterThan(20);
    comuns.sort((a, b) => a - b);
    // Medido (sementes 42 e 7): mediana ~0,45, de ~0,1 a ~0,75.
    const mediana = comuns[Math.floor(comuns.length / 2)];
    expect(mediana).toBeGreaterThan(0.25);
    expect(mediana).toBeLessThan(0.65);
    expect(comuns.filter((f) => f > 0.02).length / comuns.length).toBeGreaterThan(0.85);
    expect(comuns.filter((f) => f > 0.9).length).toBe(0);
  });

  it('longe dos lagos não há banhado', () => {
    for (const [s, gx, gz] of BACIAS.slice(0, 9)) {
      const b = descreverBacia(gx, gz, s, baseJogo);
      const longe = b.pantano ? 26 : b.raioLago + 13;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const x = b.lagoX + longe * Math.cos(a), z = b.lagoZ + longe * Math.sin(a);
        const h = hidroEm(x, z, s, baseJogo);
        // Outro lago pode estar perto: só conta onde a água mais perto é deste.
        if (h.distAgua < 12) continue;
        expect(h.banhado, `${s} ${gx},${gz} ${i}`).toBeLessThan(0.05);
      }
    }
  });

  it('as poças do banhado são água de lago parada, rasa e no nível dele', () => {
    let pocas = 0, noBanhado = 0;
    for (const [s, gx, gz] of BACIAS) {
      const b = descreverBacia(gx, gz, s, baseJogo);
      const R = b.pantano ? 23 : b.raioLago + 11;
      for (let dz = -R; dz <= R; dz += 0.5) for (let dx = -R; dx <= R; dx += 0.5) {
        const r = Math.hypot(dx, dz);
        if (r < b.raioLago * 1.25 || r > R) continue;
        const x = b.lagoX + dx, z = b.lagoZ + dz;
        const e = aguaEm(x, z, s, baseJogo);
        if (e.agua?.tipo !== 'lago' || Math.abs(e.agua.nivel - b.nivelLago) > 1e-9) continue;
        pocas++;
        expect(e.agua.declive).toBe(0);
        // N5: lagoa — rasa na beira (5 cm), espelho aberto no miolo (até
        // `FUNDO_LAGOA`, 0,32 u, além do raso do junco); a criatura não nada.
        expect(e.agua.nivel - e.chao).toBeLessThan(0.36);
        // Decididas pelo banhado no centro; a borda pode passar do fim do trecho.
        if (hidroEm(x, z, s, baseJogo).banhado > 0.05) noBanhado++;
      }
    }
    // Medido: alguns milhares de amostras de 0,5 u nas 50 bacias.
    expect(pocas).toBeGreaterThan(500);
    expect(noBanhado / pocas).toBeGreaterThan(0.9);
  });
});

const CLIMA_SECO = { nuvens: 0.05, precipitacao: 0, chuva: 0, neve: 0, vento: 0.5, neblina: 0.02, temperatura: 20, tipo: 'limpo', rotulo: 'limpo' } as unknown as EstadoClima;

describe('pântano R4 — chão úmido e lama', () => {
  function superficie(banhado: number): Superficie {
    const largura = 4, altura = 4;
    return new Superficie({ origem: { x0: 0, z0: 0 } }, {
      largura, altura, celulas: Array(altura).fill('....'), banhado: new Float32Array(largura * altura).fill(banhado),
    });
  }

  it('no banhado o chão não seca abaixo do piso, nem com sol por dias', () => {
    // N1: o piso é cheio (0,8: casca de lama) só nos baixos, ~1/3 do chão;
    // entre eles fica em 0,35 × 0,8 (úmido e escuro, sem a casca).
    const L = 40;
    const s = new Superficie({ origem: { x0: 0, z0: 0 } }, {
      largura: L, altura: L, celulas: Array(L).fill('.'.repeat(L)), banhado: new Float32Array(L * L).fill(1),
    });
    const medir = (): { min: number; baixos: number } => {
      let min = Infinity, baixos = 0, n = 0;
      for (let z = 0.25; z < L; z += 0.5) for (let x = 0.25; x < L; x += 0.5) {
        const u = s.amostrar(x, z).umidade;
        min = Math.min(min, u);
        if (u > 0.79) baixos++;
        n++;
      }
      return { min, baixos: baixos / n };
    };
    const antes = medir();
    expect(antes.min).toBeGreaterThan(0.27);
    expect(antes.baixos).toBeGreaterThan(0.15);
    expect(antes.baixos).toBeLessThan(0.5);
    for (let i = 0; i < 100; i++) s.passo(3600, CLIMA_SECO, 1);
    const depois = medir();
    expect(depois.min).toBeGreaterThan(0.27);
    expect(depois.baixos).toBeCloseTo(antes.baixos, 5);
    const seco = superficie(0);
    for (let i = 0; i < 10; i++) seco.passo(3600, CLIMA_SECO, 1);
    expect(seco.amostrar(2, 2).umidade).toBe(0);
  });

  it('a lama do banhado cheio atrasa a marcha 25%; fora dele, nada', () => {
    expect(superficie(1).fatorVelocidade(2, 2)).toBeCloseTo(0.75, 5);
    expect(superficie(0).fatorVelocidade(2, 2)).toBe(1);
    expect(superficie(0.05).fatorVelocidade(2, 2)).toBe(1);
    const meio = superficie(0.3).fatorVelocidade(2, 2);
    expect(meio).toBeGreaterThan(0.75);
    expect(meio).toBeLessThan(1);
  });
});

describe('pântano R4 — névoa (só visual)', () => {
  const t = (dia: number, hora: number) => ({ dia, hora, nascer: 6, porDoSol: 18 });
  const NEBLINA = { neblina: 0.8, precipitacao: 0.05, nuvens: 0.55 };
  const LIMPO = { neblina: 0.02, precipitacao: 0, nuvens: 0.03 };

  it('madrugada e manhã cedo cheias, um resto à noite, nada de dia', () => {
    expect(pesoDaHora(t(0, 5.5))).toBeGreaterThan(0.9);
    expect(pesoDaHora(t(0, 6.8))).toBeGreaterThan(0.9);
    expect(pesoDaHora(t(0, 12))).toBe(0);
    expect(pesoDaHora(t(0, 15))).toBe(0);
    const noite = pesoDaHora(t(0, 23));
    expect(noite).toBeGreaterThan(0.3);
    expect(noite).toBeLessThan(0.6);
    expect(pesoDaHora(t(0, 1))).toBeCloseTo(noite, 5);
  });

  it('sem banhado, nada; com neblina, toda manhã; com tempo limpo, cerca de metade', () => {
    expect(nevoaDoPantano(0, t(3, 6), NEBLINA)).toBe(0);
    let comNeblina = 0, limpas = 0;
    for (let dia = 0; dia < 400; dia++) {
      if (nevoaDoPantano(1, t(dia, 6), NEBLINA) > 0.5) comNeblina++;
      if (nevoaDoPantano(1, t(dia, 6), LIMPO) > 0.3) limpas++;
      expect(nevoaDoPantano(1, t(dia, 13), NEBLINA)).toBe(0);
    }
    expect(comNeblina).toBe(400);
    expect(limpas / 400).toBeGreaterThan(0.3);
    expect(limpas / 400).toBeLessThan(0.6);
  });

  it('a noite e a manhã seguinte são o mesmo sorteio', () => {
    for (let dia = 0; dia < 50; dia++) {
      const noite = nevoaDoPantano(1, t(dia, 22), LIMPO) > 0;
      const manha = nevoaDoPantano(1, t(dia + 1, 6), LIMPO) > 0;
      expect(noite).toBe(manha);
    }
  });
});
