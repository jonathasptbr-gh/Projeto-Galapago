import { describe, expect, it } from 'vitest';
import { gruposAbertosGuardados } from '../src/painel_opcoes';

const IDS = ['grupoImagem', 'grupoControle', 'grupoTempo', 'grupoMundo', 'grupoMedicao'];

describe('categorias do painel de opções', () => {
  it('começam todas fechadas sem nada guardado', () => {
    expect(gruposAbertosGuardados(null, IDS)).toEqual([]);
    expect(gruposAbertosGuardados('', IDS)).toEqual([]);
  });

  it('devolve as abertas na ordem do painel, ignorando ids que não existem mais', () => {
    expect(gruposAbertosGuardados('["grupoMedicao","sumiu","grupoImagem"]', IDS)).toEqual([
      'grupoImagem',
      'grupoMedicao',
    ]);
  });

  it('texto estragado não quebra o painel', () => {
    expect(gruposAbertosGuardados('{nao é json', IDS)).toEqual([]);
    expect(gruposAbertosGuardados('{"grupoImagem":true}', IDS)).toEqual([]);
  });
});
