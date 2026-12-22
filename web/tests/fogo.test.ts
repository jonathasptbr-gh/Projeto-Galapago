/**
 * Fogo de grade (P27, decisões do operador 2026-12-04): ficha de combustível,
 * ignição, espalhamento por material/umidade/vento, barreiras, chuva, água,
 * rebrota em sucessão pela estação e continuidade na troca de janela.
 */
import { describe, expect, it } from 'vitest';
import fonte from '../../dados/fogo.json';
import copia from '../src/data/fogo.json';
import { Agua } from '../src/sim/agua';
import {
  AMBIENTE_NEUTRO,
  type AmbienteFogo,
  type BiomaFogo,
  Fogo,
  PADRAO,
  biomaFogoDoRotulo,
  crescimentoDaEstacao,
  fichaDaCelula,
  securaDoTempo,
} from '../src/sim/fogo';

const SECO: AmbienteFogo = { ...AMBIENTE_NEUTRO, secura: 0.9 };

/** Alcance sem limite prático: testa o espalhamento em si (o fogo seco futuro). */
const SEM_LIMITE = { foco: { raio_verde: 500 } };

function grade(
  w: number,
  h: number,
  bioma: BiomaFogo | ((x: number, z: number) => BiomaFogo),
  arvore: string | null = null,
  cfg: unknown = SEM_LIMITE,
): Fogo {
  const f = new Fogo(w, h, [0, 0], 7, cfg);
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const b = typeof bioma === 'function' ? bioma(x, z) : bioma;
      f.definirCelula({ x, y: z }, fichaDaCelula(b, b === 'agua' ? null : arvore));
    }
  }
  return f;
}

function rodar(f: Fogo, segundos: number, amb: AmbienteFogo = SECO, agua?: Agua): void {
  for (let t = 0; t < segundos; t += 0.25) f.passo(0.25, amb, agua);
}

function queimadas(f: Fogo, filtro: (x: number, z: number) => boolean = () => true): number {
  let n = 0;
  for (let i = 0; i < f.calor.length; i++) {
    const x = i % f.largura, z = Math.floor(i / f.largura);
    if (filtro(x, z) && (f.calor[i] > 0 || f.queimado[i] > 0)) n++;
  }
  return n;
}

describe('ficha de combustível e dados', () => {
  it('dados/fogo.json é igual à cópia do web e tem as seções do PADRAO', () => {
    expect(copia).toEqual(fonte);
    for (const k of Object.keys(PADRAO)) expect(fonte).toHaveProperty(k);
    expect(fonte.camadas.capim.rebrota_dias).toBeLessThan(fonte.camadas.arbusto.rebrota_dias);
    expect(fonte.camadas.arbusto.rebrota_dias).toBe(7);
    expect(fonte.camadas.arvore.rebrota_dias).toBe(28);
  });

  it('ficha por bioma e vegetação; rótulos do mapa viram biomas de design', () => {
    const f = fichaDaCelula('floresta', 'mata', true);
    expect(f.arvore).toBe(1);
    expect(f.arbusto).toBeGreaterThan(fichaDaCelula('floresta').arbusto);
    expect(fichaDaCelula('agua')).toEqual({ capim: 0, arbusto: 0, arvore: 0, umidade: 1 });
    expect(fichaDaCelula('campo', 'arvoreta').arvore).toBeLessThan(1);
    expect(biomaFogoDoRotulo('montanha')).toBe('serra');
    expect(biomaFogoDoRotulo('planicie')).toBe('campo');
    expect(biomaFogoDoRotulo('oceano')).toBe('agua');
    expect(biomaFogoDoRotulo('pantano')).toBe('pantano');
  });

  it('secura e crescimento pela estação', () => {
    expect(securaDoTempo(1, 0.5)).toBeGreaterThan(securaDoTempo(0, 0.5));
    expect(securaDoTempo(0, 0.5)).toBeGreaterThan(securaDoTempo(3, 0.5));
    expect(securaDoTempo(2, 1)).toBeGreaterThan(securaDoTempo(2, 0));
    expect(securaDoTempo(1, 0.5, 1)).toBe(0);
    expect(crescimentoDaEstacao(0)).toBeGreaterThan(crescimentoDaEstacao(1));
    expect(crescimentoDaEstacao(2)).toBeLessThan(crescimentoDaEstacao(1));
    expect(crescimentoDaEstacao(3)).toBe(0);
    // Chamadas a cada quadro: a configuração é mesclada uma vez por objeto.
    let leituras = 0;
    const cfg = new Proxy({ secura_por_estacao: [0.1, 0.2, 0.3, 0.4] }, {
      ownKeys: (alvo) => (leituras++, Reflect.ownKeys(alvo)),
    });
    for (let i = 0; i < 5; i++) {
      expect(securaDoTempo(1, 0.5, 0, cfg)).toBe(0.2);
      crescimentoDaEstacao(1, cfg);
    }
    expect(leituras).toBe(1);
    expect(securaDoTempo(1, 0.5, 0, { secura_por_estacao: [0, 0.7, 0, 0] })).toBe(0.7);
  });
});

describe('ignição e espalhamento', () => {
  it('campo seco: o fogo acende e se espalha', () => {
    const f = grade(20, 20, 'campo');
    expect(f.acender({ x: 10, y: 10 }, SECO)).toBe(true);
    rodar(f, 6);
    expect(queimadas(f)).toBeGreaterThan(20);
  });

  it('capim seco queima mais rápido que a floresta', () => {
    const campo = grade(30, 30, 'campo');
    const mata = grade(30, 30, 'floresta', 'mata');
    campo.acender({ x: 15, y: 15 }, SECO);
    mata.acender({ x: 15, y: 15 }, SECO);
    rodar(campo, 5);
    rodar(mata, 5);
    expect(queimadas(campo)).toBeGreaterThan(queimadas(mata) * 1.5);
  });

  it('margem e pântano não acendem nem em verão seco', () => {
    for (const b of ['margem', 'pantano'] as const) {
      const f = grade(5, 5, b);
      expect(f.acender({ x: 2, y: 2 }, { ...SECO, secura: 1 })).toBe(false);
    }
  });

  it('a faixa de água (sem combustível) é aceiro: o fogo não passa', () => {
    const f = grade(30, 12, (x) => (x === 14 || x === 15 ? 'agua' : 'campo'));
    f.acender({ x: 5, y: 6 }, SECO);
    rodar(f, 30);
    expect(queimadas(f, (x) => x < 14)).toBeGreaterThan(100);
    expect(queimadas(f, (x) => x > 15)).toBe(0);
  });

  it('faixa de margem também barra', () => {
    const f = grade(30, 12, (x) => (x >= 13 && x <= 15 ? 'margem' : 'campo'));
    f.acender({ x: 5, y: 6 }, SECO);
    rodar(f, 30);
    expect(queimadas(f, (x) => x > 15)).toBe(0);
  });

  it('removerCombustivel (aterro, cratera) faz aceiro', () => {
    const f = grade(30, 12, 'campo');
    for (let z = 0; z < 12; z++) for (const x of [14, 15]) f.removerCombustivel({ x, y: z });
    f.acender({ x: 5, y: 6 }, SECO);
    rodar(f, 20);
    expect(queimadas(f, (x) => x > 15)).toBe(0);
  });

  it('o vento empurra a frente: anda mais a favor que contra', () => {
    const f = grade(41, 11, 'campo');
    f.acender({ x: 20, y: 5 }, SECO);
    rodar(f, 6, { ...SECO, vento: { x: 0.6, y: 0 } });
    const leste = queimadas(f, (x) => x > 20), oeste = queimadas(f, (x) => x < 20);
    expect(leste).toBeGreaterThan(oeste * 2);
  });

  it('vento forte apaga um foco pequeno de capim', () => {
    const f = grade(9, 9, 'campo');
    f.acender({ x: 4, y: 4 }, SECO);
    rodar(f, 1, { ...SECO, secura: 0.3, vento: { x: 0, y: 0.9 } });
    const calmo = grade(9, 9, 'campo');
    calmo.acender({ x: 4, y: 4 }, SECO);
    rodar(calmo, 1, { ...SECO, secura: 0.3 });
    expect(f.calor[f.indice({ x: 4, y: 4 })]).toBe(0);
    expect(calmo.queimando()).toBeGreaterThan(0);
  });

  it('chuva apaga e impede o espalhamento', () => {
    const f = grade(20, 20, 'campo');
    f.acender({ x: 10, y: 10 }, SECO);
    rodar(f, 1);
    rodar(f, 6, { ...SECO, chuva: 1 });
    expect(f.queimando()).toBe(0);
    expect(queimadas(f)).toBeLessThan(25);
    expect(f.acender({ x: 2, y: 2 }, { ...SECO, chuva: 1 })).toBe(false);
  });

  it('neve impede acender', () => {
    const f = grade(5, 5, 'campo');
    expect(f.acender({ x: 2, y: 2 }, { ...AMBIENTE_NEUTRO, secura: 0.1, neve: 1 })).toBe(false);
  });

  it('a água de grade apaga a célula e não deixa acender', () => {
    const f = grade(10, 10, 'campo');
    const agua = new Agua(10, 10);
    f.acender({ x: 5, y: 5 }, SECO);
    agua.adicionarAgua({ x: 5, y: 5 }, 0.5, 1.5);
    f.passo(0.2, SECO, agua);
    expect(f.calor[f.indice({ x: 5, y: 5 })]).toBe(0);
    expect(f.acender({ x: 5, y: 5 }, SECO, agua)).toBe(false);
  });

  it('determinístico: mesma entrada, mesmos arrays', () => {
    const a = grade(25, 25, 'floresta', 'arvoreta');
    const b = grade(25, 25, 'floresta', 'arvoreta');
    for (const f of [a, b]) {
      f.acender({ x: 12, y: 12 }, SECO);
      rodar(f, 12, { ...SECO, vento: { x: 0.3, y: -0.2 } });
    }
    expect(Array.from(a.calor)).toEqual(Array.from(b.calor));
    expect(Array.from(a.queimado)).toEqual(Array.from(b.queimado));
    expect(Array.from(a.resta.arvore)).toEqual(Array.from(b.resta.arvore));
  });

  it('o limiar da célula é o mesmo em grades de origens diferentes (desvio por célula de mundo)', () => {
    const a = new Fogo(10, 10, [0, 0], 3), b = new Fogo(10, 10, [4, -2], 3);
    for (const f of [a, b]) for (let i = 0; i < 100; i++) f.definirCelula({ x: i % 10, y: Math.floor(i / 10) }, fichaDaCelula('campo'));
    // mundo (6, 3): a (6,3), b (2,5)
    expect(a.limiar(a.indice({ x: 6, y: 3 }), 0.2)).toBe(b.limiar(b.indice({ x: 2, y: 5 }), 0.2));
  });
});

describe('vegetação verde: alcance limitado a partir do foco', () => {
  const VERDE = {};
  const alcanceMax = 2.5 * (1 + 0.8) + 0.7 + 0.01; // raio, vento máximo e desvio

  function longeDoFoco(f: Fogo, fx: number, fz: number): number {
    let maior = 0;
    for (let i = 0; i < f.calor.length; i++) {
      if (f.calor[i] <= 0 && f.queimado[i] <= 0) continue;
      const x = i % f.largura, z = Math.floor(i / f.largura);
      maior = Math.max(maior, Math.hypot(x - fx, z - fz));
    }
    return maior;
  }

  for (const [nome, bioma, arvore] of [['campo seco', 'campo', null], ['mata', 'floresta', 'mata']] as const) {
    it(`${nome}: queima uma pequena região em volta do foco e apaga`, () => {
      const f = grade(30, 30, bioma, arvore, VERDE);
      f.acender({ x: 15, y: 15 }, SECO);
      rodar(f, 120, { ...SECO, secura: 1 });
      const n = queimadas(f);
      console.log(`[foco verde] ${nome}: ${n} células, mais longe ${longeDoFoco(f, 15, 15).toFixed(2)}`);
      expect(n).toBeGreaterThanOrEqual(5);
      expect(n).toBeLessThanOrEqual(40);
      expect(longeDoFoco(f, 15, 15)).toBeLessThanOrEqual(2.5 + 0.7 + 0.01);
      expect(f.queimando()).toBe(0);
      expect(f.focosVivos()).toBe(0);
    });
  }

  it('o vento estica o alcance a favor dele', () => {
    const f = grade(31, 15, 'campo', null, VERDE);
    f.acender({ x: 15, y: 7 }, SECO);
    rodar(f, 60, { ...SECO, secura: 1, vento: { x: 0.6, y: 0 } });
    let leste = 0, oeste = 0;
    for (let i = 0; i < f.calor.length; i++) {
      if (f.queimado[i] <= 0 && f.calor[i] <= 0) continue;
      const x = i % f.largura;
      leste = Math.max(leste, x - 15);
      oeste = Math.max(oeste, 15 - x);
    }
    expect(leste).toBeGreaterThan(oeste);
    expect(leste).toBeLessThanOrEqual(alcanceMax);
  });

  it('rastro: cada célula acesa é um foco próprio, cada um limitado', () => {
    const f = grade(40, 15, 'campo', null, VERDE);
    for (let x = 5; x <= 30; x += 5) f.acender({ x, y: 7 }, SECO);
    expect(f.focosVivos()).toBe(6);
    rodar(f, 90, { ...SECO, secura: 1 });
    for (let i = 0; i < f.calor.length; i++) {
      if (f.queimado[i] <= 0) continue;
      expect(Math.abs(Math.floor(i / f.largura) - 7)).toBeLessThanOrEqual(3);
    }
    expect(f.focosVivos()).toBe(0);
  });
});

describe('depois do fogo', () => {
  it('estados: queimando → carbonizada (árvore) / cinza (capim) → rebrota → viva', () => {
    const f = grade(3, 3, 'floresta', 'mata');
    const c = { x: 1, y: 1 };
    f.acender(c, SECO);
    expect(f.estado(c)).toBe('queimando');
    rodar(f, 60, { ...SECO, secura: 1 });
    expect(f.queimando()).toBe(0);
    expect(f.estado(c)).toBe('carbonizada');
    const campo = grade(3, 3, 'campo');
    campo.acender(c, SECO);
    rodar(campo, 10);
    expect(campo.estado(c)).toBe('cinza');
    // Rebrota: 1 dia de jogo a crescimento 1 → capim pela metade de volta.
    campo.passo(1, { ...AMBIENTE_NEUTRO, dias: 2, crescimento: 1 });
    expect(campo.estado(c)).toBe('rebrota');
    campo.passo(1, { ...AMBIENTE_NEUTRO, dias: 30, crescimento: 1 });
    expect(campo.estado(c)).toBe('viva');
  });

  it('sucessão: capim volta primeiro; árvore em ~1 mês; inverno parado; primavera mais rápida', () => {
    const queimar = (): Fogo => {
      const f = grade(1, 1, 'floresta', 'mata');
      f.acender({ x: 0, y: 0 }, SECO);
      rodar(f, 60, { ...SECO, secura: 1 });
      return f;
    };
    const f = queimar();
    f.passo(1, { ...AMBIENTE_NEUTRO, dias: 2, crescimento: 1 });
    expect(f.resta.capim[0]).toBeGreaterThan(0.3 * f.carga.capim[0]);
    expect(f.resta.arvore[0]).toBe(0);
    f.passo(1, { ...AMBIENTE_NEUTRO, dias: 40, crescimento: 1 });
    expect(f.resta.arvore[0]).toBeCloseTo(f.carga.arvore[0], 5);

    const inverno = queimar();
    inverno.passo(1, { ...AMBIENTE_NEUTRO, dias: 20, crescimento: crescimentoDaEstacao(3) });
    expect(inverno.resta.capim[0]).toBe(0);

    const prim = queimar(), out = queimar();
    prim.passo(1, { ...AMBIENTE_NEUTRO, dias: 10, crescimento: crescimentoDaEstacao(0) });
    out.passo(1, { ...AMBIENTE_NEUTRO, dias: 10, crescimento: crescimentoDaEstacao(2) });
    expect(prim.resta.arvore[0] + prim.resta.arbusto[0]).toBeGreaterThan(out.resta.arvore[0] + out.resta.arbusto[0]);
  });

  it('troca de janela: fogo e queimada passam para a grade nova', () => {
    const a = grade(20, 20, 'campo');
    a.acender({ x: 18, y: 10 }, SECO);
    rodar(a, 1.5);
    expect(a.queimando()).toBeGreaterThan(0);
    const b = new Fogo(20, 20, [16, 0], 7);
    for (let i = 0; i < 400; i++) b.definirCelula({ x: i % 20, y: Math.floor(i / 20) }, fichaDaCelula('campo'));
    expect(b.copiarSobreposicaoDe(a, 16, 0)).toBe(4 * 20);
    for (let z = 0; z < 20; z++) {
      for (let x = 0; x < 4; x++) {
        expect(b.calor[b.indice({ x, y: z })]).toBe(a.calor[a.indice({ x: x + 16, y: z })]);
      }
    }
    expect(b.queimando()).toBeGreaterThan(0);
    const fogoA = new Fogo(20, 20, [0, 0], 7);
    expect(fogoA.copiarSobreposicaoDe(fogoA, 0, 0)).toBe(0);
  });
});
