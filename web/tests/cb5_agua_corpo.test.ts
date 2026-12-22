/**
 * CB5 — o corpo na água: o leito íngreme não barra quem nada, o bote dado na
 * lâmina pousa na lâmina, o porte da fase decide onde ela perde o pé, o rastro
 * não depende da taxa da tela e a troca de apoio não a faz saltar de altura.
 */
import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { Corpo, type Defs } from '../src/sim/corpo';
import { FATOR_NADO, PROF_NADO, alturaNaAgua, fatorVau, fundoDoFio } from '../src/sim/agua';
import { avancarRastroAgua, criarRastroAgua, tempoDoPasso } from '../src/sim/agua_fluidez';
import { AlturaDoCorpo } from '../src/sim/altura_corpo';
import { SELO_RELEVO, aplicarEdicoes } from '../src/sim/mapa/edicao_relevo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { SUPERFICIE, type Terrenos } from '../src/sim/mundo';
import { patasNoChao } from '../src/sim/pegadas';
import { aguaSobreSelo, campoAguaDaJanela, mundoDaJanela } from '../src/mundo_chunks';
import { chuva } from './apoio/agua';

const PX = 32;
/** Duas crateras no mesmo ponto de água de cada semente, com o mundo que o corpo usa ligado à água da grade. */
function cenasDeCratera(semente: number, quantas: number) {
  const cenas = [];
  for (const [ox, oz] of [[-160, -80], [160, 0], [128, 48]]) {
    const vazia = campoAguaDaJanela(gerarJanela(ox, oz, semente), aguaJson);
    let n = 0;
    for (let j = 10; j < 70 && n < quantas; j += 7) for (let i = 10; i < 70 && n < quantas; i += 5) {
      if (vazia.agua[j * 80 + i] < 0.15) continue;
      n++;
      const m = gerarJanela(ox, oz, semente), g = campoAguaDaJanela(m, aguaJson);
      const selo = { x: ox + i + 0.5, z: oz + j + 0.5, ...SELO_RELEVO.cratera };
      aplicarEdicoes(m.relevo!, [selo, selo]);
      aguaSobreSelo(g, m, selo);
      chuva(g, 0, 40);
      const mundo = mundoDaJanela(m, terrenosJson as unknown as Terrenos, { arvores: [], pois: [] } as never);
      mundo.agua = {
        lamina: (p) => {
          const c = { x: Math.floor(p.x / PX), y: Math.floor(p.y / PX) };
          const k = g.dentro(c) ? g.indice(c) : -1;
          return k >= 0 && g.agua[k] > 0.01 ? g.chao[k] + g.agua[k] : null;
        },
        profNado: () => PROF_NADO,
      };
      cenas.push({ mundo, centro: { x: (i + 0.5) * PX, y: (j + 0.5) * PX } });
    }
  }
  return cenas;
}
const rumos = Array.from({ length: 16 }, (_, k) => ({ x: Math.cos((k * Math.PI) / 8), y: Math.sin((k * Math.PI) / 8) }));

describe('CB5 — nadando, vale a superfície', () => {
  it.each([5, 7, 99])('semente %i: o leito íngreme não barra nem freia onde a água a sustenta', (s) => {
    let ingremes = 0;
    for (const { mundo, centro } of cenasDeCratera(s, 3)) {
      for (const d of rumos) for (let r = 0; r < 5; r += 0.125) {
        const p = { x: centro.x + d.x * r * PX, y: centro.y + d.y * r * PX };
        const l = mundo.agua!.lamina(p);
        if (l === null || l - mundo.alturaEm(p) < PROF_NADO || mundo.inclinacaoNo(p) <= 45) continue;
        ingremes++;
        expect(mundo.falesiaEm(p)).toBe(false);
        expect(mundo.fatorInclinacao(p)).toBe(1);
        expect(mundo.passoIngreme(centro, p, SUPERFICIE)).toBe(false);
      }
    }
    expect(ingremes).toBeGreaterThan(20);
  });

  it.each([5, 7, 99])('semente %i: o bote dado nadando pousa onde caiu, sem ser puxado de volta', (s) => {
    let botes = 0;
    for (const { mundo, centro } of cenasDeCratera(s, 2)) {
      const saida = mundo.apoioEm(centro);
      for (const d of rumos.filter((_, k) => k % 2 === 0)) {
        const corpo = new Corpo(acoesJson as unknown as Defs);
        corpo.pos = { ...centro };
        corpo.olhar = { ...d };
        corpo._autoEspera = 1e9;
        corpo.comandar({ acao: 'pular' }, mundo, []);
        let longe = 0, voou = false;
        for (let k = 0; k < 90; k++) {
          corpo.passo(1 / 60, mundo, []);
          corpo._autoEspera = 1e9;
          voou ||= corpo.noAr();
          longe = Math.max(longe, Math.hypot(corpo.pos.x - centro.x, corpo.pos.y - centro.y));
          if (voou && !corpo.noAr()) break;
        }
        expect(voou).toBe(true);
        const fim = Math.hypot(corpo.pos.x - centro.x, corpo.pos.y - centro.y);
        // Só o degrau de verdade acima da lâmina (barranco) ainda a recusa.
        const alvo = { x: centro.x + d.x * longe, y: centro.y + d.y * longe };
        if (mundo.falesiaEm(alvo) || mundo.apoioEm(alvo) - saida > 0.8) continue;
        botes++;
        expect(longe - fim).toBeLessThan(0.05 * PX);
      }
    }
    expect(botes).toBeGreaterThan(20);
  });

  it('em seco e sem água ligada, a regra do relevo é a de sempre', () => {
    const { mundo, centro } = cenasDeCratera(5, 1)[0];
    mundo.agua = { lamina: () => null, profNado: () => PROF_NADO };
    let falesias = 0;
    for (const d of rumos) for (let r = 0; r < 5; r += 0.25) {
      const p = { x: centro.x + d.x * r * PX, y: centro.y + d.y * r * PX };
      if (mundo.inclinacaoNo(p) > 45.001) { falesias++; expect(mundo.falesiaEm(p)).toBe(true); }
      expect(mundo.apoioEm(p)).toBe(mundo.alturaEm(p));
    }
    expect(falesias).toBeGreaterThan(0);
  });
});

describe('CB5 — o porte decide onde ela perde o pé', () => {
  it('a bola de pelo nunca fica inteira debaixo da lâmina', () => {
    // Altura do modelo adulto acima do pé: ~0,67 u; o porte a escala.
    for (const porte of [0.5, 0.75, 1]) for (let prof = 0; prof < 1.6; prof += 0.01) {
      const topo = alturaNaAgua(-prof, 0, PROF_NADO * porte) + 0.67 * porte;
      expect(topo).toBeGreaterThan(0.2 * porte);
    }
  });
  it('o vau, o nado e a pegada seguem o porte', () => {
    expect(fatorVau(PROF_NADO * 0.5, 0.5)).toBe(FATOR_NADO);
    expect(fatorVau(PROF_NADO * 0.5)).toBeGreaterThan(FATOR_NADO);
    expect(fatorVau(PROF_NADO * 0.25, 0.5)).toBeCloseTo(fatorVau(PROF_NADO * 0.5), 12);
    expect(patasNoChao(false, PROF_NADO * 0.6, 0.5)).toBe(false);
    expect(patasNoChao(false, PROF_NADO * 0.6)).toBe(true);
  });
  it('o fio estreito tem a fundura do rio, menos na beira e fora dele', () => {
    expect(fundoDoFio({ agua: { nivel: 1 }, borda: 0.3 }, 0.8)).toBeCloseTo(0.2, 9);
    expect(fundoDoFio({ agua: { nivel: 1 }, borda: 0.01 }, 0.8)).toBe(0);
    expect(fundoDoFio({ agua: { nivel: 1 }, borda: -1 }, 0.8)).toBe(0);
    expect(fundoDoFio({ agua: null, borda: -Infinity }, 0.8)).toBe(0);
  });
});

/** Uma travessia de 8 u em água parada, a física a 60 Hz e a tela a `hz`, com o carimbo do quadro tremendo `treme` s. */
function travessia(hz: number, treme = 0): ReturnType<typeof criarRastroAgua>['epicentros'][number][] {
  const FIXO = 1 / 60, V = 1.8, todos = new Map<number, ReturnType<typeof criarRastroAgua>['epicentros'][number]>();
  let h = criarRastroAgua(), tempo = 0, acc = 0, x = 0;
  for (let k = 0; x < 8; k++) {
    const dt = 1 / hz + (k % 2 ? treme : -treme);
    tempo += dt;
    acc += dt;
    while (acc >= FIXO) { x += V * FIXO; acc -= FIXO; }
    h = avancarRastroAgua(h, { x, z: 0, tempo: tempoDoPasso(tempo, acc), profundidade: 0.5, dirX: 1, dirZ: 0 });
    for (const e of h.epicentros) todos.set(e.t0, e);
  }
  return [...todos.values()].filter((e) => e.tipo === 'passo');
}

describe('CB5 — o rastro não depende da taxa da tela', () => {
  const base = travessia(60);
  it.each([[60, 0.001], [75, 0], [90, 0], [120, 0], [144, 0], [45, 0]])('a %i Hz (tremor %f s) as ondas são as de 60 Hz', (hz, treme) => {
    const r = travessia(hz, treme);
    expect(base.length).toBeGreaterThan(20);
    expect(Math.abs(r.length - base.length)).toBeLessThanOrEqual(1);
    for (const e of r) expect(Math.hypot(e.dx, e.dz)).toBeCloseTo(1.8, 3);
  });
  it('a ação num quadro sem passo de física ainda marca a água, e não zera a distância andada', () => {
    const am = (x: number, tempo: number, acao = false) => ({ x, z: 0, tempo, profundidade: 0.5, dirX: 1, dirZ: 0, acao });
    let h = avancarRastroAgua(avancarRastroAgua(criarRastroAgua(), am(0, 0)), am(0.3, 0.1));
    const antes = h.percorrido;
    h = avancarRastroAgua(h, am(0.3, 0.1, true));
    expect(h.epicentros.filter((e) => e.tipo === 'acao')).toHaveLength(1);
    expect(h.percorrido).toBe(antes);
    expect(antes).toBeGreaterThan(0.2);
  });
});

describe('CB5 — a altura ao trocar de apoio', () => {
  it('sobe e desce sem salto, chega ao apoio novo, e no mesmo apoio não atrasa', () => {
    for (const degrau of [0.4, -0.33]) {
      const a = new AlturaDoCorpo();
      let y = a.quadro(1 / 60, 'chao', 0, 0, 0), maior = 0;
      for (let k = 1; k <= 60; k++) {
        const n = a.quadro(1 / 60, 'ponte', degrau, k * 0.03, 0);
        maior = Math.max(maior, Math.abs(n - y));
        y = n;
      }
      expect(maior).toBeLessThan(0.1);
      expect(y).toBeCloseTo(degrau, 2);
    }
    const ladeira = new AlturaDoCorpo();
    for (let k = 0; k < 30; k++) expect(ladeira.quadro(1 / 60, 'chao', k * 0.05, k * 0.03, 0)).toBe(k * 0.05);
  });
  it('correndo por cima da água, o degrau da lâmina entre duas células também não salta', () => {
    for (const degrau of [0.1, -0.2]) {
      const a = new AlturaDoCorpo();
      let y = a.quadro(1 / 60, 'lamina', 0, 0, 0);
      for (let k = 1; k <= 60; k++) {
        const n = a.quadro(1 / 60, 'lamina', k < 9 ? 0 : degrau, k * 0.03, 0);
        expect(Math.abs(n - y)).toBeLessThan(0.05);
        y = n;
      }
      expect(y).toBeCloseTo(degrau, 2);
    }
  });
  it('o teleporte e a janela nova não deixam resto', () => {
    const a = new AlturaDoCorpo();
    a.quadro(1 / 60, 'chao', 0, 0, 0);
    expect(a.quadro(1 / 60, 'ponte', 5, 50, 0)).toBe(5);
  });
});
