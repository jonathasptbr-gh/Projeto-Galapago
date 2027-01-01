/** O rastro novo: onde caem as dobras e a trilha, o que as apaga, o que o alvo em 1/3 leva, e o corte no pixel cheio. */
import { describe, expect, it } from 'vitest';
import { DECLARA_DOBRA, DOBRA_FAIXA, FECHA_DOBRA, GLSL_DOBRA } from '../src/agua_dobra';
import { FRAGMENTO_COMPOR, GRAVA_AGUA_MENOR } from '../src/agua_menor';
import { definirAguaPlana } from '../src/agua_plana';
import { atualizarFluidezAgua, luzAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { CHAVE_DO_TRACO, OBJETO_MAX_NO_ALVO } from '../src/agua_traco';
import { avancarRastroAgua, criarRastroAgua, MAX_EPICENTROS_AGUA, RASTRO_FRENTE_CORPO, RASTRO_ONDA_MAX, type EpicentroAgua, type HistoricoRastro } from '../src/sim/agua_fluidez';
import { avancarNado, BRACO_NASCE, criarNado, criarRastroNaTela, pontosDoBraco, rastroNaTela, suavizarBracos } from '../src/sim/agua_rastro';
import { Glsl, trecho } from './apoio/glsl';
import { compilar, FONTE_MINIMO_AGUA } from './apoio/shader';

const LONGE = 9;
/** Água limpa e funda, longe da margem, sem animal. */
const BASE = {
  uAguaCriatura: [LONGE, LONGE, 0, 1], uAguaCriaturaDir: [1, 0], uAguaNado: [1, 0, 0], uAguaPatas: [[0, 0, 0, 0], [0, 0, 0, 0]], vTurvoAgua: 0, vMargemAgua: LONGE, vProfAgua: 1, vFluxoAgua: [1, 0, 0, 0],
};
/** Cada pixel começa com os valores do próprio shader. */
const COMECA = [...DECLARA_DOBRA.matchAll(/^float (\w+ = [^;]+;)/gm)].map((m) => m[1]).join(' ');
/** Ela andando em +x por `s` segundos, parando em x = 0. */
function nadar(s: number, v = 1.5, profundidade = 0.8, porte?: number, acaoEm = -1): HistoricoRastro {
  let h = criarRastroAgua();
  for (let k = 0; k <= s * 60; k++) h = avancarRastroAgua(h, { x: (k / 60 - s) * v, z: 0, tempo: k / 60, profundidade, dirX: 1, dirZ: 0, porte, acao: k === Math.round(acaoEm * 60) });
  return h;
}

/** O laço do rastro e o fecho dele no fragmento da lâmina: [distância à crista, força, trilha, espuma de sempre] num ponto. */
function rastroNaAgua(fixa: boolean): { g: Glsl; em: (x: number, z: number, mais?: Record<string, number | number[]>) => number[] } {
  const { fragmentShader: f } = compilar(materialAguaRasa(undefined, { fixa }), FONTE_MINIMO_AGUA);
  const base = { ...BASE, ...(fixa ? { vCorredeira: [0, 0, 0] } : { vTintaAgua: [0, 0, 0] }) };
  const g = new Glsl(`${trecho(f, '#include <common>', '#include <color_fragment>')}
    vec4 alvo(float objeto, float corpo) {
      vec2 dirF = vec2(1.0, 0.0); float vel = 0.0, espumaFluxo = 0.0;
      aguaRastroInclinacao = vec2(0.0); aguaRastroPresenca = 0.0; aguaQuebraGuardada = -1.0;
      ${COMECA}
      tracoObjeto = objeto; tracoCorpo = corpo;
      ${trecho(f, 'if (uAguaEpicentrosN > 0.5) {', 'vec2 alcanceO')}
      ${FECHA_DOBRA}
      return vec4(dobraN, dobraForca, trilhaForca, espumaFluxo);
    }
    float contorno() { alvo(1.0, 1.0); return tracoObjeto; }`, [CHAVE_DO_TRACO, ...(fixa ? ['BEIRA_VIVA'] : [])]).por({ uAguaTempo: 3 });
  const em = (x: number, z: number, { objeto = 1, corpo = 1, ...resto }: Record<string, number | number[]> = {}): number[] =>
    g.por({ ...base, vAguaXZ: [x, z], ...resto }).funcao<number[]>('alvo')(objeto, corpo);
  return { g, em };
}
function comRastro(h: HistoricoRastro, tempo: number, fixa = true): ReturnType<typeof rastroNaAgua> & { r: ReturnType<typeof rastroNaTela> } {
  const a = rastroNaAgua(fixa), r = rastroNaTela(h.epicentros, h.ponta ?? null, tempo, MAX_EPICENTROS_AGUA, criarRastroNaTela());
  a.g.por({ uAguaEpicentros: [...r.pontos], uAguaEpicentrosDir: [...r.info], uAguaEpicentrosN: r.n, uAguaBracosCaixa: r.caixa });
  return { ...a, r };
}

describe('onde o rastro cai', () => {
  const nado = nadar(3), { em, r } = comRastro(nado, 3);
  /** O ponto do braço esquerdo mais perto de x. */
  const braco = (x: number): [number, number] => {
    let m: [number, number] = [LONGE, LONGE];
    for (let i = 0; i < r.n; i++) if (Math.abs(r.pontos[i * 4] - x) < Math.abs(m[0] - x)) m = [r.pontos[i * 4], r.pontos[i * 4 + 1]];
    return m;
  };

  it('a dobra corre pelos dois braços, positiva por fora e negativa por dentro, e acaba perto deles', () => {
    for (const x of [-0.5, -1.2, -2]) {
      const [bx, bz] = braco(x), lado = Math.sign(bz);
      for (const s of [1, -1]) {
        expect(Math.abs(em(bx, s * bz)[0])).toBeLessThan(0.03);
        expect(em(bx, s * bz)[1]).toBeGreaterThan(0.5);
        expect(em(bx, s * (bz + lado * 0.1))[0]).toBeGreaterThan(0.05);
        expect(em(bx, s * (bz - lado * 0.1))[0]).toBeLessThan(-0.05);
        expect(em(bx, s * (bz + lado * 0.4))[1]).toBe(0);
      }
    }
  });

  it('onde a crista escolhida troca ou acaba, a força é zero: o filtro do alvo não risca fio falso', () => {
    const passo = 0.005;
    for (const x of [-0.8, -1.4, -2.2, -2.8]) for (let z = -1.6; z < 1.6; z += passo) {
      const a = em(x, z), b = em(x, z + passo), corta = (v: number): number => Math.min(DOBRA_FAIXA, Math.max(-DOBRA_FAIXA, v));
      if (Math.abs(corta(a[0]) - corta(b[0])) > 4 * passo) expect(Math.max(a[1], b[1]), `${x}, ${z}`).toBeLessThan(0.02);
    }
  });

  it('a trilha é cheia atrás dela, no meio dos braços, rareia e some em 3 s', () => {
    const depois = (s: number): number => comRastro(nado, 3 + s).em(-0.5, 0)[2];
    expect(em(-0.3, 0)[2]).toBeGreaterThan(0.9);
    expect(em(-0.3, 0.45)[2]).toBe(0);
    const v = [0.5, 1, 1.5, 2].map(depois);
    for (let i = 1; i < v.length; i++) expect(v[i]).toBeLessThan(v[i - 1]);
    expect([v[0] > 0.3, depois(3)]).toEqual([true, 0]);
  });

  it('na pata que só molha é fraco; no raso, na margem, na pedra e sob o corpo ele se apaga; na turva cai', () => {
    const [bx, bz] = braco(-1.2), inteiro = em(bx, bz)[1], trilha = em(-0.3, 0)[2];
    const molha = comRastro(nadar(3, 1.5, 0.07), 3);
    let maior = 0;
    for (let x = -3; x < 0.6; x += 0.05) for (let z = -1.5; z < 1.5; z += 0.05) maior = Math.max(maior, ...molha.em(x, z).slice(1, 3));
    expect(maior).toBeLessThan(0.15);
    for (const onde of [{ vProfAgua: 0.05 }, { vMargemAgua: 0.05 }, { objeto: 0.02 }] as Record<string, number>[]) {
      expect(em(bx, bz, onde)[1], JSON.stringify(onde)).toBe(0);
      expect(em(-0.3, 0, onde)[2], JSON.stringify(onde)).toBe(0);
    }
    expect(em(-0.3, 0, { corpo: 0 })[2]).toBe(0);
    expect(em(bx, bz, { vTurvoAgua: 1 })[1]).toBeCloseTo(inteiro * 0.4);
    expect(em(-0.3, 0, { vTurvoAgua: 1 })[2]).toBeCloseTo(trilha * 0.4);
  });

  it('a espuma de sempre não sai com ela; na água branca e na poça, só a de sempre', () => {
    const [bx, bz] = braco(-1.2);
    expect(em(bx, bz)[3]).toBe(0);
    const branca = em(bx, bz, { vFluxoAgua: [1, 0, 0, 1] });
    const grade = comRastro(nado, 3, false), poca = grade.em(bx, bz, { vTintaAgua: [0, 0, 1] });
    for (const p of [branca, poca]) expect([p[1], p[2], p[3] > 0.05]).toEqual([0, 0, true]);
    expect(grade.em(bx, bz, { vTintaAgua: [0, 0, 0] })[1], 'a cheia').toBeGreaterThan(0.5);
  });

  it('nadando, o contorno do animal some, e ao voltar não enche o corpo de branco', () => {
    // A parte do corpo e da volta dele que é risco (a faixa do traço) no instante dado, com ela em (0, 0).
    const risco = (nada: number): number => {
      const { g: a } = comRastro(nado, 5), passo = 0.03;
      let n = 0, todos = 0;
      for (let x = -0.8; x <= 0.8; x += passo) for (let z = -0.4; z <= 0.4; z += passo) {
        todos++;
        const d = a.por({ ...BASE, uAguaCriatura: [0, 0, 1, 1], uAguaNado: [1, 0, nada], vCorredeira: [0, 0, 0], vAguaXZ: [x, z] }).funcao<number>('contorno')();
        if (d > 0.03 && d < 0.09) n++;
      }
      return n / todos;
    };
    const parada = risco(0);
    expect([parada > 0.03, risco(1)]).toEqual([true, 0]);
    for (let n = 0.1; n < 1; n += 0.1) expect(risco(n), `${n}`).toBeLessThan(1.05 * parada);
  });

  it('o contorno some e volta uma vez só, aos poucos: na arrancada, na freada e no pouso do pulo; devagar e no raso, fica', () => {
    /** O nado por quadro, com `v` em cada instante; `noAr`: os instantes do pulo. */
    const nados = (v: (t: number) => number, fim: number, fundo = 0.8, noAr = (_: number): boolean => false): number[] => {
      let h = criarRastroAgua(), x = 0;
      const todos: number[] = [];
      for (let k = 0; k <= fim * 60; k++) {
        const t = 100 + k / 60;
        x += v(k / 60) / 60;
        h = avancarRastroAgua(h, { x, z: 0, tempo: t, profundidade: noAr(k / 60) ? 0 : fundo, dirX: 1, dirZ: 0 });
        atualizarFluidezAgua({ chuva: 0, criatura: { x, z: 0, aneis: h.contato.aneis, dirX: 1, dirZ: 0 }, obstaculos: [], tempo: t, epicentros: h.epicentros, ponta: h.ponta });
        todos.push(luzAgua.uAguaNado.value.z);
      }
      return todos;
    };
    nados(() => 0, 2);
    for (const v of [1.5, 3.44, 5.85]) for (const freio of [3, 20]) {
      const n = nados((t) => (t < 1 ? 0 : Math.max(0, Math.min(v, v - freio * (t - 3)))), 6);
      expect([n[59] < 0.01, n[150] > 0.95, n[360] < 0.01], `${v}`).toEqual([true, true, true]);
      for (let i = 1; i < n.length; i++) {
        expect(Math.abs(n[i] - n[i - 1]), `${v} ${freio} quadro ${i}`).toBeLessThan(0.25);
        if (i > 181) expect(n[i], `${v} ${freio} quadro ${i}`).toBeLessThanOrEqual(n[i - 1] + 1e-6);
      }
    }
    expect(Math.min(...nados(() => 3.44, 4, 0.8, (t) => t > 2 && t < 2.5).slice(100))).toBeGreaterThan(0.75);
    expect(nados(() => 0.3, 3).pop()).toBeLessThan(0.1);
    expect(nados(() => 1.5, 3, 0.1).pop()).toBeLessThan(0.1);
  });

  it('a espuma fica atrás no rumo do nado, parada ou virada para onde for, e vira junto com ele', () => {
    const n = criarNado(), passo = (dx: number, dz: number): EpicentroAgua => ({ x: 0, z: 0, t0: 0, forca: 1, tipo: 'passo', dx, dz });
    avancarNado(n, passo(2, 0), true, 1);
    expect([n.x, n.z, n.quanto]).toEqual([1, 0, 1]);
    for (let k = 1; k <= 60; k++) avancarNado(n, null, true, 1 + k / 60);
    expect([n.x, n.z, n.quanto < 0.01]).toEqual([1, 0, true]);
    avancarNado(n, passo(0, 2), true, 2 + 1 / 60);
    expect(n.x > 0.5 && n.z > 0.1).toBe(true);
    for (let k = 2; k < 40; k++) avancarNado(n, passo(0, 2), true, 2 + k / 60);
    expect([n.x, n.z]).toEqual([expect.closeTo(0, 2), expect.closeTo(1, 2)]);
    const perto = (rumo: number[], olhar: number[]): number => em(-0.35, 0, { uAguaCriatura: [0, 0, 0, 1], uAguaNado: rumo, uAguaCriaturaDir: olhar })[2];
    for (const olhar of [[1, 0], [-1, 0], [0, 1]]) expect(perto([1, 0, 1], olhar)).toBeGreaterThan(0.8);
    expect(perto([-1, 0, 1], [1, 0])).toBe(0);
  });

  it('a espuma nasce junto da cauda a qualquer velocidade, e nunca à frente dela', () => {
    for (const v of [1.5, 3.4, 5.8]) {
      const { em: no } = comRastro(nadar(3, v), 3), la = (x: number, z: number): number => no(x, z, { uAguaCriatura: [0, 0, 0, 1] })[2];
      for (const x of [-0.35, -0.5, -0.7]) expect(la(x, 0), `${v} ${x}`).toBeGreaterThan(0.8);
      for (let z = -0.4; z <= 0.4; z += 0.1) for (const x of [0.25, 0.4]) expect(la(x, z), `${v} ${x}`).toBe(0);
    }
  });

  it('os braços não fazem quina: alisados, a curva dobra menos em cada ponto, e as pontas e os anéis ficam', () => {
    let h = criarRastroAgua();
    for (let k = 0; k <= 180; k++) {
      const s = (k / 60 - 2) * 1.5;
      h = avancarRastroAgua(h, { x: Math.min(s, 0), z: Math.max(s, 0), tempo: k / 60, profundidade: 0.8, dirX: s < 0 ? 1 : 0, dirZ: s < 0 ? 0 : 1, acao: k === 60 });
    }
    const v = rastroNaTela(h.epicentros, h.ponta ?? null, 3, MAX_EPICENTROS_AGUA, criarRastroNaTela()), antes = [...v.pontos];
    // O braço de fora da curva; o de dentro se cruza.
    const quina = (p: ArrayLike<number>): number => {
      let m = 0;
      for (let i = 2; i < v.n - 1; i++) {
        const [a, b, c] = [-4, 0, 4].map((d) => [p[i * 4 + d + 2], p[i * 4 + d + 3]]), r = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
        m = Math.max(m, Math.abs(Math.atan2(Math.sin(r), Math.cos(r))));
      }
      return m;
    };
    suavizarBracos(v);
    expect(quina(v.pontos)).toBeLessThan(0.65 * quina(antes));
    for (const i of [0, 1, v.n - 1]) expect([...v.pontos.slice(i * 4, i * 4 + 4)]).toEqual(antes.slice(i * 4, i * 4 + 4));
  });

  it('o Artístico fica com o V de sempre, com quina; só o Natural alisa', () => {
    let h = criarRastroAgua();
    for (let k = 0; k <= 180; k++) h = avancarRastroAgua(h, { x: Math.min(k / 40 - 3, 0), z: Math.max(k / 40 - 3, 0), tempo: k / 60, profundidade: 0.8, dirX: k < 120 ? 1 : 0, dirZ: k < 120 ? 0 : 1 });
    const cru = rastroNaTela(h.epicentros, h.ponta ?? null, 3, MAX_EPICENTROS_AGUA, criarRastroNaTela());
    const noShader = (plana: boolean): number[] => {
      definirAguaPlana(plana);
      atualizarFluidezAgua({ chuva: 0, criatura: null, obstaculos: [], tempo: 3, epicentros: h.epicentros, ponta: h.ponta });
      return luzAgua.uAguaEpicentros.value.slice(0, cru.n).flatMap((v) => v.toArray());
    };
    try {
      const sempre = [...cru.pontos.slice(0, cru.n * 4)];
      expect(noShader(true)).toEqual(sempre);
      expect(noShader(false)).not.toEqual(sempre);
    } finally { definirAguaPlana(false); }
  });

  it('o anel do pulo, do mergulho e do peixe tem a mesma dobra, e morre com a idade', () => {
    const { g, em: no } = rastroNaAgua(true), zeros = (n: number): number[] => Array(n).fill(0) as number[];
    const anel = (x: number, idade: number, forca = 1): number[] => {
      g.por({ uAguaEpicentros: zeros(MAX_EPICENTROS_AGUA * 4), uAguaEpicentrosDir: [-forca, idade, ...zeros((MAX_EPICENTROS_AGUA - 1) * 2)], uAguaEpicentrosN: 1, uAguaBracosCaixa: [0, 0, -1] });
      return no(x, 0);
    };
    const raio = (idade: number): number => 0.18 + RASTRO_ONDA_MAX * idade;
    for (const idade of [0.3, 1]) {
      const [n, f, trilha] = anel(raio(idade), idade);
      expect([Math.abs(n) < 1e-3, f > 0.35, trilha]).toEqual([true, true, 0]);
      expect(anel(raio(idade) + 0.1, idade)[0]).toBeCloseTo(0.1);
      expect(anel(raio(idade) - 0.1, idade)[0]).toBeCloseTo(-0.1);
    }
    expect(anel(raio(0.3), 0.3, 0.3)[1], 'o arranque do peixe').toBeGreaterThan(0.1);
    expect(anel(raio(3.3), 3.3)[1]).toBeLessThan(0.02);
  });

  it('o porte abre o V e o põe à frente do corpo na mesma medida; sem ele, vale 1', () => {
    const [um, dois] = [undefined, 2].map((porte) => nadar(1, 1.5, 0.8, porte).ponta!);
    expect([um.x, dois.x]).toEqual([RASTRO_FRENTE_CORPO, 2 * RASTRO_FRENTE_CORPO].map((v) => expect.closeTo(v, 6)));
    const largura = (e: typeof um): number => { const p = pontosDoBraco(e, 0); return Math.hypot(p[0] - p[2], p[1] - p[3]); };
    expect(largura(dois)).toBeCloseTo(2 * largura(um));
    expect(largura(um)).toBeLessThanOrEqual(2 * BRACO_NASCE);
    expect(em(-0.3, 0.45, { uAguaCriatura: [LONGE, LONGE, 0, 2] })[2], 'a trilha larga').toBeGreaterThan(0.1);
  });
});

describe('o corte no pixel cheio', () => {
  const g = new Glsl(GLSL_DOBRA);
  const corte = g.funcao<number[]>('aguaRastro'), PX = 0.0125;
  const em = (n: number, f: number, trilha = 0, p = [3, 4], t = 2, corre = [1, 0, 0]): number[] => corte(n, f, trilha, [PX, 0], PX, p, corre, t);

  /** O corte de lado a lado da crista no ponto `x` ao longo dela. */
  const perfil = (x: number, f = 1): number[][] => Array.from({ length: 89 }, (_, i) => em((i - 44) * 0.005, f, 0, [x, 4 + 0.4 * x]));
  const AO_LONGO = Array.from({ length: 40 }, (_, i) => i * 0.15);

  it('o V e os anéis são vidro: quase transparentes, de fios finos em par e miolo escuro, e o fundo dobra igual dos dois lados', () => {
    let fios = 0, escuro = 0;
    for (const x of AO_LONGO) {
      const p = perfil(x), branco = p.map((r) => r[3]);
      expect(Math.max(...branco), `${x}`).toBeLessThan(0.36);
      expect(branco.reduce((s, v) => s + v, 0) / branco.length, `${x}`).toBeLessThan(0.1);
      // Fio: um pico que se destaca do que há a 0,02 u dele, de um lado e do outro.
      fios += branco.filter((v, i) => i > 4 && i < 84 && v > branco[i - 1] && v >= branco[i + 1] && v > 0.05 + Math.max(Math.min(branco[i - 4], v), 0) * 0.5 + Math.min(branco[i + 4], v) * 0.5).length;
      escuro = Math.max(escuro, ...p.map((r) => r[2]));
    }
    expect([fios / AO_LONGO.length > 1.5, fios / AO_LONGO.length < 4.5], `${fios}`).toEqual([true, true]);
    expect([escuro > 0.15, escuro < 0.35], `${escuro}`).toEqual([true, true]);
    expect([em(0.05, 1)[0] > 1, em(0, 1)[0]]).toEqual([true, expect.closeTo(0)]);
    expect(em(-0.05, 1)[0]).toBeCloseTo(-em(0.05, 1)[0]);
    // Nas pontas da faixa do alvo não há mais nada, e sem força também não.
    for (const x of AO_LONGO) for (const v of [perfil(x)[0], perfil(x)[88], perfil(x, 0)[50]]) expect(Math.max(...v.map(Math.abs))).toBe(0);
  });

  it('os fios falham ao longo da crista, e o desvio do fundo não', () => {
    const maior = AO_LONGO.map((x) => Math.max(...perfil(x, 0.45).map((r) => r[3])));
    for (const x of AO_LONGO) expect(em(0.045, 0.45, 0, [x, 4 + 0.4 * x])[0]).toBeGreaterThan(1);
    expect(Math.min(...maior)).toBeLessThan(0.55 * Math.max(...maior));
  });

  it('na corrente a espuma segue branca no meio da troca das fases, sem uma cinza sobre a outra', () => {
    for (const t of [0.4, 0.75, 1.1, 2.25]) for (const trilha of [1, 0.6]) {
      let cinza = 0, tudo = 0;
      for (let i = 0; i < 50; i++) for (let k = 0; k < 50; k++) { const v = em(0.2, 0, trilha, [i * 0.11, k * 0.11], t, [0.8, 0.6, 0.6])[3]; if (v > 0.1) tudo++; if (v > 0.1 && v < 0.8) cinza++; }
      expect(cinza / tudo, `t ${t}, trilha ${trilha}`).toBeLessThan(0.3);
    }
  });

  it('onde duas cristas se cruzam (o anel no V, a curva), o filtro do alvo não risca: nem fio, nem escuro, nem desvio', () => {
    let curva = criarRastroAgua();
    for (let k = 0; k <= 180; k++) {
      const s = (k / 60 - 2) * 1.5;
      curva = avancarRastroAgua(curva, { x: Math.min(s, 0) - 0.5, z: Math.max(s, 0) - 0.75, tempo: k / 60, profundidade: 0.8, dirX: s < 0 ? 1 : 0, dirZ: s < 0 ? 0 : 1 });
    }
    const T = 3 * PX, N = 54;
    for (const [nome, h] of [['anel', nadar(3, 1.5, 0.8, undefined, 2.3)], ['curva', curva]] as const) {
      const { em: alvo } = comRastro(h, 3);
      let cruza = 0, risca = 0;
      for (let k = 0; k < N; k++) {
        let a = alvo(-1.8, k * T - 1);
        for (let i = 1; i < N; i++) {
          const b = alvo(i * T - 1.8, k * T - 1), corta = (v: number): number => Math.min(DOBRA_FAIXA, Math.max(-DOBRA_FAIXA, v));
          const [n0, n1] = [corta(a[0]), corta(b[0])], salto = n1 - n0;
          for (const t of [0.2, 0.5, 0.8]) {
            const r = corte(n0 + salto * t, a[1] + (b[1] - a[1]) * t, 0, [salto / 3, 0], PX, [3, 4], [1, 0, 0], 2), soma = Math.max(...r.map(Math.abs));
            // Um salto é mais que o dobro do que a distância anda entre dois pontos do alvo.
            if (Math.abs(salto) > 2.3 * T && Math.min(a[1], b[1]) > 0.05) { cruza++; expect(soma, `${nome} ${i} ${k}`).toBe(0); } else risca += r[3];
          }
          a = b;
        }
      }
      expect([cruza > 20, risca > 50], nome).toEqual([true, true]);
    }
  });

  it('a cor: o escuro da dobra baixa a água sem apagá-la, e o fio a clareia, no alvo menor e na água cheia', () => {
    const cheia = compilar(materialAguaRasa(undefined, { fixa: true }), FONTE_MINIMO_AGUA).fragmentShader;
    for (const [onde, linha] of [['cor', trecho(FRAGMENTO_COMPOR, 'cor = mix(cor * (1.0', '\n')], ['outgoingLight', trecho(cheia, 'outgoingLight = mix(outgoingLight * (1.0', '\n')]]) {
      const pinta = new Glsl(`uniform vec3 uAguaLuz; vec3 aguaCorDoTraco(vec3 l) { return l; }
        float pinta(float escuro, float fio) { vec4 rastro = vec4(0.0, 0.0, escuro, fio), rastroNovo = rastro; float traco = 0.0; vec3 corTraco = vec3(1.0), ${onde} = vec3(0.5); ${linha} return ${onde}.r; }`)
        .por({ uAguaLuz: [1, 1, 1] }).funcao<number>('pinta');
      expect([pinta(0, 0), pinta(0.3, 0)], onde).toEqual([expect.closeTo(0.5), expect.closeTo(0.35)]);
      expect(pinta(0, 0.8), onde).toBeGreaterThan(0.7);
    }
  });

  it('a espuma: quase cheia com a trilha inteira, fitas soltas pela metade, e nada no fim; na corrente também', () => {
    const parte = (trilha: number, corre: number[], passo = 0.11, n = 60, de = 0): number => {
      let s = 0;
      for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) s += em(0.2, 0, trilha, [de + i * passo, k * passo], n < 60 ? 2 : 2 + (i % 7), corre)[3];
      return s / (n * n);
    };
    for (const corre of [[1, 0, 0], [0.8, 0.6, 0.6]]) {
      expect(parte(1, corre)).toBeGreaterThan(0.6);
      expect(parte(1, corre)).toBeLessThan(0.99);
      expect(parte(0.5, corre)).toBeGreaterThan(0.05);
      expect(parte(0.5, corre)).toBeLessThan(0.4);
      // Em tufos: velha, ela falta em muitos pedaços de 0,3 u e é densa em outros.
      const tufos = Array.from({ length: 40 }, (_, k) => parte(0.35, corre, 0.025, 12, k * 1.7)).sort((a, b) => a - b);
      expect(tufos[8]).toBeLessThan(0.35 * tufos[32]);
      expect(parte(0.1, corre)).toBeLessThan(0.05);
      expect(parte(0, corre)).toBe(0);
    }
  });
});

describe('o que o alvo em 1/3 leva', () => {
  it('a distância ao objeto, a trilha, a crista e a força voltam como entraram; perto de um objeto não há trilha', () => {
    const grava = new Glsl(`float tracoObjeto; float trilhaForca; float dobraN; float dobraForca;
      vec3 alvo(float o, float t, float n, float f) { tracoObjeto = o; trilhaForca = t; dobraN = n; dobraForca = f; vec4 gl_FragColor = vec4(1.0);
        vec4 ${trecho(GRAVA_AGUA_MENOR, 'saiT = vec4(', '\n')} return clamp(saiT.rgb, 0.0, 1.0); }`).funcao<number[]>('alvo');
    const le = new Glsl(`vec4 alvo(vec3 riscos) { float inv = 1.0;
      ${trecho(FRAGMENTO_COMPOR, 'float dobra = riscos.g', '\n')}
      ${trecho(FRAGMENTO_COMPOR, 'float objeto = min(riscos.r', '\n')}
      return vec4(objeto, max(riscos.r * 2.0 - 1.0, 0.0), dobra, riscos.b); }`).funcao<number[]>('alvo');
    const volta = (...v: number[]): number[] => le(grava(...v));
    const perto = (a: number[], b: number[]): void => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 4));
    perto(volta(1, 0.6, 0.1, 0.8), [OBJETO_MAX_NO_ALVO, 0.6, 0.1, 0.8]);
    perto(volta(0.1, 0.6, -0.2, 0.5), [0.1, 0, -0.2, 0.5]);
    perto(volta(1, 0, -9, 0), [OBJETO_MAX_NO_ALVO, 0, -DOBRA_FAIXA, 0]);
    perto(volta(1, 1, 9, 1), [OBJETO_MAX_NO_ALVO, 1, DOBRA_FAIXA, 1]);
  });
});
