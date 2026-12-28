import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import cfgJson from '../../dados/mapa_testes.json';
import { CargaFixa } from '../src/carga_gpu';
import { MapaTestes, type ContextoMapa, type MedidaMapa, type ResultadoMapa } from '../src/mapa_testes_view';
import { FORA_DO_JOGO, Perdidos, type ConfigMapaTestes, type Versao } from '../src/sim/mapa_testes';
import { RITMOS } from '../src/sim/ritmo_quadros';
import { AquecedorGpu } from '../src/sim/potencial';

/** O quadro da estação e um desenho da carga fixa no relógio pleno (ms); desta fração dele para cima o relógio está cheio. */
const QUADRO = 9, CARGA = 8, TELA = 1000 / 60, RELOGIO_CHEIO = 0.88;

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
/** Dois lugares, com os tempos do TESTE GERAL; o de LIMITES, inteiro. */
const cfg: ConfigMapaTestes = { ...real, versoes: { ...real.versoes, geral: { ...real.versoes.geral, estacoes: ['outono', 'alto'], corrida: false } } };

/** Roda o teste no aparelho de mentira; `travas`: quadros de jogo (contados na estação) que levam 30 ms de CPU; `atrasar`: entre a hora marcada de um quadro e o começo dele. */
async function rodar(a: Aparelho, travas: number[] = [], aCadaQuadro: (m: MapaTestes) => void = () => {}, com: { versao?: Versao; cfg?: ConfigMapaTestes; ctx?: Partial<ContextoMapa>; atrasar?: (a: Aparelho) => void } = {}) {
  const no = (): Record<string, unknown> => ({ style: {}, append: () => {}, appendChild: () => {}, addEventListener: () => {}, remove: () => {} });
  vi.stubGlobal('document', { createElement: no, body: no(), addEventListener: () => {}, visibilityState: 'visible' });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('fetch', async () => { throw new Error('sem rede'); });
  vi.spyOn(performance, 'now').mockImplementation(() => a.agora);
  const carga = new CargaFixa(() => a.renderer), usos: { metodo: string; i: number; passo: string; medindo: boolean; marcando: boolean }[] = [];
  let mapa: MapaTestes | null = null, onde = { x: 0, z: 0 }, trabalho = 4, medidos = 0, marcando = false;
  const marcas: string[] = [];
  const medindo = (): boolean => (mapa as unknown as { fase: { fase: string } | null }).fase?.fase === 'medir';
  const usou = (metodo: string): void => { usos.push({ metodo, i: mapa!.passoAtual, passo: mapa!.roteiro[mapa!.passoAtual].tipo, medindo: medindo(), marcando }); };
  for (const metodo of ['bloco', 'relance'] as const) {
    const f = carga[metodo].bind(carga) as () => number | null;
    vi.spyOn(carga, metodo).mockImplementation(() => { usou(metodo); return f(); });
  }
  const inicioDasEtapas: number[] = [], preparos: number[] = [];
  const trecho = { acalmando: false, inteiro: true, t_s: 3, quadros: 200, ms: 3000, intervalos: [15], cpu: [4], espera_ms: 0, carga_gpu_ms: CARGA, carga_cpu_ms: 2 };
  const ctx = {
    pronto: () => true, janelaPronta: () => true, programasProntos: () => true, sombraMontada: () => true, posicao: () => onde,
    porEm: (x: number, z: number) => { onde = { x, z }; }, momento: () => {}, manter: () => {}, cenaAgora: () => ({}), montagem: () => ({ faltam_chunks: 2, preparo: 'dados' }),
    custo: () => ({ chamadas: 999, triangulos: 1e6 }), trabalho: () => ({ trabalho_ms: trabalho, maior: 'vida', maior_ms: trabalho }), fases: () => ({ vida: trabalho }), renderMs: () => 1,
    cpu: { zerar: () => { marcas.push('zerar'); marcando = false; }, parar: () => { marcas.push('parar'); marcando = false; }, ligarEtapas: () => { marcas.push(`ligar:${mapa!.roteiro[mapa!.passoAtual].tipo}`); marcando = true; }, guardarQuadro: () => {}, etapasDoDesenho: (): Record<string, number> => (marcando ? { cena: 1 } : {}), resultado: () => null },
    cargaCpu: { preparar: () => { preparos.push(mapa!.passoAtual); }, amostra: () => { usou('cpu'); return 2.004; } },
    sombraInteira: () => {}, sombra: () => ({ passes: 0, refeitas: 0 }),
    vazao: { comecar: (_: unknown, fim: (erro: unknown) => void) => { a.fila += CARGA; a.ler(); fim(null); }, parar: () => ({ trechos: [trecho, trecho], enviados: 400, provados: 400, enviados_na_prova: 400, sem_desenho: 0, carga_antes_ms: { gpu: CARGA, cpu: 2 } }) },
    testeGpu: { carga, ativo: false, iniciar: () => { inicioDasEtapas.push(a.relogio); }, paraRegistro: () => ({}), interromper: () => {} },
    ritmo: () => RITMOS[60], telaHz: () => null, mensagem: () => 0, coletas: () => ({ todas: 0, grandes: 0 }), dadosRegistro: () => ({}), registro: () => ({}), ...com.ctx,
  } as unknown as ContextoMapa;
  mapa = new MapaTestes(ctx, com.versao ?? 'geral', com.cfg ?? cfg);
  let fim: ResultadoMapa | null = null;
  mapa.aoFim = (r) => { fim = r.mapa_testes; };
  const jogo: number[] = [];
  for (let antes = a.agora, k = 0; mapa.passoAtual < mapa.roteiro.length; k++) {
    if (k > 20_000) throw new Error('não acabou');
    aCadaQuadro(mapa);
    if (mapa.terminou) break;
    const agora = a.agora;
    com.atrasar?.(a);
    if (!mapa.quadroParado()) {
      mapa.quadro(agora, agora - antes);
      if (medindo()) jogo.push(a.relogio);
      medidos = medindo() ? medidos + 1 : 0;
      trabalho = travas.includes(medidos) ? 30 : 4;
      a.passar(trabalho);
      a.fila += QUADRO;
    }
    antes = agora;
    a.passar(Math.max(0.1, Math.ceil((a.agora - agora) / TELA) * TELA - (a.agora - agora)));
  }
  await vi.waitFor(() => { if (!fim) throw new Error('esperando'); });
  return { r: fim! as ResultadoMapa, usos, jogo, inicioDasEtapas, preparos, marcas };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('DS29: em que relógio a GPU se mede', () => {
  it('TESTE GERAL: o jogo roda com o relógio baixo, sem aquecimento, e a carga só passa um relance antes e depois', async () => {
    const { r, usos, jogo, preparos } = await rodar(new Aparelho());
    // A conta da CPU esquenta antes do primeiro passo: dentro dele, a primeira medida sairia com a CPU já acelerada.
    expect(preparos).toEqual([-1]);
    // O aparelho poupa enquanto segura 60: é o que o jogador tem.
    expect(jogo.reduce((s, v) => s + v, 0) / jogo.length).toBeLessThan(0.75);
    // Durante a medida ninguém toca na carga. Nas duas pontas, a da CPU vem antes: esperar a GPU baixaria o relógio dela.
    expect(usos.filter((u) => u.medindo || u.marcando)).toEqual([]);
    for (const i of [0, 1]) expect(usos.filter((u) => u.i === i).map((u) => u.metodo)).toEqual(['cpu', 'relance', 'cpu', 'relance']);
    expect(r.medidas).toHaveLength(2);
    for (const m of r.medidas as unknown as MedidaMapa[]) {
      expect(m.carga_cpu_jogo_ms).toEqual([2, 2]);
      expect(m.carga_jogo_ms[1]!).toBeGreaterThan(CARGA / RELOGIO_CHEIO);
      expect(m.quadro!.quadros).toBeGreaterThan(280);
    }
    expect((r.do_pior_ao_melhor as { segurou: string }[]).map((m) => m.segurou)).toEqual(['sim', 'sim']);
  });

  it('TESTE DE LIMITES: antes das etapas da GPU a carga a leva ao relógio cheio, e as visitas não têm aquecimento de carga', async () => {
    const { r, usos, inicioDasEtapas } = await rodar(new Aparelho(), [], undefined, { versao: 'limites' });
    expect(inicioDasEtapas).toHaveLength(3);
    for (const x of inicioDasEtapas) expect(x).toBeGreaterThan(RELOGIO_CHEIO);
    expect(usos.filter((u) => u.metodo === 'bloco').every((u) => u.passo === 'gpu')).toBe(true);
    for (let i = 15; i < 18; i++) expect(usos.filter((u) => u.i === i && u.metodo === 'bloco').length, String(i)).toBeGreaterThanOrEqual(2);
    expect((r.gpu as unknown[])).toHaveLength(3);
  });

  it('o aparelho quente, que não volta ao cheio: as etapas saem mesmo assim, e o teste não se arrasta', async () => {
    const { usos, inicioDasEtapas } = await rodar(new Aparelho(0.5), [], undefined, { versao: 'limites' });
    expect(inicioDasEtapas).toHaveLength(3);
    for (let i = 15; i < 18; i++) expect(usos.filter((u) => u.i === i && u.metodo === 'bloco').length, String(i)).toBeLessThan(9);
  });

  it('cancelar no aquecimento da GPU guarda as visitas, sem as etapas', async () => {
    const { r } = await rodar(new Aparelho(), [], (m) => { if ((m as unknown as { aquecedor: AquecedorGpu }).aquecedor.ativo) m.terminar('cancelado'); }, { versao: 'limites' });
    expect([r.estado, (r.visitas as unknown[]).length, r.gpu]).toEqual(['interrompido', 15, []]);
    expect((r.resumo as { rodadas: number[] }).rodadas).toEqual([0, 1]);
  });

  it('os quadros perdidos ficam guardados com o instante e as fases', async () => {
    const { r } = await rodar(new Aparelho(), [60, 61, 200]), p = (r.medidas as MedidaMapa[])[1].perdidos!;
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
    // Da segunda em diante já há régua: dois blocos cheios bastam, e um só não.
    a.comecar(9000);
    expect([a.bloco(9100, 10), a.bloco(9200, 10.2)]).toEqual([true, false]);
  });

  it('no que não sobe, desiste logo; no que sobe devagar, vai até o teto', () => {
    for (const [carga, blocos] of [[() => 20, 5], [(k: number) => 100 * 0.97 ** k, 13]] as const) {
      const a = new AquecedorGpu(2500);
      // A régua da rodada: o relógio cheio de antes.
      a.comecar(-9000);
      for (const c of [10, 10, 10]) a.bloco(-6000, c);
      a.comecar(0);
      let k = 1;
      while (a.bloco(k * 200, carga(k))) k++;
      expect(k).toBe(blocos);
    }
  });
});

describe('DS29: os quadros perdidos', () => {

  it('perdido é o que passa de 25 ms, também onde todos passam; a mensagem do Worker leva a culpa dela', () => {
    const p = new Perdidos(), detalhe = vi.fn(() => ({ fases: {}, antes: { msg_worker: 0, coletas: { todas: 0, grandes: 0 } }, faltam_chunks: 0, preparo: null }));
    for (let k = 0; k < 20; k++) p.quadro({ ms: 16, trabalho_ms: 5, maior: 'render', maior_ms: 3 }, detalhe);
    expect(detalhe).not.toHaveBeenCalled();
    expect(p.resultado()).toMatchObject({ perdidos: 0, culpado: null });
    const lento = new Perdidos();
    for (let k = 0; k < 100; k++) lento.quadro({ ms: 40, trabalho_ms: 5, maior: 'render', maior_ms: 3 }, detalhe);
    expect(lento.resultado()).toMatchObject({ perdidos: 100, culpado: FORA_DO_JOGO });
    // Todos contam; guardar com as fases, só os primeiros.
    expect(lento.resultado().quadros).toHaveLength(60);
    const worker = new Perdidos();
    worker.quadro({ ms: 33, trabalho_ms: 6, maior: 'render', maior_ms: 3 }, () => ({ fases: { msg_worker: 20 }, antes: { msg_worker: 0, coletas: { todas: 0, grandes: 0 } }, faltam_chunks: 0, preparo: null }));
    expect(worker.resultado().culpado).toBe('msg_worker');
  });
});

describe('DS36: a corrida diz o que cada engasgo fez', () => {
  const so: ConfigMapaTestes = { ...real, corrida: { ...real.corrida, max_quadros: 40 }, versoes: { ...real.versoes, geral: { ...real.versoes.geral, estacoes: ['outono'] } } };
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
    // O primeiro quadro, o do começo do teste, passa pela vigia e não conta.
    expect([vigias, soltas, zeros]).toEqual([1, 1, 41]);
    // Só o quadro longo paga o detalhe.
    expect(detalhados).toBe(1);
    // Uma carga fixa no meio da corrida seria ela mesma um engasgo.
    expect(cargas.filter((x) => x.k >= 0 && x.k < 40)).toEqual([]);
    expect(c.carga_cpu_jogo_ms).toEqual([2, 2]);
    // Depois da corrida, o GL já está sem a vigia: ela pesaria no resto do mapa.
    expect(cargas.filter((x) => x.k >= 40).map((x) => x.soltas)[0]).toBe(1);
    // As etapas do desenho também: a corrida é o último passo.
    expect(depoisDaCorrida(marcas)).toBe('parar');
  });

  it('DS45: em 30, a corrida se julga pelo ritmo: o limiar do engasgo e se segurou', async () => {
    const [a, b] = [await correr(10, 14), await correr(10, 14, Infinity, Infinity, 30)].map(({ c }) => c as unknown as { limiar_ms: number; segurou: string });
    expect([a.limiar_ms, b.limiar_ms]).toEqual([26.7, RITMOS[30].perdidoMs]);
    expect([a.segurou, b.segurou]).toEqual(['sim', 'sim']);
  });

  it('DS45: o quadro de 30 ms é perdido em 60 e não em 30', async () => {
    const perdidos = async (ritmo: 60 | 30): Promise<number> => ((await rodar(new Aparelho(), [50, 90], () => {}, { ctx: { ritmo: () => RITMOS[ritmo] } })).r.medidas as MedidaMapa[])[0].perdidos!.perdidos;
    expect(await perdidos(60)).toBeGreaterThan(0);
    expect(await perdidos(30)).toBe(0);
  });

  it('o intervalo do começo do teste não é do jogo: nem perdido, nem engasgo, nem travada', async () => {
    const { c } = await correr(10, 1);
    expect(c).toMatchObject({ engasgos: 0, perdidos: 0, travadas: 0, quadros: [], trabalhos: [] });
  });

  it('as coletas de antes da corrida não contam no primeiro quadro dela', async () => {
    const { c } = await correr(10, 2);
    expect(c.quadros[0]).toMatchObject({ t_ms: 0, programas: 2, antes: { msg_worker: 0, coletas: { todas: 0, grandes: 0 } }, coletas: { todas: 0, grandes: 0 }, coletas_depois: { todas: 1, grandes: 1 } });
    expect(c.coletas).toEqual({ todas: 1, grandes: 1, quadros_com: 1 });
  });

  it('a parada entre dois quadros atrasa o segundo: é dele o engasgo, com a mensagem do Worker e as coletas avisadas antes dele', async () => {
    const { c } = await correr(10, 14, Infinity, 13);
    expect(c.quadros[0]).toMatchObject({ programas: 14, antes: { atraso_ms: 45, depois_gl_ms: 61.2, msg_worker: 44, coletas: { todas: 1, grandes: 0 } }, coletas: { todas: 0, grandes: 0 } });
    // Só a parada da mensagem, sem o intervalo longo do outro: a culpa é dela.
    expect((await correr(10, Infinity, Infinity, 13)).c.quadros).toEqual([expect.objectContaining({ programas: 14, culpado: 'msg_worker' })]);
    const { c: sem } = await correr(10, 14);
    expect(sem.quadros[0]).toMatchObject({ culpado: FORA_DO_JOGO, antes: { atraso_ms: 0, msg_worker: 0, coletas: { todas: 0, grandes: 0 } } });
  });

  it('cancelar no meio devolve o GL e desliga as etapas', async () => {
    const { vigias, soltas, marcas } = await correr(10, 14, 20);
    expect([vigias, soltas]).toEqual([1, 1]);
    expect(depoisDaCorrida(marcas)).toBe('parar');
  });
});
