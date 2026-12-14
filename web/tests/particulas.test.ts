import { describe, expect, it } from 'vitest';
import {
  AutoqualidadeParticulas,
  coberturaDeCopa,
  intensidadesDe,
  larguraPingo,
  pingosDeChuva,
  topoDaCopa,
  type ParticulasConfig,
} from '../src/particulas_view';
import { criarNuvens } from '../src/nuvens';
import { MetricaQuadros } from '../src/metrica_quadros';
import type { EstadoClima } from '../src/sim/clima';
import particulasJson from '../src/data/particulas.json';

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
    expect(Number.isFinite(topoDaCopa({ especie: 'salgueiro' }))).toBe(true);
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

describe('autoqualidade das partículas — FPS real (B3)', () => {
  const novo = () => AutoqualidadeParticulas.deConfig(particulasJson as unknown as ParticulasConfig);
  // Intervalos derivados dos limiares do JSON real, sem repetir os números.
  const lim = novo().limiares;
  const lento = 1000 / (lim.fpsBaixo - 8);
  const medio = 1000 / ((lim.fpsBaixo + lim.fpsAlto) / 2);
  const rapido = 1000 / (lim.fpsAlto + 8);

  /** O mesmo caminho do laço: métrica real → janela fechada → ajustarAuto. */
  function rodar(m: MetricaQuadros, q: AutoqualidadeParticulas, intervalos: number[]): void {
    for (const ms of intervalos) {
      if (m.registrar(ms) && m.fps !== null && m.duracaoJanelaMs !== null) {
        q.ajustarAuto(m.fps, m.duracaoJanelaMs / 1000);
      }
    }
  }
  const quadros = (ms: number, segundos: number) => Array(Math.ceil((segundos * 1000) / ms)).fill(ms);

  it('a configuração real é a dos dados (limiares coerentes)', () => {
    expect(lim.fpsBaixo).toBeLessThan(lim.fpsAlto);
    expect(lim.escalaBaixa).toBeGreaterThan(0);
    expect(lim.escalaBaixa).toBeLessThan(1);
    expect(lim.espera).toBeGreaterThan(0);
  });

  it('FPS baixo reduz só depois da espera, medida em tempo REAL', () => {
    const m = new MetricaQuadros();
    const q = novo();
    rodar(m, q, quadros(lento, lim.espera * 0.6));
    expect(q.escala).toBe(1);
    rodar(m, q, quadros(lento, lim.espera));
    expect(q.escala).toBe(lim.escalaBaixa);
  });

  it('histerese: entre os limiares mantém; acima do alto recupera a escala cheia', () => {
    const m = new MetricaQuadros();
    const q = novo();
    rodar(m, q, quadros(lento, lim.espera * 2));
    expect(q.escala).toBe(lim.escalaBaixa);
    rodar(m, q, quadros(medio, lim.espera * 3));
    expect(q.escala).toBe(lim.escalaBaixa);
    rodar(m, q, quadros(rapido, lim.espera * 2));
    expect(q.escala).toBe(1);
    rodar(m, q, quadros(medio, lim.espera * 3));
    expect(q.escala).toBe(1);
  });

  it('engasgos que o dt grampeado escondia agora reduzem a qualidade', () => {
    // 20 quadros rápidos + 1 travada de 600 ms, repetidos.
    const ciclo = [...Array(20).fill(1000 / 60), 600];
    const real = (ciclo.length * 1000) / ciclo.reduce((s, x) => s + x, 0);
    const grampeado = ciclo.length / ciclo.reduce((s, x) => s + Math.min(x / 1000, 0.1), 0);
    // O valor antigo ficava na zona de histerese (não reduzia); o real fica abaixo.
    expect(grampeado).toBeGreaterThan(lim.fpsBaixo);
    expect(real).toBeLessThan(lim.fpsBaixo);
    const m = new MetricaQuadros();
    const q = novo();
    rodar(m, q, Array(Math.ceil((lim.espera * 3 * 1000) / 934)).fill(ciclo).flat());
    expect(q.escala).toBe(lim.escalaBaixa);
  });

  it('ON e OFF não mudam pelo FPS; voltar a AUTO retoma o ajuste', () => {
    const m = new MetricaQuadros();
    const q = novo();
    q.definirModo('ligado');
    rodar(m, q, quadros(lento, lim.espera * 3));
    expect(q.escala).toBe(1);
    q.definirModo('desligado');
    rodar(m, q, quadros(lento, lim.espera * 3));
    expect(q.escala).toBe(1);
    expect(q.modoAtual).toBe('desligado');
    q.definirModo('auto');
    rodar(m, q, quadros(lento, lim.espera * 2));
    expect(q.escala).toBe(lim.escalaBaixa);
    q.definirModo('ligado');
    expect(q.escala).toBe(1);
  });

  it('REDUZIDO fixa a escala baixa e não sobe com FPS alto', () => {
    const m = new MetricaQuadros();
    const q = novo();
    q.definirModo('reduzido');
    expect(q.escala).toBe(lim.escalaBaixa);
    rodar(m, q, quadros(16, lim.espera * 3));
    expect(q.escala).toBe(lim.escalaBaixa);
    q.definirModo('ligado');
    expect(q.escala).toBe(1);
  });

  it('entrada inválida não conta tempo nem muda a escala', () => {
    const q = novo();
    q.ajustarAuto(Number.NaN, lim.espera * 2);
    q.ajustarAuto(5, -1);
    q.ajustarAuto(5, Number.POSITIVE_INFINITY);
    expect(q.escala).toBe(1);
    q.ajustarAuto(5, lim.espera * 0.5);
    expect(q.escala).toBe(1);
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

describe('A7e — chuva mais densa e visível', () => {
  const cfg = particulasJson.chuva;
  it('tempestade tem bem mais pingos que a chuva comum, e a garoa fica rala', () => {
    const i = (c: number) => intensidadesDe(clima({ chuva: c }), 0).chuva;
    const garoa = pingosDeChuva(cfg.max, i(0.2), 1, cfg.expoente);
    const chuva = pingosDeChuva(cfg.max, i(0.55), 1, cfg.expoente);
    const tempestade = pingosDeChuva(cfg.max, i(0.95), 1, cfg.expoente);
    // Antes (A7d): 700 × intensidade — chuva ~400, tempestade ~700.
    expect(chuva).toBeGreaterThan(800);
    expect(tempestade).toBeGreaterThan(chuva * 1.8);
    expect(tempestade).toBeGreaterThan(1800);
    expect(garoa).toBeLessThan(chuva / 3);
    // BAIXA (0,4) ainda passa a tempestade de antes em ALTA.
    expect(pingosDeChuva(cfg.max, i(0.95), 0.4, cfg.expoente)).toBeGreaterThan(700);
    expect(pingosDeChuva(cfg.max, Number.NaN, 1)).toBe(0);
  });

  it('o pingo é mais largo que a linha de 1 px e engrossa na tempestade', () => {
    const l = cfg.largura as [number, number];
    expect(larguraPingo(l, 0.2)).toBeGreaterThan(1);
    expect(larguraPingo(l, 1)).toBeCloseTo(l[1], 6);
    expect(larguraPingo(l, 1)).toBeGreaterThan(larguraPingo(l, 0.5));
  });
});
