/**
 * RV-B lote B-L4 (boot e save).
 * - B3: `localStorage` que lança (cookies bloqueados, armazenamento desligado)
 *   não pode parar o carregamento do `main.ts`: todo acesso passa por
 *   `armazenamento.ts`, que engole a exceção.
 * - B17: o relógio do laço parte do fim do boot, não do carregamento do módulo.
 * - B18: save de build mais novo fica protegido (não é sobrescrito).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { apagarPreferencia, gravarPreferencia, lerPreferencia } from '../src/armazenamento';
import { VERSAO_GERADOR, VERSAO_SAVE, criarSave, lerSaveDaSemente, serializarSave } from '../src/sim/mapa/save';

const MAIN = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
/** O código do main sem comentários. */
const CODIGO = MAIN.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

describe('armazenamento bloqueado', () => {
  const lanca = () => {
    throw new DOMException('bloqueado', 'SecurityError');
  };
  const setLanca = () => ({
    getItem: () => 'x',
    setItem: () => {
      throw new DOMException('cheio', 'QuotaExceededError');
    },
    removeItem: () => {
      throw new DOMException('cheio', 'QuotaExceededError');
    },
  });

  it('ler, gravar e apagar não lançam quando o próprio objeto lança', () => {
    expect(lerPreferencia('k', lanca)).toBeNull();
    expect(gravarPreferencia('k', 'v', lanca)).toBe(false);
    expect(() => apagarPreferencia('k', lanca)).not.toThrow();
    expect(gravarPreferencia('k', 'v', setLanca)).toBe(false);
    expect(() => apagarPreferencia('k', setLanca)).not.toThrow();
  });

  it('o main.ts não toca o localStorage direto', () => {
    expect(CODIGO).not.toMatch(/\blocalStorage\b/);
  });
});

describe('o relógio do laço', () => {
  it('parte do fim do boot, logo antes do primeiro requestAnimationFrame', () => {
    const fora = CODIGO.replace(/function loop\([\s\S]*?\n}\n/, '');
    expect(fora).toMatch(/last = performance\.now\(\);\s*requestAnimationFrame\(loop\);/);
  });
});

describe('save de build mais novo', () => {
  const atual = serializarSave(criarSave(7, [1, 2], {}, VERSAO_GERADOR, []));
  const comCampo = (campo: string, v: number): string => JSON.stringify({ ...JSON.parse(atual), [campo]: v });

  it('versão ou gerador acima deste build: recusado e protegido', () => {
    for (const texto of [comCampo('versao', VERSAO_SAVE + 1), comCampo('gerador', VERSAO_GERADOR + 1)]) {
      const l = lerSaveDaSemente(texto, 7);
      expect(l.relevo).toEqual([]);
      expect(l.protegido).toBe(true);
      expect(l.aviso?.[0]).toBe('GALAPAGO_SAVE_INVALIDO');
    }
  });

  it('save atual, antigo, corrompido ou ausente não fica protegido', () => {
    expect(lerSaveDaSemente(atual, 7)).toEqual({ relevo: [], protegido: false });
    expect(lerSaveDaSemente(serializarSave(criarSave(7, [1, 2], {}, VERSAO_GERADOR, [], 'cinza')), 7)).toEqual({ relevo: [], queimada: 'cinza', protegido: false });
    expect(lerSaveDaSemente(comCampo('queimada', 5), 7).relevo).toEqual([]);
    expect(lerSaveDaSemente(serializarSave(criarSave(7, [1, 2], {}, VERSAO_GERADOR, [], undefined, '{"mato":[]}')), 7)).toEqual({ relevo: [], cortes: '{"mato":[]}', protegido: false });
    expect(lerSaveDaSemente(comCampo('cortes', 5), 7).relevo).toEqual([]);
    expect(lerSaveDaSemente(null, 7).protegido).toBe(false);
    expect(lerSaveDaSemente('{', 7).protegido).toBe(false);
    if (VERSAO_GERADOR > 1) {
      const antigo = lerSaveDaSemente(comCampo('gerador', VERSAO_GERADOR - 1), 7);
      expect(antigo.protegido).toBe(false);
      expect(antigo.aviso?.[0]).toBe('GALAPAGO_SAVE_GERADOR_ANTIGO');
    }
  });

  it('o main não grava por cima de um save protegido', () => {
    expect(CODIGO).toMatch(/function salvarEdicoesRelevo\(\): void \{\s*if \([^)]*saveProtegido/);
  });
});
