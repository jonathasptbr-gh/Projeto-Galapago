import { describe, expect, it } from 'vitest';
import {
  NEVE_TRILHA,
  PADRAO,
  Superficie,
  type CopaCenario,
  type MapaSuperficie,
  type SuperficieConfig,
} from '../src/sim/superficie';
import { X0, Z0 } from '../src/sim/natureza';
import type { EstadoClima } from '../src/sim/clima';
import superficieJson from '../../dados/superficie.json';

const BASE = superficieJson as unknown as SuperficieConfig;
/**
 * Item 5 (dia de ~6,4 min, era 24 min): as taxas em horas de jogo foram
 * divididas por 4, então os passos destas provas são de 4 h de jogo (≈ 1 min
 * real, a "hora" do relógio antigo) e os resultados ficam os mesmos.
 */
const H = 4 * 3600;
const LARG = 6;
const ALT = 6;
const RES = 2;

/** Mescla o JSON com uma seção trocada, sem repetir o resto em cada prova. */
function config(p: SuperficieConfig = {}): SuperficieConfig {
  return {
    ...BASE,
    ...p,
    origem: { ...BASE.origem, ...(p.origem ?? {}) },
    acumulo: { ...BASE.acumulo, ...(p.acumulo ?? {}) },
    degelo: { ...BASE.degelo, ...(p.degelo ?? {}) },
    umidade: { ...BASE.umidade, ...(p.umidade ?? {}) },
    serapilheira: { ...BASE.serapilheira, ...(p.serapilheira ?? {}) },
    pisada: { ...BASE.pisada, ...(p.pisada ?? {}) },
    velocidade: { ...BASE.velocidade, ...(p.velocidade ?? {}) },
  };
}

function mapa(celulas?: string[], copas?: CopaCenario[], agua?: string[]): MapaSuperficie {
  return {
    largura: LARG,
    altura: ALT,
    celulas: celulas ?? Array.from({ length: ALT }, () => ','.repeat(LARG)),
    copas,
    agua,
  };
}

function clima(p: Partial<EstadoClima> = {}): EstadoClima {
  return {
    nuvens: 0,
    precipitacao: 0,
    vento: 0,
    neblina: 0,
    temperatura: 0,
    tipo: 'limpo',
    rotulo: 'limpo',
    chuva: 0,
    neve: 0,
    ...p,
  };
}

/** Centro de uma célula do mapa, em unidades de mundo. */
const centroCelula = (cx: number, cz: number): { x: number; z: number } => ({
  x: X0 + cx + 0.5,
  z: Z0 + cz + 0.5,
});

/** Centro do texel (i,j), em unidades de mundo. */
const centroTexel = (i: number, j: number, res = RES): { x: number; z: number } => ({
  x: X0 + (i + 0.5) / res,
  z: Z0 + (j + 0.5) / res,
});

/** Um canal 0=R neve, 1=G umidade, 2=B serapilheira, 3=A pegada. */
const byte = (s: Superficie, i: number, j: number, canal: number): number =>
  s.textura[(j * s.larguraTex + i) * 4 + canal];

describe('configuração', () => {
  it('a reserva do código repete os números do JSON', () => {
    const semLeia = { ...(superficieJson as unknown as Record<string, unknown>) };
    expect(typeof semLeia._leia).toBe('string');
    delete semLeia._leia;
    // `visual` é só desenho (`chao_view.ts`): a sim não lê nem repete esses
    // números, então eles ficam fora da comparação com a reserva.
    delete semLeia.visual;
    expect(PADRAO).toEqual(semLeia);
  });

  it('traz os números de neve, degelo, umidade, serapilheira, pisada e velocidade', () => {
    expect(BASE.resolucao).toBe(2);
    expect(BASE.acumulo?.limiar_c).toBe(1.5);
    expect(BASE.acumulo?.faixa_c).toBe(3);
    expect(BASE.acumulo?.exposicao_copa).toBe(0.35);
    expect(BASE.acumulo?.exposicao_simbolo?.['~']).toBe(0);
    expect(BASE.acumulo?.exposicao_simbolo?.['#']).toBe(0.6);
    expect(BASE.acumulo?.exposicao_simbolo?.['.']).toBeCloseTo(0.85, 6);
    expect(BASE.degelo?.limiar_c).toBe(3);
    expect(BASE.degelo?.umidade_por_unidade).toBe(0.8);
    expect(BASE.umidade?.secagem_meia_vida_h).toBe(24);
    expect(BASE.serapilheira?.meia_vida_h).toBe(720);
    expect(BASE.serapilheira?.por_estacao).toHaveLength(4);
    // Pisada discreta (2026-11-30): disco pequeno e passo curto, para a
    // pegada isolada aparecer pela cor/bump e não por uma mancha larga. A7b
    // (operador: trilha na grama bem mais forte): 0,3 → 0,4, maior que meio
    // texel do splat (0,25), então o caminho entre duas linhas de texel marca.
    expect(BASE.pisada).toMatchObject({
      raio: 0.4,
      pegada: 0.4,
      neve_baixa: 0.14,
      umidade: 0.1,
      meia_vida_h: 72,
    });
    expect(BASE.velocidade).toMatchObject({
      neve_funda: 0.5,
      atraso: 0.35,
      trilha: 0.6,
    });
  });
});

describe('grade e textura', () => {
  it('tem o tamanho da grade e cada texel cai no ponto de mundo previsto', () => {
    const s = new Superficie(config(), mapa());
    expect(s.larguraTex).toBe(LARG * RES);
    expect(s.alturaTex).toBe(ALT * RES);
    expect(s.textura.length).toBe(LARG * RES * ALT * RES * 4);

    // O texel (3,4) fica em x = X0 + 3,5/2 e z = Z0 + 4,5/2; pisar ali deve
    // gravar exatamente nele (R=0, G=0,10, B=0, A=0,30).
    const p = centroTexel(3, 4);
    expect(s.pisar(p.x, p.z)).toBe(true);
    const a = s.amostrar(p.x, p.z);
    expect(a.pegada).toBeCloseTo(0.4, 5);
    expect(a.umidade).toBeCloseTo(0.1, 5);
    expect(byte(s, 3, 4, 0)).toBe(0);
    expect(byte(s, 3, 4, 1)).toBe(Math.round(a.umidade * 255));
    expect(byte(s, 3, 4, 2)).toBe(0);
    expect(byte(s, 3, 4, 3)).toBe(Math.round(a.pegada * 255));
    // A vizinha a 0,5 unidade está fora do disco (raio 0,30): não foi tocada.
    expect(byte(s, 4, 4, 3)).toBe(0);
  });

  it('quem é leve marca no mesmo disco, com a força dele: nenhum ponto do chão fica sem marca', () => {
    const marca = (x: number, z: number, forca?: number): number => {
      const s = new Superficie({ ...superficieJson } as unknown as SuperficieConfig, mapa());
      s.pisar(x, z, forca);
      return Math.max(...[-0.5, 0, 0.5].flatMap((dx) => [-0.5, 0, 0.5].map((dz) => s.amostrar(x + dx, z + dz).pegada)));
    };
    const { x0, z0 } = superficieJson.origem;
    for (let k = 0; k < 40; k++) {
      const x = x0 + 2 + (k * 0.137) % 1, z = z0 + 2 + (k * 0.311) % 1, leve = marca(x, z, 0.5);
      expect(leve).toBeGreaterThan(0.015);
      expect(leve).toBeCloseTo(marca(x, z) / 2, 5);
    }
  });

  it('cada byte é round(valor * 255), canal por canal', () => {
    const s = new Superficie(config(), mapa(undefined, [{ x: X0 + 2.5, z: Z0 + 2.5, raio: 2 }]));
    s.passo(H, clima({ temperatura: -1, neve: 1, chuva: 0.5 }), 2);
    s.pisar(X0 + 3.1, Z0 + 3.4);
    for (let j = 0; j < s.alturaTex; j++) {
      for (let i = 0; i < s.larguraTex; i++) {
        const q = centroTexel(i, j);
        const a = s.amostrar(q.x, q.z);
        expect(byte(s, i, j, 0)).toBe(Math.round(a.neve * 255));
        expect(byte(s, i, j, 1)).toBe(Math.round(a.umidade * 255));
        expect(byte(s, i, j, 2)).toBe(Math.round(a.serapilheira * 255));
        expect(byte(s, i, j, 3)).toBe(Math.round(a.pegada * 255));
      }
    }
  });
});

describe('neve', () => {
  const ponto = centroCelula(2, 2);

  it('acumula só no frio', () => {
    const quente = new Superficie(config(), mapa());
    quente.passo(H, clima({ temperatura: 15, neve: 1 }), 0);
    expect(quente.amostrar(ponto.x, ponto.z).neve).toBe(0);

    const frio = new Superficie(config(), mapa());
    frio.passo(H, clima({ temperatura: 0, neve: 1 }), 0);
    expect(frio.amostrar(ponto.x, ponto.z).neve).toBeGreaterThan(0.4);
  });

  it('satura em 1 e não passa', () => {
    const s = new Superficie(config(), mapa());
    s.passo(100 * H, clima({ temperatura: 0, neve: 1 }), 3);
    expect(s.amostrar(ponto.x, ponto.z).neve).toBe(1);
    expect(byte(s, 0, 0, 0)).toBe(255);
    s.passo(10 * H, clima({ temperatura: 0, neve: 1 }), 3);
    expect(s.amostrar(ponto.x, ponto.z).neve).toBe(1);
  });

  it('acumula menos sob a copa do que no aberto', () => {
    const copas: CopaCenario[] = [{ x: X0 + 1.5, z: Z0 + 1.5, raio: 3 }];
    const s = new Superficie(config(), mapa(undefined, copas));
    s.passo(H, clima({ temperatura: 0, neve: 1 }), 3);

    const sob = s.amostrar(centroCelula(1, 1).x, centroCelula(1, 1).z).neve;
    const aberto = s.amostrar(centroCelula(5, 5).x, centroCelula(5, 5).z).neve;
    expect(sob).toBeGreaterThan(0);
    expect(sob).toBeLessThan(aberto);
    expect(sob / aberto).toBeCloseTo(0.35, 4);
  });

  it('água aberta nunca recebe neve', () => {
    const celulas = Array.from({ length: ALT }, (_, cz) =>
      cz === 0 ? '~' + ','.repeat(LARG - 1) : ','.repeat(LARG),
    );
    const s = new Superficie(config(), mapa(celulas));
    s.passo(5 * H, clima({ temperatura: 0, neve: 1 }), 3);

    const agua = centroCelula(0, 0);
    const terra = centroCelula(1, 1);
    expect(s.amostrar(agua.x, agua.z).neve).toBe(0);
    expect(s.amostrar(terra.x, terra.z).neve).toBe(1);
  });
});

describe('degelo e umidade', () => {
  it('o degelo derrete a neve e a converte em umidade', () => {
    const s = new Superficie(config(), mapa());
    const p = centroCelula(2, 2);
    s.passo(H, clima({ temperatura: 0, neve: 1 }), 3);
    const antes = s.amostrar(p.x, p.z);
    expect(antes.neve).toBeCloseTo(0.5, 5);

    s.passo(H, clima({ temperatura: 10 }), 3);
    const depois = s.amostrar(p.x, p.z);
    const derretido = antes.neve - depois.neve;
    expect(derretido).toBeCloseTo(0.5, 5);
    expect(depois.neve).toBeCloseTo(0, 5);
    expect(depois.umidade).toBeCloseTo(BASE.degelo!.umidade_por_unidade! * derretido, 5);
  });

  it('a chuva molha e a umidade seca com o tempo', () => {
    const s = new Superficie(config(), mapa());
    const p = centroCelula(3, 3);
    s.passo(H, clima({ temperatura: 10, chuva: 1 }), 0);
    const molhado = s.amostrar(p.x, p.z).umidade;
    expect(molhado).toBeGreaterThan(0.3);

    s.passo(H, clima({ temperatura: 10 }), 0);
    const seco = s.amostrar(p.x, p.z).umidade;
    expect(seco).toBeLessThan(molhado);
    expect(seco).toBeCloseTo(molhado * Math.pow(0.5, 1 / 6), 5);
  });

  it('a secagem segue a exponenciação da meia-vida', () => {
    const s = new Superficie(config(), mapa());
    const p = centroTexel(2, 2);
    expect(s.pisar(p.x, p.z)).toBe(true);
    expect(s.amostrar(p.x, p.z).umidade).toBeCloseTo(0.1, 5);

    s.passo(6 * H, clima({ temperatura: 10 }), 0);
    expect(s.amostrar(p.x, p.z).umidade).toBeCloseTo(0.05, 5);
  });
});

describe('pisada', () => {
  const p = centroTexel(3, 3);

  it('sobe A, baixa R e sobe G', () => {
    const s = new Superficie(config(), mapa());
    s.passo(H, clima({ temperatura: 0, neve: 1 }), 3);
    const antes = s.amostrar(p.x, p.z);
    expect(antes.neve).toBeCloseTo(0.5, 5);

    expect(s.pisar(p.x, p.z)).toBe(true);
    const depois = s.amostrar(p.x, p.z);
    expect(depois.pegada).toBeCloseTo(0.4, 5);
    expect(depois.neve).toBeCloseTo(antes.neve - 0.14, 5);
    expect(depois.umidade).toBeCloseTo(antes.umidade + 0.1, 5);
    expect(depois.serapilheira).toBeCloseTo(antes.serapilheira, 5);

    expect(s.pisar(p.x, p.z)).toBe(true);
    expect(s.amostrar(p.x, p.z).pegada).toBeCloseTo(0.8, 5);
  });

  it('cada carimbo soma 0,40 e A satura no terceiro', () => {
    const s = new Superficie(config(), mapa());
    const esperado = [0.4, 0.8, 1];
    for (const alvo of esperado) {
      expect(s.pisar(p.x, p.z)).toBe(true);
      expect(s.amostrar(p.x, p.z).pegada).toBeCloseTo(alvo, 5);
    }
    // Saturada, A não passa de 1 (só a umidade continua subindo).
    expect(s.pisar(p.x, p.z)).toBe(true);
    expect(s.amostrar(p.x, p.z).pegada).toBe(1);
  });

  it('na neve, a pegada (trilha) decai com meia-vida de 72 h de jogo (~19 min reais)', () => {
    const s = new Superficie(config(), mapa());
    s.passo(3 * H, clima({ temperatura: -10, neve: 1 }), 3);
    expect(s.amostrar(p.x, p.z).neve).toBeGreaterThan(NEVE_TRILHA + 0.14);
    expect(s.pisar(p.x, p.z)).toBe(true);
    expect(s.amostrar(p.x, p.z).pegada).toBeCloseTo(0.4, 5);

    s.passo(18 * H, clima({ temperatura: -10 }), 3);
    expect(s.amostrar(p.x, p.z).pegada).toBeCloseTo(0.2, 5);
  });

  it('fora da neve a pegada volta em segundos (meia-vida 0,6 h de jogo ≈ 10 s reais)', () => {
    expect(superficieJson.pisada.meia_vida_sem_neve_h).toBe(0.6);
    const s = new Superficie(config(), mapa());
    expect(s.pisar(p.x, p.z)).toBe(true);
    s.passo(0.15 * H, clima({ temperatura: 20 }), 0);
    expect(s.amostrar(p.x, p.z).pegada).toBeCloseTo(0.2, 5);
    // ~1 min real (4 h de jogo): abaixo do início da rampa que abre a cerda
    // (0,02 em grama_view): nada de rastro, a cerda já voltou de pé.
    s.passo(0.85 * H, clima({ temperatura: 20 }), 0);
    expect(s.amostrar(p.x, p.z).pegada).toBeLessThan(0.02);
  });

  it('é um disco de borda suave, não um quadrado', () => {
    const s = new Superficie(config({ resolucao: 8 }), mapa());
    const q = centroTexel(24, 24, 8);
    expect(s.pisar(q.x, q.z)).toBe(true);

    const centro = byte(s, 24, 24, 3);
    const meio = byte(s, 26, 24, 3); // a 0,25 do centro: na BORDA suave
    const canto = byte(s, 27, 27, 3);
    expect(centro).toBe(Math.round(s.amostrar(q.x, q.z).pegada * 255));
    expect(meio).toBeGreaterThan(0);
    expect(meio).toBeLessThan(centro);
    // O texel (27,27) está DENTRO do quadrado envolvente (21..27) e a 0,53 do
    // centro (> raio 0,40): se o carimbo fosse quadrado, ele teria pegada.
    expect(canto).toBe(0);
  });
});

describe('serapilheira', () => {
  it('persegue o alvo da estação e nunca zera', () => {
    const ponto = centroCelula(2, 2);
    const outono = new Superficie(config(), mapa());
    const inverno = new Superficie(config(), mapa());
    const verao = new Superficie(config(), mapa());
    for (let i = 0; i < 20; i++) {
      outono.passo(H, clima({ temperatura: 10 }), 2);
      inverno.passo(H, clima({ temperatura: 10 }), 3);
      verao.passo(H, clima({ temperatura: 10 }), 1);
    }
    const bOut = outono.amostrar(ponto.x, ponto.z).serapilheira;
    const bInv = inverno.amostrar(ponto.x, ponto.z).serapilheira;
    const bVer = verao.amostrar(ponto.x, ponto.z).serapilheira;
    expect(bOut).toBeGreaterThan(bInv);
    expect(bInv).toBeGreaterThan(bVer);
    expect(bOut).toBeGreaterThan(0.9);
    expect(bVer).toBeGreaterThan(0);
  });
});

describe('determinismo e bordas', () => {
  it('a mesma sequência de passos e pisadas dá os mesmos bytes', () => {
    const rodar = (): number[] => {
      const s = new Superficie(
        config({ resolucao: 3 }),
        mapa(undefined, [{ x: X0 + 2.5, z: Z0 + 2.5, raio: 2 }]),
      );
      const climas = [
        clima({ temperatura: -2, neve: 1 }),
        clima({ temperatura: 9, chuva: 0.7 }),
        clima({ temperatura: 0, chuva: 0.2, neve: 0.5 }),
      ];
      for (let i = 0; i < 6; i++) {
        s.passo(1800 + i * 600, climas[i % 3], i % 4);
        if (i % 2 === 0) s.pisar(X0 + 1 + i * 0.7, Z0 + 2.2 + i * 0.3);
        if (i === 3) s.pisar(X0 + 4.1, Z0 + 4.1);
      }
      return Array.from(s.textura);
    };
    expect(rodar()).toEqual(rodar());
  });

  it('nunca gera NaN/Infinity e fica em 0..1 com entrada absurda', () => {
    const s = new Superficie(config(), mapa());
    s.passo(Number.NaN, clima({ temperatura: Number.NaN, neve: 2, chuva: 2 }), Number.NaN);
    s.passo(-3600, clima({ temperatura: -1e9, neve: 1 }), 9);
    s.passo(Number.POSITIVE_INFINITY, clima({ temperatura: 1e9, neve: 1, chuva: 1 }), -2);
    s.passo(1e9, clima({ temperatura: 1e9, neve: 1, chuva: 1 }), 1);
    s.pisar(X0 + 2.5, Z0 + 2.5);

    const pontos = [
      centroTexel(0, 0),
      centroTexel(5, 7),
      centroTexel(s.larguraTex - 1, s.alturaTex - 1),
      { x: X0 - 10, z: Z0 - 10 },
      { x: X0 + LARG + 10, z: Z0 + ALT + 10 },
      { x: Number.NaN, z: 0 },
      { x: Number.POSITIVE_INFINITY, z: 0 },
    ];
    for (const q of pontos) {
      const a = s.amostrar(q.x, q.z);
      for (const v of Object.values(a)) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
    for (const b of s.textura) {
      expect(Number.isFinite(b)).toBe(true);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(255);
    }
  });

  it('ponto fora do mapa devolve zeros e não pisa', () => {
    const s = new Superficie(config(), mapa());
    const fora: [number, number][] = [
      [X0 - 0.01, Z0],
      [X0 + LARG, Z0],
      [X0, Z0 - 0.01],
      [X0, Z0 + ALT],
      [X0 - 50, Z0 - 50],
      [Number.NaN, Z0],
      [X0, Number.POSITIVE_INFINITY],
    ];
    for (const [x, z] of fora) {
      expect(s.amostrar(x, z)).toEqual({ neve: 0, umidade: 0, serapilheira: 0, pegada: 0 });
      expect(s.pisar(x, z)).toBe(false);
      expect(s.fatorVelocidade(x, z)).toBe(1);
    }
    // A borda interna ainda é válida.
    const dentro = centroTexel(0, 0);
    expect(s.pisar(dentro.x, dentro.z)).toBe(true);
  });
});

describe('gancho de velocidade', () => {
  const p = centroTexel(3, 3);

  it('atrasa na neve funda e devolve a velocidade na trilha', () => {
    const s = new Superficie(config(), mapa());
    s.passo(2 * H, clima({ temperatura: 0, neve: 1 }), 3);
    expect(s.amostrar(p.x, p.z).neve).toBeGreaterThan(0.5);
    expect(s.amostrar(p.x, p.z).pegada).toBe(0);
    expect(s.fatorVelocidade(p.x, p.z)).toBeCloseTo(0.65, 6);

    // A trilha compacta devolve a velocidade com 2 carimbos (0,80 > `trilha`
    // 0,60); A só satura no terceiro, e a neve continua funda na volta.
    expect(s.pisar(p.x, p.z)).toBe(true);
    expect(s.pisar(p.x, p.z)).toBe(true);
    let depois = s.amostrar(p.x, p.z);
    expect(depois.pegada).toBeCloseTo(0.8, 5);
    expect(depois.neve).toBeGreaterThan(0.5);
    expect(s.fatorVelocidade(p.x, p.z)).toBe(1);

    expect(s.pisar(p.x, p.z)).toBe(true);
    depois = s.amostrar(p.x, p.z);
    expect(depois.pegada).toBe(1);
    expect(depois.neve).toBeGreaterThan(0.5);
  });
});

describe('sujeira', () => {
  it('começa falso e marca só quando um valor muda', () => {
    const quieto = config({ serapilheira: { por_estacao: [0, 0, 0, 0] } });
    const s = new Superficie(quieto, mapa());
    expect(s.consumirSujo()).toBe(false);

    // Sem neve, sem chuva e com alvo zero: nada muda.
    s.passo(H, clima({ temperatura: 10 }), 0);
    expect(s.consumirSujo()).toBe(false);

    s.passo(H, clima({ temperatura: 0, neve: 1 }), 3);
    expect(s.consumirSujo()).toBe(true);
    expect(s.consumirSujo()).toBe(false);

    // Centro de texel: o disco é pequeno (raio 0,26) e um ponto na quina de
    // quatro texels pode não alcançar nenhum centro.
    const c = centroTexel(5, 5);
    expect(s.pisar(c.x, c.z)).toBe(true);
    expect(s.consumirSujo()).toBe(true);
    expect(s.consumirSujo()).toBe(false);
  });

  it('marca só quando um BYTE da textura muda (a GPU não recebe floats)', () => {
    const s = new Superficie(config(), mapa());
    s.passo(H, clima({ temperatura: 0, neve: 1, chuva: 0.5 }), 3);
    s.consumirSujo();
    // Passos curtos: os floats andam (secagem, serapilheira), os bytes quase nunca.
    let semByte = 0;
    const c = centroTexel(2, 2);
    for (let i = 0; i < 20; i++) {
      const antes = s.textura.slice();
      const flutuante = s.amostrar(c.x, c.z);
      s.passo(0.05, clima({ temperatura: 10 }), 3);
      const mudouByte = s.textura.some((v, k) => v !== antes[k]);
      expect(s.consumirSujo()).toBe(mudouByte);
      if (!mudouByte && JSON.stringify(s.amostrar(c.x, c.z)) !== JSON.stringify(flutuante)) semByte++;
    }
    expect(semByte).toBeGreaterThan(0);
  });
});

describe('passoEmPartes: um quarto da grade por passo', () => {
  const nevando = clima({ temperatura: -5, neve: 0.6, precipitacao: 0.6 }), chovendo = clima({ temperatura: 12, chuva: 0.7 });
  /** O maior afastamento entre os bytes das duas. */
  const longe = (a: Superficie, b: Superficie): number => a.textura.reduce((m, v, i) => Math.max(m, Math.abs(v - b.textura[i])), 0);
  const novas = (): Superficie[] => [new Superficie(config(), mapa()), new Superficie(config(), mapa())];

  it('no fim da volta é o mesmo chão do passo inteiro, e no meio dela a diferença não se vê', () => {
    for (const c of [nevando, chovendo, clima({ temperatura: 20 })]) {
      const [inteira, partes] = novas();
      for (const s of [inteira, partes]) { s.passo(H, chovendo, 0); s.pisar(X0 + 3, Z0 + 3); }
      for (let i = 1; i <= 4000; i++) {
        inteira.passo(7.5, c, 1);
        partes.passoEmPartes(7.5, c, 1);
        expect(longe(inteira, partes)).toBeLessThanOrEqual(i % 4 === 0 ? 1 : 3);
      }
    }
  });

  it('a textura só fica suja no fim da volta; a pisada, na hora', () => {
    const [, s] = novas();
    s.consumirSujo();
    const sujos = [];
    for (let i = 0; i < 8; i++) { s.passoEmPartes(25, clima({ temperatura: -5, neve: 1 }), 3); sujos.push(s.consumirSujo()); }
    expect(sujos.filter((_, i) => i % 4 !== 3)).not.toContain(true);
    expect(sujos).toContain(true);
    s.passoEmPartes(7.5, nevando, 3);
    s.consumirSujo();
    s.pisar(X0 + 3, Z0 + 3);
    expect(s.consumirSujo()).toBe(true);
  });

  it('o relógio acelerado anda a grade inteira, e a troca de janela não perde o que as partes deviam', () => {
    const [inteira, partes] = novas();
    inteira.passo(H, nevando, 3);
    partes.passoEmPartes(H, nevando, 3);
    expect(longe(inteira, partes)).toBe(0);
    for (let i = 0; i < 2; i++) { inteira.passo(29, nevando, 3); partes.passoEmPartes(29, nevando, 3); }
    const [a, b] = novas();
    a.copiarSobreposicaoDe(inteira);
    b.copiarSobreposicaoDe(partes);
    expect(longe(a, b)).toBeLessThanOrEqual(1);
    const p = centroTexel(LARG * RES - 1, ALT * RES - 1);
    expect(b.amostrar(p.x, p.z).neve).toBeCloseTo(a.amostrar(p.x, p.z).neve, 6);
  });
});
