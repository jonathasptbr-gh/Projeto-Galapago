import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao, type ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { FAIXAS_PORTE, FAIXA_MAX, LARGURA_EXPOENTE, porteDaArvore } from '../src/sim/mapa/porte';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { ESCALA_ARVORE, resumoDaFlora, type FloraTipada } from '../src/sim/flora_plano';
import { comRaizes, type FloraAsset } from '../src/flora_detalhada';
import { COMPRIMENTO_CAIDO, PREFIXO_GALHO, malhasDeCaidos } from '../src/sim/caidos_malha';
import { CURVA_FATOR, CURVA_SOBE, curvarPonto, direcaoLocal } from '../src/sim/curva_arvore';
import { INCLINA_MAX, INCLINA_MIN } from '../src/sim/mapa/beira_mata';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';

/**
 * T1 + L5 — a regra do porte, dos troncos caídos e da curva da beira, provada
 * em várias sementes e janelas (nada é feito para um lugar fixo).
 */
const JANELAS: ReadonlyArray<[number, number, number]> = [
  [42, 96, 144],
  [42, 0, 0],
  [7, 48, 48],
  [1234, -64, 32],
];

const base = JSON.parse(readFileSync('public/data/flora.json', 'utf8')) as FloraAsset;
const f1 = JSON.parse(readFileSync('public/data/flora_f1.json', 'utf8')) as FloraAsset;
const ASSET = comRaizes({ meshes: { ...base.meshes, ...f1.meshes } });
const RESUMO = resumoDaFlora(ASSET as never);

/** Raio do tronco vivo (unidades da malha): o 10º percentil do anel de 0,6–1,6 de altura. */
function raioDoTronco(nome: string): number {
  const v = ASSET.meshes[nome].v;
  const r: number[] = [];
  for (let i = 0; i < v.length; i += 3) if (v[i + 1] > 0.6 && v[i + 1] < 1.6) r.push(Math.hypot(v[i], v[i + 2]));
  r.sort((a, b) => a - b);
  return r[Math.floor(r.length * 0.1)];
}
/** Diâmetro do tronco caído (unidades da malha), longe da ponta da raiz. */
function diametroDoCaido(nome: string): number {
  const v = ASSET.meshes[nome].v;
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < v.length; i += 3) {
    if (v[i] < 0.4 || v[i] > 1.2 || Math.abs(v[i + 2]) > 0.4) continue;
    y0 = Math.min(y0, v[i + 1]);
    y1 = Math.max(y1, v[i + 1]);
  }
  return y1 - y0;
}
function topoDaMalha(nome: string): number {
  const v = ASSET.meshes[nome].v;
  let y = 0;
  for (let i = 1; i < v.length; i += 3) y = Math.max(y, v[i]);
  return y;
}
/**
 * A flora preparada pelo caminho do Worker (`prepararJanela`), em duas metades
 * de chunks por janela: a flora de um chunk não depende dos outros chunks
 * pedidos, e metade da janela cabe num caso de poucos segundos. Memorizada por
 * arquivo (só as floras), porque os casos só leem.
 */
const PARTES = 2;
const floras = new Map<string, FloraTipada[]>();
function florasDaParte(s: number, x: number, z: number, perfil: 'f1' | undefined, parte: number): FloraTipada[] {
  const k = `${s},${x},${z},${perfil},${parte}`;
  if (!floras.has(k)) {
    const todos = chunksDaJanela(x, z);
    const n = Math.ceil(todos.length / PARTES);
    const chunks = todos.slice(parte * n, (parte + 1) * n);
    floras.set(k, prepararJanela(x, z, s, chunks, [], perfil, RESUMO).floras!.map((f) => f.flora));
  }
  return floras.get(k)!;
}
function florasDaJanela(s: number, x: number, z: number, perfil?: 'f1'): FloraTipada[] {
  const out: FloraTipada[] = [];
  for (let p = 0; p < PARTES; p++) out.push(...florasDaParte(s, x, z, perfil, p));
  return out;
}
const PARTES_IDX = Array.from({ length: PARTES }, (_, p) => p);
/** A vegetação da janela do mapa (memorizada: os casos do porte só leem). */
const vegetacoes = new Map<string, ArvoreMapa[]>();
function arvoresDe(s: number, x: number, z: number): ArvoreMapa[] {
  const k = `${s},${x},${z}`;
  if (!vegetacoes.has(k)) vegetacoes.set(k, gerarVegetacao(gerarJanela(x, z, s), s).arvores);
  return vegetacoes.get(k)!;
}
const escalaX = (m: Float32Array, k: number): number => Math.hypot(m[k * 16], m[k * 16 + 1], m[k * 16 + 2]);
const escalaY = (m: Float32Array, k: number): number => Math.hypot(m[k * 16 + 4], m[k * 16 + 5], m[k * 16 + 6]);

describe('T1 — porte das árvores', () => {
  it('as cinco faixas aparecem na mata, com a anciã rara e a muda comum fora dela', () => {
    const porFaixa = new Map<string, number[]>();
    let n = 0;
    for (const [s, x, z] of JANELAS) {
      for (const a of arvoresDe(s, x, z)) {
        n++;
        expect(a.porte).toBeGreaterThan(FAIXAS_PORTE[0] * 0.9);
        expect(a.porte).toBeLessThan(FAIXAS_PORTE[4] * 1.1);
        expect(a.largura!).toBeCloseTo(Math.pow(a.porte!, LARGURA_EXPOENTE), 9);
        const max = FAIXA_MAX[a.especieF1 ?? a.especie];
        if (max !== undefined) expect(a.faixaPorte).toBeLessThanOrEqual(max);
        const lista = porFaixa.get(String(a.faixaPorte)) ?? [];
        lista.push(a.porte!);
        porFaixa.set(String(a.faixaPorte), lista);
      }
    }
    expect(n).toBeGreaterThan(300);
    for (let f = 0; f < FAIXAS_PORTE.length; f++) expect(porFaixa.get(String(f))?.length ?? 0, `faixa ${f}`).toBeGreaterThan(5);
    // A média sobe: a árvore típica é maior que a de antes (porte 1).
    const todos = [...porFaixa.values()].flat();
    expect(todos.reduce((a, b) => a + b, 0) / todos.length).toBeGreaterThan(1.05);
  });

  it('a mata fechada é mais alta que a serra, e os portes se agrupam (bosque velho, capoeira nova)', () => {
    const media = (bioma: string): number => {
      let soma = 0;
      const N = 4000;
      for (let i = 0; i < N; i++) soma += porteDaArvore(bioma, 'mata', i * 7, i * 13, i * 7.3, i * 13.1, 42).porte;
      return soma / N;
    };
    expect(media('floresta')).toBeGreaterThan(media('montanha') + 0.15);
    // Vizinhas (até 4 u) diferem menos de faixa que árvores sorteadas longe.
    const arvores: ArvoreMapa[] = [];
    for (const [s, x, z] of JANELAS) arvores.push(...arvoresDe(s, x, z));
    let perto = 0, nPerto = 0, longe = 0, nLonge = 0;
    for (let i = 0; i < arvores.length; i += 3) {
      for (let j = i + 1; j < Math.min(arvores.length, i + 400); j += 7) {
        const d = Math.hypot(arvores[i].x - arvores[j].x, arvores[i].z - arvores[j].z);
        const df = Math.abs(arvores[i].faixaPorte! - arvores[j].faixaPorte!);
        if (d < 4) { perto += df; nPerto++; } else if (d > 40) { longe += df; nLonge++; }
      }
    }
    expect(nPerto).toBeGreaterThan(20);
    expect(perto / nPerto).toBeLessThan(longe / nLonge);
  });

  it('é determinístico: a mesma janela dá o mesmo porte', () => {
    const a = gerarVegetacao(gerarJanela(48, 48, 7), 7).arvores.map((t) => t.porte);
    const b = gerarVegetacao(gerarJanela(48, 48, 7), 7).arvores.map((t) => t.porte);
    expect(a).toEqual(b);
  });
});

describe('T1 — troncos caídos e galhos', () => {
  it('as versões novas existem, na medida das árvores (raio de 7 a 18 cm; galho até 3,5 cm)', () => {
    const malhas = malhasDeCaidos();
    // R6: e a recente com as três copas deitadas (`r6_caidas.test`).
    expect(Object.keys(malhas).sort()).toEqual([
      'Copas_caidas_conifera', 'Copas_caidas_folhosa', 'Copas_caidas_salgueiro',
      'Galhos_caidos_0', 'Galhos_caidos_1', 'Galhos_caidos_2', 'Troncos_caidos_1', 'Troncos_caidos_2', 'Troncos_caidos_3',
      'Troncos_caidos_recente_0',
    ]);
    for (const [nome, m] of Object.entries(malhas)) {
      if (nome.startsWith('Copas_caidas')) continue;
      expect(m.v.length, nome).toBe(m.c.length * 3);
      expect(m.n.length, nome).toBe(m.v.length);
      // R6: a recente leva o torrão e as raízes inteiras (~730 tri; a copa deitada é outra malha).
      expect(m.tri, nome).toBeLessThan(nome.startsWith(PREFIXO_GALHO) ? 200 : nome.includes('recente') ? 800 : 500);
      for (const x of m.v) expect(Number.isFinite(x)).toBe(true);
      for (let i = 0; i < m.n.length; i += 3) expect(Math.hypot(m.n[i], m.n[i + 1], m.n[i + 2])).toBeCloseTo(1, 3);
      const d = diametroDoCaido(nome);
      // (o galho mede a haste com os ramos que sobem um pouco)
      if (nome.startsWith(PREFIXO_GALHO)) expect(d, nome).toBeLessThan(0.14);
      else expect(d, nome).toBeGreaterThan(0.17), expect(d, nome).toBeLessThan(0.4);
    }
    for (const nome of Object.keys(COMPRIMENTO_CAIDO)) {
      const v = ASSET.meshes[nome].v;
      let x1 = 0;
      for (let i = 0; i < v.length; i += 3) x1 = Math.max(x1, v[i]);
      expect(Math.abs(x1 - COMPRIMENTO_CAIDO[nome]), nome).toBeLessThan(0.35);
    }
  });

  /** Os maiores troncos, árvores e caídos de um conjunto de chunks; as versões vistas; o limite por chunk. */
  function medirCaidos(porChunk: FloraTipada[], vistas?: Set<string>): { maiorTronco: number; maiorAltura: number; maiorCaido: number; maisLongo: number } {
    let maiorTronco = 0, maiorAltura = 0, maiorCaido = 0, maisLongo = 0;
    for (const fl of porChunk) {
      let caidos = 0, galhos = 0, recentes = 0;
      for (const g of fl.grupos) {
        for (let k = g.inicio; k < g.inicio + g.quantidade; k++) {
          if (g.tipo === 'tronco') {
            // O tronco que o bosque daqui cria: a espécie presente na faixa
            // mais alta que ela alcança (a regra, não o sorteio da janela).
            const esp = g.malha.split('_')[1].toLowerCase() as keyof typeof ESCALA_ARVORE;
            const faixa = Math.min(FAIXAS_PORTE.length - 1, FAIXA_MAX[esp] ?? FAIXAS_PORTE.length - 1);
            const potencial = ESCALA_ARVORE[esp] * 1.1 * Math.pow(FAIXAS_PORTE[faixa], LARGURA_EXPOENTE);
            maiorTronco = Math.max(maiorTronco, 2 * raioDoTronco(g.malha) * potencial);
            maiorAltura = Math.max(maiorAltura, topoDaMalha(g.malha) * escalaY(fl.matrizes, k));
          } else if (g.tipo === 'tronco_caido') {
            maiorCaido = Math.max(maiorCaido, diametroDoCaido(g.malha) * escalaX(fl.matrizes, k));
            maisLongo = Math.max(maisLongo, COMPRIMENTO_CAIDO[g.malha] * escalaX(fl.matrizes, k));
          }
        }
        // R6: a recente é uma versão à parte (rara: no máximo 1 por chunk, fora das 2 antigas).
        if (g.tipo === 'tronco_caido') { if (g.malha.includes('recente')) recentes++; else caidos++; vistas?.add(g.malha); }
        if (g.tipo === 'galho') { galhos++; vistas?.add(g.malha); }
      }
      expect(caidos).toBeLessThanOrEqual(2);
      expect(recentes).toBeLessThanOrEqual(1);
      expect(galhos).toBeLessThanOrEqual(1);
    }
    return { maiorTronco, maiorAltura, maiorCaido, maisLongo };
  }
  const PERFIS = [undefined, 'f1'] as const;
  const JANELAS_CAIDOS = JANELAS.flatMap(([s, x, z]) => PERFIS.map((perfil) => [s, x, z, perfil] as const));
  const PARTES_CAIDOS = JANELAS_CAIDOS.flatMap((j) => PARTES_IDX.map((parte) => [...j, parte] as const));

  // Um caso por metade de janela prepara a flora e confere o limite por chunk;
  // um por janela compara os caídos com as árvores vivas da janela inteira
  // (lê as duas metades da memória); o último soma as versões vistas.
  it.each(PARTES_CAIDOS)('versões por chunk limitadas (até 2 caídos e 1 galho): semente %i, janela %i,%i, perfil %s, metade %i', (s, x, z, perfil, parte) => {
    medirCaidos(florasDaParte(s, x, z, perfil, parte));
  });

  it.each(JANELAS_CAIDOS)('nenhum tronco caído é mais grosso que o tronco anciã das espécies da janela, nem mais comprido que a maior árvore viva: semente %i, janela %i,%i, perfil %s', (s, x, z, perfil) => {
    const m = medirCaidos(florasDaJanela(s, x, z, perfil));
    if (!m.maiorCaido) return;
    expect(m.maiorCaido, `${s} ${x},${z} ${perfil}`).toBeLessThanOrEqual(m.maiorTronco);
    expect(m.maisLongo, `${s} ${x},${z} ${perfil}`).toBeLessThanOrEqual(m.maiorAltura);
  });

  it('no conjunto das janelas, todas as versões de caídos e galhos aparecem', () => {
    const vistas = new Set<string>();
    for (const [s, x, z, perfil] of JANELAS_CAIDOS) medirCaidos(florasDaJanela(s, x, z, perfil), vistas);
    for (const nome of [...Object.keys(COMPRIMENTO_CAIDO), 'Galhos_caidos_0', 'Galhos_caidos_1', 'Galhos_caidos_2']) {
      expect(vistas.has(nome), nome).toBe(true);
    }
  });
});

describe('L5 — a árvore da beira curva para a água', () => {
  it('curvarPonto: a base fica, o eixo dobra para a direção dada sem esticar e volta à vertical em L (T2b)', () => {
    const c = { dx: 0.6, dz: 0.8, angulo: 0.6, comprimento: 5 };
    expect(curvarPonto([0, 0, 0], c)).toEqual([0, 0, 0]);
    let antes = curvarPonto([0, 0, 0], c);
    let comprimento = 0;
    let anguloAntes = 0;
    for (let y = 0.25; y <= 8; y += 0.25) {
      const p = curvarPonto([0, y, 0], c);
      const passo = Math.hypot(p[0] - antes[0], p[1] - antes[1], p[2] - antes[2]);
      expect(passo).toBeCloseTo(0.25, 4);
      comprimento += passo;
      // A curva cresce com a altura (não é uma reta inclinada) até CURVA_SOBE
      // de L, depois o tronco se endireita e fica de pé acima de L (T2b).
      const horiz = Math.hypot(p[0] - antes[0], p[2] - antes[2]);
      const ang = Math.asin(Math.min(1, horiz / passo));
      if (y <= 5 * CURVA_SOBE) expect(ang).toBeGreaterThanOrEqual(anguloAntes - 1e-9);
      else if (y <= 5) expect(ang).toBeLessThanOrEqual(anguloAntes + 1e-9);
      else expect(ang).toBeCloseTo(0, 4);
      anguloAntes = ang;
      // Sempre para (dx, dz).
      expect(p[0] * 0.8 - p[2] * 0.6).toBeCloseTo(0, 6);
      expect(p[0] * 0.6 + p[2] * 0.8).toBeGreaterThan(0);
      antes = p;
    }
    expect(comprimento).toBeCloseTo(8, 2);
    // Curva zero: o ponto não muda.
    expect(curvarPonto([0.3, 2, -0.1], { ...c, angulo: 0 })).toEqual([0.3, 2, -0.1]);
  });

  /** Confere cada árvore de um conjunto de chunks e conta as curvas e as que apontam para a água. */
  const medidasCurva = new Map<string, { curvas: number; paraAgua: number }>();
  function medirCurvas(s: number, x: number, z: number, parte: number): { curvas: number; paraAgua: number } {
    const chave = `${s},${x},${z},${parte}`;
    const memo = medidasCurva.get(chave);
    if (memo) return memo;
    let curvas = 0, paraAgua = 0;
    for (const flora of florasDaParte(s, x, z, undefined, parte)) {
      for (const g of flora.grupos) {
        if (g.tipo !== 'tronco' && g.tipo !== 'copa') {
          for (let k = g.inicio; k < g.inicio + g.quantidade; k++) expect(flora.curvas[k * 4 + 2]).toBe(0);
          continue;
        }
        for (let k = g.inicio; k < g.inicio + g.quantidade; k++) {
          const m = flora.matrizes;
          // A matriz é a da árvore de pé: o +Y local segue vertical.
          expect(Math.abs(m[k * 16 + 4]) + Math.abs(m[k * 16 + 6])).toBeLessThan(1e-6);
          const A = flora.curvas[k * 4 + 2];
          if (!A || g.tipo !== 'tronco') continue;
          curvas++;
          expect(A).toBeGreaterThanOrEqual(INCLINA_MIN * CURVA_FATOR - 1e-6);
          expect(A).toBeLessThanOrEqual(INCLINA_MAX * CURVA_FATOR + 1e-6);
          expect(flora.curvas[k * 4 + 3]).toBeGreaterThan(1);
          // A direção local, de volta ao mundo pelo giro da matriz, aponta para a água.
          const giro = Math.atan2(m[k * 16 + 8], m[k * 16]);
          const [wx, wz] = direcaoLocal(flora.curvas[k * 4], flora.curvas[k * 4 + 1], -giro);
          const px = m[k * 16 + 12], pz = m[k * 16 + 14];
          if (aguaComBordaEm(px + wx * 0.5, pz + wz * 0.5, s).borda > aguaComBordaEm(px, pz, s).borda) paraAgua++;
        }
      }
    }
    const medida = { curvas, paraAgua };
    medidasCurva.set(chave, medida);
    return medida;
  }
  const PARTES_CURVA = JANELAS.flatMap(([s, x, z]) => PARTES_IDX.map((parte) => [s, x, z, parte] as const));

  // Cada metade de janela confere suas árvores (matriz de pé, curva na faixa);
  // a contagem soma as janelas no caso final, que lê da memória.
  it.each(PARTES_CURVA)('o plano: a árvore rente à água leva a curva (não a matriz inclinada) — semente %i, janela %i,%i, metade %i', (s, x, z, parte) => {
    medirCurvas(s, x, z, parte);
  });

  it('o plano: nas janelas somadas, há árvores curvas e a curva fica virada para a água', () => {
    let curvas = 0, paraAgua = 0;
    for (const [s, x, z, parte] of PARTES_CURVA) {
      const m = medirCurvas(s, x, z, parte);
      curvas += m.curvas;
      paraAgua += m.paraAgua;
    }
    expect(curvas).toBeGreaterThan(10);
    expect(paraAgua / curvas).toBeGreaterThan(0.9);
  });
});
