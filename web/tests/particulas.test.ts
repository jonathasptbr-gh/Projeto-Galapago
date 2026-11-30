import { describe, expect, it } from 'vitest';
import { coberturaDeCopa, intensidadesDe, topoDaCopa } from '../src/particulas_view';
import { criarNuvens } from '../src/nuvens';
import type { EstadoClima } from '../src/sim/clima';

function clima(parcial: Partial<EstadoClima> = {}): EstadoClima {
  return {
    tipo: 'nublado',
    rotulo: 'nublado',
    nuvens: 0.5,
    precipitacao: 0,
    chuva: 0,
    neve: 0,
    vento: 0.6,
    neblina: 0.1,
    temperatura: 18,
    ...parcial,
  };
}

describe('intensidade das partículas', () => {
  it('céu limpo não tem chuva nem neve', () => {
    const i = intensidadesDe(clima(), 0);
    expect(i.chuva).toBe(0);
    expect(i.neve).toBe(0);
  });

  it('chuva forte satura e não vira neve', () => {
    const i = intensidadesDe(clima({ chuva: 0.95, neve: 0, precipitacao: 0.95 }), 2);
    expect(i.chuva).toBeCloseTo(1, 6);
    expect(i.neve).toBe(0);
  });

  it('a densidade da chuva acompanha a precipitação (chuva < tempestade)', () => {
    const chuva = intensidadesDe(clima({ chuva: 0.55 }), 0).chuva;
    const tempestade = intensidadesDe(clima({ chuva: 0.95 }), 0).chuva;
    const garoa = intensidadesDe(clima({ chuva: 0.2 }), 0).chuva;
    expect(garoa).toBeLessThan(chuva);
    expect(chuva).toBeLessThan(tempestade);
    expect(tempestade).toBeCloseTo(1, 6);
    expect(chuva).toBeGreaterThan(0.5);
  });

  it('neve vem do canal sólido e é independente da chuva', () => {
    const i = intensidadesDe(clima({ chuva: 0, neve: 0.49, precipitacao: 0.49 }), 3);
    expect(i.neve).toBeCloseTo(0.5, 6);
    expect(i.chuva).toBe(0);
  });

  it('folhas: outono cheio, inverno zero, verão quase nada', () => {
    const outono = intensidadesDe(clima({ vento: 0.6 }), 2).folhas;
    const inverno = intensidadesDe(clima(), 3).folhas;
    const verao = intensidadesDe(clima({ vento: 0.6 }), 1).folhas;
    expect(outono).toBeGreaterThan(0.5);
    expect(inverno).toBe(0);
    expect(verao).toBeLessThan(0.1);
  });

  it('o vento aumenta as folhas', () => {
    const calmo = intensidadesDe(clima({ vento: 0.4 }), 2).folhas;
    const vendaval = intensidadesDe(clima({ vento: 2.0 }), 2).folhas;
    expect(vendaval).toBeGreaterThan(calmo);
    expect(vendaval).toBeLessThanOrEqual(1);
  });
});

describe('topo da copa (onde as folhas nascem)', () => {
  it('segue a espécie e a escala', () => {
    expect(topoDaCopa({ especie: 'mata' })).toBeCloseTo(3.9, 6);
    expect(topoDaCopa({ especie: 'arvoreta' })).toBeCloseTo(2.3, 6);
    expect(topoDaCopa({ especie: 'emergente', escala: 2 })).toBeCloseTo(11.4, 6);
    expect(topoDaCopa({})).toBeCloseTo(3.9, 6);
  });

  it('espécie desconhecida cai na mata, sem NaN', () => {
    expect(Number.isFinite(topoDaCopa({ especie: 'palmeira' }))).toBe(true);
    expect(topoDaCopa({ especie: 'inexistente' })).toBeCloseTo(3.9, 6);
  });
});

describe('cobertura de copa', () => {
  const arvores = [{ x: 0, z: 0, raio: 3 }];

  it('debaixo da copa é 1, na borda é 0, no meio é 0,5', () => {
    expect(coberturaDeCopa(arvores, 0, 0)).toBe(1);
    expect(coberturaDeCopa(arvores, 3, 0)).toBe(0);
    expect(coberturaDeCopa(arvores, 1.5, 0)).toBeCloseTo(0.5, 6);
    expect(coberturaDeCopa(arvores, 10, 10)).toBe(0);
  });

  it('sem árvores não há copa', () => {
    expect(coberturaDeCopa([], 0, 0)).toBe(0);
  });

  it('duas copas sobrepostas ficam na maior cobertura', () => {
    const duas = [
      { x: 0, z: 0, raio: 4 },
      { x: 2, z: 0, raio: 4 },
    ];
    expect(coberturaDeCopa(duas, 1, 0)).toBeCloseTo(0.75, 6);
  });
});

describe('máscara de nuvem', () => {
  it('a textura nasce no tamanho certo e emenda em loop', () => {
    const nuvem = criarNuvens();
    const tex = nuvem.tNuvem.value as unknown as { image: { width: number; height: number; data: Uint8Array } };
    expect(tex.image.width).toBe(128);
    expect(tex.image.height).toBe(128);
    const d = tex.image.data;
    let maiorSalto = 0;
    for (let y = 0; y < 128; y++) {
      maiorSalto = Math.max(maiorSalto, Math.abs(d[y * 128] - d[y * 128 + 127]));
    }
    // A primeira e a última coluna são vizinhas no loop: não pode haver corte.
    expect(maiorSalto).toBeLessThan(40);
  });
});
