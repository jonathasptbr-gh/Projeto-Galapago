import { describe, expect, it } from 'vitest';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { gerarJanela } from '../src/sim/mapa/janela';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { ancoraNaCasca } from '../src/sim/frutos';
import { floraDoJogo, lerDado, lerT3 } from './apoio/flora';
import { COPAS_CLASSICAS, lerComCopas } from './copas_classicas';

/**
 * Fim das copas de reserva (operador, 2026-12-14): o jogo baixa só a
 * copa T3; a copa clássica vai como resumo. Nada
 * visível muda: o plano da flora (posição, escala, curva da beira, pé do
 * tronco, frutos e flores) é o MESMO de antes, bit a bit.
 */

const oficina = await import(/* @vite-ignore */ new URL('../../tools/flora/copa_resumo.mjs', import.meta.url).href);

// Só as árvores F0 e F1: a copa clássica não passa pelo estilo.
const NOVO = floraDoJogo({ estilo: false });
const ANTIGO = floraDoJogo({ estilo: false, ler: lerComCopas });

describe('fim das copas de reserva — nada visível muda', () => {
  it('a âncora na casca da oficina é a mesma conta do jogo (ancoraNaCasca)', () => {
    const cruas = (lerComCopas('flora_f1.json').meta.ancoras ?? {}) as Record<string, number[][]>;
    expect(Object.keys(cruas).length).toBeGreaterThan(5);
    for (const [nome, pontos] of Object.entries(cruas)) {
      const folhas = COPAS_CLASSICAS[`Folhas_${nome}`].v;
      expect(oficina.ancoraNaCasca(pontos, folhas), nome).toEqual(ancoraNaCasca(pontos, folhas));
    }
  });

  it('o resumo do asset (o que vai ao Worker) é igual ao de antes, copa por copa', () => {
    expect(resumoDaFlora(NOVO)).toEqual(resumoDaFlora(ANTIGO));
    expect(NOVO.ancoras).toEqual(ANTIGO.ancoras);
    // Os troncos engrossados pela altura da copa saem iguais (e engrossam: o da F1 não é o do arquivo).
    expect(NOVO.meshes.Troncos_Castanheiro_0.v).not.toEqual(lerDado('flora_f1.json').meshes.Troncos_Castanheiro_0.v);
    for (const nome of Object.keys(NOVO.meshes).filter((n) => /^Troncos_(?!caidos)/.test(n))) {
      expect(NOVO.meshes[nome].v, nome).toEqual(ANTIGO.meshes[nome].v);
    }
  });

  it.each([[42], [7]])('o plano da flora da janela da semente %i é idêntico', (semente) => {
    const origem = origemDoSelo(semente);
    const mapa = gerarJanela(origem[0], origem[1], semente);
    const veg = gerarVegetacaoDaJanela(mapa);
    const a = planejarFlora(mapa, veg, NOVO, {});
    const b = planejarFlora(mapa, veg, ANTIGO, {});
    expect(a.itens.length).toBeGreaterThan(100);
    expect(a).toEqual(b);
  });

  it('os arquivos do jogo: copa clássica só como resumo, uma copa T3 para cada', () => {
    for (const f of ['flora.json', 'flora_f1.json']) {
      for (const [nome, m] of Object.entries(lerDado(f).meshes as Record<string, { v: number[] }>)) {
        if (nome.startsWith('Folhas_')) expect(m.v, `${f} ${nome}`).toEqual([]);
      }
    }
    expect(Object.keys(lerDado('flora_estilo.json').meshes).some((n) => n.startsWith('Folhas_'))).toBe(false);
    expect(Object.keys(lerT3().meshes).sort()).toEqual(Object.keys(COPAS_CLASSICAS).sort());
  });
});
