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
import { completarSha, opcaoDoEnsaio, type ResultadoMapa } from '../src/mapa_testes_view';
import { gerarVegetacaoDaJanela, mundoDaJanela } from '../src/mundo_chunks';
import { linhasDoResultado } from '../src/resultado_mapa_testes';
import { Corpo, type Defs } from '../src/sim/corpo';
import { MARGEM_JANELA, cantoDaJanela } from '../src/sim/mapa/gerenciador';
import { gerarJanela } from '../src/sim/mapa/janela';
import {
  COLETA, ColetasPorQuadro, FORA_DO_JOGO, FaseParada, Perdidos, cenaErrada, doPiorAoMelhor, duracaoPrevista, engasgosDaCorrida, montarRoteiro, naoConclui, oQuePesa, resumirMapa, seguraORitmo, travadaMs, travadasDe, validarConfig,
  type Coletas, type ConfigMapaTestes, type DetalheDoEngasgo, type PassoMapa, type QuadroCorrida, type Versao,
} from '../src/sim/mapa_testes';
import type { Mundo, Terrenos } from '../src/sim/mundo';
import { RITMOS } from '../src/sim/ritmo_quadros';
import { Rng } from '../src/sim/rng';
import { v2, type Vec2 } from '../src/sim/vec';
import { TESTES_LIGA_DESLIGA } from '../src/testes_versao';

const cfg = cfgJson as unknown as ConfigMapaTestes;
const nome = (p: PassoMapa): string => (p.tipo === 'corrida' ? 'corrida' : p.estacao.id);

describe('TESTE GERAL: os dados e o roteiro', () => {
  it('a janela do ensaio nasce na grade dos chunks com o ponto longe da borda', () => {
    for (const v of [-888.5, -0.1, 0, 7.9, 63.3, 599.1]) {
      const [x] = cantoDaJanela(v, 0);
      expect(Math.abs(x % 16)).toBe(0);
      expect(v - x).toBeGreaterThanOrEqual(32);
      expect(v - x).toBeLessThanOrEqual(48);
    }
    expect(cantoDaJanela(40, 72)).toEqual([0, 32]);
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

  it('passa uma vez por todas as estações no ritmo normal e acaba na corrida, em cerca de 4 minutos', () => {
    const r = montarRoteiro(cfg, 'geral');
    expect(r.map(nome)).toEqual([...cfg.versoes.geral.estacoes, 'corrida']);
    expect([...cfg.versoes.geral.estacoes].sort()).toEqual(cfg.estacoes.map((e) => e.id).sort());
    expect(new Set(r.map((p) => p.tipo))).toEqual(new Set(['estacao', 'corrida']));
    expect(duracaoPrevista(cfg, 'geral')).toBeGreaterThan(200);
    expect(duracaoPrevista(cfg, 'geral')).toBeLessThanOrEqual(240);
    // A primeira descansa antes de medir: o aparelho acabou de abrir o mundo.
    expect(r[0].tempos.aquecer_s).toBeGreaterThanOrEqual(r[1].tempos.aquecer_s + 5);
    // Uma travada por minuto ainda aparece: são pelo menos 60 s medidos parado, e a corrida.
    expect(r.reduce((s, p) => s + (p.tipo === 'estacao' ? p.tempos.medir_s : 0), 0)).toBeGreaterThanOrEqual(60);
    const vazio = structuredClone(cfg);
    vazio.versoes.geral.estacoes = [];
    expect(validarConfig(vazio)).toEqual(['geral sem estações']);
  });


  it('o roteiro é o mesmo a cada vez, e o curto corre poucos quadros', () => {
    for (const v of Object.keys(cfg.versoes) as Versao[]) expect(JSON.stringify(montarRoteiro(cfg, v))).toBe(JSON.stringify(montarRoteiro(cfg, v)));
    const c = montarRoteiro(cfg, 'geralCurto').find((p) => p.tipo === 'corrida');
    expect(c?.tipo === 'corrida' && c.corrida.max_quadros).toBe(cfg.versoes.geralCurto.max_quadros_corrida);
  });

  it('a corrida passa por várias janelas', () => {
    const js = new Set([[cfg.corrida.x, cfg.corrida.z], ...cfg.corrida.ate].map(([x, z]) => `${Math.floor(x / 32)},${Math.floor(z / 32)}`));
    expect(js.size).toBeGreaterThanOrEqual(5);
  });
});

describe('TESTE GERAL: as contas', () => {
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

  it('segurou o ritmo: 95% dos quadros nele; só a média é quase; nem ela, não', () => {
    const q = (media_ms: number, p95_ms: number) => ({ media_ms, p95_ms });
    expect([q(16.6, 16.8), q(17, 33.3), q(18.2, 33.3)].map((x) => seguraORitmo(x))).toEqual(['sim', 'quase', 'não']);
    expect([q(33.3, 33.4), q(40, 50)].map((x) => seguraORitmo(x, RITMOS[30]))).toEqual(['sim', 'não']);
  });

  it('do que mais perde quadros ao que menos perde, sem os que não mediram', () => {
    // A parte dos quadros, e não quantos: onde o jogo anda devagar cabem menos quadros nos mesmos segundos.
    const m = (id: string, ms: number[], perdidos: number) => ({ id, quadro: resumirMapa(ms), perdidos: { perdidos } });
    const cem = Array(100).fill(16.7) as number[], dez = Array(10).fill(33.3) as number[];
    expect(doPiorAoMelhor([m('a', cem, 12), m('b', dez, 9), m('c', [], 0), m('d', cem, 0), m('e', dez, 0)]).map((x) => x.id)).toEqual(['b', 'a', 'e', 'd']);
  });

  it('o que pesa: do mais caro ao mais barato, sem o que é ruído, e a sombra pela fração em que o jogo a refaz', () => {
    const e = (id: string, dif_ms: number, faixa_ms: [number, number] = [1, 9]) => ({ id, rotulo: id, dif_ms, pct: 2 * dif_ms, faixa_ms });
    expect(oQuePesa([e('grama', 3), e('ceu', 5, [-1, 6]), e('agua', 9), e('lobo', -2)]).map((x) => [x.id, x.ms, x.pct])).toEqual([['agua', 9, 18], ['grama', 3, 6]]);
    expect(oQuePesa([e('sombra', 8), e('grama', 5)], 0.5)).toEqual([{ id: 'grama', rotulo: 'grama', ms: 5, pct: 10 }, { id: 'sombra', rotulo: 'sombra', ms: 4, pct: 8, por_redesenho_ms: 8 }]);
    // O remendo do lobo é de todo quadro; sem saber a fração, o redesenho inteiro.
    expect(oQuePesa([e('sombra-objetos', 8), e('sombra-lobo', 1)], 0.25).map((x) => [x.id, x.ms])).toEqual([['sombra-objetos', 2], ['sombra-lobo', 1]]);
    expect(oQuePesa([e('sombra', 8)], null)[0]).toEqual({ id: 'sombra', rotulo: 'sombra', ms: 8, pct: 16 });
    expect(oQuePesa(Array.from({ length: 9 }, (_, i) => e(`e${i}`, i + 1)))).toHaveLength(4);
  });

  it('a travada é de três quadros do ritmo ou mais, e a causa diz o que houve quando o jogo não trabalhou', () => {
    expect([travadaMs(RITMOS[60]), travadaMs(RITMOS[30])].map((x) => Number(x.toFixed(1)))).toEqual([45.8, 91.7]);
    const de = (ms: number, trabalho_ms: number, fases: Record<string, number>, msg_worker = 0, grandes = 0) => {
      const p = new Perdidos();
      p.quadro({ ms, trabalho_ms, maior: 'vida', maior_ms: trabalho_ms }, () => ({ fases, antes: { msg_worker, coletas: { todas: grandes, grandes } }, faltam_chunks: 0, preparo: null }));
      const { perdidos, travadas, culpado } = p.resultado();
      return [perdidos, travadas, culpado];
    };
    expect(de(33.3, 30, {})).toEqual([1, 0, 'vida']);
    expect(de(50, 5, {})).toEqual([1, 1, FORA_DO_JOGO]);
    expect(de(50, 5, { gc_grande: 1 })).toEqual([1, 1, COLETA]);
    // A mensagem do Worker só leva a culpa se ocupou a maior parte do que passou fora do jogo.
    expect(de(50, 5, { msg_worker: 30 })).toEqual([1, 1, 'msg_worker']);
    expect(de(50, 5, { msg_worker: 2, gc_grande: 1 })).toEqual([1, 1, COLETA]);
    // A parada antes do quadro também alarga o intervalo dele, sozinha ou somada ao que veio depois.
    expect([de(61, 5, {}, 44), de(61, 5, { msg_worker: 15 }, 15), de(61, 5, {}, 10)].map((x) => x[2])).toEqual(['msg_worker', 'msg_worker', FORA_DO_JOGO]);
    expect(de(61, 5, {}, 0, 1)).toEqual([1, 1, COLETA]);
    // O trabalho do jogo foi o maior: a coleta no mesmo intervalo não o desculpa.
    expect(de(50, 40, { gc_grande: 1 })).toEqual([1, 1, 'vida']);
  });

  it('as travadas dos lugares e da corrida saem juntas, da maior para a menor, com o total também das que não couberam', () => {
    const p = new Perdidos();
    for (let k = 0; k < 100; k++) p.quadro({ ms: k % 10 ? 50 : 30, trabalho_ms: 5, maior: 'render', maior_ms: 3 }, () => ({ fases: {}, antes: { msg_worker: 0, coletas: { todas: 0, grandes: 0 } }, faltam_chunks: 0, preparo: null }));
    const qs = Array.from({ length: 30 }, (_, i): QuadroCorrida => ({ ms: i === 12 ? 90 : 16, trabalho_ms: i === 12 ? 80 : 5, maior: 'janela', maior_ms: 70 }));
    const d = { fases: {}, gl_ms: 0, longas: [], vao: null, depois_gl_ms: 0, antes: { atraso_ms: 0, depois_gl_ms: 0, msg_worker: 0, coletas: { todas: 0, grandes: 0 } } } as unknown as DetalheDoEngasgo;
    const t = travadasDe([{ estacao: 'mata', perdidos: p.resultado() }, { estacao: 'campo', perdidos: null }], engasgosDaCorrida(qs, [10], new Map([[12, d]])));
    expect(t.total).toBe(91);
    expect(t.quais[0]).toEqual({ estacao: null, t_ms: 192, ms: 90, culpado: 'janela', desde_troca_ms: 32 });
    expect(t.quais[1]).toMatchObject({ estacao: 'mata', ms: 50, culpado: FORA_DO_JOGO, desde_troca_ms: null });
    expect(t.quais.every((x) => x.ms > travadaMs(RITMOS[60]))).toBe(true);
    expect(travadasDe([], null)).toEqual({ total: 0, quais: [] });
    // Rente ao limiar, o total e a lista contam os mesmos.
    for (const ritmo of [RITMOS[60], RITMOS[30]]) for (let ms = travadaMs(ritmo) - 0.2; ms < travadaMs(ritmo) + 0.2; ms += 0.01) {
      const rente = new Perdidos(ritmo);
      rente.quadro({ ms, trabalho_ms: 5, maior: 'render', maior_ms: 3 }, () => ({ fases: {}, antes: { msg_worker: 0, coletas: { todas: 0, grandes: 0 } }, faltam_chunks: 0, preparo: null }));
      const { total, quais } = travadasDe([{ estacao: 'mata', perdidos: rente.resultado() }], null, ritmo);
      expect(quais, String(ms)).toHaveLength(total);
    }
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
    expect(r).toMatchObject({ trocas: 2, engasgos: 4, travadas: 4, por_troca: [3, 1], pior_ms: 90 });
    expect(r.trabalhos).toEqual([{ nome: 'montagem: grama', engasgos: 2, pior_ms: 80 }, { nome: FORA_DO_JOGO, engasgos: 1, pior_ms: 90 }, { nome: 'corpo', engasgos: 1, pior_ms: 70 }]);
    // Cada engasgo é da troca mais perto, antes ou depois dela.
    expect(engasgosDaCorrida(qs, [10, 45, 69]).por_troca).toEqual([2, 1, 1]);
    // Onde todo quadro leva 40 ms, 40 ms não é engasgo.
    expect(engasgosDaCorrida(Array.from({ length: 20 }, () => q(40, 5, 'desenho')), [])).toMatchObject({ engasgos: 0, perdidos: 20 });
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

  it('a tela: se segurou, os lugares, as travadas com a causa em português e a corrida; e aguenta um resultado parcial', () => {
    const lugar = (estacao: string, segurou: string, x: object = {}) => ({ estacao, rotulo: estacao.toUpperCase(), segurou, fps: 60.1, fps_1pc: 58, quadros: 300, perdidos: 0, travadas: 0, culpado: null, aviso: null, ...x });
    const corrida = { s: 40, aviso: 'parou a 9 m do fim', segurou: 'quase', quadro: { quadros: 2400 }, ...engasgosDaCorrida([...Array.from({ length: 9 }, () => ({ ms: 16, trabalho_ms: 5, maior: 'render', maior_ms: 3 })), { ms: 90, trabalho_ms: 80, maior: 'montagem: plantio', maior_ms: 70 }], [0]) };
    const base = { estado: 'fim', motivo: null, roteiro: 'geral', duracao_s: 230, energia: { economia: 'ligada' } };
    const cheio = {
      ...base, corrida,
      do_pior_ao_melhor: [lugar('mata', 'não', { fps: 48.2, perdidos: 60, travadas: 2, culpado: 'ceu', aviso: '3 mil triângulos' }), lugar('campo', 'sim')],
      travadas: { total: 14, quais: [{ estacao: 'mata', t_ms: 2100, ms: 116.4, culpado: COLETA, desde_troca_ms: null }, ...Array.from({ length: 12 }, () => ({ estacao: null, t_ms: 9000, ms: 90, culpado: 'montagem: plantio', desde_troca_ms: 300 }))] },
    } as unknown as ResultadoMapa;
    const s = linhasDoResultado(cheio), tudo = s.flatMap((x) => [x.titulo, ...x.linhas]).join('\n');
    expect(s.map((x) => x.titulo)).toEqual(['SEGUROU OS 60?', 'OS LUGARES, DO PIOR AO MELHOR', 'AS TRAVADAS (o jogo parou por 3 quadros ou mais)', 'A CORRIDA PELA MONTANHA']);
    expect([s[0].destaque, s[0].corDestaque, s[1].cores]).toEqual(['NÃO', 'vermelho', ['vermelho', 'verde']]);
    for (const parte of ['1 de 2 lugares firmes · corrida: quase firme', 'perdeu 61 quadros de 3000 (2,0%) · 14 travadas', '1. MATA: 48 FPS · perdeu 60 quadros\n   2 travadas · mais por céu e clima\n   ⚠ cena errada: 3 mil triângulos', '2. CAMPO: 60 FPS · nenhum quadro perdido',
      '116 ms · MATA, aos 2 s\n   limpeza da memória', '90 ms · na corrida, aos 9 s, 0,3 s depois de trocar de trecho\n   montagem do mundo (plantio)', 'e mais 2', 'parou a 9 m do fim', 'montagem do mundo (plantio): 1 (o pior, 90 ms)']) expect(tudo).toContain(parte);
    // Os lugares firmes não escondem a corrida que não segurou.
    const naCorrida = linhasDoResultado({ ...base, corrida: { ...corrida, segurou: 'não' }, do_pior_ao_melhor: [lugar('campo', 'sim')], travadas: { total: 0, quais: [] } } as unknown as ResultadoMapa);
    expect([naCorrida[0].destaque, naCorrida[0].corDestaque]).toEqual(['NÃO', 'vermelho']);
    const bom = linhasDoResultado({ ...base, corrida: null, do_pior_ao_melhor: [lugar('campo', 'sim')], travadas: { total: 0, quais: [] } } as unknown as ResultadoMapa);
    expect([bom[0].destaque, bom[0].linhas[0], bom[2].linhas, bom.length]).toEqual(['SIM', '1 de 1 lugar firme', ['nenhuma'], 3]);
    expect(linhasDoResultado({ ...base, configuracao: { limite_quadros: 30 }, corrida: null, do_pior_ao_melhor: [], travadas: { total: 0, quais: [] } } as unknown as ResultadoMapa)).toEqual([{ titulo: 'SEGUROU OS 30?', linhas: ['nenhum lugar foi medido'] }]);
  });


  it('fase parada: aquece até pronto e os mínimos, descarta e mede', () => {
    const f = new FaseParada({ aquecer_s: 1, aquecer_quadros: 2, aquecer_max_s: 5, medir_s: 1, medir_quadros: 3 });
    const fases: string[] = [];
    let t = 0;
    for (let i = 0; i < 40 && f.fase !== 'fim'; i++, t += 100) fases.push(f.quadro(t, t >= 1500));
    expect(fases.slice(0, 15).every((x) => x === 'aquecer')).toBe(true);
    expect(fases[15]).toBe('medir');
    expect(fases.at(-1)).toBe('fim');
    expect(f.descartados).toBe(15);
    expect(f.semPronto).toBe(false);
    // Nunca pronto: sai no máximo e marca.
    const g = new FaseParada({ aquecer_s: 0, aquecer_quadros: 0, aquecer_max_s: 1, medir_s: 0, medir_quadros: 1 });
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
