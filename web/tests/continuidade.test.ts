import { describe, expect, it } from 'vitest';
import terrenosJson from '../src/data/terrenos.json';
import aguaJson from '../src/data/agua.json';
import { gerarJanela } from '../src/sim/mapa/janela';
import { SUBSOLO, SUPERFICIE, type Terrenos } from '../src/sim/mundo';
import type { EstadoClima } from '../src/sim/clima';
import { herdarSobreposicao, type EstadoJanela } from '../src/sim/continuidade';
import {
  campoAguaDaJanela,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  origemDoSelo,
  superficieDaJanela,
} from '../src/mundo_chunks';

// B1 (decisão do operador 2026-12-02): na troca de janela, só a área que
// continua visível herda o que aconteceu nela. Janelas REAIS do mundo em chunks.
const TERRENOS = terrenosJson as unknown as Terrenos;
const SEMENTE = 42;
const [OX, OZ] = origemDoSelo(SEMENTE);

function janela(ox: number, oz: number): EstadoJanela & { celulas: string[] } {
  const mapa = gerarJanela(ox, oz, SEMENTE);
  const vegetacao = gerarVegetacaoDaJanela(mapa);
  return {
    origem: { x: mapa.origem[0], y: mapa.origem[1] },
    mundo: mundoDaJanela(mapa, TERRENOS, vegetacao),
    superficie: superficieDaJanela(mapa, vegetacao),
    agua: campoAguaDaJanela(mapa, aguaJson),
    celulas: mapa.celulas,
  };
}

/** Frio com neve: acumula valores que não caem em múltiplos de 1/255. */
const NEVANDO = {
  tipo: 'neve', rotulo: 'neve', nuvens: 0.9, precipitacao: 0.6, vento: 0.2, neblina: 0,
  temperatura: -6, chuva: 0, neve: 0.6,
} as EstadoClima;

/** Células de mundo em terra (não mar) dentro das DUAS janelas. */
function terraEmComum(a: ReturnType<typeof janela>, b: ReturnType<typeof janela>): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let z = 4; z < 76; z += 3) {
    for (let x = 4; x < 76; x += 3) {
      const wx = a.origem.x + x;
      const wz = a.origem.y + z;
      const bx = wx - b.origem.x;
      const bz = wz - b.origem.y;
      if (bx < 4 || bz < 4 || bx >= 76 || bz >= 76) continue;
      if (a.celulas[z][x] === '~' || b.celulas[bz][bx] === '~') continue;
      out.push({ x: wx + 0.5, z: wz + 0.5 });
    }
  }
  return out;
}

describe('continuidade na troca de janela (B1) — superfície', () => {
  it.each([
    ['leste', 16, 0],
    ['oeste', -16, 0],
    ['sul', 0, 16],
    ['diagonal', 16, 16],
    ['diagonal oposta', -16, -16],
  ])('%s: neve, pegada e umidade da área comum atravessam exatas (ponto flutuante)', (_n, dx, dz) => {
    const a = janela(OX, OZ);
    for (let h = 0; h < 6; h++) a.superficie.passo(600, NEVANDO, 3);
    const comum = terraEmComum(a, janela(OX + dx, OZ + dz));
    expect(comum.length).toBeGreaterThan(20);
    for (const p of comum.slice(0, 8)) a.superficie.pisar(p.x, p.z);

    const b = janela(OX + dx, OZ + dz);
    const h = herdarSobreposicao(a, b);
    expect(h.texels).toBe((80 - Math.abs(dx)) * (80 - Math.abs(dz)) * 4);
    let subByte = 0;
    for (const p of comum) {
      const va = a.superficie.amostrar(p.x, p.z);
      expect(b.superficie.amostrar(p.x, p.z)).toEqual(va);
      if (va.neve > 0 && !Number.isInteger(va.neve * 255)) subByte++;
    }
    // A cópia é dos floats, não dos bytes da textura: a neve fracionária vem inteira.
    expect(subByte).toBeGreaterThan(0);
    expect(b.superficie.consumirSujo()).toBe(true);
  });

  it('a área NOVA nasce no estado inicial; o que saiu da janela não volta', () => {
    const a = janela(OX, OZ);
    for (let h = 0; h < 6; h++) a.superficie.passo(600, NEVANDO, 3);
    const b = janela(OX + 16, OZ);
    herdarSobreposicao(a, b);
    // Coluna nova de B (mundo x ≥ OX + 80) não existia em A: neve zero.
    const novo = b.superficie.amostrar(OX + 85.5, OZ + 40.5);
    expect(novo.neve).toBe(0);
    // Volta para a janela original: a faixa que tinha saído (x < OX + 16) não ressuscita.
    const c = janela(OX, OZ);
    herdarSobreposicao(b, c);
    expect(c.superficie.amostrar(OX + 5.5, OZ + 40.5).neve).toBe(0);
    // A faixa que ficou visível o tempo todo continua com a neve de A.
    const meio = { x: OX + 40.5, z: OZ + 40.5 };
    expect(c.superficie.amostrar(meio.x, meio.z)).toEqual(a.superficie.amostrar(meio.x, meio.z));
  });

  it('sem sobreposição nada é copiado', () => {
    const a = janela(OX, OZ);
    for (let h = 0; h < 6; h++) a.superficie.passo(600, NEVANDO, 3);
    const b = janela(OX + 96, OZ);
    expect(herdarSobreposicao(a, b)).toEqual({ escavadas: 0, texels: 0, celulasAgua: 0 });
  });

  it('sem alias: mexer numa janela depois da cópia não mexe na outra', () => {
    const a = janela(OX, OZ);
    const b = janela(OX + 16, OZ);
    const p = terraEmComum(a, b)[0];
    herdarSobreposicao(a, b);
    a.superficie.pisar(p.x, p.z);
    expect(b.superficie.amostrar(p.x, p.z).pegada).toBe(0);
    b.superficie.pisar(p.x + 2, p.z);
    expect(a.superficie.amostrar(p.x + 2, p.z).pegada).toBe(0);
  });
});

describe('continuidade na troca de janela (B1) — escavações', () => {
  it('túnel cavado na área comum continua andável no subsolo; fora dela se perde', () => {
    const a = janela(OX, OZ);
    const b = janela(OX + 16, OZ + 16);
    a.mundo.escavar({ x: 40, y: 40 }, SUPERFICIE); // dentro das duas
    a.mundo.escavar({ x: 5, y: 40 }, SUPERFICIE); // só em A
    expect(herdarSobreposicao(a, b).escavadas).toBe(1);
    expect(b.mundo.andavel({ x: 24, y: 24 }, SUBSOLO)).toBe(true);
    expect(b.mundo.totalEscavadas).toBe(1);
  });
});

describe('continuidade na troca de janela (B1) — água', () => {
  /** Uma célula de terra no meio da área comum, longe de mar e das bordas. */
  function poca(a: ReturnType<typeof janela>): { x: number; y: number } {
    for (let z = 36; z < 46; z++) {
      for (let x = 36; x < 46; x++) {
        let seco = true;
        for (let dz = -6; dz <= 6 && seco; dz++) for (let dx = -6; dx <= 6; dx++) {
          if (a.celulas[z + dz][x + dx] === '~') seco = false;
        }
        if (seco) return { x, y: z };
      }
    }
    throw new Error('sem terra no centro da janela de teste');
  }

  it('poça na área comum atravessa com fluxo e conjunto ativo, e o próximo passo é idêntico', () => {
    const a = janela(OX, OZ);
    const c = poca(a);
    a.agua.adicionarAgua(c, 0.6, 2.5);
    for (let i = 0; i < 20; i++) a.agua.passo(1 / 30);
    const b = janela(OX + 16, OZ);
    const h = herdarSobreposicao(a, b);
    expect(h.celulasAgua).toBeGreaterThan(0);

    const mapa = (i: number) => {
      const x = (i % a.agua.largura) - 16;
      const y = Math.floor(i / a.agua.largura);
      return y * b.agua.largura + x;
    };
    expect(b.agua.ativos()).toEqual(a.agua.ativos().map(mapa));
    for (const i of a.agua.ativos()) {
      const j = mapa(i);
      expect(b.agua.agua[j]).toBe(a.agua.agua[i]);
      expect(b.agua.umidade[j]).toBe(a.agua.umidade[i]);
      expect(b.agua.fluxo[j]).toEqual(a.agua.fluxo[i]);
      expect(b.agua.fluxo[j]).not.toBe(a.agua.fluxo[i]);
    }
    // A física continua de onde parou: os dois campos andam juntos, exatos.
    for (let i = 0; i < 30; i++) {
      a.agua.passo(1 / 30);
      b.agua.passo(1 / 30);
    }
    for (let y = 0; y < 80; y++) {
      for (let x = 16; x < 80; x++) {
        const i = y * 80 + x;
        expect(b.agua.agua[mapa(i)]).toBe(a.agua.agua[i]);
      }
    }
  });

  it('mar continua com a regra fixa da janela nova', () => {
    const a = janela(OX, OZ);
    const b = janela(OX + 16, OZ);
    const mar = b.celulas.flatMap((linha, y) => [...linha].map((s, x) => (s === '~' ? { x, y } : null)))
      .filter((c): c is { x: number; y: number } => c !== null);
    const antes = mar.map((c) => b.agua.campo(c).agua);
    herdarSobreposicao(a, b);
    expect(mar.map((c) => b.agua.campo(c).agua)).toEqual(antes);
  });
});
