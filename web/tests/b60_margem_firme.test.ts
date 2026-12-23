import { afterEach, describe, expect, it } from 'vitest';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { baciasDescritasNaArea } from '../src/sim/mapa/hidrografia';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { LAMINA_MIN, beirasDosRios, lugarDaLamina } from '../src/sim/mapa/lamina_beira';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaFixaEm, alturaProcedural, baseJogo } from '../src/sim/mapa/relevo';
import { alturaEm } from '../src/sim/niveis';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { MARGEM_FIRME, MARGEM_NO_CHAO, RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { laminaDaBaixada } from './apoio/lamina';
import { passagemAPe } from './apoio/passagem_a_pe';

/**
 * B60: com a MARGEM FIRME ligada, a terra encostada na água segura o nível dela
 * e desce depois em barranco. A igualdade com ela desligada é do `rt8_relevo`.
 */
afterEach(() => { MONTANHA.ligada = MARGEM_FIRME.ligada = RELEVO_NOVO.ligada = MARGEM_NO_CHAO.ligada = false; });

/** Quantas beiras de rio há em volta do centro, e quantas têm a água mais de 0,15 u acima da terra. */
function noAr(s: number): { beiras: number; altas: number } {
  const r = { beiras: 0, altas: 0 };
  for (const p of beirasDosRios(-420, -420, 420, 420, s)) { r.beiras++; if (p.alto > 0.15) r.altas++; }
  return r;
}

describe('B60: MARGEM FIRME', () => {
  it.each([42, 6, 7, 2, 9, 14])('semente %i: menos de 1 em mil da beira dos rios tem a água acima da terra', (s) => {
    const antes = noAr(s);
    MARGEM_FIRME.ligada = true;
    const depois = noAr(s);
    expect(antes.altas).toBeGreaterThan(3);
    // A água é a mesma: só a terra sobe.
    expect(depois.beiras).toBe(antes.beiras);
    expect(depois.altas / depois.beiras).toBeLessThan(0.001);
  });

  it('com o RELEVO NOVO e a MARGEM SEGUE O CHÃO também', () => {
    MARGEM_FIRME.ligada = RELEVO_NOVO.ligada = MARGEM_NO_CHAO.ligada = true;
    for (const s of [42, 6]) {
      const r = noAr(s);
      expect(r.altas / r.beiras).toBeLessThan(0.001);
    }
  });

  it('semente 6: a lagoa de baixada encostada em outra mais baixa ganha margem, e a de baixo recua', () => {
    const pas = baciasDescritasNaArea(-230, -20, -220, -10, 6, baseJogo).flatMap((b) => b.rios.flatMap((r) => r.passagens))
      .filter((pa) => pa.caixa[0] < -226 && pa.caixa[2] > -226 && pa.caixa[1] < -13 && pa.caixa[3] > -13);
    const pior = () => Math.max(...pas.map((pa) => laminaDaBaixada(pa, 6).alto));
    expect(pior()).toBeGreaterThan(0.9);
    MARGEM_FIRME.ligada = true;
    expect(pior()).toBeLessThan(0.4);
  });

  it.each([42, 6, 7, 2])('semente %i: a terra só sobe, pouco, e não faz parede nova', (s) => {
    const n = 360, medir = () => {
      const h = new Float64Array(n * n), agua = new Uint8Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = i / 2 - 90, z = j / 2 - 90;
        h[j * n + i] = alturaProcedural(x, z, s);
        agua[j * n + i] = aguaFixaEm(x, z, s) ? 1 : 0;
      }
      let paredes = 0;
      // Mais de 60° em terra.
      for (let k = 0; k < n * (n - 1); k++) for (const v of [k + 1, k + n]) if (!agua[k] && !agua[v] && v % n && Math.abs(h[k] - h[v]) > 0.87) paredes++;
      return { h, paredes };
    };
    const antes = medir();
    MARGEM_FIRME.ligada = true;
    const depois = medir();
    let desce = 0, sobe = 0;
    depois.h.forEach((v, k) => { desce = Math.max(desce, antes.h[k] - v); sobe = Math.max(sobe, v - antes.h[k]); });
    expect(desce).toBeLessThan(1e-9);
    expect(sobe).toBeGreaterThan(0.02);
    expect(sobe).toBeLessThan(1.5);
    expect(depois.paredes).toBeLessThanOrEqual(antes.paredes * 1.03 + 2);
  });

  it.each([42, 6, 7, 2])('semente %i: nada prende, com o RELEVO NOVO ou sem ele', (s) => {
    MARGEM_FIRME.ligada = true;
    const [ix, iz] = inicioDoMundo(s);
    for (const novo of [false, true]) {
      RELEVO_NOVO.ligada = novo;
      expect(passagemAPe(ix - 70, iz - 70, 140, s).onde).toEqual([]);
    }
  });

  it('a montanha não muda, e a malha do chunk é a da altura', () => {
    MONTANHA.ligada = true;
    const s = 42, m = primeiraMontanha(s), h = (): number[] => Array.from({ length: 3000 }, (_, k) => {
      const r = 350 * Math.sqrt(k / 3000), a = k * 2.4;
      return alturaProcedural(m.x + r * Math.cos(a), m.z + r * Math.sin(a), s);
    });
    const antes = h();
    MARGEM_FIRME.ligada = true;
    expect(h()).toEqual(antes);
    MONTANHA.ligada = false;
    const p = lugarDaLamina(s, { x: 0, z: 0 })!, cx = Math.floor(p.x / TAMANHO_CHUNK), cz = Math.floor(p.z / TAMANHO_CHUNK), c = gerarChunkRelevo(cx, cz, s);
    for (let j = 0; j <= TAMANHO_CHUNK; j++) for (let i = 0; i <= TAMANHO_CHUNK; i++) {
      const x = cx * TAMANHO_CHUNK + i, z = cz * TAMANHO_CHUNK + j;
      expect(alturaEm(c.campo, x, z)).toBeCloseTo(alturaProcedural(x, z, s), 4);
    }
  });

  it.each([42, 6, 7, 2, 1])('semente %i: o TELEPORTE acha a água no ar, no mesmo lugar com a opção ligada ou não', (s) => {
    const [x, z] = inicioDoMundo(s), a = lugarDaLamina(s, { x, z });
    expect(a!.alto).toBeGreaterThanOrEqual(LAMINA_MIN);
    expect(aguaFixaEm(a!.x, a!.z, s)).toBeNull();
    MARGEM_FIRME.ligada = true;
    expect(lugarDaLamina(s, { x, z })).toEqual(a);
    expect(MARGEM_FIRME.ligada).toBe(true);
    const b = lugarDaLamina(s, { x, z }, [a!])!;
    expect(Math.hypot(b.x - a!.x, b.z - a!.z)).toBeGreaterThan(10);
  });
});
