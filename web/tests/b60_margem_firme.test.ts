import { beforeEach, describe, expect, it } from 'vitest';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { aguaEm, baciasDescritasNaArea } from '../src/sim/mapa/hidrografia';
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
 * e desce depois até o chão de sempre.
 */
beforeEach(() => { MONTANHA.ligada = MARGEM_FIRME.ligada = RELEVO_NOVO.ligada = MARGEM_NO_CHAO.ligada = false; });

/** Quantas beiras de rio há em volta do centro, e quantas têm a água mais de 0,15 u acima da terra. */
function noAr(s: number): { beiras: number; altas: number } {
  const r = { beiras: 0, altas: 0 };
  for (const p of beirasDosRios(-420, -420, 420, 420, s)) { r.beiras++; if (p.alto > 0.15) r.altas++; }
  return r;
}

describe('B60: MARGEM FIRME', () => {
  // Sem e com a opção, cada medida num caso: as duas juntas passam do limite de tempo no CI.
  const semOpcao = new Map<number, ReturnType<typeof noAr>>();
  it.each([42, 6, 7, 2, 9, 14])('semente %i: sem a opção, há beira de rio com a água acima da terra', (s) => {
    const antes = noAr(s);
    semOpcao.set(s, antes);
    expect(antes.altas).toBeGreaterThan(3);
  });

  it.each([42, 6, 7, 2, 9, 14])('semente %i: menos de 1 em mil da beira dos rios tem a água acima da terra', (s) => {
    const antes = semOpcao.get(s) ?? noAr(s);
    MARGEM_FIRME.ligada = true;
    const depois = noAr(s);
    // A água é a mesma: só a terra sobe.
    expect(depois.beiras).toBe(antes.beiras);
    expect(depois.altas / depois.beiras).toBeLessThan(0.001);
  });

  it.each([42, 6])('semente %i: com o RELEVO NOVO e a MARGEM SEGUE O CHÃO também', (s) => {
    MARGEM_FIRME.ligada = RELEVO_NOVO.ligada = MARGEM_NO_CHAO.ligada = true;
    const r = noAr(s);
    expect(r.altas / r.beiras).toBeLessThan(0.001);
  });

  // Encontros de lagoas e rios: onde a lagoa é cortada pelo rio dela (12, 59, 48, 33) onde duas águas se encostam (50, 6, 14, 56) e onde a lâmina fica abaixo do nível do rio (6, na junção). O último número: quanto a terra erguida pode passar da água mais perto.
  it.each([
    [12, 336.5, 601.5, 0.05], [59, -461.5, -632, 0.2], [48, -152.5, 718, 0.2], [33, 119.5, -706, 0.05], [50, 447.8, 10.5, 0.4],
    [6, -228, -15, 0.7], [6, -365, -359.5, 0.3], [14, 169, 198, 0.5], [56, -675, 88, 0.5],
  ])(
    'semente %i (%f, %f): a terra só sobe junto de água que existe, some em 3 u e não faz paredão', (s, x0, z0, passa) => {
      const n = 57, ler = () => Array.from({ length: n * n }, (_, k) => {
        const x = x0 - 14 + (k % n) / 2, z = z0 - 14 + Math.floor(k / n) / 2, a = aguaEm(x, z, s, baseJogo);
        return { h: alturaProcedural(x, z, s), nivel: a.agua?.nivel, borda: a.borda };
      });
      const antes = ler();
      MARGEM_FIRME.ligada = true;
      const depois = ler();
      let longe = 0, acima = 0, degrau = 0, fundo = 0, avanco = 0, bordaMolhada = 0, lamina = [0, 0];
      depois.forEach((p, k) => {
        const i = k % n, j = Math.floor(k / n), sobe = p.h - antes[k].h;
        fundo = Math.max(fundo, -sobe);
        if (p.nivel !== undefined && (antes[k].nivel === undefined || p.nivel > antes[k].nivel! + 1e-9)) avanco++;
        if (p.nivel === undefined && antes[k].nivel !== undefined && p.borda > 1e-9) bordaMolhada++;
        // O pedaço do quadro em que toda água ao alcance está à vista.
        if (sobe > 0.02 && i > 7 && j > 7 && i < n - 8 && j < n - 8) {
          let d = Infinity, perto = Infinity, nivel = 0;
          for (let b = -7; b <= 7; b++) for (let a = -7; a <= 7; a++) {
            const q = depois[(j + b) * n + i + a];
            if (q.nivel === undefined) continue;
            const r = Math.hypot(a, b) / 2;
            if (q.nivel > p.h - 0.05) d = Math.min(d, r);
            if (r < perto) { perto = r; nivel = q.nivel; }
          }
          longe = Math.max(longe, d);
          if (perto <= 1) acima = Math.max(acima, p.h - nivel);
        }
        for (const v of [i < n - 1 ? k + 1 : -1, j < n - 1 ? k + n : -1]) {
          if (v < 0) continue;
          const d = Math.abs(p.h - depois[v].h);
          if (p.nivel === undefined && depois[v].nivel === undefined && d > Math.abs(antes[k].h - antes[v].h) + 0.05) degrau = Math.max(degrau, d);
          [antes, depois].forEach((m, w) => {
            if (m[k].nivel !== undefined && m[v].nivel !== undefined) lamina[w] = Math.max(lamina[w], Math.abs(m[k].nivel! - m[v].nivel!));
          });
        }
      });
      expect(fundo).toBeLessThan(1e-9);
      expect(avanco).toBe(0);
      expect(bordaMolhada).toBe(0);
      expect(longe).toBeLessThanOrEqual(3.5);
      expect(acima).toBeLessThan(passa);
      expect(degrau).toBeLessThan(0.95);
      expect(lamina[1]).toBeLessThanOrEqual(lamina[0] + 1e-9);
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

  it('a montanha não muda', () => {
    MONTANHA.ligada = true;
    const s = 42, m = primeiraMontanha(s), h = (): number[] => Array.from({ length: 900 }, (_, k) => {
      // Dezoito lugares de 50 pontos: a rocha fria custa por lugar.
      const l = Math.floor(k / 50), r = 350 * Math.sqrt(l / 18), a = l * 2.4;
      return alturaProcedural(m.x + r * Math.cos(a) + (k % 50) * 0.1, m.z + r * Math.sin(a), s);
    });
    const antes = h();
    MARGEM_FIRME.ligada = true;
    expect(h()).toEqual(antes);
  });

  it('a malha do chunk é a da altura', () => {
    MARGEM_FIRME.ligada = true;
    const s = 42, p = lugarDaLamina(s, { x: 0, z: 0 })!, cx = Math.floor(p.x / TAMANHO_CHUNK), cz = Math.floor(p.z / TAMANHO_CHUNK), c = gerarChunkRelevo(cx, cz, s);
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
