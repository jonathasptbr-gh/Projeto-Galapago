import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { BIOMAS_TERRA } from '../src/sim/mapa/campo';
import { pesoDaMontanha } from '../src/sim/mapa/montanha';
import {
  AcumuladorJanela,
  AnelSerie,
  capacidadesWebgl,
  capacidadesWebgpu,
  CAP_QUADROS,
  CAP_SERIE,
  COLUNAS,
  E,
  F,
  FASES,
  faixaDoIntervalo,
  HistogramaQuadros,
  jsonCompacto,
  lugarDaSerie,
  CAP_LONGTASKS,
  MAX_LENTOS,
  MAX_PIORES,
  MIN_MUDANCAS_HEAP,
  NOMES_JOBS,
  Piores,
  N_ETAPAS,
  N_FASES,
  percentilNoLugar,
  RegistroDesempenho,
  resumoHistograma,
  X,
  type ContadoresQuadro,
} from '../src/registro_desempenho';
import { QUADROS_POS_TROCA } from '../src/metrica_streaming';

/**
 * REGISTRO DETALHADO (2026-12-15): fases do quadro, histograma, quadros lentos,
 * janelas de troca e série — tudo em anéis pré-alocados.
 */

/** Relógio de mentira: `passo(ms)` anda o tempo. */
function relogio(): { agora: () => number; passo: (ms: number) => void; t: () => number } {
  let t = 0;
  return { agora: () => t, passo: (ms) => (t += ms), t: () => t };
}

const SEM: ContadoresQuadro = { envios: 0, bytes: 0, programas: 0, buffers: 0, texturas: 0 };

/** Um quadro com `corpo` e `render` em ms; o resto do intervalo fica fora. */
function quadro(r: RegistroDesempenho, c: ReturnType<typeof relogio>, intervalo: number, corpo: number, render: number,
  cont: ContadoresQuadro = SEM, preparando = false): void {
  r.iniciarQuadro(c.t(), intervalo);
  c.passo(corpo);
  r.marca(F.corpo);
  c.passo(render);
  r.marca(F.render);
  r.fecharQuadro(cont, preparando);
  c.passo(Math.max(0, intervalo - corpo - render));
}

describe('registro detalhado — peças puras', () => {
  it('faixas do histograma: ≤17, ≤34, ≤50, ≤67, ≤100, >100', () => {
    expect([10, 17, 17.1, 34, 50, 66.9, 100, 100.1, 5000].map(faixaDoIntervalo)).toEqual([0, 0, 1, 1, 2, 3, 4, 5, 5]);
  });

  it('percentil por posto mais próximo, ordenando no lugar só as n primeiras', () => {
    const a = new Float64Array([5, 1, 4, 2, 3, 999]);
    expect(percentilNoLugar(a, 5, 95)).toBe(5);
    expect(percentilNoLugar(a, 5, 50)).toBe(3);
    expect(a[5]).toBe(999);
    expect(percentilNoLugar(a, 0, 95)).toBe(0);
  });

  it('histograma: sessão acumula; os últimos 60 s esquecem os baldes velhos', () => {
    const h = new HistogramaQuadros();
    for (let i = 0; i < 30; i++) h.registrar(16.7, i * 1000);
    h.registrar(120, 30_000);
    expect(Array.from(h.sessao)).toEqual([30, 0, 0, 0, 0, 1]);
    expect(Array.from(h.ultimos60s(30_000))).toEqual([30, 0, 0, 0, 0, 1]);
    // 90 s depois: só o que caiu nos últimos 60 s.
    for (let i = 60; i < 90; i++) h.registrar(40, i * 1000);
    const u = h.ultimos60s(89_999);
    expect(Array.from(u)).toEqual([0, 0, 30, 0, 0, 1]);
    expect(resumoHistograma(u)['<=50']).toEqual([30, 96.8]);
    expect(resumoHistograma(u)['>100']).toEqual([1, 3.2]);
  });

  it('anel da série: capacidade fixa, sai a mais antiga', () => {
    const s = new AnelSerie(['a', 'b'], 3);
    for (let i = 0; i < 5; i++) {
      const off = s.nova();
      s.gravar(off, 0, i);
      s.gravar(off, 1, i * 1.25);
    }
    expect(s.quantidade).toBe(3);
    expect(s.linhas([0, 2])).toEqual([[2, 2.5], [3, 3.75], [4, 5]]);
  });

  it('jsonCompacto: o mesmo valor, listas e objetos simples numa linha', () => {
    const v = { a: [1, 2, 3], b: { x: 1, y: 'te[x]to' }, c: [[1, 2], [3, 4]], d: 'linha\nquebrada', e: [] as number[], f: {} };
    const s = jsonCompacto(v);
    expect(JSON.parse(s)).toEqual(v);
    expect(s).toContain('"a": [1, 2, 3]');
    expect(s).toContain('[1, 2]');
    expect(s.split('\n').length).toBeLessThan(JSON.stringify(v, null, 2).split('\n').length);
  });
});

describe('registro detalhado — fases do quadro', () => {
  it('as fases somam o trabalho e o resto leva o que sobra depois da última marca', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    r.iniciarQuadro(0, 16.7);
    c.passo(2);
    r.marca(F.entrada);
    c.passo(3);
    r.marca(F.corpo);
    r.etapa(E.prep_passo, 1.5);
    c.passo(4);
    r.marca(F.render);
    c.passo(0.5);
    r.fecharQuadro(SEM, false);
    const res = r.resumoFases(10) as { fases: Record<string, number[]>; etapas_streaming: Record<string, number[]>; trabalho: number[] };
    expect(res.fases.corpo[0]).toBe(3);
    expect(res.fases.resto[0]).toBe(0.5);
    expect(res.trabalho[0]).toBe(9.5);
    // A etapa conta à parte (não soma no trabalho).
    expect(res.etapas_streaming.prep_passo).toEqual([1.5, 1.5, 1.5, 1.5]);
    expect(Object.keys(res.fases)).toEqual([...FASES]);
  });

  it('média, p95 e máximo dos últimos 10 s; máximo da sessão fica', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    quadro(r, c, 16, 30, 0); // um pico de 30 ms no início
    for (let i = 0; i < 99; i++) quadro(r, c, 16, i < 94 ? 1 : 2, 0);
    let res = r.resumoFases(c.t()) as { fases: Record<string, number[]> };
    // 100 quadros: 94×1, 5×2, 1×30 → p95 = 2, máx = 30.
    expect(res.fases.corpo[1]).toBe(2);
    expect(res.fases.corpo[2]).toBe(30);
    // 11 s depois o pico saiu da janela, mas segue como máximo da sessão.
    for (let i = 0; i < 700; i++) quadro(r, c, 16, 1, 0);
    res = r.resumoFases(c.t()) as { fases: Record<string, number[]> };
    expect(res.fases.corpo[2]).toBe(1);
    expect(res.fases.corpo[3]).toBe(30);
  });

  it('anel não passa da capacidade (10 s a 120 Hz)', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    for (let i = 0; i < CAP_QUADROS + 50; i++) quadro(r, c, 1, 0.5, 0);
    expect(r.quadrosNaJanela(c.t())).toBe(CAP_QUADROS);
  });

  it('intervalo ignorado (volta do segundo plano) não entra no histograma', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    r.ignorarProximo();
    expect(r.iniciarQuadro(0, 30_000)).toBe(false);
    expect(r.iniciarQuadro(16, 16)).toBe(true);
    expect(Array.from(r.histograma.sessao)).toEqual([1, 0, 0, 0, 0, 0]);
  });

  it('mediana e p5 dos intervalos: o vsync estimado', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    for (let i = 0; i < 60; i++) quadro(r, c, i % 3 === 0 ? 33.4 : 16.7, 1, 1);
    const iv = r.intervalos(c.t());
    expect(iv.mediana).toBe(16.7);
    expect(iv.p5).toBe(16.7);
  });
});

describe('registro detalhado — quadros lentos', () => {
  it('guarda as fases do quadro ANTERIOR, o heap e o que ficou fora do laço', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    r.heapIsolado = true; // preciso
    r.leituraHeap(c.t(), 100);
    quadro(r, c, 16, 2, 10, { ...SEM, envios: 3, bytes: 4096, programas: 1, buffers: 5, texturas: 6 });
    expect(r.enviosDoQuadro()).toEqual({ programas: 1, envios: 3, kb: 4, buffers: 5, texturas: 6 });
    // Quadro que fecha um intervalo de 80 ms: o heap é lido nele.
    r.iniciarQuadro(c.t(), 80);
    r.quadroLento(c.t(), 80, 'cena', null, false, 90);
    r.longtask(c.t() - 75, 60);
    const [l] = r.lentos(true);
    expect(l.trabalho_ms).toBe(12);
    expect(l.fora_ms).toBe(68);
    expect(l.fases).toEqual({ corpo: 2, render: 10 });
    expect(l.gpu_envios).toBe(3);
    expect(l.gpu_kb).toBe(4);
    expect(l.programas).toBe(1);
    expect(l.heap_mb).toEqual([100, 90]);
    expect(l.heap_antes_ms).toBe(16);
    expect(l.longtask_ms).toBe(60);
    expect(l.desde_troca_ms).toBeNull();
    expect(r.lentos(false)[0].longtask_ms).toBeNull();
    // Uma long task que começa antes do intervalo conta só a parte de dentro.
    r.longtask(c.t() - 200, 150);
    expect(r.lentos(true)[0].longtask_ms).toBe(60 + 30);
  });

  // O Node só avisa das grandes; a pequena à parte da grande se confere no Chrome (`e2e/mapa_testes.spec.mjs`).
  it('os canários avisam toda coleta, não só a primeira, e o velho só depois de solto', async () => {
    setFlagsFromString('--expose-gc');
    const gc = runInNewContext('gc') as () => void, r = new RegistroDesempenho(relogio().agora);
    r.ligarCanario();
    // Ligar de novo não põe outro canário: cada coleta conta uma vez.
    r.ligarCanario();
    expect(r.gcSuportado).toBe(true);
    const vistas: number[] = [];
    for (let n = 1; n <= 8; n++) {
      // A tarefa em que o canário nasceu tem de acabar antes: até lá o objeto está preso.
      await new Promise((ok) => setTimeout(ok));
      gc();
      await vi.waitFor(() => expect(r.totalColetas).toBe(n));
      vistas.push(r.totalGc);
    }
    // Preso por três coletas, o velho sai na quarta; o seguinte, três ou quatro depois: os dois avisos de uma coleta vêm em qualquer ordem.
    expect(vistas.slice(0, 6)).toEqual([0, 0, 0, 1, 1, 1]);
    expect(vistas[7]).toBe(2);
  });

  it('sem coletas que cheguem, o prazo solta o velho; o do velho que já saiu não solta o seguinte', async () => {
    setFlagsFromString('--expose-gc');
    const gc = runInNewContext('gc') as () => void, r = new RegistroDesempenho(relogio().agora);
    const { setTimeout: tarefa } = globalThis;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const coletar = async (): Promise<number> => {
        const n = r.totalColetas + 1;
        await new Promise((ok) => tarefa(ok));
        gc();
        for (let i = 0; i < 200 && r.totalColetas < n; i++) await new Promise((ok) => tarefa(ok, 5));
        expect(r.totalColetas).toBe(n);
        return r.totalGc;
      };
      r.ligarCanario();
      // Vencido o prazo, nada além do registro segura o canário: solto, ele não avisaria mais.
      vi.advanceTimersByTime(10_000);
      expect(await coletar()).toBe(1);
      vi.advanceTimersByTime(5_000);
      expect([await coletar(), await coletar()]).toEqual([1, 1]);
      if (await coletar() < 2) await coletar();
      expect(r.totalGc).toBe(2);
      vi.advanceTimersByTime(6_000);
      expect(await coletar()).toBe(2);
      vi.advanceTimersByTime(4_000);
      expect(await coletar()).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('heap quantizado (celular: faixas em cache, muda 1-2 vezes) sai como null; coletas do canário vão no intervalo', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    r.gcSuportado = true;
    for (let i = 0; i < 3; i++) quadro(r, c, 16, 1, 1);
    // Uma coleta grande entre quadros: conta no intervalo que o próximo quadro fecha.
    r.coletaGc();
    r.iniciarQuadro(c.t(), 70);
    r.quadroLento(c.t(), 70, null, null, false, 100);
    r.fecharQuadro(SEM, false);
    let [l] = r.lentos(false);
    expect(r.heapPreciso).toBe(false);
    expect(l.heap_mb).toBeNull();
    expect(l.heap_antes_ms).toBeUndefined();
    expect(l.gc_grande).toBe(1);
    expect(r.resumoSessao(c.t()).coletas_grandes).toBe(1);
    // O cache do Chrome expira uma vez (20 min): uma mudança só não o torna preciso.
    r.leituraHeap(c.t() + 1, 112);
    expect(r.mudancasHeap).toBe(1);
    expect(r.heapPreciso).toBe(false);
    // Mudando a cada leitura (preciso): o par antes/depois aparece.
    for (let i = 0; i < MIN_MUDANCAS_HEAP; i++) r.leituraHeap(c.t() + 2 + i, 100 + i);
    expect(r.heapPreciso).toBe(true);
    c.passo(1010);
    expect(r.heapDevido(c.t())).toBe(true);
    r.iniciarQuadro(c.t(), 50);
    r.quadroLento(c.t(), 50, null, null, false, 110);
    expect(r.heapDevido(c.t())).toBe(false);
    [, l] = r.lentos(false);
    expect(l.gc_grande).toBe(0);
    expect(l.heap_mb).toEqual([100 + MIN_MUDANCAS_HEAP - 1, 110]);
    // Sem o canário: null (não "zero coletas").
    r.gcSuportado = false;
    expect(r.lentos(false)[0].gc_grande).toBeNull();
    expect(r.resumoSessao(c.t()).coletas_grandes).toBeNull();
  });

  it('long tasks: só a sobreposição, cada uma uma vez, e o anel transbordando não apaga as de um quadro antigo', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    quadro(r, c, 16, 1, 1);
    // Entregue ANTES de a vaga abrir (fica no anel): 30 ms dentro do intervalo de 80.
    r.longtask(c.t() + 10, 30);
    c.passo(80);
    r.iniciarQuadro(c.t(), 80);
    r.quadroLento(c.t(), 80, null, null, false);
    const tA = c.t();
    // Entregue DEPOIS (o observer atrasa): começa dentro e passa do fim (só 20 ms contam).
    r.longtask(tA - 20, 500);
    r.fecharQuadro(SEM, false);
    expect(r.lentos(true)[0].longtask_ms).toBe(50);
    // Engasgo seguido: mais de CAP_LONGTASKS long tasks depois do quadro A.
    for (let i = 0; i < CAP_LONGTASKS * 3; i++) {
      c.passo(600);
      r.longtask(c.t(), 55);
    }
    expect(r.longtaskEm(tA - 80, tA)).toBe(0); // o anel já não as tem
    expect(r.lentos(true)[0].longtask_ms).toBe(50); // a vaga guardou
    // Uma vaga nova reaproveitada começa do zero.
    c.passo(100);
    for (let i = 0; i < MAX_LENTOS; i++) {
      c.passo(40);
      r.iniciarQuadro(c.t(), 40);
      r.quadroLento(c.t(), 40, null, null, false);
    }
    expect(r.lentos(true).every((l) => l.longtask_ms === 0)).toBe(true);
  });

  it('só os 40 últimos, nas mesmas vagas', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    for (let i = 0; i < MAX_LENTOS + 7; i++) {
      quadro(r, c, 16, 1, 1);
      r.iniciarQuadro(c.t(), 40 + i);
      r.quadroLento(c.t(), 40 + i, null, null, false);
    }
    const l = r.lentos(false);
    expect(l.length).toBe(MAX_LENTOS);
    expect(l[0].ms).toBe(47);
    expect(l[MAX_LENTOS - 1].ms).toBe(40 + MAX_LENTOS + 6);
  });
});

describe('registro detalhado — janelas de troca', () => {
  it('preparo soma os quadros até a troca; o pós-troca, os 30 a partir dela', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    for (let i = 0; i < 10; i++) quadro(r, c, 16, 1, 2, { ...SEM, envios: 1, bytes: 1024 }, true);
    const reg: Record<string, unknown> = {};
    // Quadro da troca: pesado.
    r.iniciarQuadro(c.t(), 16);
    r.troca(reg, c.t());
    c.passo(20);
    r.marca(F.janela);
    r.etapa(E.troca_cena, 18);
    r.fecharQuadro({ ...SEM, envios: 50, bytes: 2 * 1048576, programas: 2 }, false);
    expect(reg.fases_preparo).toMatchObject({ quadros: 10, soma: { corpo: 10, render: 20 }, gpu_envios: 10, gpu_kb: 10 });
    expect(reg.fases_pos).toBeUndefined();
    for (let i = 0; i < QUADROS_POS_TROCA - 1; i++) quadro(r, c, 16, 1, 2);
    const pos = reg.fases_pos as { quadros: number; soma: Record<string, number>; lento: { trabalho_ms: number; fases: Record<string, number> }; gpu_kb: number; programas: number };
    expect(pos.quadros).toBe(QUADROS_POS_TROCA);
    expect(pos.soma.janela).toBe(20);
    expect(pos.soma.corpo).toBe(QUADROS_POS_TROCA - 1);
    expect(pos.lento.trabalho_ms).toBe(20);
    expect(pos.lento.fases).toEqual({ janela: 20, troca_cena: 18 });
    expect(pos.gpu_kb).toBe(2048);
    expect(pos.programas).toBe(2);
    expect(r.desdeTroca(c.t())).toBeGreaterThan(0);
    expect(r.trocas).toBe(1);
  });

  it('acumulador: soma, quadro mais lento e zera', () => {
    const a = new AcumuladorJanela();
    const linha = new Float64Array(COLUNAS * 2);
    linha[F.render] = 5;
    linha[X.trabalho] = 5;
    linha[COLUNAS + F.render] = 9;
    linha[COLUNAS + X.trabalho] = 9;
    linha[COLUNAS + X.intervalo] = 33;
    a.somar(linha, 0);
    a.somar(linha, COLUNAS);
    expect(a.soma[F.render]).toBe(14);
    expect(a.lentoMs).toBe(9);
    expect(a.lentoIntervalo).toBe(33);
    a.zerar();
    expect(a.quadros).toBe(0);
    expect(a.soma[F.render]).toBe(0);
  });
});

describe('registro detalhado — sessão, GPU e série', () => {
  it('segundo plano, distância e trocas por minuto', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    quadro(r, c, 16, 1, 1);
    r.andou(100);
    r.andou(23.4);
    r.troca({}, 1000);
    r.troca({}, 2000);
    r.visibilidade(false, 10_000);
    r.visibilidade(true, 40_000);
    const s = r.resumoSessao(120_000);
    expect(s).toMatchObject({ segundos: 120, jogo_s: 120, segundo_plano_s: 30, distancia_u: 123, trocas: 2, trocas_por_min: 1.3 });
    expect(s).toMatchObject({ esperas_borda: 0, espera_max_ms: 0, sinc_apos_espera: 0 });
  });

  it('RV1: a espera na borda e o síncrono depois dela entram na sessão', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    r.troca({ prefetch: true, espera: 640, forcada: true }, 1000);
    r.troca({ prefetch: false, espera: 2010, sincAposEspera: true }, 2000);
    r.troca({ prefetch: true }, 3000);
    expect(r.resumoSessao(4000)).toMatchObject({ trocas: 3, esperas_borda: 2, espera_max_ms: 2010, sinc_apos_espera: 1 });
  });

  it('GPU por passe: média/p95/máximo e máximo da sessão', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    expect(r.resumoGpu(0)).toBeNull();
    for (let i = 0; i < 20; i++) r.quadroGpu(i * 16, 1, i === 0 ? 20 : 4, 0.5, 1);
    const g = r.resumoGpu(320) as Record<string, number[]>;
    expect(g.cena[2]).toBe(20);
    expect(g.cena[3]).toBe(20);
    expect(g.sombra[0]).toBe(1);
  });

  it('série a cada 10 s, anel de 30 min', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    const a = { fps: 60, p95: 17, heapMb: 80.26, geometrias: 1, texturas: 2, programas: 3, chunks: 4, triangulos: 123_456, chamadas: 5, x: -12.4, z: 7, lugar: 2, zoom: 6 };
    let gravadas = 0;
    for (let t = 0; t <= 2 * 3600_000; t += 1000) if (r.serieDevida(t) && r.amostrarSerie(t, a)) gravadas++;
    expect(gravadas).toBe(720);
    const s = r.resumoSerie();
    expect(s.linhas.length).toBe(CAP_SERIE);
    expect(s.campos.length).toBe(s.linhas[0].length);
    expect(s.linhas[0].slice(0, 9)).toEqual([5410, 60, 17, 80.3, 1, 2, 3, 4, 123]);
    expect(s.linhas[0].slice(-4)).toEqual([-12, 7, 2, 6]);
  });

  it('cada linha da série traz o trabalho, o render, o que passou fora do laço e o potencial da CPU', () => {
    const c = relogio(), r = new RegistroDesempenho(c.agora);
    const a = { fps: 60, p95: 17, heapMb: 0, geometrias: 0, texturas: 0, programas: 0, chunks: 0, triangulos: 0, chamadas: 0, x: 0, z: 0, lugar: 0, zoom: 6 };
    const fechar = () => r.fecharQuadro({ envios: 0, bytes: 0, programas: 0, buffers: 0, texturas: 0 }, false);
    for (let i = 0; i < 10; i++) {
      r.iniciarQuadro(c.agora(), 20);
      c.passo(3);
      r.marca(F.entrada);
      c.passo(5);
      r.marca(F.render);
      fechar();
    }
    const linha = () => { const s = r.resumoSerie(), l = s.linhas.at(-1)!; return Object.fromEntries(s.campos.map((n, i) => [n, l[i]])); };
    r.amostrarSerie(10_000, a);
    // Fora: 20 no primeiro (sem trabalho antes) e 20 − 8 nos outros.
    expect(linha()).toMatchObject({ cpu_ms: 8, render_ms: 5, fora_ms: 12.8, potencial_cpu_fps: 125 });
    // A linha seguinte começa do zero.
    r.iniciarQuadro(c.agora(), 20);
    c.passo(4);
    r.marca(F.render);
    fechar();
    r.amostrarSerie(20_000, a);
    expect(linha()).toMatchObject({ cpu_ms: 4, potencial_cpu_fps: 250 });
  });

  it('colunas: fases, etapas e extras sem sobreposição', () => {
    expect(F.resto).toBe(N_FASES - 1);
    expect(E.troca_rebase).toBe(N_FASES);
    expect(E.msg_worker).toBe(N_FASES + N_ETAPAS - 1);
    const m = new RegistroDesempenho(relogio().agora);
    m.mensagemWorker(12);
    m.mensagemWorker(3);
    expect(m.mensagemMs).toBe(15);
    m.iniciarQuadro(0, 16);
    expect(m.mensagemMs).toBe(0);
    expect(X.trabalho).toBe(N_FASES + N_ETAPAS);
    expect(X.jobs).toBe(COLUNAS - 1);
    expect(X.picoJob).toBe(X.gc + 1);
  });
});

describe('registro detalhado — lote 8: piores da sessão, pico de job e abertura', () => {
  it('Piores: guarda os N maiores em vagas fixas; o menor sai quando entra um maior', () => {
    const p = new Piores<{ t: number; v: number }>(3, () => ({ t: 0, v: 0 }));
    const vagas = [...p.vagas];
    for (const v of [5, 1, 9, 3, 7, 2]) {
      const s = p.oferecer(v);
      if (s) { s.t = v; s.v = v; }
    }
    expect(p.ordenadas().map((s) => s.v)).toEqual([9, 7, 5]);
    // Nenhuma vaga nova: as mesmas três.
    expect(p.vagas).toEqual(vagas);
    expect(p.oferecer(5)).toBeNull();
    expect(p.oferecer(4)).toBeNull();
  });

  it('o pior intervalo da sessão fica mesmo depois de 40 lentos novos (os lentos só guardam os 40 últimos)', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    quadro(r, c, 16, 2, 3);
    r.iniciarQuadro(c.t(), 1148);
    r.quadroLento(c.t(), 1148, 'pedido', null, false);
    c.passo(5);
    r.marca(F.render);
    r.fecharQuadro(SEM, false);
    c.passo(11);
    for (let i = 0; i < 60; i++) {
      quadro(r, c, 16, 2, 3);
      r.iniciarQuadro(c.t(), 40 + (i % 5));
      r.quadroLento(c.t(), 40 + (i % 5), null, null, false);
      c.passo(16);
      r.marca(F.render);
      r.fecharQuadro(SEM, false);
    }
    expect(r.lentos(true).length).toBe(MAX_LENTOS);
    expect(r.lentos(true).some((l) => l.ms === 1148)).toBe(false);
    const piores = r.piores(true) as { por_intervalo: Array<{ ms: number; pref: string }> };
    expect(piores.por_intervalo.length).toBe(MAX_PIORES);
    expect(piores.por_intervalo[0]).toMatchObject({ ms: 1148, pref: 'pedido' });
  });

  it('pior trabalho e pior preparo com o job da montagem que pesou e a coleta vista logo depois', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    r.gcSuportado = true;
    for (let i = 0; i < 20; i++) quadro(r, c, 16, 2, 3);
    // Quadro com o preparo de 53 ms: dois passos, o job mais lento ganha.
    r.iniciarQuadro(c.t(), 16);
    c.passo(53);
    r.marca(F.preparo);
    r.picoPreparo(E.prep_passo, 1, 4, 10, 20, true, 3);
    r.picoPreparo(E.prep_passo, 6, 48.5, 11, 20, true, 1);
    r.picoPreparo(E.prep_ultimo, 8, 2, 12, 20, false, 10);
    r.fecharQuadro(SEM, true);
    c.passo(1);
    r.coletaGc();
    quadro(r, c, 70, 2, 3);
    const p = r.piores(true) as { por_trabalho: Array<Record<string, unknown>>; por_preparo: Array<Record<string, unknown>> };
    expect(p.por_preparo[0]).toMatchObject({
      trabalho_ms: 53,
      fases: { preparo: 53 },
      pico_job: { job: 'flora', ms: 48.5, chunk: [11, 20], dados_worker: true, etapa: 'prep_passo', jobs_no_quadro: 14 },
      gc_grande: [0, 1],
    });
    expect(p.por_trabalho[0]).toMatchObject({ trabalho_ms: 53, pico_job: { job: 'flora' } });
    // Quadro sem montagem: sem pico.
    expect(p.por_trabalho[1].pico_job).toBeUndefined();
    expect(NOMES_JOBS[6]).toBe('flora');
  });

  it('abertura: os quadros atrás da tela não entram no histograma, nos lentos, nos máximos nem nos piores', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    r.emAbertura = true;
    r.longtask(c.t(), 1147);
    // q1: 108 ms de trabalho; depois ~1 s preso fora do laço.
    expect(r.iniciarQuadro(c.t(), 3000)).toBe(false);
    c.passo(108);
    r.marca(F.render);
    r.fecharQuadro(SEM, false);
    c.passo(1040);
    // q2: ainda atrás da tela quando começa; a tela sai e o quadro conta.
    expect(r.iniciarQuadro(c.t(), 1148)).toBe(false);
    r.emAbertura = false;
    c.passo(4);
    r.marca(F.render);
    r.fecharQuadro(SEM, false);
    c.passo(12);
    quadro(r, c, 16, 2, 3);
    r.marcosAbertura.quadroDaTela = 2;
    r.marcosAbertura.esperaGpuMs = 980;
    expect(Array.from(r.histograma.sessao).reduce((a, b) => a + b, 0)).toBe(1);
    expect(r.lentos(true).length).toBe(0);
    expect(r.maxSessao[F.render]).toBe(4);
    const a = r.resumoAbertura() as { quadros: Array<Record<string, unknown>>; tela_saiu_no_quadro: number; espera_gpu_q1_ms: number };
    expect(a.tela_saiu_no_quadro).toBe(2);
    expect(a.espera_gpu_q1_ms).toBe(980);
    expect(a.quadros).toHaveLength(1);
    expect(a.quadros[0]).toMatchObject({ quadro: 1, trabalho_ms: 108, intervalo_depois_ms: 1148, fora_ms: 1040, longtask_no_intervalo_ms: 1147 });
    const p = r.piores(true) as { por_trabalho: Array<{ trabalho_ms: number }> };
    expect(p.por_trabalho.every((q) => q.trabalho_ms < 108)).toBe(true);
  });

  it('long animation frames: os piores da sessão e os primeiros (a abertura)', () => {
    const r = new RegistroDesempenho(() => 0);
    const loaf = (t: number, ms: number) => ({ t, ms, bloqueio_ms: ms - 50, render_em: 1, estilo_em: 2, script: null, scripts_ms: 0 });
    for (let i = 0; i < 15; i++) r.loaf(loaf(i * 100, 60 + i));
    const p = r.piores(true) as { long_animation_frames: Array<{ ms: number }> };
    expect(p.long_animation_frames.map((l) => l.ms)).toEqual([74, 73, 72, 71, 70, 69, 68, 67, 66, 65]);
    const a = r.resumoAbertura() as { long_animation_frames: Array<{ ms: number }> };
    expect(a.long_animation_frames.map((l) => l.ms)).toEqual([60, 61, 62, 63]);
  });
});

describe('capacidades e ritmo do rAF (lote 12)', () => {
  it('ritmo: média e percentis só da janela curta', () => {
    const c = relogio();
    const r = new RegistroDesempenho(c.agora);
    for (let i = 0; i < 200; i++) quadro(r, c, 33.3, 2, 2); // fora da janela de 3 s
    for (let i = 0; i < 90; i++) quadro(r, c, i % 10 === 0 ? 25 : 16.7, 2, 2);
    const rit = r.ritmo(c.t(), 1500);
    expect(rit.janela_ms).toBe(1500);
    expect(rit.n).toBeGreaterThan(50);
    expect(rit.n).toBeLessThan(100);
    expect(rit.p50).toBeCloseTo(16.7, 1);
    expect(rit.max).toBeLessThanOrEqual(25);
    expect(rit.media).toBeGreaterThan(16.7);
    expect(rit.media).toBeLessThan(18);
    expect(new RegistroDesempenho(c.agora).ritmo(c.t())).toEqual({ janela_ms: 3000, n: 0 });
  });

  it('WebGL: renderer sem máscara, extensões, limites e precisão de um contexto de mentira', () => {
    const P: Record<number, unknown> = { 1: 'WebKit WebGL', 2: 'WebKit', 3: 'WebGL 2.0', 4: 'GLSL ES 3.00', 10: 'ANGLE (Qualcomm, Adreno (TM) 750)', 11: 'Google Inc. (Qualcomm)', 20: 16384, 21: 4, 22: new Int32Array([16384, 16384]), 30: null };
    const gl = {
      RENDERER: 1, VENDOR: 2, VERSION: 3, SHADING_LANGUAGE_VERSION: 4, MAX_TEXTURE_SIZE: 20, MAX_SAMPLES: 21, MAX_VIEWPORT_DIMS: 22,
      COMPRESSED_TEXTURE_FORMATS: 30, FRAGMENT_SHADER: 0, VERTEX_SHADER: 1, HIGH_FLOAT: 0, MEDIUM_FLOAT: 1,
      getExtension: (n: string) => (n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 10, UNMASKED_VENDOR_WEBGL: 11 } : null),
      getParameter: (p: number) => P[p],
      getSupportedExtensions: () => ['EXT_color_buffer_float', 'OES_texture_float_linear'],
      getShaderPrecisionFormat: (_s: number, t: number) => ({ rangeMin: t ? 15 : 127, rangeMax: t ? 15 : 127, precision: t ? 10 : 23 }),
      getContextAttributes: () => ({ antialias: false }),
    } as unknown as WebGL2RenderingContext;
    const cap = capacidadesWebgl(gl);
    expect(cap.renderer_sem_mascara).toBe('ANGLE (Qualcomm, Adreno (TM) 750)');
    expect(cap.extensoes).toEqual(['EXT_color_buffer_float', 'OES_texture_float_linear']);
    expect(cap.limites).toEqual({ MAX_TEXTURE_SIZE: 16384, MAX_SAMPLES: 4, MAX_VIEWPORT_DIMS: [16384, 16384] });
    expect((cap.precisao as Record<string, unknown>).frag_mediump).toEqual([15, 15, 10]);
    expect(cap.formatos_comprimidos).toBe(0);
    expect(JSON.parse(JSON.stringify(cap))).toEqual(cap);
  });

  it('WebGPU: só o adaptador (info, recursos, limites); sem gpu é null', async () => {
    expect(await capacidadesWebgpu({})).toBeNull();
    let pediuDevice = false;
    const adaptador = {
      info: { vendor: 'qualcomm', architecture: 'adreno-7xx', device: '', description: '' },
      features: new Set(['timestamp-query', 'float32-filterable']),
      limits: { maxTextureDimension2D: 16384, maxBufferSize: 268435456, outro: 1 },
      isFallbackAdapter: false,
      requestDevice: () => { pediuDevice = true; },
    };
    const r = await capacidadesWebgpu({ gpu: { requestAdapter: async () => adaptador } });
    expect(r).toEqual({
      adaptador: { vendor: 'qualcomm', architecture: 'adreno-7xx', device: '', description: '', fallback: false },
      recursos: ['float32-filterable', 'timestamp-query'],
      limites: { maxTextureDimension2D: 16384, maxBufferSize: 268435456 },
    });
    expect(pediuDevice).toBe(false);
    expect(await capacidadesWebgpu({ gpu: { requestAdapter: async () => null } })).toEqual({ adaptador: null });
    expect(await capacidadesWebgpu({ gpu: { requestAdapter: async () => { throw new Error('bloqueado'); } } })).toEqual({ erro: 'bloqueado' });
  });
});

describe('o lugar na série (B109)', () => {
  it('lê o ponto do mundo na janela, contado do canto dela, e a montanha pelo ponto', () => {
    const origem = [16, -32] as const, fila = Array<string>(80).fill('planicie');
    const janela = { origem, semente: 42, biomas: Array.from({ length: 80 }, () => [...fila]) };
    janela.biomas[5][3] = 'floresta';
    const campo = 1 + BIOMAS_TERRA.indexOf('planicie'), floresta = 1 + BIOMAS_TERRA.indexOf('floresta');
    expect([pesoDaMontanha(19.5, -26.5, 42), campo > 0, floresta > 0]).toEqual([0, true, true]);
    expect([lugarDaSerie(19.5, -26.5, janela), lugarDaSerie(18.5, -26.5, janela), lugarDaSerie(19.5, -33, janela)]).toEqual([floresta, campo, 0]);
    const [cx, cz] = centroDaMontanha();
    expect(lugarDaSerie(cx, cz, janela)).toBe(BIOMAS_TERRA.length + 2);
  });
});

/** O primeiro ponto do alto de uma montanha da semente 42. */
function centroDaMontanha(): [number, number] {
  for (let r = 0; r < 3000; r += 40) for (let a = 0; a < 6.28; a += 40 / Math.max(40, r)) {
    const x = r * Math.cos(a), z = r * Math.sin(a);
    if (pesoDaMontanha(x, z, 42) >= 0.5) return [x, z];
  }
  throw new Error('sem montanha');
}
