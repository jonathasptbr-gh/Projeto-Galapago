import { describe, expect, it } from 'vitest';
import {
  BEIRA_CHEIA, LIMIAR_MARGEM_POCA, RAIO_ZONA_CHEIA, TOLERANCIA_NIVEL_CHEIA, celulaDaCheia, obraMargemDaGrade,
  profundidadeCheia, profundidadePlana, suavizarProfundidade, zonaDaCheia,
} from '../src/sim/agua_poca';

/** A margem da grade inteira de uma vez (a obra em pedaços, drenada). */
function margemDaGrade(prof: ArrayLike<number>, lado: number, linhas: number, passo: number): Float32Array {
  const obra = obraMargemDaGrade(prof, lado, linhas, passo);
  for (;;) {
    const r = obra.next();
    if (r.done) return r.value;
  }
}

describe('A7f: zona da cheia', () => {
  it('marca as células até o raio do rio com o maior nível vizinho', () => {
    const largura = 12, altura = 5;
    const niveis = new Map([[2 * largura + 3, 1.0], [2 * largura + 4, 1.2]]);
    const zona = zonaDaCheia(niveis.keys(), (i) => niveis.get(i)!, largura, altura);
    expect(zona[2 * largura + 3]).toBeCloseTo(1.2);
    expect(zona[0 * largura + 1]).toBeCloseTo(1.0); // só o rio de 1,0 alcança
    expect(zona[2 * largura + 3 + RAIO_ZONA_CHEIA + 1 + 1]).toBe(-Infinity);
    expect(zona[2 * largura + 4 + RAIO_ZONA_CHEIA]).toBeCloseTo(1.2);
  });

  it('a película mais alta que o rio não conta como cheia', () => {
    expect(celulaDaCheia(1.0, 1.0)).toBe(true);
    expect(celulaDaCheia(0.95, 1.0)).toBe(true);
    expect(celulaDaCheia(1.0 + TOLERANCIA_NIVEL_CHEIA * 3, 1.0)).toBe(false);
    expect(celulaDaCheia(1.0, -Infinity)).toBe(false);
  });
});

describe('A7f: profundidade da margem na cheia', () => {
  it('sem cheia fica a das poças', () => {
    expect(profundidadeCheia(1.1, 1.0, 0.02, 0)).toBe(0.02);
  });

  it('na cheia vale o plano do nível contra o chão fino, sem baixar a faixa alagada', () => {
    // Água rasa na célula (1 cm) e chão fino 8 cm abaixo do nível: a poça limitava a 2 cm.
    const plana = profundidadePlana(1.08, 1.0, 0.01, 0.01);
    expect(plana).toBeLessThan(0.03);
    expect(profundidadeCheia(1.08, 1.0, plana, 1)).toBeCloseTo(0.08);
    // Chão fino acima do nível onde a simulação alagou: a faixa continua.
    expect(profundidadeCheia(1.0, 1.05, 0.02, 1)).toBe(0.02);
  });

  it('a beira da cheia sai curva, não no desenho das células', () => {
    // Treliça de 0,5 u sobre uma rampa circular: o nível cruza o chão num
    // círculo de raio 4 u. A profundidade das poças (interpolada por célula)
    // e a da cheia (plano) dão margens; a da cheia acompanha o círculo.
    const lado = 25, passo = 0.5, c = 12;
    const chao = (x: number, z: number): number => 0.05 * (Math.hypot(x - c, z - c) * passo - 4);
    const prof = new Float32Array(lado * lado);
    for (let z = 0; z < lado; z++) for (let x = 0; x < lado; x++) {
      prof[z * lado + x] = profundidadeCheia(0, chao(x, z), Math.min(0.01, -chao(x, z)), 1);
    }
    const m = margemDaGrade(suavizarProfundidade(prof, new Float32Array(lado * lado).fill(1), lado, lado), lado, lado, passo);
    // Raio de cada travessia da margem (troca de sinal entre vizinhos em x e z).
    const raios: number[] = [];
    for (let z = 0; z < lado; z++) for (let x = 0; x < lado; x++) {
      for (const [dx, dz] of [[1, 0], [0, 1]] as const) {
        if (x + dx >= lado || z + dz >= lado) continue;
        const a = m[z * lado + x], b = m[(z + dz) * lado + x + dx];
        if ((a > 0) === (b > 0)) continue;
        const t = a / (a - b);
        raios.push(Math.hypot(x + dx * t - c, z + dz * t - c) * passo);
      }
    }
    expect(raios.length).toBeGreaterThan(20);
    // Um círculo: todas as travessias no mesmo raio (±0,1 u). O raio fica um
    // pouco para dentro dos 4 u (limiar e desfoque, como nas poças).
    expect(Math.max(...raios) - Math.min(...raios)).toBeLessThan(0.2);
    const medio = raios.reduce((s, r) => s + r, 0) / raios.length;
    expect(medio).toBeGreaterThan(3);
    expect(medio).toBeLessThan(4);
    expect(LIMIAR_MARGEM_POCA).toBeLessThan(BEIRA_CHEIA);
  });
});
