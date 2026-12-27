import { afterEach, describe, expect, it, vi } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import cfgJson from '../../dados/mapa_testes.json';
import terrenosJson from '../../dados/terrenos.json';
import calendarioJson from '../../dados/calendario.json';
import climaJson from '../../dados/clima.json';
import folhagemJson from '../../dados/folhagem.json';
import superficieJson from '../../dados/superficie.json';
import { Clima, opcoesDeForcar } from '../src/sim/clima';
import { Superficie } from '../src/sim/superficie';
import { superficieDepoisDe } from '../src/sim/superficie_volta';
import { Tempo } from '../src/sim/tempo';
import { completarSha, opcaoDoEnsaio, opcoesDaGpu, type ResultadoMapa } from '../src/mapa_testes_view';
import { gerarVegetacaoDaJanela, mundoDaJanela } from '../src/mundo_chunks';
import { QUADROS_DA_ETAPA } from '../src/leitura_teste_agua';
import { linhasDoResultado } from '../src/resultado_mapa_testes';
import { Corpo, type Defs } from '../src/sim/corpo';
import { MARGEM_JANELA } from '../src/sim/mapa/gerenciador';
import { gerarJanela } from '../src/sim/mapa/janela';
import {
  FORA_DO_JOGO, FaseParada, cantoDaJanela, cenaErrada,doPiorAoMelhor, duracaoPrevista, engasgosDaCorrida, maisCaras, montarRoteiro, naoConclui, quedaPorCalor, resumirMapa, validarConfig,
  type Coletas, ColetasPorQuadro, type ConfigMapaTestes, type DetalheDoEngasgo, type PassoMapa, type QuadroCorrida, type Versao,
} from '../src/sim/mapa_testes';
import type { Mundo, Terrenos } from '../src/sim/mundo';
import { potencialDe } from '../src/sim/potencial';
import { Rng } from '../src/sim/rng';
import { v2, type Vec2 } from '../src/sim/vec';
import { INTERCALADO_PADRAO } from '../src/teste_gpu';
import { TESTES_LIGA_DESLIGA } from '../src/testes_versao';

const cfg = cfgJson as unknown as ConfigMapaTestes;
const nome = (p: PassoMapa): string => (p.tipo === 'corrida' ? 'corrida' : `${p.tipo === 'gpu' ? 'gpu:' : ''}${p.estacao.id}${p.tipo === 'estacao' && p.repete ? ':de novo' : ''}`);

describe('MAPA DE TESTES: os dados e o roteiro', () => {
  it('a janela do ensaio nasce na grade dos chunks com o ponto longe da borda', () => {
    for (const v of [-888.5, -0.1, 0, 7.9, 63.3, 599.1]) {
      const [x] = cantoDaJanela(v, 0, 80);
      expect(Math.abs(x % 16)).toBe(0);
      expect(v - x).toBeGreaterThanOrEqual(32);
      expect(v - x).toBeLessThanOrEqual(48);
    }
    expect(cantoDaJanela(40, 72, 80)).toEqual([0, 32]);
  });

  it('os dados valem: mata no 3×, climas e opções que existem', () => {
    expect(validarConfig(cfg)).toEqual([]);
    expect(cfg.sub_bosque).toBe(3);
    expect(validarConfig({ ...cfg, sub_bosque: 4 })).toContain('sub_bosque');
    const climas = climaJson.forcar.map((o) => o.id);
    for (const l of [...cfg.estacoes, cfg.corrida]) expect(climas).toContain(l.cena.clima);
    for (const param of cfg.opcoes) expect(TESTES_LIGA_DESLIGA.map((t) => t.param)).toContain(param);
  });

  it('as opções do mapa ligam no ensaio; as outras ficam no padrão', () => {
    for (const t of TESTES_LIGA_DESLIGA) expect(opcaoDoEnsaio(t.chave)).toBe(cfg.opcoes.includes(t.param) ? '1' : null);
    expect(opcaoDoEnsaio('galapago-vida')).toBeNull();
  });

  it('completo: todas as estações, a corrida, a GPU em sete e a primeira de novo', () => {
    const r = montarRoteiro(cfg, 'completo').map(nome), g = cfg.versoes.completo.gpu.map((x) => `gpu:${x.estacao}`);
    expect(g).toEqual(['gpu:pedras', 'gpu:alto', 'gpu:encosta', 'gpu:vagalumes', 'gpu:margem', 'gpu:lago', 'gpu:outono']);
    expect(r).toEqual([...cfg.versoes.completo.estacoes, 'corrida', ...g, `${cfg.versoes.completo.estacoes[0]}:de novo`]);
    expect([...cfg.versoes.completo.estacoes].sort()).toEqual(cfg.estacoes.map((e) => e.id).sort());
  });

  it('rápido: as três piores, a GPU nelas e a primeira de novo', () => {
    const tres = cfg.versoes.rapido.gpu.map((x) => x.estacao);
    const ida = [...tres].reverse();
    expect(ida).toEqual(['outono', 'margem', 'encosta']);
    expect(montarRoteiro(cfg, 'rapido').map(nome)).toEqual([...ida, ...tres.map((e) => `gpu:${e}`), `${ida[0]}:de novo`]);
  });

  it('toda estação tem o quadro vazio, que diz quanto sobra sem dono; a beira onde há água; o espelho na frente, onde há rio ou lago à vista; o outono, em mais blocos', () => {
    const passos = montarRoteiro(cfg, 'completo').filter((p) => p.tipo === 'gpu'), de = (id: string) => passos.find((p) => p.estacao.id === id)!;
    // Entre as três primeiras: o teto de tempo não a deixa de fora.
    for (const v of Object.values(cfg.versoes).slice(0, 2)) for (const g of v.gpu) expect(g.etapas.slice(0, 3)).toContain('quadro-vazio');
    for (const id of ['pedras', 'alto', 'vagalumes', 'margem', 'lago']) expect(de(id).etapas).toContain('moitas');
    for (const id of ['encosta', 'vagalumes', 'margem', 'lago', 'outono']) expect(de(id).etapas).toContain('passe-final');
    for (const id of ['lago', 'pedras', 'vagalumes']) expect(de(id).etapas[0]).toBe('agua-espelho');
    // Na cheia ninguém lê o espelho: ali essas duas mediriam zero.
    for (const v of Object.values(cfg.versoes)) for (const g of v.gpu) if (cfg.estacoes.find((e) => e.id === g.estacao)!.cena.cheia) {
      for (const e of ['agua-reflexo-ceu', 'agua-espelho']) expect(g.etapas).not.toContain(e);
    }
    expect(opcoesDaGpu(de('outono'))).toEqual({ tetoMs: 34_000, cargas: 8, intercalado: { ...INTERCALADO_PADRAO, blocos: 32 } });
    expect(opcoesDaGpu(de('lago'))).toEqual({ tetoMs: 18_000, cargas: 8, intercalado: INTERCALADO_PADRAO });
    const torto = structuredClone(cfg);
    torto.versoes.completo.gpu[0].blocos = 30;
    expect(validarConfig(torto)).toEqual(['completo: blocos de pedras']);
    torto.versoes.completo.gpu[0].blocos = 0;
    expect(validarConfig(torto)).toEqual(['completo: blocos de pedras']);
    torto.versoes.completo.gpu[0].blocos = 4;
    expect(validarConfig(torto)).toEqual([]);
  });

  it('dura até ~10 min o completo e ~2 min e meio o rápido', () => {
    // No aparelho sai ~35 s acima da conta.
    // 21 s são da CPU do desenho (`medida_cpu`), 1,5 s por estação: a medida nova não pode passar de 30.
    // 32 s são de levar a GPU ao relógio cheio antes de cada medida dela.
    expect(duracaoPrevista(cfg, 'completo')).toBeLessThanOrEqual(490 + 21 + 32);
    // Sem a CPU do desenho a conta daria ~520.
    expect(duracaoPrevista(cfg, 'completo')).toBeGreaterThan(530);
    expect(duracaoPrevista(cfg, 'rapido')).toBeLessThanOrEqual(140 + 6 + 8);
    // A primeira descansa antes de medir: o aparelho acabou de abrir o mundo.
    const [a, b] = montarRoteiro(cfg, 'completo');
    expect(a.tempos.aquecer_s).toBeGreaterThanOrEqual(b.tempos.aquecer_s + 5);
    // Todo passo que mede a GPU a aquece; o da prova no navegador, não.
    for (const v of ['completo', 'rapido'] as const) for (const p of montarRoteiro(cfg, v)) expect(p.tempos.aquecer_gpu_s).toBeGreaterThan(1.5);
  });

  it('água: só o TESTE DE GPU, nos três lugares do estudo, e cada etapa começa antes do teto', () => {
    const passos = montarRoteiro(cfg, 'agua');
    expect(passos.map(nome)).toEqual(['gpu:lago', 'gpu:vagalumes', 'gpu:mata']);
    // O quadro em rajada do S20 FE (ms) em cada um: 32 blocos de 3 quadros de 2 desenhos por etapa, depois de 3 s da referência longa.
    const RAJADA: Record<string, number> = { lago: 69.6, vagalumes: 76.6, mata: 45.1 };
    for (const p of passos) if (p.tipo === 'gpu') {
      expect(opcoesDaGpu(p)).toMatchObject({ prontoMaxMs: 20_000, intercalado: { ...INTERCALADO_PADRAO, blocos: 32 } });
      expect((p.blocos! / 2) * INTERCALADO_PADRAO.quadros).toBe(QUADROS_DA_ETAPA);
      const porEtapa = (p.blocos! * 3 * 2 * RAJADA[p.estacao.id]) / 1000;
      // Sobram 5 s para compilar os programas novos.
      expect(3 + porEtapa * (p.etapas.length - 1) + 5, p.estacao.id).toBeLessThan(p.teto_s);
    }
    // A primeira chega com o aparelho acabando de abrir o mundo.
    expect(passos[0].tempos.aquecer_s).toBeGreaterThanOrEqual(passos[1].tempos.aquecer_s + 5);
    expect(duracaoPrevista(cfg, 'agua')).toBeGreaterThan(200);
    expect(duracaoPrevista(cfg, 'agua')).toBeLessThanOrEqual(310);
    // Pedaço de outra não conta em dobro nas mais caras.
    const e = (id: string) => ({ id, rotulo: id, dif_ms: 9, pct: 9, faixa_ms: [8, 10] as [number, number] });
    expect(maisCaras([{ estacao: 'lago', etapas: ['agua', 'agua-enxuta', 'agua-lastro', 'agua-1-3', 'agua-1-4', 'agua-troca', 'copas', 'copa-sem-furo'].map(e) }]).map((x) => x.id)).toEqual(['agua', 'copas']);
    const vazio = structuredClone(cfg);
    vazio.versoes.agua.gpu = [];
    expect(validarConfig(vazio)).toEqual(['agua sem estações']);
  });

  it('o roteiro é o mesmo a cada vez, e o curto corre poucos quadros', () => {
    for (const v of ['completo', 'rapido', 'curto'] as Versao[]) expect(JSON.stringify(montarRoteiro(cfg, v))).toBe(JSON.stringify(montarRoteiro(cfg, v)));
    const c = montarRoteiro(cfg, 'curto').find((p) => p.tipo === 'corrida');
    expect(c?.tipo === 'corrida' && c.corrida.max_quadros).toBe(cfg.versoes.curto.max_quadros_corrida);
  });

  it('a corrida passa por várias janelas', () => {
    const js = new Set([[cfg.corrida.x, cfg.corrida.z], ...cfg.corrida.ate].map(([x, z]) => `${Math.floor(x / 32)},${Math.floor(z / 32)}`));
    expect(js.size).toBeGreaterThanOrEqual(5);
  });
});

describe('MAPA DE TESTES: as contas', () => {
  it('percentis e resumo', () => {
    const cem = resumirMapa(Array.from({ length: 100 }, (_, i) => i + 1))!;
    expect(cem).toMatchObject({ p50_ms: 50, p95_ms: 95, p99_ms: 99 });
    const r = resumirMapa([16, 16, 17, 40, 16])!;
    expect(r).toMatchObject({ quadros: 5, p50_ms: 16, pior_ms: 40, media_ms: 21, acima_34: 0.2, acima_17: 0.2 });
    expect(resumirMapa([])).toBeNull();
  });

  it('a cena errada se diz: longe, sem carregar, leve demais; na de referência, pesada demais', () => {
    const e = cfg.estacoes[0], leve = cfg.estacoes.find((x) => x.leve)!, bom = { chamadas: e.esperado.chamadas, triangulos: e.esperado.triangulos };
    expect(cenaErrada(e, bom, 0, false, {})).toBeNull();
    expect(cenaErrada(e, bom, 5, false, {})).toContain('5 m');
    expect(cenaErrada(e, bom, 0, true, {})).toContain('carregar');
    expect(cenaErrada(e, { ...bom, triangulos: 1000 }, 0, false, {})).toContain('triângulos');
    expect(cenaErrada(e, { ...bom, chamadas: 1 }, 0, false, {})).toContain('chamadas');
    expect(cenaErrada(leve, { chamadas: 1, triangulos: 1 }, 0, false, {})).toBeNull();
    expect(cenaErrada(leve, { chamadas: 9999, triangulos: 1 }, 0, false, {})).toContain('até');
    // O motivo da estação tem de estar na cena.
    const fogo = cfg.estacoes.find((x) => x.cena.fogo)!, b = { chamadas: 9999, triangulos: 9e6 };
    expect(cenaErrada(fogo, b, 0, false, { queimando: 0 })).toContain('sem fogo');
    expect(cenaErrada(fogo, b, 0, false, { queimando: 5 })).toBeNull();
  });

  it('do pior ao melhor, sem as que não mediram', () => {
    // O FPS da tela é o mesmo; a folga é que ordena.
    const m = (id: string, gpu: number | null) => ({ id, quadro: resumirMapa([16.7]), potencial: gpu === null ? null : potencialDe([5], [gpu]) });
    expect(doPiorAoMelhor([m('a', 8), m('b', 15), m('c', null)]).map((x) => x.id)).toEqual(['b', 'a']);
    // Presos em 60 pela trava, o que caiu mais na tela vem antes.
    const t = (id: string, ms: number) => ({ id, quadro: resumirMapa([ms]), potencial: potencialDe([5], [10], { media_ms: ms, p95_ms: ms }) });
    expect(doPiorAoMelhor([t('c', 20), t('d', 30)]).map((x) => x.id)).toEqual(['d', 'c']);
  });

  it('as mais caras: cada etapa onde pesou mais, sem o pedaço junto do todo, sem ruído nem comparação', () => {
    const e = (id: string, dif_ms: number, faixa_ms: [number, number] = [1, 9]) => ({ id, rotulo: id, dif_ms, pct: dif_ms, faixa_ms });
    const r = maisCaras([
      { estacao: 'x', etapas: [e('agua', 9), e('agua-luz', 8), e('grama', 3), e('ceu', 5, [-1, 6]), e('zoom-perto', 20), e('lobo', -2)] },
      { estacao: 'y', etapas: [e('grama', 6), e('agua-luz', 4)] },
    ]);
    expect(r.map((x) => [x.id, x.estacao, x.ms])).toEqual([['agua', 'x', 9], ['grama', 'y', 6], ['agua-luz', 'y', 4]]);
    // A sombra vale pela fração dos quadros em que o jogo a refaz.
    expect(maisCaras([{ estacao: 'x', sombra_refeita: 0.5, etapas: [e('sombra', 8), e('grama', 5)] }]).map((x) => [x.id, x.ms, x.por_redesenho_ms])).toEqual([['grama', 5, undefined], ['sombra', 4, 8]]);
    expect(maisCaras([{ estacao: 'x', sombra_refeita: 0.25, etapas: [e('sombra-objetos', 8), e('sombra-lobo', 1)] }]).map((x) => [x.id, x.ms, x.por_redesenho_ms])).toEqual([['sombra-objetos', 2, 8], ['sombra-lobo', 1, undefined]]);
    // Na lista, a copa é pedaço do que projeta; sozinha, também só pesa quando a sombra se refaz.
    expect(maisCaras([{ estacao: 'x', sombra_refeita: 0.5, etapas: [e('sombra-objetos', 8), e('sombra-copas', 4)] }]).map((x) => x.id)).toEqual(['sombra-objetos']);
    expect(maisCaras([{ estacao: 'x', sombra_refeita: 0.5, etapas: [e('sombra-copas', 4)] }]).map((x) => [x.id, x.ms, x.por_redesenho_ms])).toEqual([['sombra-copas', 2, 4]]);
    expect(maisCaras([{ estacao: 'x', etapas: Array.from({ length: 9 }, (_, i) => e(`e${i}`, i + 1)) }])).toHaveLength(5);
  });

  it('não conclusivo: a faixa cruza o zero e é larga', () => {
    // Do aparelho: chão −15 a 9, plantas −14 a 17.
    expect([[-15, 9], [-14, 17], [-0.2, 0.3], [2, 9], [-9, -2]].map((f) => naoConclui({ faixa_ms: f as [number, number] }))).toEqual([true, true, false, false, false]);
  });

  it('engasgos: por troca, com o trabalho que mais pesou, e no ritmo do aparelho', () => {
    const q = (ms: number, trabalho_ms: number, maior: string): QuadroCorrida => ({ ms, trabalho_ms, maior, maior_ms: trabalho_ms });
    const qs = Array.from({ length: 100 }, () => q(16, 5, 'desenho'));
    qs[20] = q(80, 70, 'montagem: grama');
    qs[22] = q(60, 50, 'montagem: grama');
    qs[40] = q(70, 60, 'corpo');
    qs[70] = q(90, 5, 'desenho');
    const r = engasgosDaCorrida(qs, [21, 72]);
    expect(r).toMatchObject({ trocas: 2, engasgos: 4, por_troca: [3, 1], pior_ms: 90 });
    expect(r.trabalhos).toEqual([{ nome: 'montagem: grama', engasgos: 2, pior_ms: 80 }, { nome: FORA_DO_JOGO, engasgos: 1, pior_ms: 90 }, { nome: 'corpo', engasgos: 1, pior_ms: 70 }]);
    // Cada engasgo é da troca mais perto, antes ou depois dela.
    expect(engasgosDaCorrida(qs, [10, 45, 69]).por_troca).toEqual([2, 1, 1]);
    // Onde todo quadro leva 40 ms, 40 ms não é engasgo.
    expect(engasgosDaCorrida(Array.from({ length: 20 }, () => q(40, 5, 'desenho')), []).engasgos).toBe(0);
    expect(engasgosDaCorrida([], [])).toMatchObject({ engasgos: 0, trocas: 0, pior_ms: 0 });
  });

  it('cada engasgo sai com o detalhe dele, o tempo desde a troca e o trabalho do quadro anterior', () => {
    const q = (ms: number, trabalho_ms = 5): QuadroCorrida => ({ ms, trabalho_ms, maior: 'render', maior_ms: 4 });
    const d = (programas: number): DetalheDoEngasgo => ({ fases: { render: 4 }, programas, envios: 3, kb: 7, buffers: 2, texturas: 0, gl_ms: 1.234, longas: [{ nome: 'drawElements', ms: 0.567, programa: 'copa' }], vao: { ms: 2.345, de: 'uniform1f', ate: 'drawElements' }, depois_gl_ms: 5.678, desenho: { cena: 3 }, coletas: { todas: 2, grandes: 1 }, antes: { atraso_ms: 44.44, depois_gl_ms: 46.66, msg_worker: 45.55, coletas: { todas: 1, grandes: 0 } }, faltam_chunks: 1, preparo: null });
    const qs = Array.from({ length: 50 }, () => q(10));
    qs[4] = q(33.33, 6);
    qs[19] = q(10, 8);
    qs[20] = q(40);
    qs[23] = q(50, 45);
    // O 30 passa de 25 ms, mas não do ritmo pedido adiante; o detalhe dele sobra e não sai.
    const r = engasgosDaCorrida(qs, [20], new Map([[4, d(0)], [20, d(1)], [23, d(2)], [30, d(9)]]));
    expect(r.engasgos).toBe(3);
    expect(r.quadros.map((e) => [e.t_ms, e.desde_troca_ms, e.troca, e.programas, e.trabalho_antes_ms])).toEqual([[40, null, 0, 0, 5], [223, 0, 0, 1, 8], [283, 60, 0, 2, 5]]);
    expect(r.quadros[0]).toMatchObject({ ms: 33.3, trabalho_ms: 6, maior: 'render', fases: { render: 4 }, envios: 3, kb: 7, buffers: 2, gl_ms: 1.2, longas: [{ nome: 'drawElements', ms: 0.6, programa: 'copa' }], vao: { ms: 2.3, de: 'uniform1f', ate: 'drawElements' }, depois_gl_ms: 5.7, desenho: { cena: 3 }, coletas: { todas: 2, grandes: 1 }, antes: { atraso_ms: 44.4, depois_gl_ms: 46.7, msg_worker: 45.6, coletas: { todas: 1, grandes: 0 } }, faltam_chunks: 1, preparo: null });
    // Todos contam; o detalhe para nos 60 primeiros.
    const muitos = Array.from({ length: 300 }, (_, i) => ({ ...qs[0], ms: i % 4 ? 16 : 50 }));
    const teto = engasgosDaCorrida(muitos, [], new Map(muitos.map((_, i) => [i, d(i)])));
    expect([teto.engasgos, teto.quadros.length]).toEqual([75, 60]);
    // Sem troca nenhuma, e sem detalhe, o engasgo só conta.
    expect(engasgosDaCorrida(qs, [], new Map([[4, d(0)]]))).toMatchObject({ engasgos: 3, quadros: [{ desde_troca_ms: null, troca: null }] });
  });

  it('a coleta de memória é do quadro em que o aviso chegou, e a corrida diz em quantos houve alguma', () => {
    const n = (todas: number, grandes: number): Coletas => ({ todas, grandes }), c = new ColetasPorQuadro(n(5, 1));
    // Duas no 1º quadro, uma delas grande; nenhuma no 2º; uma pequena no 3º.
    expect([n(7, 2), n(7, 2), n(8, 2), n(8, 2)].map((t) => c.quadro(t))).toEqual([n(2, 1), n(0, 0), n(1, 0), n(0, 0)]);
    expect(c.resumo()).toEqual({ todas: 3, grandes: 1, quadros_com: 2 });
  });

  it('a corrida cabe no tempo dela', () => {
    const { corrida: c } = cfg, pts: [number, number][] = [[c.x, c.z], ...c.ate];
    const m = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
    // ~5,8 m/s de corrida no chão firme.
    expect(m / 5.8).toBeLessThan(c.max_s);
  });

  // O mundo muda, e uma pedra nova no caminho para a corrida no meio: aí a rota pede outra (um caminho da montanha se corre inteiro).
  it('ela corre a rota até o fim, com os pulos, trocando de janela', () => {
    const { corrida: c, semente } = cfg, PX = 32, DT = 1 / 60, anda = (v: number): number => (v < MARGEM_JANELA ? -16 : v > 80 - MARGEM_JANELA ? 16 : 0);
    const janela = (x: number, z: number): Mundo => { const m = gerarJanela(x, z, semente); return mundoDaJanela(m, terrenosJson as unknown as Terrenos, gerarVegetacaoDaJanela(m)); };
    let ox = Math.floor(c.x / 16) * 16 - 32, oz = Math.floor(c.z / 16) * 16 - 32, mundo = janela(ox, oz), trocas = 0, s = 0, falta = Infinity;
    const corpo = new Corpo(acoesJson as unknown as Defs), local = (x: number, z: number): Vec2 => v2((x - ox) * PX, (z - oz) * PX);
    corpo.rng = new Rng(1);
    corpo._autoEspera = 1e9;
    corpo.porEm(local(c.x, c.z));
    const pontos = [[c.x, c.z] as [number, number], ...c.ate].flatMap(([x, z], i, l) => {
      const [ax, az] = l[Math.max(0, i - 1)], n = Math.ceil(Math.hypot(x - ax, z - az));
      return Array.from({ length: n }, (_, k) => local(ax + ((x - ax) * (k + 1)) / n, az + ((z - az) * (k + 1)) / n));
    });
    corpo.comandar({ acao: 'mover', alvo: pontos[pontos.length - 1], pontos }, mundo, []);
    corpo.comandar({ acao: 'segurar' }, mundo, []);
    const [fx, fz] = c.ate[c.ate.length - 1];
    for (let pulo = c.pulo_s; s < c.max_s && falta > 2 && corpo.emRota(); s += DT) {
      corpo.passo(DT, mundo, []);
      if (s >= pulo) { pulo += c.pulo_s; corpo.comandar({ acao: 'pular' }, mundo, []); }
      const dx = anda(corpo.pos.x / PX), dz = anda(corpo.pos.y / PX);
      if (dx || dz) { ox += dx; oz += dz; mundo = janela(ox, oz); corpo.rebasear(dx * PX, dz * PX); trocas++; }
      falta = Math.hypot(corpo.pos.x / PX + ox - fx, corpo.pos.y / PX + oz - fz);
    }
    expect(falta, `parou aos ${s.toFixed(1)} s`).toBeLessThanOrEqual(2);
    expect(trocas).toBeGreaterThan(6);
  }, 60_000);

  it('o calor é a queda do potencial da primeira estação', () => {
    expect(quedaPorCalor({ potencial: potencialDe([20], []) }, { potencial: potencialDe([25], []) })).toEqual({ frio: 50, quente: 40, queda_pct: 20, incerto: true, relogio: null, corrigido: null });
    expect(quedaPorCalor({ potencial: potencialDe([20], []) }, null)).toBeNull();
  });

  it('a tela: lista, aviso de cena errada, custos, calor e engasgos; e aguenta um resultado parcial', () => {
    const base = { estado: 'fim', motivo: null, roteiro: 'completo', duracao_s: 400, medidas: [] };
    const cheio = {
      ...base,
      do_pior_ao_melhor: [{ estacao: 'outono', rotulo: 'OUTONO', potencial: potencialDe([9], [20]), cor: 'vermelho', fps: 22.4, fps_1pc: 15, aviso: '3 mil triângulos' }],
      mais_caras: [{ id: 'grama', rotulo: 'grama', ms: 9.5, pct: 30, estacao: 'outono' }, { id: 'sombra', rotulo: 'sombra', ms: 4, pct: 9, estacao: 'outono', por_redesenho_ms: 8 }],
      calor: { frio: 50, quente: 41, queda_pct: 18 }, energia: { carregando: true },
      gpu: [{ estacao: 'outono', aviso: 'ela ficou a 5 m do lugar', nao_medidas: ['plantas'], resultado: { etapas: [{ id: 'chao', rotulo: 'chão', dif_ms: 1, pct: 2, faixa_ms: [-15, 9] }] } }],
      corrida: { s: 40, aviso: 'parou a 9 m do fim', ...engasgosDaCorrida([{ ms: 90, trabalho_ms: 80, maior: 'grama', maior_ms: 70 }], [0]) },
    } as unknown as ResultadoMapa;
    const t = linhasDoResultado(cheio), tudo = t.flatMap((x) => [x.titulo, ...x.linhas]).join('\n');
    expect(t).toHaveLength(4);
    expect(t[0].cores).toEqual(['vermelho']);
    for (const parte of ['OUTONO: 50 (50) · folga -20%', 'limita: GPU · CPU 9,0 · GPU 20,0 ms · na tela 22 FPS (1% pior 15)', 'cena errada: 3 mil triângulos', 'grama: 9,5 ms em OUTONO', 'sombra: 4,0 ms por quadro em média (8,0 por redesenho) em OUTONO', '50 → 41 FPS potencial (caiu 18%)', 'carregador',
      'cena errada em OUTONO: ela ficou a 5 m', 'não conclusivo em OUTONO: chão', 'não deu tempo em OUTONO: plantas', 'parou a 9 m do fim']) expect(tudo).toContain(parte);
    const incerta = { ...cheio, do_pior_ao_melhor: [{ ...(cheio.do_pior_ao_melhor as object[])[0], potencial: potencialDe([9], [51.1], { media_ms: 16.6, p95_ms: 16.8 }), cor: 'incerto' }] } as unknown as ResultadoMapa;
    expect(linhasDoResultado(incerta)[0].linhas[0]).toContain('60 ou mais · MEDIDA INCERTA');
    expect(linhasDoResultado({ ...base, do_pior_ao_melhor: [], mais_caras: [], calor: null, energia: null, corrida: null } as unknown as ResultadoMapa)).toHaveLength(1);
  });

  it('fase parada: aquece até pronto e os mínimos, descarta e mede', () => {
    const f = new FaseParada({ aquecer_s: 1, aquecer_quadros: 2, aquecer_max_s: 5, medir_s: 1, medir_quadros: 3, aquecer_gpu_s: 0 });
    const fases: string[] = [];
    let t = 0;
    for (let i = 0; i < 40 && f.fase !== 'fim'; i++, t += 100) fases.push(f.quadro(t, t >= 1500));
    expect(fases.slice(0, 15).every((x) => x === 'aquecer')).toBe(true);
    expect(fases[15]).toBe('medir');
    expect(fases.at(-1)).toBe('fim');
    expect(f.descartados).toBe(15);
    expect(f.semPronto).toBe(false);
    // Nunca pronto: sai no máximo e marca.
    const g = new FaseParada({ aquecer_s: 0, aquecer_quadros: 0, aquecer_max_s: 1, medir_s: 0, medir_quadros: 1, aquecer_gpu_s: 0 });
    let k = 0;
    while (g.fase === 'aquecer' && k < 100) g.quadro(k++ * 100, false);
    expect(g.semPronto).toBe(true);
  });
});


describe('o SHA do resultado', () => {
  afterEach(() => vi.unstubAllGlobals());
  const comSite = async (site: () => Promise<unknown>, versao: unknown): Promise<unknown> => {
    vi.stubGlobal('fetch', async () => ({ json: site }));
    const r = await completarSha({ mapa_testes: { formato: 1, versao, estado: 'fim' } });
    expect(r).toMatchObject({ mapa_testes: { formato: 1, versao, estado: 'fim' } });
    return (r.mapa_testes as { sha: unknown }).sha;
  };

  it('é o do build que rodou: publicação nova no meio do roteiro deixa sem SHA', async () => {
    const publicado = async () => ({ versao: '0.1.8', sha: 'abc123', run: 1, ref: 'main' });
    expect(await comSite(publicado, '0.1.8')).toBe('abc123');
    expect(await comSite(publicado, '0.1.7')).toBeNull();
  });

  it('sem carimbo do CI ou sem rede fica sem SHA', async () => {
    expect(await comSite(async () => ({ versao: '0.1.8' }), '0.1.8')).toBeNull();
    expect(await comSite(async () => ({ sha: 'abc123' }), undefined)).toBeNull();
    expect(await comSite(async () => { throw new Error('offline'); }, '0.1.8')).toBeNull();
  });
});

it('o chão da estação pega o clima dela: neve cobre, chuva molha, sol seca', () => {
  const chao = (id: string): { neve: number; umidade: number; copa: number } => {
    const op = opcoesDeForcar(climaJson as never).find((o) => o.id === id)!;
    const clima = new Clima(climaJson as never), tempo = new Tempo(calendarioJson as never);
    clima.forcar(op.estado, op.frioC);
    tempo.pularPara({ estacao: op.estacao, diaDaEstacao: 14, hora: op.hora });
    const s = new Superficie(superficieJson as never, { largura: 4, altura: 4, celulas: [] });
    const copa = superficieDepoisDe(s, clima.atualizar(tempo.estado()), op.estacao, 24, folhagemJson as never);
    const { neve, umidade } = s.amostrar(superficieJson.origem.x0 + 1, superficieJson.origem.z0 + 1);
    return { neve, umidade, copa };
  };
  const neve = chao('neve'), chuva = chao('chuva'), limpo = chao('limpo');
  expect(neve.neve).toBeGreaterThan(0.8);
  expect(neve.copa).toBeGreaterThan(0.8);
  expect(chuva.umidade).toBeGreaterThan(limpo.umidade + 0.3);
  expect([limpo.neve, limpo.copa, chuva.neve]).toEqual([0, 0, 0]);
});
