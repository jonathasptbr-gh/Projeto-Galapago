import { describe, expect, it } from 'vitest';
import { aparaDaFaixa, calcularResultado, INTERCALADO_PADRAO, type MedidaItem, montarSequenciaIntercalada, TesteGpu, textoResultado, type EtapaGpu, type OpcoesTesteGpu } from '../src/teste_gpu';

/**
 * Um aparelho de mentira: cada etapa desligada tira `custo` ms do quadro e o
 * clock da GPU é o de um regulador que segue a carga dos últimos quadros com
 * atraso (quadro leve → clock baixa → o quadro seguinte mede mais lento),
 * mais uma deriva lenta (aquecimento). O teste tem de achar os custos.
 */
function rodar(opcoes: Partial<OpcoesTesteGpu>, custos: Record<string, number>) {
  const ligadas = new Set<string>();
  const etapas: EtapaGpu[] = Object.keys(custos).map((id) => ({
    id,
    rotulo: id,
    aplicar: () => {
      ligadas.add(id);
      return () => ligadas.delete(id);
    },
  }));
  const t = new TesteGpu({ aquecerMs: 800, aquecerQuadros: 8, medirMs: 2200, medirQuadros: 24, esperaMaxMs: 0, ...opcoes });
  let agora = 0;
  let clock = 1;
  t.iniciar(etapas, agora);
  for (let q = 0; q < 20000 && t.ativo; q++) {
    const item = t.quadro(agora, true);
    let trabalho = 50;
    for (const id of ligadas) trabalho -= custos[id];
    // O regulador: alvo de clock pela carga (leve = clock menor), seguido devagar.
    const alvo = 0.7 + 0.3 * Math.min(1, trabalho / 50);
    clock += (alvo - clock) * 0.04;
    const deriva = 1 + agora / 600000;
    const ms = (trabalho / clock) * deriva;
    if (item) t.registrar(5, ms);
    agora += Math.max(16.7, ms);
  }
  return t.resultado!;
}

describe('TESTE DE GPU intercalado (lote 6)', () => {
  it('sequência: referência longa e, por etapa, blocos ABBA marcados com a etapa', () => {
    const e = (id: string): EtapaGpu => ({ id, rotulo: id, aplicar: () => () => {} });
    const seq = montarSequenciaIntercalada([e('a'), e('b')], 4);
    expect(seq.map((i) => `${i.etapa?.id ?? 'R'}${i.par ?? ''}`)).toEqual(['R', 'Ra', 'aa', 'aa', 'Ra', 'Rb', 'bb', 'bb', 'Rb']);
    expect(INTERCALADO_PADRAO.blocos % 4).toBe(0);
  });

  it('a faixa larga perde a pior de cada ponta, e a que cruza o zero se diz', () => {
    const custo = [-40, 2, 3, 3, 4, 3, 5, 60];
    const medidas = (cs: readonly number[]): MedidaItem[] => cs.flatMap((c, k) => {
      const m = (indice: number, id: string, ms: number): MedidaItem => ({ indice, id, rotulo: id, cpu: [5], total: [ms], par: 'chao' });
      const ref = m(2 * k + (k % 2), 'referencia', 50), etapa = m(2 * k + 1 - (k % 2), 'chao', 50 - c);
      return k % 2 ? [etapa, ref] : [ref, etapa];
    });
    const r = calcularResultado(medidas(custo));
    expect(r.etapas[0]).toMatchObject({ dif_ms: 3, faixa_ms: [2, 5] });
    expect(textoResultado(r).join()).not.toContain('não conclusivo');
    // O relógio salta no meio: a etapa que poupa 1 em cada par não vira custo nem sai da faixa.
    const salto = medidas(Array(8).fill(1)).map((m) => ({ ...m, total: m.total.map((t) => t + (m.indice > 8 ? 20 : 0)) }));
    expect(calcularResultado(salto).etapas[0]).toMatchObject({ dif_ms: 1, faixa_ms: [1, 1] });
    // Com menos pares nada se apara.
    const curto = calcularResultado(medidas([-15, 9, 3, 1]));
    expect(curto.etapas[0].faixa_ms).toEqual([-15, 9]);
    expect(textoResultado(curto).join()).toContain('não conclusivo');
  });

  it('com mais blocos a faixa apara mais: a confiança fica, e a faixa não alarga', () => {
    // 2 × a soma dos termos da binomial até o corte: 93% com 8 pares (1 de cada ponta), 92% com 16 (4).
    expect([4, 7, 8, 16, 32].map(aparaDaFaixa)).toEqual([0, 0, 1, 4, 10]);
  });

  it('com o regulador de clock, o intercalado acha os custos (e o zero) onde a sequência antiga erra', () => {
    const custos = { pesada: 15, media: 5, nada: 0, leve: 2, outra: 10, mais: 3 };
    const antigo = rodar({ intercalado: null }, custos);
    const novo = rodar({ intercalado: INTERCALADO_PADRAO }, custos);
    const erro = (r: typeof novo) => Math.max(...r.etapas.map((l) => Math.abs(l.dif_ms - custos[l.id as keyof typeof custos] * (l.ref_ms / 50))));
    // O antigo erra feio (etapa sem custo sai negativa ou o custo vem distorcido).
    expect(erro(antigo)).toBeGreaterThan(2);
    // O intercalado fica perto: o custo na escala do clock da referência.
    for (const l of novo.etapas) {
      const c = custos[l.id as keyof typeof custos];
      expect(Math.abs(l.dif_ms - c * (l.ref_ms / 50))).toBeLessThan(1.5);
      expect(l.faixa_ms![0]).toBeLessThanOrEqual(l.faixa_ms![1]);
    }
    expect(novo.etapas.find((l) => l.id === 'nada')!.dif_ms).toBeGreaterThan(-0.5);
    expect(novo.referencias).toHaveLength(3);
    expect(textoResultado(novo).some((s) => s.includes(' a '))).toBe(true);
  });
});
