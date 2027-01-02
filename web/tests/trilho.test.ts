/** As ajudas do caminho pela direção do joystick (docs/guias/criatura.md#joystick-invisível): contorno, pulo e tronco-ponte. */
import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import type { Colisor } from '../src/sim/contato';
import type { Corpo } from '../src/sim/corpo';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { VOLTA_MAX_M } from '../src/sim/trilho';
import { type Vec2, distance, v2 } from '../src/sim/vec';
import { semDesvio } from './apoio/sem_desvio';
import { lugares } from './apoio/subida_barranco';
import { DT, LESTE, PX, arvore, corpo, levar, m, paraPouco, pedra, plano, rumo } from './apoio/trilho';

describe('o contorno', () => {
  it('desvia da árvore e da pedra alta à frente, de qualquer lado, e volta ao rumo do dedo', () => {
    for (const obstaculo of [arvore, (x: number, y: number) => pedra(x, y, 2, 0.8)]) for (const fora of [-0.4, -0.1, 0, 0.1, 0.4]) for (const quanto of [0.4, 1]) {
      const mundo = plano([obstaculo(14, 20 + fora)]), c = corpo(m(10, 20)), r = levar(c, mundo, v2(quanto, 0), 8, () => c.pos.x > 20 * PX);
      expect(r.fim.x / PX, `${fora} ${quanto}`).toBeGreaterThan(19.9);
      expect([r.inverteu, r.parada < 0.5], `${fora} ${quanto}`).toEqual([0, true]);
      const y = c.pos.y;
      levar(c, mundo, v2(quanto, 0), 0.5);
      expect(Math.abs(c.pos.y - y)).toBeLessThan(1);
    }
  });
  it('entre muitas árvores ela não para nem treme, e a conta do avanço não passa muito da reta', () => {
    for (const s of [1, 2, 3, 4]) {
      const r = new Rng(s), flora: Colisor[] = [];
      for (let k = 0; k < 400 && flora.length < 90; k++) {
        const x = r.range(13, 42), y = r.range(8, 32);
        if (flora.every((f) => distance(f.a, m(x, y)) > 1.7 * PX)) flora.push(arvore(x, y, r.range(0.2, 0.4)));
      }
      for (const graus of [-15, 0, 15]) {
        const c = corpo(m(10, 20), s), u = rumo(graus), ida = levar(c, plano(flora), u, 14, () => c.pos.x > 40 * PX), reta = distance(c.pos, m(10, 20)) / PX;
        expect(c.pos.x / PX, `${s} ${graus}`).toBeGreaterThan(39.9);
        // (o bolso entre duas árvores ainda a faz voltar meio passo, uma vez ou outra)
        expect([ida.inverteu < 3, ida.parada < 0.5], `${s} ${graus}`).toEqual([true, true]);
        expect(ida.andou / reta).toBeLessThan(1.15);
      }
    }
  });
  it('sem passagem ela para, sem rodear sem fim; virar o dedo a tira dali', () => {
    // Um U fundo demais para a volta que ela dá sozinha.
    const muro: Colisor[] = [];
    for (let y = 10; y <= 30; y += 0.5) muro.push(arvore(20, y));
    for (let x = 8; x < 20; x += 0.5) muro.push(arvore(x, 10), arvore(x, 30));
    const mundo = plano(muro), c = corpo(m(14, 20)), r = levar(c, mundo, LESTE, 12);
    expect(r.fim.x / PX).toBeLessThan(20);
    expect(r.andou).toBeLessThan(6 + VOLTA_MAX_M);
    const parada = { ...c.pos };
    levar(c, mundo, LESTE, 5);
    expect(distance(c.pos, parada)).toBeLessThan(2);
    // virá-lo um pouco já recomeça a procura
    const d = corpo(parada);
    levar(d, mundo, LESTE, 5);
    const ali = { ...d.pos };
    levar(d, mundo, rumo(40), 3);
    expect(distance(d.pos, ali)).toBeGreaterThan(PX);
    levar(c, mundo, v2(-1, 0), 2);
    expect(parada.x - c.pos.x).toBeGreaterThan(3 * PX);
  });
  it('correndo, a batida de quem não se desvia balança a árvore e não o para: ele contorna e segue', () => semDesvio(() => {
    for (const fora of [-0.1, 0, 0.1]) {
      const mundo = plano([arvore(16, 20 + fora)]), c = corpo(m(10, 20));
      levar(c, mundo, LESTE, 0.5);
      c.comandar({ acao: 'segurar' }, mundo, []);
      const r = levar(c, mundo, LESTE, 6, () => c.pos.x > 22 * PX);
      expect([r.eventos.some((e) => e.startsWith('esbarrao')), c.correndo(), r.parada < 0.3, r.inverteu], `${fora}`).toEqual([true, true, true, 0]);
      // (a batida no traço a deixa a um terço da marcha por um instante)
      let menor = Infinity;
      const g = corpo(m(10, 20));
      levar(g, mundo, LESTE, 0.5);
      g.comandar({ acao: 'segurar' }, mundo, []);
      while (g.pos.x < 20 * PX) { const de = { ...g.pos }; levar(g, mundo, LESTE, 0.1); menor = Math.min(menor, distance(g.pos, de)); }
      expect(menor).toBeGreaterThan(0.1 * acoesJson.mover.velocidade);
      expect(r.fim.x / PX).toBeGreaterThan(21.9);
    }
  }));
  it('soltar no meio do contorno a para na hora, e o dedo que gira é seguido', () => {
    const mundo = plano([arvore(14, 20)]), c = corpo(m(12, 20));
    levar(c, mundo, LESTE, 0.5);
    c.dirigir(v2(0, 0));
    const onde = { ...c.pos };
    for (let t = 0; t < 1; t += DT) c.passo(DT, mundo, []);
    expect(distance(c.pos, onde)).toBeLessThan(1);
    const g = corpo(m(30, 20)), livre = plano(), r = levar(g, livre, (t) => rumo(t * 60), 6);
    expect([r.inverteu, r.parada < 0.5]).toEqual([0, true]);
    expect(distance(g.pos, m(30, 20)) / PX).toBeLessThan(1.5);
  });
  it('a janela do mapa que troca no meio do contorno não muda o que ela anda', () => {
    const ir = (troca: boolean): Vec2 => {
      const flora = [arvore(20, 20), pedra(22, 20.6, 2, 0.8)], c = corpo(m(17, 20));
      let mundo = plano(flora), x = 0;
      for (let t = 0; t < 4; t += DT) {
        if (troca && !x && c.pos.x > 19.2 * PX) {
          x = 8 * PX;
          c.rebasear(x, 0);
          mundo = plano(flora.map((f) => ({ ...f, a: v2(f.a.x - x, f.a.y), b: v2(f.b.x - x, f.b.y) })));
        }
        c.dirigir(LESTE, 'livre');
        c.passo(DT, mundo, []);
      }
      return v2(c.pos.x + x, c.pos.y);
    };
    expect(distance(ir(true), ir(false))).toBeLessThan(0.1 * PX);
  });
});

describe('o pulo automático', () => {
  // Um tronco caído que atravessa o mapa: não há volta.
  const atravessado: Colisor = { tipo: 'tronco', a: m(14, -1), b: m(14, 41), raio: 0.15 * PX, altura: 0.3 };
  const comDegrau = (): Mundo => Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 5 }, () => ',,,,,^^^^^^^') }, terrenosJson as unknown as Terrenos);
  it('correndo passa o tronco baixo, e andando sobe o degrau, inteira ou devagar, e segue; desligado, para neles', () => {
    for (const quanto of [0.5, 1]) for (const [mundo, de, alem, oque] of [[plano([atravessado]), m(11, 20), 17, 'pulo:obstaculo:tronco'], [comDegrau(), m(2.5, 2.5), 6.5, 'pulo:degrau']] as const) {
      const c = corpo(de), corre = oque !== 'pulo:degrau';
      c.dirigir(v2(quanto, 0), 'livre');
      if (corre) c.comandar({ acao: 'segurar' }, mundo, []);
      const r = levar(c, mundo, v2(quanto, 0), 6, () => c.pos.x > alem * PX);
      expect(r.eventos, oque).toEqual(expect.arrayContaining(['pulo:auto', oque]));
      expect(c.pos.x / PX, oque).toBeGreaterThan(alem);
      const d = corpo(de);
      d.puloAuto = false;
      d.dirigir(v2(quanto, 0), 'livre');
      if (corre) d.comandar({ acao: 'segurar' }, mundo, []);
      expect(levar(d, mundo, v2(quanto, 0), 4).eventos).not.toContain('pulo:auto');
      expect(d.pos.x / PX).toBeLessThan(alem);
    }
  });
});

describe('o tronco-ponte', () => {
  const tronco: Colisor = { tipo: 'tronco', a: m(18, 20), b: m(26, 20), raio: 0.2 * PX, altura: 0.4, ponte: true };
  const cena = (): Mundo => plano([tronco], [19.5, 24.5]);
  it('com o dedo torto, ao lado ou devagar, ela sobe e atravessa a seco, nos dois sentidos', () => {
    for (const volta of [false, true]) for (const graus of [-15, -10, 0, 10, 15]) for (const fora of [-0.6, 0, 0.6]) for (const quanto of [0.4, 0.7, 1]) {
      const c = corpo(m(volta ? 29 : 15, 20 + fora)), g = rumo(volta ? 180 + graus : graus), r = levar(c, cena(), v2(g.x * quanto, g.y * quanto), 14, () => (volta ? c.pos.x < 17 * PX : c.pos.x > 27 * PX));
      const q = `${volta} ${graus} ${fora} ${quanto}`;
      expect(volta ? 17 * PX - c.pos.x : c.pos.x - 27 * PX, q).toBeGreaterThan(0);
      // Uma subida só: quem entra torta não desce no meio do pulo nem atravessa sem estar em cima.
      expect([r.molhou, r.eventos.filter((v) => v.startsWith('ponte'))], q).toEqual([false, ['ponte:sobe', 'ponte:desce']]);
    }
  });
  it('em cima dele, voltar o dedo a traz de volta; de passagem para o lado ela fica; de lado de vez, ela desce', () => {
    const noMeio = (): [Corpo, Mundo] => { const c = corpo(m(15, 20)), w = cena(); levar(c, w, LESTE, 6, () => c.pos.x > 22 * PX); expect(c._naPonte).not.toBeNull(); return [c, w]; };
    const [a, wa] = noMeio(), volta = levar(a, wa, v2(-1, 0), 5, () => a.pos.x < 17 * PX);
    expect([volta.molhou, a.pos.x < 17 * PX]).toEqual([false, true]);
    const [b, wb] = noMeio();
    expect(levar(b, wb, v2(0, 1), 0.4).molhou).toBe(false);
    // de lado outra vez, depois de voltar ao eixo: a conta recomeça
    expect(levar(b, wb, LESTE, 0.1).molhou || levar(b, wb, v2(0, 1), 0.4).molhou).toBe(false);
    expect(levar(b, wb, LESTE, 5, () => b.pos.x > 27 * PX).molhou).toBe(false);
    const [d, wd] = noMeio();
    expect(levar(d, wd, v2(0, 1), 2).molhou).toBe(true);
    const [e, we] = noMeio();
    e.dirigir(v2(0, 0));
    for (let t = 0; t < 2; t += DT) e.passo(DT, we, []);
    expect(e._naPonte).not.toBeNull();
  });
  it('em cima dele, o dedo que treme no limite do "ao longo" não a faz andar aos soluços', () => {
    for (const [meio, treme] of [[60, 3], [58, 6], [62, 6]]) {
      const c = corpo(m(15, 20)), w = cena();
      levar(c, w, LESTE, 6, () => c.pos.x > 20.5 * PX);
      let trocas = 0, andava = true;
      for (let t = 0; t < 3 && c.pos.x < 24 * PX; t += DT) {
        const x = c.pos.x;
        c.dirigir(rumo(meio + treme * Math.sin(t * 15)), 'livre');
        c.passo(DT, w, []);
        const anda = Math.abs(c.pos.x - x) > 0.1;
        if (anda !== andava) trocas++;
        andava = anda;
      }
      expect(trocas, `${meio}`).toBeLessThan(3);
    }
  });
  it('quem segue a margem, ou nada longe dele, não é puxado', () => {
    for (const [x, y, u] of [[18.5, 14, v2(0, 1)], [15, 32, LESTE]] as const) {
      const c = corpo(m(x, y)), r = levar(c, cena(), u, 6);
      expect(r.eventos.filter((v) => v.startsWith('ponte'))).toEqual([]);
      const d = v2(c.pos.x - x * PX, c.pos.y - y * PX);
      expect(Math.abs(d.x * u.y - d.y * u.x) / PX).toBeLessThan(y === 14 ? 1 : 0.1);
    }
  });
});

describe('no mundo de verdade', () => {
  // Com a direção sem ajuda, ela parava em mais da metade das idas da mata. A montanha, que pesa, está em `trilho_montanha`.
  it.each([['mata', 42, 0], ['mata', 7, 0], ['barranco', 42, 0.1], ['barranco', 7, 0.1]] as const)('%s, semente %i: para pouco e não treme', (onde, s, para) => {
    const [x, z] = onde === 'mata' ? [120, 150] : lugares('barranco', s, 1)[0];
    paraPouco(x, z, s, para);
  });
});
