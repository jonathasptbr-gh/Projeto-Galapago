import { afterEach, describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { mundoDaJanela } from '../src/mundo_chunks';
import { REGRA_MONTANHA, REGRA_RELEVO, SUPERFICIE, type Mundo } from '../src/sim/mundo';
import { alturaChao, alturaJogoEm, campoDoJogo, inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { lugaresDaMontanha } from './apoio/lugares_montanha';
import { MONTANHA, encostaSemPlanta, montanhaEm, primeiraMontanha } from '../src/sim/mapa/montanha';
import { pedrasDaMontanha, type PedraDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { aguaFixaEm, giganteDoRelevo, rampaDoRelevo } from '../src/sim/mapa/relevo';
import { malhasDePedra } from '../src/sim/pedra_malha';
import { cruz, ponto, sub, type V3 } from '../src/sim/v3';
import { v2, type Vec2 } from '../src/sim/vec';
import { colisoresDaFlora } from '../src/sim/contato';
import { Corpo } from '../src/sim/corpo';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { Rng } from '../src/sim/rng';
import { floraDoJogo } from './apoio/flora';
import { janelaComVegetacao } from './apoio/janelas_flora';
import { FAIXAS_DA_GRADE, gradeDaMontanha, medirFaixa, type GradeMontanha } from './apoio/grade_montanha';

/**
 * MA1: a montanha alta. Paredões que se leem do pé, pedras por zona, e um chão
 * de onde sempre se volta. A regra em dez sementes.
 */
const SEMENTES = [42, 20261130, 12, 1, 2, 99, 3, 7, 11, 1234];

afterEach(() => { MONTANHA.ligada = false; });

const grades = new Map<number, GradeMontanha>();
/** A grade da montanha da semente, feita uma vez (custa ~10 s). */
function grade(s: number): GradeMontanha {
  if (!grades.has(s)) grades.set(s, gradeDaMontanha(s, primeiraMontanha(s)));
  return grades.get(s)!;
}

describe('a forma', () => {
  // A semente padrão; a que mais prendia e a do B80 passam pela mesma prova em `montanha_volta_2`.
  it.each([42].flatMap((s) => FAIXAS_DA_GRADE.map((f) => [s, f])))('semente %i: as alturas da grade, faixa %i', (s, f) => {
    MONTANHA.ligada = true;
    expect(medirFaixa(s, primeiraMontanha(s), f).every(Number.isFinite)).toBe(true);
  }, 60_000);

  it.each([42])('semente %i: tem parede, o cume se alcança a pé, os caminhos estão livres e de nenhum lugar se deixa de voltar', (s) => {
    MONTANHA.ligada = true;
    const g = grade(s);
    expect(g.penhasco).toBeGreaterThan(0.15);
    expect(g.cortados).toEqual([]);
    expect(g.alcance).toBeGreaterThan(0.98);
    expect(g.cumeAPe).toBe(true);
    // Andando, pulando para cima e caindo dos paredões, com as pedras que barram no lugar.
    expect(g.presos).toEqual([]);
  }, 60_000);

  it.each(SEMENTES)('semente %i: as paradas do pé e da borda têm a parede à frente e o vazio embaixo, no seco e fora das pedras', (s) => {
    MONTANHA.ligada = true;
    const lugares = lugaresDaMontanha(s);
    expect(lugares.map((l) => l.nome)).toEqual(expect.arrayContaining(['pe', 'borda', 'cume', 'subida', 'nascente', 'cachoeira', 'lago']));
    for (const l of lugares) {
      // R47: o canto da caixa em volta dela já pode ser de outra montanha.
      expect(montanhaEm(l.x, l.z, s), l.nome).toMatchObject({ i: 0, j: 0 });
      const h = alturaJogoEm(l.x, l.z, s);
      let sobe = 0, desce = 0;
      for (let u = 0; u <= 24; u += 0.5) {
        const d = alturaJogoEm(l.x + l.olhar[0] * u, l.z + l.olhar[1] * u, s) - h;
        sobe = Math.max(sobe, d);
        desce = Math.max(desce, -d);
      }
      if (l.nome === 'pe') expect(sobe).toBeGreaterThan(12);
      if (l.nome === 'borda') expect(desce).toBeGreaterThan(5);
      expect(aguaFixaEm(l.x, l.z, s)).toBeNull();
      if (l.nome !== 'cume') expect(inclinacaoJogoEm(l.x, l.z, s)).toBeLessThan(35);
      const barra = pedrasDaMontanha(Math.floor(l.x) - 3, Math.floor(l.z) - 3, Math.ceil(l.x) + 3, Math.ceil(l.z) + 3, s, (x, z) => alturaJogoEm(x, z, s))
        .filter((p) => p.barra && Math.hypot(p.x - l.x, p.z - l.z) < p.escala);
      expect(barra).toEqual([]);
    }
  });
});

describe('as pedras', () => {
  /** As pedras de 48 × 48 u em volta de um ponto. */
  const em = (x: number, z: number, s: number): PedraDaMontanha[] => {
    const x0 = Math.floor(x) - 24, z0 = Math.floor(z) - 24, campo = campoDoJogo(x0 - 8, z0 - 8, 64, 64, s);
    return pedrasDaMontanha(x0, z0, x0 + 48, z0 + 48, s, (a, b) => alturaChao(campo, a, b, s));
  };

  /** As pedras soltas do patamar de cada semente: a trilha que passa junto do paredão pode tomar o patamar todo. */
  const noPatamar: number[] = [];
  it.each(SEMENTES)('semente %i: no pé e no patamar há pedra solta, na parede só cascalho, e nenhuma que barre no caminho', (s) => {
    MONTANHA.ligada = true;
    const g = giganteDoRelevo(s), pedras = em(g.x, g.z, s);
    const conta = (z: string, barra: boolean): number => pedras.filter((p) => p.zona === z && p.barra === barra).length;
    // O cascalho miúdo é do chão de pedras (MA3b): aqui fica só um punhado ou outro.
    expect(conta('pe', false)).toBeGreaterThan(2);
    expect(conta('pe', false)).toBeLessThan(40);
    noPatamar.push(conta('patamar', false));
    expect(pedras.some((p) => p.barra)).toBe(true);
    for (const p of pedras) {
      if (p.zona === 'parede') expect(p.forma).toBe('cascalho');
      // O arco pode ficar por cima do caminho: contam os pés dele.
      if (p.barra) for (const q of p.pes ?? [p]) expect(rampaDoRelevo(q.x, q.z, s)).toBeLessThan(0.05);
    }
  });

  it('quase todo patamar junto do paredão tem pedra solta', () => {
    expect(noPatamar.length).toBe(SEMENTES.length);
    expect(noPatamar.filter((n) => n > 0).length).toBeGreaterThanOrEqual(SEMENTES.length - 1);
  });

  it('a mesma célula dá a mesma pedra em qualquer recorte, e desligada não há nenhuma', () => {
    MONTANHA.ligada = true;
    const g = giganteDoRelevo(42), x0 = Math.floor(g.x) - 16, z0 = Math.floor(g.z) - 20, chao = (a: number, b: number): number => alturaJogoEm(a, b, 42);
    const inteiro = pedrasDaMontanha(x0, z0, x0 + 32, z0 + 40, 42, chao);
    const partes = [...pedrasDaMontanha(x0, z0, x0 + 16, z0 + 40, 42, chao), ...pedrasDaMontanha(x0 + 16, z0, x0 + 32, z0 + 40, 42, chao)];
    const ordem = (a: { x: number; z: number }, b: { x: number; z: number }): number => a.x - b.x || a.z - b.z;
    expect(inteiro.length).toBeGreaterThan(5);
    expect([...partes].sort(ordem)).toEqual([...inteiro].sort(ordem));
    MONTANHA.ligada = false;
    expect(pedrasDaMontanha(x0, z0, x0 + 32, z0 + 40, 42, chao)).toEqual([]);
  });

  it('as malhas viram a frente para fora e são baratas', () => {
    for (const [nome, m] of Object.entries(malhasDePedra())) {
      expect(m.tri, nome).toBeGreaterThan(12);
      // Arco e pináculo são poucos por montanha; as outras grandes, dezenas por janela.
      expect(m.tri, nome).toBeLessThan(/^Arcos/.test(nome) ? 1700 : /^Pinaculos/.test(nome) ? 750 : m.n ? 560 : 130);
      expect(m.v.length).toBe(m.tri * 9);
      // O punhado e as formações são várias peças numa malha só.
      if (m.n || /^Cascalhos/.test(nome)) continue;
      const v = (i: number): V3 => [m.v[i], m.v[i + 1], m.v[i + 2]];
      // Convexa: a frente (horária) de toda face dá as costas ao centro.
      for (let i = 0; i < m.v.length; i += 9) expect(ponto(cruz(sub(v(i + 3), v(i)), sub(v(i + 6), v(i))), sub(v(i), [0, 0.42, 0])), nome).toBeLessThan(1e-9);
    }
  });
});

describe('o que muda na regra', () => {
  /** A janela do jogo em volta de um ponto, e o ponto em px dela. */
  const janela = (x: number, z: number, s: number): { mundo: Mundo; em: (x: number, z: number) => Vec2 } => {
    const ox = Math.round((x - 40) / 16) * 16, oz = Math.round((z - 40) / 16) * 16;
    const mundo = mundoDaJanela(gerarJanela(ox, oz, s), terrenosJson as never, { arvores: [], pois: [] } as never);
    return { mundo, em: (a, b) => v2((a - ox) * 32, (b - oz) * 32) };
  };

  it('do alto do gigante não se pula ao pé', () => {
    MONTANHA.ligada = true;
    const [pe, borda] = lugaresDaMontanha(42), { mundo, em } = janela(pe.x, pe.z, 42);
    const a = em(borda.x, borda.z), b = em(pe.x, pe.z);
    expect(mundo.alturaEm(a) - mundo.alturaEm(b)).toBeGreaterThan(REGRA_MONTANHA.puloDesce);
    expect(mundo.pousoValido(a, b, SUPERFICIE)).toBe(false);
    // Desligada, o pulo desce qualquer altura, como sempre.
    MONTANHA.ligada = false;
    expect(mundo.pousoValido(a, b, SUPERFICIE)).toBe(true);
  });

  it('num degrau de até 6 u se pula', () => {
    MONTANHA.ligada = true;
    // Um par de pontos do patamar com 2 a 6 u de diferença, os dois em chão largo (nem toda semente tem um junto do pé).
    let achou = 0;
    const s = 99, [pe2] = lugaresDaMontanha(s), outra = janela(pe2.x, pe2.z, s);
    for (let u = 0; u < 40 && !achou; u += 0.5) for (let q = -20; q < 20; q++) {
      const pe = pe2, { mundo, em } = outra, b = em(pe.x, pe.z);
      const p = em(pe.x - pe.olhar[0] * u + q, pe.z - pe.olhar[1] * u), d = mundo.alturaEm(b) - mundo.alturaEm(p);
      if (d < 2 || d > 5.9 || mundo.falesiaEm(p)) continue;
      const largo = [...Array(24).keys()].every((k) => {
        const g = (k * Math.PI) / 4, f = 1 + (k >> 3);
        return !mundo.falesiaEm({ x: p.x + 32 * f * Math.cos(g), y: p.y + 32 * f * Math.sin(g) });
      });
      if (!largo) continue;
      achou++;
      expect(mundo.pousoValido(b, p, SUPERFICIE)).toBe(true);
      break;
    }
    expect(achou).toBe(1);
  });

  it('entre 6 e 12 u também não, onde não se desce a pé: o limite é o da regra', () => {
    MONTANHA.ligada = true;
    const g = giganteDoRelevo(42), { mundo, em } = janela(g.x, g.z, 42);
    let achou = 0;
    for (let l = -20; l <= 20; l += 2) for (let u = -20; u < 20; u += 0.5) for (const v of [2, 3, 4]) {
      const a = em(g.x + g.c * u - g.s * l, g.z + g.s * u + g.c * l), b = em(g.x + g.c * (u + v) - g.s * l, g.z + g.s * (u + v) + g.c * l);
      const desce = mundo.alturaEm(a) - mundo.alturaEm(b);
      if (desce < 6.2 || desce > 11.5 || mundo.falesiaEm(b) || mundo.caminhoLivre(a, b, SUPERFICIE)) continue;
      achou++;
      expect(mundo.pousoValido(a, b, SUPERFICIE)).toBe(false);
    }
    expect(achou).toBeGreaterThan(3);
  });

  it.each([42, 7, 1])('semente %i: pulando da borda do gigante, o lobo para nela, e a altura não despenca no voo', (s) => {
    MONTANHA.ligada = true;
    const [, borda] = lugaresDaMontanha(s), { mundo, em } = janela(borda.x, borda.z, s);
    const corpo = new Corpo(acoesJson as never);
    corpo.rng = new Rng(7);
    corpo.pos = em(borda.x, borda.z);
    let pulos = 0, menor = Infinity;
    for (let k = 0; k < 4; k++) {
      // Cada pulo conta por si, do chão de onde sai ao pouso: de degrau em degrau, e onde se desce a pé, ela desce mais.
      const de = { ...corpo.pos }, alto = mundo.alturaEm(de);
      corpo.olhar = v2(borda.olhar[0], borda.olhar[1]);
      if (corpo.comandar({ acao: 'pular' } as never, mundo, []).startsWith('ok')) pulos++;
      let voo = Infinity;
      for (let t = 0; t < 1.5; t += 1 / 30) {
        const noAr = corpo.noAr();
        corpo.passo(1 / 30, mundo, []);
        if (noAr) voo = Math.min(voo, mundo.alturaEm(corpo.pos) - alto);
        if (noAr && !corpo.noAr()) {
          expect(mundo.desceDemais(de, corpo.pos)).toBe(false);
          // Voando, ela não passa por cima de um fundo do qual depois volta.
          menor = Math.min(menor, voo - Math.min(0, mundo.alturaEm(corpo.pos) - alto));
        }
      }
    }
    expect(pulos).toBeGreaterThan(2);
    expect(menor).toBeGreaterThan(-REGRA_MONTANHA.puloDesce);
    expect(mundo.falesiaEm(corpo.pos)).toBe(false);
  });

  it.each([42, 7, 1])('semente %i: o bote que recua para a borda não leva a rota para além dela', (s) => {
    MONTANHA.ligada = true;
    const [, borda] = lugaresDaMontanha(s), { mundo, em } = janela(borda.x, borda.z, s), [c, d] = borda.olhar;
    const corpo = new Corpo(acoesJson as never);
    corpo.rng = new Rng(7);
    corpo.pos = em(borda.x, borda.z);
    const de = { ...corpo.pos };
    corpo.rota = [0, 1, 2, 3, 4].map((u) => em(borda.x + c * u, borda.z + d * u));
    corpo.totalRota = 4 * 32;
    corpo.rotaT = 0;
    expect(corpo.emRota()).toBe(true);
    expect(corpo.comandar({ acao: 'pular' } as never, mundo, [])).toContain('ok');
    for (let t = 0; t < 1.5 && !corpo.drenarEventos().includes('bote:pouso'); t += 1 / 30) corpo.passo(1 / 30, mundo, []);
    expect(corpo.rotaT - Math.hypot(corpo.pos.x - de.x, corpo.pos.y - de.y)).toBeLessThan(16);
  });

  it('não se cai num recanto da parede de onde não se volta; o salto de até 0,8 u tem volta e vale', () => {
    MONTANHA.ligada = true;
    // O recanto que passa da janela conta como saída (`Mundo.noRecanto`): serve o que cabe nela.
    let caso: (ReturnType<typeof janela> & { r: GradeMontanha['recantos'][number] }) | undefined;
    for (const r of grade(42).recantos.filter((q) => q.desce > REGRA_RELEVO.puloSobe + 0.2)) {
      const j = janela(r.x, r.z, 42);
      if (j.mundo.noRecanto(j.em(r.x, r.z))) { caso = { ...j, r }; break; }
    }
    expect(caso).toBeDefined();
    const { mundo, em, r } = caso!;
    expect(mundo.pousoValido(em(r.deX, r.deZ), em(r.x, r.z), SUPERFICIE)).toBe(false);
    MONTANHA.ligada = false;
    expect(mundo.pousoValido(em(r.deX, r.deZ), em(r.x, r.z), SUPERFICIE)).toBe(true);
  }, 60_000);

  it('planta de chão não nasce na parede', () => {
    MONTANHA.ligada = true;
    const chao = (a: number, b: number): number => alturaJogoEm(a, b, 42), [pe] = lugaresDaMontanha(42);
    // A parede larga, que não é a face de um degrau só: a prumo também em volta do ponto.
    const g = Array.from({ length: 96 }, (_, i) => ({ x: pe.x + (pe.olhar[0] * i) / 4, z: pe.z + (pe.olhar[1] * i) / 4 }))
      .find((p) => [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].every(([a, b]) => inclinacaoJogoEm(p.x + a, p.z + b, 42) > 60))!;
    expect(encostaSemPlanta(g.x, g.z, 42, chao)).toBe(true);
    const plano = primeiraMontanha(42);
    expect(encostaSemPlanta(plano.x, plano.z, 42, chao)).toBe(false);
    MONTANHA.ligada = false;
    expect(encostaSemPlanta(g.x, g.z, 42, chao)).toBe(false);
  });

  it('o plano da flora põe as pedras no pé do gigante, e só o que barra vira colisor', () => {
    MONTANHA.ligada = true;
    const [pe] = lugaresDaMontanha(42), chao = (a: number, b: number): number => alturaJogoEm(a, b, 42);
    const { mapa, veg } = janelaComVegetacao(42, Math.round((pe.x - 40) / 16) * 16, Math.round((pe.z - 40) / 16) * 16, DENSIDADE_ARVORES_JOGO);
    const { itens } = planejarFlora(mapa, veg, resumoDaFlora(floraDoJogo()), { alturaChao: chao });
    const nome = (p: string) => itens.filter((i) => i.tipo === 'rocha' && i.malha.startsWith(p));
    const cascalho = nome('Cascalhos'), barra = nome('Soltas').filter((i) => !i.solta);
    expect(cascalho.length).toBeGreaterThan(50);
    expect(barra.length).toBeGreaterThan(10);
    expect(colisoresDaFlora(cascalho)).toEqual([]);
    expect(colisoresDaFlora(barra)).toHaveLength(barra.length);
    // Planta de chão, nenhuma na parede.
    const plantas = itens.filter((i) => i.tipo === 'arbusto');
    expect(plantas.length).toBeGreaterThan(100);
    expect(plantas.filter((i) => encostaSemPlanta(i.x, i.z, 42, chao))).toEqual([]);
  });
});
