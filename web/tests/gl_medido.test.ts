import { describe, expect, it } from 'vitest';
import { VigiaGl, cronometrarGl, esvaziarGl, semChamadas } from '../src/gl_medido';
import { nomeDoPrograma } from '../src/teste_gpu_jogo';

/** Um contexto de mentira: as funções no protótipo, como no navegador, e uma já trocada no objeto (o contador de envios). */
function contexto() {
  const chegou: unknown[][] = [];
  const nomes = ['bindBuffer', 'bindTexture', 'activeTexture', 'bindVertexArray', 'bufferSubData', 'texSubImage2D', 'vertexAttribPointer', 'uniform1f', 'drawElements', 'useProgram', 'enable', 'createFramebuffer', 'getParameter', 'pixelStorei', 'bindAttribLocation'];
  const proto = Object.fromEntries(nomes.map((n) => [n, (...a: unknown[]) => { chegou.push([n, ...a]); return n; }]));
  const gl = Object.create(proto) as Record<string, (...a: unknown[]) => unknown>;
  const contado = (...a: unknown[]): unknown => proto.bufferSubData(...a);
  gl.bufferSubData = contado;
  return { gl, chegou, contado };
}

describe('GL vazio', () => {
  it('desenho e estado não chegam; leitura, criação e pixelStorei, sim', () => {
    const { gl, chegou } = contexto(), passou = { envios: 0, alvos: 0 };
    esvaziarGl(gl, passou);
    for (const f of ['uniform1f', 'drawElements', 'useProgram', 'enable']) gl[f](1);
    expect(chegou).toEqual([]);
    expect(gl.getParameter(7)).toBe('getParameter');
    gl.pixelStorei(1, 2);
    gl.bindAttribLocation(1);
    gl.createFramebuffer();
    expect(chegou.map((c) => c[0])).toEqual(['getParameter', 'pixelStorei', 'bindAttribLocation', 'createFramebuffer']);
    expect(passou).toEqual({ envios: 0, alvos: 1 });
  });

  it('o dado que sobe vai de verdade, no objeto que o three crê ligado', () => {
    const { gl, chegou } = contexto(), passou = { envios: 0, alvos: 0 };
    esvaziarGl(gl, passou);
    gl.bindBuffer(0x8892, 'A');
    gl.bindBuffer(0x8892, 'B');
    gl.bufferSubData(0x8892, 0, 'dado');
    expect(chegou).toEqual([['bindBuffer', 0x8892, 'B'], ['bufferSubData', 0x8892, 0, 'dado']]);
    chegou.length = 0;
    gl.activeTexture(0x84c3);
    gl.bindTexture(0x8513, 'cubo');
    gl.activeTexture(0x84c1);
    gl.bindTexture(0x8513, 'outro');
    gl.activeTexture(0x84c3);
    // A face sobe no cubo ligado naquela unidade.
    gl.texSubImage2D(0x8516, 0);
    expect(chegou).toEqual([['activeTexture', 0x84c3], ['bindTexture', 0x8513, 'cubo'], ['texSubImage2D', 0x8516, 0]]);
    chegou.length = 0;
    // O atributo e o índice ficam gravados no VAO certo.
    gl.bindVertexArray('vao');
    gl.vertexAttribPointer(2);
    gl.bindBuffer(0x8893, 'I');
    expect(chegou).toEqual([['bindVertexArray', 'vao'], ['bindBuffer', 0x8892, 'B'], ['vertexAttribPointer', 2], ['bindVertexArray', 'vao'], ['bindBuffer', 0x8893, 'I']]);
    expect(passou.envios).toBe(4);
  });

  it('devolve o contexto como era: a função trocada antes e as do protótipo', () => {
    const { gl, chegou, contado } = contexto();
    for (const trocar of [() => esvaziarGl(gl, { envios: 0, alvos: 0 }), () => cronometrarGl(gl, semChamadas())]) {
      const voltar = trocar();
      expect(Object.keys(gl).length).toBeGreaterThan(10);
      voltar();
      voltar();
      expect(Object.keys(gl)).toEqual(['bufferSubData']);
      expect(gl.bufferSubData).toBe(contado);
    }
    gl.drawElements(9);
    expect(chegou).toEqual([['drawElements', 9]]);
  });
});

it('GL cronometrado: repassa tudo e separa as chamadas de mais de 0,5 ms', () => {
  const { gl, chegou } = contexto(), c = semChamadas();
  let t = 0, passo = 0.1;
  cronometrarGl(gl, c, () => (t += passo));
  expect(gl.getParameter(3, 4)).toBe('getParameter');
  passo = 2;
  gl.drawElements(5);
  gl.drawElements(6);
  expect(chegou).toEqual([['getParameter', 3, 4], ['drawElements', 5], ['drawElements', 6]]);
  expect(c).toMatchObject({ chamadas: 3, longas: 2, quais: { drawElements: { vezes: 2, pior_ms: 2 } } });
  expect(c.ms).toBeCloseTo(4.1);
});

describe('a vigia da corrida', () => {
  it('soma por quadro, guarda a chamada longa com o programa em uso e devolve o contexto', () => {
    const custo: Record<string, number> = { useProgram: 0, bufferSubData: 0.1, drawElements: 0.2, uniform1f: 9 }, chegou: unknown[][] = [];
    let t = 0;
    const proto = Object.fromEntries(Object.keys(custo).map((n) => [n, (...a: unknown[]) => { t += custo[n]; chegou.push([n, ...a]); return n; }]));
    const gl = Object.create(proto) as Record<string, (...a: unknown[]) => unknown>;
    const v = new VigiaGl(gl, (p) => (p === 'P' ? 'copa' : undefined), () => t);
    gl.useProgram('P');
    expect(gl.drawElements(4, 6)).toBe('drawElements');
    custo.drawElements = 12;
    gl.drawElements(4, 6);
    custo.bufferSubData = 3;
    gl.bufferSubData(1, 0, 'dado');
    // Com a fila cheia, até o uniform espera.
    gl.uniform1f(1, 2);
    const q = v.quadro();
    expect(q.ms).toBeCloseTo(24.2, 6);
    expect(q.longas.map(({ nome, programa }) => [nome, programa])).toEqual([['drawElements', 'copa'], ['bufferSubData', undefined], ['uniform1f', undefined]]);
    // Os argumentos chegam na mesma conta: o WebGL escolhe a assinatura pelo número deles.
    expect(chegou.map((c) => c.length - 1)).toEqual([1, 2, 2, 3, 2]);
    expect(v.quadro()).toEqual({ ms: 0, longas: [], vao: null, depois_ms: 0 });
    v.soltar();
    expect(Object.keys(gl)).toEqual([]);
  });

  it('a lista de um quadro sem chamada longa não recebe a do seguinte', () => {
    const { gl } = contexto();
    let t = 0, passo = 0;
    const v = new VigiaGl(gl, () => undefined, () => (t += passo));
    gl.enable(1);
    const curto = v.quadro();
    passo = 3;
    gl.enable(1);
    expect(curto.longas).toEqual([]);
    expect(v.quadro().longas).toEqual([{ nome: 'enable', ms: 3 }]);
  });

  it('o maior vão sem GL diz entre que chamadas foi, desde o começo do quadro', () => {
    const { gl } = contexto();
    let t = 0;
    const v = new VigiaGl(gl, (p) => (p === 'P' ? 'copa' : undefined), () => t);
    t = 7;
    gl.useProgram('P');
    t = 10;
    gl.uniform1f(1);
    t = 70;
    gl.drawElements(1);
    t = 75;
    gl.enable(1);
    expect(v.quadro().vao).toEqual({ ms: 60, de: 'uniform1f', ate: 'drawElements', programa: 'copa' });
    // O tempo da última chamada GL até o quadro seguinte sai à parte: é a espera da tela ou uma parada depois do desenho. O de antes da primeira chamada é vão.
    t = 200;
    expect(v.quadro()).toEqual({ ms: 0, longas: [], vao: null, depois_ms: 125 });
    t = 220;
    gl.enable(1);
    t = 230;
    gl.enable(1);
    t = 290;
    expect(v.quadro()).toMatchObject({ vao: { ms: 20, de: null, ate: 'enable' }, depois_ms: 60 });
  });

  it('o programa do GL sai com o nome do material', () => {
    const r = (programs?: unknown[]) => ({ info: { programs } }) as unknown as Parameters<typeof nomeDoPrograma>[0];
    expect(nomeDoPrograma(r([{ name: 'grama', program: 'G' }, { name: 'copa', program: 'C' }]), 'C')).toBe('copa');
    expect(nomeDoPrograma(r([{ name: '', program: 'C' }]), 'C')).toBe('sem nome');
    expect(nomeDoPrograma(r(), 'C')).toBeUndefined();
  });

  it('as longas têm teto, e ficam as piores, mesmo a que vem no fim', () => {
    const { gl } = contexto();
    let t = 0, passo = 1;
    const v = new VigiaGl(gl, () => undefined, () => (t += passo));
    for (let i = 0; i < 40; i++) gl.bufferSubData(1);
    passo = 45;
    gl.drawElements(1);
    const q = v.quadro();
    expect(q.ms).toBe(85);
    expect(q.longas).toHaveLength(12);
    expect(q.longas.filter((l) => l.ms === 45)).toEqual([{ nome: 'drawElements', ms: 45 }]);
    v.soltar();
  });

  it('a espera pelo programa novo sai com o nome dele, e a cópia de tela conta', () => {
    let t = 0;
    const gl = { useProgram: () => {}, getProgramInfoLog: () => '', copyTexSubImage2D: () => {} } as unknown as Record<string, (...a: unknown[]) => unknown>;
    const v = new VigiaGl(gl, (p) => String(p), () => (t += 2));
    gl.useProgram('velho');
    gl.getProgramInfoLog('novo');
    gl.copyTexSubImage2D(1);
    expect(v.quadro().longas).toEqual([{ nome: 'useProgram', ms: 2, programa: 'velho' }, { nome: 'getProgramInfoLog', ms: 2, programa: 'novo' }, { nome: 'copyTexSubImage2D', ms: 2 }]);
    v.soltar();
  });
});
