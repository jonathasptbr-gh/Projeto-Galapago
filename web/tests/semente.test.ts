import { describe, expect, it } from 'vitest';
import { LIMITE_COORDENADA } from '../src/sim/mapa/campo';
import { SEMENTE_MAX, normalizarSemente, origemDaBusca, sementeDaFracao } from '../src/sim/mapa/semente';
import { ANIMAIS } from '../src/sim/animal';
import { decidirAbertura, urlDoMenu, urlDoMundo, urlSemMundo } from '../src/abertura';

describe('origem da URL', () => {
  it('lê origem múltipla de 16 dentro do limite de coordenadas; resto é null', () => {
    expect(origemDaBusca('')).toBeNull();
    expect(origemDaBusca('?x=-80&z=-64')).toEqual([-80, -64]);
    expect(origemDaBusca('?x=0&z=0')).toEqual([0, 0]);
    expect(origemDaBusca('?x=1&z=0')).toBeNull();
    expect(origemDaBusca('?x=0')).toBeNull();
    // Vazio (ou só espaço) não é 0: vale a mesma regra da semente.
    for (const ruim of ['?x=&z=', '?x=&z=16', '?x=16&z=', '?x&z', '?x=%20&z=0', '?x=0&z=+']) expect(origemDaBusca(ruim), ruim).toBeNull();
    expect(decidirAbertura('?semente=42&x=&z=', 0.5)).toEqual({ semente: 42, origem: null, animal: null, menu: null });
    // Sem borda (G1): longe da antiga borda de 1024 é aceito.
    expect(origemDaBusca('?x=9984&z=0')).toEqual([9984, 0]);
    expect(origemDaBusca(`?x=${LIMITE_COORDENADA}&z=0`)).toBeNull();
    const metade = LIMITE_COORDENADA;
    expect(origemDaBusca(`?x=${-metade}&z=${-metade}`)).toEqual([-metade, -metade]);
  });
});

describe('a mesma regra para a URL e o menu', () => {
  it('normalizarSemente: inteiro de 0 a SEMENTE_MAX; vazio, fração, negativo e acima da faixa são recusados', () => {
    expect(normalizarSemente('42')).toBe(42);
    expect(normalizarSemente('  7 ')).toBe(7);
    expect(normalizarSemente('0')).toBe(0);
    expect(normalizarSemente(String(SEMENTE_MAX))).toBe(SEMENTE_MAX);
    for (const ruim of ['', '   ', '-1', '2.5', 'abc', String(SEMENTE_MAX + 1), '99999999999', 'Infinity', 'NaN']) {
      expect(normalizarSemente(ruim), ruim).toBeNull();
    }
  });

  it('sementeDaFracao cobre a faixa inteira e nunca sai dela', () => {
    expect(sementeDaFracao(0)).toBe(0);
    expect(sementeDaFracao(0.5)).toBe(2 ** 30);
    expect(sementeDaFracao(0.999999999999)).toBeLessThanOrEqual(SEMENTE_MAX);
    expect(sementeDaFracao(1)).toBe(SEMENTE_MAX);
    expect(sementeDaFracao(Number.NaN)).toBe(0);
    for (let i = 0; i < 100; i++) expect(normalizarSemente(String(sementeDaFracao(i / 100)))).not.toBeNull();
  });

  it('link com semente válida entra direto (com o canto); sem ela, ou com uma que não vale, o menu num mundo sorteado', () => {
    expect(decidirAbertura('?semente=42&x=-80&z=-64', 0.5)).toEqual({ semente: 42, origem: [-80, -64], animal: null, menu: null });
    expect(decidirAbertura('?seed=5&menu=7', 0.5)).toEqual({ semente: 5, origem: null, animal: null, menu: null });
    // O animal só vem do link que o diz; no menu é sempre o primeiro, a bola.
    expect(decidirAbertura('?semente=5&animal=cobra', 0.5).animal).toBe('cobra');
    expect(decidirAbertura('?semente=5&animal=lixo', 0.5).animal).toBeNull();
    expect(ANIMAIS[0]).toBe('bola');
    for (const busca of ['', '?animal=cobra', '?debug=1', '?x=16&z=16', '?menu=', '?menu=lixo']) expect(decidirAbertura(busca, 0.5), busca).toEqual({ semente: 2 ** 30, origem: null, animal: 'bola', menu: { aviso: '' } });
    expect(decidirAbertura('?menu=42', 0.5)).toEqual({ semente: 42, origem: null, animal: 'bola', menu: { aviso: '' } });
    const ruim = decidirAbertura('?semente=-3', 0.25);
    expect(ruim.semente).toBe(2 ** 29);
    expect(ruim.menu?.aviso).toContain('-3');
  });

  it('trocar semente tira semente e canto da URL e guarda o resto', () => {
    expect(urlSemMundo('https://a.b/P/?semente=42&x=16&z=32&debug=1')).toBe('https://a.b/P/?debug=1');
    expect(urlSemMundo('https://a.b/P/?seed=9')).toBe('https://a.b/P/');
    expect(urlDoMenu('https://a.b/P/?semente=42&animal=cobra&x=16&z=32&debug=1', 42)).toBe('https://a.b/P/?debug=1&menu=42');
    expect(urlDoMundo('https://a.b/P/?menu=7&debug=1', 9, 'garca')).toBe('https://a.b/P/?debug=1&semente=9&animal=garca');
    expect(urlDoMundo('https://a.b/P/?menu=7', 9, 'bola', [16, -32])).toBe('https://a.b/P/?semente=9&animal=bola&x=16&z=-32');
  });
});
