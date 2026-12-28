import { describe, expect, it } from 'vitest';
import { climaEm } from '../src/sim/mapa/beira_plantas';
import { elevacao, florestaLonga } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { arvoreDaZona, mataDaFloresta, zonaEm, type Mata } from '../src/sim/mapa/mata_zonas';
import { pesoDaMontanha } from '../src/sim/mapa/montanha';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';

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
    if ([-24, -8, 8, 24].every((a) => [-24, -8, 8, 24].every((b) => mataDaFloresta(x + a, z + b, s).nome === nome && naLonga(x + a, z + b, s)))) return [x, z];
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
      for (const e of new Set(arvores.map(nomeDa))) if (e !== DONA[nome] && e !== 'arvoreta') expect(conta(DONA[nome]), `${nome}, semente ${s}: ${e}`).toBeGreaterThan(conta(e));
      expect(conta(DONA[nome]) / arvores.length, `${nome}, semente ${s}`).toBeGreaterThan(nome === 'salgueiral' ? 0.42 : 0.5);
    }
    expect(achou).toBeGreaterThan(1);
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
    const media = (nome: Mata['nome'], f: (q: ReturnType<typeof zonaEm>) => number): number => {
      let n = 0, soma = 0;
      for (const s of SEMENTES) {
        const q = quadroDe(nome, s);
        if (!q) continue;
        for (let b = -20; b <= 20; b += 4) for (let a = -20; a <= 20; a += 4) { soma += f(zonaEm(q[0] + a, q[1] + b, s)); n++; }
      }
      return soma / n;
    };
    expect(media('betulal', (q) => q.filtra)).toBeGreaterThan(0.25);
    expect(media('carvalhal', (q) => q.filtra)).toBeLessThan(0.06);
    expect(media('salgueiral', (q) => q.umido)).toBeGreaterThan(media('castanhal', (q) => q.umido) + 0.6);
    // A luz filtrada pinta o chão, mas não conta como aberto: a copa continua fechada.
    expect(media('betulal', (q) => Number(q.luz > 0.14))).toBeLessThan(0.3);
  });
});
