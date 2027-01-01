import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import { colisoresDe } from '../src/sim/contato';
import { ESPECIES_FRUTO, FRUTOS_TESTE, PASSO_FRUTO, estadoAgora, fenologiaDe, novosBuffersFruto, pontosDoFruto, preencherFrutos, seCome } from '../src/sim/frutos';
import { Comidos, INTERAGIR, aoAlcance, atenta, escolher, type Achado } from '../src/sim/interagir';
import { v2 } from '../src/sim/vec';
import { DT, Mesa } from './apoio/mesa';

const TROTE = acoesJson.mover.velocidade, COMER = INTERAGIR.fazer.comer, BOCADA_S = COMER.dura_s, SEGURAR = gestosJson.limiares.segurar_min_ms / 1000, CURTO = acoesJson.rota.curto_px;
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

/** Quanto (px) ela ainda tem de caminho. */
const falta = (m: Mesa): number => m.corpo.totalRota - m.corpo.rotaT;

describe('quando há ícone', () => {
  const vez = (m: Mesa): boolean => atenta(m.corpo);
  it('parada, sim; com as teclas a levando, não', () => {
    const m = new Mesa();
    m.quadro(3);
    expect(vez(m)).toBe(true);
    m.teclado.pressionar('KeyD');
    for (let k = 0; k < 40; k++) { m.quadro(); expect(vez(m)).toBe(false); }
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

  it('no caminho, só com pouco pela frente; correndo, em lugar nenhum', () => {
    for (const corre of [false, true]) {
      const m = new Mesa(), visto: { falta: number; v: boolean }[] = [];
      m.comandos.seguir([v2(200, 640), v2(600, 640)]);
      if (corre) m.comandos.correr();
      while (m.corpo.emRota()) {
        m.quadro();
        if (m.corpo.emRota()) visto.push({ falta: falta(m), v: vez(m) });
      }
      const quase = visto.filter((x) => x.v === true);
      if (corre) { expect(quase).toEqual([]); continue; }
      expect(quase.length).toBeGreaterThan(3);
      expect(visto.filter((x) => x.v === false).length).toBeGreaterThan(20);
      for (const x of visto) expect(x.v).toBe(x.falta <= CURTO);
    }
  });
});

describe('o corpo faz', () => {
  const BOCA_PX = COMER.boca_m * 32;
  it('no meio do caminho ela para na hora, vira para o item e a bocada leva o tempo dela', () => {
    const m = new Mesa();
    m.comandos.seguir([v2(200, 640), v2(600, 640)]);
    m.rodar(0.5);
    const alvo = { ...v2(m.corpo.pos.x, m.corpo.pos.y + BOCA_PX), alto: 0.5 }, onde = { ...m.corpo.pos };
    expect(m.comandos.interagir('comer', alvo)).toBe('ok: comer');
    let s = 0;
    while (!m.eventos.includes('fez:comer')) { m.quadro(); s += DT; expect(m.corpo.pos).toEqual(onde); }
    expect(s).toBeGreaterThanOrEqual(BOCADA_S);
    expect(s).toBeLessThan(BOCADA_S + 0.3);
    expect(m.corpo.emRota()).toBe(false);
    expect(m.corpo.olhar.y).toBeGreaterThan(0.8);
    expect(m.corpo.fazendo()).toBeNull();
  });

  it('a janela que anda no meio da bocada não a vira para outro lado', () => {
    const m = new Mesa(), { x, y } = m.corpo.pos;
    m.comandos.interagir('comer', { ...v2(x, y + BOCA_PX), alto: 0.5 });
    m.quadro(2);
    m.corpo.rebasear(160, 320);
    m.rodar(BOCADA_S + 0.3);
    expect(m.eventos).toContain('fez:comer');
    expect(m.corpo.olhar.y).toBeGreaterThan(0.8);
  });

  /** A fruta a `d` m à direita dela. */
  const naFrente = (m: Mesa, d: number) => ({ ...v2(m.corpo.pos.x + d * 32, m.corpo.pos.y), alto: 0.4 });
  const tronco = (m: Mesa, d: number, raio: number) => { const p = v2(m.corpo.pos.x + d * 32, m.corpo.pos.y); colisoresDe(m.mundo).definir('arvores', [{ tipo: 'arvore', a: p, b: p, raio: raio * 32, altura: 99 }]); return p; };
  const ateFazer = (m: Mesa): number => { let s = 0; for (; s < 3 && !m.eventos.includes('fez:comer'); s += DT) m.quadro(); expect(m.eventos).toContain('fez:comer'); return s; };

  it('longe, ela só anda já virada para a fruta, e o tempo só corre com a boca nela', () => {
    const m = new Mesa(), de = { ...m.corpo.pos }, alvo = naFrente(m, 1.5);
    m.corpo.olhar = v2(-1, 0);
    m.comandos.interagir('comer', alvo);
    m.quadro(3);
    expect(m.corpo.pos).toEqual(de);
    let andou = false;
    while (!m.corpo.fazendo()!.quanto) { m.quadro(); if (m.corpo.pos.x !== de.x) { andou = true; expect(m.corpo.olhar.x).toBeGreaterThan(0.8); } }
    expect(andou).toBe(true);
    expect(Math.abs((alvo.x - m.corpo.pos.x) / 32 - COMER.boca_m)).toBeLessThanOrEqual(0.11);
  });

  it('com um tronco no meio ela para nele, não o atravessa, e desiste: de longe não come', () => {
    const m = new Mesa(), p = tronco(m, 0.8, 0.25), y = m.corpo.pos.y;
    m.comandos.interagir('comer', naFrente(m, 1.6));
    m.rodar(1.5);
    expect([m.eventos.includes('fez:comer'), m.corpo.fazendo()]).toEqual([false, null]);
    expect(m.corpo.pos.x).toBeLessThan(p.x - 0.25 * 32);
    expect(m.corpo.pos.y).toBeCloseTo(y, 3);
  });

  it('a fruta ao pé do tronco: ela chega rente a ele, sem a folga do caminho', () => {
    // O corpo encosta (0,45 m do meio do tronco), e a boca fica na fruta antes disso.
    const m = new Mesa();
    tronco(m, 1.5, 0.25);
    const alvo = naFrente(m, 1.6);
    m.comandos.interagir('comer', alvo);
    ateFazer(m);
    expect((alvo.x - m.corpo.pos.x) / 32 - COMER.boca_m).toBeLessThan(0.12);
  });

  it('na pedra da travessia ela não desce para comer: só come o que a boca já alcança dali', () => {
    for (const [d, come] of [[COMER.boca_m + 0.15, true], [0.2, true], [1.3, false]] as const) {
      const m = new Mesa(), de = { ...m.corpo.pos }, ao = (x: number) => v2(de.x + x * 32, de.y), alvo = naFrente(m, d);
      colisoresDe(m.mundo).definir('flora', [{ tipo: 'travessia', a: ao(-1.5), b: ao(3), passos: [ao(0), ao(1.4)], raio: 0.5 * 32, altura: 0.3, ponte: true }]);
      m.quadro(2);
      expect(m.corpo._naPonte).not.toBeNull();
      expect(m.comandos.alcanca('comer', alvo), `${d}`).toBe(come);
      m.comandos.interagir('comer', alvo);
      m.rodar(1.5);
      expect(m.eventos.includes('fez:comer'), `${d}`).toBe(come);
      expect(m.corpo.pos).toEqual(de);
    }
  });

  it('interrompida enquanto chega, ela não come', () => {
    for (const corta of [(m: Mesa) => m.comandos.desistir(), (m: Mesa) => void m.comandos.dirigir(v2(-1, 0), 'livre'), (m: Mesa) => void m.comandos.pular(), (m: Mesa) => void m.corpo.levarGolpe(v2(-1, 0), 20, 0.3)]) {
      const m = new Mesa();
      m.comandos.interagir('comer', naFrente(m, 1.6));
      m.quadro(6);
      expect([m.corpo.fazendo()!.quanto, m.corpo.emDeslocamento()]).toEqual([0, true]);
      corta(m);
      m.rodar(1.5);
      expect([m.eventos.includes('fez:comer'), m.corpo.fazendo()]).toEqual([false, null]);
    }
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
  function comIcone(haIcone: boolean | (() => boolean) = true, passos = 1) {
    const pediu: string[] = [], anota = (o: string): void => { if (pediu.at(-1) !== o) pediu.push(o); };
    let com = false;
    const m: Mesa = new Mesa({ le: { mundo: {
      baixou: () => anota('baixou'), segurar: () => (anota('segurar'), com ||= (typeof haIcone === 'function' ? haIcone() : haIcone) && m.comandos.interagir('comer', null).startsWith('ok')),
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
    expect(m.pedidos).not.toContain('pararDeCorrer');
  });

  it('sem ícone, segurar com caminho corre, e sem caminho não faz nada', () => {
    const a = comIcone(false);
    a.m.comandos.seguir([v2(200, 640), v2(900, 640)]);
    a.m.segurar();
    expect(a.m.corpo.correndo()).toBe(true);
    a.m.soltar();
    expect(a.m.corpo.correndo()).toBe(false);
    const b = comIcone(false);
    b.m.segurar();
    b.m.quadro();
    expect([b.m.corpo.correndo(), b.m.corpo.fazendo(), b.m.eventos]).toEqual([false, null, []]);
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

  describe('com pouco caminho pela frente, o dedo que para de desenhar é o de quem está parada', () => {
    it.each([1, 4])('o traço curto, com o dedo parado no fim: faz o do ícone, e o próximo arrasto é traço novo (%i passos por quadro)', (passos) => {
      const { m, pediu } = comIcone(true, passos);
      m.descer();
      m.arrastar(0, -30);
      expect(m.corpo.emRota()).toBe(true);
      expect(pediu).not.toContain('segurar');
      for (let k = 0; k * DT * passos < SEGURAR + 0.1 && !m.corpo.fazendo(); k++) m.quadro();
      expect(m.corpo.fazendo()?.oque).toBe('comer');
      expect([m.corpo.emRota(), m.caminho.desenhando()]).toEqual([false, false]);
      m.rodar(BOCADA_S / passos);
      expect(m.eventos).toContain('fez:comer');
      const de = { ...m.corpo.pos };
      m.arrastar(0, -60);
      expect([pediu.at(-1), m.caminho.desenhando(), m.corpo.fazendo()]).toEqual(['soltar', true, null]);
      expect(Math.hypot(m.corpo.traco[0].x - de.x, m.corpo.traco[0].y - de.y)).toBeLessThan(4);
      m.soltar();
      expect(m.corpo.emRota()).toBe(true);
      expect(m.pedidos).not.toContain('correr');
    });

    it('sem ícone, nada a para: ela anda o traço todo e não corre', () => {
      const { m } = comIcone(false);
      m.descer();
      m.arrastar(0, -40);
      m.rodar(4);
      expect([m.corpo.emRota(), m.eventos.includes('rota:fim')]).toEqual([false, true]);
      m.soltar();
      expect(m.pedidos).not.toContain('correr');
    });

    it('no caminho longo com o dedo ainda ali, só quando falta pouco, e ela não corre', () => {
      const { m, pediu } = comIcone();
      m.descer();
      m.arrastar(200);
      let sobra = Infinity;
      for (let k = 0; k < 600 && !m.corpo.fazendo(); k++) {
        sobra = falta(m);
        m.quadro();
        if (sobra > CURTO + 4) expect(pediu).not.toContain('segurar');
      }
      expect(m.corpo.fazendo()?.oque).toBe('comer');
      expect(sobra).toBeGreaterThan(CURTO / 2);
      expect(m.pedidos).not.toContain('correr');
    });

    it('já parada no fim do caminho, também', () => {
      let m: Mesa | null = null;
      const com = comIcone(() => !m!.corpo.emRota());
      m = com.m;
      m.descer();
      m.arrastar(200);
      for (let k = 0; k < 600 && !m.corpo.fazendo(); k++) m.quadro();
      expect([m.corpo.fazendo()?.oque, m.eventos.includes('rota:fim'), m.caminho.desenhando()]).toEqual(['comer', true, false]);
    });

    it('o traço curto que o dedo volta a alongar segue o mesmo, da ponta em que estava, e não interage', () => {
      // Antes do tempo de segurar, com o ícone na tela; e depois dele, sem nada a fazer.
      for (const [icone, espera] of [[true, SEGURAR * 0.7], [false, SEGURAR * 1.5]] as const) {
        const { m, pediu } = comIcone(icone), ativa = new Mesa({ le: { mundo: m.le.mundo } });
        ativa.descer();
        ativa.arrastar(0, -40);
        const de = { ...ativa.corpo.traco[0] };
        ativa.rodar(espera);
        expect(ativa.caminho.desenhando()).toBe(true);
        ativa.arrastar(0, -160);
        ativa.quadro();
        expect(ativa.corpo.traco[0]).toEqual(de);
        expect(ativa.caminho.fim()!.y - de.y).toBeCloseTo(-200, 6);
        ativa.rodar(0.2);
        expect(ativa.corpo.emRota()).toBe(true);
        expect(ativa.corpo.fazendo()).toBeNull();
        expect(pediu.includes('segurar')).toBe(!icone);
      }
    });

    it('correndo, nem no fim do caminho: a corrida travada vai até o fim', () => {
      const { m, pediu } = comIcone();
      m.comandos.seguir([v2(200, 640), v2(700, 640)]);
      m.quadro();
      m.comandos.correr();
      m.descer();
      m.arrastar(100);
      expect([m.corpo.correndo(), m.caminho.desenhando()]).toEqual([true, true]);
      while (m.corpo.emRota()) {
        expect(m.corpo.correndo()).toBe(true);
        expect(pediu).not.toContain('segurar');
        m.quadro();
      }
      expect([m.eventos.includes('rota:fim'), pediu.includes('segurar'), m.corpo.fazendo()]).toEqual([true, false, null]);
    });

    it('no ar também não corre: o pulo no meio do caminho curto não muda o que segurar faz', () => {
      const { m } = comIcone(false);
      m.descer();
      m.arrastar(0, -40);
      m.soltar();
      m.comandos.pular();
      m.quadro();
      expect([m.corpo.noAr(), m.corpo.emRota(), atenta(m.corpo)]).toEqual([true, true, false]);
      m.comandos.correr();
      expect(m.corpo.correndo()).toBe(false);
    });

    it('comeu, levantou e desenhou de novo: o caminho novo vale inteiro', () => {
      const { m } = comIcone();
      m.descer();
      m.arrastar(0, -30);
      m.rodar(SEGURAR + 0.1);
      expect(m.corpo.fazendo()?.oque).toBe('comer');
      m.soltar();
      m.quadro(2);
      m.descer();
      m.arrastar(200, 0, 2);
      m.soltar();
      m.quadro();
      expect(m.corpo.emRota()).toBe(true);
      expect(falta(m)).toBeGreaterThan(300);
    });

    it('o dedo que desce de novo com pouco caminho pela frente não corre; com muito, corre', () => {
      for (const longe of [CURTO - 5, 400]) {
        const { m } = comIcone(false);
        m.comandos.seguir([v2(200, 640), v2(200 + longe, 640)]);
        m.segurar();
        expect(m.corpo.correndo()).toBe(longe > CURTO);
      }
    });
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
  });
});
