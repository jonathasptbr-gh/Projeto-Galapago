import { describe, expect, it } from 'vitest';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, REGRA_RELEVO, SUPERFICIE, SUBSOLO, type Terrenos } from '../src/sim/mundo';
import { criarCampoNiveis } from '../src/sim/niveis';
import { ALTURA_NIVEL } from '../src/sim/natureza';
import { Rng } from '../src/sim/rng';
import { distance, v2 } from '../src/sim/vec';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { gerarJanela } from '../src/sim/mapa/janela';
import { mundoDaJanela, gerarVegetacaoDaJanela } from '../src/mundo_chunks';

const terrenos = terrenosJson as unknown as Terrenos;
const acoes = acoesJson as unknown as Defs;
const DT = 1 / 30;
const LARG = 14;
const ALT = 4;
const GRAMA = Array.from({ length: ALT }, () => ','.repeat(LARG));

/** Mundo de grama com o relevo `y(x)` (unidades) — a origem é (0, 0). */
function mundoCom(y: (x: number, z: number) => number, celulas = GRAMA, resolucao = 2): Mundo {
  const relevo = criarCampoNiveis([0, 0], LARG, ALT, resolucao, y);
  return Mundo.criar({ celula_px: 32, celulas, relevo }, terrenos);
}

const rampa = (graus: number) => (x: number): number => 0.4 + Math.tan((graus * Math.PI) / 180) * x;

function corpoEm(x: number, z = 48): Corpo {
  const c = new Corpo(acoes);
  c.rng = new Rng(5);
  c.pos = v2(x, z);
  return c;
}

function rodar(c: Corpo, m: Mundo, s: number): string[] {
  const evs: string[] = [];
  for (let t = 0; t < s; t += DT) {
    c.passo(DT, m, []);
    evs.push(...c.drenarEventos());
  }
  return evs;
}

describe('T3 — regra por inclinação (mapa com relevo)', () => {
  it('a regra lê os números do JSON (D2/D3) e o nível vale 0,4 u', () => {
    expect(REGRA_RELEVO).toEqual({ andarMaxGraus: 70, lentoDeGraus: 35, fatorLento: 0.4, puloSobe: 0.8 });
    expect(ALTURA_NIVEL).toBe(0.4);
  });

  it('anda em encosta até 70° nos dois sentidos; acima, não sobe', () => {
    for (const graus of [10, 30, 45, 60, 69]) {
      const m = mundoCom(rampa(graus));
      expect(distance(m.limitarSegmento(v2(40, 48), v2(400, 48), SUPERFICIE), v2(400, 48)), `${graus}° sobe`).toBeLessThan(0.5);
      expect(distance(m.limitarSegmento(v2(400, 48), v2(40, 48), SUPERFICIE), v2(40, 48)), `${graus}° desce`).toBeLessThan(0.5);
    }
    for (const graus of [71, 75, 80]) {
      const m = mundoCom(rampa(graus));
      expect(distance(m.limitarSegmento(v2(40, 48), v2(400, 48), SUPERFICIE), v2(40, 48)), `${graus}° sobe`).toBeLessThan(0.5);
      expect(m.caminhoLivre(v2(40, 48), v2(400, 48), SUPERFICIE)).toBe(false);
      // Quem já está nela (rampa inteira íngreme) só escapa descendo.
      expect(m.caminhoLivre(v2(400, 48), v2(40, 48), SUPERFICIE), `${graus}° escapa descendo`).toBe(true);
    }
    // Quem JÁ está na falésia sai pela curva de nível ou descendo, nunca subindo.
    const m = mundoCom(rampa(75));
    expect(m.caminhoLivre(v2(100, 10), v2(100, 110), SUPERFICIE)).toBe(true);
    expect(m.caminhoLivre(v2(100, 48), v2(60, 48), SUPERFICIE)).toBe(true);
    expect(m.caminhoLivre(v2(100, 48), v2(140, 48), SUPERFICIE)).toBe(false);
  });

  it('a falésia é da SUPERFÍCIE: do plano não se entra nela nem em zigue-zague', () => {
    // Planalto em 2 até x = 5, queda de 1,6 u em meia célula (73°).
    const m = mundoCom((x) => (x <= 5 ? 2 : x >= 5.5 ? 0.4 : 2 - (x - 5) * 3.2));
    for (const dz of [0, 20, 60, 120]) {
      const fim = m.limitarSegmento(v2(140, 48), v2(200, 48 + dz), SUPERFICIE);
      expect(fim.x, `diagonal ${dz}`).toBeLessThan(160);
    }
  });

  it('degrau de nível entre células já não barra: 0,3 u em uma célula é encosta de 31°', () => {
    // Antes (regra por nível) 0,75 nível de diferença era barreira.
    const m = mundoCom((x) => (x <= 4 ? 0.4 : x >= 4.5 ? 0.7 : 0.4 + (x - 4) * 0.6));
    expect(m.caminhoLivre(v2(48, 48), v2(300, 48), SUPERFICIE)).toBe(true);
  });

  it('água e tronco continuam bloqueando por célula; subsolo ignora a encosta', () => {
    const celulas = [...GRAMA];
    celulas[1] = ',,,,,~~~~,,,,,';
    const m = mundoCom(() => 0.4, celulas);
    const fim = m.limitarSegmento(v2(48, 48), v2(400, 48), SUPERFICIE);
    expect(fim.x).toBeLessThan(5 * 32);
    const ingreme = mundoCom(rampa(75));
    expect(ingreme.passoIngreme(v2(40, 48), v2(80, 48), SUPERFICIE)).toBe(true);
    expect(ingreme.passoIngreme(v2(40, 48), v2(80, 48), SUBSOLO)).toBe(false);
  });

  it('encosta de 35–70° deixa a marcha mais lenta (D2), medida ao longo do chão', () => {
    expect(mundoCom(rampa(20)).fatorInclinacao(v2(100, 48))).toBe(1);
    expect(mundoCom(rampa(35)).fatorInclinacao(v2(100, 48))).toBeCloseTo(1, 3);
    // No plano, a encosta de g graus mostra cos(g) do que ela anda.
    const aoLongo = (g: number): number => (mundoCom(rampa(g)).fatorInclinacao(v2(100, 48)) * Math.cos((35 * Math.PI) / 180)) / Math.cos((g * Math.PI) / 180);
    expect(aoLongo(52.5)).toBeCloseTo(0.7, 2);
    expect(aoLongo(69.9)).toBeCloseTo(0.4, 2);
    const andado = (graus: number): number => {
      const m = mundoCom(rampa(graus));
      const c = corpoEm(40);
      c.comandar({ acao: 'mover', pontos: [v2(420, 48)] }, m, []);
      rodar(c, m, 1.0);
      return c.pos.x - 40;
    };
    const plano = andado(0);
    const ingreme = andado(50);
    expect(plano).toBeGreaterThan(20);
    expect(ingreme).toBeLessThan(plano * 0.8);
    expect(ingreme).toBeGreaterThan(plano * 0.45);
  });

  it('pouso do pulo (D3, 0,8 u desde a T4): até 0,8 u acima, ou aonde se sobe a pé; descer, qualquer altura', () => {
    const m = mundoCom((x) => (x < 5 ? 0.4 : x < 9 ? 1.1 : 1.4), GRAMA, 4);
    expect(m.pousoValido(v2(48, 48), v2(200, 48), SUPERFICIE)).toBe(true); // +0,7
    expect(m.pousoValido(v2(48, 48), v2(330, 48), SUPERFICIE)).toBe(false); // +1,0
    expect(m.pousoValido(v2(330, 48), v2(48, 48), SUPERFICIE)).toBe(true); // desce
  });

  it('pulo automático DESCE a falésia que não dá para andar (R7: até 0,9 m × porte), e segue', () => {
    // Planalto em 1,2 até x = 5, queda de 0,8 u num quarto de célula (73°), chão em 0,4.
    const m = mundoCom((x) => (x <= 5 ? 1.2 : 0.4), GRAMA, 4);
    const c = corpoEm(100);
    c.puloAuto = true;
    expect(c.comandar({ acao: 'mover', pontos: [v2(360, 48)] }, m, []).startsWith('ok')).toBe(true);
    const evs = rodar(c, m, 5);
    expect(evs).toContain('pulo:auto');
    expect(c.pos.x).toBeGreaterThan(200);
  });

  it('pulo automático SOBE o ressalto de 0,4 u que não dá para andar (R7: até 0,45 m × porte)', () => {
    // Uma aresta de 0,75 u num quarto de célula (72°) e, atrás dela, o chão 0,4 u acima: baixo para o pulo automático.
    const m = mundoCom((x) => (x <= 5 ? 0.4 : x < 5.4 ? 1.15 : 0.8), GRAMA, 4);
    expect(m.caminhoLivre(v2(100, 48), v2(300, 48), SUPERFICIE)).toBe(false);
    const c = corpoEm(100);
    c.puloAuto = true;
    c.comandar({ acao: 'mover', pontos: [v2(360, 48)] }, m, []);
    const evs = rodar(c, m, 5);
    expect(evs).toContain('pulo:auto');
    expect(c.pos.x).toBeGreaterThan(200);
  });

  it('pulo automático NÃO sobe falésia mais alta que o pulo; desligado, para na beira', () => {
    const subida = (x: number): number => (x <= 5 ? 0.4 : x >= 5.5 ? 2 : 0.4 + (x - 5) * 3.2);
    const m = mundoCom(subida);
    const c = corpoEm(48);
    c.puloAuto = true;
    c.comandar({ acao: 'mover', pontos: [v2(360, 48)] }, m, []);
    const evs = rodar(c, m, 3);
    expect(evs).not.toContain('pulo:auto');
    expect(c.pos.x).toBeLessThan(5.5 * 32);
    const c2 = corpoEm(100);
    const m2 = mundoCom((x) => (x <= 5 ? 2 : x >= 5.5 ? 0.4 : 2 - (x - 5) * 3.2));
    c2.comandar({ acao: 'mover', pontos: [v2(360, 48)] }, m2, []);
    expect(rodar(c2, m2, 3)).not.toContain('pulo:auto');
    expect(c2.pos.x).toBeLessThan(5.5 * 32);
  });

  it('sem relevo a regra antiga continua (meio nível anda, degrau não)', () => {
    const m = Mundo.criar({ celula_px: 32, celulas: [',,,,', ',,^^', ',,,,'] }, terrenos);
    expect(m.relevo).toBeUndefined();
    expect(m.podeAndar({ x: 1, y: 1 }, { x: 2, y: 1 }, SUPERFICIE)).toBe(false);
    expect(m.alturaEm(v2(80, 48))).toBeCloseTo(2 * 0.4, 9);
    expect(m.fatorInclinacao(v2(80, 48))).toBe(1);
  });

  it('a janela do jogo traz o relevo para a regra, e quase toda a terra é andável', () => {
    const mapa = gerarJanela(-48, -48, 20261130);
    const mundo = mundoDaJanela(mapa, terrenos, gerarVegetacaoDaJanela(mapa));
    expect(mundo.relevo).toBe(mapa.relevo);
    // A altura da regra é a do desenho no centro da célula.
    expect(mundo.alturaEm(v2(10.5 * 32, 7.5 * 32))).toBeCloseTo(
      mapa.relevo!.base[(7 * 2 + 1 + 1) * (80 * 2 + 3) + 10 * 2 + 1 + 1],
      5
    );
    let ingremes = 0;
    let passos = 0;
    for (let z = 0; z < 80; z += 3) {
      for (let x = 0; x < 79; x++) {
        const a = v2(x * 32 + 16, z * 32 + 16);
        const b = v2(x * 32 + 48, z * 32 + 16);
        if (!mundo.andavel(mundo.celulaDe(a), SUPERFICIE)) continue;
        passos++;
        if (mundo.passoIngreme(a, b, SUPERFICIE)) ingremes++;
      }
    }
    expect(passos).toBeGreaterThan(500);
    // Amplitude de hoje (perfil `jogo`): falésia é rara.
    expect(ingremes / passos).toBeLessThan(0.01);
  });
});
