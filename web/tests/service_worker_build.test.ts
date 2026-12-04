import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { carimbarServiceWorker } from '../build/service_worker';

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
  writeFileSync(join(dir, 'models/Lobo.glb'), 'modelo');
  return dir;
}
afterEach(() => {
  for (const dir of temporarios.splice(0)) {
    expect(resolve(dir, '..')).toBe(pai);
    expect(dir.startsWith(join(pai, 'galapago-sw-test-'))).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('service worker carimbado pelo build', () => {
  it('mesmos bytes produzem a mesma versão, sem depender do caminho ou Git', () => {
    expect(carimbarServiceWorker(fixture())).toBe(carimbarServiceWorker(fixture()));
  });
  it.each(['data/flora.json', 'models/Lobo.glb', 'assets/index-abc.js', 'sw.js'])(
    'mudar %s muda a versão do cache', (nome) => {
      const antigo = fixture();
      const novo = fixture();
      writeFileSync(join(novo, nome), readFileSync(join(novo, nome), 'utf8') + '\n// novo');
      expect(carimbarServiceWorker(novo)).not.toBe(carimbarServiceWorker(antigo));
    }
  );
  it('precache contém HTML, Worker, código e assets estáveis; não inclui o próprio SW nem o carimbo do CI', () => {
    const dir = fixture();
    writeFileSync(join(dir, 'version.json'), '{"sha":"teste"}');
    const versao = carimbarServiceWorker(dir);
    const script = readFileSync(join(dir, 'sw.js'), 'utf8');
    expect(script).toContain(`CACHE_PREFIX + '${versao}'`);
    expect(script).not.toContain('__GALAPAGO_');
    const lista = JSON.parse(script.match(/const PRECACHE = (.*);/)![1]);
    expect(lista).toEqual(['assets/index-abc.js', 'assets/prefetch_worker-xyz.js', 'data/flora.json', 'index.html', 'models/Lobo.glb']);
    const outro = fixture();
    expect(carimbarServiceWorker(outro)).toBe(versao);
  });
  it('as árvores F1 (oficiais) entram no precache junto da flora congelada', () => {
    const base = fixture();
    const dir = fixture();
    writeFileSync(join(dir, 'data/flora_f1.json'), '{"meshes":{}}');
    const versao = carimbarServiceWorker(dir);
    expect(versao).not.toBe(carimbarServiceWorker(base));
    const lista = JSON.parse(readFileSync(join(dir, 'sw.js'), 'utf8').match(/const PRECACHE = (.*);/)![1]);
    expect(lista).toEqual(expect.arrayContaining(['data/flora.json', 'data/flora_f1.json']));
  });
  it('sem marcadores, falha em vez de publicar worker sem versão', () => {
    const dir = fixture();
    writeFileSync(join(dir, 'sw.js'), 'script sem marcadores');
    expect(() => carimbarServiceWorker(dir)).toThrow('sem os marcadores');
    expect(readFileSync(join(dir, 'sw.js'), 'utf8')).toBe('script sem marcadores');
  });
});
