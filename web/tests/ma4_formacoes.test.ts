import { afterEach, describe, expect, it } from 'vitest';
import { colisoresDaFlora } from '../src/sim/contato';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { alturaJogoEm, inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { formacoesDaMontanha, noPeDaFormacao } from '../src/sim/mapa/formacoes_montanha';
import { lugaresDasFormacoes } from '../src/sim/mapa/lugares_montanha';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { pedrasDaMontanha, type PedraDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { aguaFixaEm, alturaProcedural, gigantesDoRelevo, granitoDoRelevo, rampaDoRelevo } from '../src/sim/mapa/relevo';
import { granitoEm } from '../src/sim/mapa/rochas_montanha';
import { TOPO_PINACULO } from '../src/sim/pedra_malha';
import { floraDoJogo } from './apoio/flora';

import { HashTeste } from './apoio/hash';
import { janelaComVegetacao } from './apoio/janelas_flora';

/** MA4: gigantes, pináculos, lajes, saliências, arcos e as duas rochas. A regra em dez sementes. */
const SEMENTES = [42, 20261130, 12, 1, 2, 99, 3, 7, 21, 1234];

afterEach(() => { MONTANHA.ligada = false; });

const chaoDe = (s: number) => (x: number, z: number): number => alturaJogoEm(x, z, s);
/** As pedras de um quadrado de `lado` u em volta do ponto. */
const em = (x: number, z: number, s: number, lado = 48): PedraDaMontanha[] => {
  const x0 = Math.floor(x - lado / 2), z0 = Math.floor(z - lado / 2);
  return pedrasDaMontanha(x0, z0, x0 + lado, z0 + lado, s, chaoDe(s));
};

describe('MA4: gigantes e rochas', () => {
  it.each(SEMENTES)('semente %i: dois ou três gigantes, em rumos diferentes, e as duas rochas na mesma montanha', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), g = gigantesDoRelevo(s);
    expect(g.length).toBeGreaterThanOrEqual(2);
    expect(g.length).toBeLessThanOrEqual(3);
    for (const q of g) {
      let sobe = 0;
      for (let u = -14; u <= 14; u += 0.5) for (let v = -14; v <= 14; v += 7) {
        const a = alturaProcedural(q.x + q.c * u - q.s * v, q.z + q.s * u + q.c * v, s);
        sobe = Math.max(sobe, Math.abs(a - alturaProcedural(q.x + q.c * (u + 12) - q.s * v, q.z + q.s * (u + 12) + q.c * v, s)));
      }
      expect(sobe).toBeGreaterThan(20);
    }
    let granito = 0, n = 0;
    for (let a = 0; a < 40; a++) for (let d = 10; d < 170; d += 10, n++) granito += granitoDoRelevo(m.x + d * Math.cos(a), m.z + d * Math.sin(a), s);
    expect(granito / n).toBeGreaterThan(0.12);
    expect(granito / n).toBeLessThan(0.88);
  });

  it('a divisa das rochas é estreita: quase todo ponto é de uma ou de outra', () => {
    const d = { x: 0, z: 0, nx: 1, nz: 0, fase: 1.3 };
    let meio = 0;
    for (let x = -80; x < 80; x++) for (let z = -80; z < 80; z += 8) {
      const g = granitoEm(d, x, z);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
      if (g > 0.02 && g < 0.98) meio++;
    }
    expect(meio / (160 * 20)).toBeLessThan(0.2);
  });
});

describe('MA4: pináculos e arcos', () => {
  it.each(SEMENTES)('semente %i: um a três pináculos de 5 a 10 u por cume, e ao menos um arco por onde se passa', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), f = formacoesDaMontanha(s), pinaculos = f.filter((q) => q.tipo === 'pinaculo'), arcos = f.filter((q) => q.tipo === 'arco');
    expect(pinaculos.length).toBeGreaterThanOrEqual(1);
    expect(pinaculos.length).toBeLessThanOrEqual(3 * m.cumes.length);
    expect(arcos.length).toBeGreaterThanOrEqual(1);
    expect(arcos.length).toBeLessThanOrEqual(2);
    for (const p of pinaculos) {
      const alto = TOPO_PINACULO * p.escala * p.alto - p.afunda;
      expect(alto).toBeGreaterThanOrEqual(4.99);
      expect(alto).toBeLessThanOrEqual(10.01);
      expect(Math.min(...m.cumes.map((c) => Math.hypot(c.x - p.x, c.z - p.z) / c.raio))).toBeLessThan(0.31);
    }
    for (const a of arcos) {
      const [p, q] = a.pes, vao = Math.hypot(p.x - q.x, p.z - q.z) - p.raio - q.raio;
      expect(vao).toBeGreaterThan(2);
      // Pelo meio do vão, 5 u para cada lado, anda-se sem subir parede.
      const nx = Math.sin(a.giro), nz = Math.cos(a.giro);
      for (let u = -2.5; u <= 2.5; u += 0.5) expect(inclinacaoJogoEm(a.x + nx * u, a.z + nz * u, s)).toBeLessThan(45);
    }
    for (const q of f) for (const p of q.pes) {
      expect(inclinacaoJogoEm(p.x, p.z, s)).toBeLessThan(28);
      expect(aguaFixaEm(p.x, p.z, s)).toBeNull();
      expect(rampaDoRelevo(p.x, p.z, s)).toBeLessThanOrEqual(0);
    }
  });

  // Em quartos: no runner lento do CI a metade passava do prazo.
  it.each([100, 103].flatMap((s) => [0, 1, 2, 3].map((q) => [s, q])))('semente %i, quarto %i: nem o sub-bosque nasce dentro do pé de uma formação', (s, quarto) => {
    MONTANHA.ligada = true;
    const minhas = formacoesDaMontanha(s).filter((_, i) => i % 4 === quarto);
    expect(minhas.length).toBeGreaterThan(0);
    for (const f of minhas) {
      const { mapa, veg } = janelaComVegetacao(s, Math.round((f.x - 40) / 16) * 16, Math.round((f.z - 40) / 16) * 16, DENSIDADE_ARVORES_JOGO);
      // A pedra da própria montanha pode encostar no pé; a do sub-bosque, não.
      const dela = new Set(pedrasDaMontanha(f.x - 60, f.z - 60, f.x + 60, f.z + 60, s, chaoDe(s)).map((p) => `${p.x},${p.z}`));
      const dentro = planejarFlora(mapa, veg, resumoDaFlora(floraDoJogo()), { alturaChao: chaoDe(s) }).itens
        .filter((i) => ((i.malha.startsWith('Soltas_') && !dela.has(`${i.x},${i.z}`)) || i.tipo === 'tronco_caido' || i.tipo === 'galho') && noPeDaFormacao(i.x, i.z, s, 0.3));
      expect(dentro.map((i) => i.malha)).toEqual([]);
    }
  }, 40_000);

  it.each([42, 7, 1234])('semente %i: em volta de cada uma, nenhuma outra pedra que barre encosta nos pés, e a colisão é a dos pés', (s) => {
    MONTANHA.ligada = true;
    for (const f of formacoesDaMontanha(s)) {
      const perto = em(f.x, f.z, s, 16), ela = perto.filter((p) => p.zona === 'formacao' && p.x === f.x && p.z === f.z);
      expect(ela).toHaveLength(1);
      for (const p of perto) if (p.barra && p.zona !== 'formacao') for (const pe of f.pes) expect(Math.hypot(p.x - pe.x, p.z - pe.z)).toBeGreaterThan(pe.raio + 0.85 * p.escala + 1);
    }
    const [arco] = formacoesDaMontanha(s), ox = Math.round((arco.x - 40) / 16) * 16, oz = Math.round((arco.z - 40) / 16) * 16;
    const { mapa, veg } = janelaComVegetacao(s, ox, oz, DENSIDADE_ARVORES_JOGO);
    expect(veg.arvores.filter((a) => noPeDaFormacao(a.x, a.z, s, 0.5))).toEqual([]);
    const item = planejarFlora(mapa, veg, resumoDaFlora(floraDoJogo()), { alturaChao: chaoDe(s) }).itens.filter((i) => i.malha.startsWith('Arcos'));
    expect(item).toHaveLength(1);
    expect(item[0].malha).toBe(arco.granito ? 'Arcos_0' : 'Arcos_1');
    expect(colisoresDaFlora(item).map((c) => [c.ax, c.az, c.raio])).toEqual(arco.pes.map((p) => [p.x, p.z, p.raio]));
    expect(Math.min(...colisoresDaFlora(item).map((c) => c.altura))).toBeGreaterThan(2);
  });
});

describe('MA4: lajes e saliências', () => {
  it.each(SEMENTES)('semente %i: a laje é rente ao chão do patamar e a saliência fica alta na parede; nenhuma barra', (s) => {
    MONTANHA.ligada = true;
    const chao = chaoDe(s), g = gigantesDoRelevo(s), pedras = g.flatMap((q) => em(q.x, q.z, s, 80));
    const lajes = pedras.filter((p) => p.forma === 'laje'), saliencias = pedras.filter((p) => p.forma === 'saliencia');
    expect(lajes.length).toBeGreaterThan(5);
    expect(saliencias.length).toBeGreaterThan(5);
    for (const p of [...lajes, ...saliencias]) expect(p.barra).toBe(false);
    for (const p of saliencias) {
      // +Z da malha é a descida: para fora da parede, e a 6,5 u dali o chão já está ao menos 5 u abaixo.
      const h = chao(p.x, p.z);
      let fundo = h;
      for (let u = 0; u <= 7; u += 0.5) fundo = Math.min(fundo, chao(p.x + Math.sin(p.giro) * u, p.z + Math.cos(p.giro) * u));
      expect(h - fundo).toBeGreaterThan(4.5);
    }
  });

  it('a mesma célula dá a mesma pedra em qualquer recorte, com as formações dentro', () => {
    MONTANHA.ligada = true;
    for (const s of [42, 7]) for (const f of [...formacoesDaMontanha(s).slice(0, 2), gigantesDoRelevo(s)[1]]) {
      const x = Math.floor(f.x) - 9, z = Math.floor(f.z) - 11, c = chaoDe(s);
      // O chão guardado interpola a partir da beira da janela: o último bit do rumo pode mudar.
      const lista = (p: PedraDaMontanha[]): string[] => p.map((q) => JSON.stringify(q, (_, v) => (typeof v === 'number' ? +v.toFixed(6) : v))).sort();
      const partes = [0, 12].flatMap((a) => [0, 12].flatMap((b) => pedrasDaMontanha(x + a, z + b, x + a + 12, z + b + 12, s, c)));
      expect(lista(partes)).toEqual(lista(pedrasDaMontanha(x, z, x + 24, z + 24, s, c)));
    }
  });
});


describe('MA4: o TELEPORTE', () => {
  it.each(SEMENTES)('semente %i: leva a uma de cada formação de verdade, no seco e fora das pedras, e a segunda volta também', (s) => {
    MONTANHA.ligada = true;
    for (const volta of [0, 1]) {
      const l = lugaresDasFormacoes(s, volta), g = gigantesDoRelevo(s);
      expect(l.map((p) => p.nome)).toEqual([...g.map(() => 'gigante'), 'pinaculo', 'arco', 'laje', 'saliencia']);
      expect(new Set(l.map((p) => p.granito)).size).toBe(2);
      for (const p of l) {
        expect(aguaFixaEm(p.x, p.z, s)).toBeNull();
        expect(inclinacaoJogoEm(p.x, p.z, s)).toBeLessThan(35);
        if (p.nome === 'gigante') continue;
        const forma = em(p.x, p.z, s, 48).filter((q) => q.forma === p.nome).map((q) => Math.hypot(q.x - p.x, q.z - p.z));
        expect(Math.min(...forma)).toBeLessThan(24);
      }
    }
  });
});

describe('MA4: desligada, o mundo é o de sempre', () => {
  const assinatura = (s: number, x: number, z: number): string => {
    const h = new HashTeste(), { mapa, veg } = janelaComVegetacao(s, x, z, DENSIDADE_ARVORES_JOGO);
    for (let i = 0; i <= 80; i += 2) for (let j = 0; j <= 80; j += 2) h.num(alturaProcedural(x + i, z + j, s));
    for (const i of planejarFlora(mapa, veg, resumoDaFlora(floraDoJogo()), { alturaChao: chaoDe(s) }).itens) {
      h.str(i.malha);
      h.arr([i.x, i.y, i.z, i.giro, ...i.escala, i.cor]);
      expect(i.pes).toBeUndefined();
      // Fora da montanha, só a pedra solta e a da água levam tinta.
      if (!/^(Soltas|Quebradas|Lavadas|Calhaus)_/.test(i.malha)) expect(i.tinta).toBeUndefined();
    }
    return h.valor;
  };
  it.each([42, 7, 1234, 99])('semente %i: no lugar dela, o mesmo chão e as mesmas pedras antes e depois de ligar', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), x = Math.round(m.x / 16) * 16 - 48, z = Math.round(m.z / 16) * 16 - 48;
    formacoesDaMontanha(s);
    MONTANHA.ligada = false;
    const antes = assinatura(s, x, z);
    MONTANHA.ligada = true;
    alturaProcedural(m.x, m.z, s);
    expect(formacoesDaMontanha(s).length).toBeGreaterThan(0);
    MONTANHA.ligada = false;
    expect(formacoesDaMontanha(s)).toEqual([]);
    expect(assinatura(s, x, z)).toBe(antes);
  });
});
