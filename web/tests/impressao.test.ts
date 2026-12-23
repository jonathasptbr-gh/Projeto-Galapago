import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ARQUIVO_IMPRESSAO, conferirBuild, impressaoDoCodigo } from '../build/impressao';

describe('os e2e recusam build velho', () => {
  let raiz = '', web = '';
  const por = (nome: string, texto: string): void => {
    const f = join(raiz, nome);
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, texto);
  };
  const construir = (versao = '0.1.5'): void => {
    por('web/dist/index.html', 'x');
    por('web/dist/version.json', JSON.stringify({ versao }));
    por(`web/dist/${ARQUIVO_IMPRESSAO}`, JSON.stringify({ impressao: impressaoDoCodigo(web) }));
  };
  beforeEach(() => {
    raiz = mkdtempSync(join(tmpdir(), 'impressao-'));
    web = join(raiz, 'web');
    for (const f of ['web/src/main.ts', 'web/public/a.glb', 'web/index.html', 'web/vite.config.ts', 'web/pnpm-lock.yaml', 'dados/x.json']) por(f, 'um');
  });
  afterEach(() => rmSync(raiz, { recursive: true, force: true }));

  it('sem build e com o build em dia', () => {
    expect(conferirBuild(web).erro).toContain('pnpm build');
    construir();
    expect(conferirBuild(web)).toEqual({});
  });

  it.each(['web/src/main.ts', 'web/src/novo.ts', 'web/public/a.glb', 'web/index.html', 'web/vite.config.ts', 'web/pnpm-lock.yaml', 'dados/x.json'])('mudou %s: build velho', (f) => {
    construir();
    por(f, 'dois');
    expect(conferirBuild(web).erro).toContain('build velho');
  });

  it('arquivo renomeado e build sem impressão também', () => {
    construir();
    rmSync(join(web, 'src/main.ts'));
    por('web/src/outro.ts', 'um');
    expect(conferirBuild(web).erro).toContain('build velho');
    construir();
    rmSync(join(web, 'dist', ARQUIVO_IMPRESSAO));
    expect(conferirBuild(web).erro).toContain('build velho');
  });

  it('o que não entra no build não o envelhece: testes, e2e, saídas da máquina e o carimbo do CI', () => {
    construir();
    for (const f of ['web/tests/a.test.ts', 'web/e2e/a.spec.mjs', 'web/bench/a.mjs', 'web/playwright.config.mjs', 'web/node_modules/a/b.js', 'web/test-results/a', 'web/src/.DS_Store']) por(f, 'novo');
    por('web/dist/version.json', JSON.stringify({ versao: '0.1.5', sha: 'abc', run: 1 }));
    expect(conferirBuild(web)).toEqual({});
  });

  it('versão sem número: roda, mas avisa do clone raso', () => {
    construir('0.1.dev');
    const r = conferirBuild(web);
    expect(r.erro).toBeUndefined();
    expect(r.aviso).toContain('--unshallow');
  });
});
