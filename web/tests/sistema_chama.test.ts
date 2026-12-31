import { describe, expect, it } from 'vitest';
import { MAX_PEDACOS } from '../src/chama_view';
import { fogoFalso, palcoDaChama } from './apoio/chama_palco';

const cordao = (n = 12): ReturnType<typeof fogoFalso> => {
  const f = fogoFalso();
  for (let x = 40 - n / 2; x < 40 + n / 2; x++) f.acender(x, 40);
  return f;
};

describe('a chama e a fumaça no quadro', () => {
  it('sem fogo não desenha nada, fora o primeiro quadro, que compila atrás da tela de carga', () => {
    const p = palcoDaChama(fogoFalso());
    p.chama.aquecer();
    p.anda(0, 1);
    expect(p.pintou.vezes).toBe(1);
    expect(p.cola.visible, 'a camada também compila ali').toBe(true);
    p.anda(1);
    expect(p.pintou.vezes).toBe(1);
    expect(p.cola.visible).toBe(false);
  });
  it('acende, pinta a cada quadro e, apagado o fogo, some depois da última fumaça', () => {
    const f = cordao(), p = palcoDaChama(f);
    p.anda(2);
    expect(p.pintou.vezes).toBeGreaterThan(100);
    expect(p.cola.visible).toBe(true);
    expect(p.conta().instancias).toBeGreaterThan(4 * 12);
    expect(p.conta().nuvens).toBeGreaterThan(0);
    f.apagar();
    p.anda(1);
    expect(p.cola.visible).toBe(true);
    p.anda(6);
    expect(p.cola.visible).toBe(false);
    const parou = p.pintou.vezes;
    p.anda(1);
    expect(p.pintou.vezes).toBe(parou);
  });
  it('no Artístico não aparece, nem com o fogo aceso, e volta com o Natural', () => {
    const p = palcoDaChama(cordao());
    p.anda(1);
    p.chama.tela({ modo: 'artistico', largura: 1, altura: 1, toque: true });
    const antes = p.pintou.vezes;
    p.anda(1);
    expect(p.pintou.vezes).toBe(antes);
    expect(p.cola.visible).toBe(false);
    p.chama.tela({ modo: 'natural', largura: 1, altura: 1, toque: true });
    p.anda(0.2);
    expect(p.cola.visible).toBe(true);
  });
  it('fogo fora da vista não custa pedaço, e a camada só cobre o pedaço da tela onde ele está', () => {
    const f = fogoFalso();
    f.acender(4, 4);
    const longe = palcoDaChama(f, { foco: [60, 0, 60] });
    longe.anda(0.2);
    expect(longe.conta().instancias).toBe(longe.conta().nuvens);
    const perto = palcoDaChama(cordao(2));
    perto.anda(0.5);
    const [x0, y0, x1, y1] = perto.conta().caixa;
    expect((x1 - x0) * (y1 - y0)).toBeLessThan(4);
  });
  it('incêndio na janela inteira: cabe na lista e em nenhum quadro passa do teto', () => {
    const f = fogoFalso(), p = palcoDaChama(f, { altura: 45, pitch: -1.5 });
    for (let x = 0; x < 80; x++) for (let z = 0; z < 80; z++) f.acender(x, z);
    p.anda(1.5);
    const c = p.conta();
    expect(c.nivel).toBe(3);
    expect(c.instancias).toBeLessThan(MAX_PEDACOS);
    expect(c.instancias).toBeGreaterThan(700);
  });
  it('a janela que troca não apaga a chama, e a cratera refaz a altura dela', () => {
    const f = cordao();
    let fundo = 0;
    const p = palcoDaChama(f, { chao: () => fundo });
    p.anda(1);
    const cheia = p.conta().instancias;
    Object.assign(f, { origem: [16, 0] });
    p.janela.mapa.origem = [16, 0];
    f.apagar();
    for (let x = 34; x < 46; x++) f.acender(x - 16, 40);
    p.chama.mudou.janela();
    p.anda(0, 1);
    expect(p.conta().instancias).toBeGreaterThan(0.7 * cheia);
    expect(new Set(p.alturas())).toEqual(new Set([0]));
    fundo = -3;
    p.anda(0, 1);
    expect(new Set(p.alturas())).toEqual(new Set([0]));
    p.chama.mudou.relevo();
    p.anda(0, 1);
    expect(new Set(p.alturas())).toEqual(new Set([-3]));
  });
});
