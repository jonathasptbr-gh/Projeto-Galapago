import { describe, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import { materialAguaRasa } from '../src/agua_relevo_view';
import { FOLGA_DINAMICA, criarSistemaGrama } from '../src/grama_view';
import { ALTURA_NA_POCA, FUNDO_DA_POCA, UNIFORMES_POCA_GRAMA, pintarPocaNaGrama, pocasNoGramado } from '../src/poca_grama';
import { MAX_EPICENTROS_AGUA, avancarRastroAgua, criarRastroAgua, obstaculosNoCorte, velocidadeOndaRastro, type EpicentroAgua, type HistoricoRastro, type ObstaculoAgua } from '../src/sim/agua_fluidez';
import { LIMIAR_AFUNDADO } from '../src/sim/agua_corte';
import { BRACO_NASCE, criarRastroNaTela, pontosDoBraco, rastroNaTela } from '../src/sim/agua_rastro';
import { BOIA_CONTATO, BOIA_DESLIZA, BOIA_ERGUE, BOIA_GIRA, BOIA_LEVA, BOIA_TOMBA, MAX_ONDAS_BOIA, TOQUES_BOIA, corpoNaBoia, criarOndasBoia, ondasDaBoia } from '../src/sim/boia_rastro';
import { PASSAGEM_AMOSTRAS, PASSAGEM_GRUPOS, Passagem } from '../src/sim/passagem';
import { Glsl, trecho } from './apoio/glsl';
import { materiaisDaGrama } from './apoio/grama';
import { espumaDoTroncoAtravessado, espumaMedia as media, obstaculoNaAgua as obstaculo } from './apoio/obstaculo_agua';
import { FONTE_MINIMO_AGUA, compilar } from './apoio/shader';

/** RT7 — a espuma na correnteza (R20), o V do rastro (DS9), VITÓRIA-RÉGIA REAGE (R33), POÇA NO GRAMADO (DS10) e o B55. */

const zeros = (n: number): number[] => Array(n).fill(0) as number[];
const frag = compilar(materialAguaRasa(undefined, { fixa: true }), FONTE_MINIMO_AGUA).fragmentShader;
const PEDRA = [0, 0, 0, 0, 0.4] as const;

describe('a espuma na correnteza (R20)', () => {
  it('B55: o tronco atravessado não espuma o rio inteiro atrás dele, só o contato e as duas pontas', () => {
    const { meio, longe, pontas } = espumaDoTroncoAtravessado(frag);
    expect(meio).toBeLessThan(0.01);
    expect(longe).toBe(0);
    expect(pontas).toBeGreaterThan(0.03);
  });

  it('quase some na face em que a corrente bate e alonga rio abaixo', () => {
    const f = obstaculo(frag, PEDRA);
    expect(f(-0.41, 0)[0]).toBeLessThan(0.1);
    expect(f(0.41, 0)[0]).toBeGreaterThan(0.3);
    expect(media(f, 0.5, 1, -0.2, 0.2)).toBeGreaterThan(5 * media(f, -1, -0.5, -0.2, 0.2));
    expect(media(f, 0.5, 0.9, -0.2, 0.2)).toBeGreaterThan(0.1);
  });

  it('na água parada fica a linha de contato em toda a volta', () => {
    const f = obstaculo(frag, PEDRA, 1, 0);
    for (const a of [0, 1.5, 3, 4.6]) expect(f(0.41 * Math.cos(a), 0.41 * Math.sin(a))[0]).toBeGreaterThan(0.6);
  });

  it('a pedra quase submersa não marca nem entra na lista; a que aparece, sim', () => {
    for (const v of [0, 0.7]) expect(media(obstaculo(frag, PEDRA, LIMIAR_AFUNDADO[0] - 0.02, v), -0.9, 0.42, -0.6, 0.6)).toBe(0);
    const cap = { ax: 0, az: 0, bx: 0, bz: 0, r: 0.3 };
    const lista = [0.2, LIMIAR_AFUNDADO[0], 0.5, 1].map((forca) => ({ x: 0, z: 0, cap, forca })) as ObstaculoAgua[];
    expect(obstaculosNoCorte(lista).map((o) => o.forca)).toEqual([0.5, 1]);
  });
});

describe('o V do rastro (DS9)', () => {
  it('a pedra e o tronco abrem dois braços dos ombros, iguais dos dois lados, com espuma e ondulação', () => {
    for (const seg of [PEDRA, [0, -1.5, 0, 1.5, 0.2], [0, 1.5, 0, -1.5, 0.2]] as const) {
      const f = obstaculo(frag, seg), ombro = Math.max(Math.abs(seg[1]), Math.abs(seg[3])) + seg[4] * 0.8;
      const x = 1, abre = x * Math.tan(Math.asin(velocidadeOndaRastro(1) / 1));
      for (const lado of [1, -1]) {
        const noBraco = media(f, x - 0.1, x + 0.1, lado * (ombro + abre) - 0.05, lado * (ombro + abre) + 0.05);
        expect(noBraco).toBeGreaterThan(0.05);
        expect(noBraco).toBeGreaterThan(4 * media(f, x - 0.1, x + 0.1, lado * (ombro + abre + 0.5) - 0.05, lado * (ombro + abre + 0.5) + 0.05));
        expect(Math.hypot(...f(x, lado * (ombro + abre) + 0.05).slice(1))).toBeGreaterThan(0.005);
      }
    }
  });

  const nadar = (rumo: (t: number) => [number, number], v = 1.2, segundos = 3, corrente: [number, number] = [0, 0]): HistoricoRastro => {
    let h = criarRastroAgua(), x = 0, z = 0;
    for (let k = 0; k <= segundos * 60; k++) {
      const [dirX, dirZ] = rumo(k / 60);
      h = avancarRastroAgua(h, { x, z, tempo: k / 60, profundidade: 0.8, correnteX: corrente[0], correnteZ: corrente[1], dirX, dirZ, acao: false } as Parameters<typeof avancarRastroAgua>[1]);
      x += (dirX * v) / 60; z += (dirZ * v) / 60;
    }
    return h;
  };

  it('o ponto do braço é a tangente do círculo da onda: fica no círculo e abre com a idade', () => {
    const e: EpicentroAgua = { x: 2, z: -1, t0: 0, forca: 1, tipo: 'passo', dx: 0.9, dz: 1.2 };
    for (const idade of [0, 0.5, 2]) {
      const [xe, ze, xd, zd] = pontosDoBraco(e, idade), raio = BRACO_NASCE + velocidadeOndaRastro(1.5) * idade;
      expect(Math.hypot(xe - 2, ze + 1)).toBeCloseTo(raio, 6);
      expect(Math.hypot(xd - 2, zd + 1)).toBeCloseTo(raio, 6);
      // Esquerda e direita de quem anda.
      expect((xe - 2) * -1.2 + (ze + 1) * 0.9).toBeGreaterThan(0);
      expect((xd - 2) * -1.2 + (zd + 1) * 0.9).toBeLessThan(0);
    }
    const parada = pontosDoBraco(e, 1), levada = pontosDoBraco({ ...e, correnteX: 0.4, correnteZ: -0.2 }, 1);
    levada.forEach((q, i) => expect(q - parada[i]).toBeCloseTo(i % 2 ? -0.2 : 0.4, 9));
  });

  it('nadando, os braços seguem ligados até o corpo e cabem no círculo; na curva também', () => {
    for (const rumo of [(): [number, number] => [1, 0], (t: number): [number, number] => [Math.cos(t), Math.sin(t)]]) {
      const h = nadar(rumo), r = rastroNaTela(h.epicentros, h.ponta ?? null, 3, MAX_EPICENTROS_AGUA, criarRastroNaTela());
      expect(r.n).toBeGreaterThan(5);
      expect(r.info[0]).toBe(0);
      for (let i = 1; i < r.n; i++) expect(r.info[i * 2]).toBeGreaterThan(0);
      expect(r.info[(r.n - 1) * 2 + 1]).toBeCloseTo(0, 6);
      for (let i = 0; i < r.n; i++) for (const k of [0, 2]) expect(Math.hypot(r.pontos[i * 4 + k] - r.caixa[0], r.pontos[i * 4 + k + 1] - r.caixa[1])).toBeLessThan(r.caixa[2]);
    }
  });

  it('a ação é anel e vem antes; dois rastros longe um do outro não se ligam; parado, nada', () => {
    const p = (x: number, t0: number, tipo: 'passo' | 'acao' = 'passo'): EpicentroAgua => ({ x, z: 0, t0, forca: 0.8, tipo, dx: tipo === 'passo' ? 1 : 0, dz: 0 });
    const r = rastroNaTela([p(0, 0), p(0.3, 0.3), p(1, 0.4, 'acao'), p(9, 0.6), p(9.3, 0.9)], null, 1, MAX_EPICENTROS_AGUA, criarRastroNaTela());
    expect([...r.info].filter((_, i) => i % 2 === 0).slice(0, r.n).map((v) => Math.round(v * 10) / 10)).toEqual([-0.8, 0, 0.8, 0, 0.8]);
    expect(r.info[1]).toBeCloseTo(0.6, 6);
    const vazio = rastroNaTela([], null, 1, MAX_EPICENTROS_AGUA, r);
    expect([vazio.n, vazio.caixa[2]]).toEqual([0, -1]);
    // No perfil com menos epicentros, encurta a cauda: ficam os mais novos.
    const poucos = rastroNaTela([p(0, 0), p(0.3, 0.3), p(0.6, 0.6)], null, 1, 3, criarRastroNaTela());
    expect(poucos.n).toBe(1);
    expect(poucos.info[1]).toBeCloseTo(0.4, 6);
    // O anel do mergulho dela não perde a vaga para as ondas mais velhas dos bichos, que vêm depois na lista.
    for (const teto of [6, 12, 24]) {
      const o = rastroNaTela([p(0, 0.2, 'acao'), p(0.3, 0.7, 'acao'), ...[1, 2, 3, 4].map((x) => p(x, -0.1, 'acao'))], null, 1, teto, criarRastroNaTela());
      expect([...o.info].filter((_, i) => i % 2 && i < o.n * 2 && o.info[i - 1] < 0).some((idade) => Math.abs(idade - 0.3) < 1e-6), `teto ${teto}`).toBe(true);
    }
  });

  it('o teto do perfil apaga a ponta velha aos poucos: sem salto quando nasce um epicentro, e zero quando ele sai da lista', () => {
    // Sem onda de fora, com a do peixe e o ataque dela, e com quatro.
    for (const teto of [6, 12, 24]) for (const v of [1.2, 4]) for (const ondas of [[], [2.2, 3.1], [2.2, 2.3, 2.4, 2.5]]) {
      let h = criarRastroAgua(), antes: [number, number][] = [];
      for (let k = 0; k <= 240; k++) {
        h = avancarRastroAgua(h, { x: (k * v) / 60, z: 0, tempo: k / 60, profundidade: 0.8, correnteX: 0, correnteZ: 0, dirX: 1, dirZ: 0, acao: false } as Parameters<typeof avancarRastroAgua>[1]);
        const deFora = ondas.filter((t) => k / 60 >= t).map((t0): EpicentroAgua => ({ x: 9, z: 9, t0, forca: 1, tipo: 'acao', dx: 0, dz: 0 }));
        // No fim ela para: a cauda não volta a crescer.
        const r = rastroNaTela([...h.epicentros, ...deFora], k < 236 ? h.ponta ?? null : null, k / 60, teto, criarRastroNaTela());
        const agora = Array.from({ length: Math.max(0, r.n - (k < 236 ? 1 : 0)) }, (_, i): [number, number] => [k / 60 - r.info[i * 2 + 1], r.info[i * 2]]).filter((a) => a[1] >= 0);
        if (k > 120) expect(Math.max(...agora.map((a) => a[1])), `teto ${teto}`).toBeGreaterThan(0.6);
        // Um passo de física anda v/60 u, um pedaço do passo do rastro: o peso muda na mesma medida.
        const passo = v / 60 / 0.35 / (teto === 6 ? 1 : 3) + 0.02;
        if (k > 120) for (const [t0, f] of antes) if (k / 60 - t0 < 3.2) { // dali em diante é a idade que apaga, no shader
          expect(Math.abs(f - (agora.find((a) => Math.abs(a[0] - t0) < 0.005)?.[1] ?? 0)), `teto ${teto}, v ${v}`).toBeLessThan(passo);
        }
        antes = agora;
      }
    }
  });

  it('no shader, a espuma do animal cai nos dois braços e não no meio; na água quase seca não há braço', () => {
    const h = nadar(() => [1, 0]);
    const g = new Glsl(`${trecho(frag, '#include <common>', '#include <color_fragment>')}
      float alvo(vec2 dirF, float vel) {
        float espumaFluxo = 0.0; vec2 aguaRastroInclinacao = vec2(0.0); float aguaRastroPresenca = 0.0; aguaQuebraGuardada = -1.0;
        ${trecho(frag, '{\n        // x: a distância à linha do braço', 'if (uAguaCriatura.z > 0.0)')}
        return espumaFluxo;
      }`, ['BEIRA_VIVA']);
    const r = rastroNaTela(h.epicentros, h.ponta ?? null, 3, MAX_EPICENTROS_AGUA, criarRastroNaTela());
    g.por({ uAguaEpicentros: [...r.pontos], uAguaEpicentrosDir: [...r.info], uAguaEpicentrosN: r.n, uAguaBracosCaixa: r.caixa, uAguaTempo: 3 });
    const em = (x: number, z: number): number => g.por({ vAguaXZ: [x, z] }).funcao<number>('alvo')([1, 0], 0);
    const i = r.n - 3, [xe, ze, xd, zd] = r.pontos.slice(i * 4, i * 4 + 4);
    expect(em(xe, ze)).toBeGreaterThan(0.08);
    expect(em(xd, zd)).toBeGreaterThan(0.08);
    expect(em(xe, (ze + zd) / 2)).toBeLessThan(0.02);
    expect(em(r.caixa[0], r.caixa[1] + r.caixa[2] + 1)).toBe(0);
    // Nem na frente do focinho, nem depois de parar, o braço acaba em linha reta.
    for (const parado of [0, 0.5, 1.5]) {
      const q = rastroNaTela(h.epicentros, parado ? null : h.ponta ?? null, 3 + parado, MAX_EPICENTROS_AGUA, criarRastroNaTela());
      g.por({ uAguaEpicentros: [...q.pontos], uAguaEpicentrosDir: [...q.info], uAguaEpicentrosN: q.n, uAguaBracosCaixa: q.caixa });
      const [px, , , pz] = q.pontos.slice((q.n - 1) * 4, q.n * 4);
      for (let dz = -0.3; dz <= 0.3; dz += 0.03) for (let s = -0.4; s < 0.4; s += 0.02) {
        let a = px + s, b = a + 0.02, fa = em(a, pz + dz), fb = em(b, pz + dz);
        for (let k = 0; k < 6 && Math.abs(fa - fb) > 0.04; k++) {
          const m = (a + b) / 2, fm = em(m, pz + dz);
          if (Math.abs(fm - fa) > Math.abs(fm - fb)) { b = m; fb = fm; } else { a = m; fa = fm; }
        }
        expect(Math.abs(fa - fb), `parado ${parado}, ${s.toFixed(2)}, ${dz.toFixed(2)}`).toBeLessThan(0.05);
      }
    }
    g.por({ uAguaEpicentros: [...r.pontos], uAguaEpicentrosN: r.n, uAguaBracosCaixa: r.caixa, uAguaEpicentrosDir: [...r.info].map((x, k) => (k % 2 ? x : Math.min(x, 1e-3))) });
    expect(em(xe, ze)).toBeLessThan(1e-3);
  });
});

describe('o desenho inteiro do obstáculo', () => {
  it('a espuma e a inclinação não acabam em linha reta: nenhum corte entre pontos vizinhos, na pedra pequena, na grande e no tronco', () => {
    const PASSO = 0.05;
    const segs = [0.12, 0.2, 0.4, 0.6].map((r) => [0, 0, 0, 0, r] as const).concat([[0, -1.5, 0, 1.5, 0.2] as never, [-1.5, 0.1, 1.5, -0.1, 0.2] as never]);
    for (const seg of segs) for (const v of [0.7, 1.2]) {
      const f = obstaculo(frag, seg, 1, v);
      // Fora da borda do objeto, em linhas ao longo e através da corrente.
      for (const c of [0, 0.45, 0.9]) for (const linha of [(s: number): [number, number] => [s, c], (s: number): [number, number] => [0.3 + 2 * c, s]]) {
        for (let s = -1; s < 6; s += PASSO) {
          const [x, z] = linha(s), [x1, z1] = linha(s + PASSO);
          const t = Math.max(0, Math.min(1, ((x - seg[0]) * (seg[2] - seg[0]) + (z - seg[1]) * (seg[3] - seg[1])) / Math.max(1e-9, (seg[2] - seg[0]) ** 2 + (seg[3] - seg[1]) ** 2)));
          if (Math.hypot(x - seg[0] - t * (seg[2] - seg[0]), z - seg[1] - t * (seg[3] - seg[1])) < seg[4] + 0.3) continue;
          // Uma queda grande no passo: aperta até 0,5 mm. O ruído some, o corte fica.
          let p = [x, z], q = [x1, z1], a = f(x, z), b = f(x1, z1);
          for (let k = 0; k < 7 && Math.abs(a[0] - b[0]) > 0.06; k++) {
            const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], c = f(m[0], m[1]);
            if (Math.abs(c[0] - a[0]) > Math.abs(c[0] - b[0])) { q = m; b = c; } else { p = m; a = c; }
          }
          expect(Math.abs(a[0] - b[0]), `${seg} v ${v} em ${x.toFixed(2)}, ${z.toFixed(2)}`).toBeLessThan(0.06);
        }
      }
    }
  });

  it('no tronco ao longo da corrente os dois braços nascem da ponta de rio acima e não trocam com o giro', () => {
    const giro = (a: number): ((x: number, z: number, t?: number) => number[]) => obstaculo(frag, [-2 * Math.cos(a), -2 * Math.sin(a), 2 * Math.cos(a), 2 * Math.sin(a), 0.2]);
    const f = giro(0.005), g = giro(-0.005);
    for (const x of [-1.5, -1, -0.5]) for (const lado of [-1, 1]) {
      const z = lado * (0.16 + (x + 2) * Math.tan(Math.asin(0.38)));
      const [a, b] = [f, g].map((h) => media(h, x - 0.1, x + 0.1, z - 0.05, z + 0.05));
      expect(a).toBeGreaterThan(0.015);
      expect(Math.abs(a - b)).toBeLessThan(0.25 * a);
    }
  });

});

describe('VITÓRIA-RÉGIA REAGE (R33)', () => {
  const vs = compilar(materiaisDaGrama(criarSistemaGrama({}, superficieJson)).beira).vertexShader;
  const g = new Glsl(`${trecho(vs, 'uniform float uVentoTime;', '#include <common>').replace(/#define \w+/g, '')}
    attribute vec3 position; attribute vec2 uv; attribute mat4 instanceMatrix; attribute vec3 instanceColor;
    uniform mat4 modelMatrix; uniform mat4 viewMatrix; uniform vec3 cameraPosition;
    vec3 alvo() { vec3 transformed = position; ${trecho(vs, 'float beiraCol = 0.0;', '// A moita da mata queima com o capim')} return transformed; }`,
  ['USE_INSTANCING', 'USE_INSTANCING_COLOR']);
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const CANTOS = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]] as const;
  // O vento, a queima e o sopro parados.
  const TAMANHO: Record<string, number> = { float: 1, vec2: 2, vec3: 3, vec4: 4 };
  for (const [, tipo, nome, n] of vs.split('#include <common>')[0].matchAll(/uniform (float|vec2|vec3|vec4) (\w+)(?:\[(\d+)\])?;/g)) {
    const t = TAMANHO[tipo] * Number(n ?? 1);
    try { g.por({ [nome]: t === 1 ? 0 : zeros(t) }); } catch { /* o trecho não a declara */ }
  }
  g.por({ modelMatrix: I, viewMatrix: I, instanceMatrix: I, cameraPosition: [0, 9, 5], uVentoDir: [1, 0], uPassagemCaixa: [0, 0, -1],
    uPassagem: zeros(PASSAGEM_AMOSTRAS * 4), uPassagemGrupos: zeros(PASSAGEM_GRUPOS * 4), uBoiaOndas: zeros(MAX_ONDAS_BOIA * 4), uBoiaCaixa: zeros(3), uBoiaToques: zeros((TOQUES_BOIA + 1) * 4) });
  const folha = (coluna = 2): number[][] => CANTOS.map(([x, y]) => g.por({ position: [x, y, 0], uv: [x + 0.5, y], instanceColor: [coluna, 0.5, 0] }).funcao<number[]>('alvo')());
  const usar = (ondas: ReturnType<typeof criarOndasBoia>, p = new Passagem()): void => void g.por({
    uBoiaOndas: [...ondas.dados], uBoiaCaixa: [...ondas.caixa], uBoiaToques: [...ondas.toques], uPassagem: [...p.dados], uPassagemCaixa: [...p.caixa], uPassagemGrupos: [...p.grupos],
  });
  /** O maior passo de um canto da folha entre dois quadros. */
  const maiorSalto = (quadros: number, por: (k: number) => void): number => {
    let antes: number[][] | null = null, salto = 0;
    for (let k = 0; k < quadros; k++) {
      por(k);
      const f = folha();
      if (antes) f.forEach((v, i) => { salto = Math.max(salto, Math.hypot(...v.map((c, j) => c - antes![i][j]))); });
      antes = f;
    }
    return salto;
  };
  const onda = (x: number, z: number, t0 = 0, forca = 1): EpicentroAgua => ({ x, z, t0, forca, tipo: 'acao', dx: 0, dz: 0 });

  it('o corte do que está longe: fora do círculo em volta dela nenhuma mola moveria a folha, e com todas paradas ninguém faz a conta', () => {
    const o = criarOndasBoia(), fim = TOQUES_BOIA * 4;
    for (let k = 0; k < 240; k++) corpoNaBoia(o, k * 0.05, 0, k < 200, 1 / 60);
    const [x, z, raio] = o.toques.subarray(fim);
    expect([x, z]).toEqual([Math.fround(239 * 0.05), 0]);
    expect(raio).toBeGreaterThan(4 * BOIA_CONTATO);
    for (let a = 0; a < 6.3; a += 0.1) for (let k = 0; k < TOQUES_BOIA; k++) {
      const d = Math.hypot(x + raio * Math.cos(a) - o.toques[k * 4], z + raio * Math.sin(a) - o.toques[k * 4 + 1]) / BOIA_CONTATO, dobra = Math.abs(o.toques[k * 4 + 2]);
      expect(d * Math.exp(-0.5 * d * d) * 1.65 * dobra * 0.75 * BOIA_TOMBA).toBeLessThan(5e-4);
    }
    for (let k = 0; k < 900; k++) corpoNaBoia(o, 12, 0, false, 1 / 60);
    expect(o.toques[fim + 2]).toBe(0);
  });

  it('a borda do lado do animal afunda, a outra sobe, e a folha quase não sai do lugar', () => {
    const o = criarOndasBoia();
    usar(ondasDaBoia([], 0, o));
    const solta = folha();
    for (let k = 0; k < 600; k++) corpoNaBoia(o, -0.45, 0, true, 1 / 60);
    usar(ondasDaBoia([], 0, o));
    const f = folha(), dy = f.map((v, i) => v[1] - solta[i][1]);
    // Cantos 0 e 3: o lado dele.
    for (const i of [0, 3]) expect(dy[i]).toBeLessThan(-0.08);
    for (const i of [1, 2]) expect(dy[i]).toBeGreaterThan(0.04);
    const meio = [0, 2].map((c) => f.reduce((s, v, i) => s + v[c] - solta[i][c], 0) / 4);
    expect(Math.hypot(...meio)).toBeLessThan(BOIA_DESLIZA + 0.01);
    // E gira um pouco.
    expect(Math.abs(Math.atan2(f[1][2] - f[0][2], f[1][0] - f[0][0]) - Math.atan2(solta[1][2] - solta[0][2], solta[1][0] - solta[0][0]))).toBeLessThan(BOIA_GIRA + 0.02);
  });

  it('quando ele sai, ela volta devagar balançando, para no lugar de antes e não segue o corpo', () => {
    const o = criarOndasBoia();
    usar(ondasDaBoia([], 0, o));
    const solta = folha();
    for (let k = 0; k < 300; k++) corpoNaBoia(o, -0.45, 0, true, 1 / 60);
    const alturas: number[] = [];
    for (let k = 0; k < 420; k++) {
      corpoNaBoia(o, -0.45 - Math.min(3, k / 30), 0, true, 1 / 60);
      usar(ondasDaBoia([], 0, o));
      alturas.push(folha()[0][1] - solta[0][1]);
    }
    expect(alturas[12]).toBeLessThan(-0.03);
    // Passa do repouso para o outro lado pelo menos uma vez, cada vez menos.
    expect(Math.max(...alturas)).toBeGreaterThan(0.01);
    expect(Math.max(...alturas)).toBeLessThan(-alturas[0]);
    expect(Math.abs(alturas[419])).toBeLessThan(0.003);
    folha().forEach((v, i) => expect(Math.hypot(...v.map((c, j) => c - solta[i][j]))).toBeLessThan(0.005));
  });

  it('o animal nada por cima ou rente, e a folha nunca pula de um quadro ao outro; nem quando ele cai na água', () => {
    for (const v of [1.2, 2, 5.8]) for (const z of [0, 0.02, 0.15, 0.5]) {
      const o = criarOndasBoia();
      let h = criarRastroAgua();
      const salto = maiorSalto(Math.round((6 / v) * 60), (k) => {
        const x = -3 + (v * k) / 60, tempo = k / 60;
        h = avancarRastroAgua(h, { x, z, tempo, profundidade: 0.8, correnteX: 0, correnteZ: 0, dirX: 1, dirZ: 0, acao: false } as Parameters<typeof avancarRastroAgua>[1]);
        corpoNaBoia(o, x, z, true, 1 / 60);
        usar(ondasDaBoia(h.epicentros, tempo, o));
      });
      // Anda no ritmo dele (o empurrão e as ondas somados), sem salto.
      expect(salto, `v ${v}, z ${z}`).toBeLessThan((v / 60) * 1.4);
    }
    const o = criarOndasBoia();
    expect(maiorSalto(30, (k) => { corpoNaBoia(o, -0.4, 0, k > 2, 1 / 60); usar(ondasDaBoia([], 0, o)); })).toBeLessThan(0.015);
  });

  it('a onda chega, inclina a folha e passa; nada pula no fim da vida dela', () => {
    usar(ondasDaBoia([], 0, criarOndasBoia()), new Passagem());
    const y0 = folha()[0][1];
    let inclinou = 0, antes = folha(), salto = 0;
    for (let t = 0; t < 4; t += 1 / 30) {
      usar(ondasDaBoia([onda(-1.4, 0)], t, criarOndasBoia()), new Passagem());
      const f = folha();
      inclinou = Math.max(inclinou, Math.abs(f[0][1] - f[1][1]));
      f.forEach((v, i) => v.forEach((c, k) => { salto = Math.max(salto, Math.abs(c - antes[i][k])); }));
      antes = f;
    }
    expect(inclinou).toBeGreaterThan(0.008);
    expect(salto).toBeLessThan(0.015);
    expect(antes[0][1]).toBeCloseTo(y0, 6);
  });

  it('nem o pior caso sai da folga da caixa da grama', () => {
    const o = criarOndasBoia();
    usar(ondasDaBoia([], 1, o));
    const solta = folha();
    for (let k = 0; k < 200; k++) corpoNaBoia(o, -0.42 + 0.1 * (k % 2), 0, true, 1 / 30);
    usar(ondasDaBoia(Array.from({ length: 20 }, () => onda(-0.4, 0, 0.7, 1)), 1, o));
    const desvio = Math.max(...folha().map((v, i) => Math.hypot(v[0] - solta[i][0], v[2] - solta[i][2])));
    // O maior cartão tem 0,75 u de meio lado: o canto gira com ele.
    const teto = BOIA_DESLIZA + BOIA_LEVA + BOIA_GIRA * 0.75 * Math.SQRT2;
    expect(desvio).toBeGreaterThan(BOIA_DESLIZA);
    expect(desvio).toBeLessThanOrEqual(teto);
    expect(teto + BOIA_ERGUE).toBeLessThan(FOLGA_DINAMICA.beira);
  });

  it('as ondas: as mais novas, só as vivas, e o círculo cobre o alcance delas', () => {
    const muitas = Array.from({ length: 20 }, (_, i) => onda(i, -i, i * 0.1));
    const o = ondasDaBoia(muitas, 2, criarOndasBoia());
    expect(o.dados[0]).toBe(19);
    expect(o.dados[(MAX_ONDAS_BOIA - 1) * 4]).toBe(20 - MAX_ONDAS_BOIA);
    for (let k = 0; k < MAX_ONDAS_BOIA; k++) expect(Math.hypot(o.dados[k * 4] - o.caixa[0], o.dados[k * 4 + 1] - o.caixa[1]) + o.dados[k * 4 + 2]).toBeLessThan(o.caixa[2]);
    expect([...ondasDaBoia([onda(0, 0, -9), onda(0, 0, 5)], 2, o).caixa]).toEqual([0, 0, 0]);
    expect(o.dados.every((v) => v === 0)).toBe(true);
  });
});

describe('POÇA NO GRAMADO (DS10)', () => {
  const L = 12, A = 9, fixas = new Set([5]);
  const agua = { largura: L, altura: A, ehFixa: (i: number) => fixas.has(i), agua: new Float32Array(L * A) };
  const u = UNIFORMES_POCA_GRAMA;
  const { tufos, cartoes, flores } = materiaisDaGrama(criarSistemaGrama({}, superficieJson));
  const vs = compilar(cartoes).vertexShader;
  const g = new Glsl(trecho(vs, 'uniform sampler2D tPoca;', 'uniform float uVentoBase').split('\nuniform float')[0]);
  const sobra = (x: number, z: number): number => {
    const d = u.tPoca.value.image.data as Uint8Array;
    return g.por({ uPocaCaixa: u.uPocaCaixa.value.toArray(), tPoca: { em: (a: number, b: number) => [d[Math.min(A - 1, Math.floor(b * A)) * L + Math.min(L - 1, Math.floor(a * L))] / 255, 0, 0, 1] } })
      .funcao<number>('sobraNaPoca')([x, z]);
  };

  it('a grama encurta só onde há poça, no rio e no lago não, e volta quando seca; parada, a textura não sobe', () => {
    const prof = new Float32Array(L * A);
    prof[3 * L + 4] = 0.05; prof[3 * L + 5] = FUNDO_DA_POCA / 2; prof[5] = 0.5; prof[7] = 0.001;
    pintarPocaNaGrama(agua, [100, -20], prof, 1);
    expect(sobra(104.5, -16.5)).toBeCloseTo(ALTURA_NA_POCA, 5);
    expect(sobra(105.5, -16.5)).toBeGreaterThan(ALTURA_NA_POCA + 0.1);
    expect(sobra(105.5, -16.5)).toBeLessThan(0.9);
    for (const [x, z] of [[105.5, -19.5], [107.5, -19.5], [110.5, -13.5], [99, -16.5], [104.5, -21]]) expect(sobra(x, z)).toBe(1);
    const v = u.tPoca.value.version;
    pintarPocaNaGrama(agua, [100, -20], prof, 2);
    expect(u.tPoca.value.version).toBe(v);
    // Mesma versão, nada percorrido; versão nova, a poça que secou devolve a grama.
    prof[3 * L + 4] = 0;
    pintarPocaNaGrama(agua, [100, -20], prof, 2);
    expect(sobra(104.5, -16.5)).toBeCloseTo(ALTURA_NA_POCA, 5);
    pintarPocaNaGrama(agua, [100, -20], prof, 3);
    expect(sobra(104.5, -16.5)).toBe(1);
    pintarPocaNaGrama(agua, [100, -20], new Float32Array(L * A), 4);
    expect(u.uPocaCaixa.value.z).toBe(0);
  });

  it('desligada, ou com a profundidade de outra janela, a grama nem lê a textura', () => {
    pintarPocaNaGrama(agua, [0, 0], new Float32Array(L * A).fill(0.1), 1);
    expect(sobra(4.5, 3.5)).toBeLessThan(0.2);
    for (const [a, p] of [[null, L * A], [agua, 3]] as const) {
      pintarPocaNaGrama(agua, [0, 0], new Float32Array(L * A).fill(0.1), 1);
      expect(u.uPocaCaixa.value.z).toBeGreaterThan(0);
      pintarPocaNaGrama(a, [0, 0], new Float32Array(p).fill(0.1), 1);
      expect(u.uPocaCaixa.value.toArray()).toEqual([0, 0, 0, 0]);
      expect(sobra(4.5, 3.5)).toBe(1);
    }
  });

  it('a cerda, o cartão e a flor encurtam pela mesma conta', () => {
    for (const m of [tufos, cartoes, flores]) expect(compilar(m).vertexShader).toMatch(/\* sobraNaPoca\((gramaMundo\.xz|cartaoMundo\.xz|florMundo)\)/);
  });

  it('o botão acha as poças fundas no gramado, longe da borda da janela e fora da cratera', () => {
    const M = 40, a = { largura: M, altura: M, ehFixa: (i: number) => i === 20 * M + 21, agua: new Float32Array(M * M) }, grama = new Uint8Array(M * M).fill(1);
    expect(pocasNoGramado(a, grama, [100, -50])).toEqual([]);
    for (const [x, z] of [[21, 20], [25, 20], [22, 20], [2, 2], [30, 30]]) a.agua[z * M + x] = 0.1;
    grama[20 * M + 22] = 0;
    const perto = { x: 125.5, z: -29.5 }, longe = { x: 130.5, z: -19.5 };
    expect(pocasNoGramado(a, grama, [100, -50])).toEqual([perto, longe]);
    expect(pocasNoGramado(a, grama, [100, -50], (x) => x > 128)).toEqual([perto]);
    a.agua[20 * M + 25] = 0.01;
    expect(pocasNoGramado(a, grama, [100, -50])).toEqual([longe]);
  });
});
