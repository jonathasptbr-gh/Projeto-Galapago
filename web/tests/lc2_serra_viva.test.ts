// @vitest-environment node
/**
 * LC2: a serra viva, sempre ligada no jogo (desligada, só aqui, para comparar): a serra se cobre em
 * zonas (capim, urze, zimbro, pedra que aflora), nada boia nem fecha a
 * passagem, e fora dela nada muda.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as THREE from 'three';
import fogoJson from '../../dados/fogo.json';
import { comRaizes } from '../src/flora_detalhada';
import { ZIMBRO, malhaDoZimbro, zimbroDaCelula } from '../src/sim/zimbro';
import { colisoresDaFlora } from '../src/sim/contato';
import { ESPECIES_F2 } from '../src/sim/flora_f2';
import { floraTipada, planejarFlora } from '../src/sim/flora_plano';
import { COMIDAS, ESPECIES_FRUTO, seCome } from '../src/sim/frutos';
import { fogoDaJanela, plantaQueimada } from '../src/sim/fogo_janela';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { pedraSoltaEm } from '../src/sim/mapa/chao_pedras';
import { climaEm } from '../src/sim/mapa/beira_plantas';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { clareirasPerto } from '../src/sim/mapa/clareiras';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { gerarJanela } from '../src/sim/mapa/janela';
import { PARADAS_DA_SERRA, lugarDaSerra } from '../src/sim/mapa/lugares_serra';
import { ABRIGO_DE_PEDRA, abrigoDePlantasEm, plantasDeAbrigo } from '../src/sim/mapa/mancha_contato';
import { CASTELO, castelosNaArea, pedrasDaSerra, sobPedra } from '../src/sim/mapa/pedras_serra';
import { gerarRegiao } from '../src/sim/mapa/regiao';
import { distanciaDaAguaDoRelevo } from '../src/sim/mapa/relevo';
import { RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { expostoEm, SERRA_VIVA, arvoreNaSerra, coberturaDaSerraEm, gramaNaSerra, porteDaSerra, serraEm, serraVazia, urzeNaSerra, ventoNaArvore } from '../src/sim/mapa/serra_viva';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { chanceDeArvore, porteNoAlto, tortaPeloVento } from '../src/sim/mapa/flora_montanha';
import { LOMBO, PREFIXO_PEDRA, malhaPedra, tintaDaPedraDaAgua, type FormaPedra } from '../src/sim/pedra_malha';
import { sobUrzeDaSerra, urzeDaCelula } from '../src/sim/urze';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';

/** Quantas vezes a divisa das rochas, que pede o plano da montanha inteira, foi lida. */
const divisa = vi.hoisted(() => ({ lida: 0 }));
vi.mock('../src/sim/mapa/paredoes', async (original) => {
  const m = await original<typeof import('../src/sim/mapa/paredoes')>();
  return { ...m, divisaDaMontanha: (...a: Parameters<typeof m.divisaDaMontanha>) => { divisa.lida++; return m.divisaDaMontanha(...a); } };
});

const SEMENTES = [20261130, 42, 7, 3, 11] as const;
afterEach(() => { SERRA_VIVA.ligada = true; RELEVO_NOVO.ligada = true; });

const chaoDe = (s: number) => (x: number, z: number): number => alturaJogoEm(x, z, s);
/** Pontos de serra cheia da semente, longe uns dos outros. */
function pontosDeSerra(s: number, passo = 11, ate = 330): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let z = -ate; z < ate; z += passo) for (let x = -ate; x < ate; x += passo) if (serraEm(x, z, s) > 0.95) out.push([x, z]);
  return out;
}

describe('LC2: a serra viva é que a cobre', () => {
  it.each(SEMENTES)('semente %i: desligada, nada da serra viva nasce, e ligar e desligar não deixa rastro', (s) => {
    const [x, z] = pontosDeSerra(s, 23)[0], ox = Math.round((x - 24) / 16) * 16, oz = Math.round((z - 24) / 16) * 16;
    const asset = floraDoJogo();
    SERRA_VIVA.ligada = false;
    const mundo = () => {
      const mapa = gerarJanela(ox, oz, s), veg = gerarVegetacao(mapa, s, { densidade: 0.18 });
      const plano = planejarFlora(mapa, veg, comRaizes(asset), { densidadeSubBosque: 1, alturaChao: chaoDe(s) });
      return JSON.stringify([veg.arvores, plano.itens, [...gerarChunkRelevo(Math.floor(x / TAMANHO_CHUNK), Math.floor(z / TAMANHO_CHUNK), s).pesos]]);
    };
    const antes = mundo();
    expect(antes).not.toMatch(/Zimbro|Lombos|Torres|Urze/);
    expect(pedrasDaSerra(x - 60, z - 60, x + 60, z + 60, s, chaoDe(s))).toEqual([]);
    expect(urzeDaCelula(Math.floor(x), Math.floor(z), 'montanha', s)).toBeNull();
    expect(pedraSoltaEm(x, z, s, chaoDe(s))).toBe(0);
    SERRA_VIVA.ligada = true;
    expect(mundo()).not.toBe(antes);
    SERRA_VIVA.ligada = false;
    expect(mundo()).toBe(antes);
  });
});

describe('LC2: a cobertura', () => {
  it.each(SEMENTES)('semente %i: manchas com cheio, vazio e borda; no exposto mais pedra e capim mais curto', (s) => {
    const c = serraVazia(), chao = chaoDe(s), lista = pontosDeSerra(s);
    let cheio = 0, vazio = 0;
    const alto = { n: 0, grama: 0, porte: 0 }, baixo = { n: 0, grama: 0, porte: 0 };
    for (const [x, z] of lista) {
      const g = gramaNaSerra(x, z, s, chao, c);
      expect(c.grama + c.terra + c.rocha).toBeCloseTo(1, 5);
      if (g > 0.9) cheio++;
      if (g < 0.1) vazio++;
      const q = c.exposto > 0.6 ? alto : c.exposto < 0.35 ? baixo : null;
      if (q) { q.n++; q.grama += c.grama; q.porte += porteDaSerra(x, z, s); }
    }
    expect(cheio / lista.length).toBeGreaterThan(0.3);
    expect(vazio / lista.length).toBeGreaterThan(0.08);
    expect(vazio / lista.length).toBeLessThan(0.5);
    expect(alto.n).toBeGreaterThan(20);
    expect(baixo.n).toBeGreaterThan(20);
    expect(alto.grama / alto.n).toBeLessThan(baixo.grama / baixo.n);
    expect(alto.porte / alto.n).toBeLessThan(baixo.porte / baixo.n - 0.1);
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
    expect(noCampo.length).toBeGreaterThan(20);
    expect(media(noCampo)).toBeLessThan(0.09);
  });

  it('no meio da mata, a ilha tem árvore como ela (as sementes acima somadas)', () => {
    expect(ilhasNaMata.length).toBeGreaterThan(40);
    expect(ilhasNaMata.reduce((a, b) => a + b, 0) / ilhasNaMata.length).toBeGreaterThan(0.12);
  });

  it('as árvores da serra pendem para sotavento, todas para o mesmo lado', () => {
    SERRA_VIVA.ligada = true;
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
  it.each(SEMENTES)('semente %i: nenhuma boia, nenhuma na água, e as mesmas em qualquer janela', (s) => {
    SERRA_VIVA.ligada = true;
    for (const novo of [false, true]) {
      RELEVO_NOVO.ligada = novo;
      const chao = chaoDe(s), centro = pontosDeSerra(s, 29)[3], [x0, z0] = [Math.floor(centro[0] / 16) * 16 - 48, Math.floor(centro[1] / 16) * 16 - 48];
      const inteira = pedrasDaSerra(x0, z0, x0 + 96, z0 + 96, s, chao);
      const partes = Array.from({ length: 36 }, (_, i) => pedrasDaSerra(x0 + (i % 6) * 16, z0 + Math.floor(i / 6) * 16, x0 + (i % 6) * 16 + 16, z0 + Math.floor(i / 6) * 16 + 16, s, chao)).flat();
      const chave = (l: typeof inteira): string[] => l.map((p) => JSON.stringify(p)).sort();
      expect(chave(partes)).toEqual(chave(inteira));
      for (const p of inteira) {
        expect(serraEm(p.x, p.z, s)).toBeGreaterThan(0.45);
        expect(distanciaDaAguaDoRelevo(p.x, p.z, 3, s)).toBeGreaterThan(1);
        if (p.forma === 'laje') continue;
        // Nenhum vértice da base (o que já nasce enterrado) fica acima do chão.
        const m = malhaPedra(p.forma, p.rocha), y = chao(p.x, p.z) - p.afunda, c = Math.cos(p.giro), q = Math.sin(p.giro);
        const fundo = Math.min(...m.v.filter((_, i) => i % 3 === 1));
        for (let i = 0; i < m.v.length; i += 3) {
          if (m.v[i + 1] > fundo + 0.02) continue;
          const lx = m.v[i] * p.escala, lz = m.v[i + 2] * p.escala;
          expect(y + m.v[i + 1] * p.escala * p.alto).toBeLessThan(chao(p.x + lx * c + lz * q, p.z - lx * q + lz * c) + 0.12);
        }
      }
    }
  });

  it('poucos blocos expostos: a maior parte é camada baixa, que ela pula, e nenhuma é bola solta', () => {
    SERRA_VIVA.ligada = true;
    let lombos = 0, blocos = 0, altos = 0;
    for (const s of SEMENTES) for (const p of pedrasDaSerra(-200, -200, 200, 200, s, chaoDe(s))) {
      if (p.castelo) continue;
      if (p.forma === 'lombo') { lombos++; if (p.topo > 0.62) altos++; }
      if (p.forma === 'bloco') {
        blocos++;
        // Mais da metade do corpo no chão ou perto disso.
        expect(p.topo).toBeLessThan(0.36);
      }
    }
    expect(lombos).toBeGreaterThan(200);
    expect(blocos).toBeLessThan(lombos);
    expect(altos / lombos).toBeLessThan(0.15);
    expect(malhaPedra('lombo', 1).tri).toBeLessThan(320);
    expect(LOMBO.base).toBeGreaterThanOrEqual(LOMBO.topo);
  });

  it.each(SEMENTES)('semente %i: a pedra nunca prende: de qualquer ponto livre se sai andando', (s) => {
    SERRA_VIVA.ligada = true;
    const chao = chaoDe(s), centro = castelosNaArea(-350, -350, 350, 350, s)[0], lado = 72, n = lado * 4;
    const x0 = centro.x - lado / 2, z0 = centro.z - lado / 2, corpo = 0.3, livre = new Uint8Array(n * n).fill(1);
    for (const p of pedrasDaSerra(x0 - 4, z0 - 4, x0 + lado + 4, z0 + lado + 4, s, chao)) for (const q of p.pes ?? []) {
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

  it.each(SEMENTES)('semente %i: junto do castelo há urze, zimbro e pedra; planta nenhuma sob pedra; o vão abriga', (s) => {
    SERRA_VIVA.ligada = true;
    const c = castelosNaArea(-350, -350, 350, 350, s)[0], { mapa, veg, p } = plano(s, c.x, c.z), itens = p.itens;
    // O castelo fica limpo de árvore, por mais que o bioma peça, e longe de clareira.
    expect(chanceDeArvore(0.5, c.x + 1, c.z, s)).toBe(0);
    expect(chanceDeArvore(0.5, c.x + CASTELO.ocupa + 1, c.z, s)).toBeGreaterThan(0);
    const pedras = pedrasDaSerra(mapa.origem[0], mapa.origem[1], mapa.origem[0] + mapa.largura, mapa.origem[1] + mapa.altura, s, chaoDe(s));
    expect(itens.filter((i) => i.tipo === 'urze').length).toBeGreaterThan(20);
    expect(itens.filter((i) => /Zimbro/.test(i.malha)).length).toBeGreaterThan(2);
    expect(itens.filter((i) => /^F2_/.test(i.malha)).length).toBeGreaterThan(5);
    for (const i of itens) if (i.tipo === 'urze' || i.tipo === 'arbusto') expect(sobPedra(pedras, i.x, i.z)).toBe(false);
    const abrigos = plantasDeAbrigo(itens), vao = abrigos.filter((a) => a.especie === ABRIGO_DE_PEDRA);
    expect(vao).toHaveLength(1);
    expect(Math.hypot(vao[0].x - c.x, vao[0].z - c.z)).toBeLessThan(0.1);
    expect(abrigoDePlantasEm(abrigos, c.x, c.z)).toBe(1);
    // O colisor segue a altura da pedra: a baixa se pula (até 0,45 m), a torre não.
    const barram = colisoresDaFlora(itens).filter((q) => q.tipo === 'pedra' && Math.hypot(q.ax - c.x, q.az - c.z) < CASTELO.ocupa);
    expect(barram.some((q) => (q.altura ?? 0) > 1)).toBe(true);
    // O fogo não leva o abrigo de pedra, e a serra coberta queima mais que a nua.
    const fogo = fogoDaJanela(mapa, veg, [], fogoJson);
    expect(plantaQueimada(fogo, vao[0])).toBe(false);
    SERRA_VIVA.ligada = false;
    const nua = fogoDaJanela(mapa, veg, [], fogoJson);
    const soma = (f: typeof fogo): number => { let t = 0; for (let i = 0; i < mapa.largura * mapa.altura; i++) t += f.combustivel(i); return t; };
    expect(soma(fogo)).toBeGreaterThan(soma(nua));
  });

  it.each(SEMENTES)('semente %i: lombos, torres e lajes viram uma malha só, no mesmo lugar, com a sombra no começo e a rocha gravada, sem pedir o plano da montanha', (s) => {
    divisa.lida = 0;
    const c = castelosNaArea(-350, -350, 350, 350, s)[0], { p } = plano(s, c.x, c.z), daSerra = p.itens.filter((i) => /^(Lombos|Torres|Lajes)_/.test(i.malha));
    expect(divisa.lida).toBe(0);
    expect(daSerra.length).toBeGreaterThan(8);
    // O castelo é de uma rocha só, e a tinta é a da malha.
    expect(new Set(daSerra.filter((i) => i.malha.startsWith('Torres')).map((i) => i.tinta![0])).size).toBe(1);
    for (const i of daSerra) expect(i.tinta).toEqual(tintaDaPedraDaAgua((Number(i.malha.split('_')[1]) % 2) as 0 | 1));
    const t = floraTipada({ ...p, itens: daSerra }), f = t.pedras!;
    expect(t.grupos).toEqual([]);
    expect(f.quantas).toBe(daSerra.length);
    const forma = (malha: string): FormaPedra => (Object.entries(PREFIXO_PEDRA).find(([, q]) => q === malha.split('_')[0])![0]) as FormaPedra;
    // Os cantos dos triângulos: os das pedras com sombra, depois os das outras.
    const cantos = (l: typeof daSerra): number[][] => l.flatMap((i) => {
      const { v } = malhaPedra(forma(i.malha), Number(i.malha.split('_')[1])), q = Math.cos(i.giro), w = Math.sin(i.giro);
      return Array.from({ length: v.length / 3 }, (_, k) => {
        const [x, y, z] = [0, 1, 2].map((e) => v[3 * k + e] * i.escala[e]);
        return [i.x + x * q + z * w, i.y + y, i.z - x * w + z * q];
      });
    });
    const ordem = (l: number[][]): number[][] => l.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
    const lidos = (de: number, ate: number): number[][] => Array.from(f.indices.subarray(de, ate), (k) => [...f.posicoes.subarray(3 * k, 3 * k + 3)]);
    for (const [sombra, de, ate] of [[true, 0, f.sombra], [false, f.sombra, f.indices.length]] as const) {
      const esperado = ordem(cantos(daSerra.filter((i) => i.sombra === sombra)).map((v) => v.map(Math.fround))), veio = ordem(lidos(de, ate));
      expect(veio.length).toBe(esperado.length);
      const soma = (l: number[][], q: number): number => l.reduce((n, v) => n + v[q], 0) / l.length;
      for (const q of [0, 1, 2]) expect(soma(veio, q)).toBeCloseTo(soma(esperado, q), 3);
      expect(Math.max(...veio.map((v, k) => Math.abs(v[0] - esperado[k][0])))).toBeLessThan(1e-3);
    }
    expect(f.sombra).toBeGreaterThan(0);
    expect(f.sombra).toBeLessThan(f.indices.length);
    // O mapa de sombra desenha só o começo, e a tela volta a desenhar tudo; sem pedra com sombra, a malha não projeta.
    const sistema = criarFloraDeTeste(asset);
    const daCena = (d: typeof t): THREE.InstancedMesh => sistema.montarPreparada(d).grupo.children.find((m) => m.name === 'flora:Pedras_fundidas') as THREE.InstancedMesh;
    const malha = daCena(t), nada = null as never;
    expect(malha.castShadow).toBe(true);
    malha.onBeforeShadow(nada, nada, nada, nada, malha.geometry, nada, nada);
    expect(malha.geometry.drawRange).toEqual({ start: 0, count: f.sombra });
    malha.onAfterShadow(nada, nada, nada, nada, malha.geometry, nada, nada);
    expect(malha.geometry.drawRange).toEqual({ start: 0, count: Infinity });
    expect(daCena(floraTipada({ ...p, itens: daSerra.filter((i) => !i.sombra) })).castShadow).toBe(false);
    sistema.descartar();
  });

  it('o zimbro: moita rasteira que esconde, dá fruto que se come e não entra no sorteio das moitas', () => {
    SERRA_VIVA.ligada = true;
    const { tri, v } = Object.values(malhaDoZimbro())[0];
    expect(tri).toBeLessThan(260);
    expect(Math.max(...v.filter((_, i) => i % 3 === 1))).toBeLessThan(0.95);
    expect(ESPECIES_F2.some((e) => e.chave === ZIMBRO.chave)).toBe(false);
    expect(COMIDAS.zimbro).toEqual({ item: 'zimbro', scanner: 'comestivel' });
    expect(seCome('zimbro') && ESPECIES_FRUTO.includes('zimbro')).toBe(true);
    // O índice das espécies vai no buffer: a nova entra no fim.
    expect(ESPECIES_FRUTO.at(-1)).toBe('zimbro');
    for (const s of SEMENTES) {
      let pes = 0;
      for (const [x, z] of pontosDeSerra(s, 5)) if (zimbroDaCelula(x, z, s)) pes++;
      expect(pes).toBeGreaterThan(20);
      for (let z = -200; z < 200; z += 3) for (let x = -200; x < 200; x += 3) if (climaEm(x, z, s).serra < 0.4) expect(zimbroDaCelula(x, z, s)).toBeNull();
    }
  });

  it('a urze pega no solo raso e deixa a dobra úmida', () => {
    for (const s of SEMENTES) {
      const c = serraVazia(), seco: number[] = [], umido: number[] = [];
      for (const [x, z] of pontosDeSerra(s, 7)) {
        coberturaDaSerraEm(x, z, s, chaoDe(s), c);
        if (c.umido > 0.8) umido.push(urzeNaSerra(x, z, s)); else if (c.umido < 0.2 && c.exposto > 0.35 && c.exposto < 0.7) seco.push(urzeNaSerra(x, z, s));
      }
      const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
      if (umido.length > 5) expect(media(seco)).toBeGreaterThan(media(umido) + 0.3);
    }
  });
});

describe('LC2: no lote que a cena desenha', () => {
  it.each([42, 7] as const)('semente %i: sem fio sob pedra nem sob urze, capim curto e seco no exposto, pedra miúda no solo nu e o chão na cor da serra', (s) => {
    const c = castelosNaArea(-350, -350, 350, 350, s)[0], cx = Math.floor(c.x / TAMANHO_CHUNK), cz = Math.floor(c.z / TAMANHO_CHUNK);
    const chunks = [-1, 0, 1].flatMap((b) => [-1, 0, 1].map((a) => [cx + a, cz + b] as const));
    const lotes = () => gramaDosChunks(chunks, s).map((g) => g.lote);
    /** O pé e a altura de cada cartão de capim. */
    const fios = (l: ReturnType<typeof lotes>) => l.flatMap((q) => Array.from({ length: q.cartoes }, (_, i) => {
      const m = q.matrizesCartoes.subarray(i * 16, i * 16 + 16);
      return { x: m[12], z: m[14], alto: Math.hypot(m[4], m[5], m[6]) };
    }));
    const pesos = (): number => { const { pesos: v } = gerarChunkRelevo(cx, cz, s); let terra = 0; for (let i = 0; i < v.length; i += 4) terra += v[i]; return terra; };
    SERRA_VIVA.ligada = false;
    const antes = lotes(), terraAntes = pesos();
    expect(antes.every((l) => !l.pedras)).toBe(true);
    SERRA_VIVA.ligada = true;
    const depois = lotes(), capim = fios(depois), x0 = (cx - 1) * TAMANHO_CHUNK, z0 = (cz - 1) * TAMANHO_CHUNK, lado = 3 * TAMANHO_CHUNK;
    expect(capim.length).toBeGreaterThan(1000);
    const pedras = pedrasDaSerra(x0 - 2, z0 - 2, x0 + lado + 2, z0 + lado + 2, s, chaoDe(s)), urze = sobUrzeDaSerra(s);
    expect(capim.filter((f) => sobPedra(pedras, f.x, f.z))).toEqual([]);
    // A cobertura é lida a cada meia célula: na beira da touceira um fio pode sobrar.
    const area = Array.from({ length: 4 * lado * lado }, (_, i) => urze(x0 + (i % (2 * lado)) / 2, z0 + Math.floor(i / (2 * lado)) / 2)).filter(Boolean).length / (4 * lado * lado);
    expect(area).toBeGreaterThan(0.02);
    expect(capim.filter((f) => urze(f.x, f.z)).length / capim.length).toBeLessThan(area * 0.4);
    const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
    const noAlto = capim.filter((f) => porteDaSerra(f.x, f.z, s) < 0.62), embaixo = capim.filter((f) => porteDaSerra(f.x, f.z, s) > 0.8);
    if (noAlto.length > 200 && embaixo.length > 200) expect(media(noAlto.map((f) => f.alto))).toBeLessThan(0.85 * media(embaixo.map((f) => f.alto)));
    expect(depois.some((l) => l.pedras)).toBe(true);
    expect(pesos()).toBeGreaterThan(terraAntes);
  });

  it('o castelo nunca nasce numa clareira', () => {
    const todos = SEMENTES.flatMap((s) => castelosNaArea(-750, -750, 750, 750, s).map((q) => [q, s] as const));
    expect(todos.length).toBeGreaterThan(50);
    for (const [q, s] of todos) expect(clareirasPerto(q.x - CASTELO.ocupa, q.z - CASTELO.ocupa, q.x + CASTELO.ocupa, q.z + CASTELO.ocupa, s)).toHaveLength(0);
  });

  it('a árvore da serra é menor que a do vale', () => {
    const [x, z] = pontosDeSerra(42).sort((a, b) => ventoNaArvore(b[0], b[1], 42) - ventoNaArvore(a[0], a[1], 42))[0];
    SERRA_VIVA.ligada = false;
    expect(porteNoAlto(x, z, 42)).toBe(1);
    SERRA_VIVA.ligada = true;
    expect(porteNoAlto(x, z, 42)).toBeLessThan(0.75);
  });
});

describe('LC2: o TELEPORTE da serra', () => {
  it.each(SEMENTES)('semente %i: as três paradas existem, no seco, com e sem o RELEVO NOVO', (s) => {
    for (const novo of [false, true]) {
      RELEVO_NOVO.ligada = novo;
      for (const parada of PARADAS_DA_SERRA) {
        const l = lugarDaSerra(parada, s, { x: 0, z: 0 });
        expect(l, `${parada} ${novo}`).not.toBeNull();
        expect(Math.hypot(...l!.olhar)).toBeCloseTo(1, 5);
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
