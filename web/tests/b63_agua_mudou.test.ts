import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { aguaSobreSelo, campoAguaDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { bordaDaGrade, consultasComSelos } from '../src/sim/agua_editada';
import { Microfauna, habitatEm, type Bicho, type ContextoMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';
import { juncoMaisPerto } from '../src/sim/mapa/abrigo_junco';
import { SELO_RELEVO, aplicarEdicoes, crateras, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { crescerDaGramaNaArea } from '../src/sim/mapa/grama_chunk';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';

const ctx: ContextoMicro = { estacao: 0, noite: true, dias: 0, come: () => false, comFome: false };
const PASSO = 1 / 15;

/** A janela em volta do selo da semente, com as consultas que o jogo dá aos bichos. */
function cena(semente: number) {
  const [ox, oz] = origemDoSelo(semente);
  const mapa = gerarJanela(ox, oz, semente);
  const agua = campoAguaDaJanela(mapa, aguaJson);
  const selos: EdicaoRelevo[] = [];
  const prof = (x: number, z: number): number => {
    const c = { x: Math.floor(x - mapa.origem[0]), y: Math.floor(z - mapa.origem[1]) };
    return agua.dentro(c) ? agua.agua[agua.indice(c)] : 0;
  };
  const areas = new Map<string, ReturnType<typeof crescerDaGramaNaArea>>();
  const grama = (x: number, z: number): number => {
    const x0 = Math.floor(x / 32) * 32, z0 = Math.floor(z / 32) * 32, chave = `${x0}:${z0}`;
    if (!areas.has(chave)) areas.set(chave, crescerDaGramaNaArea(x0, z0, 32, 32, semente));
    return areas.get(chave)!.crescer(x, z);
  };
  const m: MundoMicro = {
    ...consultasComSelos({
      prof,
      borda: (x, z) => aguaComBordaEm(x, z, semente).borda,
      junco: (x, z, raio) => juncoMaisPerto(x, z, raio, semente),
      lama: (x, z) => (grama(x, z) < 0.44 ? 0.5 : 0),
    }, () => selos, () => crateras(selos)),
    bioma: () => 'planicie',
  };
  return { mapa, agua, prof, m, selos };
}

type Cena = ReturnType<typeof cena>;
const bichosDaAgua = (mf: Microfauna): Bicho[] => [...mf.bichos.values()].filter((b) => b.esp === 'sapo' || b.esp === 'peixe');

/** O sapo tem água à vista a até 3 m (e não está no fundo dela); o peixe está na água. */
function noLugar(c: Cena, b: Bicho): boolean {
  if (b.esp === 'peixe') return c.prof(b.casaX, b.casaZ) > 0.03;
  if (c.prof(b.casaX, b.casaZ) > 0.45) return false;
  for (let r = 0; r <= 3; r += 0.5) for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    if (c.prof(b.casaX + Math.cos(a) * r, b.casaZ + Math.sin(a) * r) > 0.03) return true;
  }
  return false;
}

/** Os lugares da janela com sapo ou peixe, longe da borda dela. */
function lugares(c: Cena, semente: number): Bicho[] {
  const mf = new Microfauna(semente), out: Bicho[] = [];
  const [ox, oz] = c.mapa.origem;
  for (let i = Math.ceil((ox + 16) / 5); i < (ox + c.mapa.largura - 16) / 5; i++) {
    for (let k = Math.ceil((oz + 16) / 5); k < (oz + c.mapa.altura - 16) / 5; k++) {
      out.push(...mf.daCelula(i, k, c.m, ctx).filter((b) => (b.esp === 'sapo' || b.esp === 'peixe') && b.id.endsWith(':0')));
    }
  }
  return out;
}

/** O jogo parado a 9 m do lugar por `s` segundos, com a água escorrendo. */
function jogar(c: Cena, mf: Microfauna, em: { x: number; z: number }, s: number): void {
  const j: JogadorMicro = { x: em.x + 9, z: em.z, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true };
  for (let t = 0; t < s; t += PASSO) {
    c.agua.passo(PASSO);
    mf.passo(PASSO, j, ctx, c.m, null);
  }
}

describe('B63 — a cratera ou o aterro muda a água, e os bichos dela vão junto', () => {
  const soma = { fora: 0, novos: 0 };
  it.each([42, 7, 1234, 9001])('semente %i: nenhum sapo ou peixe fica no lugar que secou ou afundou', (semente) => {
    const alvos = lugares(cena(semente), semente);
    expect(alvos.length).toBeGreaterThan(0);
    for (const b of alvos.filter((_, n) => n % Math.ceil(alvos.length / 4) === 0)) {
      for (const tipo of ['cratera', 'aterro'] as const) {
        const c = cena(semente);
        const mf = new Microfauna(semente);
        jogar(c, mf, { x: b.casaX, z: b.casaZ }, 2);
        const secoAntes = (x: number, z: number): boolean => aguaComBordaEm(x, z, semente).borda < 0;
        // Dois selos no lugar: a cratera na margem enche com o rio; o aterro a seca.
        for (let n = 0; n < 2; n++) {
          const selo: EdicaoRelevo = { x: b.casaX, z: b.casaZ, ...SELO_RELEVO[tipo] };
          c.selos.push(selo);
          aplicarEdicoes(c.mapa.relevo!, c.selos);
          aguaSobreSelo(c.agua, c.mapa, selo);
        }
        soma.fora += bichosDaAgua(mf).length;
        jogar(c, mf, { x: b.casaX, z: b.casaZ }, 45);
        const errados = bichosDaAgua(mf).filter((q) => !noLugar(c, q)).map((q) => `${tipo} ${q.id} em ${q.casaX.toFixed(1)}, ${q.casaZ.toFixed(1)}`);
        expect(errados).toEqual([]);
        soma.novos += bichosDaAgua(mf).filter((q) => q.esp === 'peixe' && secoAntes(q.casaX, q.casaZ)).length;
      }
    }
  });

  it('a cratera cheia é água de peixe e de sapo; a água da grade que seca deixa de ser', () => {
    // Um lago de grade de 5 m de raio aberto no meio do campo.
    let cheia = true;
    const selo = { x: 0, z: 0, raio: 5, altura: -1.2 };
    const mapa = { prof: (x: number, z: number) => (cheia && Math.hypot(x, z) < 2.4 ? 0.3 : 0), borda: () => -Infinity, junco: () => null, lama: () => 0 };
    const m: MundoMicro = { ...consultasComSelos(mapa, () => [selo], () => [selo]), bioma: () => 'planicie' };
    expect(habitatEm(m, 0, 0)).toBe('raso');
    expect(habitatEm({ ...m, borda: mapa.borda }, 0, 0)).toBe('beira');
    expect(bordaDaGrade(mapa.prof, 0, 0)).toBeGreaterThan(1);
    const vistos = { sapo: 0, peixe: 0 };
    for (let semente = 1; semente <= 60; semente++) {
      cheia = true;
      const mf = new Microfauna(semente);
      mf.refazer(0, 0, m, ctx);
      for (const b of bichosDaAgua(mf)) vistos[b.esp as 'sapo' | 'peixe']++;
      cheia = false;
      mf.refazer(0, 0, m, ctx);
      expect(bichosDaAgua(mf)).toEqual([]);
    }
    expect(vistos.sapo).toBeGreaterThan(0);
    expect(vistos.peixe).toBeGreaterThan(0);
  });

  it('longe de cratera e aterro nada é relido', () => {
    let lidos = 0;
    const m: MundoMicro = { prof: () => { lidos++; return 0; }, bioma: () => 'planicie', junco: () => null, aguaMudou: () => false };
    const mf = new Microfauna(42);
    mf.refazer(0, 0, m, ctx);
    const antes = lidos;
    mf.refazer(0, 0, m, ctx);
    expect(lidos).toBe(antes);
  });

  it('houve bichos na água mexida, e a água nova ganhou peixe', () => {
    expect(soma.fora).toBeGreaterThan(20);
    expect(soma.novos).toBeGreaterThan(0);
  });
});
