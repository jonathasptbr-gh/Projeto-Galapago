import { afterEach, describe, expect, it, vi } from 'vitest';
import cfgJson from '../../dados/mapa_testes.json';
import { completarSha } from '../src/mapa_testes_view';
import { FaseParada, maisPesada, montarRoteiro, percentil, resumirQuadros, validarConfig, type ConfigMapaTestes } from '../src/sim/mapa_testes';

/** Duração prevista no aparelho (s), sem as esperas de carga nem as etapas. */
function duracaoPrevistaS(cfg: ConfigMapaTestes): number {
  const t = cfg.tempos;
  const estacoes = cfg.estacoes.length * cfg.climas.length * (t.aquecer_s + t.medir_s);
  const percurso = cfg.percurso.trechos.reduce((s, tr) => s + tr.max_s, 0);
  return estacoes + percurso;
}

const cfg = cfgJson as unknown as ConfigMapaTestes;

describe('AC21 mapa de testes', () => {
  it('os dados valem; a mata do ensaio no 3×', () => {
    expect(validarConfig(cfg)).toEqual([]);
    expect(cfg.sub_bosque).toBe(3);
    expect(validarConfig({ ...cfg, sub_bosque: 4 })).toContain('sub_bosque');
  });

  it('roteiro completo: 5 estações × 4 climas, percurso e etapas na mata', () => {
    const r = montarRoteiro(cfg);
    const est = r.filter((p) => p.tipo === 'estacao');
    expect(est).toHaveLength(cfg.estacoes.length * cfg.climas.length);
    expect(new Set(est.map((p) => (p.tipo === 'estacao' ? p.clima.id : ''))).size).toBe(4);
    const n = cfg.estacoes.length;
    // Os secos de cada estação, o percurso, as etapas e a tempestade de todas no fim.
    expect(r.map((p) => p.tipo)).toEqual([...Array(n * 3).fill('estacao'), 'percurso', 'etapas', ...Array(n).fill('estacao')]);
    const etapas = r[n * 3 + 1];
    expect(etapas?.tipo === 'etapas' && etapas.estacao.id).toBe('mata');
    expect(etapas?.tipo === 'etapas' && etapas.soEtapas).toBeNull();
    expect(est.slice(0, 3).map((p) => (p.tipo === 'estacao' ? p.clima.estado : ''))).toEqual(['limpo', 'neblina', 'limpo']);
    // Nenhuma medida seca, nem o percurso nem as etapas, depois de uma que molha.
    const primeiraMolhada = r.findIndex((p) => p.tipo === 'estacao' && p.clima.molha);
    expect(r.slice(primeiraMolhada).every((p) => p.tipo === 'estacao' && p.clima.molha)).toBe(true);
    expect(r.slice(primeiraMolhada).map((p) => (p.tipo === 'estacao' ? p.estacao.id : ''))).toEqual(cfg.estacoes.map((e) => e.id));
  });

  it('o roteiro é o mesmo a cada vez (repetível)', () => {
    expect(JSON.stringify(montarRoteiro(cfg))).toBe(JSON.stringify(montarRoteiro(cfg)));
    expect(JSON.stringify(montarRoteiro(cfg, true))).toBe(JSON.stringify(montarRoteiro(cfg, true)));
  });

  it('roteiro curto: as mesmas posições, menos passos e quadros', () => {
    const r = montarRoteiro(cfg, true);
    const est = r.filter((p) => p.tipo === 'estacao');
    expect(est.map((p) => (p.tipo === 'estacao' ? p.estacao.id : ''))).toEqual(cfg.curto.estacoes);
    const mata = cfg.estacoes.find((e) => e.id === 'mata');
    expect(est[0].tipo === 'estacao' && est[0].estacao).toEqual(mata);
    const perc = r.find((p) => p.tipo === 'percurso');
    expect(perc?.tipo === 'percurso' && perc.trechos.every((t) => t.max_quadros <= cfg.curto.percurso_max_quadros)).toBe(true);
  });

  it('o percurso cruza a troca de janela (x 16) e o tempo previsto fica perto de 5 min', () => {
    const xs = cfg.percurso.trechos.flatMap((t) => t.ate.map((p) => p[0]));
    const de = cfg.estacoes.find((e) => e.id === cfg.percurso.de)!;
    expect(Math.min(de.x, ...xs)).toBeLessThan(16);
    expect(Math.max(...xs)).toBeGreaterThan(16 + 48);
    const s = duracaoPrevistaS(cfg);
    expect(s).toBeGreaterThan(150);
    expect(s).toBeLessThan(260);
  });

  it('percentis e resumo', () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentil(v, 0.5)).toBe(50);
    expect(percentil(v, 0.95)).toBe(95);
    expect(percentil(v, 0.99)).toBe(99);
    const r = resumirQuadros([16, 16, 17, 40, 16])!;
    expect(r).toMatchObject({ quadros: 5, p50_ms: 16, pior_ms: 40, media_ms: 21, acima_34: 0.2, acima_17: 0.2 });
    expect(resumirQuadros([])).toBeNull();
  });

  it('a mais pesada é a do maior p50', () => {
    const q = (p50: number) => ({ ...resumirQuadros([p50])! });
    expect(maisPesada([
      { estacao: 'a', clima: 'x', quadro: q(20) },
      { estacao: 'b', clima: 'y', quadro: q(30) },
      { estacao: 'c', clima: 'z', quadro: null },
    ])).toEqual({ estacao: 'b', clima: 'y', p50_ms: 30 });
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
