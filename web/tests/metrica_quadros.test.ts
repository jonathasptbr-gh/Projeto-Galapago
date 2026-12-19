import { describe, expect, it } from 'vitest';
import {
  JANELA_FPS_MS,
  JANELA_ROLANTE_MS,
  MAX_AMOSTRAS,
  MetricaQuadros,
  percentilOrdenado,
} from '../src/metrica_quadros';

/**
 * MÉTRICA DE QUADROS (2026-12-02): o FPS do diagnóstico com o intervalo REAL,
 * antes do grampo de 0,1 s do `dt` da simulação. Um engasgo tem de aparecer
 * inteiro no FPS, no máximo e nos percentis.
 */

function rodar(m: MetricaQuadros, intervaloMs: number, quadros: number): void {
  for (let i = 0; i < quadros; i++) m.registrar(intervaloMs);
}

describe('métrica de quadros — FPS real', () => {
  it('as janelas são 0,4 s (FPS) e 10 s (percentis), com teto de 1200 quadros', () => {
    expect(JANELA_FPS_MS).toBe(400);
    expect(JANELA_ROLANTE_MS).toBe(10_000);
    expect(MAX_AMOSTRAS).toBe(1200);
  });

  it('60 quadros de 16,7 ms ≈ 60 fps', () => {
    const m = new MetricaQuadros();
    expect(m.fps).toBeNull();
    rodar(m, 16.7, 60);
    expect(m.fps).not.toBeNull();
    expect(m.fps ?? 0).toBeCloseTo(1000 / 16.7, 6);
    expect(m.fps ?? 0).toBeGreaterThan(59.8);
    expect(m.fps ?? 0).toBeLessThan(60);
    const r = m.resumo();
    expect(r.quadros).toBe(60);
    expect(r.p95).toBe(16.7);
    expect(r.p99).toBe(16.7);
    expect(r.maximo).toBe(16.7);
  });

  it('a janela curta fecha ao passar de 0,4 s e expõe a duração REAL com a sobra', () => {
    const m = new MetricaQuadros();
    // 23 × 16,7 = 384,1 ms: ainda aberta; o 24º (400,8 ms) fecha.
    for (let i = 0; i < 23; i++) expect(m.registrar(16.7)).toBe(false);
    expect(m.fps).toBeNull();
    expect(m.duracaoJanelaMs).toBeNull();
    expect(m.registrar(16.7)).toBe(true);
    expect(m.fps ?? 0).toBeCloseTo((24 * 1000) / (24 * 16.7), 9);
    expect(m.duracaoJanelaMs).toBeCloseTo(24 * 16.7, 9);
    // Uma janela ainda aberta não sobrescreve a última duração fechada.
    expect(m.registrar(16.7)).toBe(false);
    expect(m.duracaoJanelaMs).toBeCloseTo(24 * 16.7, 9);
    expect(m.registrar(1000)).toBe(true);
    expect(m.duracaoJanelaMs).toBeCloseTo(16.7 + 1000, 9);
    expect(m.fps).toBeCloseTo(2 * 1000 / (16.7 + 1000), 9);
  });

  it('reset e primeiro quadro/retorno ignorado não emprestam tempo à janela nova', () => {
    const m = new MetricaQuadros();
    m.registrar(1000);
    expect(m.duracaoJanelaMs).toBe(1000);
    m.registrar(100); // janela parcial também deve desaparecer no reset
    m.reiniciar();
    m.ignorarProximo();
    expect(m.registrar(5000)).toBe(false);
    expect(m.fps).toBeNull();
    expect(m.duracaoJanelaMs).toBeNull();
    expect(m.registrar(JANELA_FPS_MS - 1)).toBe(false);
    expect(m.duracaoJanelaMs).toBeNull();
    expect(m.registrar(1)).toBe(true);
    expect(m.duracaoJanelaMs).toBe(JANELA_FPS_MS);
    expect(m.fps).toBe(2 * 1000 / JANELA_FPS_MS);
  });

  it('um engasgo de 1000 ms entra INTEIRO: fps cai, máximo 1000, p99 o reflete', () => {
    const m = new MetricaQuadros();
    rodar(m, 16.7, 60);
    const antes = m.fps ?? 0;
    expect(antes).toBeGreaterThan(59);

    // 60 quadros fecharam 2 janelas (24 + 24) e deixaram 12 abertos; o quadro
    // de 1 s fecha a 3ª: 13 quadros em 12 × 16,7 + 1000 ms ≈ 10,8 fps. Com o
    // grampo antigo seriam 12 × 16,7 + 100 = 300 ms e a janela nem fecharia.
    expect(m.registrar(1000)).toBe(true);
    expect(m.fps ?? 99).toBeCloseTo((13 * 1000) / (12 * 16.7 + 1000), 9);
    expect(m.fps ?? 99).toBeLessThan(11);
    const r = m.resumo();
    expect(r.maximo).toBe(1000);
    expect(r.quadros).toBe(61);
    // 1 em 61: acima do p99 só cabe 1 amostra (posto ⌈0,99·61⌉ = 61).
    expect(r.p99).toBe(1000);
    expect(r.p95).toBe(16.7);
    // O grampo antigo (dt ≤ 0,1 s) teria contado 100 ms, não 1000.
    expect(m.resumo().maximo).toBe(1000);
  });

  it('o engasgo sai da janela rolante depois de 10 s de quadros', () => {
    const m = new MetricaQuadros();
    m.registrar(1000);
    // 10 s depois (600 × 16,7 = 10 020 ms) o engasgo já não cabe na janela.
    rodar(m, 16.7, 600);
    expect(m.resumo().maximo).toBe(16.7);
    expect(m.resumo().p99).toBe(16.7);
    // A janela cobre pelo menos 10 s e não sobra amostra além do necessário.
    const q = m.resumo().quadros;
    expect(q * 16.7).toBeGreaterThanOrEqual(JANELA_ROLANTE_MS);
    expect((q - 1) * 16.7).toBeLessThan(JANELA_ROLANTE_MS);
  });

  it('o teto de amostras encurta a janela em tempo, sem crescer', () => {
    const m = new MetricaQuadros();
    rodar(m, 1, 3 * MAX_AMOSTRAS); // 3600 quadros de 1 ms = 3,6 s
    expect(m.resumo().quadros).toBe(MAX_AMOSTRAS);
    expect(m.resumo().maximo).toBe(1);
  });

  it('percentis corretos numa amostra conhecida (posto mais próximo)', () => {
    const um_a_cem = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentilOrdenado(um_a_cem, 95)).toBe(95);
    expect(percentilOrdenado(um_a_cem, 99)).toBe(99);
    expect(percentilOrdenado(um_a_cem, 100)).toBe(100);
    expect(percentilOrdenado(um_a_cem, 50)).toBe(50);
    expect(percentilOrdenado([], 95)).toBe(0);

    // Fora de ordem na entrada: a métrica ordena sozinha.
    const m = new MetricaQuadros();
    const vinte = [7, 3, 20, 1, 15, 9, 12, 5, 18, 2, 11, 4, 16, 8, 19, 6, 14, 10, 17, 13];
    for (const v of vinte) m.registrar(v);
    // n = 20: p95 → posto 19 → 19; p99 → posto ⌈19,8⌉ = 20 → 20.
    expect(m.percentil(95)).toBe(19);
    expect(m.percentil(99)).toBe(20);
    expect(m.percentil(50)).toBe(10);
    expect(m.resumo().maximo).toBe(20);
    expect(m.resumo()).toMatchObject({ p95: 19, p99: 20, maximo: 20, quadros: 20 });
  });

  it('reiniciar zera tudo', () => {
    const m = new MetricaQuadros();
    rodar(m, 16.7, 30);
    m.registrar(1000);
    m.ignorarProximo();
    m.reiniciar();
    expect(m.fps).toBeNull();
    expect(m.resumo().quadros).toBe(0);
    expect(m.resumo().maximo).toBe(0);
    expect(m.resumo()).toEqual({ fps: null, p95: 0, p99: 0, maximo: 0, quadros: 0 });
    // O "ignorar" também foi esquecido: o próximo quadro conta.
    m.registrar(16.7);
    expect(m.resumo().quadros).toBe(1);
    // E a janela curta recomeça do zero (não herda os 30 quadros de antes).
    rodar(m, 16.7, 22);
    expect(m.fps).toBeNull();
    m.registrar(16.7);
    expect(m.fps ?? 0).toBeCloseTo(1000 / 16.7, 6);
  });

  it('ignorarProximo descarta exatamente UM intervalo (1º quadro, volta de aba)', () => {
    const m = new MetricaQuadros();
    m.ignorarProximo();
    expect(m.registrar(5000)).toBe(false); // a pausa da aba não vira engasgo
    expect(m.resumo().quadros).toBe(0);
    m.registrar(16.7);
    expect(m.resumo().quadros).toBe(1);
    expect(m.resumo().maximo).toBe(16.7);
  });

  it('intervalo inválido não entra', () => {
    const m = new MetricaQuadros();
    m.registrar(-3);
    m.registrar(Number.NaN);
    m.registrar(Number.POSITIVE_INFINITY);
    expect(m.resumo().quadros).toBe(0);
    expect(m.fps).toBeNull();
  });
});
