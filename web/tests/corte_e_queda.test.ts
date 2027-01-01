import { describe, expect, it } from 'vitest';
import { DEITADA, eixoDeitadoEm, formaDaCaida, vetorNoMundo } from '../src/sim/arvore_deitada';
import { RAIO_CAIDO, formasDeCaidas, ponteDeCaidas } from '../src/sim/caidas';
import { COMPRIMENTO_CAIDO, RECENTE } from '../src/sim/caidos_malha';
import { colisoresDaFlora, type ColisorMundo } from '../src/sim/contato';
import {
  CORTE, Cortes, FORMA_CORTADA, alturaDoCorte, arvoresNoGolpe, cair, celulasNoGolpe, girarNaQueda, golpesQueAguenta, pousar, tocoCortado, troncoCortado,
  type ArvoreDePe, type EmVolta, type Golpe, type Queda,
} from '../src/sim/corte';
import { copaCaidaDoTronco, faixaYDaMalha, planejarFlora, resumoDaFlora, troncoDePe } from '../src/sim/flora_plano';
import { fogoDaJanela } from '../src/sim/fogo_janela';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { DENSIDADE_ARVORES_JOGO, DENSIDADE_SUB_BOSQUE_JOGO } from '../src/sim/mapa/preparo';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { distAoSegmento } from '../src/sim/rng';
import { floraDoJogo } from './apoio/flora';
import { JANELAS_4_SEMENTES, janelaComVegetacao } from './apoio/janelas_flora';

// VF1e (docs/guias/arvores.md#corte-e-queda): cortar, tombar e guardar.
// As duas linhas que a forma cortada precisa nas tabelas das caídas: as medidas da recente.
Object.assign(COMPRIMENTO_CAIDO, { [FORMA_CORTADA]: RECENTE.comprimento });
Object.assign(RAIO_CAIDO, { [FORMA_CORTADA]: (RECENTE.raio + RECENTE.ponta) / 2 });

const ASSET = floraDoJogo();
const GRAU = Math.PI / 180;
const plano = (): number => 0;
const VAZIO: EmVolta = { chao: plano, arvores: [], noChao: [], caidas: [] };
const arvore = (x = 0.5, z = 0.5, raio = 0.2, altura = 6): ArvoreDePe => ({ x, z, raio, altura });
/** Um golpe que passa pela árvore no rumo dado. */
const golpeEm = (a: { x: number; z: number }, rumo: number, forca = 1): Golpe => {
  const dx = Math.cos(rumo), dz = Math.sin(rumo);
  return { x0: a.x - 2 * dx, z0: a.z - 2 * dz, x1: a.x + 3 * dx, z1: a.z + 3 * dz, meia: 0.3, forca };
};
const desvio = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) / GRAU;
const ponta = (q: Queda, L = RECENTE.comprimento * q.escala): [number, number] => [q.x + Math.cos(q.rumo) * L * Math.cos(q.desce), q.z + Math.sin(q.rumo) * L * Math.cos(q.desce)];

interface Mata { s: number; veg: ReturnType<typeof janelaComVegetacao>['veg']; mapa: ReturnType<typeof janelaComVegetacao>['mapa']; itens: ReturnType<typeof planejarFlora>; dePe: ArvoreDePe[]; emVolta: EmVolta }
const matas = new Map<number, Mata>();
/** A mata do jogo numa janela de cada semente, com as árvores medidas na malha e o que há no chão. */
function mata(s: number, x: number, z: number): Mata {
  let m = matas.get(s);
  if (!m) {
    const { mapa, veg } = janelaComVegetacao(s, x, z, DENSIDADE_ARVORES_JOGO), alturas = new Map<string, number>();
    const chao = (px: number, pz: number): number => {
      const k = `${px},${pz}`, h = alturas.get(k) ?? alturaJogoEm(px, pz, s);
      alturas.set(k, h);
      return h;
    };
    const itens = planejarFlora(mapa, veg, ASSET, { alturaChao: chao, densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO });
    const dePe = veg.arvores.map((a) => troncoDePe(ASSET, a, s, chao, alturaDoCorte)!);
    matas.set(s, (m = { s, veg, mapa, itens, dePe, emVolta: { chao, arvores: dePe, noChao: colisoresDaFlora(itens.itens), caidas: itens.itens.filter((i) => i.tipo === 'tronco_caido') } }));
  }
  return m;
}

describe('o golpe', () => {
  it.each(JANELAS_4_SEMENTES)('semente %i, janela %i,%i: a muda sai num golpe, a grande em dois ou mais, e cada um deixa um entalhe', (s, x, z) => {
    const { veg, dePe, emVolta } = mata(s, x, z);
    let mudas = 0, grandes = 0;
    veg.arvores.forEach((v, i) => {
      const a = dePe[i], n = golpesQueAguenta(a.raio);
      if (v.faixaPorte === 0) { mudas++; expect(n, `muda de raio ${a.raio}`).toBe(1); }
      // A arvoreta e a bétula são finas mesmo grandes.
      if (v.faixaPorte! >= 3 && v.especie !== 'arvoreta' && v.especie !== 'betula') { grandes++; expect(n).toBeGreaterThanOrEqual(2); }
      expect(n).toBeLessThanOrEqual(5);
    });
    expect(mudas).toBeGreaterThan(5);
    expect(grandes).toBeGreaterThan(5);
    const cortes = new Cortes();
    for (const a of dePe.slice(0, 40)) {
      const n = golpesQueAguenta(a.raio);
      for (let k = 1; k < n; k++) {
        expect(cortes.golpear(a, golpeEm(a, k), emVolta)).toBeNull();
        expect(cortes.entalhes(a.x, a.z).map(([r]) => r)).toEqual(Array.from({ length: k }, (_, j) => j + 1));
      }
      expect(cortes.golpear(a, golpeEm(a, 0), emVolta), `o golpe ${n}`).not.toBeNull();
      expect(cortes.entalhes(a.x, a.z)).toEqual([]);
    }
  });

  it('o golpe sem força, sem rumo ou estragado não corta nem marca; o mais fraco que corta derruba na conta que promete', () => {
    const c = new Cortes(), a = arvore(), g = golpeEm(a, 1);
    for (const ruim of [{ ...g, forca: 0 }, { ...g, forca: -1 }, { ...g, forca: NaN }, { ...g, x1: g.x0, z1: g.z0 }, { ...g, x1: NaN }]) expect(c.golpear(a, ruim, VAZIO)).toBeNull();
    for (const torta of [{ ...a, altura: 0 }, { ...a, altura: Infinity }, { ...a, raio: 0 }, { ...a, raio: NaN }]) expect(c.golpear(torta, g, VAZIO)).toBeNull();
    expect([c.texto(), c.versao]).toEqual(['', 0]);
    for (const [raio, forca] of [[0.4465, 1.35], [0.2, 0.001], [0.31, 0.37], [0.12, 5]]) {
      const alvo = arvore(raio * 1000, 3.5, raio);
      let n = 1;
      while (!c.golpear(alvo, golpeEm(alvo, 1, forca), VAZIO)) n++;
      expect(n).toBe(golpesQueAguenta(raio, forca));
    }
  });

  it('o golpe mais forte pede menos vezes, e a que já caiu não cai de novo', () => {
    expect([1, 2, 4].map((f) => golpesQueAguenta(0.4, f))).toEqual([4, 2, 1]);
    const c = new Cortes(), a = arvore();
    expect(c.golpear(a, golpeEm(a, 0, 4), VAZIO)).not.toBeNull();
    const v = c.versao;
    expect(c.golpear(a, golpeEm(a, 2, 4), VAZIO)).toBeNull();
    expect(c.versao).toBe(v);
  });

  it('atravessa todas as que a linha toca, da mais perto à mais longe, e nenhuma ao lado, atrás ou adiante', () => {
    const g: Golpe = { x0: 0, z0: 0, x1: 10, z1: 0, meia: 0.3, forca: 1 };
    const lista = [arvore(8, 0.4), arvore(2, -0.45), arvore(5, 0.55), arvore(-0.6, 0), arvore(10.6, 0), arvore(10.4, 0)];
    expect(arvoresNoGolpe(g, lista).map((a) => a.x)).toEqual([2, 8, 10.4]);
  });

  it('na diagonal, a ordem também é a da lâmina', () => {
    const g: Golpe = { x0: 9, z0: 1, x1: 0, z1: 7, meia: 1, forca: 1 };
    expect(arvoresNoGolpe(g, [arvore(1, 6), arvore(3.6, 4.2), arvore(5.3, 4.6), arvore(5, 3), arvore(4.4, 4.6), arvore(8, 2)]).map((a) => a.x)).toEqual([8, 5, 5.3, 4.4, 3.6, 1]);
  });

  it('o raio que dá a conta exata não pede um golpe a mais', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7]) expect(golpesQueAguenta(n * CORTE.golpe.raio_por_golpe)).toBe(n);
    const c = new Cortes(), a = arvore(0.5, 0.5, 3 * CORTE.golpe.raio_por_golpe);
    expect([1, 2, 3].map(() => c.golpear(a, golpeEm(a, 0), VAZIO) !== null)).toEqual([false, false, true]);
    expect(c.versao).toBe(3);
  });

  it.each(JANELAS_4_SEMENTES)('semente %i, janela %i,%i: a altura da árvore é a do topo desenhado; sem os vértices não há medida', (s, x, z) => {
    const { veg, dePe, itens, emVolta } = mata(s, x, z), topos = new Map<number, number>(), tortas = new Set<number>();
    for (const it of itens.itens) {
      if (it.arvore === undefined || (it.tipo !== 'tronco' && it.tipo !== 'copa')) continue;
      if (it.curva) tortas.add(it.arvore);
      topos.set(it.arvore, Math.max(topos.get(it.arvore) ?? -Infinity, it.y + it.escala[1] * faixaYDaMalha(ASSET.meshes[it.malha])![1]));
    }
    let n = 0;
    for (const [i, topo] of topos) {
      if (tortas.has(i)) continue;
      expect(dePe[i].altura).toBeCloseTo(topo - emVolta.chao(dePe[i].x, dePe[i].z), 5);
      n++;
    }
    expect(n).toBeGreaterThan(20);
    expect(troncoDePe({ meshes: resumoDaFlora(ASSET).meshes } as unknown as typeof ASSET, veg.arvores[0], s, emVolta.chao, alturaDoCorte)).toBeNull();
  });

  it('corta o mato das células por onde passa, sem buraco em nenhum rumo', () => {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * 2 * Math.PI, g: Golpe = { x0: 0.5, z0: 0.5, x1: 0.5 + 8 * Math.cos(a), z1: 0.5 + 8 * Math.sin(a), meia: 0.2, forca: 1 };
      const cels = new Set(celulasNoGolpe(g).map((c) => c.join()));
      const faltam = Array.from({ length: 81 }, (_, i) => i / 10).filter((d) => {
        const x = 0.5 + d * Math.cos(a), z = 0.5 + d * Math.sin(a);
        // A célula em que a linha só raspa o canto fica.
        return Math.max(Math.abs(x - Math.floor(x) - 0.5), Math.abs(z - Math.floor(z) - 0.5)) < 0.3 && !cels.has(`${Math.floor(x)},${Math.floor(z)}`);
      });
      expect(faltam).toEqual([]);
      expect(cels.size).toBeLessThan(22);
    }
    const c = new Cortes();
    c.cortarMato({ x0: 0.5, z0: 0.5, x1: 6.5, z1: 0.5, meia: 0.3, forca: 1 });
    expect([c.matoCortado(3.2, 0.9), c.matoCortado(3.2, 1.1), c.matoCortado(-1, 0.5)]).toEqual([true, false, false]);
  });
});

describe('a queda', () => {
  it('no plano e sem nada em volta, tomba para onde o golpe ia, com o tamanho que tinha acima do toco', () => {
    for (let k = 0; k < 12; k++) {
      const q = cair(arvore(), k * 0.5, VAZIO);
      expect(desvio(q.rumo, k * 0.5)).toBeLessThan(1e-6);
      expect(q.desce).toBeCloseTo(0, 9);
      expect(DEITADA.fim * q.escala + tocoCortado(q).altura).toBeCloseTo(6, 9);
    }
  });

  it.each(JANELAS_4_SEMENTES)('semente %i, janela %i,%i: na mata, não atravessa tronco de pé nem fica em rampa forte, e quase sempre segue o golpe', (s, x, z) => {
    const { dePe, emVolta } = mata(s, x, z), { desvio_max_graus, inclina_max_graus } = CORTE.queda;
    let n = 0, ruins = 0, reta = 0;
    for (const a of dePe.slice(0, 90)) for (const golpe of [0.4, 2.5, 4.6]) {
      const q = cair(a, golpe, emVolta), [px, pz] = ponta(q);
      n++;
      expect(desvio(q.rumo, golpe)).toBeLessThanOrEqual(desvio_max_graus + 1e-6);
      if (desvio(q.rumo, golpe) < 5.1) reta++;
      const bate = dePe.some((o) => o !== a && distAoSegmento(o.x, o.z, a.x, a.z, px, pz) < o.raio + RECENTE.ponta * q.escala);
      if (bate || Math.abs(q.desce) / GRAU > inclina_max_graus + 1e-6 || q.y - emVolta.chao(a.x, a.z) > 0.41) ruins++;
    }
    expect(n).toBeGreaterThan(200);
    expect(ruins / n).toBeLessThan(0.01);
    expect(reta / n).toBeGreaterThan(0.85);
  });

  it('vira o mínimo para não cair em cima de outro tronco; cercada, cai mesmo assim', () => {
    const a = arvore(), naFrente = { x: 3.5, z: 0.5, raio: 0.2 };
    const q = cair(a, 0, { ...VAZIO, arvores: [a, naFrente] });
    expect(desvio(q.rumo, 0)).toBeGreaterThan(4);
    expect(desvio(q.rumo, 0)).toBeLessThan(15);
    const cerca = Array.from({ length: 40 }, (_, k) => ({ x: 0.5 + 2 * Math.cos(k * 0.157), z: 0.5 + 2 * Math.sin(k * 0.157), raio: 0.3 }));
    expect(desvio(cair(a, 1, { ...VAZIO, arvores: cerca }).rumo, 1)).toBeLessThanOrEqual(60 + 1e-6);
    // Sem lugar bom, vale o menos ruim: a brecha entre os finos, e não o último rumo que se tentou.
    const comBrecha = cerca.map((c) => ({ ...c, raio: Math.abs(desvio(Math.atan2(c.z - 0.5, c.x - 0.5), 1.35)) < 12 ? 0.02 : 0.6 }));
    expect(desvio(cair(a, 1, { ...VAZIO, arvores: comBrecha }).rumo, 1.35)).toBeLessThan(8);
  });

  it('aceita a rampa até o limite do dado; mais forte que isso, vira para o lado', () => {
    const { inclina_max_graus } = CORTE.queda, naRampa = (graus: number): number => desvio(cair(arvore(), 0, { ...VAZIO, chao: (x) => Math.tan(graus * GRAU) * (x - 0.5) }).rumo, 0);
    expect(naRampa(inclina_max_graus - 0.5)).toBeLessThan(1e-6);
    expect(naRampa(inclina_max_graus + 0.5)).toBeGreaterThan(4);
  });

  it('pousa no que houver embaixo: encosta, vala, pedra, barranco', () => {
    const nada = pousar(5, plano);
    expect([nada.y, nada.desce].map((v) => Math.abs(v))).toEqual([0, 0]);
    // Na encosta, acompanha o chão, para cima e para baixo.
    expect(pousar(5, (s) => 0.3 * s).desce).toBeCloseTo(-Math.atan(0.3), 6);
    expect(pousar(5, (s) => -0.3 * s).desce).toBeCloseTo(Math.atan(0.3), 6);
    // Na vala, fica de margem a margem.
    const vala = pousar(5, (s) => (s > 1 && s < 4 ? -2 : 0));
    expect([vala.y, vala.desce].map((v) => Math.abs(v))).toEqual([0, 0]);
    // Sem alcançar a outra margem, a ponta desce ao leito.
    const largo = pousar(5, (s) => (s > 1 ? -1 : 0));
    expect(largo.desce).toBeGreaterThan(0.2);
    expect(largo.y - Math.tan(largo.desce) * 5 * Math.cos(largo.desce)).toBeGreaterThan(-1.05);
    // Contra a parede, encosta nela; na borda, com o peso para fora, vira.
    expect(pousar(5, (s) => (s > 3 ? 1.5 : 0)).desce).toBeLessThan(-0.3);
    expect(pousar(5, (s) => (s > 3 ? -1.5 : 0)).desce).toBeCloseTo(0, 6);
  });

  it('a pedra que fica embaixo ergue a ponta; a rasteira cabe no vão', () => {
    const bloco = (altura: number): ColisorMundo => ({ tipo: 'pedra', ax: 4.5, az: 0.5, bx: 4.5, bz: 0.5, raio: 0.6, altura });
    const em = (altura: number): number => cair(arvore(), 0, { ...VAZIO, noChao: [bloco(altura)] }).desce;
    expect(em(0.1)).toBeCloseTo(0, 9);
    expect(em(0.9)).toBeLessThan(-0.1);
    // Alta demais: a árvore vira para o lado.
    expect(desvio(cair(arvore(), 0, { ...VAZIO, noChao: [{ ...bloco(5), ax: 2, bx: 2 }] }).rumo, 0)).toBeGreaterThan(5);
  });

  /** A altura do eixo do tronco cortado, e o raio dele, na parte `t`. */
  const eixo = (q: Queda, t: number): { y: number; r: number } => ({
    y: q.y + eixoDeitadoEm(t * RECENTE.comprimento) * q.escala * Math.cos(q.desce) - t * RECENTE.comprimento * q.escala * Math.sin(q.desce),
    r: (RECENTE.raio + (RECENTE.ponta - RECENTE.raio) * t) * q.escala,
  });
  /** Onde os dois troncos se cruzam vistos de cima (a parte de cada um), ou `null`. */
  const cruza = (a: Queda, b: Queda): [number, number] | null => {
    const [ax, az] = ponta(a), [bx, bz] = ponta(b), ux = ax - a.x, uz = az - a.z, vx = bx - b.x, vz = bz - b.z, d = ux * vz - uz * vx;
    const t = ((b.x - a.x) * vz - (b.z - a.z) * vx) / d, u = ((b.x - a.x) * uz - (b.z - a.z) * ux) / d;
    return t > 0 && t < 1 && u > 0 && u < 1 ? [t, u] : null;
  };

  it.each(JANELAS_4_SEMENTES)('semente %i, janela %i,%i: derrubada a mata inteira, um tronco pousa em cima do outro, sem se atravessarem', (s, x, z) => {
    const { dePe, emVolta } = mata(s, x, z), cortes = new Cortes(), quedas: Queda[] = [], fundo: number[] = [];
    dePe.slice(0, 160).forEach((a, i) => {
      const q = cortes.golpear(a, golpeEm(a, i * 2.4, 9), emVolta)!;
      for (const b of quedas) {
        const em = cruza(q, b);
        // Junto do toco ela já estava encostada, ou debaixo de um tronco no alto.
        if (!em || em[0] * RECENTE.comprimento * q.escala < 0.6) continue;
        const de = eixo(q, em[0]), para = eixo(b, em[1]), L = RECENTE.comprimento * q.escala;
        // Alto e longe demais para ela alcançar tombando: passa por baixo.
        if (Math.hypot(em[0] * L * Math.cos(q.desce), para.y - q.y) > L) continue;
        fundo.push((de.r + para.r - (de.y - para.y)) / (de.r + para.r));
      }
      quedas.push(q);
    });
    expect(fundo.length).toBeGreaterThan(5);
    // A casca é redonda e o apoio se lê de palmo em palmo: sobra um roçar.
    expect(Math.max(...fundo)).toBeLessThan(0.2);
  });

  it.each(JANELAS_4_SEMENTES)('semente %i, janela %i,%i: a que cai sobre uma caída do mapa pousa no tronco que se vê, também o assentado na encosta', (s, x, z) => {
    const { emVolta, itens } = mata(s, x, z);
    let n = 0;
    for (const c of itens.itens) {
      if (c.tipo !== 'tronco_caido') continue;
      const recente = c.caida === 'recente', L = recente ? RECENTE.comprimento : COMPRIMENTO_CAIDO[formaDaCaida(c.malha)], r = recente ? RECENTE.raio : RAIO_CAIDO[formaDaCaida(c.malha)];
      // O meio do tronco desenhado, e uma árvore ao lado que cai atravessada nele.
      const meio = vetorNoMundo([L / 2, recente ? eixoDeitadoEm(L / 2) : r, 0], c.giro, c.escala[0], c.inclina ?? c.assenta), dx = Math.cos(c.giro), dz = -Math.sin(c.giro);
      const a = arvore(c.x + meio[0] - 1.5 * dz, c.z + meio[2] + 1.5 * dx, 0.1, 6), rumo = Math.atan2(-dx, dz), q = cair(a, rumo, { ...VAZIO, chao: emVolta.chao, caidas: [c] });
      if (desvio(q.rumo, rumo) > 1) continue;
      const em = eixo(q, 1.5 / (RECENTE.comprimento * q.escala * Math.cos(q.desce))), folga = em.y - (c.y + meio[1]);
      expect(folga, `${c.malha} em ${c.x},${c.z}`).toBeGreaterThan(0.8 * (em.r + (recente ? 0.75 : 1) * r * c.escala[0]));
      n++;
    }
    expect(n).toBeGreaterThan(0);
  });

  it('encostada num tronco caído, ou no fundo da vala sob a ponte, cai para longe com o pé no toco', () => {
    for (const altura of [3, 6, 12]) for (const ao of [0.15, 0.3, 0.6]) {
      const c = new Cortes(), tora = arvore(0.5, 0.5, 0.2, 12), a = arvore(3.5, 0.5 + ao, 0.1, altura);
      c.golpear(tora, golpeEm(tora, 0, 9), VAZIO);
      const q = c.golpear(a, golpeEm(a, Math.PI / 2, 9), VAZIO)!;
      expect([desvio(q.rumo, Math.PI / 2) < 0.1, Math.abs(q.y), Math.abs(q.desce) < 1e-6]).toEqual([true, 0, true]);
      // No fundo da vala, a tora é a ponte lá em cima.
      const d = new Cortes(), chao = (px: number): number => (px > 1.5 && px < 5.5 ? -3 : 0), plana = { ...VAZIO, chao };
      expect(Math.abs(d.golpear(tora, golpeEm(tora, 0, 9), plana)!.desce)).toBeLessThan(1e-6);
      expect(d.golpear(a, golpeEm(a, Math.PI / 2, 9), { ...VAZIO, chao: (_, pz) => (pz < 9 ? -3 : 0) })!.y).toBe(-3);
    }
  });

  it('com o pé no eixo de um tronco caído não há lado de saída: ela sobe nele em qualquer rumo', () => {
    for (const giro of [0, 0.65, 2.3]) {
      const tora = cair(arvore(0.5, 0.5, 0.2, 12), giro, VAZIO), a = arvore(0.5 + 4 * Math.cos(giro), 0.5 + 4 * Math.sin(giro), 0.1, 6);
      for (let k = 0; k < 36; k++) expect(cair(a, k * 10 * GRAU, { ...VAZIO, caidas: [troncoCortado(tora, '')] }).y, `tora ${giro}, golpe ${k * 10}`).toBeGreaterThan(0.05);
    }
  });

  it('quase em cima do eixo de um tronco caído, em rumo nenhum o atravessa nem deita dentro dele', () => {
    const tora = cair(arvore(0.5, 0.5, 0.2, 12), 0, VAZIO), caidas = [troncoCortado(tora, '')];
    for (const altura of [3, 6, 12]) for (const ao of [0.05, 0.1, 0.2, 0.3]) for (let k = 0; k < 36; k++) {
      const a = arvore(3.5, 0.5 + ao, 0.1, altura), q = cair(a, k * 10 * GRAU, { ...VAZIO, caidas }), L = RECENTE.comprimento * q.escala;
      // Junto do toco a árvore de pé já estava encostada; dali em diante, ou passa ao lado ou por cima.
      for (let d = 0.6; d < L; d += 0.1) {
        const x = q.x + Math.cos(q.rumo) * d, z = q.z + Math.sin(q.rumo) * d, t = (x - tora.x) / (RECENTE.comprimento * tora.escala);
        if (t < 0 || t > 1) continue;
        const em = eixo(q, d / L), para = eixo(tora, t);
        expect(Math.hypot(z - tora.z, em.y - para.y) / (em.r + para.r), `altura ${altura}, a ${ao} do eixo, golpe ${k * 10}, ${d.toFixed(1)} u do pé`).toBeGreaterThan(0.75);
      }
    }
  });

  it('em qualquer degrau, parede, vala ou rampa, não entra no chão, e o peso fica entre dois apoios', () => {
    const L = 5, passo = L / 36;
    let n = 0, despenca = 0;
    for (const s of [0.5, 1, 1.7, 2.5, 3.3, 4, 4.8]) for (const largo of [0.4, 1.5, 9]) for (const h of [-10, -4, -1.5, -0.5, 0.4, 1, 2, 4, 10]) for (const rampa of [-0.5, 0, 0.5]) {
      const chao = (d: number): number => rampa * d + (d > s && d < s + largo ? h : 0), { y, desce } = pousar(L, chao), folga = (d: number): number => y - Math.tan(desce) * d - chao(d);
      n++;
      // Só despenca quem tem uma queda antes do peso: a beira do que desce, ou a de um patamar.
      if (desce > 1.4) { despenca++; expect(h < 0 ? s : s + largo).toBeLessThan(0.45 * L); continue; }
      const ate = L * Math.cos(desce), peso = 0.45 * ate, folgas = Array.from({ length: 200 }, (_, k) => (k / 199) * ate).map((d) => ({ d, f: folga(d) })), nome = `degrau ${h} de ${s} a ${s + largo}, rampa ${rampa}`;
      // O apoio se lê de passo em passo: a quina pode estar até um passo ao lado.
      const erro = passo * (Math.abs(Math.tan(desce)) + 0.6);
      expect(folgas.filter(({ d, f }) => Math.max(f, folga(Math.max(0, d - passo)), folga(d + passo)) < -erro), `${nome}: entra no chão`).toEqual([]);
      const apoia = (de: number, para: number): boolean => folgas.some(({ d, f }) => d >= de && d <= para && f < erro) || (para >= ate && folga(ate + passo) < erro);
      expect([apoia(0, peso + passo), apoia(peso - passo, ate)], `${nome}: os apoios`).toEqual([true, true]);
    }
    expect(n).toBeGreaterThan(500);
    expect(despenca).toBeLessThan(n / 4);
  });

  it('na beira do paredão, com o peso para fora, não fica deitada no ar: vira para onde há chão', () => {
    for (const fundo of [4, 6, 10]) for (const beira of [1.2, 1.5, 1.8]) {
      expect(Math.abs(pousar(5, (s) => (s > beira ? -fundo : 0)).desce), `${fundo} a ${beira}`).toBeGreaterThan(0.6);
      const q = cair(arvore(), 0, { ...VAZIO, chao: (x) => (x > 0.5 + beira ? -fundo : 0) });
      expect(desvio(q.rumo, 0), `${fundo} a ${beira}`).toBeGreaterThan(30);
    }
  });

  it('pousa no tronco que faz ponte sobre a vala, na altura dele, e não no fundo', () => {
    const vala = (px: number): number => (px > 2 && px < 5 ? -3 : 0), c = new Cortes(), ponte = arvore(0.5, 0.5), outra = arvore(1.5, -2.5);
    const p = c.golpear(ponte, golpeEm(ponte, 0, 9), { ...VAZIO, chao: vala })!, rumo = Math.atan2(3, 2), q = c.golpear(outra, golpeEm(outra, rumo, 9), { ...VAZIO, chao: vala })!;
    expect(Math.abs(p.desce)).toBeLessThan(1e-6);
    const em = cruza(q, p)!, de = eixo(q, em[0]), para = eixo(p, em[1]);
    expect(de.y - para.y).toBeGreaterThan(0.9 * (de.r + para.r));
  });

  it('demora mais a que é mais alta: hesita, acelera e para deitada', () => {
    const ate = (altura: number): number => {
      const q = cair(arvore(0.5, 0.5, 0.2, altura), 0, VAZIO);
      let antes = 0, t = 0, passo = 0;
      expect(girarNaQueda(q, 0).angulo).toBeCloseTo(0, 9);
      for (; girarNaQueda(q, t).parte < 1; t += 0.05) {
        const { angulo } = girarNaQueda(q, t);
        expect(angulo).toBeGreaterThanOrEqual(antes);
        if (angulo < 1.2) expect(angulo - antes).toBeGreaterThanOrEqual(passo - 1e-9);
        passo = angulo < 1.2 ? angulo - antes : passo;
        antes = angulo;
      }
      expect(girarNaQueda(q, t + 9).angulo).toBeCloseTo(Math.PI / 2 + q.desce, 9);
      return t;
    };
    const [baixa, media, alta] = [3, 6, 14].map(ate);
    expect(baixa).toBeGreaterThan(1);
    expect(media).toBeGreaterThan(baixa);
    expect(alta).toBeGreaterThan(media);
    expect(alta).toBeLessThan(5);
  });
});

describe('o que fica', () => {
  it.each(JANELAS_4_SEMENTES)('semente %i, janela %i,%i: o tronco é uma caída como as do mapa, sem as raízes, e o toco é baixo', (s, x, z) => {
    const { dePe, itens, emVolta } = mata(s, x, z), nomes = new Map(itens.itens.filter((i) => i.tipo === 'tronco').map((i) => [`${i.x},${i.z}`, i.malha]));
    let n = 0;
    for (const a of dePe.slice(0, 60)) {
      const nome = nomes.get(`${a.x},${a.z}`)!, q = cair(a, a.x, emVolta), item = troncoCortado(q, nome, copaCaidaDoTronco(ASSET, nome) ?? undefined);
      const [f] = formasDeCaidas([item]), cols = colisoresDaFlora([item]), [px, pz] = ponta(q);
      expect(Math.hypot(f.x1 - px, f.z1 - pz)).toBeLessThan(1e-6);
      expect(f.y1 - f.y0).toBeCloseTo(-Math.sin(q.desce) * RECENTE.comprimento * q.escala, 6);
      expect(f.copa!.a).toBeGreaterThan(0.2);
      expect(cols.map((c) => c.tipo)).toEqual(['tronco']);
      expect(cols[0].topos!.length).toBeGreaterThan(2);
      const toco = tocoCortado(q);
      expect(toco.raio).toBe(a.raio);
      // No pé do tronco, como as raízes: é por aí que ela sobe na ponte.
      expect([toco.tipo, toco.pe]).toEqual(['raizes', { x: cols[0].ax, z: cols[0].az }]);
      expect(toco.altura / a.altura).toBeLessThan(0.07);
      n++;
    }
    expect(n).toBe(60);
  });

  it('a árvore da beira derrubada para a água faz ponte sobre ela', () => {
    let naBeira = 0, pontes = 0;
    for (const [s, x, z] of JANELAS_4_SEMENTES) {
      const { dePe, emVolta } = mata(s, x, z), agua = (px: number, pz: number): number => (aguaComBordaEm(px, pz, s).borda > 0 ? 1 : 0);
      for (const a of dePe) {
        const paraAgua = Array.from({ length: 16 }, (_, k) => (k * Math.PI) / 8).find((r) => agua(a.x + 2.5 * Math.cos(r), a.z + 2.5 * Math.sin(r)));
        if (paraAgua === undefined) continue;
        naBeira++;
        const q = cair(a, paraAgua, emVolta), formas = formasDeCaidas([troncoCortado(q, 'Troncos_Mata_0')]), L = RECENTE.comprimento * q.escala * Math.cos(q.desce);
        const topos = Array.from({ length: 18 }, (_, k) => 0.08 + 0.05 * k).map((t) => ponteDeCaidas(formas, a.x + Math.cos(q.rumo) * L * t, a.z + Math.sin(q.rumo) * L * t, emVolta.chao, agua));
        if (topos.some((t) => t !== null)) pontes++;
      }
    }
    expect(naBeira).toBeGreaterThan(10);
    expect(pontes / naBeira).toBeGreaterThan(0.8);
  });

  it.each(JANELAS_4_SEMENTES)('semente %i, janela %i,%i: some da lista e leva o tronco, a copa, o fruto e o combustível; as outras ficam', (s, x, z) => {
    const { veg, mapa, dePe, emVolta, itens } = mata(s, x, z), cortes = new Cortes(), i = veg.arvores.findIndex((v) => v.especieF1 && itens.frutos.length && v.x > x + 10 && v.x < x + 70 && v.z > z + 10 && v.z < z + 70), a = dePe[i];
    for (let k = golpesQueAguenta(a.raio); k > 1; k--) {
      cortes.golpear(a, golpeEm(a, 1), emVolta);
      expect(cortes.dePe(veg.arvores)).toEqual(veg.arvores);
    }
    cortes.golpear(a, golpeEm(a, 1), emVolta);
    const dePois = { ...veg, arvores: cortes.dePe(veg.arvores) };
    expect(dePois.arvores).toEqual(veg.arvores.filter((_, k) => k !== i));
    const depois = planejarFlora(mapa, veg, ASSET, { alturaChao: emVolta.chao, densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO, cortada: (v) => cortes.caiu(v.x, v.z) });
    // Some o tronco e a copa dela, e mais nada muda nem nasce no lugar.
    expect(depois.itens).toEqual(itens.itens.filter((it) => it.arvore !== i));
    expect(depois.itens).toHaveLength(itens.itens.length - 2);
    const arde = (v: typeof veg): number => {
      const f = fogoDaJanela(mapa, v);
      return f.carga.arvore[f.indice({ x: Math.floor(a.x) - mapa.origem[0], y: Math.floor(a.z) - mapa.origem[1] })];
    };
    expect(arde(veg)).toBeGreaterThan(0);
    expect(arde(dePois)).toBe(0);
  });

  it.each(JANELAS_4_SEMENTES)('semente %i, janela %i,%i: derrubada a mata inteira, os frutos delas vão junto, e o resto da flora é o mesmo', (s, x, z) => {
    const { veg, mapa, emVolta, itens } = mata(s, x, z);
    const depois = planejarFlora(mapa, veg, ASSET, { alturaChao: emVolta.chao, densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO, cortada: () => true });
    expect(depois.itens).toEqual(itens.itens.filter((it) => it.arvore === undefined));
    // Os da árvore e os cogumelos do pé vêm antes, na lista, dos que nascem no chão.
    expect(depois.frutos.length).toBeLessThan(itens.frutos.length);
    expect(depois.frutos).toEqual(itens.frutos.slice(itens.frutos.length - depois.frutos.length));
  });

  it('nenhuma copa é mais larga do que a folga com que se procuram as quedas da janela', () => {
    const larguras = Object.keys(ASSET.meshes).filter((n) => /^Troncos_(?!caidos)/.test(n)).map((n) => copaCaidaDoTronco(ASSET, n)?.[2] ?? 0);
    const a = arvore(0.5, -Math.max(...larguras) * cair(arvore(), 0, VAZIO).escala + 0.01), c = new Cortes();
    c.golpear(a, golpeEm(a, 0, 9), VAZIO);
    expect(c.quedasEm(0, 0, 16, 16)).toHaveLength(1);
    expect(c.quedasEm(0, 2, 16, 16)).toHaveLength(0);
  });
});

describe('o que o save guarda', () => {
  /** Metade da mata golpeada: umas de pé com entalhe, outras no chão. */
  function golpeada(s: number, x: number, z: number): { cortes: Cortes; m: Mata } {
    const m = mata(s, x, z), cortes = new Cortes();
    m.dePe.slice(0, 80).forEach((a, i) => { for (let k = 0; k <= i % 3; k++) cortes.golpear(a, golpeEm(a, i + k), m.emVolta); });
    cortes.cortarMato({ x0: x + 3, z0: z + 3, x1: x + 12, z1: z + 9, meia: 0.4, forca: 1 });
    return { cortes, m };
  }

  it.each(JANELAS_4_SEMENTES)('semente %i, janela %i,%i: volta do save igual, árvore por árvore, e em poucos bytes', (s, x, z) => {
    const { cortes, m } = golpeada(s, x, z), texto = cortes.texto(), outro = new Cortes();
    outro.ler(texto);
    expect(outro.texto()).toBe(texto);
    expect(outro.quedasEm(-1e5, -1e5, 1e5, 1e5)).toEqual(cortes.quedasEm(-1e5, -1e5, 1e5, 1e5));
    expect(outro.dePe(m.veg.arvores)).toEqual(cortes.dePe(m.veg.arvores));
    let dePeComEntalhe = 0;
    for (const a of m.dePe) {
      expect(outro.entalhes(a.x, a.z)).toEqual(cortes.entalhes(a.x, a.z));
      if (cortes.entalhes(a.x, a.z).length) dePeComEntalhe++;
    }
    expect(dePeComEntalhe).toBeGreaterThan(3);
    expect(outro.matoCortado(x + 7.5, z + 6)).toBe(true);
    expect(texto.length / 80).toBeLessThan(90);
  });

  it('é em metros do mundo: a janela vizinha acha a mesma árvore caída, também a que deitou para dentro dela', () => {
    const { cortes, m: { veg } } = golpeada(...JANELAS_4_SEMENTES[0]), [s, x, z] = JANELAS_4_SEMENTES[0];
    const { veg: outra } = janelaComVegetacao(s, x + 16, z, DENSIDADE_ARVORES_JOGO), dePe = new Set(cortes.dePe(veg.arvores).map((a) => `${a.x},${a.z}`));
    const comuns = outra.arvores.filter((a) => veg.arvores.some((b) => b.x === a.x && b.z === a.z));
    expect(comuns.length).toBeGreaterThan(20);
    expect(cortes.dePe(comuns)).toEqual(comuns.filter((a) => dePe.has(`${a.x},${a.z}`)));
    const c = new Cortes(), a = arvore(-1, 0.5, 0.1);
    c.golpear(a, golpeEm(a, 0), VAZIO);
    expect([c.quedasEm(0, 0, 16, 16).length, c.quedasEm(0, 4, 16, 16).length, c.quedasEm(8, 0, 16, 16).length]).toEqual([1, 0, 0]);
    // Na ladeira, ela alcança menos chão.
    const l = new Cortes(), q = l.golpear(a, golpeEm(a, 0), { ...VAZIO, chao: (px) => -0.6 * px })!, fim = a.x + DEITADA.fim * q.escala * Math.cos(q.desce) + 3 * q.escala;
    expect([l.quedasEm(fim - 0.05, 0, 99, 16).length, l.quedasEm(fim + 0.05, 0, 99, 16).length]).toEqual([1, 0]);
  });

  it('acima do teto saem as mais antigas; texto vazio ou estragado é mundo inteiro', () => {
    const c = new Cortes(), { arvores } = CORTE.guarda;
    for (let i = 0; i < arvores + 3; i++) { const a = arvore(i + 0.5, 0.5, 0.05); c.golpear(a, golpeEm(a, 1), VAZIO); }
    expect(c.dePe([arvore(0.5), arvore(2.5), arvore(3.5), arvore(arvores + 2.5)]).map((a) => a.x)).toEqual([0.5, 2.5]);
    // Bater de novo na antiga a põe entre as novas.
    const d = new Cortes(), velha = arvore(0.5, 5.5, 0.4);
    d.golpear(velha, golpeEm(velha, 1), VAZIO);
    for (let i = 0; i < arvores; i++) {
      const a = arvore(i + 0.5, 0.5, 0.05);
      d.golpear(a, golpeEm(a, 1), VAZIO);
      if (i === 9) d.golpear(velha, golpeEm(velha, 1), VAZIO);
    }
    expect(d.entalhes(0.5, 5.5)).toHaveLength(2);
    const m = new Cortes(), { celulas } = CORTE.guarda;
    for (let i = 0; i < celulas + 2; i++) m.cortarMato({ x0: i + 0.5, z0: 0.5, x1: i + 0.5, z1: 0.5, meia: 0.1, forca: 1 });
    expect([0, 1, 2, celulas + 1].map((i) => m.matoCortado(i + 0.5, 0.5))).toEqual([false, false, true, true]);
    expect(new Cortes().texto()).toBe('');
    for (const t of ['', '{', '{"arvores":3}', '{"arvores":[[1,2],["a",2,[]],[1,2,3]],"mato":"x 1;2"}']) {
      const d = new Cortes();
      d.ler(t);
      expect(d.texto()).toBe('');
    }
    // O item ruim no meio não leva os outros, e ler troca o que havia.
    const boa = '[0.5,0.5,0.2,0.9,1,0,0]';
    d.ler(`{"arvores":[${boa},[1.5,0.5,7],[2.5,0.5,-1,0.9,1,0,0],[3.5,0.5,0.2,1e9,1,0,0],[4.5,0.5,0.2,0,1,0,0],[5.5,0.5,[[1,0.11],7,[1,-99],[1,1e9]]],[6.5,0.5,0.2,0.9,1e300,0,0],[7.5,0.5,0.2,0.9,1,3,0],[8.5,0.5,0.2,0.9,1,0,1e9]]}`);
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => d.caiu(i + 0.5, 0.5))).toEqual([true, false, false, false, false, false, false, false, false]);
    expect(d.entalhes(5.5, 0.5)).toEqual([[1, 0.11]]);
    d.ler('{"mato":"3,4"}');
    expect([d.caiu(0.5, 0.5), d.matoCortado(3.5, 4.5)]).toEqual([false, true]);
    const v = d.versao;
    d.ler(null);
    expect([d.matoCortado(3.5, 4.5), d.versao > v]).toEqual([false, true]);
  });
});
