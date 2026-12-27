import { describe, expect, it } from 'vitest';
import calendario from '../../dados/calendario.json';
import climaJson from '../../dados/clima.json';
import cfgJson from '../../dados/mapa_testes.json';
import type { ResultadoMapa } from '../src/mapa_testes_view';
import { linhasDoResultado } from '../src/resultado_mapa_testes';
import { resumirEstresse, t95, type VisitaEstresse } from '../src/sim/estresse';
import { deslizarJanela } from '../src/sim/mapa/gerenciador';
import { HORA_SEGURA, duracaoPrevista, montarRoteiro, ordemDaRodada, saiuDaHora, todasAsEstacoes, trocarPiores, validarConfig, type ConfigMapaTestes, type LimitesEnsaio, type PassoMapa } from '../src/sim/mapa_testes';
import { Tempo } from '../src/sim/tempo';
import { SOL_BAIXO } from '../src/sombra_cache';
import { INTERCALADO_PADRAO } from '../src/teste_gpu';

const cfg = cfgJson as unknown as ConfigMapaTestes, v = cfg.versoes.limites, l = v.limites!, R = l.rodadas;
const estacao = (id: string) => todasAsEstacoes(cfg).find((e) => e.id === id)!;
const lugarDe = (id: string): string => cfg.estresse.find((e) => e.id === id)?.lugar ?? id;
/** As visitas, na ordem: o jogo sem esperar a tela no aquecimento (rodada nula) e nas rodadas. */
const visitas = (passos: readonly PassoMapa[]): { id: string; rodada: number | null }[] =>
  passos.flatMap((p) => (p.tipo === 'vazao' ? [{ id: p.estacao.id, rodada: p.rodada }] : []));

describe('TESTE DE LIMITES: as estações', () => {
  it('são sete, cada uma num lugar pesado já provado, com a cena que existe', () => {
    expect(validarConfig(cfg)).toEqual([]);
    expect(v.estacoes).toHaveLength(7);
    expect([...v.estacoes].sort()).toEqual(cfg.estresse.map((e) => e.id).sort());
    const climas = climaJson.forcar.map((o) => o.id);
    for (const e of cfg.estresse) {
      const lugar = cfg.estacoes.find((x) => x.id === e.lugar)!;
      // O lugar é dos piores do mundo (`estacoes_pesadas.test.ts` prova cada um), nunca o leve.
      expect(lugar, e.id).toBeDefined();
      expect(lugar.leve, e.id).toBeFalsy();
      expect(climas).toContain(e.cena.clima);
      expect(estacao(e.id)).toMatchObject({ x: lugar.x, z: lugar.z, yaw: lugar.yaw, cena: e.cena });
    }
  });

  it('ficam de fora os casos que o S24 mostrou leves: tempestade (sem sombra do sol), neve e o campo aberto', () => {
    for (const e of cfg.estresse) {
      expect(['tempestade', 'chuva', 'garoa', 'neve', 'nublado', 'neblina'], e.id).not.toContain(e.cena.clima);
      expect(e.cena.poca, e.id).toBeFalsy();
    }
  });

  it('cada tipo de peso tem a sua, e a de tudo junto é a mata com sol baixo, vento e fogo', () => {
    const cena = (id: string) => estacao(id).cena;
    expect(v.estacoes.filter((id) => cena(id).fogo)).toEqual(['e-fogo', 'e-tudo']);
    expect(v.estacoes.filter((id) => cena(id).cheia)).toEqual(['e-agua', 'e-montanha', 'e-noite']);
    expect(v.estacoes.filter((id) => cena(id).vagalumes)).toEqual(['e-noite']);
    expect(lugarDe('e-tudo')).toBe('mata');
    expect(cena('e-tudo')).toMatchObject({ clima: 'ventania', fogo: true });
  });

  it('nas de sol baixo o sol fica baixo, e ainda no céu, do começo ao fim de cada passo', () => {
    const tempo = new Tempo(calendario), limite = (Math.asin(SOL_BAIXO) * 180) / Math.PI;
    // A hora volta à da cena a cada 2 s (`saiuDaHora`): 17 s de relógio do jogo sobram.
    const horas = (17 * 24) / calendario.escala.segundos_reais_por_dia;
    const baixas = cfg.estresse.filter((e) => !['e-copas', 'e-noite'].includes(e.id));
    expect(baixas).toHaveLength(5);
    for (const e of baixas) for (const h of [0, horas / 2, horas]) {
      tempo.pularPara({ estacao: e.cena.mes!, diaDaEstacao: e.cena.dia ?? 14, hora: e.cena.hora! + h });
      const { elevacaoSol } = tempo.estado();
      expect(elevacaoSol, `${e.id} +${h.toFixed(2)} h`).toBeLessThan(limite);
      expect(elevacaoSol, `${e.id} +${h.toFixed(2)} h`).toBeGreaterThan(2);
    }
    // A mata de dia mede a sombra no ritmo do jogo comum; a noite, a da lua cheia.
    tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: estacao('e-copas').cena.hora! });
    expect(tempo.estado().elevacaoSol).toBeGreaterThan(45);
    tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 22 });
    expect(tempo.estado().iluminacaoLua).toBeGreaterThan(0.95);
  });
});

describe('TESTE DE LIMITES: as rodadas', () => {
  it('a ordem muda a cada rodada: ida, volta, salteada e a salteada de volta', () => {
    expect([0, 1, 2, 3].map((r) => ordemDaRodada(7, r))).toEqual([
      [0, 1, 2, 3, 4, 5, 6], [6, 5, 4, 3, 2, 1, 0], [0, 2, 4, 6, 1, 3, 5], [5, 3, 1, 6, 4, 2, 0],
    ]);
    for (const n of [1, 2, 3, 4, 6, 7, 9]) for (let r = 0; r < 4; r += 2) {
      const ida = ordemDaRodada(n, r), volta = ordemDaRodada(n, r + 1);
      expect([...ida].sort((a, b) => a - b), `${n}`).toEqual(Array.from({ length: n }, (_, i) => i));
      // No par, toda estação fica, na média, no meio do roteiro.
      for (let k = 0; k < n; k++) expect(ida.indexOf(k) + volta.indexOf(k)).toBe(n - 1);
    }
  });

  it('o aquecimento, as rodadas e as etapas da GPU, e o roteiro é o mesmo a cada vez', () => {
    const passos = montarRoteiro(cfg, 'limites'), { aquecer, firme } = l;
    expect(JSON.stringify(passos)).toBe(JSON.stringify(montarRoteiro(cfg, 'limites')));
    expect(passos.map((p) => p.tipo)).toEqual([...Array(1 + R * 7).fill('vazao'), ...Array(l.gpu.piores).fill('gpu')]);
    // O aquecimento: sem limite numa estação, do mínimo ao teto, até a carga fixa da GPU parar (o FPS não importa).
    expect(passos[0]).toMatchObject({
      rodada: null, estacao: { id: aquecer.estacao },
      plano: { trecho_ms: aquecer.trecho_s * 1000, total_ms: aquecer.min_s * 1000, firme: { trechos: aquecer.trechos, fps: null, carga: aquecer.carga_pct / 100, max_ms: aquecer.max_s * 1000 } },
    });
    // No S24 em economia de energia a GPU chega ao degrau em ~15 s: a cauda inteira do mínimo já está nele.
    expect(aquecer.min_s - aquecer.trechos * aquecer.trecho_s).toBeGreaterThanOrEqual(20);
    for (const p of passos.slice(1, 1 + R * 7)) expect(p).toMatchObject({ plano: { trecho_ms: l.trecho_s * 1000, firme: { trechos: firme.trechos, fps: firme.fps_pct! / 100, carga: firme.carga_pct / 100, max_ms: firme.max_s * 1000 } } });
    for (let r = 0; r < R; r++) expect(visitas(passos).filter((x) => x.rodada === r).map((x) => x.id)).toEqual(ordemDaRodada(7, r).map((k) => v.estacoes[k]));
  });

  it('o fogo de uma visita não suja a seguinte, sejam quais forem as três piores', () => {
    const ids = v.estacoes, passos = montarRoteiro(cfg, 'limites');
    for (const a of ids) for (const b of ids) for (const c of ids) if (new Set([a, b, c]).size === 3) {
      const lista = trocarPiores(passos, cfg, 'limites', [a, b, c]).map((p) => (p.tipo === 'corrida' ? '' : p.estacao.id));
      for (let i = 1; i < lista.length; i++) {
        const antes = lista[i - 1], agora = lista[i];
        // No mesmo lugar a janela não se refaz: o que queimou continua queimado e aceso.
        if (estacao(antes).cena.fogo) expect(lugarDe(agora), `${antes} → ${agora}`).not.toBe(lugarDe(antes));
      }
    }
  });

  it('na medida longa o sol não sai do lugar da cena', () => {
    expect([saiuDaHora(15.6, 15.6), saiuDaHora(15.6 + HORA_SEGURA / 2, 15.6), saiuDaHora(15.6 + HORA_SEGURA, 15.6), saiuDaHora(15.5, 15.6)]).toEqual([false, false, true, true]);
    // Na virada do dia a hora da cena fica antes da meia-noite.
    expect([saiuDaHora(0.05, 23.95), saiuDaHora(0.2, 23.95)]).toEqual([false, true]);
    // O que o sol anda nesse tempo não tira a estação de sol baixo do sol baixo (o teste das estações cobre 17 s, bem mais).
    expect(HORA_SEGURA * 16).toBeLessThan(17);
  });

  it('dura cerca de 6 minutos, em rodadas aos pares', () => {
    expect(duracaoPrevista(cfg, 'limites')).toBeGreaterThan(330);
    expect(duracaoPrevista(cfg, 'limites')).toBeLessThanOrEqual(390);
    // O que falta dos passos que nem começaram: tudo no começo, sem o aquecimento depois dele, nada no fim.
    const n = montarRoteiro(cfg, 'limites').length, falta = (i: number): number => duracaoPrevista(cfg, 'limites', i);
    expect([falta(0), falta(n)]).toEqual([duracaoPrevista(cfg, 'limites'), 0]);
    expect(falta(0) - falta(1)).toBeGreaterThan(l.aquecer.min_s);
    // Aos pares, toda estação fica, na média, no meio da rodada: o calor de uma rodada não favorece nenhuma.
    expect(R % 2).toBe(0);
    const passos = visitas(montarRoteiro(cfg, 'limites'));
    for (const id of v.estacoes) {
      const vez = Array.from({ length: R }, (_, r) => passos.filter((x) => x.rodada === r).findIndex((x) => x.id === id));
      expect(vez.reduce((s, x) => s + x, 0) / R, id).toBe(3);
    }
  });

  it('as etapas da GPU vão às piores que a rodada achou, com o que pesa em cada tipo de cena, e as de fogo por último', () => {
    const passos = montarRoteiro(cfg, 'limites'), gpu = (ps: PassoMapa[]) => ps.flatMap((p) => (p.tipo === 'gpu' ? [p] : []));
    expect(gpu(passos)).toHaveLength(l.gpu.piores);
    const achadas = trocarPiores(passos, cfg, 'limites', ['e-fogo', 'e-noite', 'e-montanha', 'e-sombra']);
    expect(gpu(achadas).map((p) => p.estacao.id)).toEqual(['e-noite', 'e-montanha', 'e-fogo']);
    expect(achadas.filter((p) => p.tipo !== 'gpu')).toEqual(passos.filter((p) => p.tipo !== 'gpu'));
    expect(gpu(achadas).every((p) => p.teto_s === l.gpu.teto_s && p.etapas === l.gpu.etapas[p.estacao.id])).toBe(true);
    for (const id of v.estacoes) {
      const etapas = l.gpu.etapas[id];
      expect(etapas, id).toEqual(expect.arrayContaining(['sombra', 'passe-final']));
      expect(etapas.includes('agua'), id).toBe(!!estacao(id).cena.cheia);
      expect(etapas.includes('particulas'), id).toBe(!!estacao(id).cena.fogo);
      // Com o quadro de 20 ms do S24 na economia de energia, 16 blocos de 3 quadros de 2 desenhos por etapa: cabem antes do teto.
      expect((etapas.length * INTERCALADO_PADRAO.blocos * 3 * 2 * 20) / 1000, id).toBeLessThan(l.gpu.teto_s);
    }
  });

  it('os dados quebrados não abrem o roteiro', () => {
    const torto = (f: (c: ConfigMapaTestes, l: LimitesEnsaio) => void): string[] => {
      const c = structuredClone(cfg);
      f(c, c.versoes.limites.limites!);
      return validarConfig(c);
    };
    expect(torto((_, q) => { q.rodadas = 1; })).toEqual(['limites: rodadas']);
    expect(torto((_, q) => { q.rodadas = 3; })).toEqual(['limites: rodadas']);
    expect(torto((_, q) => { q.aquecer.estacao = 'nenhuma'; })).toEqual(['limites: firme']);
    expect(torto((_, q) => { q.firme.trechos = 1; })).toEqual(['limites: firme']);
    expect(torto((_, q) => { q.firme.max_s = q.medir_s - 1; })).toEqual(['limites: firme']);
    expect(torto((_, q) => { q.firme.degrau_pct = 0; })).toEqual(['limites: firme']);
    expect(torto((_, q) => { q.aquecer.max_s = q.aquecer.min_s - 1; })).toEqual(['limites: firme']);
    expect(torto((_, q) => { q.aquecer.carga_pct = 0; })).toEqual(['limites: firme']);
    expect(torto((_, q) => { q.gpu.piores = 8; })).toEqual(['limites: piores']);
    // Qualquer uma pode sair entre as piores: todas têm etapas.
    expect(torto((_, q) => { delete q.gpu.etapas['e-noite']; })).toEqual(['limites: etapas de e-noite']);
    expect(torto((_, q) => { q.gpu.etapas['e-noite'] = ['agua', 'agua']; })).toEqual(['limites: etapas de e-noite']);
    expect(torto((c) => { c.estresse[0].lugar = 'nenhum'; })).toContain('estação repetida ou sem lugar');
    expect(torto((c) => { c.estresse[0].id = 'mata'; })).toContain('estação repetida ou sem lugar');
    expect(torto((c) => { c.estresse[0].cena = {} as never; })).toEqual(['estação e-sombra']);
  });

  it('o salto de uma estação para a outra cai sempre na mesma janela, venha de onde vier', () => {
    const lugares = cfg.estacoes;
    for (const para of lugares) {
      const origens = new Set(lugares.filter((de) => de !== para).map((de) => {
        // A janela em que ela estava no lugar de antes, e o salto dali.
        const a = deslizarJanela(0, 0, de.x, de.z, 24), d = deslizarJanela(a.origemX, a.origemZ, para.x - a.origemX, para.z - a.origemZ, 24);
        return `${d.origemX},${d.origemZ}`;
      }));
      expect([...origens], para.id).toHaveLength(1);
    }
  });
});

describe('TESTE DE LIMITES: o FPS de cada estação e a margem', () => {
  const tabela = (porEstacao: Record<string, number[]>): VisitaEstresse[] =>
    Object.entries(porEstacao).flatMap(([estacao, f]) => f.map((fps, rodada) => ({ estacao, rodada, fps })));
  /** Sem a lista, as estações do roteiro são as que têm visita. */
  const resumo = (visitas: VisitaEstresse[], estacoes = visitas.map((x) => x.estacao)) => resumirEstresse(visitas, estacoes);

  it('o que o aparelho perde de uma rodada para a outra sai da margem', () => {
    // Três estações, e cada rodada 5% mais lenta que a anterior em todas: nenhum ruído.
    const r = resumo(tabela({ a: [100, 95, 90.25], b: [60, 57, 54.15], c: [80, 76, 72.2] }))!;
    expect(r.estacoes.map((e) => e.estacao)).toEqual(['b', 'c', 'a']);
    expect(r.rodada_pct).toEqual([0, -5, -9.7]);
    expect([r.ruido_pct, r.margem_pct]).toEqual([0, 0]);
    expect(r.estacoes[2]).toMatchObject({ fps: 95, faixa: [95, 95], rodadas: [100, 95, 90.3] });
  });

  it('o ruído vira margem, a mesma parte do FPS em todas', () => {
    const r = resumo(tabela({ a: [100, 104, 96], b: [60, 58, 62], c: [80, 80, 80] }))!;
    expect(r.rodadas).toEqual([0, 1, 2]);
    expect(r.ruido_pct!).toBeGreaterThan(2);
    expect(r.ruido_pct!).toBeLessThan(5);
    // 4 graus de liberdade: t = 2,776, sobre a raiz das 3 rodadas.
    expect(r.margem_pct!).toBeCloseTo(100 * (Math.exp((2.776 * Math.log(1 + r.ruido_pct! / 100)) / Math.sqrt(3)) - 1), 0);
    for (const e of r.estacoes) {
      expect(e.faixa![0]).toBeLessThan(e.fps);
      expect(e.faixa![1]).toBeGreaterThan(e.fps);
      expect(e.faixa![1] / e.fps).toBeCloseTo(1 + r.margem_pct! / 100, 2);
    }
  });

  it('rodada pela metade fica de fora; uma só não tem margem; sem nenhuma, não há resultado', () => {
    const meia = resumo([...tabela({ a: [100, 98], b: [60, 59] }), { estacao: 'a', rodada: 2, fps: 30 }])!;
    expect(meia.rodadas).toEqual([0, 1]);
    expect(meia.estacoes.find((e) => e.estacao === 'a')!.rodadas).toEqual([100, 98]);
    const uma = resumo(tabela({ a: [100], b: [60] }))!;
    expect([uma.margem_pct, uma.ruido_pct, uma.estacoes[0].faixa]).toEqual([null, null, null]);
    expect(resumo([])).toBeNull();
    expect(resumo([{ estacao: 'a', rodada: 0, fps: 0 }])).toBeNull();
    // Parado no meio da primeira rodada: as estações que faltam são do roteiro, e a rodada não fechou.
    expect(resumo(tabela({ a: [100], b: [60] }), ['a', 'b', 'c'])).toBeNull();
    expect(resumo(tabela({ a: [100, 98], b: [60], c: [80, 79] }), ['a', 'b', 'c'])!.rodadas).toEqual([0]);
    expect(resumo([], [])).toBeNull();
    // Conta à mão, 2 estações e 2 rodadas (1 grau, t = 12,706): o que sobra é ln 2 / 2, e a margem, t × isso / √2.
    const mao = resumo(tabela({ a: [100, 200], b: [100, 100] }).reverse())!;
    expect([mao.rodadas, mao.ruido_pct, mao.margem_pct]).toEqual([[0, 1], 41.4, 2150.6]);
    // Uma estação só: o que varia entre as rodadas é ruído.
    expect(resumo(tabela({ a: [100, 90, 110] }))!.margem_pct!).toBeGreaterThan(10);
    expect([t95(0), t95(1), t95(12), t95(18), t95(30), t95(200)]).toEqual([Infinity, 12.706, 2.179, 2.101, 2.042, 1.96]);
    for (let g = 2; g <= 31; g++) expect(t95(g), `${g}`).toBeLessThan(t95(g - 1));
  });

  const real = (fps: number) => ({ fps, fps_5pc: fps - 8, quadros: 600, s: 10, espera_gpu_pct: 20, cpu_ms: 5 });
  const visita = (estacao: string, rodada: number | null, fps: number, x: object = {}) =>
    ({ estacao, rodada, rotulo: estacao.toUpperCase(), aviso: null, firmou: true, no_degrau: true, relogio: 0.4, trechos: [{ t_s: 12 }], real: real(fps), provados: 9, enviados_na_prova: 9, ...x });
  const SEIS = [visita('a', 0, 100), visita('b', 0, 60), visita('b', 1, 54, { firmou: false }), visita('a', 1, 92, { relogio: 0.55, no_degrau: false }), visita('a', 2, 88, { aviso: 'a cena está sem fogo' }), visita('b', 2, 53)];
  const tela = (visitas: typeof SEIS, x: object = {}) => linhasDoResultado({
    estado: 'fim', motivo: null, roteiro: 'limites', duracao_s: 370, energia: { economia: 'ligada' }, visitas, gpu: [], aparelho: { carga_gpu_ms: 1.4, carga_cpu_ms: 0.6 },
    resumo: resumo(visitas.flatMap((v) => (v.rodada === null ? [] : [{ estacao: v.estacao, rodada: v.rodada, fps: v.real.fps }])), ['a', 'b']), ...x,
  } as unknown as ResultadoMapa);
  const texto = (s: ReturnType<typeof tela>): string => s.flatMap((x) => [x.titulo, x.destaque ?? '', ...x.linhas]).join('\n');

  it('a tela diz o FPS de cada caso, as rodadas, a faixa e quanto confiar', () => {
    const s = tela([visita('a', null, 120, { firmou: false, trechos: [{ t_s: 60 }, { t_s: 152.4 }] }), ...SEIS]), t = texto(s);
    expect(s.map((x) => x.titulo)).toEqual(['B', 'A', 'QUANTO CONFIAR', 'PARA COMPARAR CELULARES']);
    // A meta é de 75: 56 e 93 FPS.
    expect(s.slice(0, 2).map((x) => [x.destaque, x.corDestaque])).toEqual([['56 FPS', 'vermelho'], ['93 FPS', 'verde']]);
    expect(t).toMatch(/em cada rodada: 60 · 54 · 53 \(entre \d+ e \d+, com 95% de confiança\)/);
    expect(t).toContain('nos 5% piores quadros: 45 FPS');
    expect(t).toMatch(/a CPU trabalha 5,0 ms por quadro\n {3}e espera a GPU em 20% do tempo/);
    expect(s[0].linhas).toContain('⚠ na rodada 2 o FPS não firmou');
    // Fora do relógio do aquecimento a visita não se compara, firme ou não.
    expect(s[1].linhas).toContain('⚠ na rodada 2 a GPU ficou noutro relógio que o do aquecimento: não compare este caso');
    expect(s[1].linhas).toContain('⚠ cena errada na rodada 3: a cena está sem fogo');
    expect(t).toMatch(/margem de cada caso: [\d,]+% para mais ou para menos/);
    expect(t).toContain('entre dois testes, diferença menor que 5% não quer dizer nada');
    expect(t).toContain('cada rodada em relação à primeira: 0% · −9% · −12%');
    expect(t).toContain('⚠ o celular esquentou: a última rodada ficou 12% mais lenta');
    expect(t).toContain('antes de medir, esquentou por 152 s\n   ⚠ o relógio da GPU não parou: o celular ainda esquentava');
    expect(t).toContain('relógio da GPU nas medidas: de 40% a 55% do mais alto');
    expect(t).toContain('GPU 1,40 ms · CPU 0,60 ms');
    expect(t).not.toContain('chegaram ao fim');
    expect(texto(tela([visita('b', 0, 60, { provados: 8 }), visita('a', 0, 70)]))).toContain('⚠ na rodada 1 a GPU contou 8 de 9 quadros');
    // Menos de meio por cento não ganha sinal.
    expect(texto(tela(SEIS, { resumo: { ...resumo(tabela({ a: [100, 98], b: [60, 59] }))!, rodada_pct: [0, -0.3, 0.4] } }))).toContain('primeira: 0% · 0% · 0%');
  });

  it('sem a economia de energia o número não ganha a cor da meta', () => {
    for (const energia of [{ economia: 'desligada' }, { economia: 'não informada' }, null]) expect(tela(SEIS, { energia }).map((x) => x.corDestaque)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('nos piores, o que pesa: a parte do quadro, a sombra com o redesenho, e o que não deu para dizer', () => {
    const pesa = [{ id: 'sombra', rotulo: 'sombra do sol', ms: 4.2, pct: 21.4, por_redesenho_ms: 7 }, { id: 'copas', rotulo: 'copas', ms: 3, pct: 15, tela_ms: 2.5, sombra_ms: 0.5, por_redesenho_ms: 4 }];
    const gpu = [{ estacao: 'b', aviso: 'ela ficou a 5 m do lugar', estado: 'interrompido', motivo: 'a tela girou', nao_medidas: ['plantas'], pesa, resultado: { etapas: [{ id: 'chao', rotulo: 'chão', dif_ms: 1, pct: 2, faixa_ms: [-15, 9] }] } }];
    const [b, a] = tela(SEIS, { gpu });
    expect(b.linhas).toContain('o que mais pesa na GPU:\n   sombra do sol: 21% (4,2 ms; 7,0 cada vez que se refaz)\n   copas: 15% (3,0 ms: 2,5 na tela e 0,5 na sombra; 4,0 cada vez que a sombra se refaz)\n   (na tela, a copa pesa mais que isso: sem ela, a grama e o chão de baixo\n   passam a custar. Com água à vista pode pesar menos: o teste refaz o\n   reflexo toda vez.\n   A sombra dela também está na do sol)');
    // Sem a medida da tela não há o que ler nela.
    expect(tela(SEIS, { gpu: [{ ...gpu[0], pesa: [{ ...pesa[1], tela_ms: null }] }] })[0].linhas).toContain('o que mais pesa na GPU:\n   copas: 15% (3,0 ms: na tela, sem medida certa e 0,5 na sombra; 4,0 cada vez que a sombra se refaz)');
    expect(tela(SEIS, { gpu: [{ ...gpu[0], pesa: [{ ...pesa[1], sombra_ms: null, por_redesenho_ms: undefined }] }] })[0].linhas.join('\n')).toContain('copas: 15% (3,0 ms: 2,5 na tela e na sombra, sem medida certa)\n');
    // Sem a sombra medida, a porcentagem é um mínimo, e só quando há o que descontar.
    const minimo = (sombra_refeita: number | null, etapas: object[]): boolean => tela(SEIS, { gpu: [{ ...gpu[0], sombra_refeita, resultado: { etapas } }] })[0].linhas.some((l) => l.includes('um mínimo'));
    const sombra = { id: 'sombra', rotulo: 'sombra', dif_ms: 7, pct: 30, faixa_ms: [6, 8] };
    expect([minimo(0.1, [sombra]), minimo(null, []), minimo(0.1, []), minimo(0.1, [{ ...sombra, faixa_ms: [-1, 19] }]), minimo(0.1, [{ ...sombra, dif_ms: 0.1, faixa_ms: [-0.1, 0.3] }])]).toEqual([false, false, true, true, false]);
    for (const l of ['sem conclusão: chão', 'não deu tempo: plantas', '⚠ parou no meio do que pesa: a tela girou', '⚠ cena errada no que pesa: ela ficou a 5 m do lugar']) expect(b.linhas).toContain(l);
    expect(a.linhas.join('\n')).not.toContain('pesa');
    expect(tela(SEIS, { gpu: [{ ...gpu[0], pesa: [] }] })[0].linhas).toContain('o que pesa: nenhuma parte foi medida');
  });

  it('interrompido: só as rodadas inteiras entram, e a tela avisa; sem nenhuma, não inventa número', () => {
    expect(tela([visita('b', 0, 60)]).map((x) => x.linhas[0])).toEqual(['nenhuma rodada chegou ao fim: sem resultado', expect.stringContaining('conta fixa')]);
    const cortado = tela(SEIS.filter((v) => v.rodada! < 2 || v.estacao === 'a'));
    expect(cortado.at(-2)!.linhas).toContain('⚠ só 2 de 3 rodadas chegaram ao fim e entraram na conta');
    expect(cortado[0].linhas[0]).toContain('em cada rodada: 60 · 54');
    // Uma rodada só: o FPS de cada caso, sem faixa, sem margem e sem ruído.
    const uma = tela(SEIS.filter((v) => v.rodada === 0));
    expect(uma.at(-2)!.linhas.slice(0, 1)).toEqual(['⚠ uma rodada só: sem margem de erro']);
    expect(uma[0].linhas[0]).toBe('em cada rodada: 60');
  });
});
