import { describe, expect, it } from 'vitest';
import { resumoDaFlora } from '../src/sim/flora_plano';
import { COMIDAS, ESPECIES_FRUTO, PASSO_FRUTO, estadoAgora, fenologiaDe } from '../src/sim/frutos';
import { climaEm } from '../src/sim/mapa/beira_plantas';
import { elevacao, florestaLonga } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { MATA_ZONAS, arvoreDaZona, arvoresNaZona, chaoDaZona, florNaMata, mataDaFloresta, mataEm, pisoDaMata, porteNaMata, sombraNaZona, tomNaMata, zonaEm, type Mata } from '../src/sim/mapa/mata_zonas';
import { pesoDaMontanha } from '../src/sim/mapa/montanha';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { floraDoJogo } from './apoio/flora';

const SEMENTES = [42, 7, 1, 99, 2026, 20261130];
const DONA: Record<Mata['nome'], string> = { carvalhal: 'carvalho', castanhal: 'castanheiro', betulal: 'betula', salgueiral: 'salgueiro', encosta: 'conifera' };
const nomeDa = (t: { especie?: string; especieF1?: string }): string => t.especieF1 ?? t.especie ?? 'mata';
const NOMES = Object.keys(DONA) as Mata['nome'][];

/** O ponto é de uma mata da floresta longa, longe da montanha? */
const naLonga = (x: number, z: number, s: number): boolean => florestaLonga(x, z, s) === 1 && pesoDaMontanha(x, z, s) === 0 && climaEm(x, z, s).mata > 0.9;

/** O meio de um quadro de 48 u todo de uma mata só (a janela de 80 em volta dele começa num chunk). */
function quadroDe(nome: Mata['nome'], s: number): [number, number] | null {
  for (let r = 0; r < 45; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const x = i * 32 + 8, z = j * 32 + 8;
    if ([-24, -8, 8, 24].every((a) => [-24, -8, 8, 24].every((b) => mataEm(x + a, z + b, s) === nome && naLonga(x + a, z + b, s)))) return [x, z];
  }
  return null;
}

describe('FV1: as matas da floresta longa', () => {
  it.each(SEMENTES)('toda semente tem as cinco, em manchas largas, cada uma no lugar dela (semente %i)', (s) => {
    const conta = Object.fromEntries(NOMES.map((n) => [n, 0])) as Record<Mata['nome'], number>;
    let total = 0, igual = 0;
    for (let z = -900; z < 900; z += 30) for (let x = -900; x < 900; x += 30) {
      if (!naLonga(x, z, s)) continue;
      const { nome } = mataDaFloresta(x, z, s), h = elevacao(x, z, s);
      total++;
      conta[nome]++;
      if (mataDaFloresta(x + 15, z, s).nome === nome) igual++;
      if (h > 0.56) expect(nome).toBe('encosta');
      if (h < 0.5) expect(nome).not.toBe('encosta');
      if (h > 0.23) expect(nome).not.toBe('salgueiral');
    }
    for (const n of NOMES) expect(conta[n] / total, `${n} ${JSON.stringify(conta)}`).toBeGreaterThan(0.03);
    expect(igual / total).toBeGreaterThan(0.75);
  });

  it.each(NOMES)('no(a) %s a dona manda nas árvores, em mais de uma semente', (nome) => {
    let achou = 0;
    for (const s of SEMENTES) {
      const q = quadroDe(nome, s);
      if (!q) continue;
      achou++;
      const [x, z] = q, arvores = gerarVegetacao(gerarJanela(x - 40, z - 40, s), s, { densidade: 0.18 }).arvores
        .filter((t) => Math.abs(t.x - x) < 24 && Math.abs(t.z - z) < 24 && zonaEm(t.x, t.z, s).luz < 0.14);
      const conta = (e: string): number => arvores.filter((t) => nomeDa(t) === e).length;
      expect(arvores.length, `semente ${s}`).toBeGreaterThan(20);
      for (const e of new Set(arvores.map(nomeDa))) if (e !== DONA[nome]) expect(conta(DONA[nome]), `${nome}, semente ${s}: ${e}`).toBeGreaterThan(conta(e));
      expect(conta(DONA[nome]) / arvores.length, `${nome}, semente ${s}`).toBeGreaterThan(nome === 'salgueiral' ? 0.42 : 0.5);
    }
    expect(achou).toBeGreaterThan(1);
  }, 40_000);

  it('no bosque fechado de cada mata, a segunda árvore mais comum não chega a três quartos da dona', () => {
    for (const nome of NOMES) {
      const [x, z] = quadroDe(nome, 42)!, zona = zonaEm(x, z, 42), mata = mataDaFloresta(x, z, 42), conta = new Map<string, number>();
      const no = { ...zona.no!, longa: 1, mata, dona: mata.dona, companheira: mata.companheira };
      for (let b = -320; b < 320; b++) for (let a = -320; a < 320; a++) {
        const { especie } = arvoreDaZona({ ...zona, peso: 1, luz: 0, no }, a, b, 42)!;
        conta.set(especie, (conta.get(especie) ?? 0) + 1);
      }
      const [[primeira, n], [, m]] = [...conta].sort((p, q) => q[1] - p[1]);
      expect(primeira).toBe(DONA[nome]);
      expect(m / n, `${nome} ${JSON.stringify([...conta])}`).toBeLessThan(0.75);
    }
  });

  it('o salgueiro, a copa mais cara, não se amontoa: em todo quadro de 8 ele fica com dois quartos, nem sempre os mesmos', () => {
    const [x, z] = quadroDe('salgueiral', 42)!, zona = { ...zonaEm(x, z, 42), peso: 1, luz: 0 };
    const no = { ...zona.no!, longa: 1, mata: mataDaFloresta(x, z, 42), dona: 'salgueiro', companheira: 'arvoreta' } as const, desenhos = new Set<string>();
    for (let k = -20; k < 20; k++) for (let i = -20; i < 20; i++) {
      const dele = [0, 0, 0, 0];
      for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) if (arvoreDaZona({ ...zona, no }, i * 8 + a, k * 8 + b, 42)!.especie === 'salgueiro') dele[(a >> 2) + 2 * (b >> 2)]++;
      expect([...dele].sort((p, q) => p - q)).toEqual([0, 0, 16, 16]);
      desenhos.add(dele.join());
    }
    // Deitados, em pé e em diagonal: não faz listra.
    expect(desenhos.size).toBe(6);
  });

  it('a bétula deixa a luz passar e o salgueiral é mais úmido que o castanhal, sem virar clareira', () => {
    const efeito = (x: number, z: number, s: number) => {
      const { luz } = zonaEm(x, z, s);
      return { luz, flor: florNaMata(x, z, s), porte: porteNaMata(x, z, s), tom: tomNaMata(x, z, s), sombra: sombraNaZona(1, x, z, s), samambaia: chaoDaZona('samambaia', x, z, s), folhas: Number(pisoDaMata(x, z, s) === 'folhas') };
    };
    const lidas = Object.fromEntries(NOMES.map((nome) => [nome, SEMENTES.flatMap((s) => {
      const q = quadroDe(nome, s), pontos: ReturnType<typeof efeito>[] = [];
      if (q) for (let b = -20; b <= 20; b += 4) for (let a = -20; a <= 20; a += 4) pontos.push(efeito(q[0] + a, q[1] + b, s));
      return pontos;
    })]));
    const media = (nome: Mata['nome'], f: (q: ReturnType<typeof efeito>) => number): number => lidas[nome].reduce((t, q) => t + f(q), 0) / lidas[nome].length;
    // O que se vê: no betulal mais flor, capim mais alto e chão mais claro; no salgueiral, mais samambaia e chão mais fundo.
    expect(media('betulal', ({ flor }) => flor)).toBeGreaterThan(2 * media('carvalhal', ({ flor }) => flor));
    expect(media('betulal', ({ porte }) => porte)).toBeGreaterThan(media('carvalhal', ({ porte }) => porte) + 0.04);
    expect(media('betulal', ({ tom }) => tom)).toBeGreaterThan(media('carvalhal', ({ tom }) => tom) + 0.4);
    expect(media('betulal', ({ sombra }) => sombra)).toBeLessThan(media('carvalhal', ({ sombra }) => sombra) - 0.15);
    expect(media('salgueiral', ({ samambaia }) => samambaia)).toBeGreaterThan(1.5 * media('castanhal', ({ samambaia }) => samambaia));
    expect(media('salgueiral', ({ tom }) => tom)).toBeLessThan(media('castanhal', ({ tom }) => tom) - 0.05);
    // A folha caída forra o chão seco das três; no salgueiral úmido, quase nenhuma.
    for (const n of ['betulal', 'castanhal', 'carvalhal'] as const) expect(media(n, ({ folhas }) => folhas), n).toBeGreaterThan(0.25);
    expect(media('salgueiral', ({ folhas }) => folhas)).toBeLessThan(0.2);
    // A luz filtrada pinta o chão, mas não conta como aberto: a copa continua fechada.
    expect(media('betulal', (q) => Number(q.luz > 0.14))).toBeLessThan(0.3);
  });

  it('o betulal é mais cheio de árvore que o carvalhal, e o salgueiral tem menos muda e mais salgueiro adulto que a mata comum', () => {
    const arvoresDe = (nome: Mata['nome']) => SEMENTES.flatMap((s) => {
      const q = quadroDe(nome, s);
      return !q ? [] : [gerarVegetacao(gerarJanela(q[0] - 40, q[1] - 40, s), s, { densidade: 0.18 }).arvores.filter((t) => Math.abs(t.x - q[0]) < 24 && Math.abs(t.z - q[1]) < 24 && zonaEm(t.x, t.z, s).luz < 0.14)];
    });
    const noMesmoBosque = (nome: Mata['nome']): number => {
      const [x, z] = quadroDe(nome, 42)!, zona = zonaEm(x, z, 42);
      return arvoresNaZona({ ...zona, peso: 1, longa: 1, clareira: 0, trilha: 0, no: { ...zona.no!, mata: mataDaFloresta(x, z, 42) } });
    };
    expect(noMesmoBosque('betulal')).toBeGreaterThan(1.15 * noMesmoBosque('carvalhal'));
    expect(noMesmoBosque('salgueiral')).toBeLessThan(0.9 * noMesmoBosque('carvalhal'));
    const salgueiros = arvoresDe('salgueiral').flat().filter((t) => t.especie === 'salgueiro'), daFaixa = (n: number): number => salgueiros.filter((t) => t.faixaPorte === n).length / salgueiros.length;
    expect(salgueiros.length).toBeGreaterThan(100);
    expect(daFaixa(0), 'mudas').toBeLessThan(0.1);
    expect(daFaixa(2) + daFaixa(3), 'adultos').toBeGreaterThan(0.75);
  }, 30_000);

  const resumo = resumoDaFlora(floraDoJogo());
  /** O que há para comer num quadro de 64 (a pinha e o tóxico não contam): ao todo, e maduro no meio do verão e do outono; por fim, o abrigo. */
  function comidaEm([x, z]: [number, number], s: number): number[] {
    const soma = [0, 0, 0, 0];
    for (const c of prepararJanela(x - 40, z - 40, s, undefined, [], resumo, { semGrama: true }).floras!) {
      if (Math.abs(16 * c.cx + 8 - x) > 32 || Math.abs(16 * c.cz + 8 - z) > 32) continue;
      const p = c.flora.frutos;
      for (let o = 0; o < p.length; o += PASSO_FRUTO) {
        if (COMIDAS[ESPECIES_FRUTO[p[o + 10]]]?.scanner !== 'comestivel') continue;
        soma[0]++;
        [0.375, 0.625].forEach((ano, k) => { if (['maduro', 'chao'].includes(estadoAgora(fenologiaDe(p[o + 10])!, ano, p[o + 11] | 0, p[o], p[o + 2]).fase)) soma[1 + k]++; });
      }
      soma[3] += c.abrigos!.length;
    }
    return soma;
  }
  it.each(NOMES)('no(a) %s há quase tanto o que comer quanto na mata sem dona, no verão e no outono, e não falta abrigo', (nome) => {
    const sem = [0, 0, 0, 0], com = [0, 0, 0, 0];
    const quadros = SEMENTES.flatMap((s) => { const q = quadroDe(nome, s); return q ? [[q, s] as const] : []; }).slice(0, 3);
    for (const [q, s] of quadros) {
      try {
        MATA_ZONAS.ligada = false;
        comidaEm(q, s).forEach((n, k) => { sem[k] += n; });
      } finally {
        MATA_ZONAS.ligada = true;
      }
      const dela = comidaEm(q, s);
      dela.forEach((n, k) => { com[k] += n; });
      expect(Math.min(dela[1], dela[2]), `semente ${s}: maduro em 64 × 64 u`).toBeGreaterThan(400);
    }
    expect(com[0] / sem[0]).toBeGreaterThan(0.8);
    expect(com[1] / sem[1], 'verão').toBeGreaterThan(0.65);
    expect(com[2] / sem[2], 'outono').toBeGreaterThan(nome === 'salgueiral' ? 0.35 : nome === 'encosta' ? 0.5 : 0.7);
    expect(com[3] / sem[3], 'abrigo').toBeGreaterThan(0.95);
  }, 60_000);
});
