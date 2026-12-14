import { describe, expect, it } from 'vitest';
import { lerComCopas } from './copas_classicas';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao, SALGUEIRO_ATE, type ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { FAIXA_MAX } from '../src/sim/mapa/porte';
import { ESPECIES_F1 } from '../src/sim/mapa/flora_f1';
import registro from '../../dados/flora_especies.json';
import frutos from '../../dados/frutos.json';
import { PROPORCAO } from '../src/sim/frutos';

/**
 * T2 — revisão das espécies antigas (operador, 2026-12-14): a palmeira sai e
 * o salgueiro entra na beira; o butiá sai e a pereira entra no mesmo papel; a
 * copa das latifólias deixa de ser um funil de galhos com folha só na borda.
 * Provado em várias sementes e janelas.
 */
const JANELAS: ReadonlyArray<[number, number, number]> = [
  [42, 96, 144],
  [42, 0, 0],
  [7, 48, 48],
  [1234, -64, 32],
];
type Malha = { v: number[]; tri: number };
// Fim das copas de reserva: a forma da copa clássica se mede na oficina.
const ler = (f: string) => lerComCopas(f) as { meshes: Record<string, Malha> };
const F0 = ler('flora.json').meshes, F1 = ler('flora_f1.json').meshes, ESTILO = ler('flora_estilo.json').meshes;

const vegetacoes = new Map<string, ArvoreMapa[]>();
function arvoresDe(s: number, x: number, z: number): ArvoreMapa[] {
  const k = `${s},${x},${z}`;
  if (!vegetacoes.has(k)) vegetacoes.set(k, gerarVegetacao(gerarJanela(x, z, s), s, { perfilFlora: 'f1' }).arvores);
  return vegetacoes.get(k)!;
}

/** Fração dos vértices da copa perto do eixo (miolo) e na metade de baixo da altura. */
function perfilDaCopa(v: number[]): { miolo: number; baixo: number } {
  let raio = 0, alto = 0;
  for (let i = 0; i < v.length; i += 3) { raio = Math.max(raio, Math.hypot(v[i], v[i + 2])); alto = Math.max(alto, v[i + 1]); }
  let miolo = 0, baixo = 0;
  for (let i = 0; i < v.length; i += 3) {
    if (Math.hypot(v[i], v[i + 2]) < 0.4 * raio) miolo++;
    if (v[i + 1] < 0.45 * alto) baixo++;
  }
  return { miolo: miolo / (v.length / 3), baixo: baixo / (v.length / 3) };
}

describe('T2 — espécies do ecossistema temperado', () => {
  it('a palmeira e o butiá saíram de todos os assets e do registro', () => {
    for (const malhas of [F0, F1, ESTILO]) {
      expect(Object.keys(malhas).filter((n) => /Palmeira|Butia/.test(n))).toEqual([]);
    }
    expect(ESPECIES_F1).not.toContain('butia');
    expect(ESPECIES_F1).toContain('pereira');
    expect(Object.keys(frutos.especies)).not.toContain('butia');
  });

  it.each(JANELAS)('salgueiro só na frente da beira e pereira no lugar do butiá: semente %i, janela %i,%i', (s, x, z) => {
    for (const a of arvoresDe(s, x, z)) {
      expect(a.especie).not.toBe('palmeira');
      expect(a.especieF1).not.toBe('butia');
      if (a.especie === 'salgueiro') {
        const { agua, borda } = aguaComBordaEm(a.x, a.z, s);
        expect(agua).toBeNull();
        expect(-borda).toBeLessThanOrEqual(SALGUEIRO_ATE + 1e-9);
        expect(a.faixaPorte!).toBeLessThanOrEqual(FAIXA_MAX.salgueiro);
      }
      if (a.especieF1 === 'pereira') expect(a.faixaPorte!).toBeLessThanOrEqual(FAIXA_MAX.pereira);
    }
  });

  it('as janelas, somadas, têm salgueiro na beira e pereira no campo/margem', () => {
    let salgueiros = 0, pereiras = 0;
    for (const [s, x, z] of JANELAS) {
      for (const a of arvoresDe(s, x, z)) {
        if (a.especie === 'salgueiro') salgueiros++;
        if (a.especieF1 === 'pereira') pereiras++;
      }
    }
    expect(salgueiros).toBeGreaterThan(10);
    expect(pereiras).toBeGreaterThan(5);
  });

  it('a pereira herda o papel do butiá: nicho, estação do fruto, comida, e fruto alongado', () => {
    const p = registro.especies.pereira;
    expect(p.forma.arquetipo).toBe('latifolia');
    expect(p.nicho).toEqual({ margem: 0.38, planicie: 0.22 });
    expect(p.estacoes.fruto).toBe('verao_outono');
    expect(p.comida).toEqual({ item: 'pera', atrito: 'altura', scanner: 'comestivel' });
    const fr = frutos.especies.pereira;
    expect(fr.forma).toBe('pera');
    expect(PROPORCAO.pera[1]).toBeGreaterThan(PROPORCAO.redondo[1]);
    // Madura no fim do verão (0,25–0,5) e ainda no começo do outono.
    expect(fr.maduro).toBeGreaterThan(0.25);
    expect(fr.maduro).toBeLessThan(0.5);
    expect(fr.queda).toBeGreaterThan(0.5);
  });

  it('a copa das latifólias não é mais um funil: folha também no miolo, não só na borda', () => {
    const nomes = Object.keys(F1).filter((n) => /^Folhas_(Carvalho|Macieira|Cerejeira|Castanheiro|Pereira)_/.test(n));
    expect(nomes.length).toBe(10);
    // Antes do T2 o miolo (40% do raio da copa) tinha ~20–27% das folhas; agora ~40–46%.
    for (const n of nomes) expect(perfilDaCopa(F1[n].v).miolo, n).toBeGreaterThan(0.35);
  });

  it('o salgueiro pende em cortina até perto do chão e cabe no orçamento', () => {
    const { baixo } = perfilDaCopa(F0.Folhas_Salgueiro_0.v);
    // A palmeira não tinha folha abaixo de 45% da altura; a cortina do salgueiro tem ~37%.
    expect(baixo).toBeGreaterThan(0.25);
    // No jogo a copa é de cartões (estilo): tronco + copa abaixo de uma mata.
    const salgueiro = F0.Troncos_Salgueiro_0.tri + ESTILO.Folhas_Salgueiro_0.tri;
    expect(salgueiro).toBeLessThan(F0.Troncos_Mata_0.tri + ESTILO.Folhas_Mata_0.tri);
  });
});
