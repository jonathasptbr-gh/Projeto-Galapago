import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import cfgJson from '../../dados/mapa_testes.json';
import { MapaTestes, type ContextoMapa, type ResultadoMapa } from '../src/mapa_testes_view';
import { linhasDoResultado } from '../src/resultado_mapa_testes';
import { CargaCpu, contaFixa } from '../src/sim/carga_cpu';
import { duracaoPrevista, montarRoteiro, validarConfig, type ConfigMapaTestes } from '../src/sim/mapa_testes';
import { potencialDe } from '../src/sim/potencial';
import { RITMOS } from '../src/sim/ritmo_quadros';
import { ContaVazao, NA_FILA, caudaFirme, compararComPossivel, duracaoDoPlano, resumirVazao, trechoNoArquivo, trechosQueValem, vazaoCompleta, type PlanoVazao, type TrechoVazao } from '../src/sim/vazao';
import { MotorVazao, type MedidaVazao } from '../src/vazao_motor';

const cfg = cfgJson as unknown as ConfigMapaTestes;
const PLANO: PlanoVazao = { acalmar_ms: 3000, trecho_ms: 5000, trecho_quadros: 30, total_ms: 60_000 };

/**
 * Um navegador de mentira: a CPU leva `cpu` ms por quadro, a GPU `gpu(t)`, um de cada vez, e cada mensagem 0,05 ms.
 * O que a GPU acabou só aparece na mensagem seguinte.
 */
function navegador(cpu: number, gpu: (t: number) => number, { engole = 0, semDesenho = false, some = Infinity } = {}) {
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
  const motor = new MotorVazao({ renderer: () => renderer, quadro: (t) => { tempos.push(t); agora += cpu; if (!semDesenho) info.render.frame++; }, cargaGpu: () => { agora += 20; return 2; }, cargaCpu });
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
    for (const [cpu, gpu, limita] of [[4, 10, 'GPU'], [9, 5, 'CPU'], [3, 25, 'GPU']] as const) {
      const n = navegador(cpu, () => gpu), m = n.rodar()!, r = resumirVazao(m.trechos)!;
      expect(n.fim()).toBeNull();
      expect(Math.abs(r.fps - 1000 / Math.max(cpu, gpu)) / r.fps, `${cpu}/${gpu}`).toBeLessThan(0.02);
      expect(r.limita).toBe(limita);
      expect(r.s).toBeGreaterThanOrEqual(60);
      expect(r.s).toBeLessThan(66);
      expect(Math.abs(r.fps_5pc - r.fps) / r.fps).toBeLessThan(0.03);
      // Nunca mais que a fila, e com ela em uso onde a GPU limita.
      expect(n.maisNaFila()).toBeLessThanOrEqual(NA_FILA);
      if (limita === 'GPU') expect(n.maisNaFila()).toBe(NA_FILA);
      expect(m.provados).toBe(m.enviados);
      expect(n.cercas.size).toBe(0);
      vi.restoreAllMocks();
    }
  });

  it('o calor: o começo e o fim dos 60 s saem separados, e a queda também', () => {
    const n = navegador(3, (t) => 10 + 5 * Math.min(1, t / 60_000)), r = resumirVazao(n.rodar()!.trechos)!;
    expect(r.fps_comeco).toBeGreaterThan(92);
    expect(r.fps_fim).toBeLessThan(70);
    expect(r.queda_pct).toBeCloseTo((100 * (r.fps_comeco - r.fps_fim)) / r.fps_comeco, 0);
    expect(r.fps).toBeGreaterThan(r.fps_fim);
    expect(r.fps).toBeLessThan(r.fps_comeco);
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
    expect(trechosQueValem(plano, firme)).toEqual({ trechos: firme.slice(-2), firmou: true });
    expect(resumirVazao(trechosQueValem(plano, firme).trechos)!.fps).toBe(78.5);
    // O FPS igual com a carga diferente não firma, nem a carga igual com o FPS diferente; sem a carga fixa, vale só o FPS.
    expect(caudaFirme(plano.firme!, [t(80, 15), t(80, 21)])).toBeNull();
    expect(caudaFirme(plano.firme!, [t(90, 21), t(80, 21)])).toBeNull();
    expect(caudaFirme(plano.firme!, [t(80, null), t(80, null)])).toHaveLength(2);
    expect(caudaFirme({ ...plano.firme!, fps: null }, [t(90, 21), t(80, 21)])).toHaveLength(2);
    // Quem só olha a carga (o aquecimento) não firma sem ela: uma leitura que falhou não é relógio parado.
    expect(caudaFirme({ ...plano.firme!, fps: null }, [t(80, 21), t(80, null)])).toBeNull();
    expect(caudaFirme(plano.firme!, [t(80, 14), t(80, null)])).toHaveLength(2);
    // O que se compara é o FPS, não a contagem: um trecho mais curto com o mesmo FPS firma; o trecho vazio não entra.
    expect(caudaFirme(plano.firme!, [t(80, 21), trecho(160, 2000, { carga_gpu_ms: 21 })])).toHaveLength(2);
    expect(caudaFirme(plano.firme!, [t(80, 21), t(80, 21), trecho(0, 0, { carga_gpu_ms: 21 })])).toEqual([t(80, 21), t(80, 21)]);
    // O trecho interrompido não entra na cauda.
    expect(caudaFirme(plano.firme!, [t(80, 21), t(80, 21, { inteiro: false })])).toBeNull();
    // No teto, sem firmar: acaba, valem os últimos, e o resultado diz que não firmou.
    const teto = [calmo, t(120, 10), t(110, 12), t(100, 14), t(90, 16), t(80, 18)];
    expect([vazaoCompleta(plano, teto.slice(0, 5)), vazaoCompleta(plano, teto)]).toEqual([false, true]);
    expect(trechosQueValem(plano, teto)).toEqual({ trechos: teto.slice(-2), firmou: false });
    // Sem `firme`, valem todos, e a medida acaba no total.
    const { firme: _, ...solto } = plano;
    expect([vazaoCompleta(solto, descendo), trechosQueValem(solto, descendo)]).toEqual([true, { trechos: descendo, firmou: null }]);
    expect([duracaoDoPlano(solto), duracaoDoPlano(plano), duracaoDoPlano({ ...plano, total_ms: 20000 })]).toEqual([8000, 2000 + 6000 + 9000 / 4, 17000]);
  });

  it('o pedaço de um teste interrompido não vira queda; sozinho, é o que há', () => {
    const pedaco = trecho(1, 20, { inteiro: false });
    expect(resumirVazao([trecho(500, 5000), pedaco])).toMatchObject({ fps: 100, fps_fim: 100, queda_pct: 0, quadros: 500 });
    expect(resumirVazao([pedaco])).toMatchObject({ fps: 50 });
  });

  it('a diferença é sobre o possível que o jogo mostra, e a medida incerta se diz', () => {
    const p = potencialDe([5], [10])!;
    expect(compararComPossivel(80, p)).toEqual({ real: 80, possivel: 100, dif_pct: -20, incerto: false });
    expect(compararComPossivel(80, potencialDe([5], []))).toMatchObject({ incerto: true });
    expect(compararComPossivel(undefined, p)).toBeNull();
  });

  it('a tela diz o real, os piores, o começo, o fim e a diferença; e avisa quando a GPU contou menos', () => {
    const real = resumirVazao([trecho(400, 5000), trecho(350, 5000), trecho(300, 5000), trecho(300, 5000)])!, p = potencialDe([5], [10])!;
    const lugar = { rotulo: 'MATA', aviso: null, real, comparado: compararComPossivel(real.fps, p), comparado_fim: null, provados: 10, enviados_na_prova: 10 };
    const de = (l: object): string => JSON.stringify(linhasDoResultado({ energia: null, fps_real: { lugares: [l], aparelho: { carga_gpu_ms: 3, carga_cpu_ms: 1.2 } } } as unknown as ResultadoMapa));
    expect(de(lugar)).toMatch(/"destaque":"68 FPS reais".*5% piores quadros: 60 FPS.*FPS possível: 100.*o real ficou 33% abaixo.*no começo 75, no fim dos 20 s 60.*caiu 20%/);
    // Com o possível nas duas pontas, cada real fica ao lado do seu.
    expect(de({ ...lugar, comparado: compararComPossivel(real.fps_comeco, p), comparado_fim: compararComPossivel(real.fps_fim, p) })).toMatch(/no começo: real 75, possível 100.*25% abaixo.*no fim dos 20 s: real 60, possível 100.*40% abaixo/);
    // Interrompido logo no começo: o número grande não sai sem o aviso.
    expect(de({ ...lugar, real: resumirVazao([trecho(10, 200)]) })).toContain('⚠ mediu só 0,2 s');
    expect(de(lugar)).not.toContain('⚠');
    expect(de({ ...lugar, provados: 9 })).toContain('a GPU contou 9 de 10');
    expect(de({ ...lugar, real: null })).toContain('parou antes de medir');
  });
});

describe('DS34: o roteiro', () => {
  it('três lugares: a mais pesada com 60 s e o possível nas duas pontas, a montanha e a leve; cerca de 4 min', () => {
    const r = montarRoteiro(cfg, 'real').map((p) => `${p.tipo}:${p.tipo === 'corrida' ? '' : p.estacao.id}${p.tipo === 'vazao' ? `:${p.plano.total_ms / 1000}` : ''}`);
    expect(r).toEqual(['estacao:outono', 'vazao:outono:60', 'estacao:outono', 'estacao:alto', 'vazao:alto:60', 'estacao:campo', 'vazao:campo:20']);
    expect(montarRoteiro(cfg, 'real')[2]).toMatchObject({ repete: true });
    expect(duracaoPrevista(cfg, 'real')).toBeGreaterThan(190);
    expect(duracaoPrevista(cfg, 'real')).toBeLessThan(240);
    // Sem a CPU do desenho, que é só do mapa: 3 chegadas, 7 passos de 2 s e o descanso, 4 possíveis e a vazão.
    expect(duracaoPrevista(cfg, 'real')).toBeCloseTo(3 * 6 + 7 * 2 + 2 + 4 * (1.5 + 4 + 3.4) + 3 * 3 + 140, 6);
    const torto = structuredClone(cfg);
    torto.versoes.real.vazao!.estacoes[0].estacao = 'campo';
    expect(validarConfig(torto)).toEqual(['real: vazão']);
  });
});

describe('DS34: soltar o jogo da tela', () => {
  it('só depois de a cena se acalmar no ritmo da tela, e uma vez só', () => {
    const no = (): Record<string, unknown> => ({ style: {}, append: () => {}, appendChild: () => {}, addEventListener: () => {} });
    vi.stubGlobal('document', { createElement: no, body: no(), addEventListener: () => {}, visibilityState: 'visible' });
    vi.stubGlobal('navigator', {});
    const comecar = vi.fn(), nada = (): void => {};
    const ctx = {
      pronto: () => true, janelaPronta: () => true, programasProntos: () => true, porEm: nada, momento: nada, manter: nada, sombraInteira: nada,
      custo: () => ({ chamadas: 1, triangulos: 1 }), cpu: { zerar: nada }, testeGpu: {}, vazao: { comecar }, ritmo: () => RITMOS[60],
    } as unknown as ContextoMapa;
    const mapa = new MapaTestes(ctx, 'real', cfg);
    (mapa as unknown as { entrar(i: number, t: number): void }).entrar(1, 0);
    let soltou = 0;
    for (let t = 0; t < 4000; t += 16) {
      mapa.quadro(t, 16);
      if (comecar.mock.calls.length) soltou ||= t;
    }
    expect(soltou).toBeGreaterThanOrEqual(2000);
    expect(soltou).toBeLessThan(2100);
    expect(comecar).toHaveBeenCalledTimes(1);
    expect(comecar.mock.calls[0][0]).toEqual({ acalmar_ms: 3000, trecho_ms: 5000, trecho_quadros: 30, total_ms: 60_000 });
  });

  it('a hora da cena fica presa no roteiro que mede quente, e solta no FPS REAL', () => {
    const no = (): Record<string, unknown> => ({ style: {}, append: () => {}, appendChild: () => {}, addEventListener: () => {} });
    vi.stubGlobal('document', { createElement: no, body: no(), addEventListener: () => {}, visibilityState: 'visible' });
    vi.stubGlobal('navigator', {});
    const manter = vi.fn(), nada = (): void => {};
    const ctx = {
      pronto: () => true, janelaPronta: () => true, programasProntos: () => true, porEm: nada, momento: nada, manter, sombraInteira: nada,
      custo: () => ({ chamadas: 1, triangulos: 1 }), cpu: { zerar: nada }, testeGpu: {}, vazao: { comecar: nada }, ritmo: () => RITMOS[60],
    } as unknown as ContextoMapa;
    // No estresse, o passo 1 é a vazão fria da primeira estação; o 14, o aquecimento; o 15, a primeira visita quente.
    const presas = ([['real', 1], ['estresse', 1], ['estresse', 14], ['estresse', 15]] as const).map(([versao, i]) => {
      const mapa = new MapaTestes(ctx, versao, cfg), passos = montarRoteiro(cfg, versao);
      manter.mockClear();
      (mapa as unknown as { entrar(i: number, t: number): void }).entrar(i, 0);
      for (let t = 0; t < 200; t += 16) mapa.quadro(t, 16);
      expect(manter.mock.calls.length).toBeGreaterThan(0);
      for (const [cena] of manter.mock.calls) expect(cena).toBe((passos[i] as { estacao: { cena: unknown } }).estacao.cena);
      return [...new Set(manter.mock.calls.map((c) => c[1] as boolean))];
    });
    expect(presas).toEqual([[false], [true], [true], [true]]);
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
