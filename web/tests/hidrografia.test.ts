import { readFileSync } from 'node:fs';
import { naMontanha } from './apoio/na_montanha';
import { describe, expect, it } from 'vitest';
import { SEMENTE_MUNDO, elevacao, nivelDeJogo } from '../src/sim/mapa/campo';
import { baciaEm } from '../src/sim/mapa/bacia';
import { chunkDeCelula, gerarChunk } from '../src/sim/mapa/chunk';
import { barraDoLago, descreverBacia } from '../src/sim/mapa/hidrografia';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { gerarJanela } from '../src/sim/mapa/janela';
import { LONGE_DO_RELEVO, aguaFixaEm, aguaPodeTocarArea, alturaProcedural, baseJogo, hidroDoRelevo } from '../src/sim/mapa/relevo';
import { pedraEm } from '../src/sim/mapa/montanha_pedra';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { geometriaAguaInterior } from '../src/terreno_relevo_view';
import { campoAguaDaJanela } from '../src/mundo_chunks';

const S = SEMENTE_MUNDO;

/** Bacia da origem: o jogo começa perto do seu lago. */
function baciaInicial() {
  const { gx, gz } = baciaEm(0, 0, S);
  return descreverBacia(gx, gz, S, baseJogo);
}

it('os sais da hidrografia não ganham colisão nova', () => {
  // Quantos sais seguidos cada um usa (o maior `+ k`, mais um); sem entrada, 1.
  const faixa: Record<string, number> = {
    S_MARGEM: 24, S_POCA_LAGO: 8, S_DECOR: 33, S_DELTA: 4, S_OLHO: 2, S_SAIDA: 2,
  };
  const fonte = readFileSync(new URL('../src/sim/mapa/hidrografia.ts', import.meta.url), 'utf8');
  const sais = [...fonte.matchAll(/^const (S_\w+) = (\d+);/gm)].map((m) => ({ nome: m[1], de: Number(m[2]), ate: Number(m[2]) + (faixa[m[1]] ?? 1) }));
  expect(sais.length).toBeGreaterThanOrEqual(23);
  const colisoes: string[] = [];
  sais.forEach((a, i) => sais.slice(i + 1).forEach((b) => {
    if (a.de < b.ate && b.de < a.ate) colisoes.push([a.nome, b.nome].sort().join(' × '));
  }));
  // As de hoje: campos diferentes com o mesmo sal; separá-las mudaria o mapa.
  expect(colisoes.sort()).toEqual([
    'S_ENSEADA × S_POCA_LAGO', 'S_LAGOA × S_LAMA', 'S_LAGOA × S_POCA_LAGO', 'S_LAMA × S_POCA_LAGO',
  ]);
});

describe('G1 — bacias fechadas, rio e lago no mesmo mundo', () => {
  it('coloca início seco na margem do lago; jogo, malha e água de grade concordam', () => {
    const [sx, sz] = inicioDoMundo();
    const b = baciaInicial();
    expect(Math.hypot(b.lagoX - sx, b.lagoZ - sz)).toBeLessThan(b.raioLago + 30);
    const lago = aguaFixaEm(b.lagoX, b.lagoZ)!;
    expect(lago?.tipo).toBe('lago');
    expect(lago.nivel).toBeCloseTo(b.nivelLago, 5);
    expect(alturaProcedural(b.lagoX, b.lagoZ, S)).toBeLessThan(lago.nivel);
    expect(aguaFixaEm(sx + 0.5, sz + 0.5)).toBeNull();
    const x = Math.floor(b.lagoX), z = Math.floor(b.lagoZ);
    const mapa = gerarJanela(Math.floor((sx - 40) / 16) * 16, Math.floor((sz - 40) / 16) * 16);
    const lx = x - mapa.origem[0], lz = z - mapa.origem[1];
    expect(mapa.celulas[lz][lx]).toBe('~');
    const g = campoAguaDaJanela(mapa);
    const c = { x: lx, y: lz };
    expect(g.rios.has(g.indice(c))).toBe(true);
    expect(g.campo(c).agua).toBeGreaterThan(0);
    expect(g.chao[g.indice(c)] + g.campo(c).agua).toBeCloseTo(aguaFixaEm(x + 0.5, z + 0.5)!.nivel, 5);
    const { cx, cz } = chunkDeCelula(x, z);
    const geo = geometriaAguaInterior(gerarChunkRelevo(cx, cz, S));
    expect(geo).not.toBeNull();
    expect(geo!.getIndex()!.count).toBeGreaterThan(0);
    const pos = geo!.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getY(i))).toBe(true);
    }
    geo!.dispose();
  });

  // As sementes 0, 1, 7, 42 e a do mundo têm as mesmas duas conferências em
  // `mundo_sementes` (lago da bacia do início e das vizinhas, início seco).
  // Quatro casos: cada semente custa ~0,25 s de início e hidrografia frios.
  const EM_MUNDO_SEMENTES = [0, 1, 7, 42, S];
  const SEMENTES_G1 = [...Array.from({ length: 50 }, (_, i) => i), 777, 314159].filter((s) => !EM_MUNDO_SEMENTES.includes(s));
  it.each([0, 1, 2, 3])('sementes diferentes têm lago terminal e início seco, sem mar nem limite de 1024 (parte %i de 4)', (parte) => {
    const n = Math.ceil(SEMENTES_G1.length / 4);
    for (const seed of SEMENTES_G1.slice(parte * n, (parte + 1) * n)) {
      const [sx, sz] = inicioDoMundo(seed);
      const { gx, gz } = baciaEm(0, 0, seed);
      const b = descreverBacia(gx, gz, seed, baseJogo);
      expect(aguaFixaEm(b.lagoX, b.lagoZ, seed)?.tipo, `lago ${seed}`).toBe('lago');
      expect(aguaFixaEm(sx + 0.5, sz + 0.5, seed), `início seco ${seed}`).toBeNull();
    }
  });

  it('bacia remota (20, −17) tem lago, sem limite de 1024', () => {
    const remoto = descreverBacia(20, -17, S, baseJogo);
    expect(aguaFixaEm(remoto.lagoX, remoto.lagoZ)?.tipo).toBe('lago');
  });

  it.each([-3, -2, -1, 0, 1, 2, 3])('bacias da linha %i: cada rio começa na nascente, desce sem subir, mantém água até o lago e não atravessa divisor', (gz) => {
    let rios = 0;
    for (let gx = -3; gx <= 3; gx++) {
      const b = descreverBacia(gx, gz, S, baseJogo);
      expect(b.rios.length).toBeGreaterThan(0);
      for (const r of b.rios) {
        rios++;
        expect(r.comprimento).toBeGreaterThan(24);
        for (let i = 0; i < r.niveis.length; i++) {
          const x = r.pontos[2 * i], z = r.pontos[2 * i + 1];
          const pos = baciaEm(x, z, S);
          expect([pos.gx, pos.gz], `rio ${gx},${gz} ponto ${i}`).toEqual([gx, gz]);
          // Nunca sobe — exceto acompanhando o chão (A8c): numa baixada mais
          // funda que o destino o nível desce com ela e volta com o chão, em
          // vez de ficar suspenso no nível do destino.
          // (Na chegada — 4 u antes da margem do lago ou da junção — o nível
          // assume o do destino.)
          const chegada = Math.hypot(x - b.lagoX, z - b.lagoZ) < b.raioLago + 6 ||
            (r.afluente && i > r.niveis.length - 5);
          if (i && !chegada) expect(r.niveis[i], `nível no ponto ${i}`).toBeLessThanOrEqual(
            Math.max(r.niveis[i - 1], baseJogo(x, z, S) - 0.1) + 1e-8);
          // N4: a barra de foz, na ponta do delta, é terra no eixo do rio.
          if (barraDoLago(b, x, z) > -0.3) continue;
          const agua = aguaFixaEm(x, z);
          expect(agua, `trecho molhado ${gx},${gz}:${i}`).not.toBeNull();
          // Na montanha uma pedra da queda pode sair da água: conta o leito sob ela.
          if (!pedraEm(x, z, S, LONGE_DO_RELEVO).bloco) expect(alturaProcedural(x, z, S)).toBeLessThan(agua!.nivel);
        }
        if (!r.afluente) {
          expect(r.niveis.at(-1)).toBe(b.nivelLago);
          continue;
        }
        // Afluente: a foz é um ponto do rio principal, com o nível dele ali.
        const principal = b.rios[0];
        expect(principal.afluente).toBe(false);
        const n = r.niveis.length - 1;
        const fx = r.pontos[2 * n], fz = r.pontos[2 * n + 1];
        let achou = false;
        for (let i = 0; i < principal.niveis.length; i++) {
          if (principal.pontos[2 * i] === fx && principal.pontos[2 * i + 1] === fz) {
            expect(r.niveis[n]).toBe(principal.niveis[i]);
            achou = true;
          }
        }
        expect(achou, `foz do afluente ${gx},${gz}`).toBe(true);
      }
    }
    expect(rios).toBeGreaterThan(7);
  });

  it('rio principal longo e sinuoso atravessa muitos chunks até o lago; afluentes formam rede', () => {
    let principais = 0, caminho = 0, sinuosidade = 0, afluentes = 0, raioLago = 0, lagos = 0;
    for (let gz = -3; gz <= 3; gz++) for (let gx = -3; gx <= 3; gx++) {
      const b = descreverBacia(gx, gz, S, baseJogo);
      const p = b.rios[0];
      expect(p.afluente).toBe(false);
      const n = p.niveis.length - 1;
      const chunks = new Set<string>();
      for (let i = 0; i <= n; i++) chunks.add(`${Math.floor(p.pontos[2 * i] / 16)},${Math.floor(p.pontos[2 * i + 1] / 16)}`);
      // Um caminho a seguir, não um traço num chunk só.
      expect(p.comprimento, `principal ${gx},${gz}`).toBeGreaterThan(90);
      expect(chunks.size, `chunks do principal ${gx},${gz}`).toBeGreaterThanOrEqual(6);
      principais++;
      caminho += p.comprimento;
      sinuosidade += p.comprimento / Math.hypot(p.pontos[2 * n] - p.pontos[0], p.pontos[2 * n + 1] - p.pontos[1]);
      afluentes += b.rios.filter((r) => r.afluente).length;
      if (!b.pantano) {
        lagos++;
        raioLago += b.raioLago;
      }
    }
    expect(caminho / principais).toBeGreaterThan(150);
    expect(sinuosidade / principais).toBeGreaterThan(1.1);
    // N6: o principal segue o fundo do vale e chega mais perto da nascente
    // dos afluentes; os mais curtos que `AFLUENTE_MIN` saem (medido 0,88).
    expect(afluentes / principais).toBeGreaterThan(0.85);
    // Lago modesto: o caminho a seguir é o rio (operador, 2026-12-04).
    expect(raioLago / lagos).toBeGreaterThan(7);
    expect(raioLago / lagos).toBeLessThan(12.5);
    // Achar rio vagando: ~metade do mundo fica a 32 células de um rio (antes 23%).
    let perto = 0, total = 0;
    for (let z = -1024; z < 1024; z += 64) for (let x = -1024; x < 1024; x += 64) {
      total++;
      if (hidroDoRelevo(x, z).distRio < 32) perto++;
    }
    expect(perto / total).toBeGreaterThan(0.4);
  });

  it('a borda entre chunks é a do mundo, na malha e no nível', () => {
    const b = baciaInicial();
    const { cx, cz } = chunkDeCelula(Math.floor(b.lagoX), Math.floor(b.lagoZ));
    const a = gerarChunkRelevo(cx, cz, S);
    const vizinho = gerarChunkRelevo(cx + 1, cz, S);
    for (let j = 0; j <= 32; j++) {
      const wz = cz * 16 + j / 2;
      expect(alturaProcedural((cx + 1) * 16, wz, S)).toBeCloseTo(a.campo.base[(j + 1) * 35 + 33], 5);
      expect(a.campo.base[(j + 1) * 35 + 33]).toBe(vizinho.campo.base[(j + 1) * 35 + 1]);
    }
    // Dos dois lados da divisa o nível é o da coordenada de mundo.
    const ca = gerarChunk(cx, cz), cb = gerarChunk(cx + 1, cz);
    const nivelEm = (x: number, z: number): number =>
      aguaFixaEm(x + 0.5, z + 0.5) ? 0 : nivelDeJogo(Math.fround(elevacao(x, z)));
    for (let j = 0; j < 16; j++) {
      expect(ca.nivel[j * 16 + 15]).toBe(nivelEm(cx * 16 + 15, cz * 16 + j));
      expect(cb.nivel[j * 16]).toBe(nivelEm(cx * 16 + 16, cz * 16 + j));
    }
    expect(aguaPodeTocarArea(Math.floor(b.lagoX / 16) * 16, Math.floor(b.lagoZ / 16) * 16, 16, 16, S)).toBe(true);
  });

  let naPedra = 0;
  // 10.000 pares, em oito faixas: a que cruza a montanha lê a rocha a frio.
  it.each([0, 1, 2, 3, 4, 5, 6, 7])('faixa %i: borda entre chunks e regiões, 1.250 pares de mundo, não depende da ordem', (faixa) => {
    const pontos: Array<[number, number]> = [];
    for (let i = 1250 * faixa; i < 1250 * (faixa + 1); i++) {
      const x = (i % 100) * 16 - 800;
      const z = Math.floor(i / 100) * 16 - 800;
      pontos.push([x, z]);
    }
    const antes = pontos.map(([x, z]) => [aguaFixaEm(x, z), alturaProcedural(x, z, S)]);
    pontos.reverse();
    for (let i = 0; i < pontos.length; i++) {
      const [x, z] = pontos[i];
      expect([aguaFixaEm(x, z), alturaProcedural(x, z, S)]).toEqual(antes[antes.length - 1 - i]);
      // 10 mil pares ladeando bordas de chunk, inclusive divisores de bacia:
      // o leito escavado não pode criar degrau na malha compartilhada.
      const zz = z + (i * 0.6180339887 % 16);
      const left = alturaProcedural(x - 0.001, zz, S);
      const right = alturaProcedural(x + 0.001, zz, S);
      // A face do bloco da montanha é a prumo mesmo: ali só se pede que os dois lados sejam o mundo, sem emenda.
      if (pedraEm(x - 0.001, zz, S, LONGE_DO_RELEVO).bloco || pedraEm(x + 0.001, zz, S, LONGE_DO_RELEVO).bloco) naPedra++;
      else expect(Math.abs(left - right), `degrau na emenda ${x},${zz}`).toBeLessThan(0.04);
    }
    expect(naPedra).toBeLessThan(1000);
  });

  it('A5 — foz: chega serpenteando, entra uma vez, sem joelho, e a boca abre sem trecho de largura constante', () => {
    let rios = 0, curvos = 0;
    for (const seed of [S, 42]) for (let gz = -3; gz <= 3; gz++) for (let gx = -3; gx <= 3; gx++) {
      const b = descreverBacia(gx, gz, seed, baseJogo);
      const principal = b.rios[0];
      for (const r of b.rios) {
        // O rio da montanha tem perfil e largura próprios (`ma2_rios`).
        if (naMontanha(r.pontos, seed)) continue;
        rios++;
        const P = r.pontos, n = r.niveis.length - 1;
        const dx = P[2 * n], dz = P[2 * n + 1];
        const nome = `${seed} ${gx},${gz} ${r.afluente ? 'afluente' : 'rio'}`;
        // Margem da água do destino: lago, ou a lâmina do principal na confluência.
        let margem = b.raioLago * 0.93;
        if (r.afluente) {
          const j = Array.from({ length: principal.niveis.length }, (_, i) => i)
            .find((i) => principal.pontos[2 * i] === dx && principal.pontos[2 * i + 1] === dz)!;
          margem = principal.raios[j] * 0.7;
        }
        const d = (i: number) => Math.hypot(P[2 * i] - dx, P[2 * i + 1] - dz);
        let k = n;
        for (let i = 1; i <= n; i++) if (d(i) < margem) { k = i; break; }
        // Entra uma vez: depois de chegar perto (margem + 4), só se aproxima.
        for (let i = 1; i <= n; i++) if (d(i - 1) < margem + 4) expect(d(i), `${nome} reentra em ${i}`).toBeLessThan(d(i - 1));
        // Sem joelho onde a boca abre (≤ 20° por segmento).
        const giro = (i: number) => {
          const ax = P[2 * i] - P[2 * i - 2], az = P[2 * i + 1] - P[2 * i - 1];
          const bx = P[2 * i + 2] - P[2 * i], bz = P[2 * i + 3] - P[2 * i + 1];
          return Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) * 180 / Math.PI;
        };
        for (let i = 1; i < n; i++) {
          if (d(i) < margem + (r.afluente ? 5 : 10) + 4) expect(giro(i), `${nome} joelho em ${i}`).toBeLessThanOrEqual(20 + 1e-6);
        }
        // Largura: cresce sempre (nada constante) e abre em boca antes da margem.
        for (let i = 1; i <= n; i++) expect(r.raios[i], `${nome} raio ${i}`).toBeGreaterThan(r.raios[i - 1]);
        // N4: no lago a boca abre de leve (era > 1, a trombeta): o delta faz a foz.
        if (k > 6) expect(r.raios[k] - r.raios[k - 6], `${nome} boca`).toBeGreaterThan(r.afluente ? 0.5 : 0.4);
        // O meandro não morre na boca: a linha ainda vira nos 6 pontos antes da margem.
        if (!r.afluente) {
          let soma = 0;
          for (let i = Math.max(1, k - 6); i <= k; i++) soma += giro(i);
          if (soma / Math.min(7, k) > 6) curvos++;
        }
      }
    }
    expect(rios).toBeGreaterThan(150);
    // Censo da A5 (4 sementes, 7×7 bacias): com o envelope antigo (zero na foz)
    // 74% das bocas viravam > 6°/ponto antes da margem; com a fase ancorada, 84%.
    const rioLago = [S, 42].flatMap((seed) => Array.from({ length: 49 }, (_, i) =>
      descreverBacia((i % 7) - 3, Math.floor(i / 7) - 3, seed, baseJogo).rios.filter((r) => !r.afluente && !naMontanha(r.pontos, seed)).length))
      .reduce((a, c) => a + c, 0);
    expect(curvos / rioLago).toBeGreaterThan(0.8);
  });

  // Censo da A5 (S e 42, 7×7 bacias, ±5 células da junção): antes 18 de 94
  // confluências passavam de 0,35 (máx. 0,77, poço sob o principal íngreme);
  // depois, máx. 0,350 e mediana 0,265 (leito de projeto: até 0,30).
  it('A5 — confluência sem poço: em volta da junção a água não passa de 0,36 de fundo', () => {
    let juncoes = 0;
    for (const seed of [S, 42]) for (let gz = -3; gz <= 3; gz++) for (let gx = -3; gx <= 3; gx++) {
      for (const r of descreverBacia(gx, gz, seed, baseJogo).rios) {
        if (!r.afluente || naMontanha(r.pontos, seed)) continue;
        juncoes++;
        const n = r.niveis.length - 1, jx = r.pontos[2 * n], jz = r.pontos[2 * n + 1];
        for (let dz = -5; dz <= 5; dz += 0.5) for (let dx = -5; dx <= 5; dx += 0.5) {
          const a = aguaFixaEm(jx + dx, jz + dz, seed);
          // N6: a junção pode cair numa lagoa de passagem (água de lago,
          // funda de propósito); o poço que este teste veda é o do canal.
          if (!a || a.tipo === 'lago') continue;
          const fundo = a.nivel - alturaProcedural(jx + dx, jz + dz, seed);
          expect(fundo, `${seed} ${gx},${gz} junção +${dx},${dz}`).toBeLessThan(0.36);
        }
      }
    }
    expect(juncoes).toBeGreaterThan(40);
  });

  it('exibe distância, tipo e umidade hídrica local, com banhados e fundo seco', () => {
    let pantano = 0;
    for (let gz = -4; gz <= 4; gz++) for (let gx = -4; gx <= 4; gx++) {
      const b = descreverBacia(gx, gz, S, baseJogo);
      const h = hidroDoRelevo(b.lagoX, b.lagoZ);
      expect(h.distAgua).toBe(0);
      expect(h.umidadeHidro).toBe(1);
      expect(['lago', 'pantano', 'rio']).toContain(h.tipoAgua);
      if (b.pantano) {
        pantano++;
        const borda = hidroDoRelevo(b.lagoX + 11, b.lagoZ + 2);
        expect(borda.umidadeHidro).toBeGreaterThan(0);
      }
    }
    expect(pantano).toBeGreaterThan(0);
    expect(hidroDoRelevo(500_000, -300_000).distAgua).toBeLessThanOrEqual(32);
  });
});
