import { describe, expect, it } from 'vitest';
import { florestaLonga } from '../src/sim/mapa/campo';
import { biomaDaCelula } from '../src/sim/mapa/habitat';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { BIOMAS_DO_TELEPORTE, OUTRO_LUGAR, PARTES_DA_MATA, PARTES_DA_MONTANHA, PARTES_DA_TERRA, candidatoDoBioma, ehDoBioma, type BiomaDoTeleporte, type LugarDoBioma, type ParteDaMata } from '../src/sim/mapa/lugares_bioma';
import { cachoeirasNaArea } from '../src/sim/mapa/cachoeiras';
import { gerarJanela } from '../src/sim/mapa/janela';
import { mataEm } from '../src/sim/mapa/mata_zonas';
import { terraNua } from '../src/sim/mapa/terra_nua';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaFixaEm, lagoDoRelevo } from '../src/sim/mapa/relevo';
import { CORREDEIRA_INICIO } from '../src/sim/agua_fluidez';
import { colisoresDe, type Colisor } from '../src/sim/contato';
import { pontoLivre, type PontoXZ } from '../src/sim/saida_a_pe';
import { v2 } from '../src/sim/vec';
import { chaoEmVolta } from './apoio/janela_do_jogo';

/** O TELEPORTE: um botão por bioma; cada toque, outro lugar dele, de onde ela anda (o próprio `Corpo` ensaia, no chão da janela de lá). */

/** Toques seguidos no mesmo botão, como o jogo os faz: candidato, janela, ponto; lugar sem ponto é descartado. */
function toques(bioma: BiomaDoTeleporte, semente: number, quantos: number, vez = 0): { l: LugarDoBioma; p: PontoXZ }[] {
  const [x, z] = inicioDoMundo(semente), vistos: PontoXZ[] = [], foi: { l: LugarDoBioma; p: PontoXZ }[] = [];
  let de: PontoXZ = { x, z };
  for (let t = 0; t < quantos + 2 && foi.length < quantos; t++) {
    const l = candidatoDoBioma(bioma, semente, de, vistos, vez + foi.length)!;
    expect(l, `${bioma} ${semente}`).not.toBeNull();
    const conta = pontoLivre(chaoEmVolta(l.x, l.z, semente), l, l.raio, (a, b) => ehDoBioma(l, a, b, semente));
    let r = conta.next();
    while (!r.done) r = conta.next();
    vistos.push(r.value ?? l);
    if (r.value) foi.push({ l, p: (de = r.value) });
  }
  return foi;
}

function confere(foi: { l: LugarDoBioma; p: PontoXZ }[], semente: number, quantos: number): void {
  expect(foi).toHaveLength(quantos);
  foi.forEach(({ l, p }, i) => {
    expect(ehDoBioma(l, p.x, p.z, semente)).toBe(true);
    expect(aguaFixaEm(p.x, p.z, semente)).toBeNull();
    // O candidato fica a `OUTRO_LUGAR` dos já vistos; o ponto exato, dentro do raio dele.
    for (const v of foi.slice(0, i)) expect(Math.hypot(v.p.x - p.x, v.p.z - p.z)).toBeGreaterThan(OUTRO_LUGAR - l.raio);
  });
}

describe('cada toque, outro lugar do bioma, de onde ela anda', () => {
  const casos = [42, 7, 2024].flatMap((s) => BIOMAS_DO_TELEPORTE.filter((b) => b !== 'montanha' && b !== 'cachoeira' && b !== 'corredeira').map((b) => [b, s] as const));
  it.each(casos)('%s, semente %i', (bioma, semente) => confere(toques(bioma, semente, 2), semente, 2));

  it.each([42, 7, 1234, 99, 2026])('lago, semente %i: cada toque é um lago de verdade, com o fundo dele, e não a lagoa de um rio', (semente) => {
    const [x, z] = inicioDoMundo(semente), vistos: PontoXZ[] = [];
    let de: PontoXZ = { x, z };
    for (let t = 0; t < 4; t++) {
      const l = candidatoDoBioma('lago', semente, de, vistos)!;
      let perto = -Infinity;
      for (let k = 0; k < 24; k++) for (const d of [2.5, 5]) perto = Math.max(perto, lagoDoRelevo(l.x + d * Math.cos(k * 0.2618), l.z + d * Math.sin(k * 0.2618), semente)?.contorno ?? -1);
      expect(perto).toBeGreaterThan(0);
      vistos.push((de = l));
    }
  });

  it.each([42, 7, 1, 99, 2026, 20261130])('mata, semente %i: leva ao meio de uma floresta longa, cercada de mata a 40 u para os quatro lados', (semente) => {
    const [x, z] = inicioDoMundo(semente), l = candidatoDoBioma('mata', semente, { x, z })!;
    for (const [a, b] of [[0, 0], [40, 0], [-40, 0], [0, 40], [0, -40]]) expect(florestaLonga(l.x + a, l.z + b, semente)).toBe(1);
    expect(biomaDaCelula(l.x, l.z, semente)).toBe('floresta');
  });

  it.each([42, 7, 20261130])('mata, semente %i: cada toque é uma das cinco, e as árvores em volta são as dela', (semente) => {
    const [x, z] = inicioDoMundo(semente);
    let de: PontoXZ = { x, z };
    const vistos: PontoXZ[] = [];
    for (let vez = 0; vez < 7; vez++) {
      const l = candidatoDoBioma('mata', semente, de, vistos, vez)!;
      expect(l.parte).toBe(PARTES_DA_MATA[vez % 5]);
      const [x0, z0] = [l.x, l.z].map((v) => 16 * Math.floor((v - 32) / 16)), conta = new Map<string, number>();
      for (const t of gerarVegetacao(gerarJanela(x0, z0, semente), semente, { densidade: DENSIDADE_ARVORES_JOGO }).arvores) {
        if (Math.hypot(t.x - l.x, t.z - l.z) < 18) conta.set(t.especieF1 ?? t.especie, (conta.get(t.especieF1 ?? t.especie) ?? 0) + 1);
      }
      const dona = { betulal: 'betula', salgueiral: 'salgueiro', encosta: 'conifera', castanhal: 'castanheiro', carvalhal: 'carvalho' }[l.parte as ParteDaMata];
      // São umas 35 árvores: a dona é a mais comum, ou empata por uma ou duas.
      expect(conta.get(dona), JSON.stringify([l, ...conta])).toBeGreaterThanOrEqual(Math.max(...conta.values()) - 2);
      // O ponto exato também é dela: a procura do chão livre não sai para a mata do lado.
      for (let a = -20; a <= 20; a += 5) for (let b = -20; b <= 20; b += 5) if (ehDoBioma(l, l.x + a, l.z + b, semente)) expect(mataEm(l.x + a, l.z + b, semente)).toBe(l.parte);
      expect(vistos.every((v) => Math.hypot(v.x - l.x, v.z - l.z) >= OUTRO_LUGAR)).toBe(true);
      vistos.push(de = l);
    }
  });

  it.each([42, 7, 1234, 2026])('terra, semente %i: uma vez a trilha de bicho da mata, outra a clareira do campo, em terra à mostra', (semente) => {
    const [x, z] = inicioDoMundo(semente), vistos: PontoXZ[] = [];
    let de: PontoXZ = { x, z };
    for (let vez = 0; vez < 4; vez++) {
      const l = candidatoDoBioma('terra', semente, de, vistos, vez)!;
      expect(l.parte).toBe(PARTES_DA_TERRA[vez % 2]);
      expect(terraNua(l.x, l.z, semente)).toBeGreaterThan(0.9);
      expect(biomaDaCelula(l.x, l.z, semente)).toBe(vez % 2 ? 'planicie' : 'floresta');
      vistos.push((de = l));
    }
  });

  // A rocha é cara: uma parte da montanha por caso.
  const daMontanha = [42, 7].flatMap((s) => PARTES_DA_MONTANHA.map((p, i) => [p, s, i] as const));
  it.each(daMontanha)('montanha (%s), semente %i', (parte, semente, vez) => {
    const foi = toques('montanha', semente, 1, vez);
    confere(foi, semente, 1);
    expect(foi[0].l.parte).toBe(parte);
  }, 60_000);

  it.each([42, 7, 2024, 1, 99])('corredeira, semente %i: cada toque é a beira de um rio que desce depressa', (semente) => {
    const foi = toques('corredeira', semente, 2);
    confere(foi, semente, 2);
    for (const { l } of foi) {
      const agua = aguaFixaEm(l.mira!.x, l.mira!.z, semente)!;
      expect(agua.tipo).toBe('rio');
      expect(agua.declive).toBeGreaterThan(CORREDEIRA_INICIO);
      expect(Math.hypot(l.mira!.x - l.x, l.mira!.z - l.z)).toBeLessThanOrEqual(5.01);
    }
  }, 60_000);

  it.each([42, 7])('cachoeira, semente %i', (semente) => confere(toques('cachoeira', semente, 2), semente, 2), 60_000);

  it.each([42, 7, 2])('cachoeira, semente %i: um toque leva à de degraus, ou à mais alta que não é coluna, e o outro à coluna', (semente) => {
    const m = primeiraMontanha(semente), coluna = (vez: number): boolean => {
      const l = candidatoDoBioma('cachoeira', semente, m, [], vez)!, b = l.mira!;
      const q = cachoeirasNaArea(b.x - 1, b.z - 1, b.x + 1, b.z + 1, semente).find((c) => c.linha[0][0] === b.x && c.linha[0][1] === b.z)!;
      if (q.aperta) expect(q.alto).toBeGreaterThanOrEqual(3);
      return q.aperta;
    };
    expect(coluna(0)).toBe(false);
    expect(coluna(1)).toBe(true);
  }, 60_000);

  // Os cumes são poucos: acabados, volta o mais antigo, e a parte nunca some da rotação.
  it.each([11, 99, 42])('montanha, semente %i: em 20 toques as quatro partes seguem em ordem, sempre longe de onde ela está', (semente) => {
    const vistos: PontoXZ[] = [];
    let de: PontoXZ = { x: 0, z: 0 };
    for (let t = 0; t < 20; t++) {
      const l = candidatoDoBioma('montanha', semente, de, vistos, t)!;
      expect(l.parte).toBe(PARTES_DA_MONTANHA[t % 4]);
      expect(Math.hypot(l.x - de.x, l.z - de.z)).toBeGreaterThanOrEqual(OUTRO_LUGAR);
      vistos.push((de = l));
    }
  }, 60_000);
});

describe('o ponto ruim é recusado', () => {
  it('cercada de pedras ela não fica: o ponto sai da cerca, e sem outro não há ponto', () => {
    const s = 42, l = toques('campo', s, 1)[0].p, chao = chaoEmVolta(l.x, l.z, s), px = chao.mundo.celulaPx;
    const livre = (raio: number, serve = (_x: number, _z: number): boolean => true): PontoXZ | null => {
      const conta = pontoLivre(chao, l, raio, serve);
      let r = conta.next();
      while (!r.done) r = conta.next();
      return r.value;
    };
    expect(livre(1)).not.toBeNull();
    expect(livre(1, () => false)).toBeNull();
    // Uma volta de pedras altas, encostadas, a 4 u do ponto.
    const o = chao.mundo.origem, cerca = Array.from({ length: 24 }, (_, i): Colisor => {
      const a = (i * Math.PI) / 12, p = v2((l.x + 4 * Math.cos(a) - o.x) * px, (l.z + 4 * Math.sin(a) - o.y) * px);
      return { tipo: 'pedra', a: p, b: p, raio: 0.8 * px, altura: 9 };
    });
    colisoresDe(chao.mundo).definir('cerca', cerca);
    expect(livre(1)).toBeNull();
    const fora = livre(12)!;
    expect(Math.hypot(fora.x - l.x, fora.z - l.z)).toBeGreaterThan(4);
  }, 60_000);

  // Lugares bons que um ensaio curto recusava.
  it.each([[11, -30, 140], [12345, 60, 180]])('na serra aberta (semente %i) o candidato serve', (s, x, z) => {
    const conta = pontoLivre(chaoEmVolta(x, z, s), { x, z }, 3, () => true);
    let r = conta.next();
    while (!r.done) r = conta.next();
    expect(r.value).not.toBeNull();
  }, 60_000);
});
