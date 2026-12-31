import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ESTILO_PADRAO } from '../src/estilo';
import { PERFIL, pedeFxaa, perfilDoModo, ROTULO_MODO, ladoDoMapaDeSombra, modoInicial, proximoModo } from '../src/qualidade';

describe('os dois modos', () => {
  it('o perfil é um só, o visual cheio', () => {
    expect(PERFIL).toEqual({ dpr: 2, sombraMapa: 4096, refracaoAgua: true, causticas: true, reflexoAgua: 'cena' });
  });

  it('o mapa de sombra menor é só do ARTÍSTICO, e nunca maior que o do perfil', () => {
    const a = ESTILO_PADRAO.artistico;
    expect(ladoDoMapaDeSombra('natural', a)).toBe(4096);
    expect(ladoDoMapaDeSombra('artistico', a)).toBe(a.sombraMapa);
    expect(a.sombraMapa).toBeLessThan(4096);
    expect(ladoDoMapaDeSombra('artistico', { sombraMapa: 8192 })).toBe(4096);
  });

  it('no ARTÍSTICO a água não lê o fundo nem reflete nada; o resto do perfil é o mesmo, e o NATURAL é o perfil inteiro', () => {
    expect(perfilDoModo('natural')).toBe(PERFIL);
    expect(perfilDoModo('artistico')).toEqual({ ...PERFIL, refracaoAgua: false, causticas: false, reflexoAgua: 'ceu' });
  });

  it('MODO: NATURAL por padrão; URL vence o guardado; o botão alterna', () => {
    expect(modoInicial('', null)).toBe('natural');
    expect(modoInicial('', 'artistico')).toBe('artistico');
    expect(modoInicial('?modo=natural', 'artistico')).toBe('natural');
    expect(modoInicial('', 'outro')).toBe('natural');
    expect(proximoModo('natural')).toBe('artistico');
    expect(proximoModo('artistico')).toBe('natural');
    expect(ROTULO_MODO).toEqual({ natural: 'MODO: NATURAL', artistico: 'MODO: ARTÍSTICO (EM CONSTRUÇÃO)' });
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(html).toContain('<button id="modo">MODO: NATURAL</button>');
    expect(html).not.toMatch(/id="(qualidade|imagem)"/);
  });

  it('o desenho em 720p (1,75) tem FXAA; com 2 pixels por pixel CSS, não', () => {
    expect([1, 1.75, 2, 3].map(pedeFxaa)).toEqual([true, true, false, false]);
  });
});
