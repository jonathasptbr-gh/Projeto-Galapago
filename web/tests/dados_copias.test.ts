import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// `dados/` é a fonte dos parâmetros de design; o jogo importa as cópias de
// `web/src/data/`. As duas têm que ter o mesmo conteúdo JSON.
const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const FONTE = path.join(RAIZ, 'dados');
const COPIA = path.join(RAIZ, 'web/src/data');
// Usado só pela oficina da flora (`tools/flora/`), sem cópia no jogo.
const SO_FONTE = new Set(['flora_especies.json']);

const ler = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));

describe('dados/ e web/src/data/', () => {
  const fontes = fs.readdirSync(FONTE).filter(f => f.endsWith('.json'));
  const copias = fs.readdirSync(COPIA).filter(f => f.endsWith('.json'));

  it('toda cópia do jogo tem fonte em dados/ e vice-versa', () => {
    expect(copias.filter(f => !fontes.includes(f))).toEqual([]);
    expect(fontes.filter(f => !copias.includes(f) && !SO_FONTE.has(f))).toEqual([]);
  });

  it.each(copias.filter(f => fontes.includes(f)))('%s é igual à fonte', nome => {
    expect(ler(path.join(COPIA, nome))).toEqual(ler(path.join(FONTE, nome)));
  });

  // T1: os testes guiados moram numa subpasta, um arquivo por lote.
  const SUB = 'testes_guiados';
  const subFontes = fs.readdirSync(path.join(FONTE, SUB)).filter(f => f.endsWith('.json'));
  const subCopias = fs.readdirSync(path.join(COPIA, SUB)).filter(f => f.endsWith('.json'));
  it('testes_guiados/: as mesmas listas', () => {
    expect(subCopias.sort()).toEqual(subFontes.sort());
  });
  it.each(subCopias)('testes_guiados/%s é igual à fonte', nome => {
    expect(ler(path.join(COPIA, SUB, nome))).toEqual(ler(path.join(FONTE, SUB, nome)));
  });
});
