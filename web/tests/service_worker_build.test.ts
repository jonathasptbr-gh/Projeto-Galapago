import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { carimbarServiceWorker, hashDoConteudo, SOB_DEMANDA } from '../build/service_worker';
import { urlDoArquivo } from '../src/arquivos';

const temporarios: string[] = [];
const pai = resolve(homedir(), 'tmp');
const modelo = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
function fixture() {
  mkdirSync(pai, { recursive: true });
  const dir = mkdtempSync(join(pai, 'galapago-sw-test-'));
  temporarios.push(dir);
  for (const p of ['assets', 'data', 'models']) mkdirSync(join(dir, p));
  writeFileSync(join(dir, 'sw.js'), modelo);
  writeFileSync(join(dir, 'index.html'), '<html>Galápago</html>');
  writeFileSync(join(dir, 'assets/index-abc.js'), 'codigo');
  writeFileSync(join(dir, 'assets/prefetch_worker-xyz.js'), 'worker');
  writeFileSync(join(dir, 'data/flora.json'), '{"v":1}');
  writeFileSync(join(dir, 'data/flora_t3.json'), '{"t3":1}');
  writeFileSync(join(dir, 'models/Lobo.glb'), 'modelo');
  return dir;
}
const mapaDe = (dir: string): Record<string, string> =>
  JSON.parse(readFileSync(join(dir, 'sw.js'), 'utf8').match(/const ARQUIVOS = (.*);/)![1]);
const sobDemandaDe = (dir: string): string[] =>
  JSON.parse(readFileSync(join(dir, 'sw.js'), 'utf8').match(/const SOB_DEMANDA = (.*);/)![1]);
afterEach(() => {
  for (const dir of temporarios.splice(0)) {
    expect(resolve(dir, '..')).toBe(pai);
    expect(dir.startsWith(join(pai, 'galapago-sw-test-'))).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('service worker carimbado pelo build (C-L4: cache por conteúdo)', () => {
  it('mesmos bytes produzem a mesma versão, sem depender do caminho ou Git', () => {
    expect(carimbarServiceWorker(fixture())).toBe(carimbarServiceWorker(fixture()));
  });
  it.each(['data/flora.json', 'models/Lobo.glb', 'assets/index-abc.js', 'sw.js'])(
    'mudar %s muda a versão (o navegador instala a nova)', (nome) => {
      const antigo = fixture();
      const novo = fixture();
      writeFileSync(join(novo, nome), readFileSync(join(novo, nome), 'utf8') + '\n// novo');
      expect(carimbarServiceWorker(novo)).not.toBe(carimbarServiceWorker(antigo));
    }
  );
  it('o mapa traz o hash de cada arquivo; mudar um arquivo muda SÓ o hash dele', () => {
    const antigo = fixture();
    const novo = fixture();
    writeFileSync(join(novo, 'assets/index-abc.js'), 'codigo novo');
    carimbarServiceWorker(antigo);
    carimbarServiceWorker(novo);
    const a = mapaDe(antigo), b = mapaDe(novo);
    expect(Object.keys(b)).toEqual(Object.keys(a));
    const mudaram = Object.keys(a).filter((k) => a[k] !== b[k]);
    expect(mudaram).toEqual(['assets/index-abc.js']);
    expect(b['data/flora.json']).toBe(createHash('sha256').update('{"v":1}').digest('hex').slice(0, 16));
  });
  it('lista HTML, Worker, código e assets; não inclui o próprio SW, o carimbo do CI nem o crédito dos sons', () => {
    const dir = fixture();
    mkdirSync(join(dir, 'audio'));
    writeFileSync(join(dir, 'audio/CREDITOS.md'), 'CC0');
    writeFileSync(join(dir, 'version.json'), '{"sha":"teste"}');
    const versao = carimbarServiceWorker(dir);
    const script = readFileSync(join(dir, 'sw.js'), 'utf8');
    expect(script).toContain(`const VERSAO = '${versao}'`);
    expect(script).not.toContain('__GALAPAGO_');
    expect(Object.keys(mapaDe(dir))).toEqual(['assets/index-abc.js', 'assets/prefetch_worker-xyz.js', 'data/flora.json', 'data/flora_t3.json', 'index.html', 'models/Lobo.glb']);
    expect(carimbarServiceWorker(fixture())).toBe(versao);
  });
  it('a copa T3 é sob demanda (fora do precache obrigatório); só entra na lista o que existe', () => {
    const dir = fixture();
    carimbarServiceWorker(dir);
    expect(SOB_DEMANDA).toContain('data/flora_t3.json');
    expect(sobDemandaDe(dir)).toEqual(['data/flora_t3.json']);
  });
  it('sem marcadores, falha em vez de publicar worker sem versão', () => {
    const dir = fixture();
    writeFileSync(join(dir, 'sw.js'), 'script sem marcadores');
    expect(() => carimbarServiceWorker(dir)).toThrow('sem os marcadores');
    expect(readFileSync(join(dir, 'sw.js'), 'utf8')).toBe('script sem marcadores');
  });
  it('a URL do dado leva o mesmo hash do mapa do SW; sem mapa (dev), fica sem ?v', () => {
    const h = hashDoConteudo('{"v":1}');
    expect(urlDoArquivo('data/flora.json', './', { 'data/flora.json': h })).toBe(`./data/flora.json?v=${h}`);
    expect(urlDoArquivo('data/flora.json', '/', {})).toBe('/data/flora.json');
  });
});
