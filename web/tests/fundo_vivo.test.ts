import { describe, expect, it } from 'vitest';
import { fundoDoLago, fundosEm, votosDaVolta, LODO_DE, type FundoDoLago } from '../src/sim/mapa/fundo_lago';
import { BOIA, MOLE, bordaComBarreiras, comBarreiras, eixoDoTronco, entreTroncos, fundoVivoDoChunk, troncosDoFundo, troncosDoLago, ENTRE_TRONCOS, type TipoDeTronco } from '../src/sim/mapa/fundo_vivo';
import type { V3 } from '../src/sim/v3';
import { MOLDES_DO_FUNDO } from '../src/sim/fundo_malha';
import { aguaComBordaEm, alturaProcedural, baciasDoRelevo, bocasDoRelevo } from '../src/sim/mapa/relevo';
import { escolherFuga, mapaDeFuga, mapearFuga, type AguaDaFuga, type DefsFuga } from '../src/sim/fuga_peixe';
import { DEFS_MICRO, Microfauna, type MundoMicro } from '../src/sim/microfauna';
import { deUmaVez } from '../src/sim/aos_poucos';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { distAoSegmento } from '../src/sim/rng';
import type { Bacia } from '../src/sim/mapa/hidrografia';

const SEMENTES = [42, 7, 2024];
const L = 16;
const lagos = (s: number): Bacia[] => baciasDoRelevo(-450, -450, 900, 900, s);
/** Os chunks que o lago toca. */
const chunksDo = (b: Bacia): Array<[number, number]> => {
  const out: Array<[number, number]> = [], r = b.raioLago + 3;
  for (let cx = Math.floor((b.lagoX - r) / L); cx <= Math.floor((b.lagoX + r) / L); cx++) for (let cz = Math.floor((b.lagoZ - r) / L); cz <= Math.floor((b.lagoZ + r) / L); cz++) out.push([cx, cz]);
  return out;
};
/** O primeiro lago de lodo da semente, de água clara ou turva. */
const deLodo = (s: number, pantano: boolean): Bacia => lagos(s).find((b) => !!b.pantano === pantano && fundoDoLago(b, s) === 'lodo')!;

describe('o fundo de cada lago', () => {
  it('sai do que há em volta: o pântano é lodo, e entre os lagos comuns o lodo não é a maioria', () => {
    const conta: Record<FundoDoLago, number> = { lodo: 0, folhas: 0, plantas: 0, pedra: 0 };
    for (const s of SEMENTES) for (const b of lagos(s).slice(0, 14)) {
      const f = fundoDoLago(b, s);
      if (b.pantano) {
        expect(f).toBe('lodo');
        continue;
      }
      conta[f]++;
      const v = votosDaVolta(b, s);
      expect(v.lodo + v.folhas + v.plantas + v.pedra).toBeCloseTo(1, 6);
      if (v.lodo < LODO_DE) expect(v[f]).toBe(Math.max(v.folhas, v.plantas, v.pedra));
      else expect(f).toBe('lodo');
    }
    const total = conta.lodo + conta.folhas + conta.plantas + conta.pedra;
    expect(conta.lodo).toBeGreaterThan(0);
    expect(conta.lodo).toBeLessThan(total / 2);
    // Mais de um fundo além do lodo: o mundo varia.
    expect([conta.folhas, conta.plantas, conta.pedra].filter((n) => n > 0).length).toBeGreaterThan(1);
  });

  it.each(SEMENTES)('semente %i: o lodo fica no lago dele, e nenhum no meio de um lago de outro fundo', (s) => {
    let outros = 0;
    for (const b of lagos(s).slice(0, 24)) {
      const { agua } = aguaComBordaEm(b.lagoX, b.lagoZ, s);
      if (!agua || agua.tipo !== 'lago' || fundoDoLago(b, s) === 'lodo') continue;
      outros++;
      expect(fundosEm(b.lagoX, b.lagoZ, agua, s).lodo).toBe(0);
    }
    expect(outros).toBeGreaterThan(0);
  });
});

describe('o lodo do banhado', () => {
  it.each(SEMENTES)('semente %i: poucos troncos por lago, longe uns dos outros, inteiros na água e de todo tipo', (s) => {
    const tipos: Record<TipoDeTronco, number> = { afundado: 0, encostado: 0, flutua: 0, toco: 0 }, quantos: number[] = [], longos: number[] = [], grossos: number[] = [];
    for (const b of lagos(s)) {
      const ts = troncosDoLago(b, s);
      const fundo = fundoDoLago(b, s);
      if (fundo === 'lodo') quantos.push(ts.length);
      // Na mata, um ou outro; nos outros fundos, nenhum.
      else expect(ts.length).toBeLessThanOrEqual(fundo === 'folhas' ? 2 : 0);
      for (const [i, t] of ts.entries()) {
        for (const o of ts.slice(i + 1)) expect(entreTroncos(t, o)).toBeGreaterThanOrEqual(ENTRE_TRONCOS);
        tipos[t.tipo]++;
        if (t.tipo !== 'toco') longos.push(Math.hypot(t.b[0] - t.a[0], t.b[2] - t.a[2]));
        grossos.push(t.raio);
        for (const [x, y, z] of [t.a, t.b]) {
          const p = aguaComBordaEm(x, z, s);
          expect(p.agua).not.toBeNull();
          expect(p.borda).toBeGreaterThan(0);
          expect(y).toBeGreaterThan(alturaProcedural(x, z, s) - 0.06);
        }
        expect(t.a[1]).toBeLessThan(t.agua.nivel + 0.4);
        // Na água turva o afundado não se veria.
        if (t.tipo === 'afundado') expect(b.pantano).toBe(false);
        else expect(t.b[1] + t.raio).toBeGreaterThan(t.agua.nivel);
      }
    }
    // Muitos lagos sem nenhum ou com um só, e nenhum cheio.
    expect(Math.max(...quantos)).toBeLessThanOrEqual(4);
    expect(quantos.filter((n) => n < 2).length).toBeGreaterThan(quantos.length / 3);
    expect(quantos).toContain(0);
    expect(Object.values(tipos).filter((n) => n > 0).length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...longos) / Math.min(...longos)).toBeGreaterThan(1.7);
    expect(Math.max(...grossos) / Math.min(...grossos)).toBeGreaterThan(1.7);
  });

  it('entreTroncos: cruzados dá 0, e lado a lado, a distância', () => {
    const t = (ax: number, az: number, bx: number, bz: number): { a: V3; b: V3 } => ({ a: [ax, 0, az], b: [bx, 0, bz] });
    expect(entreTroncos(t(-1, 0, 1, 0), t(0, -1, 0, 1))).toBe(0);
    expect(entreTroncos(t(-1, 0, 1, 0), t(-1, 2, 1, 3))).toBeCloseTo(2, 9);
    expect(entreTroncos(t(-1, 0, 1, 0), t(4, 0, 6, 0))).toBeCloseTo(3, 9);
  });

  it.each(SEMENTES)('semente %i: a malha do chunk é a mesma toda vez, com índices certos e a sombra só do que é madeira', (s) => {
    let achou = 0;
    for (const pantano of [false, true]) for (const [cx, cz] of chunksDo(deLodo(s, pantano))) {
      const f = fundoVivoDoChunk(cx, cz, s);
      if (!f) continue;
      achou++;
      const n = f.posicoes.length / 3;
      expect(f.indices.every((i) => i < n)).toBe(true);
      expect(f.posicoes.every(Number.isFinite) && f.fundo.every(Number.isFinite)).toBe(true);
      expect(f.solidos % 3).toBe(0);
      for (let i = 0; i < n; i++) {
        expect(f.cores[4 * i + 3]).toBe(255);
        const boia = f.fundo[3 * i + 2] >= BOIA && f.fundo[3 * i + 2] < MOLE;
        // O que boia está à flor d'água; o resto, no leito ou acima dele.
        if (boia) expect(Math.abs(f.fundo[3 * i + 1])).toBeLessThan(0.02);
        else expect(f.fundo[3 * i]).toBeGreaterThanOrEqual(0);
      }
      for (const i of f.indices.subarray(0, f.solidos)) expect(f.fundo[3 * i + 2]).toBeLessThan(BOIA);
      expect(fundoVivoDoChunk(cx, cz, s)).toEqual(f);
      // O teto do lote inteiro são 82 mil triângulos na janela de 25 chunks.
      expect(f.indices.length / 3).toBeLessThan(82000 / 25);
    }
    expect(achou).toBeGreaterThan(0);
  });

  it.each(SEMENTES)('semente %i: quem nada não atravessa o tronco, e longe dele a beira é a da água', (s) => {
    const b = lagos(s).find((l) => troncosDoFundo(l.lagoX - 5, l.lagoZ - 5, l.lagoX + 5, l.lagoZ + 5, s).length > 0)!;
    const listas = chunksDo(b).flatMap(([cx, cz]) => fundoVivoDoChunk(cx, cz, s)?.barreiras ?? []);
    const livreEm = (x: number, z: number): number => bordaComBarreiras(x, z, aguaComBordaEm(x, z, s).borda, listas);
    for (const t of troncosDoFundo(b.lagoX - 5, b.lagoZ - 5, b.lagoX + 5, b.lagoZ + 5, s)) for (const [x, , z] of eixoDoTronco(t)) {
      expect(livreEm(x, z)).toBeLessThan(0);
    }
    // A 0,3 u da casca já é água larga (0,6): o tronco não tira os peixes do lago.
    expect(bordaComBarreiras(0, 0.46, 3, [[-1, 0, 1, 0, 0.16]])).toBeGreaterThanOrEqual(0.6);
    expect(bordaComBarreiras(0, 0.2, 3, [[-1, 0, 1, 0, 0.16]])).toBeLessThan(0);
    for (let i = 0; i < 200; i++) {
      const x = b.lagoX - 10 + (i % 20), z = b.lagoZ - 10 + Math.floor(i / 20) * 2, agua = aguaComBordaEm(x, z, s).borda, livre = livreEm(x, z);
      expect(livre).toBeLessThanOrEqual(agua);
      if (agua <= 0) expect(livre).toBe(agua);
    }
  });

  it.each(SEMENTES)('semente %i: o peixe assustado foge pela água sem passar por dentro de um tronco', (s) => {
    let fugas = 0;
    const D = DEFS_MICRO.peixe_rio as DefsFuga;
    for (const b of lagos(s).filter((l) => fundoDoLago(l, s) === 'lodo').slice(0, 5)) {
      const troncos = chunksDo(b).flatMap(([cx, cz]) => fundoVivoDoChunk(cx, cz, s)?.barreiras ?? []).filter((t) => t.length);
      if (!troncos.length) continue;
      const memo = new Map<string, { borda: number; prof: number }>();
      const em = (x: number, z: number): { borda: number; prof: number } => {
        const k = `${x},${z}`;
        let v = memo.get(k);
        if (!v) {
          const { agua, borda } = aguaComBordaEm(x, z, s);
          memo.set(k, v = { borda: bordaComBarreiras(x, z, borda, troncos), prof: agua && borda > 0 ? agua.nivel - alturaProcedural(x, z, s) : 0 });
        }
        return v;
      };
      const m: AguaDaFuga = { prof: (x, z) => em(x, z).prof, borda: (x, z) => em(x, z).borda, junco: () => null };
      const [ax, az, bx, bz] = troncos[0], de = [2, -2].map((l) => ({ x: (ax + bx) / 2 + (l * (bz - az)) / Math.hypot(bx - ax, bz - az), z: (az + bz) / 2 - (l * (bx - ax)) / Math.hypot(bx - ax, bz - az) })).find((p) => em(p.x, p.z).borda > 0.3);
      if (!de) continue;
      const mapa = mapaDeFuga(de.x, de.z, D);
      deUmaVez(mapearFuga(mapa, m, D));
      for (let a = 0; a < 12; a++) {
        let p = de;
        for (const q of escolherFuga(mapa, m, de, { x: de.x + 2.5 * Math.cos(a * 0.52), z: de.z + 2.5 * Math.sin(a * 0.52) }, 0.4, D, 6).rota) {
          fugas++;
          for (let u = 0; u <= 40; u++) for (const t of troncos) for (let i = 0; i < t.length; i += 5) {
            expect(distAoSegmento(p.x + ((q.x - p.x) * u) / 40, p.z + ((q.z - p.z) * u) / 40, t[i], t[i + 1], t[i + 2], t[i + 3])).toBeGreaterThan(t[i + 4]);
          }
          p = q;
        }
      }
    }
    expect(fugas).toBeGreaterThan(0);
  });

  it.each([[false], [true]])('a pedra que se monta sobre um peixe (já fugindo: %s) o deixa na água ao lado; os outros não mudam', (fugindo) => {
    const mf = new Microfauna(42), pedras: Float32Array[] = [], ctx = { estacao: 1 as const, noite: false, dias: 0 }, ela = { x: 0, z: 0, movendo: false, correndo: false, noAr: false, escondida: true };
    const m = comBarreiras<MundoMicro & { borda(x: number, z: number): number }>({ prof: () => 0.4, borda: () => 5, bioma: () => 'planicie', junco: () => null }, () => ({ barreiras: () => pedras }));
    for (let k = 0; k < 60; k++) mf.passo(1 / 20, ela, ctx, m);
    const peixes = [...mf.bichos.values()].filter((b) => b.esp === 'peixe'), antes = peixes.map((b) => [b.casaX, b.casaZ, b.x, b.z]), alvo = peixes[0];
    expect(peixes.length).toBeGreaterThan(3);
    pedras.push(Float32Array.of(alvo.casaX - 0.4, alvo.casaZ, alvo.casaX + 0.4, alvo.casaZ, 1.1));
    const longe = peixes.map((b) => !m.barraNaAgua(b.casaX, b.casaZ));
    // (assustado desde antes, e preso, até a rodada seguinte)
    for (let k = 0, perto = { ...ela, x: alvo.x + 1.2, z: alvo.z, movendo: true, escondida: false }; fugindo && k < 40; k++) mf.passo(1 / 20, perto, ctx, m);
    for (let k = 0; k < 40; k++) mf.passo(1 / 20, ela, ctx, m);
    expect(peixes.filter((b) => m.barraNaAgua(b.casaX, b.casaZ) || m.barraNaAgua(b.x, b.z))).toHaveLength(0);
    // (com ela ao lado, o cardume em volta também foge)
    if (!fugindo) peixes.forEach((b, i) => { if (longe[i]) expect([b.casaX, b.casaZ, b.x, b.z]).toEqual(antes[i]); });
    const [x, z] = [alvo.x, alvo.z];
    for (let k = 0; k < 40; k++) {
      mf.passo(1 / 20, { ...ela, x: x + 1.2, z, movendo: true, escondida: false }, ctx, m);
      expect(m.barraNaAgua(alvo.x, alvo.z)).toBe(false);
    }
    expect(Math.hypot(alvo.x - x, alvo.z - z)).toBeGreaterThan(0.5);
  });

  it('o sapo que mergulha para trás de um tronco para nele e se esconde ali', () => {
    const mf = new Microfauna(42), agua: MundoMicro = { prof: () => 0.4, bioma: () => 'planicie', junco: () => null };
    mf.chamar(0, 0, agua);
    const b = mf.bichos.get('teste:sapo')!, x = b.x;
    const mergulhar = (m: MundoMicro): number => {
      [b.estado, b.x, b.refX, b.refZ, b.fugaX, b.fugaZ] = ['fugindo', x, x + 3, b.z, null, null];
      for (let k = 0; k < 120 && b.estado === 'fugindo'; k++) mf.passo(1 / 60, { x: x - 1, z: b.z, movendo: true, correndo: false, noAr: false, escondida: false }, { estacao: 0, noite: false, dias: 0 }, m);
      expect(b.estado).toBe('escondido');
      return b.x - x;
    };
    const riacho = { ...agua, borda: (px: number) => x + 1 - px }, tronco = Float32Array.of(x + 0.6, b.z - 5, x + 0.6, b.z + 5, 0.16);
    const parou = mergulhar(comBarreiras(riacho, () => ({ barreiras: () => [tronco] })));
    expect(parou).toBeGreaterThan(0.1);
    expect(parou).toBeLessThan(0.6 - 0.16);
    // A margem (`borda` < 0 na água rasa da grade) não é tronco: sem um no caminho, chega ao refúgio.
    expect(mergulhar(comBarreiras(riacho, () => null))).toBeCloseTo(3, 5);
  });

  it('na boca do rio a areia tira o lodo', () => {
    let bocas = 0;
    for (const s of SEMENTES) for (const b of lagos(s).filter((l) => fundoDoLago(l, s) === 'lodo').slice(0, 6)) {
      for (const f of bocasDoRelevo(b.lagoX - 12, b.lagoZ - 12, b.lagoX + 12, b.lagoZ + 12, s)) {
        bocas++;
        expect(fundosEm(f.x, f.z, { tipo: 'lago' }, s)).toEqual({ lodo: 0, folhas: 0, plantas: 0, pedra: 0, areia: 1 });
      }
    }
    expect(bocas).toBeGreaterThan(0);
  });

  it('o Worker e a thread principal dão o mesmo fundo', () => {
    const b = deLodo(42, false), cx = Math.floor(b.lagoX / L), cz = Math.floor(b.lagoZ / L);
    const { margens } = prepararJanela((cx - 2) * L, (cz - 2) * L, 42, [[cx, cz], [cx + 2, cz + 2]], [], undefined, { semGrama: true });
    expect(margens![0].fundo).toEqual(fundoVivoDoChunk(cx, cz, 42));
    expect(margens![0].fundo).not.toBeNull();
    expect(margens![1].fundo).toEqual(margens![1].lamina && fundoVivoDoChunk(cx + 2, cz + 2, 42));
  });

  it('a água editada tira o fundo de onde ela passa', () => {
    const [cx, cz] = chunksDo(deLodo(42, false)).find(([x, z]) => fundoVivoDoChunk(x, z, 42))!;
    expect(fundoVivoDoChunk(cx, cz, 42, () => 1)).toBeNull();
    // Só o que tem o centro do lado solto sai: os dois lados somam o inteiro.
    const inteiro = fundoVivoDoChunk(cx, cz, 42)!, corte = cx * L + inteiro.posicoes[0];
    const [de, ate] = [1, -1].map((l) => fundoVivoDoChunk(cx, cz, 42, (x) => ((x - corte) * l > 0 ? 1 : 0))?.indices.length ?? 0);
    expect(de).toBeLessThan(inteiro.indices.length);
    // Só falta dos dois lados o tronco que a divisa corta: ele sai inteiro.
    const tronco = Math.max(...MOLDES_DO_FUNDO.tronco.map((m) => m.i.length));
    expect(de + ate).toBeLessThanOrEqual(inteiro.indices.length);
    expect(de + ate).toBeGreaterThanOrEqual(inteiro.indices.length - tronco);
  });

  it('os triângulos dos moldes olham para fora', () => {
    for (const m of Object.values(MOLDES_DO_FUNDO).flat()) for (let t = 0; t < m.i.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((e) => m.v.slice(m.i[t + e] * 3, m.i[t + e] * 3 + 3));
      const u = b.map((v, e) => v - a[e]), w = c.map((v, e) => v - a[e]), face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const soma = [0, 1, 2].reduce((q, e) => q + face[e] * (m.n[m.i[t] * 3 + e] + m.n[m.i[t + 1] * 3 + e] + m.n[m.i[t + 2] * 3 + e]), 0);
      expect(soma).toBeGreaterThan(0);
    }
  });
});
