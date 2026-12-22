import { describe, expect, it } from 'vitest';
import { CenarioVivo, DEFS_CENA, alturaDoBuraco, paradaNoTronco, type ContextoCena, type MundoCena, type Ser } from '../src/sim/cenario_vivo';
import { DEFS_MICRO, ESPECIES_MICRO, Microfauna, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';
import { ESCADA, NOME_ITEM } from '../src/sim/dieta';
import { ESCALA_ARVORE, ESCALA_FLORA, galhoDaArvore, type AssetPlanoFlora } from '../src/sim/flora_plano';
import { ENTERRA_PE } from '../src/sim/tronco_grosso';
import type { ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { DESENHO_CENA, geometriaDoCenario, orientacaoDoEsquilo } from '../src/cenario_vivo_view';
import { DESENHO, geometriaDasFormas } from '../src/microfauna_view';
import { TRIANGULOS_CENA, TRIANGULOS_DESENHO } from './triangulos_bichos';
import { COMPRIMENTO_BICHO, desenharEsquilo, desenharRato, novaMalhaBicho, poseDoBicho } from '../src/bichos_forma';
import microDados from '../../dados/microfauna.json';

/**
 * R18e (operador, 2026-12-18): o lagostim e a lagartixa saem do jogo; o
 * esquilo e o rato ganham forma 3D; o esquilo some num buraco logo abaixo do
 * 1º galho e volta pelo mesmo buraco, descendo de cabeça para baixo.
 */
const DT = 1 / 30;
const dia: ContextoCena = { posicao: 0, noite: false };
const jog = (o: Partial<JogadorMicro> = {}): JogadorMicro => ({
  x: 15, z: 15, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false, ...o,
});

describe('R18e — sem lagostim e sem lagartixa', () => {
  it('as espécies, a escada, os nomes, o botão de teste e os dados não os têm', () => {
    for (const nome of ['lagostim', 'lagartixa']) {
      expect(ESPECIES_MICRO as readonly string[]).not.toContain(nome);
      expect(Object.keys(ESCADA)).not.toContain(nome);
      expect(Object.keys(NOME_ITEM)).not.toContain(nome);
      expect(Object.keys(DEFS_MICRO.especies)).not.toContain(nome);
      expect(JSON.stringify(microDados).toLowerCase()).not.toContain(nome);
    }
    // O CHAMAR (botão de teste) não os traz: rato, pássaro, sapo (e o peixe, com água).
    const mf = new Microfauna(7);
    const vazio: MundoMicro = { prof: () => 0, bioma: () => 'campo', junco: () => null };
    mf.chamar(0, 0, vazio);
    expect([...mf.bichos.values()].map((b) => b.esp).sort()).toEqual(['passaro', 'rato', 'sapo']);
  });
});

describe('R18e — as formas 3D', () => {
  it('o esquilo e o rato têm corpo, cabeça, cauda e quatro patas animadas (triângulos por desenho)', () => {
    for (const desenhar of [desenharEsquilo, desenharRato]) {
      const m = novaMalhaBicho();
      desenhar(m, 1, 2);
      const n = m.pos.length / 9;
      expect(n).toBeGreaterThan(98);
      expect(n).toBeLessThan(220);
      // Patas: os vértices com sinal ±1 (as duas diagonais); cauda: o peso de 0 a 1.
      const sinais = new Set<number>(), pesos: number[] = [];
      for (let i = 0; i < m.osso.length; i += 4) {
        // (na cauda, o terceiro número é o giro da pose esticada)
        if (m.osso[i + 2] !== 0 && m.osso[i + 3] === 0) sinais.add(m.osso[i + 2]);
        if (m.osso[i + 3] > 0) pesos.push(m.osso[i + 3]);
      }
      expect([...sinais].sort()).toEqual([-1, 1]);
      expect(Math.max(...pesos)).toBe(1);
      expect(Math.min(...pesos)).toBeLessThan(0.01);
    }
  });

  it('a cauda do esquilo é grande e em S (sobe, vai para trás e volta); a do rato é fina e comprida no chão', () => {
    const e = novaMalhaBicho();
    desenharEsquilo(e, 1, 2);
    let yMaxCauda = 0;
    for (let i = 0; i < e.pos.length / 3; i++) if (e.osso[i * 4 + 3] > 0) yMaxCauda = Math.max(yMaxCauda, e.pos[i * 3 + 1]);
    expect(yMaxCauda).toBeGreaterThan(0.7);
    const r = novaMalhaBicho();
    desenharRato(r, 1, 2);
    let yMax = 0, xMin = 0;
    for (let i = 0; i < r.pos.length / 3; i++) {
      if (r.osso[i * 4 + 3] <= 0) continue;
      yMax = Math.max(yMax, r.pos[i * 3 + 1]);
      xMin = Math.min(xMin, r.pos[i * 3]);
    }
    expect(yMax).toBeLessThan(0.11);
    expect(xMin).toBeLessThan(-0.7);
    expect(COMPRIMENTO_BICHO.rato).toBeGreaterThan(COMPRIMENTO_BICHO.esquilo);
  });

  it('mesma malha, sem chamada a mais: o cenário tem ico + esquilo + buraco; a microfauna ganha o rato', () => {
    const g = geometriaDoCenario();
    expect(g.getAttribute('position').count / 3).toBe(TRIANGULOS_CENA.ico + TRIANGULOS_CENA.esquilo + TRIANGULOS_CENA.buraco);
    expect(DESENHO_CENA).toEqual({ ico: 0, esquilo: 1, buraco: 2 });
    const f = geometriaDasFormas();
    expect(f.getAttribute('position').count / 3).toBe(
      TRIANGULOS_DESENHO.ico + TRIANGULOS_DESENHO.passaro + TRIANGULOS_DESENHO.sapo + TRIANGULOS_DESENHO.rato,
    );
    expect(f.getAttribute('aOsso').count).toBe(f.getAttribute('position').count);
    expect(DESENHO.rato).toBe(3);
  });

  it('as patas alternam andando e param paradas; a cauda sempre balança', () => {
    const a = poseDoBicho(0.1, 0.3, true, 2.5), b = poseDoBicho(0.3, 0.3, true, 2.5);
    expect(Math.sign(a.passada)).not.toBe(Math.sign(b.passada));
    expect(poseDoBicho(1, 0.3, false, 2.5).passada).toBe(0);
    const caudas = [0, 0.5, 1, 1.5, 2].map((t) => poseDoBicho(t, 0.3, false, 2).cauda);
    expect(Math.max(...caudas) - Math.min(...caudas)).toBeGreaterThan(0.1);
  });
});

describe('R18e — o 1º galho vem da árvore real', () => {
  it('o encaixe da copa na malha do tronco, na escala da árvore, menos o pé enterrado', () => {
    const asset: AssetPlanoFlora = {
      meshes: { Troncos_Mata_0: { tri: 10, y0: 0, y1: 12, peY: 0.4, peR: 0.5, encY: 5 }, Folhas_Mata_0: { tri: 10 } },
    };
    const a: ArvoreMapa = { x: 3.2, z: 4.1, nivel: 1, especie: 'mata', altura: 1.5, raio: 0.95, giro: 0, tom: 0, porte: 0.8 };
    const sy = ESCALA_ARVORE.mata * ESCALA_FLORA * 1.22 * 0.8;
    expect(galhoDaArvore(asset, a)).toBeCloseTo(5 * sy - ENTERRA_PE * 0.4 * sy - 0.02, 9);
    // Sem a malha da espécie: o mundo não sabe (o esquilo usa o `galho_m` dos dados).
    expect(galhoDaArvore(asset, { ...a, especie: 'tilia' })).toBeNull();
  });
});

describe('R18e — o esquilo entra no buraco logo abaixo do 1º galho e volta por ele', () => {
  const mundoCom = (galho: number | undefined): MundoCena => ({
    prof: () => 0, bioma: () => 'floresta', junco: () => null,
    tronco: (x, z) => ({ x: Math.round(x / 8) * 8, z: Math.round(z / 8) * 8, raio: 0.35, ...(galho !== undefined ? { galho } : {}) }),
  });
  const umEsquilo = (galho: number | undefined): { c: CenarioVivo; s: Ser; m: MundoCena } => {
    const m = mundoCom(galho);
    const c = new CenarioVivo(5);
    c.refazer(0, 0, m, dia);
    const s = [...c.seres.values()].find((x) => x.esp === 'esquilo')!;
    return { c, s, m };
  };
  const B = DEFS_CENA.esquilo.buraco;

  it('para abaixo do 1º galho, nunca acima — também na árvore baixa e sem o galho do mundo', () => {
    for (const galho of [3.4, 1.1, undefined]) {
      const { c, s, m } = umEsquilo(galho);
      const g = galho ?? DEFS_CENA.esquilo.galho_m;
      expect(s.trG).toBeCloseTo(alturaDoBuraco(g), 9);
      expect(s.trG).toBeLessThan(g);
      c.passo(DT, jog({ x: s.x + 1, z: s.z, movendo: true }), dia, m);
      let max = 0;
      for (let k = 0; k < 30 * 8; k++) {
        c.passo(DT, jog({ x: s.casaX + 3, z: s.casaZ }), dia, m);
        max = Math.max(max, s.sobe);
      }
      expect(max).toBeLessThanOrEqual(s.trG + 1e-9);
      expect(s.sobe).toBeCloseTo(paradaNoTronco(s), 9);
      expect(s.toca).toBe(1);
    }
    expect(alturaDoBuraco(3.4)).toBeCloseTo(3.4 - B.abaixo_m, 9);
  });

  it('o círculo escuro aparece só na hora (no fim da subida) e some depois que ele entra', () => {
    const { c, s, m } = umEsquilo(3.4);
    const perto = (): JogadorMicro => jog({ x: s.casaX + 3, z: s.casaZ });
    c.passo(DT, jog({ x: s.x + 1, z: s.z, movendo: true }), dia, m);
    let entrouCom = -1, maxAntes = 0;
    for (let k = 0; k < 30 * 8; k++) {
      c.passo(DT, perto(), dia, m);
      if (s.sobe < paradaNoTronco(s) - DEFS_CENA.esquilo.sobe_ms * B.aparece_s - 0.06) maxAntes = Math.max(maxAntes, s.buraco);
      if (entrouCom < 0 && s.toca > 0) entrouCom = s.buraco;
    }
    expect(maxAntes).toBe(0);
    // Ele só começa a entrar com o círculo inteiro.
    expect(entrouCom).toBe(1);
    // Dentro: o círculo já sumiu (ela perto, ele não sai).
    expect(s.toca).toBe(1);
    expect(s.buraco).toBe(0);
  });

  it('volta saindo pelo mesmo buraco (o círculo reaparece) e desce de cabeça para baixo', () => {
    const { c, s, m } = umEsquilo(3.4);
    c.passo(DT, jog({ x: s.x + 1, z: s.z, movendo: true }), dia, m);
    for (let k = 0; k < 30 * 6; k++) c.passo(DT, jog({ x: s.casaX + 3, z: s.casaZ }), dia, m);
    expect(s.toca).toBe(1);
    const entrada = { x: s.x, z: s.z, sobe: s.sobe, ang: s.ang };
    // Subindo e entrando: de cabeça para cima, de frente para a casca.
    expect(orientacaoDoEsquilo(s, 0).incl).toBeCloseTo(Math.PI / 2, 9);
    const longe = (): JogadorMicro => jog({ x: s.casaX + 15, z: s.casaZ });
    let saiu = false, circuloAntes = -1, tocaAntes = 1, viuCabecaBaixo = false, desceu = false;
    for (let k = 0; k < 30 * (DEFS_CENA.esquilo.seguro_s + 6); k++) {
      c.passo(DT, longe(), dia, m);
      if (s.saindo && !saiu) {
        saiu = true;
        // Sai do mesmo lugar: a mesma altura e o mesmo lado do tronco.
        expect(s.x).toBeCloseTo(entrada.x, 9);
        expect(s.z).toBeCloseTo(entrada.z, 9);
        expect(s.sobe).toBeCloseTo(entrada.sobe, 9);
        expect(s.ang).toBe(entrada.ang);
      }
      if (s.saindo && s.toca < tocaAntes && circuloAntes < 0) circuloAntes = s.buraco;
      tocaAntes = s.toca;
      if (s.estado === 'livre' && s.sobe > 0) {
        const or = orientacaoDoEsquilo(s, 0);
        if (or.incl < -1.5 && or.desce) viuCabecaBaixo = true;
        if (s.sobe < entrada.sobe - 0.3) desceu = true;
      }
    }
    expect(saiu).toBe(true);
    // O círculo aparece inteiro antes de ele sair.
    expect(circuloAntes).toBe(1);
    expect(viuCabecaBaixo).toBe(true);
    expect(desceu).toBe(true);
    expect(s.ang).toBe(entrada.ang);
  });

  it('na tempestade se abriga no buraco (nasce dentro, sem o círculo)', () => {
    const m = mundoCom(3);
    const c = new CenarioVivo(5);
    c.passo(DT, jog({ x: 0, z: 0 }), dia, m);
    const ids = [...c.seres.values()].filter((s) => s.esp === 'esquilo').map((s) => s.id);
    expect(ids.length).toBeGreaterThan(0);
    const tempestade = { chuva: 1, tempestade: 1, vento: 1, neve: 0, neblina: 0, calor: 0 };
    const c2 = new CenarioVivo(5);
    for (let k = 0; k < 30 * 10; k++) c2.passo(DT, jog({ x: 0, z: 0 }), { ...dia, clima: tempestade }, m);
    const dentro = [...c2.seres.values()].filter((s) => s.esp === 'esquilo' && s.toca === 1);
    expect(dentro.length).toBeGreaterThan(0);
    for (const s of dentro) {
      expect(s.sobe).toBeCloseTo(paradaNoTronco(s), 9);
      expect(s.trG).toBeLessThan(3);
    }
  });
});
