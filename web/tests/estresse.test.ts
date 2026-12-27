import { describe, expect, it } from 'vitest';
import calendario from '../../dados/calendario.json';
import climaJson from '../../dados/clima.json';
import cfgJson from '../../dados/mapa_testes.json';
import type { ResultadoMapa } from '../src/mapa_testes_view';
import { linhasDoResultado } from '../src/resultado_mapa_testes';
import { resumirEstresse, t95, type VisitaEstresse } from '../src/sim/estresse';
import { deslizarJanela } from '../src/sim/mapa/gerenciador';
import { duracaoPrevista, montarRoteiro, ordemDaRodada, todasAsEstacoes, validarConfig, type ConfigMapaTestes, type PassoMapa } from '../src/sim/mapa_testes';
import { Tempo } from '../src/sim/tempo';
import { SOL_BAIXO } from '../src/sombra_cache';

const cfg = cfgJson as unknown as ConfigMapaTestes, v = cfg.versoes.estresse, R = v.vazao!.rodadas!;
const estacao = (id: string) => todasAsEstacoes(cfg).find((e) => e.id === id)!;
const lugarDe = (id: string): string => cfg.estresse.find((e) => e.id === id)?.lugar ?? id;
/** As visitas, na ordem: cada uma é a estação parada e, logo depois, o jogo sem esperar a tela. */
const visitas = (passos: readonly PassoMapa[]): { id: string; rodada: number }[] =>
  passos.flatMap((p) => (p.tipo === 'vazao' ? [{ id: p.estacao.id, rodada: p.rodada! }] : []));

describe('MAPA DE ESTRESSE: as estações', () => {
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
    // O passo mais longo: acalmar, medir e as cargas fixas, com folga (s), no relógio do jogo.
    const passoS = v.vazao!.acalmar_s + v.vazao!.estacoes[0].medir_s + v.tempos.aquecer_s + 4;
    const horas = (passoS * 24) / calendario.escala.segundos_reais_por_dia;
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

describe('MAPA DE ESTRESSE: as rodadas', () => {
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

  it('cada rodada visita todas, parada e depois sem esperar a tela, e o roteiro é o mesmo a cada vez', () => {
    const passos = montarRoteiro(cfg, 'estresse');
    expect(JSON.stringify(passos)).toBe(JSON.stringify(montarRoteiro(cfg, 'estresse')));
    expect(passos).toHaveLength(R * 7 * 2);
    passos.forEach((p, i) => {
      expect(p.tipo).toBe(i % 2 ? 'vazao' : 'estacao');
      if (i % 2 && p.tipo === 'vazao') expect([p.estacao.id, p.rodada]).toEqual([(passos[i - 1] as typeof p).estacao.id, (passos[i - 1] as typeof p).rodada]);
    });
    for (let r = 0; r < R; r++) {
      const ids = visitas(passos).filter((x) => x.rodada === r).map((x) => x.id);
      expect(ids).toEqual(ordemDaRodada(7, r).map((k) => v.estacoes[k]));
    }
    // Só a primeira de todas descansa a mais.
    expect(passos.filter((p) => p.tempos.aquecer_s > v.tempos.aquecer_s)).toHaveLength(1);
  });

  it('o fogo de uma visita não suja a seguinte', () => {
    const lista = visitas(montarRoteiro(cfg, 'estresse'));
    for (let i = 1; i < lista.length; i++) {
      const antes = lista[i - 1].id, agora = lista[i].id;
      // No mesmo lugar a janela não se refaz: o que queimou continua queimado e aceso.
      if (estacao(antes).cena.fogo) expect(lugarDe(agora), `${antes} → ${agora}`).not.toBe(lugarDe(antes));
    }
  });

  it('dura cerca de 10 minutos, em rodadas aos pares', () => {
    expect(duracaoPrevista(cfg, 'estresse')).toBeGreaterThan(570);
    expect(duracaoPrevista(cfg, 'estresse')).toBeLessThanOrEqual(660);
    // Aos pares, toda estação fica, na média, no meio da rodada: o calor de uma rodada não favorece nenhuma.
    expect(R % 2).toBe(0);
    const passos = visitas(montarRoteiro(cfg, 'estresse'));
    for (const id of v.estacoes) {
      const vez = Array.from({ length: R }, (_, r) => passos.filter((x) => x.rodada === r).findIndex((x) => x.id === id));
      expect(vez.reduce((s, x) => s + x, 0) / R, id).toBe(3);
    }
  });

  it('os dados quebrados não abrem o roteiro', () => {
    const torto = (f: (c: ConfigMapaTestes) => void): string[] => {
      const c = structuredClone(cfg);
      f(c);
      return validarConfig(c);
    };
    expect(torto((c) => { c.versoes.estresse.vazao!.rodadas = 1; })).toEqual(['estresse: rodadas']);
    expect(torto((c) => { c.versoes.estresse.vazao!.rodadas = 3; })).toEqual(['estresse: rodadas']);
    expect(torto((c) => { c.versoes.estresse.vazao!.estacoes[0].depois = true; })).toEqual(['estresse: rodadas']);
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

describe('MAPA DE ESTRESSE: o FPS de cada estação e a margem', () => {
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

  it('a tela diz o FPS de cada lugar, a faixa, as rodadas e quanto confiar', () => {
    const real = (fps: number, limita: 'CPU' | 'GPU') => ({ fps, fps_5pc: fps - 8, fps_comeco: fps, fps_fim: fps, queda_pct: 0, quadros: 600, s: 10, limita, espera_gpu_pct: 20, cpu_ms: 5 });
    const lugar = (estacao: string, rodada: number, fps: number, limita: 'CPU' | 'GPU' = 'GPU', aviso: string | null = null) =>
      ({ estacao, rodada, rotulo: estacao.toUpperCase(), aviso, real: real(fps, limita), comparado: null, comparado_fim: null, provados: 9, enviados_na_prova: 9 });
    const lugares = [lugar('a', 0, 100), lugar('b', 0, 60), lugar('b', 1, 54, 'CPU'), lugar('a', 1, 92), lugar('a', 2, 88, 'GPU', 'a cena está sem fogo'), lugar('b', 2, 53)];
    const estresse = resumo(lugares.map((l) => ({ estacao: l.estacao, rodada: l.rodada, fps: l.real.fps })));
    const r = { estado: 'fim', motivo: null, roteiro: 'estresse', duracao_s: 590, energia: null, estresse, fps_real: { lugares, aparelho: { carga_gpu_ms: 1.4, carga_cpu_ms: 0.6 } } } as unknown as ResultadoMapa;
    const s = linhasDoResultado(r), texto = s.flatMap((x) => [x.titulo, x.destaque ?? '', ...x.linhas]).join('\n');
    expect(s.map((x) => x.titulo)).toEqual(['B', 'A', 'QUANTO CONFIAR', 'PARA COMPARAR CELULARES']);
    expect(s[0].destaque).toBe('56 FPS sem limite');
    expect(texto).toContain('em cada rodada: 60 · 54 · 53');
    expect(texto).toContain('nos 5% piores quadros: 45 FPS');
    expect(texto).toContain('quem limita: GPU em 2 de 3 rodadas, CPU nas outras');
    expect(texto).toMatch(/entre \d+ e \d+, com 95% de confiança/);
    expect(texto).toContain('⚠ cena errada na rodada 3: a cena está sem fogo');
    expect(texto).toMatch(/margem de cada lugar: [\d,]+% para mais ou para menos\n {3}vale dentro deste teste/);
    // Menos de meio por cento não ganha sinal.
    expect(linhasDoResultado({ ...r, estresse: { ...estresse!, rodada_pct: [0, -0.3, 0.4] } } as ResultadoMapa).at(-2)!.linhas.join('\n')).toContain('primeira: 0% · 0% · 0%');
    expect(texto).toContain('cada rodada em relação à primeira: 0% · −9% · −12%');
    expect(texto).toContain('⚠ o celular esquentou: a última rodada ficou 12% mais lenta');
    // Interrompido antes de fechar uma rodada: diz isso, sem inventar número.
    expect(linhasDoResultado({ ...r, estresse: null } as ResultadoMapa)[0].linhas).toEqual(['nenhuma rodada chegou ao fim: sem resultado']);
    expect(texto).not.toContain('chegaram ao fim');
    // Parado no meio da terceira rodada: só as duas inteiras entram, e a tela avisa.
    const telaCom = (quais: typeof lugares) => linhasDoResultado({
      ...r, estresse: resumo(quais.map((l) => ({ estacao: l.estacao, rodada: l.rodada, fps: l.real.fps })), ['a', 'b']), fps_real: { ...r.fps_real!, lugares: quais },
    } as unknown as ResultadoMapa);
    const cortado = telaCom(lugares.filter((l) => l.rodada < 2 || l.estacao === 'a'));
    expect(cortado.at(-2)!.linhas).toContain('⚠ só 2 de 3 rodadas chegaram ao fim e entraram na conta');
    expect(cortado[0].linhas).toContain('em cada rodada: 60 · 54');
    // Uma rodada só: o FPS de cada lugar, sem faixa, sem margem e sem ruído.
    const uma = telaCom(lugares.filter((l) => l.rodada === 0));
    expect(uma.at(-2)!.linhas).toEqual(['⚠ uma rodada só: sem margem de erro', 'cada rodada em relação à primeira: 0%']);
    expect(uma[0].linhas).toEqual(['em cada rodada: 60', 'nos 5% piores quadros: 52 FPS', 'quem limita: GPU']);
    // Estação do resumo sem visita na lista: o nome é o id, e não se inventa o pior quadro.
    const semVisita = linhasDoResultado({ ...r, fps_real: { ...r.fps_real!, lugares: lugares.filter((l) => l.estacao === 'a') } } as unknown as ResultadoMapa)[0];
    expect([semVisita.titulo, semVisita.linhas.some((l) => l.includes('piores'))]).toEqual(['b', false]);
  });
});
