import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { OTIM } from '../src/otim';
import {
  ESMAECER,
  criarEsmaecer,
  esmaecerFixoParaTeste,
  injetarEsmaecer,
  lancadoresEsmaeciveis,
  limiarEsmaecer,
  marcarEsmaecivel,
} from '../src/sombra_esmaecer';
import { CAMADA_SO_SOMBRA } from '../src/mancha_contato_view';
import { planoSolNaTroca } from '../src/testes_versao';
import { MARGEM_JANELA } from '../src/sim/mapa/gerenciador';

/** Um grupo de chunk com a flora (2 malhas, uma com material de profundidade próprio) e a mancha (não esmaece). */
function chunk(nome: string): { grupo: THREE.Group; flora: THREE.Group; arvore: THREE.InstancedMesh; casca: THREE.Mesh; mancha: THREE.Mesh; prof: THREE.MeshDepthMaterial } {
  const grupo = new THREE.Group();
  grupo.name = nome;
  const flora = new THREE.Group();
  const prof = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  prof.name = 'sombra-arvore';
  const arvore = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 3);
  arvore.castShadow = true;
  arvore.customDepthMaterial = prof;
  flora.add(arvore);
  const casca = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  casca.castShadow = true;
  casca.layers.set(CAMADA_SO_SOMBRA);
  const mancha = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  marcarEsmaecivel(flora);
  marcarEsmaecivel(casca);
  grupo.add(flora, casca, mancha);
  return { grupo, flora, arvore, casca, mancha, prof };
}

describe('AC13 — sombra da faixa que entra e sai no tempo', () => {
  afterEach(() => {
    OTIM.esmaecerSombra = true;
    ESMAECER.duracaoS = 1;
  });

  it('a grade de Bayer 4×4 tem os 16 limiares, de 1/32 a 31/32', () => {
    const vistos = new Set<number>();
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) vistos.add(limiarEsmaecer(x, y));
    expect(vistos.size).toBe(16);
    expect(Math.min(...vistos)).toBeCloseTo(1 / 32);
    expect(Math.max(...vistos)).toBeCloseTo(31 / 32);
    expect(limiarEsmaecer(5, 6)).toBe(limiarEsmaecer(1, 2));
    // A meio caminho, metade dos texels fica.
    let ficam = 0;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (limiarEsmaecer(x, y) <= 0.5) ficam++;
    expect(ficam).toBe(8);
  });

  it('o descarte entra no começo do main, também no fragmento vazio', () => {
    const vazio = injetarEsmaecer('void main() {}\n');
    expect(vazio).toContain('uniform float uEsmaecer;');
    expect(vazio).toMatch(/void main\(\) \{\s*if \(esmaecerLimiar\(gl_FragCoord\.xy\) > uEsmaecer\) discard;/);
    const comum = injetarEsmaecer('#include <common>\nvoid main() {\n\tgl_FragColor = vec4(1.0);\n}');
    expect(comum.indexOf('uEsmaecer;')).toBeLessThan(comum.indexOf('void main()'));
    expect(comum).toContain('gl_FragColor = vec4(1.0);');
    expect(injetarEsmaecer('sem main')).toBe('sem main');
  });

  it('só a flora e a casca marcadas, e só o que lança sombra', () => {
    const c = chunk('chunk:0,0');
    expect(lancadoresEsmaeciveis(c.grupo)).toEqual([c.arvore, c.casca]);
  });

  it('entrada: a variante sobe de 0 a 1 em ~1 s e o material volta no fim', () => {
    const e = criarEsmaecer();
    const c = chunk('chunk:0,0');
    e.entrar([c.grupo], 1000);
    expect(e.ativas).toBe(1);
    const v = c.arvore.customDepthMaterial as THREE.MeshDepthMaterial;
    expect(v).not.toBe(c.prof);
    expect(v.name).toBe('sombra-arvore+esmaecer');
    expect(v.depthPacking).toBe(THREE.RGBADepthPacking);
    expect(c.casca.customDepthMaterial?.name).toBe('profundidade+esmaecer');
    // O uniforme entra no shader pela cadeia do material de origem.
    const shader = { uniforms: {} as Record<string, { value: unknown }>, fragmentShader: 'void main() {}', vertexShader: '' };
    v.onBeforeCompile(shader as never, null as never);
    const u = shader.uniforms.uEsmaecer as { value: number };
    expect(u.value).toBe(0);
    expect(v.customProgramCacheKey()).toContain('|esmaecer');
    e.quadro(1500);
    expect(u.value).toBeCloseTo(0.5);
    e.quadro(2000);
    expect(e.ativas).toBe(0);
    expect(c.arvore.customDepthMaterial).toBe(c.prof);
    expect(c.casca.customDepthMaterial).toBeUndefined();
    expect(u.value).toBe(1);
  });

  it('saída: a flora vai aos fantasmas só na camada de sombra, apaga e volta ao chunk', () => {
    const e = criarEsmaecer();
    const c = chunk('chunk:1,0');
    e.sair([c.grupo], 0);
    expect(c.flora.parent).toBe(e.fantasmas);
    expect(c.casca.parent).toBe(e.fantasmas);
    expect(c.mancha.parent).toBe(c.grupo);
    const soSombra = new THREE.Layers();
    soSombra.set(CAMADA_SO_SOMBRA);
    expect(c.arvore.layers.mask).toBe(soSombra.mask);
    const principal = new THREE.Layers();
    expect(c.arvore.layers.test(principal)).toBe(false);
    e.quadro(250);
    e.quadro(1000);
    expect(e.ativas).toBe(0);
    expect(c.flora.parent).toBe(c.grupo);
    expect(c.casca.parent).toBe(c.grupo);
    expect(c.arvore.layers.test(principal)).toBe(true);
    expect(c.casca.layers.mask).toBe(soSombra.mask);
    expect(c.arvore.customDepthMaterial).toBe(c.prof);
  });

  it('uma troca nova conclui a anterior; o descartado no meio não volta; desligado, nada muda', () => {
    const e = criarEsmaecer();
    const a = chunk('chunk:0,0');
    const b = chunk('chunk:1,0');
    e.entrar([a.grupo], 0);
    e.sair([b.grupo], 0);
    b.flora.removeFromParent();
    e.concluir();
    expect(e.ativas).toBe(0);
    expect(a.arvore.customDepthMaterial).toBe(a.prof);
    expect(b.flora.parent).toBeNull();
    expect(b.casca.parent).toBe(b.grupo);
    OTIM.esmaecerSombra = false;
    e.entrar([a.grupo], 0);
    e.sair([a.grupo], 0);
    expect(e.ativas).toBe(0);
    expect(a.flora.parent).toBe(a.grupo);
  });

  it('a copa que troca o material no meio fica com o dela', () => {
    const e = criarEsmaecer();
    const c = chunk('chunk:0,0');
    e.entrar([c.grupo], 0);
    const t3 = new THREE.MeshDepthMaterial();
    c.arvore.customDepthMaterial = t3;
    e.quadro(5000);
    expect(c.arvore.customDepthMaterial).toBe(t3);
  });

  it('o teste de GPU fixa a meio caminho e desfaz', () => {
    const c = chunk('chunk:0,0');
    const desfazer = esmaecerFixoParaTeste([c.grupo], 0.5);
    expect(c.arvore.customDepthMaterial?.name).toBe('sombra-arvore+esmaecer');
    desfazer();
    expect(c.arvore.customDepthMaterial).toBe(c.prof);
  });

  it('o momento leva para a borda do lado do sol, cruzando a margem', () => {
    // Azimute 270° (oeste, x−): sai a 38 células da borda oeste, anda até 20.
    const oeste = planoSolNaTroca(270, 40, 5);
    expect(oeste.lado).toBe('oeste');
    expect(oeste.de.x).toBeGreaterThan(MARGEM_JANELA);
    expect(oeste.para.x).toBeLessThan(MARGEM_JANELA);
    expect(oeste.de.z).toBe(MARGEM_JANELA + 8);
    expect(planoSolNaTroca(90, 40, 40).lado).toBe('leste');
    expect(planoSolNaTroca(90, 40, 40).para.x).toBeGreaterThan(80 - MARGEM_JANELA);
    expect(planoSolNaTroca(180, 40, 40).lado).toBe('sul');
    expect(planoSolNaTroca(10, 40, 40).lado).toBe('norte');
  });
});
