import { createHash } from 'node:crypto';
import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CargaFixa, definicaoDaCarga } from '../src/carga_gpu';
import type { ResultadoMapa } from '../src/mapa_testes_view';
import { linhasDoResultado } from '../src/resultado_mapa_testes';
import { maisCaras, noRelogio, quedaPorCalor, referenciaPlena, resumirMapa } from '../src/sim/mapa_testes';
import { RAJADA, cargaDe, cargaPlena, custoDaRajada, noRelogioPleno, potencialDe, relogioDe } from '../src/sim/potencial';

/**
 * Uma GPU de mentira com relógio: cada desenho custa trabalho / relógio, o tempo só anda na leitura do pixel, e o
 * envio leva um tanto fixo na CPU.
 */
function gpuFalsa(relogio: number, cargaMs = 2) {
  let agora = 0, fila = 0, alvo: unknown = 'tela', montados = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => agora);
  const ler = (): void => { agora += fila / relogio + 0.4; fila = 0; };
  const renderer = {
    getRenderTarget: () => alvo, setRenderTarget: (a: unknown) => { alvo = a; }, render: () => { montados++; fila += cargaMs; },
    getContext: () => ({ readPixels: ler }),
  } as unknown as THREE.WebGLRenderer;
  const quadro = (ms: number, n: number): number => {
    const t = agora;
    fila += ms * n;
    ler();
    return agora - t;
  };
  return { renderer, quadro, alvo: () => alvo, desenhos: () => montados };
}

/** Uma estação medida como no mapa: 16 rajadas do quadro, cada uma com a carga logo depois. */
function estacao(relogio: number, quadroMs: number, cpuMs = 4) {
  const g = gpuFalsa(relogio), carga = new CargaFixa(() => g.renderer), gpu: number[] = [], cargas: number[] = [];
  carga.preparar();
  for (let k = 0; k < 16; k++) {
    gpu.push(custoDaRajada(g.quadro(quadroMs, 1), g.quadro(quadroMs, RAJADA)));
    cargas.push(carga.amostra());
  }
  vi.restoreAllMocks();
  return { potencial: potencialDe([cpuMs], gpu)!, carga_ms: cargaDe(cargas)! };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('a carga fixa', () => {
  it('é a mesma em toda versão do jogo: mudar um número dela pede outra assinatura aqui, e perde a régua dos resultados antigos', () => {
    const d = definicaoDaCarga(), h = createHash('sha256');
    h.update(JSON.stringify([d.textos, d.numeros])).update(d.ruido);
    expect(h.digest('hex').slice(0, 16)).toBe('7a9b94afe7990c05');
  });

  it('devolve o alvo do jogo, e a amostra não monta nada: só desenha', () => {
    const g = gpuFalsa(1), c = new CargaFixa(() => g.renderer);
    c.preparar();
    const pecas = (c as unknown as { pecas: object }).pecas, antes = g.desenhos();
    expect(c.amostra()).toBeCloseTo(2, 6);
    expect(c.amostra()).toBeCloseTo(2, 6);
    expect(g.desenhos() - antes).toBe(2 * (1 + 1 + RAJADA));
    expect((c as unknown as { pecas: object }).pecas).toBe(pecas);
    expect(g.alvo()).toBe('tela');
  });

  it('cada desenho lê o anterior, no outro alvo: nenhum pode ser pulado', () => {
    const g = gpuFalsa(1), c = new CargaFixa(() => g.renderer);
    c.preparar();
    const { material, alvos } = (c as unknown as { pecas: { material: THREE.RawShaderMaterial; alvos: THREE.WebGLRenderTarget[] } }).pecas, vistos: unknown[] = [];
    g.renderer.render = () => { vistos.push(g.alvo()); expect(material.uniforms.tAnterior.value).toBe(alvos.find((a) => a !== g.alvo())!.texture); };
    c.amostra();
    for (let i = 1; i < vistos.length; i++) expect(vistos[i]).not.toBe(vistos[i - 1]);
  });

  it('sem amostra que preste não há relógio', () => {
    expect(cargaDe([])).toBeNull();
    expect(cargaDe([0, 0, 0, 0])).toBeNull();
    expect(cargaDe([0, 0, 2, 4])).toBe(3);
    // A que não mediu leva o par inteiro: metade de 4 seria um relógio que não existe.
    expect(cargaDe([4, 4, 4, 4, 0, 4, 0, 4])).toBe(4);
    expect(cargaDe([0, 4])).toBeNull();
    expect(cargaDe([4, 4, 6, 6])).toBe(5);
    expect(cargaPlena([null, undefined, 3, 2])).toBe(2);
    // Uma medida ruim sozinha não vira a régua da rodada.
    expect(cargaPlena([4.1, 1, 8, 4])).toBe(4);
    expect(noRelogio({ potencial: potencialDe([5], [20])!, carga_ms: null }, 2)).toEqual({ relogio: null, relogio_cheio: null, corrigido: null, gpu_em_cargas: null });
    expect(cargaPlena([null])).toBeNull();
    expect(relogioDe(null, 2)).toBeNull();
    expect(noRelogioPleno(potencialDe([5], [])!, 0.5)).toBeNull();
  });
});

describe('o relógio simulado', () => {
  const plena = 2;
  it('mesma cena, relógio metade: o cru cai pela metade, o corrigido é igual', () => {
    const cheio = estacao(1, 12), metade = estacao(0.5, 12), a = noRelogio(cheio, plena), b = noRelogio(metade, plena);
    expect([cheio.potencial.gpu_ms, metade.potencial.gpu_ms]).toEqual([12, 24]);
    expect([a.relogio, b.relogio]).toEqual([1, 0.5]);
    expect(b.corrigido).toEqual(a.corrigido);
    expect(a.corrigido!.fps).toBeCloseTo(cheio.potencial.fps, 1);
    // Entre duas rodadas, sem saber o pleno de nenhuma.
    expect(b.gpu_em_cargas).toBe(a.gpu_em_cargas);
  });

  it('uma só medida no relógio alto: todas na mesma régua, e ela não parece mais leve', () => {
    const cargas = [2, 3.4, 3.4, 3.4], rodada = cargaPlena(cargas);
    const fps = [estacao(1, 20), estacao(2 / 3.4, 20)].map((e) => noRelogio(e, rodada));
    expect(fps[0].relogio).toBeCloseTo(1.7, 2);
    expect(fps[0].corrigido!.fps).toBeCloseTo(fps[1].corrigido!.fps, 0);
  });

  it('cena duas vezes mais cara no mesmo relógio não se confunde com relógio baixo', () => {
    expect(noRelogio(estacao(0.5, 24), plena).corrigido!.fps).toBeCloseTo(1000 / 24, 0);
  });

  it('a CPU não se corrige: ela é o piso', () => {
    expect(noRelogio(estacao(0.5, 12, 20), plena).corrigido!.fps).toBe(50);
  });

  it('a trava da tela segue: o corrigido nunca fica abaixo do que ela mostrou, nem passa dela onde caiu sem explicação', () => {
    const segurou = potencialDe([5], [40], { media_ms: 16.6, p95_ms: 16.8 })!, caiu = potencialDe([5], [10], { media_ms: 30, p95_ms: 40 })!;
    expect(noRelogioPleno(segurou, 0.8)!.fps).toBe(60.2);
    expect(noRelogioPleno(caiu, 0.5)).toMatchObject({ fps: 60, medido_fps: 200 });
  });

  it('TESTE DE GPU: o relógio dobra no meio, e o custo das partes sai o mesmo do relógio pleno', () => {
    // Quadro de 20 ms no pleno, água 8: começou a meio relógio e acabou no pleno.
    const agua = { id: 'agua', rotulo: 'água', dif_ms: 16, pct: 40, faixa_ms: [15, 17] as [number, number] };
    const ref = referenciaPlena([{ ms: 40 }, { ms: 28 }, { ms: 20 }], { inicio: 4, fim: 2 }, plena);
    expect(ref).toBe(20);
    expect(maisCaras([{ estacao: 'a', ref_plena_ms: ref, etapas: [agua] }])[0]).toMatchObject({ ms: 8, cru_ms: 16, pct: 40 });
    // A estação lenta não passa à frente da que pesa mais de verdade.
    const outra = { ...agua, dif_ms: 10, pct: 50 };
    expect(maisCaras([{ estacao: 'lenta', ref_plena_ms: 20, etapas: [agua] }, { estacao: 'cara', ref_plena_ms: 20, etapas: [outra] }])[0].estacao).toBe('cara');
    // Uma estação sem carga: todas no medido, que as duas réguas não se comparam.
    expect(maisCaras([{ estacao: 'lenta', ref_plena_ms: 20, etapas: [agua] }, { estacao: 'sem', ref_plena_ms: null, etapas: [outra] }])[0]).toEqual({ id: 'agua', rotulo: 'água', ms: 16, pct: 40, estacao: 'lenta' });
    // Interrompido: só a ponta que mediu. Sem carga: como antes.
    expect(referenciaPlena([{ ms: 40 }], { inicio: 4, fim: null }, plena)).toBe(20);
    expect(referenciaPlena([{ ms: 40 }], undefined, plena)).toBeNull();
    expect(maisCaras([{ estacao: 'a', ref_plena_ms: null, etapas: [agua] }])[0]).toEqual({ id: 'agua', rotulo: 'água', ms: 16, pct: 40, estacao: 'a' });
  });

  it('o calor: relógio mais baixo no começo não é aparelho quente, e a tela diz', () => {
    const [ini, fim] = [estacao(0.56, 20), estacao(1, 20)].map((e) => ({ ...e, ...noRelogio(e, plena) })), c = quedaPorCalor(ini, fim)!;
    expect(c.queda_pct).toBeLessThan(-70);
    expect(c.corrigido![0]).toBeCloseTo(c.corrigido![1], 0);
    const r = {
      estado: 'fim', motivo: null, roteiro: 'completo', duracao_s: 500, medidas: [], energia: null, corrida: null, calor: c, gpu: [{ estacao: 'x', aviso: null, estado: 'interrompido', motivo: 'a tela girou', resultado: { etapas: [] } }],
      mais_caras: [{ id: 'agua', rotulo: 'água', ms: 8, cru_ms: 16, pct: 40, estacao: 'x' }],
      do_pior_ao_melhor: [{ estacao: 'x', rotulo: 'X', fps: 25, fps_1pc: 20, aviso: null, cor: 'vermelho', ...ini, quadro: resumirMapa([39]) }],
    } as unknown as ResultadoMapa;
    const t = linhasDoResultado(r).flatMap((s) => [s.titulo, ...s.linhas]).join('\n');
    for (const parte of ['relógio da GPU a 56%: no pleno, 50 FPS (GPU 20,0 ms)', 'O QUE MAIS CUSTA (no relógio pleno da GPU)', 'água: 8,0 ms em X (medido: 16,0)', 'relógio da GPU: 56% → 100%; no pleno, 50 → 50 FPS', 'a diferença não é calor', 'teste parado no meio em X: a tela girou']) expect(t).toContain(parte);
  });
});
