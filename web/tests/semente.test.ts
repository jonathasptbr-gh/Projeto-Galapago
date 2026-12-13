import { describe, expect, it } from 'vitest';
import { LIMITE_COORDENADA, SEMENTE_MUNDO } from '../src/sim/mapa/campo';
import { SEMENTE_MAX, normalizarSemente, origemDaBusca, sementeDaBusca, sementeDaFracao } from '../src/sim/mapa/semente';
import { decidirAbertura, urlSemMundo } from '../src/abertura';

describe('semente e origem da URL (F4)', () => {
  it('lê semente e seed; ausente/inválida cai na padrão', () => {
    expect(sementeDaBusca('')).toBe(SEMENTE_MUNDO);
    expect(sementeDaBusca('?semente=42')).toBe(42);
    expect(sementeDaBusca('?seed=7')).toBe(7);
    expect(sementeDaBusca('?semente=0')).toBe(0);
    expect(sementeDaBusca('?semente=-1')).toBe(SEMENTE_MUNDO);
    expect(sementeDaBusca('?semente=abc')).toBe(SEMENTE_MUNDO);
    expect(sementeDaBusca('?semente=2.5')).toBe(SEMENTE_MUNDO);
  });

  it('lê origem múltipla de 16 dentro do limite de coordenadas; resto é null', () => {
    expect(origemDaBusca('')).toBeNull();
    expect(origemDaBusca('?x=-80&z=-64')).toEqual([-80, -64]);
    expect(origemDaBusca('?x=0&z=0')).toEqual([0, 0]);
    expect(origemDaBusca('?x=1&z=0')).toBeNull();
    expect(origemDaBusca('?x=0')).toBeNull();
    // Sem borda (G1): longe da antiga borda de 1024 é aceito.
    expect(origemDaBusca('?x=9984&z=0')).toEqual([9984, 0]);
    expect(origemDaBusca(`?x=${LIMITE_COORDENADA}&z=0`)).toBeNull();
    const metade = LIMITE_COORDENADA;
    expect(origemDaBusca(`?x=${-metade}&z=${-metade}`)).toEqual([-metade, -metade]);
  });
});

describe('S1 — a mesma regra para a URL e a tela de abertura', () => {
  it('normalizarSemente: inteiro de 0 a SEMENTE_MAX; vazio, fração, negativo e acima da faixa são recusados', () => {
    expect(normalizarSemente('42')).toBe(42);
    expect(normalizarSemente('  7 ')).toBe(7);
    expect(normalizarSemente('0')).toBe(0);
    expect(normalizarSemente(String(SEMENTE_MAX))).toBe(SEMENTE_MAX);
    for (const ruim of ['', '   ', '-1', '2.5', 'abc', String(SEMENTE_MAX + 1), '99999999999', 'Infinity', 'NaN']) {
      expect(normalizarSemente(ruim), ruim).toBeNull();
    }
    // A URL usa a mesma regra: `?semente=` vazio não vira 0, cai na padrão.
    expect(sementeDaBusca('?semente=')).toBe(SEMENTE_MUNDO);
    expect(sementeDaBusca(`?semente=${SEMENTE_MAX + 1}`)).toBe(SEMENTE_MUNDO);
  });

  it('sementeDaFracao cobre a faixa inteira e nunca sai dela', () => {
    expect(sementeDaFracao(0)).toBe(0);
    expect(sementeDaFracao(0.5)).toBe(2 ** 30);
    expect(sementeDaFracao(0.999999999999)).toBeLessThanOrEqual(SEMENTE_MAX);
    expect(sementeDaFracao(1)).toBe(SEMENTE_MAX);
    expect(sementeDaFracao(Number.NaN)).toBe(0);
    for (let i = 0; i < 100; i++) expect(normalizarSemente(String(sementeDaFracao(i / 100)))).not.toBeNull();
  });

  it('link com semente válida entra direto (com o canto); sem semente ou inválida, a tela', () => {
    expect(decidirAbertura('?semente=42&x=-80&z=-64', '7')).toEqual({ tipo: 'link', semente: 42, origem: [-80, -64] });
    expect(decidirAbertura('?seed=5', null)).toEqual({ tipo: 'link', semente: 5, origem: null });
    expect(decidirAbertura('', '7')).toEqual({ tipo: 'tela', preenchida: 7, aviso: null });
    expect(decidirAbertura('?debug=1', null)).toEqual({ tipo: 'tela', preenchida: SEMENTE_MUNDO, aviso: null });
    // Última guardada corrompida: a tela abre com a padrão.
    expect(decidirAbertura('', 'lixo')).toEqual({ tipo: 'tela', preenchida: SEMENTE_MUNDO, aviso: null });
    const ruim = decidirAbertura('?semente=-3', '7');
    expect(ruim.tipo).toBe('tela');
    if (ruim.tipo === 'tela') {
      expect(ruim.preenchida).toBe(7);
      expect(ruim.aviso).toContain('-3');
    }
  });

  it('trocar semente tira semente e canto da URL e guarda o resto', () => {
    expect(urlSemMundo('https://a.b/P/?semente=42&x=16&z=32&debug=1')).toBe('https://a.b/P/?debug=1');
    expect(urlSemMundo('https://a.b/P/?seed=9')).toBe('https://a.b/P/');
  });
});
