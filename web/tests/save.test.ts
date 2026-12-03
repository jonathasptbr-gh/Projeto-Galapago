import { describe, expect, it } from 'vitest';
import {
  VERSAO_GERADOR,
  VERSAO_SAVE,
  chaveEdicao,
  criarSave,
  edicaoEm,
  interpretarChave,
  parseSave,
  serializarSave,
  validarSave,
} from '../src/sim/mapa/save';
import { LIMITE_COORDENADA } from '../src/sim/mapa/campo';

describe('save do mapa (F4)', () => {
  it('cria, serializa e lê de volta sem perder posição nem edições', () => {
    const save = criarSave(20261130, [123.5, -45], {
      '12,-3': 'escavado',
      '-8,4': 'arvore_removida',
    });
    expect(save.versao).toBe(VERSAO_SAVE);
    expect(save.gerador).toBe(VERSAO_GERADOR);
    const lido = parseSave(serializarSave(save));
    expect(lido).toEqual(save);
    expect(edicaoEm(lido, 12, -3)).toBe('escavado');
    expect(edicaoEm(lido, 0, 0)).toBeUndefined();
  });

  it('aceita chave e leitura de coordenadas negativas', () => {
    expect(chaveEdicao(-8, 4)).toBe('-8,4');
    expect(interpretarChave('-8,4')).toEqual([-8, 4]);
    expect(interpretarChave('8,4')).toEqual([8, 4]);
    expect(interpretarChave('8.5,4')).toBeNull();
    expect(interpretarChave('a,4')).toBeNull();
    expect(interpretarChave('8')).toBeNull();
  });

  it('recusa versão futura, gerador futuro e tipos errados', () => {
    expect(validarSave({ ...criarSave(1, [0, 0]), versao: VERSAO_SAVE + 1 })).not.toEqual([]);
    expect(validarSave({ ...criarSave(1, [0, 0]), gerador: VERSAO_GERADOR + 1 })).not.toEqual([]);
    expect(validarSave({ ...criarSave(1, [0, 0]), semente: -1 })).not.toEqual([]);
    expect(validarSave({ ...criarSave(1, [0, 0]), posicao: [0] })).not.toEqual([]);
    expect(validarSave({ ...criarSave(1, [0, 0]), posicao: ['x', 0] })).not.toEqual([]);
    expect(validarSave({ ...criarSave(1, [0, 0]), edits: [] })).not.toEqual([]);
    expect(validarSave({ ...criarSave(1, [0, 0]), edits: { '1,2': 'queimado' } })).not.toEqual([]);
    expect(validarSave({ ...criarSave(1, [0, 0]), edits: { '1e,2': 'escavado' } })).not.toEqual([]);
    expect(validarSave(null)).toEqual(['save não é um objeto']);
  });

  it('recusa edição fora do mundo e JSON inválido', () => {
    const save = criarSave(1, [0, 0], {});
    // Sem borda (G1): a antiga borda de 1024 vale; só o limite de sanidade recusa.
    expect(validarSave({ ...save, edits: { '1024,0': 'escavado' } })).toEqual([]);
    expect(validarSave({ ...save, edits: { '-1025,0': 'arvore_removida' } })).toEqual([]);
    expect(validarSave({ ...save, edits: { [`${LIMITE_COORDENADA},0`]: 'escavado' } })).not.toEqual([]);
    expect(validarSave({ ...save, edits: { [`0,${-LIMITE_COORDENADA - 1}`]: 'arvore_removida' } })).not.toEqual([]);
    expect(() => parseSave('{')).toThrow();
    expect(() => parseSave('[]')).toThrow();
    expect(() => criarSave(-1, [0, 0])).toThrow();
  });
});
