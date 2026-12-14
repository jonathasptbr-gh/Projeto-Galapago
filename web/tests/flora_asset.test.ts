import { describe, expect, it } from 'vitest';
import floraJson from '../public/data/flora.json';

interface TierFlora {
  v: number[];
  c: string[];
  tri?: number;
}

const FLORA = floraJson as unknown as {
  _leia?: string;
  meta: { malhas: number; vertices: number; triangulos: number; [k: string]: unknown };
  meshes: Record<string, TierFlora>;
};

const ESPECIES = ['Mata', 'Tilia', 'Betula', 'Arvoreta', 'Salgueiro'];

describe('flora.json — o subset da cena antiga', () => {
  it('não carrega o mundo nem os batches da cena exportada', () => {
    expect(Object.keys(FLORA).sort()).toEqual(['_leia', 'meshes', 'meta']);
    expect(FLORA).not.toHaveProperty('mundo');
    expect(FLORA).not.toHaveProperty('batches');
  });

  it('tem as 24 malhas de flora e nenhuma de cenário/grama/moldura', () => {
    const nomes = Object.keys(FLORA.meshes).sort();
    expect(nomes).toHaveLength(24);
    expect(FLORA.meta.malhas).toBe(24);
    for (const especie of ESPECIES) {
      expect(nomes).toContain(`Troncos_${especie}_0`);
      expect(nomes).toContain(`Folhas_${especie}_0`);
    }
    expect(nomes).toContain('Troncos_Mata_1');
    expect(nomes).toContain('Folhas_Mata_1');
    expect(nomes).toContain('Troncos_Tilia_1');
    expect(nomes).toContain('Folhas_Tilia_1');
    for (let i = 0; i < 3; i++) {
      expect(nomes).toContain(`Samambaias_${i}`);
      expect(nomes).toContain(`Sub_bosque_${i}`);
      expect(nomes).toContain(`Rochas_${i}`);
    }
    expect(nomes).toContain('Troncos_caidos');
    for (const proibida of [
      'Solo_continuo',
      'Mata_distante',
      'Folhas_no_solo',
      'Moldura_folhas',
      'Moldura_troncos',
      'Gramineas_0',
      'Gramineas_1',
      'Gramineas_2',
    ]) {
      expect(nomes).not.toContain(proibida);
    }
  });

  it('cada malha é só v/c (sem normais nem índices) e as contas fecham', () => {
    let vertices = 0;
    let triangulos = 0;
    let valoresForaDaGrade = 0;
    let valoresNaoFinitos = 0;
    let coresInvalidas = 0;
    for (const [nome, malha] of Object.entries(FLORA.meshes)) {
      if (nome.startsWith('Folhas_')) {
        // Fim das copas de reserva: a copa clássica vai só como resumo.
        const r = malha as unknown as { v: number[]; c: string[]; tri: number; y0: number; y1: number };
        expect(Object.keys(r).sort(), nome).toEqual(['c', 'tri', 'v', 'y0', 'y1']);
        expect(r.v).toEqual([]);
        expect(r.c).toEqual([]);
        expect(r.tri).toBeGreaterThan(0);
        expect(r.y1).toBeGreaterThan(r.y0);
        triangulos += r.tri;
        continue;
      }
      // V3b: o sub-bosque leva os grupos por haste (`fr`, `frondes`, `pivo`).
      const extras = nome.startsWith('Sub_bosque_') ? ['fr', 'frondes', 'pivo'] : [];
      expect(Object.keys(malha).sort()).toEqual(['c', 'tri', 'v', ...extras].sort());
      expect(malha).not.toHaveProperty('n');
      expect(malha).not.toHaveProperty('i');
      expect(malha.v.length % 9).toBe(0); // triângulos não indexados
      expect(malha.c.length).toBe(malha.v.length / 3);
      expect(malha.tri).toBe(malha.c.length / 3);
      expect(nome.length).toBeGreaterThan(0);
      // Laço cru de propósito: um matcher por valor fazia este teste levar 10 s.
      for (const cor of malha.c) if (!/^#[0-9a-f]{6}$/.test(cor)) coresInvalidas++;
      for (const valor of malha.v) {
        if (!Number.isFinite(valor)) valoresNaoFinitos++;
        // 3 casas: o bastante para 1/32 de célula e o script enxuga a precisão.
        else if (Math.round(valor * 1000) / 1000 !== valor) valoresForaDaGrade++;
      }
      vertices += malha.c.length;
      triangulos += malha.tri as number;
    }
    expect(valoresNaoFinitos).toBe(0);
    expect(valoresForaDaGrade).toBe(0);
    expect(coresInvalidas).toBe(0);
    expect(vertices).toBe(FLORA.meta.vertices);
    expect(triangulos).toBe(FLORA.meta.triangulos);
    expect(triangulos).toBeGreaterThan(20_000);
    expect(triangulos).toBeLessThan(40_000);
  });

  it('toda espécie tem tronco e copa com o MESMO sufixo de variante', () => {
    const nomes = Object.keys(FLORA.meshes);
    for (const nome of nomes.filter((n) => n.startsWith('Troncos_') && n !== 'Troncos_caidos')) {
      expect(nomes).toContain(nome.replace('Troncos_', 'Folhas_'));
    }
    for (const nome of nomes.filter((n) => n.startsWith('Folhas_'))) {
      expect(nomes).toContain(nome.replace('Folhas_', 'Troncos_'));
    }
  });
});
