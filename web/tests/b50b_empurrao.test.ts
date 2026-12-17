/**
 * B50b (operador, 2026-12-17, sobre a 0.1.143): "o efeito de vento empurra a
 * árvore de repente, mas ela volta em velocidade normal; faça ela ser
 * empurrada na mesma velocidade e ritmo que ela retorna hoje. E faça as
 * folhas reagirem antes do tronco".
 */
import { describe, expect, it } from 'vitest';
import {
  BATIDA_VAGAS, EMPURRAO_ARVORE, EMPURRAO_FOLHAS, GLSL_SOPRO, SOPRO_ARVORE_AMORTECE, SOPRO_ARVORE_ENTRADA,
  SOPRO_ARVORE_PERIODO, SOPRO_VELOCIDADE, SOPRO_VIDA_ARVORE, type Batida, baterArvore, batidaNaCopa,
  curvaDoEmpurrao, dadosDaBatida, dadosDoSopro, empurraoNaCopa, passoDasBatidas, respostaDaMola, soproNaCopa,
} from '../src/sim/sopro';
import {
  DOBRA_RAJADA_ATRASO, DOBRA_RAJADA_AVANCO, DOBRA_RAJADA_ENTRADA, GLSL_DOBRA_ARVORE, UNIFORME_RAJADAS_ARVORE,
  dobraDaArvore, dobraNoPonto, pontaDaDobra,
} from '../src/sim/dobra_arvore';
import { GLSL_PENDULO_CORPO } from '../src/sim/pendulo';
import { RAJADAS_MAX, rajadaEm } from '../src/sim/vento_porte';
import { Vento } from '../src/sim/vento';
import { RAJADA_TESTE } from '../src/testes_versao';
import ventoJson from '../src/data/vento.json';

const QUADRO = 1 / 60;

/** Do início (primeiro ≥ 2 % do pico) ao pico, e do pico ao primeiro zero (a volta). */
function tempos(v: number[]): { sobe: number; volta: number; pico: number; iPico: number; inicio: number } {
  const pico = Math.max(...v);
  const iPico = v.indexOf(pico);
  const inicio = v.findIndex((x) => x >= 0.02 * pico);
  let zero = iPico;
  while (zero < v.length && v[zero] > 0) zero++;
  return { sobe: (iPico - inicio) * QUADRO, volta: (zero - iPico) * QUADRO, pico, iPico, inicio };
}

function serie(f: (t: number) => number, fim = 6): number[] {
  const v: number[] = [];
  for (let t = 0; t < fim; t += QUADRO) v.push(f(t));
  return v;
}

describe('B50b — a curva do empurrão: sobe no ritmo da volta', () => {
  it('onde estava o degrau: a mola de hoje subia ~2× mais rápido do que voltava', () => {
    const mola = tempos(serie((t) => respostaDaMola(t, SOPRO_ARVORE_PERIODO, SOPRO_ARVORE_AMORTECE, SOPRO_ARVORE_ENTRADA)));
    expect(mola.sobe / mola.volta).toBeLessThan(0.6);
    // A volta de hoje (do pico ao zero) é a que a curva nova guarda.
    expect(EMPURRAO_ARVORE.volta).toBeCloseTo(mola.volta, 1);
  });

  it('sem salto no início: parte de zero, parada, e nenhum quadro anda mais que na volta', () => {
    for (const [e, ini] of [[EMPURRAO_ARVORE, EMPURRAO_ARVORE.atraso], [EMPURRAO_ARVORE, 0], [EMPURRAO_FOLHAS, 0]] as const) {
      const v = serie((t) => curvaDoEmpurrao(t, e, ini));
      expect(curvaDoEmpurrao(0, e, ini)).toBe(0);
      expect(curvaDoEmpurrao(-1, e, ini)).toBe(0);
      const i0 = Math.ceil(ini / QUADRO);
      // O primeiro quadro que anda quase não anda (meia onda: sai parada).
      expect(v[i0 + 1]).toBeLessThan(0.01);
      const tp = tempos(v);
      let passoSobe = 0, passoVolta = 0;
      for (let i = 1; i < v.length; i++) {
        const p = Math.abs(v[i] - v[i - 1]);
        if (i <= tp.iPico) passoSobe = Math.max(passoSobe, p);
        else passoVolta = Math.max(passoVolta, p);
      }
      // A velocidade média da subida é a da volta; a máxima (meia onda) fica até ~1,25× a da volta.
      expect(passoSobe).toBeLessThanOrEqual(passoVolta * 1.25);
      // O pico é 1 e a volta é a de hoje (com o balanço do outro lado).
      expect(tp.pico).toBeGreaterThan(0.999);
      expect(Math.min(...v)).toBeLessThan(0);
    }
  });

  it('a subida do tronco dura a volta; a das pontas, nunca menos (chegam juntas ao pico)', () => {
    const tronco = tempos(serie((t) => curvaDoEmpurrao(t, EMPURRAO_ARVORE, EMPURRAO_ARVORE.atraso)));
    const pontas = tempos(serie((t) => curvaDoEmpurrao(t, EMPURRAO_ARVORE, 0)));
    expect(tronco.sobe / tronco.volta).toBeGreaterThan(0.85);
    expect(tronco.sobe / tronco.volta).toBeLessThan(1.15);
    expect(pontas.sobe).toBeGreaterThanOrEqual(tronco.sobe);
    expect(pontas.sobe / pontas.volta).toBeLessThan(1.5);
    expect(Math.abs(pontas.iPico - tronco.iPico)).toBeLessThanOrEqual(1);
    expect(pontas.volta).toBeCloseTo(tronco.volta, 1);
    const folhas = tempos(serie((t) => curvaDoEmpurrao(t, EMPURRAO_FOLHAS, 0)));
    expect(folhas.sobe / folhas.volta).toBeGreaterThan(0.85);
    expect(folhas.sobe / folhas.volta).toBeLessThan(1.15);
  });
});

const A = { x: 10, y: 10 };
const B = { x: 13, y: 10 };
function sopro(idade: number): Float32Array {
  const d = new Float32Array(8);
  dadosDoSopro(d, A, B, idade, 2.2);
  return d;
}

describe('B50b — sopro do bote e do pulo, e a batida: as pontas antes do tronco', () => {
  it('no sopro, a ponta sai antes do tronco, chegam juntos ao pico e voltam juntos', () => {
    for (const r of [1, 2.5, 4]) {
      const tronco = serie((t) => soproNaCopa(sopro(t), 11.5, 10 + r, 0).z, SOPRO_VIDA_ARVORE);
      const ponta = serie((t) => soproNaCopa(sopro(t), 11.5, 10 + r, 1).z, SOPRO_VIDA_ARVORE);
      const tt = tempos(tronco);
      const tp = tempos(ponta);
      expect(tp.inicio, `r ${r}`).toBeLessThan(tt.inicio - 0.15 / QUADRO);
      // Começa na chegada da crista, sem salto.
      const chegada = Math.floor((r / SOPRO_VELOCIDADE) / QUADRO);
      expect(Math.abs(ponta[chegada])).toBeLessThan(0.01 * tp.pico);
      // A subida do tronco ≈ a volta dele.
      expect(tt.sobe / tt.volta, `r ${r}`).toBeGreaterThan(0.8);
      expect(tt.sobe / tt.volta, `r ${r}`).toBeLessThan(1.2);
      // Depois do pico, os dois andam juntos (as folhas já assentaram).
      const k = tt.iPico + Math.round(0.6 / QUADRO);
      expect(Math.abs(ponta[k] - tronco[k])).toBeLessThan(0.1 * tt.pico);
      // Termina parado, sem cortar no fim da vida.
      expect(Math.abs(tronco[tronco.length - 1])).toBeLessThan(1e-6);
      expect(Math.abs(tronco[Math.floor((SOPRO_VIDA_ARVORE - 0.05) / QUADRO)])).toBeLessThan(0.02 * tt.pico + 1e-6);
    }
  });

  it('na batida (esbarrão), o mesmo: ritmo da volta e a ponta primeiro', () => {
    const lista: Batida[] = baterArvore([], { x: 0, z: 0 }, { x: 1, z: 0 });
    const d = new Float32Array(8 * BATIDA_VAGAS);
    const tronco: number[] = [];
    const ponta: number[] = [];
    for (let i = 0; i < 6 / QUADRO; i++) {
      passoDasBatidas(lista, QUADRO);
      dadosDaBatida(d, lista);
      tronco.push(batidaNaCopa(d, 1, 0, 0).x);
      ponta.push(batidaNaCopa(d, 1, 0, 1).x);
    }
    const tt = tempos(tronco);
    const tp = tempos(ponta);
    expect(tp.inicio).toBeLessThan(tt.inicio - 0.15 / QUADRO);
    expect(tt.sobe / tt.volta).toBeGreaterThan(0.8);
    expect(tt.sobe / tt.volta).toBeLessThan(1.2);
    expect(tronco[0]).toBe(0);
    expect(ponta[1]).toBeLessThan(0.01 * tp.pico);
  });

  it('o sopro e a batida somam como no shader', () => {
    const lista = baterArvore([], { x: 11.5, z: 10 }, { x: 11.5, z: 12 });
    passoDasBatidas(lista, 0.6);
    const b = new Float32Array(8 * BATIDA_VAGAS);
    dadosDaBatida(b, lista);
    const e = empurraoNaCopa(sopro(1.2), b, 11.5, 12);
    const so = soproNaCopa(sopro(1.2), 11.5, 12, 0);
    const ba = batidaNaCopa(b, 11.5, 12, 0);
    expect(e.tronco.z).toBeCloseTo(so.z + ba.z, 6);
  });
});

describe('B50b — a dobra: o peso das pontas e o avanço', () => {
  it('o peso das pontas é 0 no pé e cresce para cima e para fora', () => {
    expect(pontaDaDobra(0, 0)).toBe(0);
    expect(pontaDaDobra(2, 0)).toBeLessThan(pontaDaDobra(6, 0));
    expect(pontaDaDobra(6, 0)).toBeLessThan(pontaDaDobra(6, 2.5));
    expect(pontaDaDobra(8, 2.5)).toBe(1);
    expect(pontaDaDobra(Number.NaN, -1)).toBe(0);
  });

  it('a folha (ponta da copa) se move antes do tronco: série do sopro pela dobra inteira', () => {
    const dir = { x: 0, z: 1 };
    const folha: number[] = [];
    const tronco: number[] = [];
    for (let t = 0; t < SOPRO_VIDA_ARVORE; t += QUADRO) {
      const e = empurraoNaCopa(sopro(t), null, 11.5, 12);
      const a = dobraDaArvore({
        fundo: 0, rajada: 0, onda: 0.75, brisa: 0, sopro: e.tronco, soproPontas: e.pontas,
        dir, tempo: 0, x: 11.5, z: 12, rigidez: 1,
      });
      // Sem a vibração das pontas (calma 0): só o empurrão.
      a.s = 0; a.c = 0;
      folha.push(dobraNoPonto(a, 7, 2.5, dir).z / (7 / 5) ** 2);
      tronco.push(dobraNoPonto(a, 2.5, 0.2, dir).z / (2.5 / 5) ** 2);
    }
    const f = tempos(folha);
    const t = tempos(tronco);
    // A 25 % do próprio pico: a folha chega ≥ 0,1 s antes (o tronco mistura ~30 % das pontas).
    const a25 = (v: number[], p: number): number => v.findIndex((x) => x >= 0.25 * p);
    expect(a25(folha, f.pico)).toBeLessThan(a25(tronco, t.pico) - 0.1 / QUADRO);
    // A 30 % da subida, a folha já foi mais longe (relativo ao pico dela) que o tronco.
    const k = t.inicio + Math.round(0.3 * t.sobe / QUADRO);
    expect(folha[k] / f.pico).toBeGreaterThan(tronco[k] / t.pico + 0.1);
  });

  it('na rajada, as pontas ouvem mais contra o vento só na subida (o maior dos dois)', () => {
    const dir = { x: 1, z: 0 };
    const base = { fundo: 0.3, onda: 1, brisa: 0, sopro: { x: 0, z: 0 }, dir, tempo: 0, x: 0, z: 0, rigidez: 1 };
    const sobe = dobraDaArvore({ ...base, rajada: 0.3, rajadaPontas: 0.9 });
    expect(sobe.ax!).toBeGreaterThan(0);
    const desce = dobraDaArvore({ ...base, rajada: 0.9, rajadaPontas: 0.3 });
    expect(desce.ax).toBe(0);
    // O tronco não muda com o avanço; a ponta anda a mais.
    expect(sobe.dx).toBe(dobraDaArvore({ ...base, rajada: 0.3 }).dx);
    expect(dobraNoPonto(sobe, 7, 2.5, dir).x).toBeGreaterThan(dobraNoPonto({ ...sobe, ax: 0 }, 7, 2.5, dir).x);
  });
});

describe('B50b — a rajada (RAJADA FORTE AGORA e a série) não nasce empurrando a árvore', () => {
  /** A rajada num ponto `k` u à frente de onde a banda nasce, pelas vagas da grama e pelas das árvores. */
  function rajadas(k: number): { grama: number[]; arvore: number[] } {
    const v = new Vento({ ...ventoJson, rajada: { ...ventoJson.rajada, forca: 0 } });
    const aqui = { x: 0, y: 0 };
    const d = v.uniformizar(aqui).direcao;
    v.criarFrente({ x: aqui.x, y: aqui.y }, RAJADA_TESTE.forca, RAJADA_TESTE.entrada);
    const p = { x: aqui.x + d.x * k, z: aqui.y + d.y * k };
    const g = new Float32Array(RAJADAS_MAX * 4);
    const grama: number[] = [];
    const arvore: number[] = [];
    for (let t = 0; t < 14; t += QUADRO) {
      v.bandasDeRajada(g, RAJADAS_MAX, aqui, 1);
      grama.push(rajadaEm(g, p.x, p.z));
      v.bandasDeRajada(UNIFORME_RAJADAS_ARVORE.value, RAJADAS_MAX, aqui, 1, DOBRA_RAJADA_ENTRADA);
      arvore.push(rajadaEm(UNIFORME_RAJADAS_ARVORE.value, p.x, p.z));
      v.avancar(QUADRO);
    }
    return { grama, arvore };
  }

  /** Do primeiro ≥ 10 % do pico ao pico, e do pico de volta a 10 %. */
  function subidaVolta(v: number[]): { sobe: number; volta: number } {
    const pico = Math.max(...v);
    const i = v.indexOf(pico);
    const ini = v.findIndex((x) => x >= 0.1 * pico);
    let fim = i;
    while (fim < v.length - 1 && v[fim] > 0.1 * pico) fim++;
    return { sobe: (i - ini) * QUADRO, volta: (fim - i) * QUADRO };
  }

  it('onde estava o degrau: perto da linha de partida a grama sobe em < ½ da volta; a árvore, no ritmo da volta', () => {
    // Medido (60 Hz): grama 0,7 s de subida e 3–4 s de volta; árvore 1,9–2,7 s e 2,9–3,4 s.
    for (const k of [0, 3, 9]) {
      const { grama, arvore } = rajadas(k);
      const g = subidaVolta(grama);
      const a = subidaVolta(arvore);
      if (k < 9) expect(g.sobe / g.volta, `k ${k}`).toBeLessThan(0.35);
      if (k < 9) expect(a.sobe, `k ${k}`).toBeGreaterThan(2 * g.sobe);
      expect(a.sobe / a.volta, `k ${k}`).toBeGreaterThan(0.6);
      // E sem degrau no primeiro quadro.
      expect(arvore[1], `k ${k}`).toBeLessThan(0.01 * Math.max(...arvore));
    }
  });

  it('longe da partida (a banda já inteira) a árvore sente a mesma rajada de antes', () => {
    const { grama, arvore } = rajadas(30);
    const pg = Math.max(...grama);
    expect(Math.max(...arvore)).toBeGreaterThan(0.9 * pg);
  });

  it('o shader: vagas próprias das árvores, o avanço das pontas e a curva com os mesmos números', () => {
    expect(UNIFORME_RAJADAS_ARVORE.value.length).toBe(RAJADAS_MAX * 4);
    expect(GLSL_DOBRA_ARVORE).toContain(`uniform vec4 uRajadasArvore[${RAJADAS_MAX}];`);
    expect(GLSL_DOBRA_ARVORE).toContain(`dDir * ${(DOBRA_RAJADA_ATRASO + DOBRA_RAJADA_AVANCO).toFixed(4)}`);
    expect(GLSL_DOBRA_ARVORE).toContain('dobraAvanco = ');
    expect(GLSL_DOBRA_ARVORE).toContain('(dArv.xy + dobraAvanco * dPk)');
    expect(GLSL_DOBRA_ARVORE.split('vec4 dobraDaArvoreK(')[1]).not.toContain('rajadaEm(');
    expect(GLSL_SOPRO).toContain('vec4 soproCopa(vec2 p)');
    expect(GLSL_SOPRO).toContain((EMPURRAO_ARVORE.atraso + EMPURRAO_ARVORE.volta).toFixed(4));
    expect(GLSL_SOPRO).toContain(EMPURRAO_FOLHAS.volta.toFixed(4));
    // As cortinas do salgueiro: a rajada das árvores.
    expect(GLSL_PENDULO_CORPO).toContain('rajadaArvoreEm(pendBase.xz)');
  });
});
