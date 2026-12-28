/**
 * O remendo do three (`patches/`, por `pnpm patch`): descartar uma malha de instâncias só visita as geometrias
 * com que ela foi desenhada, e não todas as vivas (DS43); e desenhar de novo o que não mudou não confere atributo
 * por atributo (DS52). O que se testa é o arquivo que o jogo empacota, contra o
 * original, que segue sem remendo em `three/src`: as mesmas chamadas ao WebGL e os mesmos VAOs vivos a cada passo.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { sorteio } from '../src/sim/rng';

const PASTA = join(dirname(createRequire(import.meta.url).resolve('three/src/Three.js')), '..');
const REFAZER = 'o remendo do three não está valendo: veja "Remendo do three" em docs/guias/render.md';

interface Objeto { id: number; isInstancedMesh: boolean; instanceMatrix?: object }
interface Coisa { id: number; attributes: Record<string, object>; index?: object | null }
interface Programa { id: number; getAttributes(): object }
interface Estados {
  setup(o: Objeto, m: { wireframe: boolean }, p: Programa, g: Coisa, i: object | null): void;
  dispose(): void;
  releaseStatesOfGeometry(g: Coisa): void;
  releaseStatesOfObject(o: Objeto): void;
  releaseStatesOfProgram(p: Programa): void;
}

/** O número do buffer de cada atributo, o mesmo nos dois lados: a chamada diz qual foi ligado. */
const buffers = new WeakMap<object, number>();
let proximo = 1;
const bufferDe = (a: object): number => { if (!buffers.has(a)) buffers.set(a, proximo++); return buffers.get(a)!; };

/** `WebGLBindingStates` tirado do arquivo, com a tabela de geometrias contando as visitas e o índice à mostra. */
function montar(arquivo: string) {
  const texto = readFileSync(join(PASTA, arquivo), 'utf8').replace(/\r\n/g, '\n');
  const funcao = texto.match(/\nfunction WebGLBindingStates\( gl, attributes \) \{\n[\s\S]*?\n\}\n/)?.[0]
    .replace('const bindingStates = {};', 'const bindingStates = tabela;').replace('const geometriesOfObject = new Map();', 'const geometriesOfObject = indice;');
  expect(funcao, `${arquivo} mudou de forma; ${REFAZER}`).toContain('const bindingStates = tabela;');
  const vivos = new Set<number>(), indice = new Map<number, Set<number>>(), conta = { visitas: 0, nascidos: 0, apagadosEmFalso: 0 };
  const chamadas: string[] = [];
  const tabela = new Proxy<Record<string, object>>({}, { get: (t, k: string) => { conta.visitas++; return t[k]; } });
  const gl = new Proxy({
    createVertexArray: () => { vivos.add(++conta.nascidos); return conta.nascidos; },
    deleteVertexArray: (v: number) => { if (!vivos.delete(v)) conta.apagadosEmFalso++; },
    getParameter: () => 8,
  } as Record<string, unknown>, { get: (t, k: string) => t[k] ?? ((...a: unknown[]) => void chamadas.push(`${k} ${a.filter((x) => typeof x !== 'object').join()}`)) });
  const estados = new Function('IntType', 'tabela', 'indice', `${funcao}\nreturn WebGLBindingStates;`)(1013, tabela, indice)(
    gl, { get: (a: object) => ({ buffer: bufferDe(a), type: 5126, bytesPerElement: 4 }), update: () => undefined }) as Estados;
  return { estados, vivos, indice, conta, chamadas };
}
const jogo = () => montar('build/three.module.js'), original = () => montar('src/renderers/webgl/WebGLBindingStates.js');

const malha = (id: number): Objeto => ({ id, isInstancedMesh: false });
const instancias = (id: number): Objeto => ({ id, isInstancedMesh: true, instanceMatrix: { itemSize: 16, isInstancedBufferAttribute: true } });
const geometria = (id: number): Coisa => ({ id, attributes: { position: { itemSize: 3 } } });
const programa = (id: number): Programa => ({ id, getAttributes: () => ({ position: { location: 0, locationSize: 1 }, instanceMatrix: { location: 1, locationSize: 4 } }) });
const SOLIDO = { wireframe: false }, ARAME = { wireframe: true };

/** Uma geometria de verdade: o número da versão é dela. O segundo atributo é intercalado. */
const deVerdade = (): THREE.BufferGeometry => new THREE.BufferGeometry()
  .setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3))
  .setAttribute('uv', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Float32Array(12), 4), 2, 0));
const LUGARES = { position: 0, uv: 1, aExtra: 2, instanceMatrix: 3, instanceColor: 7 };
const programaCheio = (id: number, nomes: (keyof typeof LUGARES)[]): Programa => {
  const a = Object.fromEntries(nomes.map((n) => [n, { location: LUGARES[n], locationSize: n === 'instanceMatrix' ? 4 : 1 }]));
  return { id, getAttributes: () => a };
};
interface Instancias extends Objeto { instanceColor?: object | null }
const deInstancia = (n: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(n * 2), n);

describe('o remendo do three', () => {
  it('DS52: desenhar de novo o que não mudou não olha nenhum atributo; trocar um, sim', () => {
    const lidos = [jogo(), original()].map(({ estados, chamadas }) => {
      const g = deVerdade(), p = programaCheio(1, ['position', 'uv', 'instanceMatrix']), o = instancias(1);
      let n = 0;
      g.attributes = new Proxy(g.attributes, { get: (t, k: string) => { n++; return t[k]; } });
      const desenhar = (): { leu: number; ligou: number } => {
        n = chamadas.length = 0;
        estados.setup(o, SOLIDO, p, g as unknown as Coisa, null);
        return { leu: n, ligou: chamadas.filter((c) => c.startsWith('bindBuffer')).length };
      };
      expect(desenhar().ligou).toBe(3);
      const parado = desenhar();
      expect(parado.ligou).toBe(0);
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
      expect(desenhar().ligou).toBe(3);
      expect(desenhar()).toEqual(parado);
      return parado.leu;
    });
    expect(lidos[0], REFAZER).toBe(0);
    expect(lidos[1], 'o three deixou de conferir atributo por atributo: tire o remendo').toBeGreaterThan(0);
  });

  it.each([1, 2, 3, 4])('DS52: em qualquer ordem de trocas, os buffers ligados são os do original (sorteio %i)', (semente) => {
    const rng = sorteio(semente), um = (n: number) => Math.floor(rng() * n);
    const comuns: Instancias[] = [malha(1), malha(2)], lotes: Instancias[] = [3, 4, 5].map((id) => ({ ...instancias(id), instanceMatrix: deInstancia(16), instanceColor: null }));
    const objetos = [...comuns, ...lotes], geos = Array.from({ length: 4 }, deVerdade);
    const programas = [programaCheio(1, ['position']), programaCheio(2, ['position', 'uv', 'instanceMatrix']), programaCheio(3, ['position', 'uv', 'aExtra', 'instanceMatrix', 'instanceColor'])];
    const usados: THREE.BufferAttribute[] = [new THREE.BufferAttribute(new Float32Array(9), 3), new THREE.BufferAttribute(new Float32Array(9), 3)];
    /** Tudo que o jogo faz com uma geometria ou uma malha entre dois desenhos. */
    const trocas: Record<string, (g: THREE.BufferGeometry, o: Instancias) => void> = {
      novo: (g) => g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)),
      repetido: (g) => g.setAttribute('position', usados[um(2)]),
      intercalado: (g) => g.setAttribute('uv', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Float32Array(12), 4), 2, um(2))),
      entra: (g) => g.setAttribute('aExtra', deInstancia(3)),
      sai: (g) => g.deleteAttribute('aExtra'),
      daGeometria: (g) => (g.hasAttribute('instanceMatrix') ? g.deleteAttribute('instanceMatrix') : g.setAttribute('instanceMatrix', deInstancia(16))),
      indice: (g) => g.setIndex(um(3) ? [0, 1, 2] : null),
      copia: (g) => g.copy(deVerdade()),
      conteudo: (g) => { g.attributes.position.needsUpdate = true; },
      matriz: (_, o) => { if (o.isInstancedMesh) o.instanceMatrix = deInstancia(16); },
      cor: (_, o) => { if (o.isInstancedMesh) o.instanceColor = um(2) ? deInstancia(3) : null; },
    };
    const nomes = Object.keys(trocas), ligou = Object.fromEntries(nomes.map((n) => [n, 0]));
    let lados = [jogo(), original()], quietos = 0;
    for (let k = 0; k < 4000; k++) {
      const o = objetos[um(5)], g = geos[um(4)], p = programas[um(3)], nome = nomes[um(nomes.length)], troca = rng() < 0.3;
      if (rng() < 0.002) lados = [jogo(), original()];
      const soltar = rng() < 0.01;
      const desenhar = (): string[] => {
        const [a, b] = lados.map(({ estados, chamadas }) => {
          chamadas.length = 0;
          estados.setup(o, SOLIDO, p, g as unknown as Coisa, g.index);
          return [...chamadas];
        });
        if (a.join() !== b.join()) expect.fail(`passo ${k} (${troca ? nome : 'sem troca'}): as chamadas do WebGL não são as do original`);
        return a;
      };
      if (soltar) for (const l of lados) l.estados.releaseStatesOfGeometry(g as unknown as Coisa);
      desenhar();
      if (troca) {
        trocas[nome](g, o);
        if (desenhar().some((c) => c.startsWith('bindBuffer'))) ligou[nome]++;
      } else if (desenhar().length === 0) quietos++;
    }
    expect(quietos).toBeGreaterThan(2500);
    // Cada tipo de troca foi mesmo percebida; mexer só no conteúdo não religa nada (quem o sobe é `attributes.update`).
    for (const n of nomes) if (n === 'conteudo') expect(ligou[n]).toBe(0); else expect(ligou[n], n).toBeGreaterThan(5);
  });

  it('DS52: o jogo só troca atributo por `setAttribute` e `deleteAttribute`, que o número da versão conta', () => {
    const pasta = new URL('../src/', import.meta.url), porFora: string[] = [];
    const arquivos = (readdirSync(pasta, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts')).map((f) => new URL(f, pasta));
    expect(arquivos.length).toBeGreaterThan(100);
    for (const f of arquivos) for (const [i, l] of readFileSync(f, 'utf8').split('\n').entries()) {
      if (/\battributes(\??\.\w+|\[[^\]]+\])?!? *=(?!=)|delete [\w.!]*\battributes\b|assign\([\w.!]*\battributes\b/.test(l) && !/^\s*(const|let|\*|\/\/)/.test(l)) porFora.push(`${f.pathname.split('/').pop()}:${i + 1}`);
    }
    expect(porFora).toEqual([]);
  });

  it('descartar uma malha de instâncias não percorre as geometrias dos outros', () => {
    const visitas = [jogo(), original()].map(({ estados, conta, vivos }) => {
      const p = programa(1), g = Array.from({ length: 300 }, (_, i) => geometria(i + 1));
      g.forEach((x, i) => estados.setup(instancias(1000 + i), SOLIDO, p, x, null));
      const antes = vivos.size;
      conta.visitas = 0;
      estados.releaseStatesOfObject(instancias(1007));
      expect(vivos.size).toBe(antes - 1);
      return conta.visitas;
    });
    expect(visitas[0], REFAZER).toBeLessThanOrEqual(2);
    // Se o original também passar a visitar só as suas, o remendo pode sair.
    expect(visitas[1], 'o three consertou o laço: tire o remendo').toBeGreaterThanOrEqual(299);
  });

  it('a mesma geometria em várias malhas: só saem os VAOs de quem foi descartado', () => {
    const { estados, vivos, indice } = jogo();
    const g = geometria(1), cortada = geometria(2), p = programa(1), sombra = programa(2);
    const a = instancias(10), b = instancias(11), comum = malha(12);
    for (const o of [a, b, comum]) for (const q of [p, sombra]) estados.setup(o, SOLIDO, q, g, null);
    // O recorte pela vista desenha a mesma malha com outra geometria.
    estados.setup(a, SOLIDO, p, cortada, null);
    expect(vivos.size).toBe(7);
    estados.releaseStatesOfObject(a);
    expect(vivos.size).toBe(4);
    // Descartada de novo, e a que nunca foi desenhada: nada muda.
    estados.releaseStatesOfObject(a);
    estados.releaseStatesOfObject(instancias(99));
    expect(vivos.size).toBe(4);
    // Fora de ordem: a geometria antes da malha que ainda a usa. E o mesmo objeto volta a ser desenhado.
    estados.releaseStatesOfGeometry(g);
    expect(vivos.size).toBe(0);
    estados.releaseStatesOfObject(b);
    estados.setup(b, SOLIDO, p, g, null);
    expect(vivos.size).toBe(1);
    estados.releaseStatesOfObject(b);
    expect([vivos.size, indice.size]).toEqual([0, 0]);
  });

  it.each([1, 2, 3, 4])('em qualquer ordem de desenho e descarte, os VAOs vivos são os do original (sorteio %i)', (semente) => {
    const rng = sorteio(semente), um = (n: number) => Math.floor(rng() * n);
    const objetos = Array.from({ length: 24 }, (_, i) => (i % 4 ? instancias : malha)(i + 1));
    const geometrias = Array.from({ length: 16 }, (_, i) => geometria(i + 1)), programas = [1, 2, 3].map(programa);
    let lados = [jogo(), original()];
    let descartes = 0, ligados = 0;
    for (let k = 0; k < 3000; k++) {
      const o = objetos[um(24)], g = geometrias[um(16)], p = programas[um(3)], m = um(8) ? SOLIDO : ARAME, sorte = rng();
      // Contexto perdido: o three monta outro `WebGLBindingStates`, e o velho ainda ouve os descartes.
      const velhos = lados;
      if (sorte > 0.998) lados = [jogo(), original()];
      for (const { estados } of new Set([...velhos, ...lados])) {
        if (sorte < 0.7) { if (lados.some((l) => l.estados === estados)) estados.setup(o, m, p, g, null); }
        else if (sorte < 0.87) { if (o.isInstancedMesh) estados.releaseStatesOfObject(o); }
        else if (sorte < 0.97) estados.releaseStatesOfGeometry(g);
        else if (sorte < 0.99) estados.releaseStatesOfProgram(p);
        else if (sorte < 0.992) estados.dispose();
      }
      if (sorte >= 0.7) descartes++;
      const [a, b] = lados;
      // Tirando a ordem de apagar, o WebGL ouve as mesmas chamadas: a imagem não tem como mudar.
      if (a.chamadas.join('\n') !== b.chamadas.join('\n')) expect.fail(`passo ${k}: as chamadas do WebGL não são as do original`);
      ligados += a.chamadas.splice(0).filter((c) => c.startsWith('bindVertexArray')).length;
      b.chamadas.length = 0;
      if (a.vivos.size !== b.vivos.size || [...a.vivos].some((v) => !b.vivos.has(v))) expect.fail(`passo ${k}: ${a.vivos.size} VAOs vivos, e o original tem ${b.vivos.size}`);
    }
    expect(descartes).toBeGreaterThan(700);
    expect(ligados).toBeGreaterThan(1500);
    for (const { estados, vivos, indice, conta } of lados) {
      for (const o of objetos) if (o.isInstancedMesh) estados.releaseStatesOfObject(o);
      for (const g of geometrias) estados.releaseStatesOfGeometry(g);
      expect([vivos.size, indice.size, conta.apagadosEmFalso]).toEqual([0, 0, 0]);
    }
  });
});
