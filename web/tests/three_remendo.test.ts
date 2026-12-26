/**
 * O remendo do three (`patches/`, por `pnpm patch`): descartar uma malha de instâncias só visita as geometrias
 * com que ela foi desenhada, e não todas as vivas. O que se testa é o arquivo que o jogo empacota, contra o
 * original, que segue sem remendo em `three/src`: as mesmas chamadas ao WebGL e os mesmos VAOs vivos a cada passo.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sorteio } from '../src/sim/rng';

const PASTA = join(dirname(createRequire(import.meta.url).resolve('three/src/Three.js')), '..');
const REFAZER = 'o remendo do three não está valendo: veja "Remendo do three" em docs/guias/render.md';

interface Objeto { id: number; isInstancedMesh: boolean; instanceMatrix?: object }
interface Coisa { id: number; attributes: Record<string, object> }
interface Programa { id: number; getAttributes(): object }
interface Estados {
  setup(o: Objeto, m: { wireframe: boolean }, p: Programa, g: Coisa, i: null): void;
  dispose(): void;
  releaseStatesOfGeometry(g: Coisa): void;
  releaseStatesOfObject(o: Objeto): void;
  releaseStatesOfProgram(p: Programa): void;
}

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
    gl, { get: () => ({ buffer: {}, type: 5126, bytesPerElement: 4 }), update: () => undefined }) as Estados;
  return { estados, vivos, indice, conta, chamadas };
}
const jogo = () => montar('build/three.module.js'), original = () => montar('src/renderers/webgl/WebGLBindingStates.js');

const malha = (id: number): Objeto => ({ id, isInstancedMesh: false });
const instancias = (id: number): Objeto => ({ id, isInstancedMesh: true, instanceMatrix: { itemSize: 16, isInstancedBufferAttribute: true } });
const geometria = (id: number): Coisa => ({ id, attributes: { position: { itemSize: 3 } } });
const programa = (id: number): Programa => ({ id, getAttributes: () => ({ position: { location: 0, locationSize: 1 }, instanceMatrix: { location: 1, locationSize: 4 } }) });
const SOLIDO = { wireframe: false }, ARAME = { wireframe: true };

describe('o remendo do three', () => {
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
