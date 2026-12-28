import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ESTILO_PADRAO } from '../src/estilo';
import { PERFIS, perfilDoModo, ROTULO_MODO, ladoDoMapaDeSombra, modoInicial, proximoModo, qualidadeInicial } from '../src/qualidade';

describe('perfis de qualidade', () => {
  it('ALTA é o visual cheio; MÉDIA e BAIXA só cortam', () => {
    expect(PERFIS.alta).toEqual({ dpr: 2, feixes: true, tiltShift: true, sombraMapa: 4096, fxaa: true, particulas: 'ligado', refracaoAgua: true, causticas: true, reflexoAgua: 'cena', fluidezAgua: { aneisChuva: 2, obstaculos: 12, epicentros: 24, marolas: true }, respingosAgua: { max: 96, gotas: 6 }, folhagemT3: true });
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
    // Água A3: o espelho de plantas entra no ALTA e só céu no MÉDIA e no BAIXA.
    // D-L7: a MÉDIA também sem cópia da tela (só o céu pintado).
    expect(PERFIS.media.reflexoAgua).toBe('ceu');
    expect(PERFIS.baixa.reflexoAgua).toBe('ceu');
  });

  it('o mapa de sombra menor é só do ARTÍSTICO, e nunca maior que o do perfil', () => {
    const a = ESTILO_PADRAO.artistico;
    expect(ladoDoMapaDeSombra(PERFIS.alta, 'natural', a)).toBe(4096);
    expect(ladoDoMapaDeSombra(PERFIS.alta, 'artistico', a)).toBe(a.sombraMapa);
    expect(a.sombraMapa).toBeLessThan(4096);
    expect(ladoDoMapaDeSombra({ sombraMapa: 1024 }, 'artistico', a)).toBe(1024);
  });

  it('no ARTÍSTICO a água não lê o fundo nem reflete nada; o resto do perfil é o mesmo, e o NATURAL é o perfil inteiro', () => {
    expect(perfilDoModo(PERFIS.alta, 'natural')).toBe(PERFIS.alta);
    expect(perfilDoModo(PERFIS.alta, 'artistico')).toEqual({ ...PERFIS.alta, refracaoAgua: false, causticas: false, reflexoAgua: 'ceu' });
  });

  it('a URL escolhe o perfil; sem ela ou com valor estranho, ALTA', () => {
    expect(qualidadeInicial('?qualidade=baixa')).toBe('baixa');
    expect(qualidadeInicial('?qualidade=ultra')).toBe('alta');
    expect(qualidadeInicial('')).toBe('alta');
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
});
