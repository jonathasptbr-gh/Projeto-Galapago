import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao, type ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { FAIXAS_PORTE, FAIXA_MAX, LARGURA_EXPOENTE, porteDaArvore } from '../src/sim/mapa/porte';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { ESCALA_ARVORE, resumoDaFlora, type FloraTipada } from '../src/sim/flora_plano';
import { comRaizes, type FloraAsset } from '../src/flora_detalhada';
import { COMPRIMENTO_CAIDO, PREFIXO_GALHO, malhasDeCaidos } from '../src/sim/caidos_malha';
import { CURVA_FATOR, curvarPonto, direcaoLocal } from '../src/sim/curva_arvore';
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
const janelas = new Map<string, ReturnType<typeof prepararJanela>>();
/** A janela preparada (memorizada: os dois testes leem as mesmas). */
function janela(s: number, x: number, z: number, perfil?: 'f1'): ReturnType<typeof prepararJanela> {
  const k = `${s},${x},${z},${perfil}`;
  if (!janelas.has(k)) janelas.set(k, prepararJanela(x, z, s, undefined, [], perfil, RESUMO));
  return janelas.get(k)!;
}
const escalaX = (m: Float32Array, k: number): number => Math.hypot(m[k * 16], m[k * 16 + 1], m[k * 16 + 2]);
const escalaY = (m: Float32Array, k: number): number => Math.hypot(m[k * 16 + 4], m[k * 16 + 5], m[k * 16 + 6]);

describe('T1 — porte das árvores', () => {
  it('as cinco faixas aparecem na mata, com a anciã rara e a muda comum fora dela', () => {
    const porFaixa = new Map<string, number[]>();
    let n = 0;
    for (const [s, x, z] of JANELAS) {
      const veg = gerarVegetacao(gerarJanela(x, z, s), s);
      for (const a of veg.arvores) {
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
    for (const [s, x, z] of JANELAS) arvores.push(...gerarVegetacao(gerarJanela(x, z, s), s).arvores);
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
    expect(Object.keys(malhas).sort()).toEqual([
      'Galhos_caidos_0', 'Galhos_caidos_1', 'Galhos_caidos_2', 'Troncos_caidos_1', 'Troncos_caidos_2', 'Troncos_caidos_3',
    ]);
    for (const [nome, m] of Object.entries(malhas)) {
      expect(m.v.length, nome).toBe(m.c.length * 3);
      expect(m.n.length, nome).toBe(m.v.length);
      expect(m.tri, nome).toBeLessThan(nome.startsWith(PREFIXO_GALHO) ? 200 : 500);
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

  it('nenhum tronco caído é mais grosso que o tronco anciã das espécies da janela, nem mais comprido que a maior árvore viva; versões por chunk limitadas', () => {
    const vistas = new Set<string>();
    for (const [s, x, z] of JANELAS) {
      for (const perfil of [undefined, 'f1'] as const) {
        const d = janela(s, x, z, perfil);
        let maiorTronco = 0, maiorAltura = 0, maiorCaido = 0, maisLongo = 0;
        const porChunk: FloraTipada[] = d.floras!.map((f) => f.flora);
        for (const fl of porChunk) {
          let caidos = 0, galhos = 0;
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
            if (g.tipo === 'tronco_caido') { caidos++; vistas.add(g.malha); }
            if (g.tipo === 'galho') { galhos++; vistas.add(g.malha); }
          }
          expect(caidos).toBeLessThanOrEqual(2);
          expect(galhos).toBeLessThanOrEqual(1);
        }
        if (!maiorCaido) continue;
        expect(maiorCaido, `${s} ${x},${z} ${perfil}`).toBeLessThanOrEqual(maiorTronco);
        expect(maisLongo, `${s} ${x},${z} ${perfil}`).toBeLessThanOrEqual(maiorAltura);
      }
    }
    // No conjunto, todas as versões aparecem.
    for (const nome of [...Object.keys(COMPRIMENTO_CAIDO), 'Galhos_caidos_0', 'Galhos_caidos_1', 'Galhos_caidos_2']) {
      expect(vistas.has(nome), nome).toBe(true);
    }
  }, 600000);
});

describe('L5 — a árvore da beira curva para a água', () => {
  it('curvarPonto: a base fica, o eixo dobra para a direção dada sem esticar, e reto acima de L', () => {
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
      // A curva cresce com a altura (não é uma reta inclinada) até L.
      const horiz = Math.hypot(p[0] - antes[0], p[2] - antes[2]);
      const ang = Math.asin(Math.min(1, horiz / passo));
      if (y <= 5) expect(ang).toBeGreaterThanOrEqual(anguloAntes - 1e-9);
      else expect(ang).toBeCloseTo(0.6, 4);
      anguloAntes = ang;
      // Sempre para (dx, dz).
      expect(p[0] * 0.8 - p[2] * 0.6).toBeCloseTo(0, 6);
      expect(p[0] * 0.6 + p[2] * 0.8).toBeGreaterThan(0);
      antes = p;
    }
    expect(comprimento).toBeCloseTo(8, 3);
    // Curva zero: o ponto não muda.
    expect(curvarPonto([0.3, 2, -0.1], { ...c, angulo: 0 })).toEqual([0.3, 2, -0.1]);
  });

  it('o plano: a árvore rente à água leva a curva (não a matriz inclinada), virada para a água', () => {
    let curvas = 0, paraAgua = 0;
    for (const [s, x, z] of JANELAS) {
      const d = janela(s, x, z);
      for (const { flora } of d.floras!) {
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
    }
    expect(curvas).toBeGreaterThan(10);
    expect(paraAgua / curvas).toBeGreaterThan(0.9);
  }, 600000);
});
