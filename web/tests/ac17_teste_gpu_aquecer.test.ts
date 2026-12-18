import { describe, expect, it } from 'vitest';
import { TesteGpu, type EtapaGpu } from '../src/teste_gpu';

/**
 * AC17: no 1º TESTE DE GPU da 0.1.169 quatro etapas da água mediram a água
 * inteira — o programa variante ainda compilava. Agora o aquecimento de cada
 * item só fecha com os programas prontos (o jogo diz em `registrar`).
 */
const RAPIDO = { aquecerMs: 0, aquecerQuadros: 2, medirMs: 0, medirQuadros: 3, esperaMaxMs: 100, prontoMaxMs: 2000 };

const etapa = (id: string): EtapaGpu => ({ id, rotulo: id, aplicar: () => () => {} });

/**
 * Roda até o fim; `compila(id)` = quantos quadros o programa da etapa leva
 * para ficar pronto depois de ela entrar. Devolve, por item, os quadros
 * medidos que ainda viram o programa compilando.
 */
function rodar(t: TesteGpu, compila: (id: string | null) => number) {
  let agora = 0;
  let item: string | null | undefined;
  let desde = 0;
  let medidosSemPronto = 0;
  for (let k = 0; k < 20_000 && t.ativo; k++) {
    agora += 16;
    const it = t.quadro(agora, true);
    if (!it) continue;
    const id = it.etapa?.id ?? null;
    if (id !== item || desde === 0) {
      if (id !== item) desde = 0;
      item = id;
    }
    desde++;
    const pronto = desde > compila(id);
    const medindo = t.itemAtual === it && (t as unknown as { fase: string }).fase === 'medir';
    if (medindo && !pronto) medidosSemPronto++;
    // Compilando, o desenho sai sem a água (barato); pronto, o custo de verdade.
    t.registrar(1, pronto ? 50 : 10, pronto);
  }
  return { agora, medidosSemPronto };
}

describe('AC17 — TESTE DE GPU aquece os programas antes de medir', () => {
  it('etapa com programa lento: nenhum quadro medido antes de ele ficar pronto, e a medida é a de verdade', () => {
    const t = new TesteGpu(RAPIDO);
    t.iniciar([etapa('agua-reflexo-ceu'), etapa('sombra')], 0);
    const { medidosSemPronto } = rodar(t, (id) => (id === 'agua-reflexo-ceu' ? 12 : 0));
    expect(t.estado).toBe('fim');
    expect(medidosSemPronto).toBe(0);
    const linha = t.resultado!.etapas.find((e) => e.id === 'agua-reflexo-ceu')!;
    // Sem a espera a etapa mediria 10 ms (a água "sumida") contra 50 de referência.
    expect(linha.ms).toBe(50);
    expect(linha.dif_ms).toBe(0);
    expect(t.erros).toEqual([]);
  });

  it('vale para toda etapa e para a referência (o programa de volta também espera)', () => {
    const t = new TesteGpu(RAPIDO);
    t.iniciar([etapa('a'), etapa('b'), etapa('c')], 0);
    const { medidosSemPronto } = rodar(t, () => 5);
    expect(t.estado).toBe('fim');
    expect(medidosSemPronto).toBe(0);
    for (const e of t.resultado!.etapas) expect(e.ms).toBe(50);
  });

  it('modo intercalado: cada bloco espera os programas antes dos quadros medidos', () => {
    const t = new TesteGpu({ ...RAPIDO, intercalado: { blocos: 4, quadros: 3, descartar: 1 } });
    t.iniciar([etapa('agua-sem-pocas')], 0);
    const { medidosSemPronto } = rodar(t, (id) => (id ? 7 : 0));
    expect(t.estado).toBe('fim');
    expect(medidosSemPronto).toBe(0);
    expect(t.resultado!.etapas[0].ms).toBe(50);
  });

  it('bloco sem descarte (o e2e): o quadro medido com o programa compilando sai e o bloco volta a aquecer', () => {
    const t = new TesteGpu({ ...RAPIDO, intercalado: { blocos: 2, quadros: 1, descartar: 0 } });
    t.iniciar([etapa('agua-pocas-so-ceu'), etapa('sombra')], 0);
    rodar(t, (id) => (id === 'agua-pocas-so-ceu' ? 3 : 0));
    expect(t.estado).toBe('fim');
    expect(t.resultado!.etapas.map((e) => e.ms)).toEqual([50, 50]);
    expect(t.erros).toEqual([]);
  });

  it('programa que nunca fica pronto: mede depois de prontoMaxMs e avisa nos erros', () => {
    const t = new TesteGpu(RAPIDO);
    t.iniciar([etapa('nunca')], 0);
    rodar(t, (id) => (id === 'nunca' ? Infinity : 0));
    expect(t.estado).toBe('fim');
    expect(t.erros.some((e) => e.startsWith('nunca: programa não ficou pronto'))).toBe(true);
  });

  it('sem a informação (registrar sem `pronto`), conta como pronto: o de antes', () => {
    const t = new TesteGpu(RAPIDO);
    t.iniciar([etapa('x')], 0);
    let agora = 0;
    for (let k = 0; k < 1000 && t.ativo; k++) {
      agora += 16;
      if (t.quadro(agora, true)) t.registrar(1, 20);
    }
    expect(t.estado).toBe('fim');
    expect(t.erros).toEqual([]);
  });
});
