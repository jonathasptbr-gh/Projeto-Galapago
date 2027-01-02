/** Andando, ela não pula o que se pega: encosta com a boca ao alcance, ou contorna; correndo, pula (docs/guias/criatura.md#contato-e-pulo-automático-r7). */
import { beforeAll, describe, expect, it } from 'vitest';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ANIMAIS, medidasDe, type Animal } from '../src/sim/animal';
import { CONTATO_DADOS, type Colisor, colisoresDaFlora, colisoresLocais, decidir, distanciaAoEixo, limitesDoPorte } from '../src/sim/contato';
import type { Corpo } from '../src/sim/corpo';
import { deRaspao, noEixo, ondeAcaba, sePega } from '../src/sim/encostar';
import type { Mundo } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { acharSaida } from '../src/sim/saida_rota';
import { comprimento } from '../src/sim/trajetoria';
import { type Vec2, add, distance, dot, mul, normalized, sub, v2 } from '../src/sim/vec';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';
import { criarPalcoDoLobo, lerLobo } from './apoio/lobo';
import { semDesvio } from './apoio/sem_desvio';
import { pedraDe, troncoDe } from './apoio/solta';
import { DT, PX, arvore, corpo, levar, m, pedra, plano, rumo } from './apoio/trilho';

const MEIO = m(20, 20), SEMENTES = Array.from({ length: 12 }, (_, s) => s);
type Que = 'tronco' | 'pedra' | 'cruzados' | 'pedra na ponta' | 'com raízes';
const TODOS: readonly Que[] = ['tronco', 'pedra', 'cruzados', 'pedra na ponta', 'com raízes'];
const naCena = (itens: readonly unknown[]): Colisor[] => colisoresLocais(colisoresDaFlora(itens as never), { x: 0, y: 0 }, PX);

/** O que a semente põe no meio do mapa, no giro que ela der. */
function monte(que: Que, r: Rng): Colisor[] {
  const no = { x: 20, z: 20 }, tronco = (): unknown => troncoDe(r, r.range(20, 260), no, [0.1, 0.9]);
  if (que === 'pedra') return naCena([pedraDe(r, r.range(8, 150), no)]);
  if (que === 'com raízes') return naCena([{ tipo: 'tronco_caido', malha: r.next() < 0.5 ? 'Troncos_caidos_recente_0' : 'Troncos_caidos_2', x: 20 + r.range(-1, 1), y: 0, z: 20 + r.range(-1, 1), giro: r.range(0, 6.28), escala: [0.8, 0.8, 0.8] }]);
  const um = tronco(), [c] = naCena([um]), ponta = r.next() < 0.5 ? c.a : c.b;
  if (que === 'cruzados') return naCena([um, tronco()]);
  return naCena(que === 'tronco' ? [um] : [um, pedraDe(r, r.range(20, 200), { x: ponta.x / PX + r.range(-0.6, 0.6), z: ponta.y / PX + r.range(-0.6, 0.6) })]);
}
/** Ela a `longe` m do meio, para onde vai pelo rumo `u`. */
function nasce(animal: Animal, s: number, u: Vec2, longe = 5): Corpo {
  const c = corpo(add(MEIO, mul(u, -longe * PX)), s);
  c.vestir(animal);
  c.olhar = u;
  return c;
}
/** O dedo desenha a reta até `ate` e sai da tela; ela anda até acabar. */
function tracar(c: Corpo, mundo: Mundo, ate: Vec2, corre = false): { eventos: string[]; andou: number; parou: boolean } {
  const de = { ...c.pos }, n = Math.ceil(distance(de, ate) / 8), r = { eventos: [] as string[], andou: 0, parou: false };
  c.tracar(Array.from({ length: n }, (_, k) => add(de, mul(sub(ate, de), (k + 1) / n))), mundo, true);
  c.finalizarRota();
  if (corre) c.comandar({ acao: 'segurar' }, mundo, []);
  for (let t = 0; t < 25 && (c.emRota() || c.emInercia() || c.noAr()); t += DT) {
    const antes = { ...c.pos };
    c.passo(DT, mundo, []);
    r.andou += distance(c.pos, antes) / PX;
    r.eventos.push(...c.drenarEventos());
  }
  r.parou = !c.emRota();
  return r;
}
const raioDe = (a: Animal): number => medidasDe(a).contato?.raioCorpo ?? CONTATO_DADOS.raio_corpo_m * medidasDe(a).porte;
/** Da beira do corpo à casca mais perto (m). */
const vao = (c: Corpo, flora: readonly Colisor[]): number => Math.min(...flora.map((k) => distanciaAoEixo(c.pos, k) - k.raio)) / PX - raioDe(c.animal);
/** O quanto (cosseno) ela olha para o lugar do eixo mais perto dela, no que está encostada. */
const deCara = (c: Corpo, flora: readonly Colisor[]): number => Math.max(...flora.filter((k) => distanciaAoEixo(c.pos, k) - k.raio < (raioDe(c.animal) + 0.35) * PX).map((k) => dot(c.olhar, normalized(sub(noEixo(c.pos, k), c.pos)))));
const casos = (f: (s: number, r: Rng, caso: string, u: Vec2) => void): void => { for (const s of SEMENTES) { const r = new Rng(s * 7 + 1), g = (s * 360) / SEMENTES.length + r.range(0, 15); f(s, r, `semente ${s}, ${g.toFixed(0)}°`, rumo(g)); } };
const barram = (flora: readonly Colisor[]): Colisor[] => flora.filter((c) => c.altura > CONTATO_DADOS.passa_por_cima_m);

describe.each(ANIMAIS)('%s, andando', (animal) => {
  it.each(TODOS)('no caminho que acaba nele (%s), para encostada e de frente para ele, sem pulo nem volta', (que) => casos((s, r, caso, u) => {
    const flora = monte(que, r), mundo = plano(flora), c = nasce(animal, s, u), ida = tracar(c, mundo, que === 'com raízes' ? add(flora[0].a, mul(sub(flora[0].b, flora[0].a), r.range(0.1, 0.9))) : MEIO);
    expect([ida.parou, ida.eventos.includes('pulo:auto')], caso).toEqual([true, false]);
    if (!barram(flora).length) return;
    expect(vao(c, flora), caso).toBeLessThan(0.3);
    // (a cobra passa por baixo do tronco, e o bisão, por cima de quase tudo)
    if (flora.every((k) => c._raioContato(mundo, k, c.limitesContato()) > 0)) expect(deCara(c, flora), caso).toBeGreaterThan(0.97);
    expect(ida.andou, caso).toBeLessThan(que === 'com raízes' ? 12 : 7);
  }));
  it.each(TODOS)('no caminho que o cruza (%s), contorna sem pulo, chega, e a volta é a curta', (que) => casos((s, r, caso, u) => {
    const flora = monte(que, r), c = nasce(animal, s, u), de = { ...c.pos }, ate = add(MEIO, mul(u, 5 * PX));
    // (o que nasce ou acaba em cima dele é outro caso)
    if (flora.some((k) => Math.min(distanciaAoEixo(de, k), distanciaAoEixo(ate, k)) < k.raio + 0.8 * PX)) return;
    const ida = tracar(c, plano(flora), ate), curta = acharSaida(de, [ate], barram(flora).map((k) => ({ a: k.a, b: k.b, raio: k.raio + raioDe(animal) * PX })), () => true);
    expect([ida.parou, ida.eventos.includes('pulo:auto')], caso).toEqual([true, false]);
    expect(distance(c.pos, ate) / PX, caso).toBeLessThan(1);
    expect(ida.andou / (comprimento([de, ...curta!]) / PX), caso).toBeLessThan(1.6);
  }));
  it.each(TODOS)('pelo dedo do joystick (%s), para encostada ou passa ao lado, sem pulo nem vaivém', (que) => {
    let encostou = 0;
    casos((s, r, caso, u) => {
      const flora = monte(que, r), quanto = [0.4, 1][s % 2], c = nasce(animal, s, u), de = { ...c.pos }, ida = levar(c, plano(flora), mul(u, quanto), 12, () => distance(c.pos, de) > 8 * PX);
      expect(ida.eventos, caso).not.toContain('pulo:auto');
      // (uma virada, ao trocar de lado; duas já são ir e vir)
      expect(ida.inverteu, caso).toBeLessThan(2);
      if (c.barrado()) {
        encostou++;
        expect(vao(c, flora), caso).toBeLessThan(0.1);
        expect(dot(c.olhar, u), caso).toBeGreaterThan(0.9);
      } else expect(distance(c.pos, de) / PX, caso).toBeGreaterThan(6);
    });
    // (o bisão pisa por cima de quase tudo isto)
    if (animal !== 'bisao') expect(encostou).toBeGreaterThan(1);
  });
  it('o galho mais baixo que a pata, ela passa por cima, sem pulo, parada nem volta', () => casos((s, r, caso, u) => {
    const galho = { ...monte('tronco', r)[0], raio: 0.05 * PX, altura: 0.1 }, c = nasce(animal, s, u), ida = tracar(c, plano([galho]), add(MEIO, mul(u, 5 * PX)));
    expect([ida.parou, ida.eventos.includes('pulo:auto')], caso).toEqual([true, false]);
    expect(ida.andou, caso).toBeLessThan(11);
  }));
});

it('o lobo, no caminho que acaba na pedra mais baixa que a pata, para na beira dela, de frente, e não em cima', () => casos((s, r, caso, u) => {
  const flora = naCena([pedraDe(r, 4, { x: 20, z: 20 })]), c = nasce('lobo', s, u);
  expect(barram(flora), caso).toEqual([]);
  tracar(c, plano(flora), sub(MEIO, mul(u, (s % 3) * 0.2 * PX)));
  expect(vao(c, flora), caso).toBeGreaterThan(-0.06);
  expect(vao(c, flora), caso).toBeLessThan(0.3);
  expect(deCara(c, flora), caso).toBeGreaterThan(0.8);
}));

describe('correndo, e o que não se pega', () => {
  // Um tronco atravessado de fora a fora: sem pulo, ninguém passa.
  const parede: Colisor = { tipo: 'tronco', a: m(20, -1), b: m(20, 41), raio: 0.15 * PX, altura: 0.3 };
  it('correndo, no caminho e no joystick, pula o tronco; solta a corrida, já no passo, para nele', () => {
    for (const s of [1, 2, 3, 5]) for (const desvia of [true, false]) {
      const rodar = <T>(f: () => T): T => (desvia ? f() : semDesvio(f));
      rodar(() => {
        const c = nasce('lobo', s, v2(1, 0), 6), ida = tracar(c, plano([parede]), m(27, 20), true);
        expect([ida.eventos.includes('pulo:obstaculo:tronco'), c.pos.x > 26 * PX], `${s}`).toEqual([true, true]);
        for (const solta of [false, true]) {
          const w = plano([parede]), d = nasce('lobo', s, v2(1, 0), 9);
          levar(d, w, v2(1, 0), 0.3);
          d.comandar({ acao: 'segurar' }, w, []);
          levar(d, w, v2(1, 0), 5, () => d.pos.x > 18.7 * PX);
          if (solta) d.comandar({ acao: 'soltar_segurar' }, w, []);
          levar(d, w, v2(1, 0), 2);
          expect(d.pos.x > 20 * PX, `${s} ${solta}`).toBe(!solta);
          if (solta) expect(vao(d, [parede]), `${s}`).toBeLessThan(0.1);
        }
      });
    }
  });
  it('a rocha presa no chão, baixa e larga, ela segue pulando andando, e a solta do mesmo tamanho não', () => {
    for (const s of [1, 2, 3, 5]) for (const preso of [true, false]) {
      const rocha = { ...pedra(20, 20, 0.35, 0.5), ...(preso ? {} : { pe: MEIO }) }, c = nasce('lobo', s, v2(1, 0)), ida = tracar(c, plano([rocha]), m(25, 20));
      expect(decidir(rocha, v2(1, 0), limitesDoPorte(CONTATO_DADOS, 1), PX)).toBe('pula');
      expect([ida.eventos.includes('pulo:obstaculo:pedra'), ida.parou, c.pos.x > 24 * PX], `${s} ${preso}`).toEqual([preso, true, true]);
    }
  });
  it('pulando a rocha presa, andando, não leva junto o tronco logo atrás dela', () => {
    for (const atras of [0.75, 0.9, 1.1, 1.4]) {
      const flora = [pedra(20, 20, 0.35, 0.5), { ...parede, a: m(20 + atras, 18), b: m(20 + atras, 22) }], c = nasce('lobo', 1, v2(1, 0));
      let porCima = false;
      const w = plano(flora), de = m(25, 20), n = 40, p0 = { ...c.pos };
      c.tracar(Array.from({ length: n }, (_, k) => add(p0, mul(sub(de, p0), (k + 1) / n))), w, true);
      c.finalizarRota();
      for (let t = 0; t < 20 && c.emRota(); t += DT) { c.passo(DT, w, []); porCima ||= distanciaAoEixo(c.pos, flora[1]) < flora[1].raio; }
      expect([porCima, c.emRota()], `${atras}`).toEqual([false, false]);
    }
  });
});

describe('o que é o quê', () => {
  it('pegam-se o tronco, as raízes dele e a pedra solta; a rocha presa, a árvore e o toco, não', () => {
    const t = naCena([{ tipo: 'tronco_caido', malha: 'Troncos_caidos_2', x: 5, y: 0, z: 5, giro: 1, escala: [1, 1, 1] }]), p = monte('pedra', new Rng(3));
    expect([...t, ...p].map(sePega)).toEqual([true, true, true]);
    expect([arvore(1, 1), pedra(1, 1, 0.3), { ...pedra(1, 1, 0.3), tipo: 'raizes' as const, pe: m(1, 1) }].map(sePega)).toEqual([false, false, false]);
  });
  it('de frente até 45° ela fica; além, desliza para o lado do dedo', () => {
    const t: Colisor = { tipo: 'tronco', a: m(20, 10), b: m(20, 30), raio: 5, altura: 0.3 };
    for (const g of [-44, -20, 0, 20, 44]) expect(deRaspao(m(19, 20), rumo(g), t), `${g}`).toBeNull();
    for (const g of [-80, -46, 46, 80]) expect(Math.sign(deRaspao(m(19, 20), rumo(g), t)!.ao.y), `${g}`).toBe(Math.sign(g));
  });
  it('o traço acaba nele se o fim está nele ou junto, e não se ainda vai sair de perto', () => {
    const t: Colisor = { tipo: 'tronco', a: m(20, 10), b: m(20, 30), raio: 0.15 * PX, altura: 0.3 }, ate = (x: number): boolean => ondeAcaba([t], (s) => v2(19 * PX + s, 20 * PX), 0, (x - 19) * PX, 0.2 * PX, PX) !== null;
    expect([19.2, 19.5, 20, 20.5, 20.7, 20.9, 23].map(ate)).toEqual([false, true, true, true, true, false, false]);
    // vai e volta: sai de perto e torna
    const volta = (s: number): Vec2 => (s < 5 * PX ? v2(19.6 * PX - s, 20 * PX) : v2(14.6 * PX + (s - 5 * PX), 20 * PX));
    expect(ondeAcaba([t], volta, 0, 10.3 * PX, 0.2 * PX, PX)).toBeNull();
  });
});

describe('a boca alcança', () => {
  let flora: ReturnType<typeof criarFloraDeTeste>, lobo: GLTF;
  beforeAll(async () => { flora = criarFloraDeTeste(floraDoJogo()); lobo = await lerLobo(); });
  it.each(['tronco pela ponta', 'tronco pelo meio', 'pedra', 'pedra mais baixa que a pata', 'galho'] as const)('%s: andando até ele, pelo caminho e pelo joystick, o primeiro toque o segura', (que) => {
    for (const s of [1, 2, 3, 5, 8]) for (const jeito of ['caminho', 'joystick'] as const) {
      const baixa = que === 'galho' || que === 'pedra mais baixa que a pata';
      // (o dedo que segue a leva por cima)
      if (baixa && jeito === 'joystick') continue;
      const r = new Rng(s), la = { x: 30, z: 20 }, caso = `${s} ${jeito}`, tronco = troncoDe(r, que === 'galho' ? 3 : 45, la, que === 'tronco pela ponta' ? [0.03, 0.08] : [0.45, 0.55]);
      // Contra o lado do tronco, até 40° torta.
      const rum = Math.PI / 2 - tronco.giro + r.range(-0.7, 0.7);
      const p = criarPalcoDoLobo(flora, lobo, { ...(que.startsWith('pedra') ? { soltas: [pedraDe(r, baixa ? 4 : 15, la)] } : { troncos: [tronco] }), rumo: rum, de: { x: la.x - Math.cos(rum) * 4, z: la.z - Math.sin(rum) * 4 } });
      const u = v2(Math.cos(rum), Math.sin(rum)), alvo = v2(la.x * PX, la.z * PX);
      if (jeito === 'caminho') {
        // O fim nele, ou um pouco antes.
        const de = { ...p.corpo.pos }, fim = sub(alvo, mul(u, [0, 0.3, 0.6][s % 3] * PX));
        p.corpo.tracar(Array.from({ length: 20 }, (_, k) => add(de, mul(sub(fim, de), (k + 1) / 20))), p.mundo, true);
        p.corpo.finalizarRota();
        for (let i = 0; i < 400 && p.corpo.emRota(); i++) p.quadro();
        expect(p.corpo.emRota(), caso).toBe(false);
      } else {
        for (let i = 0; i < 240; i++) { p.corpo.dirigir(u, 'livre'); p.quadro(); }
        p.corpo.dirigir(v2(0, 0));
      }
      for (let i = 0; i < 20; i++) p.quadro();
      expect(p.eventos.filter((e) => e.startsWith('pulo')), caso).toEqual([]);
      // No caminho ela já o olha; o toque é à frente dela, sem apontar.
      expect(dot(p.corpo.olhar, normalized(sub(alvo, p.corpo.pos))), caso).toBeGreaterThan(0.5);
      p.corpo.golpear(null);
      for (let i = 0; i < 150 && !p.corpo.golpes.preso; i++) p.quadro();
      expect(p.corpo.golpes.preso, caso).not.toBeNull();
    }
  });
  it('já em cima da pedra pequena, torta, ela se vira, recua e a segura', () => {
    for (const s of [1, 2, 3, 5, 8]) {
      const r = new Rng(s), la = { x: 30, z: 20 }, rum = r.range(0, 6.28), d = r.range(0.16, 0.28), torta = rum + 0.5 * (s % 2 ? 1 : -1);
      const p = criarPalcoDoLobo(flora, lobo, { soltas: [pedraDe(r, 8, la)], rumo: torta, de: { x: la.x - Math.cos(rum) * d, z: la.z - Math.sin(rum) * d } });
      for (let i = 0; i < 20; i++) p.quadro();
      p.corpo.golpear(null);
      for (let i = 0; i < 150 && !p.corpo.golpes.preso; i++) p.quadro();
      expect(p.corpo.golpes.preso, `${s}`).not.toBeNull();
    }
  });
  it.each(['arrasta', 'reboca'].flatMap((a) => ['caminho', 'joystick'].map((b) => [a, b] as const)))('o que %s algo, pelo %s, com outra pedra ou tronco adiante: não empaca, não pula, e no caminho chega sem soltar o arrastado', (como, modo) => {
    for (const s of [1, 2, 3, 5]) for (const alvo of ['pedra', 'tronco'] as const) {
      const r = new Rng(s), la = { x: 30, z: 20 }, rum = r.range(0, 6.28), g = r.range(0, 6.28), ali = { x: la.x + 7 * Math.cos(g), z: la.z + 7 * Math.sin(g) }, caso = `${s} ${alvo}`;
      const p = criarPalcoDoLobo(flora, lobo, {
        soltas: [...(como === 'arrasta' ? [pedraDe(r, 28, la)] : []), ...(alvo === 'pedra' ? [pedraDe(r, 40, ali)] : [])],
        troncos: [...(como === 'reboca' ? [troncoDe(r, 36, la, [0.03, 0.08])] : []), ...(alvo === 'tronco' ? [troncoDe(r, 60, ali)] : [])],
        rumo: rum, de: { x: la.x - Math.cos(rum), z: la.z - Math.sin(rum) },
      });
      for (let i = 0; i < 20; i++) p.quadro();
      p.corpo.golpear(la);
      for (let i = 0; i < 200 && !p.corpo.golpes.preso; i++) p.quadro();
      expect(p.corpo.golpes.preso, caso).not.toBeNull();
      const de = { ...p.corpo.pos }, fim = v2(ali.x * PX, ali.z * PX);
      if (modo === 'joystick') {
        // (a carga que engancha na peça escapa, e então vale a regra de quem não leva nada)
        const u = normalized(sub(fim, de)), passou = (): boolean => dot(sub(p.corpo.pos, fim), u) > PX;
        let perto = de, parado = 0;
        for (let i = 0; i < 1500 && !passou() && p.corpo.golpes.preso; i++) {
          p.corpo.dirigir(u, 'livre');
          p.quadro();
          parado = distance(p.corpo.pos, perto) > 0.2 * PX ? 0 : parado + DT;
          if (!parado) perto = { ...p.corpo.pos };
          expect([p.corpo.noAr(), parado < 4], `${caso} ${i}`).toEqual([false, true]);
        }
        expect(passou() || !p.corpo.golpes.preso, caso).toBe(true);
        continue;
      }
      p.corpo.tracar(Array.from({ length: 30 }, (_, k) => add(de, mul(sub(fim, de), (k + 1) / 30))), p.mundo, true);
      p.corpo.finalizarRota();
      for (let i = 0; i < 900 && p.corpo.emRota(); i++) p.quadro();
      // (o que ele reboca ainda pode enganchar no tronco e escapar; o caminho acaba)
      expect([p.corpo.emRota(), (como === 'reboca' && alvo === 'tronco') || !!p.corpo.golpes.preso], caso).toEqual([false, true]);
    }
  });
});

it('o dedo que ainda desenha, com ela já na volta achada, não a faz recomeçar: nem vaivém, nem volta longa', () => casos((s, r, caso, u) => {
  const flora = monte('tronco', r), c = nasce('lobo', s, u), mundo = plano(flora), de = { ...c.pos }, longe = add(MEIO, mul(u, 6 * PX)), total = distance(de, longe);
  if (distanciaAoEixo(longe, flora[0]) < PX) return;
  const pontos = [de];
  let posto = 0, andou = 0, vira = 0, dir: Vec2 | null = null;
  for (let t = 0; t < 25 && (posto < total || c.emRota()); t += DT) {
    // O dedo vai a 3 m/s, um pouco à frente dela.
    if (posto < total) { const ate = Math.min(total, posto + 3 * PX * DT); pontos.push(add(de, mul(u, ate))); c.tracar(pontos, mundo, posto === 0); posto = ate; if (posto >= total) c.finalizarRota(); }
    const antes = { ...c.pos };
    c.passo(DT, mundo, []);
    const d = sub(c.pos, antes), l = Math.hypot(d.x, d.y);
    andou += l / PX;
    if (l > 0.05) { const nova = mul(d, 1 / l); if (dir && dot(nova, dir) < -0.4) vira++; dir = nova; }
    expect(c.drenarEventos(), caso).not.toContain('pulo:auto');
  }
  expect(distance(c.pos, longe) / PX, caso).toBeLessThan(2);
  // (o traço que passa devagar por cima dele acaba nele por um instante, e ela se vira)
  expect(vira, caso).toBeLessThan(4);
  expect(andou, caso).toBeLessThan(2 * total / PX);
}));
