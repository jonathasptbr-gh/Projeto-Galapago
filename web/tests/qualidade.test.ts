import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PERFIS, ROTULO_MODO, modoInicial, proximaQualidade, proximoModo, qualidadeInicial } from '../src/qualidade';

describe('perfis de qualidade', () => {
  it('ALTA é o visual cheio; MÉDIA e BAIXA só cortam', () => {
    expect(PERFIS.alta).toEqual({ dpr: 2, feixes: true, tiltShift: true, sombraMapa: 4096, fxaa: true, particulas: 'ligado', refracaoAgua: true, causticas: true, reflexoAgua: 'cheio', fluidezAgua: { aneisChuva: 2, obstaculos: 12, epicentros: 24, marolas: true }, respingosAgua: { max: 96, gotas: 6 }, folhagemT3: true });
    for (const nome of ['media', 'baixa'] as const) {
      const p = PERFIS[nome];
      expect(p.dpr).toBeLessThan(PERFIS.alta.dpr);
      expect(p.feixes || p.tiltShift).toBe(false);
      expect(p.sombraMapa).toBeLessThan(PERFIS.alta.sombraMapa);
      expect(p.refracaoAgua).toBe(false);
    }
    expect(PERFIS.baixa.dpr).toBeLessThan(PERFIS.media.dpr);
    expect(PERFIS.baixa.fxaa).toBe(false);
    expect(PERFIS.baixa.particulas).toBe('reduzido');
    expect(PERFIS.baixa.causticas).toBe(false);
    // Água A3: o reflexo por tela é cheio no ALTA e só céu no MÉDIA e no BAIXA.
    // D-L7: a MÉDIA também sem cópia da tela (só o céu pintado).
    expect(PERFIS.media.reflexoAgua).toBe('ceu');
    expect(PERFIS.baixa.reflexoAgua).toBe('ceu');
  });

  it('URL vence a escolha salva; sem nada, ALTA', () => {
    expect(qualidadeInicial('?qualidade=baixa', 'media')).toBe('baixa');
    expect(qualidadeInicial('?qualidade=ultra', 'media')).toBe('media');
    expect(qualidadeInicial('', 'lixo')).toBe('alta');
    expect(qualidadeInicial('', null)).toBe('alta');
  });

  it('MODO: NATURAL por padrão; URL vence o guardado; o botão alterna', () => {
    expect(modoInicial('', null)).toBe('natural');
    expect(modoInicial('', 'artistico')).toBe('artistico');
    expect(modoInicial('?modo=natural', 'artistico')).toBe('natural');
    expect(modoInicial('', 'media')).toBe('natural');
    expect(proximoModo('natural')).toBe('artistico');
    expect(proximoModo('artistico')).toBe('natural');
    expect(ROTULO_MODO).toEqual({ natural: 'MODO: NATURAL', artistico: 'MODO: ARTÍSTICO (EM CONSTRUÇÃO)' });
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(html).toContain('<button id="modo">MODO: NATURAL</button>');
    expect(html).not.toMatch(/id="(qualidade|imagem)"/);
  });

  it('ALTA → MÉDIA → BAIXA → ALTA (fora do menu)', () => {
    expect(proximaQualidade('alta')).toBe('media');
    expect(proximaQualidade('media')).toBe('baixa');
    expect(proximaQualidade('baixa')).toBe('alta');
  });
});
