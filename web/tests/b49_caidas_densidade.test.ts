import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import caidasJson from '../src/data/caidas.json';
import { chunksDaJanela, DENSIDADE_SUB_BOSQUE_JOGO, prepararJanela, type FloraChunk } from '../src/sim/mapa/preparo';
import { caidaProvavel, caidaSeriaPonte, resumoDaFlora } from '../src/sim/flora_plano';
import { comRaizes, type FloraAsset } from '../src/flora_detalhada';
import { CAIDAS_DADOS, PROPORCAO_RECENTE, caidaMaisPerto, ponteDeCaidas, ponteFica, type FormaCaida } from '../src/sim/caidas';
import { FORMAS_COPA_CAIDA, PREFIXO_COPA_CAIDA, TOPO_DO_CAPIM, malhasDeCaidos } from '../src/sim/caidos_malha';
import { TRONCO_PROB } from '../src/sim/mapa/beira_mata';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { alturaChao } from '../src/sim/mapa/altura_jogo';

/**
 * B49 (operador, 2026-12-17, sobre a 0.1.122): (a) a copa deitada da recente
 * não aparecia — nascia na altura do capim (0,05–0,6 u) e sumia no tapete;
 * (b) caídas e troncos no rio em excesso, e a ponte deve ser rara. A
 * densidade mora em `dados/caidas.json`. Medido na semente 42, 3×3 janelas
 * em volta do início (0,058 km²): antes 133 caídas no chão, 24 no rio, 42
 * pontes.
 */
const base = JSON.parse(readFileSync('public/data/flora.json', 'utf8')) as FloraAsset;
const f1 = JSON.parse(readFileSync('public/data/flora_f1.json', 'utf8')) as FloraAsset;
const RESUMO = resumoDaFlora(comRaizes({ meshes: { ...base.meshes, ...f1.meshes } }) as never);
const S = 42;
/** As 3×3 janelas de 80 u em volta da janela do início (96, 144). */
const JANELAS: ReadonlyArray<[number, number]> = [];
for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) (JANELAS as Array<[number, number]>).push([96 + 80 * i, 144 + 80 * j]);
const AREA_KM2 = (3 * 80) ** 2 / 1e6;

interface Conta { recentes: number; antigas: number; rio: number; pontes: number; floras: FloraChunk[] }
const memo = new Map<string, Conta>();
function contar(ox: number, oz: number): Conta {
  const k = `${ox},${oz}`;
  if (memo.has(k)) return memo.get(k)!;
  const prep = prepararJanela(ox, oz, S, chunksDaJanela(ox, oz), [], undefined, RESUMO);
  const chao = (x: number, z: number): number => alturaChao(prep.mapa.relevo, x, z, S);
  const agua = (x: number, z: number): number => (aguaComBordaEm(x, z, S).borda > 0 ? 1 : 0);
  const c: Conta = { recentes: 0, antigas: 0, rio: 0, pontes: 0, floras: prep.floras! };
  for (const f of prep.floras!) {
    for (const k of f.caidas) {
      // O tronco do rio desce para a água (a ponta mais baixa que a raiz).
      if (k.y1 < k.y0 - 0.05) c.rio++;
      else if (k.tipo === 'recente') c.recentes++;
      else c.antigas++;
      if ([0.3, 0.5, 0.7].some((t) => ponteDeCaidas([k], k.x0 + (k.x1 - k.x0) * t, k.z0 + (k.z1 - k.z0) * t, chao, agua) !== null)) c.pontes++;
    }
  }
  memo.set(k, c);
  return c;
}

describe('B49 — os números num bloco de dados', () => {
  it('dados/caidas.json manda: chão, recentes, rio e ponte', () => {
    expect(CAIDAS_DADOS.probChao).toBe(caidasJson.chao.prob_celula);
    expect(CAIDAS_DADOS.probChao).toBeLessThan(0.006);
    expect(PROPORCAO_RECENTE).toBe(caidasJson.chao.proporcao_recente);
    expect(TRONCO_PROB).toBe(caidasJson.rio.prob);
    expect(TRONCO_PROB).toBeLessThan(0.7);
    expect(CAIDAS_DADOS.chancePonte).toBe(caidasJson.ponte.chance);
    expect(CAIDAS_DADOS.chancePonte).toBeLessThan(0.5);
  });

  it('a ponte do chão é raridade explícita: só `chancePonte` das células ficam', () => {
    let n = 0, ficam = 0;
    for (let x = -150; x < 150; x += 2) for (let z = -150; z < 150; z += 2) { n++; if (ponteFica(x, z)) ficam++; }
    expect(ficam / n).toBeGreaterThan(CAIDAS_DADOS.chancePonte - 0.03);
    expect(ficam / n).toBeLessThan(CAIDAS_DADOS.chancePonte + 0.03);
  });

  it('caidaSeriaPonte: o tronco que cruza a água é ponte; no seco, não', () => {
    // Um ponto na água e um no seco, perto do início.
    let molhado: [number, number] | null = null, seco: [number, number] | null = null;
    for (let x = 96; x < 256 && !(molhado && seco); x += 1) for (let z = 144; z < 304; z += 1) {
      const b = aguaComBordaEm(x, z, S).borda;
      if (!molhado && b > 1.5) molhado = [x, z];
      if (!seco && b < -12) seco = [x, z];
    }
    expect(molhado && seco).toBeTruthy();
    // O tronco (Troncos_caidos_2, ~3,7 u) com a raiz 1,8 u antes do ponto molhado, apontando para ele (giro 0 → +X).
    expect(caidaSeriaPonte('Troncos_caidos_2', molhado![0] - 1.8, molhado![1], 0, 1, S)).toBe(true);
    expect(caidaSeriaPonte('Troncos_caidos_2', seco![0], seco![1], 0, 1, S, () => 0)).toBe(false);
  });
});

describe('B49 — a densidade na semente 42 (3×3 janelas em volta do início)', () => {
  it.each(JANELAS)('janela %i,%i: caídas de 0 a 12, troncos no rio até 5, pontes até 5', (ox, oz) => {
    const c = contar(ox, oz);
    expect(c.recentes + c.antigas).toBeLessThanOrEqual(12);
    expect(c.rio).toBeLessThanOrEqual(5);
    expect(c.pontes).toBeLessThanOrEqual(5);
  });

  it('por km²: caídas no chão ≤ 1000 (eram 2309), troncos no rio ≤ 260 (eram 417), pontes ≤ 200 (eram 729)', () => {
    const t = JANELAS.map(([x, z]) => contar(x, z)).reduce((a, c) => ({
      recentes: a.recentes + c.recentes, antigas: a.antigas + c.antigas, rio: a.rio + c.rio, pontes: a.pontes + c.pontes,
    }), { recentes: 0, antigas: 0, rio: 0, pontes: 0 });
    const km = (n: number): number => n / AREA_KM2;
    expect(km(t.recentes + t.antigas), JSON.stringify(t)).toBeLessThanOrEqual(1000);
    expect(km(t.rio), JSON.stringify(t)).toBeLessThanOrEqual(260);
    expect(km(t.pontes), JSON.stringify(t)).toBeLessThanOrEqual(200);
    // Ainda existem: recentes, antigas, troncos no rio (o rastro do B45 lê a lista deles) e alguma ponte.
    expect(t.recentes).toBeGreaterThan(0);
    expect(t.antigas).toBeGreaterThan(t.recentes);
    expect(t.rio).toBeGreaterThan(0);
    expect(t.pontes).toBeGreaterThan(0);
  });

  it('o rastro na água (B45) segue com a lista de troncos: cada tronco do rio vira obstáculo do chunk dele', () => {
    let troncosRio = 0, obstaculosTronco = 0;
    for (const [x, z] of JANELAS) {
      for (const f of contar(x, z).floras) {
        troncosRio += f.caidas.filter((k) => k.y1 < k.y0 - 0.05).length;
        obstaculosTronco += f.obstaculos.filter((o) => !o.pedra).length;
      }
    }
    expect(troncosRio).toBeGreaterThan(0);
    expect(obstaculosTronco).toBeGreaterThanOrEqual(troncosRio);
  });
});

describe('B49 — os botões LEVAR À… seguem achando alvo', () => {
  const inicio = { x: 96 + 40, z: 144 + 40 };

  it('a janela do início tem uma recente e uma antiga', () => {
    const fl = contar(96, 144).floras.flatMap((f) => f.caidas);
    expect(caidaMaisPerto(fl, inicio.x, inicio.z, 'recente')).not.toBeNull();
    expect(caidaMaisPerto(fl, inicio.x, inicio.z, 'antiga')).not.toBeNull();
  });

  it.each(['recente', 'antiga', 'ponte'] as const)('além da janela (%s): a regra do mapa dá um candidato, e a janela lá tem uma de fato', (tipo) => {
    // De longe do início, onde a janela pode não ter nenhuma.
    const de = { x: 520, z: -340 };
    const p = caidaProvavel(de.x, de.z, S, tipo, DENSIDADE_SUB_BOSQUE_JOGO);
    expect(p).not.toBeNull();
    // A janela que segue o animal: ele no meio dela.
    const ox = Math.round((p!.x - 40) / 16) * 16, oz = Math.round((p!.z - 40) / 16) * 16;
    const prep = prepararJanela(ox, oz, S, chunksDaJanela(ox, oz), [], undefined, RESUMO);
    const formas: FormaCaida[] = prep.floras!.flatMap((f) => f.caidas);
    if (tipo === 'ponte') {
      const agua = (x: number, z: number): number => (aguaComBordaEm(x, z, S).borda > 0 ? 1 : 0);
      const chao = (x: number, z: number): number => alturaChao(prep.mapa.relevo, x, z, S);
      expect(formas.some((k) => ponteDeCaidas([k], (k.x0 + k.x1) / 2, (k.z0 + k.z1) / 2, chao, agua) !== null)).toBe(true);
    } else {
      expect(caidaMaisPerto(formas, p!.x, p!.z, tipo)).not.toBeNull();
    }
  });
});

describe('B49 — a copa deitada da recente aparece: folhas acima do capim', () => {
  const malhas = malhasDeCaidos();
  it.each(FORMAS_COPA_CAIDA)('%s: a maior parte da folhagem fica acima do topo do capim', (forma) => {
    const v = malhas[`${PREFIXO_COPA_CAIDA}_${forma}`].v;
    let acima = 0, n = 0, soma = 0;
    for (let i = 1; i < v.length; i += 3) { n++; soma += v[i]; if (v[i] >= TOPO_DO_CAPIM) acima++; }
    // Na 0.1.122 a folhosa tinha ~20% dos vértices acima de 0,4 u e média ~0,3 u.
    expect(acima / n, forma).toBeGreaterThan(0.5);
    expect(soma / n, forma).toBeGreaterThan(TOPO_DO_CAPIM);
  });
});
