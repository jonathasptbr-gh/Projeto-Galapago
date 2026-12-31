import { describe, expect, it, vi } from 'vitest';
import { AnelDoPulo } from '../src/sim/anel_pulo';
import { MODO_PECA, SoltasNoVento, lugarDaPeca, tintaDaPeca, type LugarDaPeca } from '../src/sim/ar_vento';
import { folhagemDaMalha } from '../src/sim/folhas_especie';
import { quandoCai } from '../src/sim/mapa/folhas_chao';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { atlasDasFolhas, MEDIA_DO_ATLAS } from '../src/sim/folha_cartao';
import { ESTILO_PADRAO } from '../src/estilo';
import { PASSO_ESTILO, cobertoDeFios, coberturaDosFios, estiloCampo, estiloQuente, gradeDosFios, quenteNaGrade } from '../src/sim/grama_estilo';
import { ArVentoView } from '../src/ar_vento_view';
import { GRAMADO } from './apoio/chao_do_vento';
import * as THREE from 'three';
import dados from '../../dados/vento_visivel.json';

const ESTILO = ESTILO_PADRAO.chao;
const lugar = (o: Partial<LugarDaPeca> = {}): LugarDaPeca => ({ quente: 0.3, campo: 0.6, umidade: 0, caiu: 0, ...o });
const CARVALHO = folhagemDaMalha('Folhas_Carvalho_0');
const copa = { x: 0, z: 0, raio: 3, topo: 6, chao: 0, porte: 1.2, folhagem: CARVALHO.indice };
/** As soltas com uma copa lida em volta da origem. */
function comCopa(): SoltasNoVento {
  const s = new SoltasNoVento([[], [], [], []], 1);
  const calmo = { base: 0.3, bandas: new Float32Array(16), dirX: 1, dirZ: 0, sopro: new Float32Array(8) };
  s.atualizar({ dt: 1 / 30, foco: { x: 0, y: 0, z: 0 }, vento: calmo, intensidade: 0, posicaoEstacao: 2, copas: [copa], lugar: () => lugar() }, () => null, () => 0);
  return s;
}

describe('o que o vento do pulo levanta tem a cor do lugar', () => {
  it.each([42, 777, 1234])('semente %i: a mancha da peça é a do fio de grama carregado ali, e muda de lugar para lugar', (semente) => {
    const lote = gramaDosChunks([[0, 0], [3, -2]], semente, undefined, undefined, ESTILO);
    const vistas: number[] = [], erros: number[] = [];
    for (const { lote: l } of lote) {
      const m = l.matrizesCartoes, e = l.estiloCartoes!;
      expect(l.cartoes).toBeGreaterThan(0);
      for (let i = 0; i < l.cartoes; i += 97) {
        const x = m[i * 16 + 12], z = m[i * 16 + 14], x0 = Math.floor(x / 16) * 16, z0 = Math.floor(z / 16) * 16;
        const q = lugarDaPeca(x, z, ESTILO, 0, 0, quenteNaGrade(gradeDosFios(l, x0, z0, 16), x0, z0, 16, x, z)).quente;
        // O fio é o da célula de 1 u: a mancha muda pouco dentro dela.
        expect(Math.abs(q - e[i * PASSO_ESTILO])).toBeLessThan(0.6);
        erros.push(Math.abs(q - e[i * PASSO_ESTILO]));
        vistas.push(q);
      }
    }
    expect(Math.max(...vistas) - Math.min(...vistas)).toBeGreaterThan(0.5);
    expect(erros.reduce((a, b) => a + b, 0) / erros.length).toBeLessThan(0.1);
  });

  it('sem fio por perto vale a mancha do campo, sem consultar o mundo', () => {
    expect(lugarDaPeca(31, -12, ESTILO, 0, 0).quente).toBe(estiloQuente(31, -12, ESTILO));
    expect(lugarDaPeca(31, -12, ESTILO, 0, 0, 0.2).campo).toBe(estiloCampo(31, -12));
    // A tinta leva os dois sem um mexer no outro, como o shader os separa.
    for (const campo of [0, 0.4, 1]) for (const brilho of [0, 0.3, 1.1]) {
      const b = Math.fround(tintaDaPeca(campo, brilho));
      expect(Math.floor(b) / 100).toBeCloseTo(brilho, 5);
      expect((b % 1) / 0.99).toBeCloseTo(campo, 4);
    }
    const grade = gradeDosFios(gramaDosChunks([[0, 0]], 42, undefined, undefined, ESTILO)[0].lote, 0, 0, 16);
    expect(quenteNaGrade(grade, 0, 0, 16, 5000, 5000)).toBeUndefined();
  });

  it('o chão à mostra é onde o lote não tem fios: nem o gramado tem buraco, nem um fio da franja o cobre', () => {
    for (const semente of [42, 777, 1234]) {
      const { lote } = gramaDosChunks([[0, 0]], semente, undefined, undefined, ESTILO)[0], cobre = coberturaDosFios(lote, 0, 0, 16), grade = gradeDosFios(lote, 0, 0, 16);
      let cheias = 0, furos = 0;
      for (let z = 0.25; z < 16; z += 0.5) for (let x = 0.25; x < 16; x += 0.5) {
        const la = cobertoDeFios(cobre, 0, 0, 16, x, z), viz = [-1, 0, 1].every((a) => [-1, 0, 1].every((b) => !Number.isNaN(grade[Math.floor(z + b) * 16 + Math.floor(x + a)] ?? Number.NaN)));
        if (viz) { cheias++; if (!la) furos++; }
      }
      expect(cheias).toBeGreaterThan(200);
      expect(furos / cheias).toBeLessThan(0.03);
    }
    const m = new Float32Array(48);
    for (const [i, x] of [3.1, 3.2, 7.1].entries()) { m[i * 16 + 12] = x; m[i * 16 + 14] = 5.1; }
    const g = coberturaDosFios({ matrizesCartoes: m, matrizesTufos: new Float32Array(0) } as never, 0, 0, 16);
    expect([3.4, 3.6, 7.1].map((x) => cobertoDeFios(g, 0, 0, 16, x, 5.4))).toEqual([true, false, false]);
    /** Um lote com dois fios em cada meia unidade da lista: a meia unidade `q` está coberta? */
    const coberta = (q: readonly number[], ...tufos: readonly (readonly number[])[]): boolean => {
      const l = new Float32Array(tufos.length * 32);
      for (const [i, [cx, cz]] of tufos.entries()) for (let k = 0; k < 2; k++) { l[i * 32 + k * 16 + 12] = cx / 2 + 0.1 + k * 0.1; l[i * 32 + k * 16 + 14] = cz / 2 + 0.1; }
      return cobertoDeFios(coberturaDosFios({ matrizesCartoes: l, matrizesTufos: new Float32Array(0) } as never, 0, 0, 16), 0, 0, 16, q[0] / 2 + 0.25, q[1] / 2 + 0.25);
    };
    // O vão de até duas meias unidades entre fios é gramado, em qualquer rumo; o de três já é chão.
    for (const [dx, dz] of [[1, 0], [0, 1], [1, 1], [1, -1]]) for (const [longe, sim] of [[3, true], [4, false]] as const) {
      expect(coberta([10 + dx, 10 + dz], [10, 10], [10 + longe * dx, 10 + longe * dz])).toBe(sim);
    }
    // Na divisa, o vão fecha com os fios de um lado só; sem fios perto, a beira e o canto seguem nus.
    for (const [q, perto, longe] of [[[0, 10], [2, 10], [3, 10]], [[31, 10], [29, 10], [28, 10]], [[10, 0], [10, 2], [10, 3]], [[10, 31], [10, 29], [10, 28]]]) {
      expect(coberta(q, perto)).toBe(true);
      expect(coberta(q, longe)).toBe(false);
    }
    expect(coberta([0, 0], [10, 10])).toBe(false);
  });

  it('o desenho copia da grama a cor da estação e leva a luz do chão', () => {
    const vista = new ArVentoView(new THREE.Scene(), []);
    const u = vista.pontos.material.uniforms, grama: Record<string, THREE.IUniform> = {};
    for (const n of Object.keys(u)) if (n.startsWith('uGrama') || n.startsWith('uChao')) grama[n] = { value: u[n].value instanceof THREE.Vector3 ? new THREE.Vector3(0.1, 0.2, 0.3) : 0.7 };
    // Só com peça no ar o desenho sobe os uniformes dos pontos.
    const chao = () => GRAMADO;
    for (let i = 0; i < 60; i++) vista.anel.atualizar({ dt: 1 / 60, sopro: [-1, 0, 1, 0, i / 60, 2.2, 5.5, 0], peca: () => ({ modo: MODO_PECA.capim, umido: 0, cor: [0, 0.5, 0] }) }, chao, () => 0);
    vista.atualizar(new THREE.Vector3(), 400, 800, 1, new THREE.Color(1, 1, 1), { grama, luz: new THREE.Color(0.2, 0.3, 0.4) });
    expect((u.uGramaA.value as THREE.Vector3).toArray()).toEqual([0.1, 0.2, 0.3]);
    expect(u.uGramaMolhado.value).toBe(0.7);
    expect((u.uLuzChao.value as THREE.Color).toArray()).toEqual([0.2, 0.3, 0.4]);
  });

  it('a lâmina e a folha verde levam a mancha do lugar; o shader da grama as pinta', () => {
    const s = comCopa();
    expect(s.pecaDoRolo(20, 0, 0.3, lugar({ quente: -1.4 }))).toEqual({ modo: MODO_PECA.capim, umido: 0, cor: [-1.4, 0.3, expect.any(Number)] });
    // Na primavera e no verão nenhuma folha caiu: a da copa sai da cor da grama.
    expect(s.pecaDoRolo(0, 0, 0.3, lugar({ quente: 0.9 }))).toEqual({ modo: MODO_PECA.folhaDoCapim, umido: 0, cor: [0.9, 0.3, expect.any(Number)] });
    // Na tinta, a mancha do campo dali e um brilho sorteado: um pouco mais clara que o gramado, para se ver sobre ele.
    const [de, ate] = dados.anel_pulo.pecas.brilho, brilhos: number[] = [];
    for (let k = 0; k < 40; k++) {
      const campo = (k % 5) / 4, tinta = s.pecaDoRolo(20, 0, k / 40, lugar({ campo })).cor[2];
      expect(tinta - Math.floor(tinta)).toBeCloseTo(0.99 * campo, 6);
      brilhos.push(Math.floor(tinta) / 100);
    }
    expect(Math.min(...brilhos)).toBeGreaterThanOrEqual(de - 0.005);
    expect(Math.max(...brilhos)).toBeLessThanOrEqual(ate + 0.005);
    expect(Math.max(...brilhos) - Math.min(...brilhos)).toBeGreaterThan(0.6 * (ate - de));
  });

  it('com a folha da espécie já no chão, a folha é a seca dela, entre as duas cores', () => {
    const s = comCopa(), caiu = quandoCai(CARVALHO, 0.5);
    for (const sorteio of [0.05, 0.3, 0.7, 0.95]) {
      const p = s.pecaDoRolo(0, 0, sorteio, lugar({ caiu, umidade: 0.6 }));
      expect([p.modo, p.umido]).toEqual([MODO_PECA.folhaSeca, 0.6]);
      const tom = 0.72 + 0.5 * ((sorteio * 13) % 1), [a, b = a] = CARVALHO.seca;
      for (let k = 0; k < 3; k++) {
        expect(p.cor[k]).toBeGreaterThanOrEqual(Math.min(a[k], b[k]) * tom - 1e-6);
        expect(p.cor[k]).toBeLessThanOrEqual(Math.max(a[k], b[k]) * tom + 1e-6);
      }
    }
    // Antes da queda dela, e fora da copa em qualquer data, é a grama.
    expect(s.pecaDoRolo(0, 0, 0.3, lugar({ caiu: quandoCai(CARVALHO, 0.05) })).modo).toBe(MODO_PECA.folhaDoCapim);
    expect(s.pecaDoRolo(20, 0, 0.3, lugar({ caiu })).modo).toBe(MODO_PECA.capim);
  });

  it('o anel leva o modo e a umidade até o buffer do desenho', () => {
    const anel = new AnelDoPulo();
    const chao = () => GRAMADO;
    for (let i = 0; i < 60; i++) {
      anel.atualizar({ dt: 1 / 60, sopro: [-1, 0, 1, 0, i / 60, 2.2, 5.5, 0], peca: () => ({ modo: MODO_PECA.folhaSeca, umido: 0.5, cor: [0.1, 0.2, 0.3] }) }, chao, () => 0);
    }
    const pos = new Float32Array(900), cor = new Float32Array(1200), forma = new Float32Array(900);
    const n = anel.preencherPecas({ x: 0, y: 0, z: 0 }, pos, cor, forma);
    expect(n).toBeGreaterThan(10);
    for (let i = 0; i < n; i++) expect(forma[i * 3 + 2]).toBeCloseTo(MODO_PECA.folhaSeca + 0.2, 5);
  });

  it('a umidade que chega à peça é a do ponto dela, lida uma vez só, numa amostra que se repete como a do jogo', () => {
    const umida = (x: number, z: number): number => Math.round((0.25 + 0.2 * Math.sin(x * 1.3 + z * 0.7)) * 1000) / 1000;
    const amostra = { ...GRAMADO };
    let leituras = 0;
    const chao = (x: number, z: number) => { leituras++; amostra.umidade = umida(x, z); return amostra; };
    const pedidas: number[] = [], certas: number[] = [];
    const anel = new AnelDoPulo();
    for (let i = 0; i < 60; i++) {
      anel.atualizar({ dt: 1 / 60, sopro: [-1, 0, 1, 0, i / 60, 2.2, 5.5, 0], peca: (x, z, _s, umidade) => {
        pedidas.push(umidade);
        certas.push(umida(x, z));
        return { modo: MODO_PECA.capim, umido: umidade, cor: [0, 0, 0] };
      } }, chao, () => 0);
    }
    expect(pedidas.length).toBeGreaterThan(10);
    expect(new Set(pedidas).size).toBeGreaterThan(5);
    expect(pedidas).toEqual(certas);
    expect(leituras).toBe(pedidas.length);
    // Fora da janela do mapa não há chão, e nenhuma peça sai.
    const fora = new AnelDoPulo(), peca = vi.fn(() => ({ modo: MODO_PECA.capim, umido: 0, cor: [0, 0, 0] }));
    for (let i = 0; i < 60; i++) fora.atualizar({ dt: 1 / 60, sopro: [-1, 0, 1, 0, i / 60, 2.2, 5.5, 0], peca }, () => null, () => 0);
    expect(peca).not.toHaveBeenCalled();
    expect(fora.pecas).toBe(0);
  });

  it('o desenho pinta pela conta da grama e pela da folha do chão, na luz do chão', () => {
    const m = new ArVentoView(new THREE.Scene(), []).pontos.material;
    for (const conta of ['corMediaDaGrama(cor.r', 'corDoCampo(fract(cor.b) / 0.99)', '(1.0 + floor(cor.b) * 0.01)', 'corFolhaNoChao(cor.rgb', 'uLuzChao']) expect(m.vertexShader).toContain(conta);
  });

  it('as médias do atlas são as dele', () => {
    const a = atlasDasFolhas();
    let claro = 0, veio = 0, n = 0;
    for (let i = 0; i < a.dados.length; i += 4) if (a.dados[i + 3] >= 0.42 * 255) { claro += a.dados[i]; veio += a.dados[i + 1]; n++; }
    expect(claro / n / 255).toBeCloseTo(MEDIA_DO_ATLAS.claro, 2);
    expect(veio / n / 255).toBeCloseTo(MEDIA_DO_ATLAS.veio, 2);
  });
});
