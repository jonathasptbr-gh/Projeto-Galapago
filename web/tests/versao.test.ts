import { afterEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { calcularVersao, formatarVersao, ultimaEstavel } from '../build/versao';
import { textoDaVersao, versaoNova } from '../src/versao';

const temporarios: string[] = [];
const pai = resolve(homedir(), 'tmp');
afterEach(() => {
  for (const dir of temporarios.splice(0)) {
    expect(dir.startsWith(join(pai, 'galapago-versao-test-'))).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  }
});

/** Repositório de mentira: raiz com `web/` e `docs/`, como o projeto. */
function repo() {
  mkdirSync(pai, { recursive: true });
  const raiz = mkdtempSync(join(pai, 'galapago-versao-test-'));
  temporarios.push(raiz);
  const web = join(raiz, 'web');
  mkdirSync(web);
  mkdirSync(join(raiz, 'docs'));
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', raiz, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      stdio: 'ignore',
    });
  git('init', '-q');
  let n = 0;
  const commit = (arquivo: string, conteudo = String(++n)) => {
    mkdirSync(dirname(join(raiz, arquivo)), { recursive: true });
    writeFileSync(join(raiz, arquivo), conteudo);
    git('add', arquivo);
    git('commit', '-q', '-m', arquivo);
  };
  return { web, commit, git };
}

describe('versão 0.S.P', () => {
  it('formata sem zeros à esquerda e recusa P acima de 999', () => {
    expect(formatarVersao(1, 0)).toBe('0.1.0');
    expect(formatarVersao(1, 7)).toBe('0.1.7');
    expect(formatarVersao(2, 999)).toBe('0.2.999');
    expect(formatarVersao(1, null)).toBe('0.1.dev');
    expect(() => formatarVersao(1, 1000)).toThrow(/subir a série/);
  });

  it('conta só commits de web/ e de dados/ desde a última mudança da série', () => {
    const { web, commit } = repo();
    commit('web/a.ts');
    writeFileSync(join(web, 'versao.json'), '{"serie":1}');
    expect(calcularVersao(web)).toMatchObject({ versao: '0.1.dev', patch: null });
    commit('web/versao.json', '{"serie":1}');
    expect(calcularVersao(web).versao).toBe('0.1.0');
    commit('web/a.ts');
    expect(calcularVersao(web).versao).toBe('0.1.1');
    commit('docs/guia.md'); // só docs: o jogo é o mesmo
    expect(calcularVersao(web).versao).toBe('0.1.1');
    commit('web/sub/b.ts');
    expect(calcularVersao(web).versao).toBe('0.1.2');
    commit('dados/a.json'); // o número de design entra no build
    expect(calcularVersao(web).versao).toBe('0.1.3');
    expect(calcularVersao(web, false)).toMatchObject({ versao: '0.1.dev', motivo: 'servidor de dev' });
    commit('web/versao.json', '{"serie":2}');
    expect(calcularVersao(web).versao).toBe('0.2.0');
    commit('web/a.ts');
    expect(calcularVersao(web)).toMatchObject({ versao: '0.2.1', serie: 2, patch: 1 });
  });

  it('commit só de teste não conta; patchInicial é o marco', () => {
    const { web, commit } = repo();
    commit('web/versao.json', '{"serie":1,"patchInicial":214}');
    expect(calcularVersao(web).versao).toBe('0.1.214');
    commit('web/tests/a.test.ts');
    commit('web/e2e/a.spec.mjs');
    commit('web/bench/a.bench.ts');
    commit('web/vitest.config.ts');
    expect(calcularVersao(web).versao).toBe('0.1.214');
    commit('web/src/a.ts');
    expect(calcularVersao(web).versao).toBe('0.1.215');
  });

  it('série ou marco inválidos não passam', () => {
    const { web } = repo();
    writeFileSync(join(web, 'versao.json'), '{"serie":0}');
    expect(() => calcularVersao(web)).toThrow(/serie/);
    writeFileSync(join(web, 'versao.json'), '{"serie":1,"patchInicial":-1}');
    expect(() => calcularVersao(web)).toThrow(/patchInicial/);
  });

  it('a última estável é a maior tag que o commit contém', () => {
    const { web, commit, git } = repo();
    expect(ultimaEstavel(web)).toBeNull(); // sem commit
    commit('web/a.ts');
    git('tag', 'dev');
    git('tag', 'estavel-x');
    expect(ultimaEstavel(web)).toBeNull();
    git('tag', 'estavel-0.1.9');
    git('tag', 'estavel-0.1.10');
    expect(ultimaEstavel(web)).toBe('0.1.10');
    commit('web/a.ts');
    git('tag', 'estavel-0.1.11');
    expect(ultimaEstavel(web)).toBe('0.1.11');
    git('checkout', '-q', 'HEAD~1');
    expect(ultimaEstavel(web)).toBe('0.1.10');
  });

  it('o jogo mostra a estável só quando há uma', () => {
    expect(textoDaVersao('0.1.7', '0.1.9')).toBe('0.1.9 · última estável 0.1.7');
    expect(textoDaVersao('0.1.9', '0.1.9')).toBe('0.1.9 · estável');
    for (const nada of [null, undefined, '', '0.1.dev', 7]) expect(textoDaVersao(nada, '0.1.9')).toBe('0.1.9');
  });

  it('avisa só de versão publicada mais nova', () => {
    expect(versaoNova('0.1.8', '0.1.7')).toBe('0.1.8');
    expect(versaoNova('0.2.0', '0.1.42')).toBe('0.2.0');
    expect(versaoNova('0.1.10', '0.1.9')).toBe('0.1.10');
    expect(versaoNova('0.1.7', '0.1.7')).toBeNull();
    expect(versaoNova('0.1.6', '0.1.7')).toBeNull();
    expect(versaoNova(undefined, '0.1.7')).toBeNull(); // site antes deste carimbo
    expect(versaoNova('0.1.8', '0.1.dev')).toBeNull();
  });
});
