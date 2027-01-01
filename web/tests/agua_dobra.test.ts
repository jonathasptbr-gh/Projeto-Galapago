/** O rastro novo: onde caem as dobras e a trilha, o que as apaga, o que o alvo em 1/3 leva, e o corte no pixel cheio. */
import { describe, expect, it } from 'vitest';
import { DECLARA_DOBRA, DOBRA_FAIXA, FECHA_DOBRA, GLSL_DOBRA } from '../src/agua_dobra';
import { FRAGMENTO_COMPOR, GRAVA_AGUA_MENOR } from '../src/agua_menor';
import { materialAguaRasa } from '../src/agua_relevo_view';
import { CHAVE_DO_TRACO, OBJETO_MAX_NO_ALVO } from '../src/agua_traco';
import { avancarRastroAgua, criarRastroAgua, MAX_EPICENTROS_AGUA, RASTRO_FRENTE_CORPO, RASTRO_ONDA_MAX, type HistoricoRastro } from '../src/sim/agua_fluidez';
import { BRACO_NASCE, criarRastroNaTela, pontosDoBraco, rastroNaTela, suavizarBracos } from '../src/sim/agua_rastro';
import { Glsl, trecho } from './apoio/glsl';
import { compilar, FONTE_MINIMO_AGUA } from './apoio/shader';

const LONGE = 9;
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
  const base = {
    uAguaCriatura: [LONGE, LONGE, 0, 1], vTurvoAgua: 0, vMargemAgua: LONGE, vProfAgua: 1, vFluxoAgua: [1, 0, 0, 0],
    ...(fixa ? { vCorredeira: [0, 0, 0] } : { vTintaAgua: [0, 0, 0] }),
  };
  const g = new Glsl(`${trecho(f, '#include <common>', '#include <color_fragment>')}
    vec4 alvo(float objeto, float corpo) {
      vec2 dirF = vec2(1.0, 0.0); float vel = 0.0, espumaFluxo = 0.0;
      aguaRastroInclinacao = vec2(0.0); aguaRastroPresenca = 0.0; aguaQuebraGuardada = -1.0;
      ${COMECA}
      tracoObjeto = objeto; tracoCorpo = corpo;
      ${trecho(f, 'if (uAguaEpicentrosN > 0.5) {', 'if (uAguaCriatura.z > 0.0)')}
      ${FECHA_DOBRA}
      return vec4(dobraN, dobraForca, trilhaForca, espumaFluxo);
    }
    float contorno() { alvo(1.0, 0.0); return tracoObjeto; }`, [CHAVE_DO_TRACO, ...(fixa ? ['BEIRA_VIVA'] : [])]).por({ uAguaTempo: 3 });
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

  it('nadando, o contorno do animal some; parada, ele volta', () => {
    const contorno = (tempo: number): number => {
      const { g: a } = comRastro(nado, tempo);
      return a.por({ uAguaCriatura: [LONGE, LONGE, 0, 1], vTurvoAgua: 0, vMargemAgua: LONGE, vProfAgua: 1, vFluxoAgua: [1, 0, 0, 0], vCorredeira: [0, 0, 0], vAguaXZ: [0.1, 0.2] }).funcao<number>('contorno')();
    };
    expect(contorno(3)).toBeGreaterThan(0.2);
    expect(contorno(4)).toBe(0);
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

  it('um vinco macio: claro por fora, escuro por dentro, quase transparente, e o fundo puxado para a crista dos dois lados', () => {
    const fora = em(0.045, 1), dentro = em(-0.045, 1);
    expect([fora[3] > 0.08, fora[2] < 0.02, dentro[3] < 0.03, dentro[2] > 0.1]).toEqual([true, true, true, true]);
    for (let n = -0.2; n <= 0.2; n += 0.01) for (let x = 0; x < 6; x += 0.3) expect(em(n, 1, 0, [x, 4])[3]).toBeLessThan(0.35);
    expect([em(0.05, 1)[0] > 1, em(-0.05, 1)[0] < -1]).toEqual([true, true]);
    expect(em(0, 1)[0]).toBeCloseTo(0);
    // Nas pontas da faixa do alvo não há mais nada, e sem força também não.
    for (const v of [em(DOBRA_FAIXA, 1), em(-DOBRA_FAIXA, 1), em(0.045, 0)]) expect(Math.max(...v.map(Math.abs))).toBe(0);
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
    const parte = (trilha: number, corre: number[]): number => {
      let s = 0;
      for (let i = 0; i < 60; i++) for (let k = 0; k < 60; k++) s += em(0.2, 0, trilha, [i * 0.11, k * 0.11], 2 + (i % 7), corre)[3];
      return s / 3600;
    };
    for (const corre of [[1, 0, 0], [0.8, 0.6, 0.6]]) {
      expect(parte(1, corre)).toBeGreaterThan(0.6);
      expect(parte(1, corre)).toBeLessThan(0.99);
      expect(parte(0.5, corre)).toBeGreaterThan(0.05);
      expect(parte(0.5, corre)).toBeLessThan(0.4);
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
