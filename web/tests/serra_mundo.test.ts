// @vitest-environment node
/**
 * A serra no mundo: a cobertura, a flora do plano, o lote que a cena desenha e
 * o TELEPORTE. A pedra nunca prende, e fora da serra nada muda.
 */
import { afterEach, describe, expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { comRaizes } from '../src/flora_detalhada';
import { ZIMBRO, malhaDoZimbro } from '../src/sim/zimbro';
import { colisoresDaFlora } from '../src/sim/contato';
import { ESPECIES_F2 } from '../src/sim/flora_f2';
import { planejarFlora } from '../src/sim/flora_plano';
import { COMIDAS, ESPECIES_FRUTO, seCome } from '../src/sim/frutos';
import { fogoDaJanela, plantaQueimada } from '../src/sim/fogo_janela';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { climaEm } from '../src/sim/mapa/beira_plantas';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { clareirasPerto } from '../src/sim/mapa/clareiras';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { gerarJanela } from '../src/sim/mapa/janela';
import { PARADAS_DA_SERRA, lugarDaSerra } from './apoio/lugares_serra';
import { ABRIGO_DE_PEDRA, abrigoDePlantasEm, plantasDeAbrigo } from '../src/sim/mapa/mancha_contato';
import { CASTELO, castelosNaArea, vaosDosCastelos } from '../src/sim/mapa/pedras_serra';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { gerarRegiao } from '../src/sim/mapa/regiao';
import { distanciaDaAguaDoRelevo } from '../src/sim/mapa/relevo';
import { RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { arvoreNaSerra, expostoEm, gramaNaSerra, serraEm, serraVazia, umidoEm, urzeNaSerra, ventoNaArvore } from '../src/sim/mapa/serra';
import { moitaDoAbrigo, porteDaSerra } from '../src/sim/mapa/zonas_serra';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { chanceDeArvore, porteNoAlto, tortaPeloVento } from '../src/sim/mapa/flora_montanha';
import { malhaUrze, SOB_A_COPA, sobUrzeDaSerra, VARIANTES_URZE } from '../src/sim/urze';
import { floraDoJogo } from './apoio/flora';

const SEMENTES = [20261130, 42, 7, 3, 11] as const;
afterEach(() => { RELEVO_NOVO.ligada = true; });

const chaoDe = (s: number) => (x: number, z: number): number => alturaJogoEm(x, z, s);
/** Pontos de serra cheia da semente, longe uns dos outros. */
function pontosDeSerra(s: number, passo = 11, ate = 330): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let z = -ate; z < ate; z += passo) for (let x = -ate; x < ate; x += passo) if (serraEm(x, z, s) > 0.95) out.push([x, z]);
  return out;
}

describe('LC2: a cobertura', () => {
  it.each(SEMENTES)('semente %i: o chão é todo vestido, com o capim curto na relva e debaixo da urze', (s) => {
    const c = serraVazia(), chao = chaoDe(s), lista = pontosDeSerra(s);
    let cheio = 0;
    const naUrze: number[] = [], fora: number[] = [];
    for (const [x, z] of lista) {
      if (gramaNaSerra(x, z, s, chao, c) > 0.9) cheio++;
      expect(c.grama + c.terra + c.rocha).toBeCloseTo(1, 5);
      const u = urzeNaSerra(x, z, s);
      if (u > 0.8) naUrze.push(porteDaSerra(x, z, s)); else if (u < 0.1) fora.push(porteDaSerra(x, z, s));
    }
    const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
    expect(cheio / lista.length).toBeGreaterThan(0.9);
    expect(media(naUrze)).toBeLessThan(media(fora) - 0.2);
  });

  it.each(SEMENTES)('semente %i: fora da serra a grama fica inteira, e a árvore nunca é menos que a do bioma', (s) => {
    const c = serraVazia(), chao = chaoDe(s);
    let fora = 0;
    for (let z = -300; z < 300; z += 7) for (let x = -300; x < 300; x += 7) {
      expect(arvoreNaSerra(0.03, x, z, s)).toBeGreaterThanOrEqual(0.03);
      if (climaEm(x, z, s).serra > 0.5) continue;
      fora++;
      expect(gramaNaSerra(x, z, s, chao, c)).toBe(1);
    }
    expect(fora).toBeGreaterThan(1000);
  });

  const ilhasNaMata: number[] = [];
  it.each(SEMENTES)('semente %i: a ilha pequena de serra segue o vizinho: pouco exposta, com grama, e no campo com pouca árvore', (s) => {
    const R = 300, n = 2 * R, r = gerarRegiao(-R, -R, n, n, s), visto = new Uint8Array(n * n), c = serraVazia(), chao = chaoDe(s), grama: number[] = [], exposto: number[] = [], naMata: number[] = [], noCampo: number[] = [];
    for (let q0 = 0; q0 < n * n; q0++) {
      if (visto[q0] || r.celulas[Math.floor(q0 / n)][q0 % n] !== '^') continue;
      const ilha: number[] = [], fila = [q0];
      visto[q0] = 1;
      while (fila.length) {
        const q = fila.pop()!, i = q % n, k = (q - i) / n;
        ilha.push(q);
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const u = i + a, v = k + b, w = v * n + u;
          if (u >= 0 && v >= 0 && u < n && v < n && !visto[w] && r.celulas[v][u] === '^') { visto[w] = 1; fila.push(w); }
        }
      }
      // Até ~25 u de lado; a que o recorte cortou não conta.
      if (ilha.length > 500 || ilha.some((q) => q % n === 0 || q % n === n - 1 || q < n || q >= n * (n - 1))) continue;
      if (ilha.length < 4) continue;
      // O vizinho: mata ou campo em volta de cada célula da beira.
      let mata = 0, campo = 0;
      for (const q of ilha) for (const d of [-3 * n, 3 * n, -3, 3]) {
        const b = r.biomas[Math.floor((q + d) / n)]?.[(q + d) % n];
        if (b === 'floresta') mata++;
        if (b === 'planicie') campo++;
      }
      for (let j = 0; j < ilha.length; j += Math.ceil(ilha.length / 25)) {
        const q = ilha[j], x = q % n - R + 0.5, z = Math.floor(q / n) - R + 0.5;
        grama.push(gramaNaSerra(x, z, s, chao, c));
        exposto.push(expostoEm(x, z, s));
        if (mata > 3 * campo) naMata.push(arvoreNaSerra(0.012, x, z, s));
        if (campo > 3 * mata) noCampo.push(arvoreNaSerra(0.012, x, z, s));
      }
    }
    const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
    expect(grama.length).toBeGreaterThan(50);
    expect(media(grama)).toBeGreaterThan(0.8);
    expect(grama.filter((g) => g < 0.1).length / grama.length).toBeLessThan(0.12);
    expect(media(exposto)).toBeLessThan(0.3);
    ilhasNaMata.push(...naMata);
    // 0,22 na mata e 0,035 no campo.
    expect(noCampo.length).toBeGreaterThan(10);
    expect(media(noCampo)).toBeLessThan(0.09);
  });

  it('no meio da mata, a ilha tem árvore como ela (as sementes acima somadas)', () => {
    expect(ilhasNaMata.length).toBeGreaterThan(40);
    expect(ilhasNaMata.reduce((a, b) => a + b, 0) / ilhasNaMata.length).toBeGreaterThan(0.12);
  });

  it('as árvores da serra pendem para sotavento, todas para o mesmo lado', () => {
    let sx = 0, sz = 0, n = 0;
    for (const [x, z] of pontosDeSerra(42)) {
      const t = tortaPeloVento(x, z, 42);
      if (t) { sx += t.dx; sz += t.dz; n++; }
    }
    expect(n).toBeGreaterThan(50);
    expect(Math.hypot(sx, sz) / n).toBeGreaterThan(0.8);
  });
});

describe('LC2: a pedra que aflora', () => {
  it.each(SEMENTES)('semente %i: a pedra nunca prende: de qualquer ponto livre se sai andando', (s) => {
    const chao = chaoDe(s), centro = castelosNaArea(-350, -350, 350, 350, s)[0], lado = 72, n = lado * 4;
    const x0 = centro.x - lado / 2, z0 = centro.z - lado / 2, corpo = 0.3, livre = new Uint8Array(n * n).fill(1);
    for (const p of vaosDosCastelos(x0 - 4, z0 - 4, x0 + lado + 4, z0 + lado + 4, s, chao)) for (const q of p.pes) {
      if (q.altura <= 0.12) continue;
      for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if (Math.hypot(x0 + (i + 0.5) / 4 - q.x, z0 + (k + 0.5) / 4 - q.z) < q.raio + corpo) livre[k * n + i] = 0;
    }
    const fila: number[] = [];
    for (let i = 0; i < n; i++) for (const q of [i, (n - 1) * n + i, i * n, i * n + n - 1]) if (livre[q] === 1) { livre[q] = 2; fila.push(q); }
    while (fila.length) {
      const q = fila.pop()!, i = q % n, k = (q - i) / n;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const u = i + a, v = k + b;
        if (u >= 0 && v >= 0 && u < n && v < n && livre[v * n + u] === 1) { livre[v * n + u] = 2; fila.push(v * n + u); }
      }
    }
    expect(livre.filter((v) => v === 1).length).toBeLessThan(12);
    // O vão do castelo, no meio, alcança a volta.
    expect(livre[(n / 2) * n + n / 2]).toBe(2);
  });
});

describe('LC2: a flora do plano', () => {
  const asset = floraDoJogo();
  const plano = (s: number, x: number, z: number) => {
    const ox = Math.round((x - 32) / 16) * 16, oz = Math.round((z - 32) / 16) * 16, mapa = gerarJanela(ox, oz, s), veg = gerarVegetacao(mapa, s, { densidade: 0.18 });
    return { mapa, veg, p: planejarFlora(mapa, veg, comRaizes(asset), { densidadeSubBosque: 1, alturaChao: chaoDe(s) }) };
  };

  it.each(SEMENTES)('semente %i: junto do castelo há urze, moita e pedra; planta nenhuma no vão, que abriga', (s) => {
    const c = castelosNaArea(-350, -350, 350, 350, s)[0], { mapa, veg, p } = plano(s, c.x, c.z), itens = p.itens;
    // O castelo fica limpo de árvore, por mais que o bioma peça, e longe de clareira.
    expect(chanceDeArvore(0.5, c.x + 1, c.z, s)).toBe(0);
    expect(chanceDeArvore(0.5, c.x + CASTELO.ocupa + 1, c.z, s)).toBeGreaterThan(0);
    expect(itens.filter((i) => i.tipo === 'urze').length).toBeGreaterThan(20);
    expect(itens.filter((i) => /Zimbro/.test(i.malha)).length).toBeGreaterThan(2);
    expect(itens.filter((i) => /^F2_/.test(i.malha)).length).toBeGreaterThan(5);
    for (const i of itens) if (i.tipo === 'urze' || i.tipo === 'arbusto') expect(Math.hypot(i.x - c.x, i.z - c.z)).toBeGreaterThan(1);
    const abrigos = plantasDeAbrigo(itens), vao = abrigos.filter((a) => a.especie === ABRIGO_DE_PEDRA);
    expect(vao).toHaveLength(1);
    expect(Math.hypot(vao[0].x - c.x, vao[0].z - c.z)).toBeLessThan(0.1);
    expect(abrigoDePlantasEm(abrigos, c.x, c.z)).toBe(1);
    // O colisor segue a altura da pedra: a baixa se pula (até 0,45 m), a torre não.
    const barram = colisoresDaFlora(itens).filter((q) => q.tipo === 'pedra' && Math.hypot(q.ax - c.x, q.az - c.z) < CASTELO.ocupa);
    expect(barram.some((q) => (q.altura ?? 0) > 1)).toBe(true);
    // O fogo não leva o abrigo de pedra.
    const fogo = fogoDaJanela(mapa, veg, [], fogoJson);
    expect(plantaQueimada(fogo, vao[0])).toBe(false);
  });

  it('o zimbro: moita rasteira que esconde, dá fruto que se come e não entra no sorteio das moitas', () => {
    const { tri, v } = Object.values(malhaDoZimbro())[0];
    expect(tri).toBeLessThan(260);
    expect(Math.max(...v.filter((_, i) => i % 3 === 1))).toBeLessThan(0.95);
    expect(ESPECIES_F2.some((e) => e.chave === ZIMBRO.chave)).toBe(false);
    expect(COMIDAS.zimbro).toEqual({ item: 'zimbro', scanner: 'comestivel' });
    expect(seCome('zimbro') && ESPECIES_FRUTO.includes('zimbro')).toBe(true);
    // O índice das espécies vai no buffer: a nova entra no fim.
    expect(ESPECIES_FRUTO.at(-1)).toBe('zimbro');
    let todos = 0;
    for (const s of SEMENTES) {
      let pes = 0;
      for (const [x, z] of pontosDeSerra(s, 5)) if (moitaDoAbrigo(x, z, s)?.especie === 'zimbro') pes++;
      // Na semente 3 a serra perto da origem é pouca (1 pé).
      expect(pes).toBeGreaterThan(0);
      todos += pes;
      for (let z = -200; z < 200; z += 3) for (let x = -200; x < 200; x += 3) if (climaEm(x, z, s).serra < 0.1) expect(moitaDoAbrigo(x, z, s)).toBeNull();
    }
    expect(todos).toBeGreaterThan(40);
  });

  it('a urze do tapete é mais leve que a solta, do mesmo tamanho', () => {
    for (let v = 0; v < VARIANTES_URZE; v++) {
      const solta = malhaUrze(v), tapete = malhaUrze(v, true), alto = (m: typeof solta): number => Math.max(...m.v.filter((_, i) => i % 3 === 1));
      expect(tapete.tri).toBeLessThan(0.8 * solta.tri);
      expect(alto(tapete)).toBe(alto(solta));
    }
  });

  it('a urze pega no solo raso e deixa a dobra úmida', () => {
    for (const s of SEMENTES) {
      const seco: number[] = [], umido: number[] = [];
      for (const [x, z] of pontosDeSerra(s, 7)) {
        const molhado = umidoEm(x, z, s);
        if (molhado > 0.8) umido.push(urzeNaSerra(x, z, s)); else if (molhado < 0.2) seco.push(urzeNaSerra(x, z, s));
      }
      const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
      if (umido.length > 5) expect(media(seco)).toBeGreaterThan(media(umido) + 0.3);
    }
  });
});

describe('LC2: no lote que a cena desenha', () => {
  it.each([42, 7] as const)('semente %i: debaixo da urze há tapete e não há cerda, o capim ali é curto, e os blocos vão no lote das pedras', (s) => {
    const c = castelosNaArea(-350, -350, 350, 350, s)[0], cx = Math.floor(c.x / TAMANHO_CHUNK), cz = Math.floor(c.z / TAMANHO_CHUNK);
    const chunks = [-1, 0, 1].flatMap((b) => [-1, 0, 1].map((a) => [cx + a, cz + b] as const));
    const lotes = () => gramaDosChunks(chunks, s).map((g) => g.lote);
    /** O pé e a altura de cada cartão ou cerda. */
    const fios = (v: Float32Array, n: number) => Array.from({ length: n }, (_, i) => ({ x: v[i * 16 + 12], z: v[i * 16 + 14], alto: Math.hypot(v[i * 16 + 4], v[i * 16 + 5], v[i * 16 + 6]) }));
    const depois = lotes(), capim = depois.flatMap((q) => fios(q.matrizesCartoes, q.cartoes)), cerdas = depois.flatMap((q) => fios(q.matrizesTufos, q.tufos)), x0 = (cx - 1) * TAMANHO_CHUNK, z0 = (cz - 1) * TAMANHO_CHUNK, lado = 3 * TAMANHO_CHUNK;
    expect(capim.length).toBeGreaterThan(1000);
    const urze = sobUrzeDaSerra(s, SOB_A_COPA);
    expect(cerdas.length).toBeGreaterThan(1000);
    // Só sobra a da touceira que o plano recusou (laje, parede, água): ali não há urze que a esconda.
    expect(cerdas.filter((f) => urze(f.x, f.z)).length / cerdas.length).toBeLessThan(0.015);
    const area = Array.from({ length: 4 * lado * lado }, (_, i) => urze(x0 + (i % (2 * lado)) / 2, z0 + Math.floor(i / (2 * lado)) / 2)).filter(Boolean).length / (4 * lado * lado);
    expect(area).toBeGreaterThan(0.02);
    expect(capim.filter((f) => urze(f.x, f.z)).length / capim.length).toBeGreaterThan(area * 0.6);
    const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
    const noAlto = capim.filter((f) => porteDaSerra(f.x, f.z, s) < 0.62), embaixo = capim.filter((f) => porteDaSerra(f.x, f.z, s) > 0.8);
    if (noAlto.length > 200 && embaixo.length > 200) expect(media(noAlto.map((f) => f.alto))).toBeLessThan(0.85 * media(embaixo.map((f) => f.alto)));
    expect(depois.some((l) => l.pedras)).toBe(true);
  });

  it('o castelo nunca nasce numa clareira', () => {
    const todos = SEMENTES.flatMap((s) => castelosNaArea(-750, -750, 750, 750, s).map((q) => [q, s] as const));
    expect(todos.length).toBeGreaterThan(50);
    for (const [q, s] of todos) expect(clareirasPerto(q.x - CASTELO.ocupa, q.z - CASTELO.ocupa, q.x + CASTELO.ocupa, q.z + CASTELO.ocupa, s)).toHaveLength(0);
  });

  it('a árvore da serra é menor que a do vale', () => {
    const [x, z] = pontosDeSerra(42).sort((a, b) => ventoNaArvore(b[0], b[1], 42) - ventoNaArvore(a[0], a[1], 42))[0];
    expect(porteNoAlto(x, z, 42)).toBeLessThan(0.75);
  });
});

describe('LC2: as paradas da serra', () => {
  it.each(SEMENTES)('semente %i: as quatro paradas existem, no seco, com e sem o RELEVO NOVO', (s) => {
    for (const novo of [false, true]) {
      RELEVO_NOVO.ligada = novo;
      for (const parada of PARADAS_DA_SERRA) {
        const l = lugarDaSerra(parada, s, { x: 0, z: 0 });
        expect(l, `${parada} ${novo}`).not.toBeNull();
        expect(Math.hypot(...l!.olhar)).toBeCloseTo(1, 5);
        if (parada === 'montanha') { const m = primeiraMontanha(s); expect(Math.abs(Math.hypot(l!.x - m.x, l!.z - m.z) - 500)).toBeLessThan(45); }
        expect(distanciaDaAguaDoRelevo(l!.x, l!.z, 4, s)).toBeGreaterThan(3);
        expect(serraEm(l!.x, l!.z, s)).toBeGreaterThan(0.3);
        // Quem vem do topo não acha a encosta ao pé do mesmo castelo.
        if (parada === 'encosta') {
          const m = lugarDaSerra('encosta', s, lugarDaSerra('topo', s, { x: 0, z: 0 })!)!;
          expect(castelosNaArea(m.x, m.z, m.x, m.z, s, 20)).toEqual([]);
        }
        // O topo olha o vão do castelo, de fora dele; a borda vê a serra e a mata.
        if (parada === 'topo') expect(Math.hypot(...((c) => [c.x - l!.x, c.z - l!.z] as const)(castelosNaArea(l!.x, l!.z, l!.x, l!.z, s)[0]))).toBeCloseTo(CASTELO.raio + 1.8, 3);
        if (parada === 'borda') {
          const volta = Array.from({ length: 12 }, (_, k) => [l!.x + 9 * Math.cos(k * Math.PI / 6), l!.z + 9 * Math.sin(k * Math.PI / 6)] as const);
          expect(volta.some(([x, z]) => climaEm(x, z, s).mata > 0.6) && volta.some(([x, z]) => serraEm(x, z, s) > 0.9)).toBe(true);
        }
      }
    }
  });
});
