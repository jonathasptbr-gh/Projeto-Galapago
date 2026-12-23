import { describe, expect, it } from 'vitest';
import {
  calcularResultado,
  mediana,
  montarSequencia,
  percentil,
  referenciaEm,
  TesteGpu,
  textoResultado,
  type EtapaGpu,
  type MedidaItem,
} from '../src/teste_gpu';

/** Estado de mentira que as etapas mexem: o teste tem de devolvê-lo intacto. */
function cenario(n: number, falhaEm?: string) {
  const estado: Record<string, number> = {};
  const log: string[] = [];
  const etapas: EtapaGpu[] = [];
  for (let i = 0; i < n; i++) {
    const id = `e${i}`;
    estado[id] = 1;
    etapas.push({
      id,
      rotulo: `etapa ${i}`,
      aplicar: () => {
        if (id === falhaEm) throw new Error(`quebrou ${id}`);
        const antes = estado[id];
        estado[id] = 0;
        log.push(`+${id}`);
        return () => {
          estado[id] = antes;
          log.push(`-${id}`);
        };
      },
    });
  }
  return { estado, log, etapas };
}

const RAPIDO = { aquecerMs: 0, aquecerQuadros: 2, medirMs: 0, medirQuadros: 3, esperaMaxMs: 100 };

/** Roda o teste até acabar: cada quadro custa `custo(item)` ms de "GPU". */
function rodar(t: TesteGpu, custo: (id: string | null) => number, estavel = () => true, limite = 10_000) {
  let agora = 0;
  let quadrosDoTeste = 0;
  for (let k = 0; k < limite && t.ativo; k++) {
    agora += 16;
    const item = t.quadro(agora, estavel());
    if (!item) continue;
    quadrosDoTeste++;
    const ms = custo(item.etapa?.id ?? null);
    t.registrar(ms * 0.3, ms);
  }
  return { agora, quadrosDoTeste };
}

describe('TESTE DE GPU — sequência', () => {
  it('referência no início, no meio e no fim, com cada etapa uma vez', () => {
    const { etapas } = cenario(5);
    const seq = montarSequencia(etapas).map((i) => i.etapa?.id ?? 'ref');
    expect(seq).toEqual(['ref', 'e0', 'e1', 'e2', 'ref', 'e3', 'e4', 'ref']);
    expect(montarSequencia([]).map((i) => i.etapa?.id ?? 'ref')).toEqual(['ref', 'ref']);
  });

  it('aplica e desfaz cada etapa em ordem, sem duas ao mesmo tempo, e restaura tudo', () => {
    const { estado, log, etapas } = cenario(4);
    const t = new TesteGpu(RAPIDO);
    let restaurou = 0;
    t.aoRestaurar = () => restaurou++;
    t.iniciar(etapas, 0);
    let aplicadasJuntas = 0;
    let agora = 0;
    while (t.ativo) {
      agora += 16;
      const item = t.quadro(agora, true);
      const desligadas = Object.values(estado).filter((v) => v === 0).length;
      aplicadasJuntas = Math.max(aplicadasJuntas, desligadas);
      if (item) {
        // A etapa do quadro é a única desligada (referência: nenhuma).
        expect(desligadas).toBe(item.etapa ? 1 : 0);
        if (item.etapa) expect(estado[item.etapa.id]).toBe(0);
        t.registrar(1, 2);
      }
    }
    expect(t.estado).toBe('fim');
    expect(aplicadasJuntas).toBe(1);
    expect(log).toEqual(['+e0', '-e0', '+e1', '-e1', '+e2', '-e2', '+e3', '-e3']);
    expect(Object.values(estado).every((v) => v === 1)).toBe(true);
    expect(restaurou).toBe(1);
  });

  it('o teto conta da medida, não da espera, e diz as etapas que ficaram de fora', () => {
    const { log, etapas } = cenario(4);
    const t = new TesteGpu({ ...RAPIDO, esperaMaxMs: 100_000, intercalado: { blocos: 2, quadros: 3, descartar: 1 }, tetoMs: 200 });
    t.iniciar(etapas, 0);
    let agora = 0;
    while (t.ativo) {
      agora += 16;
      if (t.quadro(agora, agora > 1000)) t.registrar(1, 2);
    }
    const r = t.paraRegistro() as unknown as { estado: string; nao_medidas: string[] };
    expect(r.estado).toBe('fim');
    expect(log.length).toBeGreaterThan(0);
    const medidas = new Set(log.map((l) => l.slice(1)));
    expect(r.nao_medidas.length).toBeGreaterThan(0);
    expect([...medidas, ...r.nao_medidas]).toEqual(['e0', 'e1', 'e2', 'e3']);
  });

  it('aquece e mede o mínimo de quadros (tempo e quadros) por item', () => {
    const { etapas } = cenario(2);
    const t = new TesteGpu({ aquecerMs: 100, aquecerQuadros: 2, medirMs: 200, medirQuadros: 3, esperaMaxMs: 0 });
    t.iniciar(etapas, 0);
    rodar(t, () => 10);
    const r = t.resultado!;
    // A 16 ms por quadro, 200 ms de medida pedem 13+ quadros (mais que os 3).
    for (const ref of r.referencias) expect(ref.quadros).toBeGreaterThanOrEqual(13);
    for (const e of r.etapas) expect(e.quadros).toBeGreaterThanOrEqual(13);
  });

  it('espera a cena parar, mas começa mesmo assim depois da espera máxima', () => {
    const { etapas } = cenario(1);
    const t = new TesteGpu({ ...RAPIDO, esperaMaxMs: 1000 });
    t.iniciar(etapas, 0);
    // Instável: os quadros seguem do jogo até a espera esgotar.
    expect(t.quadro(500, false)).toBeNull();
    expect(t.estado).toBe('esperando');
    expect(t.quadro(1000, false)).not.toBeNull();
    expect(t.estado).toBe('medindo');
    expect(t.estavel).toBe(false);

    const t2 = new TesteGpu(RAPIDO);
    t2.iniciar(etapas, 0);
    expect(t2.quadro(16, true)).not.toBeNull();
    expect(t2.estavel).toBe(true);
  });
});

describe('TESTE DE GPU — interrupção e erro', () => {
  it('interromper no meio desfaz a etapa aplicada e devolve o resultado parcial', () => {
    const { estado, etapas } = cenario(4);
    const t = new TesteGpu(RAPIDO);
    let restaurou = 0;
    t.aoRestaurar = () => restaurou++;
    t.iniciar(etapas, 0);
    let agora = 0;
    // Até a segunda etapa estar aplicada.
    while (estado.e1 !== 0) {
      agora += 16;
      if (t.quadro(agora, true)) t.registrar(1, 5);
    }
    t.interromper('painel fechado', agora);
    expect(t.estado).toBe('interrompido');
    expect(t.motivo).toBe('painel fechado');
    expect(Object.values(estado).every((v) => v === 1)).toBe(true);
    expect(restaurou).toBe(1);
    // A referência e a primeira etapa foram medidas.
    expect(t.resultado?.etapas.map((e) => e.id)).toEqual(['e0']);
    // Depois de parado, mais nada acontece.
    expect(t.quadro(agora + 16, true)).toBeNull();
    t.interromper('de novo', agora + 32);
    expect(restaurou).toBe(1);
    expect(t.paraRegistro().estado).toBe('interrompido');
  });

  it('uma etapa que falha ao aplicar para o teste e restaura o resto', () => {
    const { estado, etapas } = cenario(3, 'e1');
    const t = new TesteGpu(RAPIDO);
    let restaurou = 0;
    t.aoRestaurar = () => restaurou++;
    t.iniciar(etapas, 0);
    rodar(t, () => 5);
    expect(t.estado).toBe('interrompido');
    expect(t.motivo).toBe('erro');
    expect(t.erros).toEqual(['quebrou e1']);
    expect(Object.values(estado).every((v) => v === 1)).toBe(true);
    expect(restaurou).toBe(1);
  });

  it('um desfazer que falha não impede o aoRestaurar', () => {
    const t = new TesteGpu(RAPIDO);
    let restaurou = 0;
    t.aoRestaurar = () => restaurou++;
    t.iniciar([{ id: 'x', rotulo: 'x', aplicar: () => () => { throw new Error('desfazer'); } }], 0);
    rodar(t, () => 5);
    expect(t.estado).toBe('fim');
    expect(t.erros).toEqual(['desfazer']);
    expect(restaurou).toBe(1);
  });

  it('não começa dois testes ao mesmo tempo', () => {
    const { etapas } = cenario(2);
    const t = new TesteGpu(RAPIDO);
    t.iniciar(etapas, 0);
    t.quadro(16, true);
    t.iniciar(cenario(5).etapas, 32);
    expect(t.progresso.total).toBe(5);
  });
});

describe('TESTE DE GPU — cálculo', () => {
  it('mediana e percentil', () => {
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([4, 1, 2, 3])).toBe(2.5);
    expect(mediana([])).toBeNaN();
    expect(percentil([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90)).toBe(9);
  });

  it('referência interpolada entre as que cercam o item', () => {
    const refs = [
      { indice: 0, ms: 20 },
      { indice: 4, ms: 24 },
      { indice: 8, ms: 28 },
    ];
    expect(referenciaEm(0, refs)).toBe(20);
    expect(referenciaEm(2, refs)).toBe(22);
    expect(referenciaEm(6, refs)).toBe(26);
    expect(referenciaEm(9, refs)).toBe(28);
    expect(referenciaEm(3, [{ indice: 0, ms: 20 }])).toBe(20);
  });

  it('custo de cada etapa = referência − medida; % do quadro; deriva térmica', () => {
    // Referência 30 ms; sem a sombra 24 ms; sem o céu 29,5; resolução 1× 15.
    const custos: Record<string, number> = { sombra: 24, ceu: 29.5, 'dpr-1': 15 };
    const etapas: EtapaGpu[] = Object.keys(custos).map((id) => ({
      id,
      rotulo: id === 'sombra' ? 'sombra do sol' : id === 'ceu' ? 'céu' : 'resolução 1×',
      resolucao: id.startsWith('dpr'),
      aplicar: () => () => {},
    }));
    const t = new TesteGpu(RAPIDO);
    t.iniciar(etapas, 0);
    rodar(t, (id) => (id ? custos[id] : 30));
    const r = t.resultado!;
    expect(r.ref_ms).toBe(30);
    expect(r.ref_cpu_ms).toBe(9);
    expect(r.deriva_pct).toBe(0);
    const sombra = r.etapas.find((e) => e.id === 'sombra')!;
    expect(sombra).toMatchObject({ ms: 24, ref_ms: 30, dif_ms: 6, pct: 20, cpu_ms: 7.2 });
    expect(r.etapas.find((e) => e.id === 'ceu')!.dif_ms).toBe(0.5);
    const texto = textoResultado(r);
    expect(texto[0]).toContain('30,0 ms de desenho');
    expect(texto).toContain('sombra do sol: custa 6,0 ms de 30,0 (20%).');
    expect(texto).toContain('céu: custa 0,5 ms de 30,0 (2%).');
    expect(texto).toContain('resolução 1×: economiza 15,0 ms (50%).');
    // A sombra (mais cara) vem antes do céu.
    expect(texto.findIndex((l) => l.startsWith('sombra'))).toBeLessThan(texto.findIndex((l) => l.startsWith('céu')));
  });

  it('aquecimento no meio do teste não vira custo de etapa', () => {
    // A GPU esquenta: a referência vai de 20 a 30 ms; a etapa "nada" não muda nada.
    const medidas: MedidaItem[] = [
      { indice: 0, id: 'referencia', rotulo: 'r', cpu: [5], total: [20] },
      { indice: 1, id: 'nada', rotulo: 'nada', cpu: [5], total: [22.5] },
      { indice: 2, id: 'referencia', rotulo: 'r', cpu: [5], total: [25] },
      { indice: 3, id: 'nada2', rotulo: 'nada 2', cpu: [5], total: [27.5] },
      { indice: 4, id: 'referencia', rotulo: 'r', cpu: [5], total: [30] },
    ];
    const r = calcularResultado(medidas);
    expect(r.etapas.map((e) => e.dif_ms)).toEqual([0, 0]);
    expect(r.deriva_pct).toBe(50);
    expect(textoResultado(r).some((l) => l.startsWith('Atenção: a referência piorou 50%'))).toBe(true);
    expect(textoResultado(r)).toContain('Sem custo medível: nada, nada 2.');
  });

  it('etapa que deixa o quadro mais lento tem a linha dela, fora do "Sem custo medível"', () => {
    const med = (indice: number, id: string, rotulo: string, ms: number): MedidaItem => ({ indice, id, rotulo, cpu: [5], total: [ms] });
    const r = calcularResultado([
      med(0, 'referencia', 'r', 30),
      med(1, 'ceu', 'céu', 29),
      med(2, 'nada', 'nada', 30.05),
      med(3, 'sem-ordem', 'opacos sem a ordem', 31.5),
      med(4, 'sem-prepasse', 'copas sem o pré-passe', 36),
      med(5, 'referencia', 'r', 30),
    ]);
    const texto = textoResultado(r);
    expect(texto.slice(1)).toEqual([
      'céu: custa 1,0 ms de 30,0 (3%).',
      'copas sem o pré-passe: a etapa deixa o quadro 6,0 ms mais lento que os 30,0 (20%).',
      'opacos sem a ordem: a etapa deixa o quadro 1,5 ms mais lento que os 30,0 (5%).',
      'Sem custo medível: nada.',
    ]);
    // No modo intercalado a faixa acompanha o sinal da frase.
    const etapa = { ...r.etapas[3], faixa_ms: [-7, -4.5] as [number, number] };
    expect(textoResultado({ ...r, etapas: [etapa] })[1]).toBe(
      'copas sem o pré-passe: a etapa deixa o quadro 6,0 ms mais lento que os 30,0 (20%) [4,5 a 7,0].',
    );
  });

  it('registro sem medida de referência não inventa números', () => {
    const t = new TesteGpu(RAPIDO);
    t.iniciar(cenario(2).etapas, 0);
    t.interromper('cancelado', 5);
    expect(t.resultado).toBeNull();
    const reg = t.paraRegistro();
    expect(reg).toMatchObject({ estado: 'interrompido', motivo: 'cancelado', resultado: null, texto: [] });
  });
});
