import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import cfgJson from '../../dados/mapa_testes.json';
import { CargaFixa } from '../src/carga_gpu';
import { MapaTestes, pontasCheias, type ContextoMapa, type ResultadoMapa } from '../src/mapa_testes_view';
import { linhasDoResultado } from '../src/resultado_mapa_testes';
import { FORA_DO_JOGO, Perdidos, RAJADAS_GPU, RAJADAS_GPU_MAX, noRelogio, type ConfigMapaTestes } from '../src/sim/mapa_testes';
import { RITMOS } from '../src/sim/ritmo_quadros';
import { AquecedorGpu, RAJADA, RELOGIO_CHEIO, custoDaRajada, escolherRajadas, potencialDe, type RajadaComCarga } from '../src/sim/potencial';

/** O quadro da estação e um desenho da carga fixa no relógio pleno (ms). */
const QUADRO = 9, CARGA = 8, TELA = 1000 / 60;

/**
 * Uma GPU com regulador: ocupada, o relógio sobe ao teto; folgada, desce a 0,4. O tempo só anda na espera pela
 * GPU, na CPU do jogo e na tela.
 */
class Aparelho {
  agora = 0;
  relogio = 0.4;
  fila = 0;
  alvo: unknown = 'tela';
  constructor(public teto = 1) {}
  private ate(ms: number, ocupada: boolean): void {
    this.agora += ms;
    this.relogio += ((ocupada ? this.teto : 0.4) - this.relogio) * (1 - Math.exp(-ms / (ocupada ? 250 : 60)));
  }
  /** Passa `ms` de parede, com a GPU comendo a fila. */
  passar(ms: number): void {
    for (let falta = ms; falta > 1e-9;) {
      const d = Math.min(1, falta), feito = Math.min(this.fila, d * this.relogio);
      this.ate(d, this.fila > 0);
      this.fila -= feito;
      falta -= d;
    }
  }
  ler(): void {
    while (this.fila > 1e-9) this.passar(Math.min(1, this.fila / this.relogio));
    this.passar(0.2);
  }
  readonly renderer = {
    getRenderTarget: () => this.alvo, setRenderTarget: (a: unknown) => { this.alvo = a; }, render: () => { this.fila += CARGA; },
    getContext: () => ({ readPixels: () => this.ler(), flush: () => {} }),
  } as unknown as THREE.WebGLRenderer;
}

const real = cfgJson as unknown as ConfigMapaTestes;
/** Duas estações e um TESTE DE GPU, com os tempos do completo. */
const cfg: ConfigMapaTestes = { ...real, versoes: { ...real.versoes, completo: { ...real.versoes.completo, estacoes: ['outono', 'alto'], corrida: false, gpu: [{ estacao: 'alto', etapas: ['agua'] }] } } };

/** Roda o mapa no aparelho de mentira; \`travas\`: quadros de jogo (contados na estação) que levam 30 ms de CPU; `atrasar`: entre a hora marcada de um quadro e o começo dele. */
async function rodar(a: Aparelho, travas: number[] = [], aCadaQuadro: (m: MapaTestes) => void = () => {}, com: { cfg?: ConfigMapaTestes; ctx?: Partial<ContextoMapa>; atrasar?: (a: Aparelho) => void } = {}) {
  const no = (): Record<string, unknown> => ({ style: {}, append: () => {}, appendChild: () => {}, addEventListener: () => {}, remove: () => {} });
  vi.stubGlobal('document', { createElement: no, body: no(), addEventListener: () => {}, visibilityState: 'visible' });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('fetch', async () => { throw new Error('sem rede'); });
  vi.spyOn(performance, 'now').mockImplementation(() => a.agora);
  const carga = new CargaFixa(() => a.renderer), usos: { metodo: string; i: number; passo: string; medindo: boolean; amostrando: boolean; marcando: boolean }[] = [];
  let mapa: MapaTestes | null = null, onde = { x: 0, z: 0 }, trabalho = 4, medidos = 0, marcando = false;
  const marcas: string[] = [];
  const dentro = () => mapa as unknown as { fase: { fase: string } | null; amostras: unknown[] | null };
  for (const metodo of ['bloco', 'encher', 'relance'] as const) {
    const f = carga[metodo].bind(carga) as () => number | null;
    vi.spyOn(carga, metodo).mockImplementation((() => { usos.push({ metodo, i: mapa!.passoAtual, passo: mapa!.roteiro[mapa!.passoAtual].tipo, medindo: dentro().fase?.fase === 'medir', amostrando: dentro().amostras !== null, marcando }); return f(); }) as never);
  }
  const amostra = { ligada: false, vez: 0, ms: 0, um: 0, carga: 0, comSombra: false };
  const inicioDoTeste: number[] = [], preparos: number[] = [], rajadas = [0, 0, 0, 0];
  const ctx = {
    pronto: () => true, janelaPronta: () => true, programasProntos: () => true, posicao: () => onde,
    porEm: (x: number, z: number) => { onde = { x, z }; }, momento: () => {}, manter: () => {}, cenaAgora: () => ({}), montagem: () => ({ faltam_chunks: 2, preparo: 'dados' }),
    custo: () => ({ chamadas: 999, triangulos: 1e6 }), trabalho: () => ({ trabalho_ms: trabalho, maior: 'vida', maior_ms: trabalho }), fases: () => ({ vida: trabalho }), renderMs: () => 1,
    cpu: { quadro: () => false, zerar: () => { marcas.push('zerar'); marcando = false; }, parar: () => { marcas.push('parar'); marcando = false; }, ligarEtapas: () => { marcas.push(`ligar:${mapa!.roteiro[mapa!.passoAtual].tipo}`); marcando = true; }, guardarQuadro: () => {}, etapasDoDesenho: (): Record<string, number> => (marcando ? { cena: 1 } : {}), comecar: () => {}, resultado: () => null },
    cargaCpu: { preparar: () => { preparos.push(mapa!.passoAtual); }, amostra: () => { usos.push({ metodo: 'cpu', i: mapa!.passoAtual, passo: mapa!.roteiro[mapa!.passoAtual].tipo, medindo: dentro().fase?.fase === 'medir', amostrando: dentro().amostras !== null, marcando }); return 2.004; } },
    sombraInteira: () => {}, sombra: () => ({ passes: 0, refeitas: 0 }), amostrarGpu: (liga: boolean) => { amostra.ligada = liga; return amostra; },
    testeGpu: { carga, ativo: false, exigirPainel: true, iniciar: () => { inicioDoTeste.push(a.relogio); }, paraRegistro: () => ({}), interromper: () => {} },
    ritmo: () => RITMOS[60], telaHz: () => null, dadosRegistro: () => ({}), registro: () => ({}), ...com.ctx,
  } as unknown as ContextoMapa;
  mapa = new MapaTestes(ctx, 'completo', com.cfg ?? cfg);
  let fim: ResultadoMapa | null = null;
  mapa.aoFim = (r) => { fim = r.mapa_testes; };
  const rajada = (n: number): number => { const t = a.agora; a.fila += QUADRO * n; a.ler(); return a.agora - t; };
  const jogo: number[] = [];
  for (let antes = a.agora, k = 0; mapa.passoAtual < mapa.roteiro.length; k++) {
    if (k > 20_000) throw new Error('não acabou');
    aCadaQuadro(mapa);
    if (mapa.terminou) break;
    const agora = a.agora;
    com.atrasar?.(a);
    if (!mapa.quadroDaCpu()) {
      mapa.quadro(agora, agora - antes);
      if (dentro().fase?.fase === 'medir') jogo.push(a.relogio);
      medidos = dentro().fase?.fase === 'medir' ? medidos + 1 : 0;
      trabalho = travas.includes(medidos) ? 30 : 4;
      a.passar(trabalho);
      a.fila += QUADRO;
      if (amostra.ligada) {
        rajadas[mapa.passoAtual]++;
        a.ler();
        const longaAntes = amostra.vez++ % 2 === 1, x = rajada(longaAntes ? RAJADA : 1), y = rajada(longaAntes ? 1 : RAJADA);
        Object.assign(amostra, { comSombra: (amostra.vez - 1) % 4 >= 2, um: longaAntes ? y : x, ms: longaAntes ? custoDaRajada(y, x) : custoDaRajada(x, y), carga: carga.amostra() });
      }
    }
    antes = agora;
    a.passar(Math.max(0.1, Math.ceil((a.agora - agora) / TELA) * TELA - (a.agora - agora)));
  }
  await vi.waitFor(() => { if (!fim) throw new Error('esperando'); });
  return { r: fim! as ResultadoMapa, usos, jogo, inicioDoTeste, rajadas, preparos, marcas };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('DS29: a GPU se mede no relógio cheio', () => {
  it('o jogo normal roda com o relógio baixo, sem aquecimento; a rajada e o TESTE DE GPU, com ele cheio', async () => {
    const { r, usos, jogo, inicioDoTeste, preparos } = await rodar(new Aparelho());
    // A conta da CPU esquenta antes do primeiro passo: dentro dele, a primeira medida sairia com a CPU já acelerada.
    expect(preparos).toEqual([-1]);
    // O aparelho poupa enquanto segura 60: é o que o jogador tem.
    expect(jogo.reduce((s, v) => s + v, 0) / jogo.length).toBeLessThan(0.75);
    // Durante os 5 s ninguém toca na carga; antes deles, só o relance da chegada, da GPU e da CPU.
    expect(usos.filter((u) => u.medindo || u.marcando)).toEqual([]);
    expect(usos.filter((u) => u.passo === 'estacao' && !u.amostrando).map((u) => u.metodo)).toEqual(['cpu', 'relance', 'cpu', 'relance', 'cpu', 'relance']);
    // Nas duas pontas, a da CPU vem antes: esperar a GPU baixaria o relógio dela.
    expect(usos.filter((u) => u.passo === 'estacao' && u.amostrando && u.metodo !== 'bloco' && u.metodo !== 'encher').map((u) => u.metodo)).toEqual(['cpu', 'relance', 'cpu', 'relance', 'cpu', 'relance']);
    for (const m of r.medidas) expect(m.carga_cpu_jogo_ms).toEqual([2, 2]);
    // Em cada passo a carga leva a GPU lá antes da primeira rajada ou do teste.
    for (let i = 0; i < 4; i++) expect(usos.filter((u) => u.i === i && u.metodo === 'bloco').length, String(i)).toBeGreaterThanOrEqual(2);
    expect(r.medidas).toHaveLength(3);
    for (const m of r.medidas as unknown as Record<string, number & boolean & number[]>[]) {
      expect(m.relogio_cheio).toBe(true);
      // A mesma régua para todas: 9 ms de quadro sobre 8 de carga.
      expect(Math.abs(m.gpu_em_cargas - QUADRO / CARGA)).toBeLessThan(0.08);
      expect(m.relogio_jogo[1]).toBeLessThan(RELOGIO_CHEIO);
    }
    expect(inicioDoTeste).toHaveLength(1);
    expect(inicioDoTeste[0]).toBeGreaterThan(RELOGIO_CHEIO);
  });

  it('o aparelho que esquenta e não volta ao cheio: a medida sai, marcada, e o teste não se arrasta', async () => {
    const bom = await rodar(new Aparelho()), a = new Aparelho();
    const { r, usos } = await rodar(a, [], (m) => { if (m.passoAtual === 1) a.teto = 0.5; });
    expect((r.medidas as unknown as { relogio_cheio: boolean }[]).map((m) => m.relogio_cheio)).toEqual([true, false, false]);
    for (const m of r.medidas) expect(m.potencial!.gpu_ms).toBeGreaterThan(0);
    // Parou abaixo do cheio: desiste antes do teto, e não pede rajada a mais.
    expect(usos.filter((u) => u.i === 3 && u.metodo === 'bloco').length).toBeLessThan(9);
    expect(r.duracao_s - bom.r.duracao_s).toBeLessThan(3 * 6);
  });

  it('o relógio que cai só durante as rajadas: elas se refazem, até o limite', async () => {
    const cai = (de: number, ate: number) => {
      const a = new Aparelho();
      return rodar(a, [], (m) => {
        const n = m.passoAtual === 1 ? ((m as unknown as { amostras: unknown[] | null }).amostras?.length ?? 0) : 0;
        a.teto = n >= de && n < ate ? 0.45 : 1;
      });
    };
    const { r, rajadas } = await cai(4, 8);
    expect(rajadas[0]).toBeLessThanOrEqual(RAJADAS_GPU + 1);
    expect(rajadas[1]).toBeGreaterThan(rajadas[0]);
    expect(rajadas[1]).toBeLessThan(RAJADAS_GPU_MAX);
    const semVolta = await cai(4, 99);
    expect(semVolta.rajadas[1]).toBe(rajadas[0] + RAJADAS_GPU_MAX - RAJADAS_GPU);
    const m = r.medidas[1] as unknown as { relogio_cheio: boolean; gpu_em_cargas: number };
    expect(m.relogio_cheio).toBe(true);
    expect(Math.abs(m.gpu_em_cargas - QUADRO / CARGA)).toBeLessThan(0.08);
  });

  it('cancelar no aquecimento guarda o jogo normal, sem GPU', async () => {
    const { r } = await rodar(new Aparelho(), [], (m) => { if ((m as unknown as { aquecedor: AquecedorGpu }).aquecedor.ativo) m.terminar('cancelado'); });
    expect(r.estado).toBe('interrompido');
    expect(r.medidas).toHaveLength(1);
    expect(r.medidas[0].quadro!.quadros).toBeGreaterThan(200);
    expect(r.medidas[0].potencial!.gpu_ms).toBeNull();
  });

  it('DS45: em 30, o LIMITE DE QUADROS vale no jogo normal e sai da frente da rajada e do TESTE DE GPU', async () => {
    const livre = new Map<string, Set<boolean>>();
    const { r } = await rodar(new Aparelho(), [], (m) => {
      const d = m as unknown as { fase: { fase: string } | null; amostras: unknown[] | null }, tipo = m.roteiro[m.passoAtual]?.tipo;
      const onde = tipo === 'gpu' ? 'gpu' : d.amostras ? 'rajada' : d.fase?.fase ?? 'chegando';
      livre.set(onde, (livre.get(onde) ?? new Set()).add(m.semLimite));
    }, { ctx: { ritmo: () => RITMOS[30], telaHz: () => 120 } });
    expect([...livre.get('medir')!, ...livre.get('chegando')!, ...livre.get('rajada')!]).toEqual([false, false, true]);
    // Aquecendo a cena do TESTE DE GPU, com limite; medindo, sem.
    expect(livre.get('gpu')).toEqual(new Set([false, true]));
    expect(r.energia).toMatchObject({ tela_hz: 120 });
    // 4 ms de CPU e 9 de GPU no quadro de 33,3.
    expect(r.medidas[0].potencial!.folga_pct).toBeCloseTo(100 * (1 - 30 / r.medidas[0].potencial!.fps), 0);
  });

  it('TESTE DE GPU parado no meio: sem a ponta do fim não se acusa relógio baixo', () => {
    expect([[8, 8], [8, null], [16, null], [8, 16], [null, null]].map(([inicio, fim]) => pontasCheias({ inicio, fim }, 8))).toEqual([true, null, false, false, null]);
    expect([pontasCheias(undefined, 8), pontasCheias({ inicio: 8, fim: 8 }, null)]).toEqual([null, null]);
  });

  it('os quadros perdidos ficam guardados com o instante e as fases', async () => {
    const { r } = await rodar(new Aparelho(), [60, 61, 200]), p = r.medidas[1].perdidos!;
    expect(p.perdidos).toBeGreaterThanOrEqual(3);
    expect(p.culpado).toBe('vida');
    expect(p.quadros[0]).toMatchObject({ trabalho_ms: 30, trabalho_antes_ms: 4, fases: { vida: 30 }, faltam_chunks: 2, preparo: 'dados' });
    expect(p.quadros[0].t_ms).toBeGreaterThan(900);
    expect(p.quadros[0].t_ms).toBeLessThan(1200);
  });
});

describe('DS29: o aquecedor', () => {
  it('na primeira vez não acredita no relógio parado: espera antes de dar por cheio', () => {
    const a = new AquecedorGpu(2500);
    a.comecar(0);
    expect([a.bloco(200, 20), a.bloco(400, 20), a.bloco(1400, 20)]).toEqual([true, true, true]);
    expect([a.bloco(1600, 10), a.bloco(1700, 10)]).toEqual([true, true]);
    expect(a.bloco(1800, 10)).toBe(false);
    expect(a.chegou).toBe(true);
    // Da segunda em diante já há régua: dois blocos cheios bastam, e um só não.
    a.comecar(9000);
    expect([a.bloco(9100, 10), a.bloco(9200, 10.2)]).toEqual([true, false]);
  });

  it('no que não sobe, desiste logo; no que sobe devagar, vai até o teto; e nenhum diz que chegou', () => {
    for (const [carga, blocos] of [[() => 20, 5], [(k: number) => 100 * 0.97 ** k, 13]] as const) {
      const a = new AquecedorGpu(2500);
      for (const c of [10, 10, 10]) a.ver(c);
      a.comecar(0);
      let k = 1;
      while (a.bloco(k * 200, carga(k))) k++;
      expect(k).toBe(blocos);
      expect(a.chegou).toBe(false);
    }
  });
});

describe('DS29: as rajadas que valem', () => {
  const r = (i: number, carga: number): RajadaComCarga => ({ ms: carga * 1.5, um: 1, carga, comSombra: i % 4 >= 2 });
  const serie = (cargas: number[]) => cargas.map((c, i) => r(i, c));
  it('as de relógio baixo saem em pares inteiros, com a sombra dos dois jeitos', () => {
    // Pares: 0 sem, 1 com, 2 sem (baixo), 3 com, 4 sem.
    const todas = serie([10, 10, 10, 10, 20, 10, 10, 10, 10, 10]), e = escolherRajadas(todas, 10, 8);
    expect(e.bastam).toBe(true);
    expect(e.usar).toEqual([...todas.slice(0, 4), ...todas.slice(6)]);
    expect(escolherRajadas(todas.slice(0, 8), 10, 8).bastam).toBe(false);
  });
  it('sem pares cheios que cheguem, ficam os de relógio mais alto', () => {
    const e = escolherRajadas(serie([20, 20, 21, 21, 15, 15, 16, 16]), 10, 4);
    expect(e.bastam).toBe(false);
    expect(e.usar.map((x) => x.carga)).toEqual([15, 15, 16, 16]);
    expect(escolherRajadas([], null, 16)).toEqual({ usar: [], bastam: false });
    expect(RAJADAS_GPU_MAX % 4).toBe(0);
  });
});

describe('DS29: o que a tela diz', () => {
  it('a medida longe do relógio cheio avisa, a cheia não; e os quadros perdidos aparecem', () => {
    const linha = (carga: number, perdidos: number) => {
      const potencial = potencialDe([5], [10])!, m = noRelogio({ potencial, carga_ms: carga }, 10);
      return linhasDoResultado({ mais_caras: [], calor: null, energia: null, corrida: null, do_pior_ao_melhor: [{ estacao: 'x', rotulo: 'X', potencial, cor: 'verde', fps: 60, fps_1pc: 60, aviso: null, ...m, perdidos: { perdidos, culpado: FORA_DO_JOGO } }],
        gpu: [{ estacao: 'x', aviso: null, relogio_cheio: m.relogio_cheio }] } as unknown as ResultadoMapa).flatMap((s) => s.linhas).join('\n');
    };
    expect(linha(20, 27)).toContain('não chegou ao relógio cheio');
    expect(linha(20, 27)).toContain('não ficou no relógio cheio em X');
    expect(linha(20, 27)).toContain(`quadros perdidos: 27 (mais por ${FORA_DO_JOGO})`);
    expect(linha(10.5, 0)).not.toMatch(/relógio cheio|perdidos/);
  });

  it('perdido é o que passa de 25 ms, também onde todos passam; a mensagem do Worker leva a culpa dela', () => {
    const p = new Perdidos(), detalhe = vi.fn(() => ({ fases: {}, faltam_chunks: 0, preparo: null }));
    for (let k = 0; k < 20; k++) p.quadro({ ms: 16, trabalho_ms: 5, maior: 'render', maior_ms: 3 }, detalhe);
    expect(detalhe).not.toHaveBeenCalled();
    expect(p.resultado()).toMatchObject({ perdidos: 0, culpado: null });
    const lento = new Perdidos();
    for (let k = 0; k < 100; k++) lento.quadro({ ms: 40, trabalho_ms: 5, maior: 'render', maior_ms: 3 }, detalhe);
    expect(lento.resultado()).toMatchObject({ perdidos: 100, culpado: FORA_DO_JOGO });
    // Todos contam; guardar com as fases, só os primeiros.
    expect(lento.resultado().quadros).toHaveLength(60);
    const worker = new Perdidos();
    worker.quadro({ ms: 33, trabalho_ms: 6, maior: 'render', maior_ms: 3 }, () => ({ fases: { msg_worker: 20 }, faltam_chunks: 0, preparo: null }));
    expect(worker.resultado().culpado).toBe('msg_worker');
  });
});

describe('DS36: a corrida diz o que cada engasgo fez', () => {
  const so: ConfigMapaTestes = { ...real, corrida: { ...real.corrida, max_quadros: 40 }, versoes: { ...real.versoes, completo: { ...real.versoes.completo, estacoes: ['outono'], corrida: true, gpu: [] } } };
  const vao = { ms: 40.123, de: 'uniform3fv', ate: 'drawElements' };
  /** O que veio logo depois de as etapas do desenho se ligarem na corrida. */
  const depoisDaCorrida = (marcas: string[]): string => marcas[marcas.indexOf('ligar:corrida') + 1];
  /** A corrida com uma troca de janela no quadro `troca` e um intervalo longo antes do quadro `longo`; `cancela`: o quadro em que o mapa para; `parada`: o quadro que uma mensagem do Worker de 44 ms atrasa. */
  async function correr(troca: number, longo: number, cancela = Infinity, parada = Infinity, ritmo: 60 | 30 = 60) {
    const a = new Aparelho();
    let k = -1, vigias = 0, soltas = 0, zeros = 0, detalhados = 0;
    const cargas: { soltas: number; k: number }[] = [];
    const lido = await rodar(a, [], (m) => {
      if (k >= 0 && ++k === longo) a.passar(60);
      if (k === cancela) m.terminar('cancelado');
    }, {
      cfg: so,
      atrasar: () => { if (k === parada) a.passar(45); },
      ctx: {
        ritmo: () => RITMOS[ritmo],
        mensagem: () => (k === parada ? 44 : 0),
        correr: () => { k = 0; }, pular: () => {}, janela: () => (k >= troca ? '1,0' : '0,0'), posicao: () => ({ x: 0, z: 0 }),
        envios: () => (detalhados++, { programas: k, envios: 7, kb: 3, buffers: 2, texturas: 1 }),
        vigiarGl: () => { vigias++; return { quadro: () => { zeros++; return { ms: k, longas: [{ nome: 'texImage2D', ms: 9 }], vao, depois_ms: 61.23 }; }, soltar: () => { soltas++; } }; },
        // O aviso da coleta grande chega só no fim do quadro seguinte ao longo.
        coletas: () => ({ todas: (k > longo ? 6 : 5) + (k >= parada ? 1 : 0), grandes: k > longo ? 4 : 3 }),
        cargaCpu: { preparar: () => {}, amostra: () => { cargas.push({ soltas, k }); return 2; } },
      } as unknown as Partial<ContextoMapa>,
    });
    return { marcas: lido.marcas, c: lido.r.corrida as unknown as Record<string, never> & { quadros: Record<string, number>[]; engasgos: number; carga_cpu_jogo_ms: number[] }, vigias, soltas, zeros, cargas, detalhados };
  }

  it('o detalhe é o do quadro do engasgo, com os ms desde a troca, e a carga fica fora da corrida', async () => {
    const { c, vigias, soltas, zeros, cargas, detalhados, marcas } = await correr(10, 14);
    expect(c.engasgos).toBe(1);
    expect(c.quadros[0]).toMatchObject({ troca: 0, programas: 14, gl_ms: 14, envios: 7, kb: 3, buffers: 2, texturas: 1, faltam_chunks: 2, longas: [{ nome: 'texImage2D', ms: 9 }], vao: { ...vao, ms: 40.1 }, depois_gl_ms: 61.2, desenho: { cena: 1 }, coletas: { todas: 0, grandes: 0 }, coletas_depois: { todas: 1, grandes: 1 } });
    expect(c.coletas).toEqual({ todas: 1, grandes: 1, quadros_com: 1 });
    expect(c.quadros[0].desde_troca_ms).toBeGreaterThan(60);
    expect(c.quadros[0].desde_troca_ms).toBeLessThan(60 + 5 * 2 * TELA);
    expect([vigias, soltas, zeros]).toEqual([1, 1, 40]);
    // Só o quadro longo paga o detalhe.
    expect(detalhados).toBe(1);
    // Uma carga fixa no meio da corrida seria ela mesma um engasgo.
    expect(cargas.filter((x) => x.k >= 0 && x.k < 40)).toEqual([]);
    expect(c.carga_cpu_jogo_ms).toEqual([2, 2]);
    // Depois da corrida, o GL já está sem a vigia: ela pesaria no resto do mapa.
    expect(cargas.filter((x) => x.k >= 40).map((x) => x.soltas)[0]).toBe(1);
    // As etapas do desenho também: o passo seguinte começa sem elas.
    expect(depoisDaCorrida(marcas)).toBe('zerar');
  });

  it('DS45: em 30, a corrida se julga pelo ritmo: o limiar do engasgo e a folga', async () => {
    const [a, b] = [await correr(10, 14), await correr(10, 14, Infinity, Infinity, 30)].map(({ c }) => c as unknown as { limiar_ms: number; potencial: { fps: number; folga_pct: number } });
    expect([a.limiar_ms, b.limiar_ms]).toEqual([26.7, RITMOS[30].perdidoMs]);
    expect(b.potencial.folga_pct).toBeCloseTo(100 * (1 - 30 / b.potencial.fps), 0);
  });

  it('DS45: o quadro de 30 ms é perdido em 60 e não em 30', async () => {
    const perdidos = async (ritmo: 60 | 30): Promise<number> => (await rodar(new Aparelho(), [50, 90], () => {}, { ctx: { ritmo: () => RITMOS[ritmo] } })).r.medidas[0].perdidos!.perdidos;
    expect(await perdidos(60)).toBeGreaterThan(0);
    expect(await perdidos(30)).toBe(0);
  });

  it('as coletas de antes da corrida não contam no primeiro quadro dela', async () => {
    const { c } = await correr(10, 1);
    expect(c.quadros[0]).toMatchObject({ programas: 1, antes: null, coletas: { todas: 0, grandes: 0 }, coletas_depois: { todas: 1, grandes: 1 } });
    expect(c.coletas).toEqual({ todas: 1, grandes: 1, quadros_com: 1 });
  });

  it('a parada entre dois quadros atrasa o segundo: é dele o engasgo, com a mensagem do Worker e as coletas avisadas antes dele', async () => {
    const { c } = await correr(10, 14, Infinity, 13);
    expect(c.quadros[0]).toMatchObject({ programas: 14, antes: { atraso_ms: 45, depois_gl_ms: 61.2, msg_worker: 44, coletas: { todas: 1, grandes: 0 } }, coletas: { todas: 0, grandes: 0 } });
    const { c: sem } = await correr(10, 14);
    expect(sem.quadros[0]).toMatchObject({ antes: { atraso_ms: 0, msg_worker: 0, coletas: { todas: 0, grandes: 0 } } });
  });

  it('cancelar no meio devolve o GL e desliga as etapas', async () => {
    const { vigias, soltas, marcas } = await correr(10, 14, 20);
    expect([vigias, soltas]).toEqual([1, 1]);
    expect(depoisDaCorrida(marcas)).toBe('parar');
  });
});
