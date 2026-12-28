import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import cfgJson from '../../dados/mapa_testes.json';
import { MapaTestes, type ContextoMapa } from '../src/mapa_testes_view';
import { CargaCpu, contaFixa } from '../src/sim/carga_cpu';
import { montarRoteiro, type ConfigMapaTestes, type PassoMapa } from '../src/sim/mapa_testes';
import { RITMOS } from '../src/sim/ritmo_quadros';
import { ContaVazao, NA_FILA, caudaFirme, degrauDe, duracaoDoPlano, resumirVazao, trechoNoArquivo, trechosQueValem, vazaoCompleta, type PlanoVazao, type TrechoVazao } from '../src/sim/vazao';
import { MotorVazao, type MedidaVazao } from '../src/vazao_motor';

const cfg = cfgJson as unknown as ConfigMapaTestes;
const PLANO: PlanoVazao = { acalmar_ms: 3000, trecho_ms: 5000, trecho_quadros: 30, total_ms: 60_000, firme: { trechos: 2, fps: null, carga: 0.05, max_ms: 60_000 } };

/**
 * Um navegador de mentira: a CPU leva `cpu` ms por quadro, a GPU `gpu(t)`, um de cada vez, e cada mensagem 0,05 ms.
 * O que a GPU acabou só aparece na mensagem seguinte.
 */
function navegador(cpu: number, gpu: (t: number) => number, { engole = 0, semDesenho = false, some = Infinity, carga = (_: number): number => 2 } = {}) {
  let agora = 0, livre = 0, contados = 0, enviados = 0, maisNaFila = 0, alvo: unknown = null;
  const mensagens: (() => void)[] = [], cercas = new Set<{ pronta: number }>(), info = { render: { frame: 0 } };
  vi.spyOn(performance, 'now').mockImplementation(() => agora);
  vi.stubGlobal('MessageChannel', class {
    port1: { onmessage: (() => void) | null } = { onmessage: null };
    port2 = { postMessage: () => { mensagens.push(() => this.port1.onmessage?.()); } };
  });
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1, WAIT_FAILED: 2, TIMEOUT_EXPIRED: 3, CONDITION_SATISFIED: 4,
    fenceSync: () => {
      livre = Math.max(livre, agora) + gpu(agora);
      const c = { pronta: enviados > some ? Infinity : livre };
      cercas.add(c);
      maisNaFila = Math.max(maisNaFila, [...cercas].filter((x) => x.pronta > agora).length);
      return c;
    },
    clientWaitSync: (c: { pronta: number }) => (c.pronta <= agora ? 4 : 3), deleteSync: (c: { pronta: number }) => cercas.delete(c),
    isContextLost: () => false, flush: () => {}, readPixels: (...a: unknown[]) => { (a[6] as Uint32Array)[0] = contados; },
  };
  const renderer = {
    info, getContext: () => gl, getRenderTarget: () => alvo, setRenderTarget: (x: unknown) => { alvo = x; }, copyFramebufferToTexture: () => {}, initRenderTarget: () => {},
    getDrawingBufferSize: (v: THREE.Vector2) => v.set(720, 1280),
    // O contador da GPU soma um por quadro, menos nos que o aparelho engolir.
    render: () => { info.render.frame++; if (++enviados > engole) contados++; },
  } as unknown as THREE.WebGLRenderer;
  const tempos: number[] = [], cargaCpu = { amostra: () => { agora += 5; return 1.5; } } as unknown as CargaCpu;
  const motor = new MotorVazao({ renderer: () => renderer, quadro: (t) => { tempos.push(t); agora += cpu; if (!semDesenho) info.render.frame++; }, cargaGpu: () => { agora += 20; return carga(agora); }, cargaCpu });
  let fim: unknown = 'corre';
  const rodar = (plano = PLANO, ate = Infinity): MedidaVazao | null => {
    motor.comecar(plano, (e) => { fim = e; });
    while (mensagens.length && agora < ate) { agora += 0.05; mensagens.shift()!(); }
    return motor.parar();
  };
  return { motor, rodar, tempos, fim: () => fim, cercas, agora: () => agora, maisNaFila: () => maisNaFila, mensagens };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('DS34: o jogo sem esperar a tela', () => {
  it('a vazão é a do lado que demora mais, CPU ou GPU, com as duas trabalhando juntas', () => {
    for (const [cpu, gpu] of [[4, 10], [9, 5], [3, 25]] as const) {
      const n = navegador(cpu, () => gpu), m = n.rodar()!, r = resumirVazao(m.trechos)!;
      expect(n.fim()).toBeNull();
      expect(Math.abs(r.fps - 1000 / Math.max(cpu, gpu)) / r.fps, `${cpu}/${gpu}`).toBeLessThan(0.02);
      expect(r.cpu_ms).toBeCloseTo(cpu, 1);
      // A GPU que espera a CPU não faz a CPU esperar por ela.
      expect(r.espera_gpu_pct > 10).toBe(gpu > cpu);
      expect(r.s).toBeGreaterThanOrEqual(60);
      expect(r.s).toBeLessThan(66);
      expect(Math.abs(r.fps_5pc - r.fps) / r.fps).toBeLessThan(0.03);
      // Nunca mais que a fila, e com ela em uso onde a GPU limita.
      expect(n.maisNaFila()).toBeLessThanOrEqual(NA_FILA);
      if (gpu > cpu) expect(n.maisNaFila()).toBe(NA_FILA);
      expect(m.provados).toBe(m.enviados);
      expect(n.cercas.size).toBe(0);
      vi.restoreAllMocks();
    }
  });

  it('a GPU noutro relógio: a medida segue até ela voltar ao do aquecimento, e só o fim conta', () => {
    const gpu = (t: number): number => (t < 9000 ? 8 : 12), n = navegador(3, gpu, { carga: (t) => gpu(t) * 2 });
    const plano: PlanoVazao = { ...PLANO, acalmar_ms: 1500, trecho_ms: 3000, total_ms: 6000, firme: { trechos: 2, fps: 0.04, carga: 0.05, max_ms: 20_000, degrau: { carga_ms: 24, folga: 0.08 } } };
    const { trechos } = n.rodar(plano)!, { trechos: valem, ...diz } = trechosQueValem(plano, trechos);
    expect(diz).toEqual({ firmou: true, no_degrau: true });
    expect(resumirVazao(valem)!.fps).toBeCloseTo(1000 / 12, 0);
    expect(trechos.at(-1)!.t_s).toBeGreaterThan(14);
    expect(trechos.at(-1)!.t_s).toBeLessThan(20);
  });

  it('o relógio do jogo anda com o tempo real, e o primeiro trecho não entra na conta', () => {
    const n = navegador(4, () => 10), m = n.rodar()!;
    expect(n.tempos.at(-1)! - n.tempos[0]).toBeGreaterThan(63_000);
    expect(n.tempos.every((t, i) => !i || t > n.tempos[i - 1])).toBe(true);
    expect(m.trechos.map((t) => t.acalmando)).toEqual([true, ...Array(m.trechos.length - 1).fill(false)]);
    expect(resumirVazao(m.trechos)!.quadros).toBe(m.enviados - m.trechos[0].quadros);
    // Só o primeiro é curto: acalma por 3 s, e os outros medem 5 s cada.
    expect(m.trechos[0].ms).toBeLessThan(3100);
    for (const t of m.trechos.slice(1)) expect(Math.abs(t.ms - 5000)).toBeLessThan(60);
    expect(resumirVazao(m.trechos.slice(0, 1))).toBeNull();
  });

  it('o quadro que a GPU não contou aparece no resultado', () => {
    const m = navegador(4, () => 10, { engole: 3 }).rodar()!;
    expect(m.enviados_na_prova - m.provados).toBe(3);
  });

  it('cancelar no meio: só o que a GPU terminou conta, nada fica rodando, e a tela volta a mandar', () => {
    const n = navegador(4, () => 10);
    expect(n.motor.segura(0)).toBe(false);
    const m = n.rodar(PLANO, 10_000)!;
    expect(m.trechos.reduce((s, t) => s + t.quadros, 0)).toBeLessThan(m.enviados);
    expect(m.trechos.map((t) => t.inteiro)).toEqual([true, true, false]);
    expect(m.trechos.at(-1)).toMatchObject({ carga_gpu_ms: null, carga_cpu_ms: null });
    expect(n.cercas.size).toBe(0);
    const quadros = n.tempos.length;
    while (n.mensagens.length) n.mensagens.shift()!();
    expect(n.tempos).toHaveLength(quadros);
    // O carimbo da tela anterior ao último quadro faria o relógio do jogo andar para trás.
    expect(n.motor.segura(n.tempos.at(-1)! - 1)).toBe(true);
    expect(n.motor.segura(n.agora())).toBe(false);
  });

  it('a GPU que não responde e o jogo que não desenha param o teste com o motivo', () => {
    const muda = navegador(4, () => 10, { some: 100 });
    muda.rodar();
    expect(String(muda.fim())).toContain('não respondeu');
    vi.restoreAllMocks();
    const parado = navegador(4, () => 10, { semDesenho: true }), m = parado.rodar()!;
    expect(String(parado.fim())).toContain('não está desenhando');
    expect(m.trechos).toEqual([]);
  });

  it('a conta recusa quadro terminado que não foi enviado', () => {
    expect(() => new ContaVazao().terminou(1)).toThrow();
    expect(new ContaVazao().fechar()).toBeNull();
  });
});

describe('DS34: o resultado', () => {
  const trecho = (quadros: number, ms: number, x: Partial<TrechoVazao> = {}): TrechoVazao =>
    ({ acalmando: false, inteiro: true, t_s: 5, quadros, ms, intervalos: Array(quadros).fill(ms / quadros) as number[], cpu: [4, 4], espera_ms: 0, carga_gpu_ms: 4, carga_cpu_ms: 2, ...x });

  it('os 5% piores saem dos intervalos, e o arquivo leva o relógio e as cargas', () => {
    const r = resumirVazao([trecho(100, 1000, { intervalos: [...Array(94).fill(9), ...Array(6).fill(25)] as number[] }), trecho(1, 10, { intervalos: [] })])!;
    expect(r.fps_5pc).toBe(40);
    expect(trechoNoArquivo(trecho(100, 1000), 3)).toMatchObject({ fps: 100, relogio: 0.75, carga_gpu_ms: 4, carga_cpu_ms: 2 });
    expect(trechoNoArquivo(trecho(100, 1000, { carga_gpu_ms: null }), 3)).toMatchObject({ relogio: null });
  });

  it('a medida que espera firmar só acaba com os últimos trechos iguais no FPS e na carga da GPU, ou no teto', () => {
    const plano: PlanoVazao = { acalmar_ms: 2000, trecho_ms: 3000, trecho_quadros: 30, total_ms: 6000, firme: { trechos: 2, fps: 0.03, carga: 0.05, max_ms: 15000 } };
    const t = (fps: number, carga: number | null, x: Partial<TrechoVazao> = {}): TrechoVazao => trecho(fps * 3, 3000, { carga_gpu_ms: carga, ...x });
    const calmo = t(50, 9, { acalmando: true });
    // O relógio da GPU desceu um degrau no meio: o FPS cai, e a carga fixa sobe.
    const descendo = [calmo, t(120, 14), t(100, 21)], firme = [...descendo, t(79, 21.4), t(78, 21.3)];
    expect([vazaoCompleta(plano, [calmo, t(120, 14)]), vazaoCompleta(plano, descendo), vazaoCompleta(plano, firme.slice(0, 4)), vazaoCompleta(plano, firme)]).toEqual([false, false, false, true]);
    expect(trechosQueValem(plano, firme)).toEqual({ trechos: firme.slice(-2), firmou: true, no_degrau: true });
    expect(resumirVazao(trechosQueValem(plano, firme).trechos)!.fps).toBe(78.5);
    // O FPS igual com a carga diferente não firma, nem a carga igual com o FPS diferente; sem a carga fixa, vale só o FPS.
    expect(caudaFirme(plano.firme, [t(80, 15), t(80, 21)])).toBeNull();
    expect(caudaFirme(plano.firme, [t(90, 21), t(80, 21)])).toBeNull();
    expect(caudaFirme(plano.firme, [t(80, null), t(80, null)])).toHaveLength(2);
    expect(caudaFirme({ ...plano.firme, fps: null }, [t(90, 21), t(80, 21)])).toHaveLength(2);
    // Quem só olha a carga (o aquecimento) não firma sem ela: uma leitura que falhou não é relógio parado.
    expect(caudaFirme({ ...plano.firme, fps: null }, [t(80, 21), t(80, null)])).toBeNull();
    expect(caudaFirme(plano.firme, [t(80, 14), t(80, null)])).toHaveLength(2);
    // O que se compara é o FPS, não a contagem: um trecho mais curto com o mesmo FPS firma; o trecho vazio não entra.
    expect(caudaFirme(plano.firme, [t(80, 21), trecho(160, 2000, { carga_gpu_ms: 21 })])).toHaveLength(2);
    expect(caudaFirme(plano.firme, [t(80, 21), t(80, 21), trecho(0, 0, { carga_gpu_ms: 21 })])).toEqual([t(80, 21), t(80, 21)]);
    // O trecho interrompido não entra na cauda.
    expect(caudaFirme(plano.firme, [t(80, 21), t(80, 21, { inteiro: false })])).toBeNull();
    // No teto, sem firmar: acaba, valem os últimos, e o resultado diz que não firmou.
    const teto = [calmo, t(120, 10), t(110, 12), t(100, 14), t(90, 16), t(80, 18)];
    expect([vazaoCompleta(plano, teto.slice(0, 5)), vazaoCompleta(plano, teto)]).toEqual([false, true]);
    expect(trechosQueValem(plano, teto)).toEqual({ trechos: teto.slice(-2), firmou: false, no_degrau: true });
    // Do mínimo ao teto, um décimo do caminho.
    expect([duracaoDoPlano(plano), duracaoDoPlano({ ...plano, total_ms: 20000 })]).toEqual([2000 + 6000 + 900, 22000]);
  });

  it('a visita fora do relógio do aquecimento espera por ele até o teto, e diz se nem assim', () => {
    const plano: PlanoVazao = { acalmar_ms: 1500, trecho_ms: 3000, trecho_quadros: 30, total_ms: 6000, firme: { trechos: 2, fps: 0.04, carga: 0.05, max_ms: 20000, degrau: { carga_ms: 24.6, folga: 0.08 } } };
    const t = (fps: number, carga: number | null): TrechoVazao => trecho(fps * 3, 3000, { carga_gpu_ms: carga });
    // Firme, mas com a GPU mais rápida que no aquecimento: ainda não vale. Quando ela desce, valem os dois últimos.
    const alto = [t(100, 16.5), t(100, 16.4), t(99, 16.5)], desceu = [...alto, t(78, 24.3), t(77, 24.7)];
    expect([vazaoCompleta(plano, alto), vazaoCompleta(plano, desceu)]).toEqual([false, true]);
    expect(trechosQueValem(plano, desceu)).toEqual({ trechos: desceu.slice(-2), firmou: true, no_degrau: true });
    // Mais lenta que ele também não vale.
    expect(vazaoCompleta(plano, [t(60, 30), t(60, 30)])).toBe(false);
    const nunca = Array.from({ length: 7 }, () => t(100, 16.5));
    expect(vazaoCompleta(plano, nunca)).toBe(true);
    expect(trechosQueValem(plano, nunca)).toMatchObject({ firmou: false, no_degrau: false });
    // Sem a leitura da GPU não há o que comparar.
    expect(trechosQueValem(plano, [t(80, null), t(80, null)])).toMatchObject({ firmou: true, no_degrau: true });
    // O relógio do aquecimento é o dos trechos que valem dele, e não o da subida.
    const { degrau: _, ...solto } = plano.firme;
    expect(degrauDe({ ...plano, firme: solto }, [t(120, 15), t(80, 24.4), t(80, 24.8)])).toBeCloseTo(24.6, 6);
    expect(degrauDe({ ...plano, firme: solto }, [t(80, null), t(80, null)])).toBeNull();
    // Parou no teto entre dois degraus: o do último, e não a média, onde nenhuma visita a acharia.
    const entre = { ...plano, firme: { ...solto, trechos: 5, fps: null } };
    expect(degrauDe(entre, [10, 10, 14.9, 14.9, 14.9].map((c) => t(90, c)))).toBe(14.9);
    expect(degrauDe(entre, [t(90, 10), t(90, 14.9), t(90, null)])).toBe(14.9);
  });

  it('o pedaço de um teste interrompido não conta; sozinho, é o que há', () => {
    const pedaco = trecho(1, 20, { inteiro: false });
    expect(resumirVazao([trecho(500, 5000), pedaco])).toMatchObject({ fps: 100, quadros: 500 });
    expect(resumirVazao([pedaco])).toMatchObject({ fps: 50 });
  });
});

describe('DS34: soltar o jogo da tela', () => {
  /** O TESTE DE LIMITES num navegador de mentira, com o jogo sempre pronto. */
  function preparar(com: object) {
    const no = (): Record<string, unknown> => ({ style: {}, append: () => {}, appendChild: () => {}, addEventListener: () => {}, remove: () => {} });
    vi.stubGlobal('document', { createElement: no, body: no(), addEventListener: () => {}, visibilityState: 'visible' });
    vi.stubGlobal('navigator', {});
    const nada = (): void => {};
    const ctx = {
      pronto: () => true, janelaPronta: () => true, programasProntos: () => true, sombraMontada: () => true, porEm: nada, momento: nada, manter: nada, sombraInteira: nada, posicao: () => ({ x: 0, z: 0 }), cenaAgora: () => ({}),
      custo: () => ({ chamadas: 1, triangulos: 1 }), cpu: { zerar: nada, parar: nada }, testeGpu: {}, vazao: { comecar: nada }, ritmo: () => RITMOS[60], sombra: () => ({ passes: 0, refeitas: 0 }), dadosRegistro: () => ({}), registro: () => ({}), ...com,
    } as unknown as ContextoMapa;
    const mapa = new MapaTestes(ctx, 'limites', cfg);
    mapa.aoFim = nada;
    return { mapa, passos: montarRoteiro(cfg, 'limites') };
  }
  it('só depois de a cena se acalmar no ritmo da tela, e uma vez só', () => {
    const comecar = vi.fn(), { mapa, passos } = preparar({ vazao: { comecar } });
    (mapa as unknown as { entrar(i: number, t: number): void }).entrar(1, 0);
    let soltou = 0;
    for (let t = 0; t < 4000; t += 16) {
      mapa.quadro(t, 16);
      if (comecar.mock.calls.length) soltou ||= t;
    }
    expect(soltou).toBeGreaterThanOrEqual(1000);
    expect(soltou).toBeLessThan(1100);
    expect(comecar).toHaveBeenCalledTimes(1);
    expect(comecar.mock.calls[0][0]).toEqual((passos[1] as { plano: PlanoVazao }).plano);
  });

  it('solta só com os blocos da sombra montados, refazendo a sombra até lá, e com teto para o que nunca assenta', () => {
    const visitar = (montadaEm: number): { soltou: number; refeitas: number } => {
      let n = 0, soltou = -1, refeitas = 0;
      const { mapa } = preparar({ vazao: { comecar: () => { soltou = n; } }, sombraMontada: () => n >= montadaEm, sombraInteira: () => { if (soltou < 0) refeitas++; } });
      (mapa as unknown as { entrar(i: number, t: number): void }).entrar(1, 0);
      for (; n < 600; n++) mapa.quadro(n * 16, 16);
      return { soltou, refeitas };
    };
    const logo = visitar(0), tarde = visitar(150), nunca = visitar(Infinity);
    // Mesmo que diga montada: o primeiro passe é que põe os blocos na fila.
    expect(logo.refeitas).toBeGreaterThanOrEqual(2);
    expect(tarde.soltou).toBe(150);
    expect(tarde.refeitas).toBeGreaterThan(50);
    expect(nunca.soltou).toBeGreaterThan(logo.soltou + 200);
    expect(nunca.soltou).toBeLessThan(400);
    // Cada visita espera de novo: a montada do lugar de antes não vale no seguinte.
    let refeitas = 0;
    const { mapa } = preparar({ sombraInteira: () => { refeitas++; } }), porVisita = [1, 2].map((i) => {
      refeitas = 0;
      (mapa as unknown as { entrar(i: number, t: number): void }).entrar(i, 0);
      for (let t = 0; t < 4000; t += 16) mapa.quadro(t, 16);
      return refeitas;
    });
    expect(porVisita).toEqual([logo.refeitas, logo.refeitas]);
  });

  it('a hora da cena fica presa em toda visita', () => {
    const manter = vi.fn();
    for (const i of [0, 1, 14]) {
      const { mapa, passos } = preparar({ manter });
      manter.mockClear();
      (mapa as unknown as { entrar(i: number, t: number): void }).entrar(i, 0);
      for (let t = 0; t < 200; t += 16) mapa.quadro(t, 16);
      expect(manter.mock.calls.length).toBeGreaterThan(0);
      for (const [cena, segurar] of manter.mock.calls) expect([cena, segurar]).toEqual([(passos[i] as { estacao: { cena: unknown } }).estacao.cena, true]);
    }
  });

  it('o aquecimento diz o relógio, e cada visita depois dele o espera; o FPS das inteiras escolhe onde as etapas da GPU vão', () => {
    let carga = 24.6;
    const planos: PlanoVazao[] = [], trecho = (fps: number, x: Partial<TrechoVazao> = {}): TrechoVazao =>
      ({ acalmando: false, inteiro: true, t_s: 5, quadros: fps * 3, ms: 3000, intervalos: [], cpu: [], espera_ms: 0, carga_gpu_ms: carga, carga_cpu_ms: 1, ...x });
    let fps = 0, acaba: ((erro: unknown) => void) | null = null;
    const { mapa } = preparar({ vazao: { comecar: (p: PlanoVazao, fim: typeof acaba) => { planos.push(p); acaba = fim; }, parar: () => ({ trechos: [trecho(fps), trecho(fps)], enviados: 1, provados: 1, enviados_na_prova: 1, sem_desenho: 0, carga_antes_ms: { gpu: 20, cpu: 1 } }) } });
    const dentro = mapa as unknown as { entrar(i: number, t: number): void };
    const FPS: Record<string, number> = { 'e-sombra': 59, 'e-copas': 65, 'e-tudo': 58, 'e-montanha': 77, 'e-noite': 40, 'e-agua': 78, 'e-fogo': 88 };
    dentro.entrar(0, 0);
    for (let t = 0; mapa.roteiro[mapa.passoAtual].tipo === 'vazao'; t += 16) {
      mapa.quadro(t, 16);
      const p = mapa.roteiro[mapa.passoAtual];
      if (!acaba || p.tipo !== 'vazao') continue;
      fps = FPS[p.estacao.id];
      const f = acaba as (erro: unknown) => void;
      acaba = null;
      f(null);
      // O relógio só se aprende no aquecimento: a visita noutro não muda o que se espera.
      carga = 15;
    }
    expect(planos).toHaveLength(15);
    expect(planos[0].firme.degrau).toBeUndefined();
    for (const p of planos.slice(1)) expect(p.firme.degrau).toEqual({ carga_ms: 24.6, folga: cfg.versoes.limites.limites!.firme.degrau_pct! / 100 });
    // As três de menos FPS, com a que tem fogo no fim.
    expect(mapa.roteiro.flatMap((p) => (p.tipo === 'gpu' ? [p.estacao.id] : []))).toEqual(['e-noite', 'e-sombra', 'e-tudo']);
    mapa.terminar('cancelado');
  });

  it('o arquivo: cada visita pela cauda, a interrompida fora da conta, a sombra das visitas no que pesa, e a cancelada até onde foi', async () => {
    vi.stubGlobal('sessionStorage', { getItem: () => JSON.stringify({ volta: 'x', versao: 'limites', economia: true }), setItem: () => {}, removeItem: () => {} });
    const t = (fps: number, carga_gpu_ms: number, x: Partial<TrechoVazao> = {}): TrechoVazao =>
      ({ acalmando: false, inteiro: true, t_s: 5, quadros: fps * 3, ms: 3000, intervalos: [], cpu: [], espera_ms: 0, carga_gpu_ms, carga_cpu_ms: 1, ...x });
    const firme = (fps: number, carga: number, x: Partial<TrechoVazao> = {}): TrechoVazao[] => Array.from({ length: 5 }, () => t(fps, carga, x));
    let trechos: TrechoVazao[] = [], acaba: ((erro: unknown) => void) | null = null, sombra = { passes: 0, refeitas: 0 };
    const { mapa } = preparar({
      sombra: () => ({ ...sombra }), testeGpu: { paraRegistro: () => ({ resultado: { etapas: [{ id: 'sombra', rotulo: 'sombra', dif_ms: 8, pct: 16, faixa_ms: [7, 9] }] } }) },
      vazao: { comecar: (_: PlanoVazao, fim: typeof acaba) => { acaba = fim; }, parar: () => ({ trechos, enviados: 1, provados: 1, enviados_na_prova: 1, sem_desenho: 0, carga_antes_ms: { gpu: 30, cpu: 1 } }) },
    });
    const dentro = mapa as unknown as { entrar(i: number, t: number): void; guardarEtapas(p: PassoMapa): void };
    dentro.entrar(0, 0);
    let agora = 0;
    const ate = (pronto: () => boolean): void => { for (; !pronto(); agora += 16) mapa.quadro(agora, 16); };
    while (mapa.roteiro[mapa.passoAtual].tipo === 'vazao') {
      const p = mapa.roteiro[mapa.passoAtual] as Extract<PassoMapa, { tipo: 'vazao' }>;
      ate(() => acaba !== null);
      // Dois quadros com o jogo solto; no aquecimento a sombra se refaz sempre, e nas visitas em 4 de cada 10 passes.
      for (let k = 0; k < 2; k++) {
        mapa.quadro(agora += 16, 16);
        sombra = { passes: sombra.passes + 10, refeitas: sombra.refeitas + (p.rodada === null ? 10 : 4) };
      }
      trechos = p.rodada === null ? firme(90, 24.6) : p.estacao.id === 'e-agua' ? firme(120, 16) : p.estacao.id === 'e-fogo' && p.rodada === 1 ? [...firme(70, 24.6), t(1, 24.6, { inteiro: false })] : [t(120, 16), ...firme(60, 24.6)];
      const f = acaba!;
      acaba = null;
      (f as (erro: unknown) => void)(null);
    }
    dentro.guardarEtapas(mapa.roteiro[mapa.passoAtual]);
    const r = mapa.resultado('cancelado').mapa_testes as unknown as { energia: object; resumo: { rodadas: number[]; estacoes: { estacao: string; fps: number }[] }; visitas: { estacao: string; rodada: number | null; real: { fps: number }; firmou: boolean; no_degrau: boolean; sombra_refeita: number }[]; gpu: { sombra_refeita: number; pesa: { ms: number }[] }[]; aparelho: object };
    expect(r.energia).toMatchObject({ economia: 'ligada' });
    expect(r.resumo.rodadas).toEqual([0]);
    const visita = (id: string, rodada: number | null) => r.visitas.find((v) => v.estacao === id && v.rodada === rodada)!;
    // Os primeiros trechos, com a GPU ainda noutro degrau, não entram.
    expect(visita('e-sombra', 0)).toMatchObject({ real: { fps: 60 }, firmou: true, no_degrau: true, sombra_refeita: 0.4 });
    expect(visita('e-agua', 0)).toMatchObject({ firmou: false, no_degrau: false });
    expect(visita('e-copas', null).sombra_refeita).toBe(1);
    expect(r.gpu[0]).toMatchObject({ sombra_refeita: 0.4, pesa: [{ ms: 3.2 }] });
    // O relógio pleno é o melhor que as visitas viram, não só o das pontas.
    expect(r.aparelho).toMatchObject({ carga_gpu_ms: 16 });
    // Cancelada no meio de uma visita, ela fica até onde foi.
    const antes = r.visitas.length;
    dentro.entrar(1, agora);
    ate(() => acaba !== null);
    mapa.quadro(agora + 16, 16);
    const fim = new Promise<{ mapa_testes: { visitas?: unknown } }>((pronto) => { mapa.aoFim = pronto as never; });
    mapa.terminar('cancelado');
    expect((await fim).mapa_testes.visitas).toHaveLength(antes + 1);
  });

  it('o LIMITE DE QUADROS do jogador vale no GERAL e não no de LIMITES, e o jogo o solta', () => {
    const { mapa } = preparar({});
    expect(mapa.ignoraLimite).toBe(true);
    expect(new MapaTestes((mapa as unknown as { ctx: ContextoMapa }).ctx, 'geral', cfg).ignoraLimite).toBe(false);
  });
});

describe('DS34: a carga fixa da CPU', () => {
  it('é a mesma conta em toda versão e toda máquina: mudar um número dela pede outra soma aqui', () => {
    expect(contaFixa()).toBe(contaFixa());
    expect(contaFixa()).toBe(334.509574218797);
  });

  it('a amostra é o menor de três tempos, sempre do mesmo começo', () => {
    const t = [0, 7, 10, 14, 20, 29];
    let k = 0;
    const c = new CargaCpu(() => (k < 80 ? k++ : t[k++ - 80]));
    expect(c.amostra()).toBe(4);
  });
});
