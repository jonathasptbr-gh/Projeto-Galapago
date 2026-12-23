import { afterEach, describe, expect, it } from 'vitest';
import { MONTANHA, RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { gerarChunk } from '../src/sim/mapa/chunk';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { BASE_DAS_FORMAS, aguaFixaEm, alturaProcedural } from '../src/sim/mapa/relevo';
import { colinaDaCelula, ravinaDaCelula, type Ravina } from '../src/sim/mapa/relevo_formas';
import { RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { passagemAPe } from './apoio/passagem_a_pe';
import { riosNoVale } from './apoio/rios_no_vale';

/** RT8: o relevo de fora da montanha, atrás da opção RELEVO NOVO. */
const SEMENTES = [42, 20261130, 7, 1, 2, 3, 99, 1234];

afterEach(() => {
  RELEVO_NOVO.ligada = false;
  MONTANHA.ligada = false;
});

/** Assinatura (FNV-1a) do chão, da água e dos chunks em volta do início e longe dele. */
function assinatura(s: number): string {
  let h = 0x811c9dc5;
  const f = new Float64Array(1), b = new Uint8Array(f.buffer);
  const conta = (v: number): void => { f[0] = v; for (let i = 0; i < 8; i++) h = Math.imul(h ^ b[i], 0x01000193) >>> 0; };
  const [ix, iz] = inicioDoMundo(s);
  conta(ix);
  conta(iz);
  for (const [cx, cz] of [[ix, iz], [ix + 170, iz - 90]]) for (let j = -30; j < 30; j++) for (let i = -30; i < 30; i++) {
    const x = cx + i * 1.5, z = cz + j * 1.5;
    conta(alturaProcedural(x, z, s));
    conta(aguaFixaEm(x, z, s)?.nivel ?? -9);
  }
  const c = gerarChunk(Math.floor(ix / 16), Math.floor(iz / 16), s);
  for (const v of Object.values(c)) if (ArrayBuffer.isView(v)) for (const n of v as unknown as Float32Array) conta(n);
  return h.toString(16);
}

/** Tiradas do jogo antes do RT8. */
const DE_SEMPRE: Record<number, string> = { 42: 'aa4fe4a3', 20261130: '74152d89', 7: '516a35d8', 1: '5f9d258d', 2: 'ea1c8c95', 3: '71927f03', 99: 'b1272f90', 1234: '6375890e' };

function ravinasEmVolta(s: number, n = 5): Ravina[] {
  const [ix, iz] = inicioDoMundo(s), ci = Math.floor(ix / 64), cj = Math.floor(iz / 64), out: Ravina[] = [];
  for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) {
    const r = ravinaDaCelula(ci + i, cj + j, s, BASE_DAS_FORMAS);
    if (r) out.push(r);
  }
  return out;
}

describe('RT8: relevo novo', () => {
  it.each(SEMENTES)('semente %i: desligado, o mundo é o de sempre, também depois de ligar', (s) => {
    const antes = assinatura(s);
    RELEVO_NOVO.ligada = true;
    expect(assinatura(s)).not.toBe(antes);
    RELEVO_NOVO.ligada = false;
    expect(assinatura(s)).toBe(antes);
    expect(antes).toBe(DE_SEMPRE[s]);
  });

  it.each(SEMENTES)('semente %i: colinas de até 8 u a cada uma ou duas telas, suaves no início', (s) => {
    RELEVO_NOVO.ligada = true;
    const [ix, iz] = inicioDoMundo(s), ci = Math.floor(ix / 44), cj = Math.floor(iz / 44), altos: number[] = [];
    let inteiras = 0;
    for (let j = -8; j < 8; j++) for (let i = -8; i < 8; i++) {
      const c = colinaDaCelula(ci + i, cj + j, s, BASE_DAS_FORMAS);
      if (!c) continue;
      const topo = alturaProcedural(c.x, c.z, s) - BASE_DAS_FORMAS.chao(c.x, c.z, s);
      if (Math.hypot(c.x - ix, c.z - iz) > 170) { altos.push(c.alto); if (topo > c.alto * 0.9) inteiras++; }
      if (Math.hypot(c.x - ix, c.z - iz) < 25) expect(c.alto).toBeLessThan(4);
    }
    // 256 células de 44 u: pelo menos uma colina a cada duas.
    expect(altos.length).toBeGreaterThan(75);
    expect(altos.filter((a) => a >= 3).length / altos.length).toBeGreaterThan(0.6);
    expect(Math.max(...altos)).toBeGreaterThan(6);
    expect(Math.max(...altos)).toBeLessThanOrEqual(8);
    // As outras têm uma ravina no topo.
    expect(inteiras / altos.length).toBeGreaterThan(0.9);
  });

  it.each(SEMENTES)('semente %i: a ravina tem 2 a 5 u de fundo e desce sempre, até a água', (s) => {
    RELEVO_NOVO.ligada = true;
    const rs = ravinasEmVolta(s);
    expect(rs.length).toBeGreaterThan(6);
    for (const r of rs) {
      const n = r.fundo.length;
      expect(r.corte).toBeGreaterThanOrEqual(2);
      expect(r.corte).toBeLessThanOrEqual(5);
      for (let k = 1; k < n; k++) expect(r.fundo[k]).toBeLessThan(r.fundo[k - 1]);
      // O chão do jogo passa no fundo dela: nunca acima.
      for (let k = 0; k < n; k++) expect(alturaProcedural(r.pontos[k * 2], r.pontos[k * 2 + 1], s)).toBeLessThan(r.fundo[k] + 0.05);
      const x = r.pontos[n * 2 - 2], z = r.pontos[n * 2 - 1];
      let agua = false;
      for (let a = 0; a < 16; a++) agua ||= !!aguaFixaEm(x + 2 * Math.cos((a * Math.PI) / 8), z + 2 * Math.sin((a * Math.PI) / 8), s);
      expect(agua).toBe(true);
    }
  });

  it.each(SEMENTES)('semente %i: nada prende, e a parede é pouca', (s) => {
    RELEVO_NOVO.ligada = true;
    const [ix, iz] = inicioDoMundo(s);
    for (const [dx, dz] of [[-70, -70], [120, 60], [-260, 90]]) {
      const r = passagemAPe(ix + dx, iz + dz, 140, s);
      expect(r.onde).toEqual([]);
      expect(r.ilhadas).toBeLessThan(0.004);
      expect(r.falesia).toBeLessThan(0.07);
    }
  });

  it.each(SEMENTES)('semente %i: B84, o rio só desce e corre com o chão ao lado mais alto', (s) => {
    RELEVO_NOVO.ligada = true;
    const r = riosNoVale(-400, -400, 400, 400, s);
    expect(r.pontos).toBeGreaterThan(1500);
    // O raro ponto que sobe já subia: é a foz, onde a água de um rio puxa a do outro.
    expect(r.sobe).toBeLessThan(3);
    // Desligada: ~10% com um lado mais baixo e ~1% com os dois.
    expect(r.umLado / r.pontos).toBeLessThan(0.01);
    expect(r.crista).toBe(0);
  });

  it.each(SEMENTES)('semente %i: o chão sob a água é o mesmo, e nenhuma forma abre degrau', (s) => {
    RELEVO_NOVO.ligada = true;
    const [ix, iz] = inicioDoMundo(s), n = 280;
    let molhado = 0, mexido = 0, pior = 0, onde = [0, 0], antes = new Float64Array(n + 1);
    for (let j = 0; j <= n; j++) {
      const linha = new Float64Array(n + 1);
      // A soma das formas, e não o chão: a garganta de sempre já tem parede.
      for (let i = 0; i <= n; i++) {
        const x = ix + 60 + i / 2, z = iz - 60 + j / 2;
        linha[i] = alturaProcedural(x, z, s) - BASE_DAS_FORMAS.chao(x, z, s);
        if (aguaFixaEm(x, z, s)) { molhado++; if (linha[i] !== 0) mexido++; }
        const d = i && j ? Math.max(Math.abs(linha[i] - linha[i - 1]), Math.abs(linha[i] - antes[i])) : 0;
        if (d > pior) { pior = d; onde = [x, z]; }
      }
      antes = linha;
    }
    expect(molhado).toBeGreaterThan(50);
    expect(mexido).toBe(0);
    // 1,6 u em 0,5 u: ~73°, a parede mais a pique.
    expect(pior, `em ${onde}`).toBeLessThan(1.6);
  });

  it('com a MONTANHA ligada, a montanha não muda', () => {
    MONTANHA.ligada = true;
    for (const s of [42, 7]) {
      const m = primeiraMontanha(s), h = (): number[] => Array.from({ length: 400 }, (_, k) => {
        const r = (RAIO_MACICO - 1) * Math.sqrt(k / 400), a = k * 2.4;
        return alturaProcedural(m.x + r * Math.cos(a), m.z + r * Math.sin(a), s);
      });
      const antes = h();
      RELEVO_NOVO.ligada = true;
      expect(h()).toEqual(antes);
      RELEVO_NOVO.ligada = false;
    }
  });
});
