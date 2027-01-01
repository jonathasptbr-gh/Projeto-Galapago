import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { criarFogoView } from '../src/fogo_view';
import { BRASA_S, GLSL_QUEIMA_CHAO, UNIFORMES_QUEIMA_CHAO, brasaDoChao } from '../src/queima_chao';
import { GLSL_QUEIMA, GLSL_QUEIMA_COR, UNIFORMES_QUEIMA, VIRADA_S, rebrotaVista } from '../src/queima_grama';
import { criarCenarioVivoView, type MundoCenaView } from '../src/cenario_vivo_view';
import { AMBIENTE_NEUTRO, Fogo, fichaDaCelula } from '../src/sim/fogo';
import { Agua } from '../src/sim/agua';
import { miudaDePe } from '../src/sim/fogo_janela';
import superficieJson from '../../dados/superficie.json';
import { criarSistemaGrama } from '../src/grama_view';
import { criarNuvens } from '../src/nuvens';
import { Glsl, type Textura } from './apoio/glsl';
import { materiaisDaGrama } from './apoio/grama';
import { compilar } from './apoio/shader';

/** VF1d — a queimada do Natural: carvão e cinza em pó, o capim que some e volta por sorteio, a flor que vai e volta com ele. */

const SEMENTES = [42, 7, 1234, 99], LADO = 24;
/** O quadrado queimado, em células da grade. */
const DE = 6, ATE = 18;

function campo(s: number): Fogo {
  const f = new Fogo(LADO, LADO, [s % 50, -7], s, fogoJson);
  for (let y = 0; y < LADO; y++) for (let x = 0; x < LADO; x++) f.definirCelula({ x, y }, fichaDaCelula('campo', null, false, fogoJson));
  return f;
}
/** `k` do capim já voltou. Como a que vem do save ou de longe: só as frações, sem hora de apagar. */
function comIdade(f: Fogo, k: number): Fogo {
  for (let y = DE; y < ATE; y++) for (let x = DE; x < ATE; x++) f.restaurar(y * LADO + x, k, k, k);
  return f;
}
const apagarAgora = (f: Fogo): void => { for (let i = 0; i < f.calor.length; i++) if (f.queimado[i] > 0) f.apagouEm[i] = f.relogio; };
function natural(): { mostrar(f: Fogo): void } {
  const view = criarFogoView(new THREE.Group());
  view.facetada(false);
  return { mostrar: (f) => { for (let k = 0; k < 2; k++) view.atualizar(f, k, 1, { x: 0, z: 0 }, () => 0); } };
}

/** A textura lida como a GPU lê de perto: filtro linear; `repete`: a borda dá a volta. */
function linear(t: THREE.DataTexture, repete = false): Textura {
  const { data, width: L, height: A } = t.image as { data: Uint8Array; width: number; height: number };
  const em = (x: number, y: number, k: number): number => {
    const [px, py] = repete ? [((x % L) + L) % L, ((y % A) + A) % A] : [Math.min(L - 1, Math.max(0, x)), Math.min(A - 1, Math.max(0, y))];
    return data[(py * L + px) * 4 + k] / 255;
  };
  return { em: (u, v) => {
    const px = u * L - 0.5, py = v * A - 0.5, x = Math.floor(px), y = Math.floor(py), a = px - x, b = py - y;
    return [0, 1, 2, 3].map((k) => (em(x, y, k) * (1 - a) + em(x + 1, y, k) * a) * (1 - b) + (em(x, y + 1, k) * (1 - a) + em(x + 1, y + 1, k) * a) * b);
  } };
}

const VERDE = [0.12, 0.26, 0.05] as const, luz = (c: readonly number[]): number => (c[0] + c[1] + c[2]) / 3;
/** A cor do chão no ponto, com o que a brasa acende. */
function chao(): (x: number, z: number) => { cor: number[]; brasa: number } {
  const U = UNIFORMES_QUEIMA_CHAO;
  // O `out` do GLSL sai por uma função que soma os dois num vetor só.
  const fonte = `${GLSL_QUEIMA_CHAO}vec4 prova(vec3 cor, vec2 p) { vec3 b; vec3 c = chaoQueimado(cor, p, vec2(0.0), vec2(0.0), 0.5, 0.5, 1.0, b); return vec4(c, b.r); }`;
  const fn = new Glsl(fonte).por({
    tQueimaChao: linear(U.tQueimaChao.value), uQueimaChaoCaixa: U.uQueimaChaoCaixa.value.toArray(), tQueimaPo: linear(U.tQueimaPo.value, true), uQueimaChaoPo: U.uQueimaChaoPo.value,
  }).funcao('prova');
  return (x, z) => { const v = fn([...VERDE], [x, z]) as unknown as number[]; return { cor: v.slice(0, 3), brasa: v[3] }; };
}
/** Pontos espalhados num quadrado da grade (células). */
const pontos = (f: Fogo, de: number, ate: number, n = 900): [number, number][] =>
  Array.from({ length: n }, (_, k) => [f.origem[0] + de + ((k * 0.61803) % 1) * (ate - de), f.origem[1] + de + ((k * 0.41421 + 0.37) % 1) * (ate - de)]);

describe('o chão queimado do Natural', () => {
  it.each(SEMENTES)('fresco é carvão com manchas de cinza; longe da marca o chão fica como era (semente %i)', (s) => {
    const f = comIdade(campo(s), 0), v = natural();
    v.mostrar(f);
    const em = chao(), l = pontos(f, DE + 1.5, ATE - 1.5).map(([x, z]) => luz(em(x, z).cor));
    expect(l.filter((a) => a < 0.03).length / l.length).toBeGreaterThan(0.45);
    const cinza = l.filter((a) => a > 0.06).length / l.length;
    expect(cinza).toBeGreaterThan(0.03);
    expect(cinza).toBeLessThan(0.4);
    for (const [x, z] of pontos(f, 0, DE - 3, 200)) expect(em(x, z).cor).toEqual(VERDE.map(Math.fround));
  });

  it.each(SEMENTES)('a marca não mostra a célula nem se repete ao longo dos eixos (semente %i)', (s) => {
    const f = comIdade(campo(s), 0.3), v = natural();
    v.mostrar(f);
    const em = chao(), P = pontos(f, DE + 1, DE + 6, 700);
    // O desenho fino, sem as manchas largas: cada ponto contra o vizinho de meio metro na diagonal.
    const fino = (dx: number, dz: number): number[] => {
      const v = P.map(([x, z]) => luz(em(x + dx, z + dz).cor) - luz(em(x + dx + 0.35, z + dz + 0.35).cor)), m = v.reduce((a, b) => a + b) / v.length;
      const n = Math.hypot(...v.map((a) => a - m));
      expect(n).toBeGreaterThan(0);
      return v.map((a) => (a - m) / n);
    };
    // A grade antiga: o desenho igual a cada célula de 1 m ou a cada volta de 1,2 m.
    const base = fino(0, 0);
    for (const d of [1, 1.2, 2, 2.4, 3, 3.6, 4.8]) for (const [dx, dz] of [[d, 0], [0, d]]) {
      expect(Math.abs(fino(dx, dz).reduce((a, b, k) => a + b * base[k], 0)), `${d} m`).toBeLessThan(0.35);
    }
    // Na divisa das células o tom não salta mais que no meio delas.
    const salto = (fora: number): number => Array.from({ length: 160 }, (_, k) => {
      const x = f.origem[0] + DE + 2 + (k % 8) + fora, z = f.origem[1] + DE + 1 + k * 0.061;
      return Math.abs(luz(em(x - 0.02, z).cor) - luz(em(x + 0.02, z).cor));
    }).reduce((a, b) => a + b) / 160;
    expect(salto(0)).toBeLessThan(2.5 * salto(0.5) + 0.004);
  });

  it.each(SEMENTES)('abre-se aos poucos até a cor do lugar, e a volta não deixa resto (semente %i)', (s) => {
    const v = natural();
    let antes = Infinity;
    // (antes disso é a cinza clara que some, e o chão escurece)
    for (const k of [0.35, 0.5, 0.65, 0.8, 0.95]) {
      const f = comIdade(campo(s), k);
      v.mostrar(f);
      const em = chao(), P = pontos(f, DE + 1, ATE - 1, 400);
      const dif = P.reduce((a, [x, z]) => a + em(x, z).cor.reduce((b, c, i) => b + Math.abs(c - VERDE[i]), 0), 0) / P.length;
      expect(dif, `idade ${k}`).toBeLessThan(antes + 0.004);
      antes = dif;
    }
    expect(antes).toBeLessThan(0.03);
    v.mostrar(comIdade(campo(s), 1));
    expect(UNIFORMES_QUEIMA_CHAO.uQueimaChaoCaixa.value.z).toBe(0);
  });

  it.each(SEMENTES)('a que acabou de apagar tem poucas brasas, que esfriam; a que volta do save não tem (semente %i)', (s) => {
    const f = comIdade(campo(s), 0), v = natural();
    v.mostrar(f);
    let em = chao();
    const P = pontos(f, DE + 1, ATE - 1, 1500);
    expect(Math.max(...P.map(([x, z]) => em(x, z).brasa))).toBe(0);
    f.relogio = 100;
    apagarAgora(f);
    f.versao++;
    v.mostrar(f);
    em = chao();
    const acesas = P.filter(([x, z]) => em(x, z).brasa > 0.1).length / P.length;
    expect(acesas).toBeGreaterThan(0.001);
    // Os pontos e os fios dos talos: o resto é carvão.
    expect(acesas).toBeLessThan(0.06);
    // Ela esfria na tela sozinha, sem o fogo mudar.
    const quente = (): number => (UNIFORMES_QUEIMA_CHAO.tQueimaChao.value.image.data as Uint8Array).reduce((a, b, k) => (k % 4 ? a : Math.max(a, b)), 0);
    expect(quente()).toBe(255);
    f.relogio += BRASA_S;
    for (let k = 0; k < 7; k++) v.mostrar(f);
    expect(quente()).toBe(0);
    f.relogio -= BRASA_S;
    const i = (DE + 3) * LADO + DE + 3;
    expect(brasaDoChao(f, i)).toBe(1);
    f.relogio += BRASA_S / 2;
    expect(brasaDoChao(f, i)).toBeCloseTo(0.5, 1);
    f.relogio += BRASA_S;
    expect(brasaDoChao(f, i)).toBe(0);
  });

  it('a água do rastro ou a chuva apaga a brasa do chão, e ela não volta quando a poça seca; outro fogo a acende de novo', () => {
    const i = (DE + 3) * LADO + DE + 3, outra = i + 4, passo = (f: Fogo, chuva: number, agua?: Agua): void => f.passo(1.1, { ...AMBIENTE_NEUTRO, chuva }, agua);
    const nova = (): Fogo => { const f = comIdade(campo(42), 0); f.relogio = 100; apagarAgora(f); return f; };
    const f = nova(), agua = new Agua(LADO, LADO);
    agua.agua[i] = 0.1;
    passo(f, 0.05, agua);
    expect([brasaDoChao(f, i), brasaDoChao(f, outra)]).toEqual([0, 1]);
    agua.agua[i] = 0;
    passo(f, 0, agua);
    expect(brasaDoChao(f, i)).toBe(0);
    f.restaurar(i, 1, 1, 1);
    expect(f.acender({ x: i % LADO, y: Math.floor(i / LADO) })).toBe(true);
    expect(brasaDoChao(f, i)).toBe(1);
    // A água que só passa correndo também a apaga, sem esperar a vez da célula no rodízio.
    for (const j of [i, i + 1, i + 2]) { f.restaurar(j, 1, 1, 1); f.acender({ x: j % LADO, y: Math.floor(j / LADO) }); agua.agua[j] = 0.1; }
    f.passo(0.11, AMBIENTE_NEUTRO, agua);
    expect([0, 1, 2].map((k) => [f.calor[i + k], brasaDoChao(f, i + k)])).toEqual([[0, 0], [0, 0], [0, 0]]);
    agua.agua.fill(0);
    f.semBrasa[i] = 0;
    f.apagouEm[i] = f.relogio;
    expect(brasaDoChao(f, i)).toBe(1);
    const g = nova();
    passo(g, 0.5);
    expect([brasaDoChao(g, i), brasaDoChao(g, outra)]).toEqual([0, 0]);
    const h = new Fogo(LADO, LADO, [g.origem[0] + 2, g.origem[1]], 42, fogoJson);
    for (let y = 0; y < LADO; y++) for (let x = 0; x < LADO; x++) h.definirCelula({ x, y }, fichaDaCelula('campo', null, false, fogoJson));
    h.copiarSobreposicaoDe(g, 2, 0);
    expect(brasaDoChao(h, i)).toBe(0);
  });
});

/** O que a queima faz da lâmina de base `(x, z)`: largura, altura, quanto desce, quanto balança, e a marca. */
function lamina(): (x: number, z: number) => { l: number[]; tom: number[] } {
  const U = UNIFORMES_QUEIMA, por = { tQueima: linear(U.tQueima.value), uQueimaCaixa: U.uQueimaCaixa.value.toArray(), uQueimaSorteia: U.uQueimaSorteia.value };
  const g = new Glsl(`${GLSL_QUEIMA}vec4 prova(vec2 p) { vec2 t; return laminaNaQueima(p, t); }\nvec2 marca(vec2 p) { vec2 t; vec4 l = laminaNaQueima(p, t); return t; }`).por(por);
  const a = g.funcao('prova'), b = g.funcao('marca');
  return (x, z) => ({ l: a([x, z]) as unknown as number[], tom: b([x, z]) as unknown as number[] });
}

describe('o capim do Natural', () => {
  it.each(SEMENTES)('some e volta por sorteio, sem afundar, e quem voltou fica (semente %i)', (s) => {
    const v = natural();
    let antes: number[] | null = null, de = 0;
    for (const k of [0, 0.3, 0.5, 0.7, 0.9]) {
      const f = comIdade(campo(s), k);
      v.mostrar(f);
      const em = lamina(), alturas = pontos(f, DE + 1.5, ATE - 1.5, 400).map(([x, z]) => {
        const { l } = em(x, z);
        expect(l[2]).toBe(0);
        // Ou não existe, e nada dela sobra na tela, ou está de pé.
        if (l[1] === 0) expect(l).toEqual([0, 0, 0, 0]);
        else expect(l[1]).toBeGreaterThan(0.1);
        return l[1];
      });
      const dePe = alturas.filter((a) => a > 0).length / alturas.length;
      if (k === 0) expect(dePe).toBe(0);
      else expect(dePe).toBeGreaterThanOrEqual(de);
      if (k === 0.5) expect(dePe).toBeGreaterThan(0.05), expect(dePe).toBeLessThan(0.7);
      alturas.forEach((a, n) => expect(a).toBeGreaterThanOrEqual((antes?.[n] ?? 0) - 1e-6));
      [antes, de] = [alturas, dePe];
    }
    expect(de).toBeGreaterThan(0.85);
  });

  it('fora da queimada e sem fogo a lâmina é a de sempre; no Artístico ela encurta e desce', () => {
    const f = comIdade(campo(7), 0), v = natural();
    v.mostrar(f);
    for (const [x, z] of pontos(f, 0, DE - 2, 100)) expect(lamina()(x, z)).toEqual({ l: [1, 1, 0, 1], tom: [0, 0] });
    const view = criarFogoView(new THREE.Group());
    view.facetada(true);
    view.atualizar(f, 0, 1, { x: 0, z: 0 }, () => 0);
    const { l, tom } = lamina()(f.origem[0] + 12.5, f.origem[1] + 12.5);
    expect(l[1]).toBeCloseTo(0.06, 3);
    expect(l[2]).toBeCloseTo(0.08, 3);
    expect([l[0], l[3], ...tom]).toEqual([1, 1, 0, 0]);
    // Troca de modo com o fogo parado: o desenho acompanha já no quadro seguinte.
    view.facetada(false);
    view.atualizar(f, 0, 1 / 60, { x: 0, z: 0 }, () => 0);
    expect(UNIFORMES_QUEIMA.uQueimaSorteia.value).toBe(1);
    expect(UNIFORMES_QUEIMA_CHAO.uQueimaChaoPo.value).toBe(1);
    view.atualizar(null, 0, 1, { x: 0, z: 0 }, () => 0);
    expect(UNIFORMES_QUEIMA.uQueimaCaixa.value.z).toBe(0);
    expect(lamina()(f.origem[0] + 12.5, f.origem[1] + 12.5).l).toEqual([1, 1, 0, 1]);
  });

  it('a beira da fresca é tostada; a lâmina que volta é broto, e a inteira tem a cor de sempre', () => {
    const cor = new Glsl(GLSL_QUEIMA_COR).funcao('capimNaQueima'), base = [0.2, 0.32, 0.05];
    const de = (falta: number, tosta: number, alto = 0.5): number[] => cor(base, [falta, tosta], alto) as unknown as number[];
    expect(de(0, 1)).toEqual(base.map(Math.fround));
    const tostada = de(0.4, 1), broto = de(0.4, 0);
    expect(tostada[1]).toBeLessThan(base[1] * 0.8);
    expect(tostada[0] / tostada[1]).toBeGreaterThan(base[0] / base[1]);
    expect(broto[1] / broto[0]).toBeGreaterThan(base[1] / base[0]);
    expect(luz(de(0.8, 1, 1))).toBeLessThan(0.05);
  });

  it.each(SEMENTES)('a rebrota do desenho começa e acaba com a do capim, e nunca anda para trás (semente %i)', (s) => {
    const i = (DE + 4) * LADO + DE + (s % 7);
    let antes = 0;
    for (let k = 0; k <= 1.0001; k += 0.02) {
      const r = rebrotaVista(comIdade(campo(s), Math.min(1, k)), i);
      expect(r).toBeGreaterThanOrEqual(antes - 1e-6);
      antes = r;
    }
    expect(rebrotaVista(comIdade(campo(s), 0), i)).toBe(0);
    expect(antes).toBe(1);
  });
});

/** Os bytes (RGBA) da célula em cada textura. */
const bytes = (t: THREE.DataTexture, i: number): number[] => [...(t.image.data as Uint8Array).slice(i * 4, i * 4 + 4)];
const noChao = (i: number): number[] => bytes(UNIFORMES_QUEIMA_CHAO.tQueimaChao.value, i), noCapim = (i: number): number[] => bytes(UNIFORMES_QUEIMA.tQueima.value, i);

describe('a passagem de arder para apagada', () => {
  it.each([0.2, 0.5, 0.8])('a célula que a água apaga com %f do capim não salta: vira, em um minuto, o que sobrou nela', (k) => {
    const i = 12 * LADO + 12, f = comIdade(campo(7), k), v = natural();
    f.relogio = 100;
    f.calor[i] = 1;
    v.mostrar(f);
    const ardendo = [noChao(i), noCapim(i)];
    expect(ardendo[0][2]).toBe(0);
    expect(ardendo[1][2]).toBe(ardendo[1][1]);
    f.calor[i] = 0;
    f.apagouEm[i] = 100;
    let antes = ardendo;
    for (let s = 0; s <= VIRADA_S; s += VIRADA_S / 20) {
      f.relogio = 100 + s;
      f.versao++;
      v.mostrar(f);
      const agora = [noChao(i), noCapim(i)];
      if (s === 0) expect(agora).toEqual(ardendo);
      for (const [t, c] of [[0, 2], [1, 1], [1, 2]]) expect(Math.abs(agora[t][c] - antes[t][c]), `${s} s`).toBeLessThan(26);
      antes = agora;
    }
    // Assentada, é a mesma que volta do save.
    f.apagouEm[i] = 0;
    f.versao++;
    v.mostrar(f);
    expect([noChao(i), noCapim(i)]).toEqual(antes);
    expect(antes[0][2] + 255 - antes[0][3]).toBeGreaterThan(20);
  });

  /** O fogo de verdade anda e o desenho o acompanha, com o tempo `vezes(t)` mais depressa: a cada pintura, o chão, e se o capim está inteiro. */
  function assistir(sobrou: number, vezes: (t: number) => number, segundos: number): { chao: number[]; inteiro: boolean }[] {
    const i = 12 * LADO + 12, f = campo(7), v = criarFogoView(new THREE.Group()), amb = (t: number) => ({ ...AMBIENTE_NEUTRO, crescimento: 1.5, dias: (0.1 * vezes(t)) / 386 });
    v.facetada(false);
    f.relogio = 100;
    for (let y = DE; y < ATE; y++) for (let x = DE; x < ATE; x++) f.restaurar(y * LADO + x, sobrou, sobrou, sobrou), (f.apagouEm[y * LADO + x] = 100);
    const visto: { chao: number[]; inteiro: boolean }[] = [];
    for (let t = 0; t < segundos; t += 0.1) {
      v.atualizar(f, 0, 0.1, { x: 0, z: 0 }, () => 0);
      visto.push({ chao: UNIFORMES_QUEIMA_CHAO.uQueimaChaoCaixa.value.z > 0 ? noChao(i) : [0, 0, 0, 0], inteiro: f.capimQueimado(i) < 1e-3 });
      f.passo(0.1, amb(t));
    }
    return visto;
  }
  it.each([[0, 50, 30], [0, 200, 8], [0.6, 50, 20], [0.97, 1, 40], [0.5, 0, 70]])('com %f do capim e o tempo %f vezes mais depressa, o carvão sai junto com a volta do capim, sem salto', (sobrou, vezes, segundos) => {
    const visto = assistir(sobrou, () => vezes, segundos), salto = Math.max(...visto.slice(1).map(({ chao }, n) => Math.abs(chao[3] - visto[n].chao[3])));
    // A que mal pegou fogo mal marcou o chão.
    if (sobrou > 0.9) expect(visto[0].chao[3]).toBeLessThan(40);
    else expect(visto[0].chao[3]).toBe(255);
    // A 200 vezes, o capim inteiro volta em 4 s, e cada pintura já é um pedaço dele; a 1, a rebrota anda em lotes.
    expect(salto).toBeLessThan({ 1: 100, 200: 130 }[vezes] ?? 40);
    for (const { chao, inteiro } of visto) if (inteiro) expect(chao[3]).toBeLessThan(60);
    expect(visto.at(-1)!.inteiro).toBe(vezes > 0);
    // No inverno nada rebrota, e o chão vira assim mesmo, sem degrau.
    if (vezes === 0) expect(Math.max(...visto.slice(1).map(({ chao }, n) => chao[2] - visto[n].chao[2]))).toBeLessThan(6);
  });

  it.each<[string, number, (t: number) => number]>([
    ['acelera e volta ao normal', 0.3, (t) => (t < 6 ? 50 : 1)], ['acelera e para', 0.6, (t) => (t < 5 ? 50 : 0)], ['normal e depois acelera', 0.5, (t) => (t < 20 ? 1 : 50)],
  ])('mudar a pressa do tempo não escurece nem salta: %s', (_nome, sobrou, vezes) => {
    const visto = assistir(sobrou, vezes, 40);
    for (const [n, { chao }] of visto.slice(1).entries()) {
      // A idade só anda para a frente; perto do fim ela some com a marca.
      if (chao[3] === 255) expect(chao[2]).toBeGreaterThanOrEqual(visto[n].chao[2]), expect(chao[2] - visto[n].chao[2]).toBeLessThan(30);
      expect(chao[3]).toBeLessThanOrEqual(visto[n].chao[3]);
    }
  });

  it.each([true, false])('a marca nasce com a fagulha e cresce com a chama, sem salto (Artístico: %s)', (facetada) => {
    const i = 12 * LADO + 12, f = campo(7), v = criarFogoView(new THREE.Group()), marca: number[] = [], amb = { ...AMBIENTE_NEUTRO, secura: 0.9 };
    v.facetada(facetada);
    f.acender({ x: 12, y: 12 }, amb);
    for (let t = 0; t < 12; t += 0.1) { v.atualizar(f, t, 0.1, { x: 0, z: 0 }, () => 0); marca.push(noChao(i)[3]); f.passo(0.1, amb); }
    expect(marca[0]).toBeGreaterThan(0);
    expect(marca[10]).toBeLessThan(80);
    expect(marca.at(-1)).toBe(255);
    for (let k = 1; k < marca.length; k++) { expect(marca[k]).toBeGreaterThanOrEqual(marca[k - 1]); expect(marca[k] - marca[k - 1]).toBeLessThan(20); }
  });

  it.each([true, false].flatMap((fac) => ['água', 'chuva'].flatMap((por) => [0, 1].map((cresc) => [fac, por, cresc] as const))))('a fagulha apagada cedo não vira carvão (Artístico: %s, pela %s, crescimento %i)', (facetada, por, crescimento) => {
    const i = 12 * LADO + 12, f = campo(7), v = criarFogoView(new THREE.Group()), agua = new Agua(LADO, LADO), marca: number[] = [], amb = { ...AMBIENTE_NEUTRO, secura: 0.9, crescimento, dias: 0.1 / 386 };
    v.facetada(facetada);
    const anda = (s: number, a = amb): void => { for (let t = 0; t < s; t += 0.1) { f.passo(0.1, a, agua); v.atualizar(f, t, 0.1, { x: 0, z: 0 }, () => 0); marca.push(noChao(i)[3]); } };
    f.acender({ x: 12, y: 12 }, amb);
    anda(1.6);
    if (por === 'água') agua.agua[i] = 0.1;
    else anda(3, { ...amb, chuva: 1, secura: 0.2 });
    anda(3);
    expect(f.queimando()).toBe(0);
    expect(f.queimado[i]).toBeGreaterThan(0);
    expect(Math.max(...marca)).toBeLessThan(120);
    for (let k = 1; k < marca.length; k++) expect(Math.abs(marca[k] - marca[k - 1])).toBeLessThan(40);
  });

  it.each([[true, 1.6], [true, 9], [true, 14], [false, 1.6]] as const)('a mata em rebrota que pega fogo de novo e a água apaga: a marca não some nem pula (Artístico: %s, aos %f s)', (facetada, segundos) => {
    const i = 12 * LADO + 12, f = campo(7), v = criarFogoView(new THREE.Group()), agua = new Agua(LADO, LADO), marca: number[] = [], amb = { ...AMBIENTE_NEUTRO, secura: 0.9 };
    f.definirCelula({ x: 12, y: 12 }, fichaDaCelula('floresta', 'mata', true, fogoJson));
    f.restaurar(i, 1, 0.6, 0.1);
    v.facetada(facetada);
    const anda = (s: number): void => { for (let t = 0; t < s; t += 0.1) { v.atualizar(f, t, 0.1, { x: 0, z: 0 }, () => 0); marca.push(UNIFORMES_QUEIMA_CHAO.uQueimaChaoCaixa.value.z > 0 ? noChao(i)[3] : 0); f.passo(0.1, amb, agua); } };
    anda(0.5);
    expect(f.acender({ x: 12, y: 12 }, amb)).toBe(true);
    anda(segundos);
    expect(f.calor[i]).toBeGreaterThan(0);
    agua.agua[i] = 0.1;
    anda(2);
    expect(f.calor[i]).toBe(0);
    for (let k = 1; k < marca.length; k++) { expect(marca[k] - marca[k - 1]).toBeGreaterThanOrEqual(-3); expect(marca[k] - marca[k - 1]).toBeLessThan(20); }
  });

  it('na troca de janela a virada segue de onde estava', () => {
    const a = campo(7), b = campo(7);
    const i = 12 * LADO + 12;
    a.ardeu(i, 1, 5, 0.6);
    expect(a.rebrotou[i]).toBeCloseTo(0.2, 6);
    b.copiarSobreposicaoDe(a, 4, 0);
    expect(b.rebrotou[i - 4]).toBe(a.rebrotou[i]);
    // Apagar de novo recomeça a conta: pela cratera, e ao queimar até o fim.
    a.calor[i] = 1;
    a.removerCombustivel({ x: 12, y: 12 });
    expect(a.rebrotou[i]).toBe(0);
    b.rebrotou[i] = 0.9;
    expect(b.acender({ x: 12, y: 12 })).toBe(true);
    for (let t = 0; t < 800; t++) b.passo(0.1, { ...AMBIENTE_NEUTRO, crescimento: 0 });
    expect(b.calor[i]).toBe(0);
    expect(b.rebrotou[i]).toBe(0);
  });

  it('o tostado é da fresca: some antes de os brotos fecharem', () => {
    const i = 12 * LADO + 12, v = natural(), tosta = (k: number): number => { v.mostrar(comIdade(campo(7), k)); const [, falta, b] = noCapim(i); return b / falta; };
    expect(tosta(0)).toBe(1);
    expect(tosta(0.6)).toBe(0);
  });
});

describe('a borda não tem a forma da célula', () => {
  it.each(SEMENTES)('a saída antecipada não corta nada: longe da marca, chão e capim já são os de sempre (semente %i)', (s) => {
    const f = comIdade(campo(s), 0), v = natural(), P = pontos(f, DE - 5, DE + 1, 1500);
    v.mostrar(f);
    const ler = (): unknown[] => { const c = chao(), l = lamina(); return P.map(([x, z]) => [c(x, z), l(x, z)]); }, com = ler();
    const guardados = ([[UNIFORMES_QUEIMA_CHAO.tQueimaChao.value, 1, 255], [UNIFORMES_QUEIMA.tQueima.value, 3, 128]] as const).map(([t, canal, perto]) => {
      const d = t.image.data as Uint8Array, antes = d.slice();
      expect(d.filter((b, n) => n % 4 === canal && b === 0).length).toBeGreaterThan(50);
      for (let n = canal; n < d.length; n += 4) d[n] = perto;
      return (): void => d.set(antes);
    });
    const sem = ler();
    for (const devolver of guardados) devolver();
    const outros = P.flatMap((q, n) => (JSON.stringify(com[n]) === JSON.stringify(sem[n]) ? [] : [[q[0] - f.origem[0], q[1] - f.origem[1], com[n], sem[n]]]));
    expect(outros).toEqual([]);
  });

  it('a lâmina lê a marca a até 75 cm dela: a beira do capim não é reta', () => {
    const f = comIdade(campo(7), 0), v = natural();
    v.mostrar(f);
    const em = lamina(), x = f.origem[0] + DE - 0.4, tons = Array.from({ length: 60 }, (_, k) => em(x, f.origem[1] + DE + 1 + k / 6).tom[0]);
    // Na leitura direta todas teriam o mesmo tom: a linha é paralela à borda.
    expect(Math.max(...tons) - Math.min(...tons)).toBeGreaterThan(0.4);
  });

  it.each(SEMENTES)('a fuligem passa da linha da célula, e não por igual (semente %i)', (s) => {
    const f = comIdade(campo(s), 0), v = natural();
    v.mostrar(f);
    // Além do alcance do filtro da textura: na leitura direta, aqui não haveria fuligem.
    const c = chao(), x = f.origem[0] + DE - 0.65, sujos = Array.from({ length: 200 }, (_, k) => luz(c(x, f.origem[1] + DE + 0.5 + k * 0.055).cor) < luz(VERDE) * 0.9).filter(Boolean).length;
    expect(sujos).toBeGreaterThan(4);
    expect(sujos).toBeLessThan(150);
  });

  it('o fogo que anda leva junto o alcance da lâmina: a célula nova também queima o capim', () => {
    const f = campo(7), v = natural(), em = (x: number): number => lamina()(f.origem[0] + x + 0.5, f.origem[1] + 12.5).l[1];
    f.restaurar(12 * LADO + 3, 0, 0, 0);
    v.mostrar(f);
    expect(em(18)).toBe(1);
    for (let z = 10; z < 15; z++) for (let x = 16; x < 21; x++) f.restaurar(z * LADO + x, 0, 0, 0);
    v.mostrar(f);
    expect(em(18)).toBe(0);
  });

  it('o ruído do detalhe é do Artístico: o Natural não o lê, e ele não o perde', () => {
    for (const arquivo of ['chao_view', 'relevo_view']) {
      expect(readFileSync(new URL(`../src/${arquivo}.ts`, import.meta.url), 'utf8')).toMatch(/ancha\w+ = uQueimaChaoPo > 0\.5 \? 0\.0 : texture2D\(tDetalhe, /);
    }
  });

  it('nenhum ruído do pó segue os eixos do mapa', () => {
    const giros = [...GLSL_QUEIMA_CHAO.matchAll(/mat2\(([^)]+)\)/g)].map((m) => m[1].split(',').map(Number)).filter((m) => m.length === 4 && m.every(Number.isFinite));
    expect(giros.length).toBe(7);
    for (const [a, b, c, d] of giros) for (const [u, w] of [[a, c], [b, d]]) expect(Math.min(Math.abs(u), Math.abs(w)) / Math.hypot(u, w)).toBeGreaterThan(0.25);
  });

  it('a rebrota vem em manchas: células da mesma idade não voltam juntas', () => {
    const f = comIdade(campo(7), 0.5), r = Array.from({ length: 12 }, (_, k) => rebrotaVista(f, (DE + k) * LADO + DE + k));
    expect(Math.max(...r) - Math.min(...r)).toBeGreaterThan(0.1);
  });
});

it('a queimada chega ao material: a lâmina e o cartão que sumiram não têm largura, altura nem balanço, e a cor é a da queima', () => {
  const { tufos, cartoes } = materiaisDaGrama(criarSistemaGrama({}, superficieJson, criarNuvens()));
  for (const [mat, q] of [[tufos, 'gramaQueima'], [cartoes, 'cartaoQueima']] as const) {
    const { vertexShader: vs, fragmentShader: fs } = compilar(mat);
    expect(vs).toContain(`vec4 ${q} = laminaNaQueima(`);
    expect(vs).toMatch(new RegExp(`transformed\\.xz? \\*= [^;]*${q}\\.x`));
    expect(vs).toMatch(new RegExp(`transformed\\.y \\*= [^;]*${q}\\.y`));
    expect(vs).toMatch(new RegExp(`\\* ${q}\\.w\\b`));
    expect(fs).toMatch(/= capimNaQueima\(/);
  }
  // A largura mínima na tela também cede: sem isso, a lâmina que sumiu riscaria o carvão.
  expect(compilar(tufos).vertexShader).toMatch(/uGramaLargura \* gramaQueima\.x/);
});

describe('a flor e a folhagem rasteira', () => {
  it.each(SEMENTES)('queimam com o capim e voltam com ele, cada uma no seu ponto (semente %i)', (s) => {
    const inteiro = campo(s), P = pontos(inteiro, DE + 1, ATE - 1, 200);
    let antes = P.map(() => 0);
    for (const k of [0, 0.25, 0.5, 0.75, 1]) {
      const f = comIdade(campo(s), k), agora = P.map(([x, z]) => miudaDePe(f, x, z));
      if (k === 0) expect(Math.max(...agora)).toBe(0);
      if (k === 0.5) expect(new Set(agora.map((a) => a.toFixed(2))).size).toBeGreaterThan(5);
      if (k === 1) expect(Math.min(...agora)).toBe(1);
      agora.forEach((a, n) => expect(a).toBeGreaterThanOrEqual(antes[n]));
      antes = agora;
    }
    expect(miudaDePe(comIdade(campo(s), 0), inteiro.origem[0] - 3, 0)).toBe(1);
  });

  it('a flor da grama faz a mesma curva no shader', () => {
    const em = (q: number): number[] => {
      const fn = new Glsl(GLSL_QUEIMA).por({ tQueima: { em: () => [q, 0, 0, 0] }, uQueimaCaixa: [0, 0, 0.1, 0.1], uQueimaSorteia: 1 }).funcao('florNaQueima');
      return Array.from({ length: 80 }, (_, k) => fn([(k * 0.618) % 10, (k * 1.414) % 10]));
    };
    expect(Math.max(...em(1))).toBe(0);
    expect(Math.min(...em(0))).toBe(1);
    const meio = em(0.5);
    expect(meio.filter((a) => a > 0.95).length).toBeGreaterThan(5);
    expect(meio.filter((a) => a < 0.05).length).toBeGreaterThan(5);
  });

  it('de longe, o ponto da flor queimada também some', () => {
    const view = criarCenarioVivoView(new THREE.Scene(), 3), j = { x: 0, z: 0, movendo: false, correndo: false, noAr: false, escondida: false };
    let k = 1;
    const m: MundoCenaView = { prof: () => 0, bioma: () => 'planicie', junco: () => null, tronco: () => null, altura: () => 0 };
    const anda = (n: number): number => { for (let q = 0; q < n; q++) view.quadro(1 / 30, j, { posicao: 0, noite: false }, m, [], { miuda: () => k }); return (view.estado() as { preparo: { pontosPlantas: number } }).preparo.pontosPlantas; };
    expect(anda(400)).toBeGreaterThan(5);
    k = 0;
    expect(anda(15)).toBe(0);
  });

  it('a malha perde as queimadas, só se refaz quando uma muda, e elas voltam ao mesmo lugar; borboleta não vai à flor queimada', () => {
    const cena = new THREE.Scene(), view = criarCenarioVivoView(cena, 3);
    let k = 1, lidas = 0;
    const m: MundoCenaView = { prof: () => 0, bioma: () => 'planicie', junco: () => null, tronco: () => null, altura: () => (lidas++, 0) };
    const j = { x: 0, z: 0, movendo: false, correndo: false, noAr: false, escondida: false };
    const anda = (n: number): void => { for (let q = 0; q < n; q++) view.quadro(1 / 30, j, { posicao: 0, noite: false }, m, [], { miuda: (x) => (x < 0 ? k : 1) }); };
    anda(400);
    const malha = cena.getObjectByName('cenario-rasteira') as THREE.InstancedMesh, mat = new THREE.Matrix4();
    const aOeste = (): string[] => Array.from({ length: malha.count }, (_, i) => (malha.getMatrixAt(i, mat), [...mat.elements])).filter((e) => e[12] < 0).map((e) => e.map((v) => v.toFixed(3)).join()).sort();
    const cheia = aOeste(), total = malha.count, chao = lidas;
    expect(cheia.length).toBeGreaterThan(5);
    expect(total).toBeGreaterThan(cheia.length);
    const borboletas = (): number => [...view.sim.seres.values()].filter((b) => b.esp === 'borboleta' && b.casaX < -1 && !b.embora).length;
    expect(borboletas()).toBeGreaterThan(0);
    const v = malha.instanceMatrix.version;
    anda(60);
    expect(malha.instanceMatrix.version).toBe(v);
    k = 0;
    anda(15);
    expect(malha.count).toBe(total - cheia.length);
    // O fogo não faz reler o chão das plantas.
    expect(lidas - chao).toBeLessThan(cheia.length);
    anda(200);
    expect(borboletas()).toBe(0);
    const w = malha.instanceMatrix.version;
    k = 0.5;
    anda(15);
    expect(malha.count).toBe(total);
    expect(malha.instanceMatrix.version).toBe(w + 1);
    k = 1;
    anda(15);
    expect(aOeste()).toEqual(cheia);
  });
});
