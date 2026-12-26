import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ESMAECER,
  NIVEIS_ESMAECER,
  criarEsmaecer,
  esmaecerFixoParaTeste,
  injetarEsmaecer,
  lancadoresEsmaeciveis,
  marcarEsmaecivel,
} from '../src/sombra_esmaecer';
import { pedidosSombra } from '../src/sombra_cache';
import { CAMADA_SO_SOMBRA } from '../src/mancha_contato_view';
import { gemeaDePrepasseT3 } from '../src/copa_t3_view';
import { compilar } from './apoio/shader';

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
    ESMAECER.duracaoS = 1;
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
    const shader = compilar(v, { fragmentShader: 'void main() {}', vertexShader: '' });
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

  it('DO1: a transição só avisa o cache quando a grade muda de verdade, com os objetos dela, e o valor passa os mesmos limiares', () => {
    // Os limiares do shader, lidos do texto dele: quantos texels de 16 ficam com o valor `u`.
    const divisor = Number(/ \+ 0\.5\) \/ ([\d.]+);/.exec(injetarEsmaecer('void main() {}'))![1]);
    const ficam = (u: number): number => Array.from({ length: 16 }, (_, k) => (k + 0.5) / divisor).filter((l) => l <= u).length;
    for (const sobe of [true, false]) {
      const e = criarEsmaecer();
      const c = chunk('chunk:0,0');
      pedidosSombra.tudo = '';
      pedidosSombra.objetos.length = 0;
      if (sobe) e.entrar([c.grupo], 0);
      else e.sair([c.grupo], 0);
      // DS23: no começo o mapa não muda: a que entra não grava nada e a que sai está inteira.
      expect(pedidosSombra.objetos).toEqual([]);
      const u = compilar(c.arvore.customDepthMaterial as THREE.MeshDepthMaterial, { fragmentShader: 'void main() {}', vertexShader: '' }).uniforms.uEsmaecer as { value: number };
      let avisos = 0;
      let antes = ficam(u.value);
      for (let ms = 5; ms < 1000; ms += 5) {
        pedidosSombra.objetos.length = 0;
        e.quadro(ms);
        const f = sobe ? ms / 1000 : 1 - ms / 1000;
        // Na divisa de um nível a conta do shader (float de 32 bits) já não dizia de que lado caía.
        if (Math.abs(((f * 16 + 0.5) % 1) - 0.5) < 0.499) expect(ficam(u.value)).toBe(ficam(f));
        const agora = ficam(u.value);
        expect(pedidosSombra.objetos.length > 0).toBe(agora !== antes);
        if (agora !== antes) avisos++;
        antes = agora;
      }
      expect(avisos).toBeGreaterThan(10);
      expect(avisos).toBeLessThanOrEqual(NIVEIS_ESMAECER);
      pedidosSombra.objetos.length = 0;
      e.quadro(1000);
      expect(new Set(pedidosSombra.objetos)).toEqual(new Set([c.flora, c.casca]));
      // Nunca o redesenho sem olhar onde estão.
      expect(pedidosSombra.tudo).toBe('');
    }
  });

  it('DS23: quem entra só vai ao passe no primeiro nível, e sai da transição lançando sombra', () => {
    const lanca = (c: ReturnType<typeof chunk>): boolean[] => [c.arvore, c.casca, c.mancha].map((m) => m.castShadow);
    for (const fim of ['no tempo', 'antes do primeiro nível']) {
      const e = criarEsmaecer(), c = chunk('chunk:0,0');
      e.entrar([c.grupo], 0);
      expect(lanca(c)).toEqual([false, false, false]);
      e.quadro(5);
      expect(lanca(c)).toEqual([false, false, false]);
      if (fim === 'no tempo') {
        pedidosSombra.objetos.length = 0;
        e.quadro(70);
        expect(pedidosSombra.objetos).toContain(c.flora);
        expect(lanca(c)).toEqual([true, true, false]);
        e.quadro(1000);
      } else e.concluir();
      expect(lanca(c)).toEqual([true, true, false]);
      // O aquecimento do boot precisa delas no passe desde já.
      e.entrar([c.grupo], 2000, true);
      expect(lanca(c)).toEqual([true, true, false]);
      e.concluir();
    }
  });

  it('DS23: a variante só se marca de novo quando a chave do programa dela muda', () => {
    const e = criarEsmaecer(), c = chunk('chunk:0,0');
    let chave = 'a';
    c.prof.customProgramCacheKey = () => chave;
    const versao = (): number => { e.entrar([c.grupo], 0); const v = (c.arvore.customDepthMaterial as THREE.Material).version; e.concluir(); return v; };
    const primeira = versao();
    expect(versao()).toBe(primeira);
    chave = 'b';
    expect(versao()).toBeGreaterThan(primeira);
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

  it.each(['no tempo', 'por outra troca'])('B53: a copa com a gêmea do pré-passe volta à vista da câmera (fim %s)', (fim) => {
    const e = criarEsmaecer();
    const c = chunk('chunk:1,0');
    const principal = new THREE.Layers();
    // A gêmea é filha da copa e divide com ela o MESMO objeto de camadas.
    const gemea = gemeaDePrepasseT3(c.arvore, (m) => m as THREE.Material);
    // Sai e volta do cache mais de uma vez.
    for (let volta = 0; volta < 3; volta++) {
      e.sair([c.grupo], 0);
      expect(c.arvore.layers.test(principal)).toBe(false);
      expect(gemea.layers.test(principal)).toBe(false);
      if (fim === 'no tempo') e.quadro(5000);
      else e.concluir();
      expect(c.arvore.layers.test(principal)).toBe(true);
      expect(gemea.layers.test(principal)).toBe(true);
    }
  });

  it('uma troca nova conclui a anterior; o descartado no meio não volta', () => {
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
});
