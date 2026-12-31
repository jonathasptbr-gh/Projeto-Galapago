import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import { ESPECIES_FRUTO, FRUTOS_TESTE, PASSO_FRUTO, estadoAgora, fenologiaDe, novosBuffersFruto, pontosDoFruto, preencherFrutos, seCome } from '../src/sim/frutos';
import { Comidos, INTERAGIR, aoAlcance, atenta, escolher, type Achado } from '../src/sim/interagir';
import { v2 } from '../src/sim/vec';
import { DT, Mesa } from './apoio/mesa';

const PX = 32, TROTE = acoesJson.mover.velocidade, COMER = INTERAGIR.fazer.comer, BOCADA_S = COMER.dura_s, SEGURAR = gestosJson.limiares.segurar_min_ms / 1000;
const maca = fenologiaDe('macieira')!, MADURO = maca.maduro + 0.06, VERDE = (maca.verde + maca.maduro) / 2;
const pomar = (semente: number): number[] => {
  const b: number[] = [];
  for (let k = 0; k < 6; k++) {
    // Galhos baixos e altos: a boca só chega aos de baixo.
    const ancoras = Array.from({ length: 24 }, (_, i) => [Math.cos(i * 2.4) * 1.5, 0.6 + (i % 5) * 0.5, Math.sin(i * 2.4) * 1.5]);
    pontosDoFruto({ especie: 'macieira', ancoras, x: 3 + 4 * k + semente * 40, z: 5, y: 0, giro: k, escala: [1, 1, 1] }, () => 0, null, b);
  }
  return b;
};

describe('o que ela alcança', () => {
  it.each([42, 7, 1234])('semente %i: só o que se come, na fase de comer, perto e baixo; o comido some do alcance e do desenho', (s) => {
    const pontos = pomar(s), comidos = new Comidos();
    const achar = (fracao: number, x: number, alto = 1.4): Achado[] => aoAlcance(pontos, fracao, x + s * 40, 0, 5, { ...COMER, alto_m: alto }, ESPECIES_FRUTO, comidos, []);
    let n = 0;
    for (let x = 0; x < 28; x += 0.5) {
      expect(achar(VERDE, x)).toEqual([]);
      for (const a of achar(MADURO, x)) {
        n++;
        expect(seCome(a.especie)).toBe(true);
        expect(Math.hypot(a.onde.x - x - s * 40, a.onde.z - 5)).toBeCloseTo(a.d, 6);
        expect(a.d).toBeLessThanOrEqual(COMER.alcance_m);
        expect(a.onde.y).toBeLessThanOrEqual(1.4);
      }
    }
    expect(n).toBeGreaterThan(0);
    const x = 3, antes = achar(MADURO, x, 9), buf = novosBuffersFruto(pontos.length / PASSO_FRUTO);
    const desenha = (fracao: number): number => preencherFrutos(pontos, fracao, buf, undefined, undefined, null, null, null, (...a) => comidos.esconde(...a));
    const cheio = desenha(MADURO), { semente, x: gx, z: gz } = antes[0];
    comidos.marcar(semente, gx, gz, MADURO);
    expect(achar(MADURO, x, 9)).toHaveLength(antes.length - 1);
    expect(desenha(MADURO)).toBe(cheio - 1);
    // O chunk pode passar o ano fora da tela: ele volta no outro ciclo, sem depender do desenho.
    comidos.passar(MADURO + 0.1);
    expect(comidos.tamanho).toBe(1);
    // Um pouco para trás, ou meio ano depois (o zimbro ainda se come), não volta.
    comidos.passar(MADURO - 0.05);
    comidos.passar((MADURO + 0.52) % 1);
    expect(comidos.tamanho).toBe(1);
    comidos.passar((MADURO + 0.7) % 1);
    expect(comidos.tamanho).toBe(0);
    comidos.marcar(semente, gx, gz, MADURO);
    // O calendário o leva para fora da fase de comer: no ciclo seguinte ele está lá de novo.
    desenha(VERDE);
    expect(comidos.tamanho).toBe(0);
    expect(desenha(MADURO)).toBe(cheio);
  });

  it('nem o alto demais nem o do pé da barranca', () => {
    const pontos = pomar(7), achar = (chaoY: number): number[] => aoAlcance(pontos, MADURO, 283, chaoY, 5, { ...COMER, alcance_m: 4 }, ESPECIES_FRUTO, new Comidos(), []).map((a) => a.onde.y);
    const alturas = achar(0);
    expect(alturas.length).toBeGreaterThan(0);
    for (const chaoY of [-3, -0.8, 0.8, 1.6, 3]) for (const y of achar(chaoY)) expect([y - chaoY <= COMER.alto_m, chaoY - y <= COMER.baixo_m]).toEqual([true, true]);
    expect(achar(Math.min(...alturas) + COMER.baixo_m + 0.05)).not.toContain(Math.min(...alturas));
  });

  it('o maduro e o que caiu bom se comem; o do galho queimado, não', () => {
    const pontos = pomar(7), fases = new Set<string>();
    for (let t = 0; t < 1; t += 0.01) for (const a of aoAlcance(pontos, t, 283, 0, 5, { alcance_m: 6, alto_m: 9, baixo_m: 9 }, ESPECIES_FRUTO, new Comidos(), [])) fases.add(estadoAgora(maca, t, a.semente, a.x, a.z).fase);
    expect([...fases].sort()).toEqual(['chao', 'maduro']);
    expect(aoAlcance(pontos, MADURO, 283, 0, 5, { ...COMER, alcance_m: 6 }, ESPECIES_FRUTO, new Comidos(), [], null, () => true)).toEqual([]);
  });

  it('o comido segue escondido enquanto apodreceria', () => {
    const c = new Comidos();
    c.marcar(5, 1, 2, 0.4);
    expect((['maduro', 'chao', 'podre'] as const).map((f) => c.esconde(5, 1, 2, f))).toEqual([true, true, true]);
    expect(c.esconde(5, 1, 2, 'flor')).toBe(false);
    expect(c.tem(5, 1, 2)).toBe(false);
  });

  it('o fruto que caiu na água, sem chão, não se come', () => {
    const pontos = pomar(3);
    for (let o = 0; o < pontos.length; o += PASSO_FRUTO) pontos[o + 4] = NaN;
    FRUTOS_TESTE.maduros = false;
    for (let t = 0; t < 1; t += 0.02) for (const a of aoAlcance(pontos, t, 127, 0, 5, { alcance_m: 3, alto_m: 9, baixo_m: 9 }, ESPECIES_FRUTO, new Comidos(), [])) {
      expect(estadoAgora(maca, t, a.semente, a.x, a.z).fase).toBe('maduro');
    }
  });

  it('o ícone fica no mais perto e só troca por outro claramente mais perto', () => {
    const itens = [{ n: 'a', d: 0.9 }, { n: 'b', d: 0.8 }];
    const era = (n: string) => (i: { n: string }): boolean => i.n === n;
    expect(escolher(itens, era(''), 0.2)?.n).toBe('b');
    expect(escolher(itens, era('a'), 0.2)?.n).toBe('a');
    expect(escolher(itens, era('a'), 0.05)?.n).toBe('b');
    expect(escolher([], era('a'), 0.2)).toBeNull();
  });
});

describe('quando há ícone', () => {
  const vez = (m: Mesa): boolean => atenta(m.corpo, INTERAGIR, PX);
  it('parada, e no andar lento do joystick; no passo inteiro, no trote e na corrida, não', () => {
    const m = new Mesa();
    m.quadro(3);
    expect(vez(m)).toBe(true);
    m.descer();
    m.arrastar(22);
    m.rodar(0.3);
    expect(vez(m)).toBe(true);
    m.arrastar(40);
    m.rodar(0.3);
    expect(vez(m)).toBe(false);
    m.soltar();
    m.quadro();
    expect(vez(m)).toBe(true);
    m.teclado.pressionar('KeyD');
    for (let k = 0; k < 40; k++) { m.quadro(); expect(vez(m)).toBe(false); }
  });

  it('encostada no que a barra, também, por mais que o dedo peça', () => {
    const m = new Mesa();
    m.descer();
    m.arrastar(110, 0, 20);
    expect(vez(m)).toBe(false);
    m.corpo.pos = v2(60 * 32 - 20, 640);
    m.rodar(1.5);
    expect(m.corpo._vel).toBe(0);
    expect(vez(m)).toBe(true);
  });

  it.each([1, 0.75, 0.5])('no embalo da corrida, não, nem no caminho novo que ela já pega a trote; no ar e presa, também não (chão a %f)', (chao) => {
    const m = new Mesa(), n = new Mesa();
    for (const { corpo } of [m, n]) corpo.terreno = { fatorVelocidade: () => chao } as never;
    m.teclado.pressionar('KeyD');
    m.teclado.pressionar('ShiftLeft');
    m.rodar(1);
    m.teclado.soltar('ShiftLeft');
    m.teclado.soltar('KeyD');
    let freou = 0;
    for (let k = 0; k < 60; k++) {
      m.quadro();
      if (m.corpo._vel > TROTE * chao * 1.06) { freou++; expect(vez(m)).toBe(false); }
    }
    expect(freou).toBeGreaterThan(0);
    expect(vez(m)).toBe(true);
    n.comandos.seguir([v2(200, 640), v2(900, 640)]);
    n.rodar(1.2);
    n.comandos.seguir([{ ...n.corpo.pos }, v2(n.corpo.pos.x, 1000)]);
    for (let k = 0; k < 20; k++) { n.quadro(); expect(vez(n)).toBe(false); }
    const ar = new Mesa();
    ar.comandos.pular();
    ar.quadro(3);
    expect(vez(ar)).toBe(false);
    const presa = new Mesa();
    presa.quadro(2);
    presa.corpo.levarGolpe(v2(1, 0), 0, 0.5);
    expect(vez(presa)).toBe(false);
  });

  it('no caminho, só logo no começo e no fim dele; correndo, em lugar nenhum', () => {
    for (const corre of [false, true]) {
      const m = new Mesa(), visto: { andou: number; falta: number; v: boolean }[] = [];
      m.comandos.seguir([v2(200, 640), v2(600, 640)]);
      if (corre) m.comandos.correr();
      while (m.corpo.emRota()) {
        m.quadro();
        if (m.corpo.emRota()) visto.push({ ...m.corpo.doCaminho(), v: vez(m) });
      }
      const quase = visto.filter((x) => x.v === true);
      if (corre) { expect(quase).toEqual([]); continue; }
      expect(quase.some((x) => x.andou <= INTERAGIR.comeco_m * PX)).toBe(true);
      expect(quase.some((x) => x.falta <= INTERAGIR.fim_m * PX)).toBe(true);
      expect(visto.filter((x) => x.v === false).length).toBeGreaterThan(20);
      for (const x of quase) expect(Math.min(x.andou - INTERAGIR.comeco_m * PX, x.falta - INTERAGIR.fim_m * PX)).toBeLessThanOrEqual(0);
    }
  });
});

describe('o corpo faz', () => {
  it('no meio do caminho ela para na hora, vira para o item e a bocada leva o tempo dela', () => {
    const m = new Mesa();
    m.comandos.seguir([v2(200, 640), v2(600, 640)]);
    m.rodar(0.5);
    const alvo = v2(m.corpo.pos.x, m.corpo.pos.y + 40), onde = { ...m.corpo.pos };
    expect(m.comandos.interagir('comer', alvo)).toBe('ok: comer');
    let s = 0;
    while (!m.eventos.includes('fez:comer')) { m.quadro(); s += DT; expect(m.corpo.pos).toEqual(onde); }
    expect(s).toBeCloseTo(BOCADA_S, 1);
    expect(m.corpo.emRota()).toBe(false);
    expect(m.corpo.olhar.y).toBeGreaterThan(0.8);
    expect(m.corpo.fazendo()).toBeNull();
  });

  it('a janela que anda no meio da bocada não a vira para outro lado', () => {
    const m = new Mesa(), { x, y } = m.corpo.pos;
    m.comandos.interagir('comer', v2(x, y + 40));
    m.quadro(2);
    m.corpo.rebasear(160, 320);
    m.rodar(BOCADA_S);
    expect(m.eventos).toContain('fez:comer');
    expect(m.corpo.olhar.y).toBeGreaterThan(0.8);
  });

  it('soltar antes desiste; andar, pular e levar golpe interrompem', () => {
    const cortes: ((m: Mesa) => void)[] = [
      (m) => m.comandos.desistir(), (m) => void m.comandos.dirigir(v2(1, 0), 'livre'), (m) => void m.comandos.pular(),
      (m) => void m.comandos.seguir([v2(200, 640), v2(400, 640)]), (m) => void m.corpo.levarGolpe(v2(1, 0), 20, 0.3),
    ];
    for (const corta of cortes) {
      const m = new Mesa();
      m.comandos.interagir('comer', null);
      m.rodar(BOCADA_S * 0.6);
      corta(m);
      m.rodar(1);
      expect(m.eventos).not.toContain('fez:comer');
      expect(m.corpo.fazendo()).toBeNull();
    }
  });

  it('no ar e atordoada, recusa', () => {
    const m = new Mesa();
    m.comandos.pular();
    m.quadro(3);
    expect(m.comandos.interagir('comer', null)).toContain('recusado');
    m.rodar(2);
    m.corpo.levarGolpe(v2(1, 0), 20, 0.5);
    expect(m.comandos.interagir('comer', null)).toContain('recusado');
  });
});

describe('o gesto', () => {
  /** O ícone de brinquedo: guarda o que o dedo pediu. */
  function comIcone(haIcone = true, passos = 1) {
    const pediu: string[] = [], anota = (o: string): void => { if (pediu.at(-1) !== o) pediu.push(o); };
    let com = false;
    const m: Mesa = new Mesa({ le: { mundo: {
      baixou: () => anota('baixou'), segurar: () => (anota('segurar'), com ||= haIcone && m.comandos.interagir('comer', null).startsWith('ok')),
      soltar: () => { anota('soltar'); com = false; m.comandos.desistir(); },
    } } });
    m.passosPorQuadro = passos;
    return { m, pediu };
  }

  it.each([1, 4])('com ícone, segurar faz o que ele mostra, também no fim de um caminho, e não corre nem a abaixa (%i passos por quadro)', (passos) => {
    const { m, pediu } = comIcone(true, passos);
    m.comandos.seguir([v2(200, 640), v2(330, 640)]);
    m.rodar(0.4);
    m.segurar();
    m.rodar(0.2);
    expect(m.corpo.fazendo()?.oque ?? 'comer').toBe('comer');
    m.rodar(BOCADA_S);
    m.soltar();
    expect(pediu).toEqual(['baixou', 'segurar', 'soltar']);
    expect(m.eventos.filter((e) => e === 'fez:comer')).toHaveLength(1);
    expect(m.pedidos).not.toContain('correr');
    expect(m.pedidos).not.toContain('abaixar');
    expect(m.pedidos).not.toContain('pararDeCorrer');
  });

  it('sem ícone, segurar com caminho corre, e sem caminho a abaixa', () => {
    const a = comIcone(false);
    a.m.comandos.seguir([v2(200, 640), v2(900, 640)]);
    a.m.segurar();
    expect(a.m.corpo.correndo()).toBe(true);
    a.m.soltar();
    expect(a.m.corpo.correndo()).toBe(false);
    const b = comIcone(false);
    b.m.segurar();
    expect(b.m.pedidos).toContain('abaixar');
  });

  it('um toque e dois toques, com ícone, seguem sendo habilidade', () => {
    const { m, pediu } = comIcone();
    m.tocar();
    m.quadro(3);
    m.tocar();
    m.quadro(3);
    expect(m.pedidos).toContain('pular');
    expect(pediu).not.toContain('segurar');
  });

  it.each([1, 4])('do joystick, o dedo de volta ao ponto do toque segura; sair de novo larga e volta a ser joystick (%i passos por quadro)', (passos) => {
    const { m, pediu } = comIcone(true, passos);
    m.descer();
    m.arrastar(40);
    m.rodar(0.3);
    expect(m.corpo.dirigindo()).toBe(true);
    m.arrastar(-38);
    expect(pediu).not.toContain('segurar');
    m.rodar(SEGURAR + 0.1);
    expect(pediu).toContain('segurar');
    m.arrastar(40);
    m.rodar(0.3);
    expect(pediu.at(-1)).toBe('soltar');
    expect(m.corpo.fazendo()).toBeNull();
    expect(m.corpo.dirigindo()).toBe(true);
    // Além do limite, é caminho.
    m.arrastar(140);
    m.quadro(2);
    expect(m.caminho.desenhando()).toBe(true);
    m.soltar();
    expect(m.corpo.emRota()).toBe(true);
  });

  it('sem ícone, o dedo de volta ao ponto do toque também a abaixa', () => {
    const { m } = comIcone(false);
    m.descer();
    m.arrastar(40);
    m.rodar(0.3);
    m.arrastar(-38);
    m.rodar(SEGURAR + 0.5);
    expect(m.pedidos.filter((p) => p === 'abaixar')).toHaveLength(1);
    expect(m.pedidos).not.toContain('correr');
  });

  it('passar pelo ponto do toque sem parar nele não segura', () => {
    const { m, pediu } = comIcone();
    m.descer();
    m.arrastar(40);
    m.rodar(0.3);
    m.arrastar(-80, 0, 16);
    m.rodar(1);
    expect(pediu).not.toContain('segurar');
    expect(m.corpo.dirigindo()).toBe(true);
  });

  it('interrompido pelo sistema, larga o que fazia', () => {
    const { m } = comIcone();
    m.segurar();
    m.quadro(3);
    expect(m.corpo.fazendo()).not.toBeNull();
    m.caminho.perder(1);
    m.rodar(1);
    expect(m.eventos).not.toContain('fez:comer');
  });
});

describe('a tecla', () => {
  it('E segurada pede a cada quadro, e soltar larga uma vez', () => {
    const pediu: string[] = [];
    const m = new Mesa({ le: { mundo: { baixou: () => {}, segurar: (quem) => pediu.push(quem) > 0, soltar: (quem) => void pediu.push(`soltou ${quem}`) } } });
    m.quadro(3);
    m.teclado.pressionar('KeyE');
    m.quadro(3);
    m.teclado.soltar('KeyE');
    m.quadro(3);
    expect(pediu).toEqual(['tecla', 'tecla', 'tecla', 'soltou tecla']);
    expect(m.pedidos).not.toContain('abaixar');
  });
});
