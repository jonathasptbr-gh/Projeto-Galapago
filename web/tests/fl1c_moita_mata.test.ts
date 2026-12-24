/**
 * FL1c — a moita de esconder no meio da mata (`sim/chao_mata.MOITA_MATA`,
 * `beira_plantas.moitasDaMata`). Provado pela regra, em várias sementes e
 * janelas: o 1× é o chão de antes; a moita da beira (RT2) é a principal da
 * camada a mais da mata; samambaia e folha larga com uma fração do que o FL1
 * somou; em touceiras de 3 a 6 com clareiras (B87: e no campo, de 2 a 5); tamanhos de 0,45 a 1,25; e
 * esconde (a consulta única de esconder-se lê `abrigosPlantas`, que leva
 * as moitas de `arbustosDoChunk`).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { MapaGerado } from '../src/sim/mapa/janela';
import { JANELAS_4_SEMENTES as JANELAS, janelaComVegetacao } from './apoio/janelas_flora';
import { DENSIDADE_ARVORES_JOGO, DENSIDADE_SUB_BOSQUE_JOGO } from '../src/sim/mapa/preparo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { planejarFlora, resumoDaFlora, type PlanoFlora } from '../src/sim/flora_plano';
import { plantasDaBeiraDoRelevo } from '../src/sim/mapa/plantas_beira';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { moitasDaMataDoRelevo } from '../src/sim/mapa/moitas_mata';
import { cartoesDaBeira, climaEm, mataEm, moitasDaMata, TOM_MOITA_MATA } from '../src/sim/mapa/beira_plantas';
import {
  abrigoDePlantasEm, arbustosDoChunk, moitasDaBeira, quadrosDaMataNoChunk, RAIO_PLANTA, PASSO_SOMBRA_MOITA, sombraDasMoitas,
} from '../src/sim/mapa/mancha_contato';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { lugarNaMata } from '../src/sim/mapa/lugares_mata';
import { FATOR_CHAO_MATA_PADRAO, MISTURA_EXTRA, MOITA_MATA, definirFatorChaoMata } from '../src/sim/chao_mata';
import { clareirasPerto } from '../src/sim/mapa/clareiras';
import { SELO_RELEVO } from '../src/sim/mapa/edicao_relevo';
import { miolosDosMontes } from '../src/sim/mapa/grama_alta';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { floraDoJogo } from './apoio/flora';

/** FL1: os pesos de samambaia e sub-bosque do FL1 (0.1.180), para os testes da metade. */
const MISTURA_FL1_ANTES = { samambaia: 0.26, sub_bosque: 0.3 } as const;

const RESUMO = resumoDaFlora(floraDoJogo());

const janela = (s: number, x: number, z: number) => janelaComVegetacao(s, x, z, DENSIDADE_ARVORES_JOGO);
function plano(s: number, x: number, z: number, fator: number): PlanoFlora {
  const { mapa, veg } = janela(s, x, z);
  return planejarFlora(mapa, veg, RESUMO, {
    densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO, alturaChao: (px, pz) => alturaJogoEm(px, pz, s), fatorChaoMata: fator,
  });
}
/** As moitas da mata da janela inteira no fator. */
function moitas(s: number, x: number, z: number, fator: number) {
  const { mapa } = janela(s, x, z);
  definirFatorChaoMata(fator);
  const out = moitasDaMataDoRelevo(mapa.origem[0], mapa.origem[1], mapa.origem[0] + mapa.largura, mapa.origem[1] + mapa.altura, s);
  definirFatorChaoMata(FATOR_CHAO_MATA_PADRAO);
  return out;
}
const biomaDe = (mapa: MapaGerado, x: number, z: number) => mapa.biomas?.[Math.floor(z) - mapa.origem[1]]?.[Math.floor(x) - mapa.origem[0]];
afterEach(() => definirFatorChaoMata(FATOR_CHAO_MATA_PADRAO));

describe('FL1c: o 1× é o chão de antes', () => {
  it.each(JANELAS)('semente %i (%i, %i): no 1× não há moita da mata', (s, x, z) => expect(moitas(s, x, z, 1)).toEqual([]));

  it('no 1× o chunk tem só as moitas da beira', () => {
    expect(moitasDaMata(0, 0, 200, 200, 42, () => -10, 0)).toEqual([]);
    definirFatorChaoMata(1);
    for (const [cx, cz] of [[6, 9], [8, 11], [10, 6]]) {
      const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
      const so = plantasDaBeiraDoRelevo(x0, z0, x0 + 16, z0 + 16, 42)
        .filter((p) => p.tipo === 'arbusto' && p.x >= x0 && p.x < x0 + 16 && p.z >= z0 && p.z < z0 + 16);
      expect(arbustosDoChunk(cx, cz, 42)).toEqual(so);
      expect(quadrosDaMataNoChunk(cx, cz, 42)).toBe(0);
    }
  });
});

describe('FL1c: a moita da beira é a principal da camada nova da mata', () => {
  it('no 2×, na floresta, há mais moitas de esconder que qualquer outra planta da camada (e que samambaia + folha larga juntas)', () => {
    const conta: Record<string, number> = { moita: 0, samambaia: 0, sub_bosque: 0, f2: 0 };
    for (const [s, x, z] of JANELAS) {
      const { mapa } = janela(s, x, z);
      conta.moita += moitas(s, x, z, 2).filter((p) => biomaDe(mapa, p.x, p.z) === 'floresta').length;
      for (const i of plano(s, x, z, 2).itens) {
        if (!i.fl1 || biomaDe(mapa, i.x, i.z) !== 'floresta') continue;
        conta[i.tipo === 'arbusto' ? 'f2' : i.tipo]++;
      }
    }
    const camada = conta.moita + conta.samambaia + conta.sub_bosque + conta.f2;
    process.stdout.write(`FL1c camada a mais na floresta (2×, 4 janelas): moita da mata ${conta.moita} · samambaia ${conta.samambaia} · folha larga ${conta.sub_bosque} · moitas F2 com mirtilo e morango ${conta.f2} (moita = ${(100 * conta.moita / camada).toFixed(0)} %)\n`);
    expect(conta.moita).toBeGreaterThan(2 * Math.max(conta.samambaia, conta.sub_bosque));
    expect(conta.moita).toBeGreaterThan(conta.samambaia + conta.sub_bosque);
    expect(conta.moita).toBeGreaterThan(conta.f2);
    expect(conta.moita / camada).toBeGreaterThan(0.35);
  });

  it('samambaia e folha larga com cerca de um sexto do que o FL1 somou (R27 e B87; pesos e contagem)', () => {
    const peso = Object.fromEntries(MISTURA_EXTRA) as Record<string, number>;
    expect(peso.samambaia).toBeLessThan(MISTURA_FL1_ANTES.samambaia / 4);
    expect(peso.sub_bosque).toBeLessThan(MISTURA_FL1_ANTES.sub_bosque / 4);
    // A soma continua 1 (a chance por célula é a mesma).
    expect(MISTURA_EXTRA.reduce((a, [, p]) => a + p, 0)).toBeCloseTo(1, 9);
    // Medido: a razão (samambaia + folha larga) ÷ (F2, mirtilo, morango) segue os pesos.
    let ss = 0, f2 = 0;
    for (const [s, x, z] of JANELAS) {
      for (const i of plano(s, x, z, 3).itens) {
        if (!i.fl1) continue;
        if (i.tipo === 'arbusto') f2++;
        else ss++;
      }
    }
    const antes = (MISTURA_FL1_ANTES.samambaia + MISTURA_FL1_ANTES.sub_bosque) / (peso.f2 + peso.mirtilo + peso.morango);
    const razao = ss / f2 / antes;
    process.stdout.write(`FL1c samambaia + folha larga a mais (3×): ${ss} contra ${f2} moitas F2 → ${razao.toFixed(2)} da razão do FL1\n`);
    // LC5: nas zonas a planta de sombra sai da borda e da clareira, e a razão cai um pouco (0,09).
    expect(razao).toBeGreaterThan(0.08);
    expect(razao).toBeLessThan(0.22);
  });
});

describe('FL1c: em touceiras, com clareiras', () => {
  /** Grupos por ligação simples (moitas a até `d` u = a mesma touceira). */
  function grupos(ps: readonly { x: number; z: number }[], d: number): number[] {
    const pai = ps.map((_, i) => i);
    const raiz = (i: number): number => (pai[i] === i ? i : (pai[i] = raiz(pai[i])));
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) if (Math.hypot(ps[i].x - ps[j].x, ps[i].z - ps[j].z) <= d) pai[raiz(i)] = raiz(j);
    }
    const n = new Map<number, number>();
    for (let i = 0; i < ps.length; i++) n.set(raiz(i), (n.get(raiz(i)) ?? 0) + 1);
    return [...n.values()];
  }
  it('as moitas se juntam em touceiras de 3 a 6 (a água e a borda da mata cortam algumas)', () => {
    const tam: number[] = [];
    for (const [s, x, z] of JANELAS) tam.push(...grupos(moitas(s, x, z, 2), 2.2));
    const de3a6 = tam.filter((n) => n >= 3 && n <= 6).length;
    const sozinhas = tam.filter((n) => n === 1).length;
    process.stdout.write(`FL1c touceiras (2×): ${tam.length} grupos · ${de3a6} de 3 a 6 · ${sozinhas} moitas sozinhas · maior ${Math.max(...tam)}\n`);
    // LC5: a trilha e a clareira também cortam (0,58 medido).
    expect(de3a6 / tam.length).toBeGreaterThan(0.55);
    expect(Math.max(...tam)).toBeLessThanOrEqual(12);
  });

  it('clareiras entre elas: nos blocos de 4 u da mata a contagem é agrupada (não Poisson) e boa parte fica vazia', () => {
    for (const [s, x, z] of [[42, 96, 144], [99, 160, -96]] as const) {
      const { mapa } = janela(s, x, z);
      const ms = moitas(s, x, z, 2);
      const B = 4;
      const contagem = new Map<string, number>();
      for (let bz = 1; bz + B < mapa.altura - 1; bz += B) {
        for (let bx = 1; bx + B < mapa.largura - 1; bx += B) {
          let todo = true;
          for (let k = 0; k < B && todo; k++) for (let j = 0; j < B && todo; j++) todo = mapa.biomas?.[bz + k]?.[bx + j] === 'floresta';
          if (todo && mataEm(mapa.origem[0] + bx + B / 2, mapa.origem[1] + bz + B / 2, s) >= MOITA_MATA.mataMin) contagem.set(`${bx},${bz}`, 0);
        }
      }
      for (const p of ms) {
        const bx = Math.floor(p.x) - mapa.origem[0], bz = Math.floor(p.z) - mapa.origem[1];
        const k = `${1 + Math.floor((bx - 1) / B) * B},${1 + Math.floor((bz - 1) / B) * B}`;
        if (contagem.has(k)) contagem.set(k, contagem.get(k)! + 1);
      }
      const v = [...contagem.values()];
      expect(v.length).toBeGreaterThan(40);
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      const varianca = v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length;
      const vazios = v.filter((n) => n === 0).length / v.length;
      process.stdout.write(`FL1c semente ${s}: ${v.length} blocos de 4 u na mata, ${(100 * vazios).toFixed(0)} % vazios, variância/média ${(varianca / m).toFixed(2)}\n`);
      // Poisson daria variância ≈ média e e^(−média) de vazios; a touceira concentra.
      expect(varianca / m).toBeGreaterThan(1.5);
      expect(vazios).toBeGreaterThan(Math.max(0.4, Math.exp(-m) + 0.1));
    }
  });
});

describe('FL1c: tamanhos e lugar', () => {
  it('tamanho variado de 0,45 a 1,25; a maioria cabe a criatura (escala ≥ 0,8)', () => {
    const e = JANELAS.flatMap(([s, x, z]) => moitas(s, x, z, 3).map((p) => p.escala));
    expect(Math.min(...e)).toBeGreaterThanOrEqual(MOITA_MATA.escala[0] - 1e-9);
    expect(Math.max(...e)).toBeLessThanOrEqual(MOITA_MATA.escala[1] + 1e-9);
    expect(Math.min(...e)).toBeLessThan(0.52);
    expect(Math.max(...e)).toBeGreaterThan(1.18);
    const grandes = e.filter((v) => v >= 0.8).length / e.length;
    process.stdout.write(`FL1c tamanhos (3×, ${e.length} moitas): ${Math.min(...e).toFixed(2)}–${Math.max(...e).toFixed(2)}, ${(100 * grandes).toFixed(0)} % com escala ≥ 0,8\n`);
    expect(grandes).toBeGreaterThan(0.5);
  });

  it('na mata e no campo, fora da serra, longe da água; o 3× soma touceiras às do 2× (o 2× é subconjunto)', () => {
    for (const [s, x, z] of JANELAS) {
      const dois = moitas(s, x, z, 2), tres = moitas(s, x, z, 3);
      for (const p of tres) {
        expect(climaEm(p.x, p.z, s).serra).toBeLessThan(MOITA_MATA.serraMax + 0.15);
        expect(aguaComBordaEm(p.x, p.z, s).borda).toBeLessThanOrEqual(-MOITA_MATA.longeAgua);
        expect(p.tipo).toBe('arbusto');
        expect(p.mata).toBe(true);
      }
      const k = (p: { x: number; z: number }) => `${p.x},${p.z}`;
      const t = new Set(tres.map(k));
      for (const p of dois) expect(t.has(k(p))).toBe(true);
      expect(tres.length).toBeGreaterThan(1.6 * dois.length);
    }
  });

  it('a mesma moita em qualquer recorte (chunk a chunk = a janela inteira)', () => {
    const [s, x, z] = JANELAS[0];
    const { mapa } = janela(s, x, z);
    const inteiro = moitasDaMata(mapa.origem[0], mapa.origem[1], mapa.origem[0] + mapa.largura, mapa.origem[1] + mapa.altura, s, (px, pz) => aguaComBordaEm(px, pz, s).borda, 1)
      .map((p) => `${p.x},${p.z}`).sort();
    const pedacos: string[] = [];
    const L = TAMANHO_CHUNK;
    for (let cx = Math.floor(mapa.origem[0] / L); cx * L < mapa.origem[0] + mapa.largura; cx++) {
      for (let cz = Math.floor(mapa.origem[1] / L); cz * L < mapa.origem[1] + mapa.altura; cz++) {
        for (const p of moitasDaMata(cx * L, cz * L, (cx + 1) * L, (cz + 1) * L, s, (px, pz) => aguaComBordaEm(px, pz, s).borda, 1)) {
          if (p.x >= mapa.origem[0] && p.x < mapa.origem[0] + mapa.largura && p.z >= mapa.origem[1] && p.z < mapa.origem[1] + mapa.altura) pedacos.push(`${p.x},${p.z}`);
        }
      }
    }
    expect(pedacos.sort()).toEqual(inteiro);
  });
});

describe('B87: a moita de esconder também no campo', () => {
  /** Janelas com campo de várias sementes. */
  const CAMPOS = [[7, 48, 48], [2024, -304, 256], [9001, 0, 0], [555, 128, -208], [99, 208, -112]] as const;
  it('no campo há várias por tela, menos que na mata, e em touceiras menores', () => {
    let campo = 0, areaCampo = 0, mata = 0, areaMata = 0;
    for (const [s, x, z] of CAMPOS) {
      const { mapa } = janela(s, x, z);
      const n = moitas(s, x, z, 2).filter((p) => biomaDe(mapa, p.x, p.z) === 'planicie').length;
      const area = mapa.biomas!.flat().filter((b) => b === 'planicie').length;
      // Em toda janela com campo de verdade, não só na média.
      if (area > 800) expect(n / area, `semente ${s}`).toBeGreaterThan(0.025);
      campo += n;
      areaCampo += area;
      mata += moitas(s, x, z, 2).filter((p) => biomaDe(mapa, p.x, p.z) === 'floresta').length;
      areaMata += mapa.biomas!.flat().filter((b) => b === 'floresta').length;
    }
    // A tela mostra ~160 u² (`lugar_a_vista.VISTA`).
    process.stdout.write(`B87 moitas de esconder por tela: campo ${(160 * campo / areaCampo).toFixed(1)} · mata ${(160 * mata / areaMata).toFixed(1)}\n`);
    expect(areaCampo).toBeGreaterThan(8000);
    expect(160 * campo / areaCampo).toBeGreaterThan(5);
    expect(mata / areaMata).toBeGreaterThan(1.2 * campo / areaCampo);
  });

  it('não nasce nas clareiras nem no miolo do monte de grama alta', () => {
    let montes = 0;
    for (const [s, x, z] of CAMPOS) {
      const { mapa } = janela(s, x, z), ms = moitas(s, x, z, 2), noMiolo = miolosDosMontes(s);
      const [ox, oz] = mapa.origem;
      for (const p of ms) expect(noMiolo(p.x, p.z)).toBe(false);
      for (const c of clareirasPerto(ox, oz, ox + mapa.largura, oz + mapa.altura, s)) {
        for (const p of ms) expect(Math.hypot(p.x - c.x, p.z - c.z)).toBeGreaterThanOrEqual(c.raio + 1);
      }
      for (let a = ox; a < ox + mapa.largura; a += 2) for (let b = oz; b < oz + mapa.altura; b += 2) if (noMiolo(a, b)) montes++;
    }
    expect(montes).toBeGreaterThan(100);
    // A clareira do início entra na lista de qualquer área em volta dela.
    const [ix, iz] = inicioDoMundo(42);
    expect(clareirasPerto(ix - 4, iz - 4, ix + 4, iz + 4, 42)).toContainEqual({ x: ix + 0.5, z: iz + 0.5, raio: 3.5 });
  });

  it('a do fundo da cratera sai do abrigo e da sombra, como o cartão dela', () => {
    const [s, x, z] = JANELAS[0], p = moitas(s, x, z, 2)[5];
    const cx = Math.floor(p.x / TAMANHO_CHUNK), cz = Math.floor(p.z / TAMANHO_CHUNK);
    const tem = (l: readonly { x: number; z: number }[]): boolean => l.some((q) => q.x === p.x && q.z === p.z);
    expect(tem(arbustosDoChunk(cx, cz, s))).toBe(true);
    expect(tem(arbustosDoChunk(cx, cz, s, [{ x: p.x, z: p.z, ...SELO_RELEVO.cratera }]))).toBe(false);
  });
});

describe('FL1c: serve de esconderijo, como na beira', () => {
  it('cada moita da mata entra no abrigo do chunk (espécie moita da beira, no fim) e esconde no miolo', () => {
    let n = 0;
    for (const [s, x, z] of JANELAS) {
      const { mapa } = janela(s, x, z);
      const L = TAMANHO_CHUNK;
      for (let cx = Math.ceil(mapa.origem[0] / L); (cx + 1) * L <= mapa.origem[0] + mapa.largura; cx++) {
        for (let cz = Math.ceil(mapa.origem[1] / L); (cz + 1) * L <= mapa.origem[1] + mapa.altura; cz++) {
          const arbustos = arbustosDoChunk(cx, cz, s);
          const lista = moitasDaBeira(arbustos);
          const k = arbustos.filter((p) => p.mata).length;
          // A sombra delas é o fim da malha: a etapa do TESTE DE GPU corta por ali.
          const antes = sombraDasMoitas(arbustos.slice(0, lista.length - k), () => 0)?.length ?? 0;
          const toda = sombraDasMoitas(arbustos, () => 0)?.length ?? 0;
          expect((toda - antes) / (4 * PASSO_SOMBRA_MOITA)).toBe(quadrosDaMataNoChunk(cx, cz, s));
          const da = lista.slice(lista.length - k);
          for (const p of da) {
            expect(p.mata).toBe(true);
            expect(p.especie).toBe('moita_beira');
            expect(abrigoDePlantasEm(lista, p.x, p.z)).toBe(1);
            // A 0,8 do raio ainda esconde (a criatura entra na moita).
            expect(abrigoDePlantasEm(lista, p.x + 0.8 * p.raio, p.z)).toBeGreaterThanOrEqual(0.5);
            n++;
          }
          expect(lista.slice(0, lista.length - k).some((p) => p.mata)).toBe(false);
        }
      }
    }
    expect(n).toBeGreaterThan(200);
    // Raio do abrigo: o da moita da beira × a escala (0,34–0,94 u).
    expect(RAIO_PLANTA.moita_beira * MOITA_MATA.escala[1]).toBeCloseTo(0.9375, 4);
  });

  it('no lugar LEVAR AO MEIO DA MATA há touceira de esconder perto (≤ 15 m)', () => {
    const { mapa, veg } = janela(42, 96, 144);
    const meio = lugarNaMata(mapa, 'meio', 136, 184, veg.arvores, 0, () => true)!;
    const perto = moitas(42, 96, 144, 2).map((p) => Math.hypot(p.x - meio.x, p.z - meio.z));
    expect(Math.min(...perto)).toBeLessThan(15);
  });
});

describe('FL1c: o desenho é o da moita da beira', () => {
  it('os cartões da moita da mata são os da moita da beira, com o tom marcado (+2) para a etapa do TESTE DE GPU', () => {
    const ms = moitas(42, 96, 144, 2).slice(0, 20);
    const cm = cartoesDaBeira(ms);
    const cb = cartoesDaBeira(ms.map((p) => ({ ...p, mata: false })));
    expect(cm.length).toBe(cb.length);
    for (let i = 0; i < cm.length; i++) {
      expect(cm[i].tom).toBeCloseTo(cb[i].tom + TOM_MOITA_MATA, 9);
      expect({ ...cm[i], tom: 0 }).toEqual({ ...cb[i], tom: 0 });
      expect(cb[i].tom).toBeLessThan(1.0001);
    }
  });
});

describe('FL1c: custo por chunk', () => {
  it('moitas, cartões, triângulos (cartões na tela e na sombra) no 2× e 3×', () => {
    const linhas: string[] = [];
    for (const f of [2, 3]) {
      let m = 0, cartoes = 0, sombra = 0, chunks = 0;
      for (const [s, x, z] of [[42, 96, 144], [99, 160, -96]] as const) {
        const { mapa } = janela(s, x, z);
        definirFatorChaoMata(f);
        const L = TAMANHO_CHUNK;
        for (let cx = Math.ceil(mapa.origem[0] / L); (cx + 1) * L <= mapa.origem[0] + mapa.largura; cx++) {
          for (let cz = Math.ceil(mapa.origem[1] / L); (cz + 1) * L <= mapa.origem[1] + mapa.altura; cz++) {
            const ms = moitasDaMataDoRelevo(cx * L, cz * L, (cx + 1) * L, (cz + 1) * L, s);
            m += ms.length;
            cartoes += cartoesDaBeira(ms).length;
            sombra += 2 * quadrosDaMataNoChunk(cx, cz, s);
            chunks++;
          }
        }
        definirFatorChaoMata(FATOR_CHAO_MATA_PADRAO);
      }
      // O cartão em pé tem 4 triângulos; na sombra a copa deitada vai com 2.
      linhas.push(`${f}×: ${(m / chunks).toFixed(1)} moitas/chunk · ${(cartoes / chunks).toFixed(0)} cartões (${Math.round((4 * cartoes) / chunks)} tri na tela) · ${Math.round(sombra / chunks)} tri na sombra · 0 chamadas novas`);
      // Mais leve que o domo de antes (35 por moita).
      expect(sombra / m).toBeLessThan(35);
      // LC5: a borda das clareiras é de moita (18 por chunk; a cena da mata não passa dos 833 mil triângulos).
      if (f === 2) expect(m / chunks).toBeLessThan(19);
    }
    process.stdout.write(`FL1c custo da moita da mata (chunks inteiros das janelas 42/96,144 e 99/160,-96):\n  ${linhas.join('\n  ')}\n`);
  });
});
