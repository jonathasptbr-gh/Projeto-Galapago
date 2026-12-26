import * as THREE from 'three';
import { WebGLUniforms } from 'three/src/renderers/webgl/WebGLUniforms.js';
import { describe, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import terrenosJson from '../../dados/terrenos.json';
import { criarSistemaGrama } from '../src/grama_view';
import { limitarGeometria } from '../src/limites_geometria';
import { malhaSombraMoitas } from '../src/mancha_contato_view';
import { PathView } from '../src/path_view';
import { adiantarRecorteGrama } from '../src/recorte_grama';
import { andar, deUmaVez, type AosPoucos } from '../src/sim/aos_poucos';
import { PASSO_SOMBRA_MOITA } from '../src/sim/mapa/mancha_contato';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { entregarLajes, lajeSob, sobreALaje, type Laje } from '../src/sim/mapa/lajes_montanha';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaEm, aguaPodeTocar, trocarMemoriaHidro } from '../src/sim/mapa/hidrografia';
import { blocosNoCampo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { Mundo, REGRA_MONTANHA, REGRA_RELEVO, SUPERFICIE } from '../src/sim/mundo';
import { criarCampoNiveis, inclinacaoEm, indiceNivel, normaisDaFileira, normalDoVertice, trianguloAte, type CampoNiveis } from '../src/sim/niveis';
import { Superficie, type SuperficieConfig } from '../src/sim/superficie';
import { criarEsmaecer, marcarEsmaecivel } from '../src/sombra_esmaecer';
import { Assinatura } from '../src/sombra_cache';
import { geometriaTerrenoRelevo, terrenoAosPoucos } from '../src/terreno_relevo_view';
import { esquecerMandados, tirarLixoDosUniformes } from '../src/uniformes_sem_lixo';

function aleatorio(semente: number): () => number {
  let s = semente;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

describe('DS23: os uniformes sem lixo mandam o que o three manda', () => {
  const GL = { FLOAT: 0x1406, VEC2: 0x8b50, VEC3: 0x8b51, VEC4: 0x8b52, MAT3: 0x8b5b, MAT4: 0x8b5c, INT: 0x1404 };
  const DECLARADOS = [
    { name: 'f', type: GL.FLOAT, size: 1 }, { name: 'v2', type: GL.VEC2, size: 1 }, { name: 'v3', type: GL.VEC3, size: 1 }, { name: 'cor', type: GL.VEC3, size: 1 },
    { name: 'v4', type: GL.VEC4, size: 1 }, { name: 'm3', type: GL.MAT3, size: 1 }, { name: 'm4', type: GL.MAT4, size: 1 }, { name: 'n', type: GL.INT, size: 1 },
    { name: 'lista[0]', type: GL.VEC3, size: 3 }, { name: 'luz.cor', type: GL.VEC3, size: 1 },
  ];
  /** Um contexto que só guarda, por uniforme, o que chegou à GPU, e quantas vezes. */
  function contexto() {
    const mandados: string[] = [];
    const gl: Record<string, unknown> = {
      ACTIVE_UNIFORMS: 1, getProgramParameter: () => DECLARADOS.length, getActiveUniform: (_: unknown, i: number) => DECLARADOS[i], getUniformLocation: (_: unknown, nome: string) => nome,
    };
    for (const f of ['1f', '2f', '3f', '4f', '1i', '1fv', '2fv', '3fv', '4fv']) gl[`uniform${f}`] = (onde: string, ...v: unknown[]) => mandados.push(`${onde} ${[...Float32Array.from(typeof v[0] === 'object' ? (v[0] as number[]) : (v as number[]))]}`);
    for (const f of ['3fv', '4fv']) gl[`uniformMatrix${f}`] = (onde: string, _: boolean, v: number[]) => mandados.push(`${onde} ${[...Float32Array.from(v)]}`);
    return { gl: gl as unknown as WebGLRenderingContext, mandados };
  }
  type Tabela = InstanceType<typeof WebGLUniforms> & { setValue(gl: unknown, nome: string, v: unknown): void };

  it('mesmos valores, na mesma ordem e só quando mudam, com números, vetores, cores, matrizes e listas', () => {
    const a = contexto(), b = contexto();
    const doTres = new WebGLUniforms(a.gl, {} as never) as Tabela, nossos = new WebGLUniforms(b.gl, {} as never) as Tabela;
    const programa = { getUniforms: () => nossos }, programas: unknown[] = [programa];
    tirarLixoDosUniformes({ info: { programs: programas } } as unknown as THREE.WebGLRenderer);
    const u = programa.getUniforms();
    expect(u).toBe(nossos);
    const r = aleatorio(7), poucos = (): number => [0, 0.1, 1 / 3, -2.5][Math.floor(r() * 4)];
    let mandou = 0;
    // Um eixo só que muda também sobe.
    for (const [nome, tipo, eixos] of [['v2', THREE.Vector2, 'xy'], ['v3', THREE.Vector3, 'xyz'], ['cor', THREE.Color, 'rgb'], ['v4', THREE.Vector4, 'xyzw']] as const) {
      const v = new (tipo as new (...n: number[]) => object)(1, 1, 1, 1) as Record<string, number>;
      for (const e of ['', ...eixos]) {
        if (e) v[e] = 0.5;
        const antes = b.mandados.length;
        doTres.setValue(a.gl, nome, v);
        u.setValue(b.gl, nome, v);
        expect(b.mandados.length, `${nome}.${e}`).toBe(antes + 1);
      }
    }
    for (let k = 0; k < 4000; k++) {
      const casos: Array<[string, unknown]> = [
        ['f', poucos()], ['n', Math.floor(r() * 3)], ['v2', new THREE.Vector2(poucos(), poucos())], ['v3', new THREE.Vector3(poucos(), poucos(), poucos())],
        ['cor', new THREE.Color(poucos(), poucos(), poucos())], ['v4', new THREE.Vector4(poucos(), poucos(), poucos(), poucos())],
        ['m3', new THREE.Matrix3().set(1, poucos(), 0, 0, 1, 0, 0, 0, poucos())], ['m4', new THREE.Matrix4().makeTranslation(poucos(), 0, poucos())],
        ['v2', [poucos(), 0.5]], ['v3', new Float32Array([poucos(), 0.5, 1])], ['v4', [poucos(), 1, 2, 3]],
        ['m3', [1, 0, 0, 0, 1, 0, 0, 0, poucos()]], ['m4', new Float32Array(16).fill(poucos())],
      ];
      const [nome, v] = casos[Math.floor(r() * casos.length)], antes = a.mandados.length;
      doTres.setValue(a.gl, nome, v);
      u.setValue(b.gl, nome, v);
      mandou += a.mandados.length - antes;
      // Repetido, o objeto não se manda de novo (a lista, que o jogo não usa nestes, vai sempre pelo three).
      const feitos = b.mandados.length;
      doTres.setValue(a.gl, nome, v);
      u.setValue(b.gl, nome, v);
      if (!Array.isArray(v) && !ArrayBuffer.isView(v)) expect(b.mandados.length).toBe(feitos);
      const ultimo = (l: string[]): string | undefined => l.filter((m) => m.startsWith(`${nome} `)).pop();
      expect(ultimo(b.mandados)).toBe(ultimo(a.mandados));
    }
    for (const [t, c] of [[doTres, a], [u, b]] as const) {
      t.setValue(c.gl, 'lista', [new THREE.Vector3(1, 2, 3), new THREE.Vector3(4, 5, 6), new THREE.Vector3(7, 8, 9)]);
      t.setValue(c.gl, 'luz', { cor: new THREE.Color(0.1, 0.2, 0.3) });
      t.setValue(c.gl, 'luz', { cor: new THREE.Color(0.1, 0.2, 0.3) });
    }
    expect(mandou).toBeGreaterThan(1000);
    const semRepetir = (l: string[]): string[] => { const ultimo = new Map<string, string>(); return l.filter((m) => { const n = m.split(' ')[0], igual = ultimo.get(n) === m; ultimo.set(n, m); return !igual; }); };
    expect(semRepetir(b.mandados)).toEqual(semRepetir(a.mandados));
  });

  it('programa novo entra quando o three pede os uniformes dele, uma vez só', () => {
    let pedidos = 0;
    const novo = () => { const c = contexto(), t = new WebGLUniforms(c.gl, {} as never); return { t, getUniforms: () => { pedidos++; return t; } }; };
    const programas = [novo()], r = { info: { programs: programas } } as unknown as THREE.WebGLRenderer;
    tirarLixoDosUniformes(r);
    expect(pedidos).toBe(0);
    const cru = Object.getPrototypeOf(programas[0].t) as object, envio = (p: ReturnType<typeof novo>): unknown => (p.t as unknown as { map: Record<string, { setValue: unknown }> }).map.v3.setValue;
    expect(cru).toBe(WebGLUniforms.prototype);
    const antes = envio(programas[0]);
    programas[0].getUniforms();
    const depois = envio(programas[0]);
    expect(depois).not.toBe(antes);
    programas.push(novo());
    tirarLixoDosUniformes(r);
    // O three dá a vaga de quem sai ao último da lista: o novo cai no meio, com o mesmo tamanho e o mesmo fim.
    programas.splice(0, 1, novo());
    tirarLixoDosUniformes(r);
    for (const p of programas) p.getUniforms();
    expect(programas.map(envio)).toEqual([depois, depois]);
    // Outros quadros e outros pedidos não embrulham de novo: a lista ainda chega ao envio do three, e o repetido não sobe.
    const c = contexto(), t = new WebGLUniforms(c.gl, {} as never) as Tabela, um = { getUniforms: () => t }, so = { info: { programs: [um] } } as unknown as THREE.WebGLRenderer, crua = um.getUniforms;
    for (let k = 0; k < 3; k++) {
      tirarLixoDosUniformes(so);
      um.getUniforms();
      expect(um.getUniforms).toBe(crua);
    }
    t.setValue(c.gl, 'v3', [1, 2, 3]);
    for (let k = 0; k < 2; k++) t.setValue(c.gl, 'v3', new THREE.Vector3(4, 5, 6));
    expect(c.mandados).toEqual(['v3 1,2,3', 'v3 4,5,6']);
  });

  it('esquecido o que se mandou (o GL vazio da medida de CPU), o mesmo valor sobe de novo, também dentro das estruturas', () => {
    const c = contexto(), u = new WebGLUniforms(c.gl, {} as never) as Tabela, programa = { getUniforms: () => u };
    tirarLixoDosUniformes({ info: { programs: [programa] } } as unknown as THREE.WebGLRenderer);
    programa.getUniforms();
    const mandar = (): number => {
      const antes = c.mandados.length;
      for (const [n, v] of [['f', 2], ['v2', new THREE.Vector2(1, 2)], ['v3', new THREE.Vector3(1, 2, 3)], ['v4', new THREE.Vector4(1, 2, 3, 4)], ['m3', new THREE.Matrix3()], ['m4', new THREE.Matrix4()], ['luz', { cor: new THREE.Color(1, 0.5, 0) }]] as const) u.setValue(c.gl, n, v);
      return c.mandados.length - antes;
    };
    expect([mandar(), mandar()]).toEqual([7, 0]);
    esquecerMandados(u as unknown as Parameters<typeof esquecerMandados>[0]);
    expect(mandar()).toBe(7);
  });
});

describe('DS23: a montagem em pedaços', () => {
  const nunca = (): number => 1;
  /** A conta um pedaço por chamada, como no quadro sem folga. */
  function aosPedacos<T>(conta: AosPoucos<T>): { valor: T; vezes: number } {
    for (let vezes = 1; ; vezes++) { const r = andar(conta, nunca, 0); if (r.done) return { valor: r.value, vezes }; }
  }

  it('`andar` para no prazo e continua de onde parou', () => {
    let t = 0;
    const conta = (function* (): AosPoucos<number> { for (let k = 0; k < 10; k++) { t++; yield; } return 42; })();
    expect(andar(conta, () => t, 4).done).toBe(false);
    expect(t).toBe(4);
    expect(andar(conta, () => t, 100)).toEqual({ done: true, value: 42 });
    expect(deUmaVez((function* (): AosPoucos<string> { yield; yield; return 'fim'; })())).toBe('fim');
  });

  it.each([42, 7])('o terreno em pedaços é o inteiro, com e sem os blocos da montanha, e cada pedaço é uma fileira (semente %i)', (semente) => {
    let comBlocos = 0;
    const m = primeiraMontanha(semente), cx = Math.floor((m.x + 60) / 16), cz = Math.floor(m.z / 16);
    for (const [x, z] of [[cx, cz], [9, -5]]) {
      const inteiro = geometriaTerrenoRelevo(gerarChunkRelevo(x, z, semente)), c = gerarChunkRelevo(x, z, semente), { valor, vezes } = aosPedacos(terrenoAosPoucos(c));
      expect(Object.keys(valor.attributes)).toEqual(Object.keys(inteiro.attributes));
      for (const n of ['position', 'normal', 'pesosBioma', 'beiraAgua']) expect(valor.getAttribute(n).array).toEqual(inteiro.getAttribute(n).array);
      expect(valor.index!.array).toEqual(inteiro.index!.array);
      expect(vezes).toBeGreaterThan(c.campo.altura * c.campo.resolucao);
      // O chão desenhado é o campo menos os blocos, com a normal desse chão.
      const blocos = c.blocos !== undefined ? c.blocos : blocosNoCampo(c.campo, semente), chao = { ...c.campo, base: c.campo.base.map((h, i) => h - (blocos?.[i] ?? 0)) }, lado = c.campo.largura * c.campo.resolucao + 1;
      if (blocos?.some((h) => h !== 0)) comBlocos++;
      const pos = valor.getAttribute('position').array, normais = valor.getAttribute('normal').array, alturas: number[] = [], deitadas: number[] = [];
      for (let i = 0; i < pos.length / 3; i++) {
        const vx = i % lado, vz = Math.floor(i / lado), n = normalDoVertice(chao, vx, vz);
        alturas.push(chao.base[indiceNivel(chao, vx, vz)]);
        deitadas.push(...[n.x, n.y, n.z].map(Math.fround));
      }
      expect(Array.from({ length: alturas.length }, (_, i) => pos[i * 3 + 1])).toEqual(alturas);
      if (blocos) expect([...normais]).toEqual(deitadas);
      const cru = new THREE.BufferGeometry().setAttribute('position', valor.getAttribute('position'));
      cru.computeBoundingBox();
      cru.computeBoundingSphere();
      expect([valor.boundingBox, valor.boundingSphere]).toEqual([cru.boundingBox, cru.boundingSphere]);
    }
    expect(comBlocos).toBeGreaterThan(0);
  });

  it('a caixa e a esfera são as do three, também na malha vazia', () => {
    const r = aleatorio(3);
    for (const n of [0, 1, 2, 300]) {
      const pos = Float32Array.from({ length: n * 3 }, () => (r() - 0.3) * 900), a = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)), b = a.clone();
      limitarGeometria(a);
      b.computeBoundingBox();
      b.computeBoundingSphere();
      expect([a.boundingBox, a.boundingSphere]).toEqual([b.boundingBox, b.boundingSphere]);
    }
  });

  it('a sombra das moitas é a dos cartões, vértice a vértice, com o índice do tamanho certo', () => {
    for (const cartoes of [3, 17_000]) {
      const n = cartoes * 4, dados = Float32Array.from({ length: n * PASSO_SOMBRA_MOITA }, (_, k) => k), g = malhaSombraMoitas(dados)!.geometry, i = n - 2;
      expect([g.getAttribute('position').count, g.getAttribute('uv').count, g.index!.count]).toEqual([n, n, cartoes * 6]);
      expect([...g.getAttribute('position').array.slice(i * 3, i * 3 + 3), ...g.getAttribute('uv').array.slice(i * 2, i * 2 + 2)]).toEqual([0, 1, 2, 3, 4].map((k) => Math.fround(i * PASSO_SOMBRA_MOITA + k)));
      expect([...g.index!.array.slice(-6)]).toEqual([0, 1, 2, 0, 2, 3].map((k) => n - 4 + k));
      expect(g.index!.array.BYTES_PER_ELEMENT).toBe(n > 65535 ? 4 : 2);
    }
  });

  it('a grama em pedaços é a inteira, e largada no meio não deixa malha nos recortes nem laje na cena', () => {
    const sis = criarSistemaGrama({}, superficieJson), [{ lote }] = gramaDosChunks([[8, 11]], 42);
    lote.pedras = {
      matrizesCartoes: new Float32Array(16), tonsCartoes: new Float32Array(3), cortesCartoes: Uint32Array.of(0, 1, 1), matrizesPedras: new Float32Array(16), tonsPedras: new Float32Array(3), alturas: new Float32Array(4),
      lajes: { lajes: [{ x: 136, z: 184, raio: 5, a: 0, b: 0, c: 9, barra: false, borda: [133, 181, 139, 181, 139, 187, 133, 187] } as never], posicoes: new Float32Array(9), normais: new Int8Array(12), cores: new Uint8Array(12), indices: Uint16Array.of(0, 1, 2) },
    };
    const ver = (g: THREE.Object3D): unknown[] => { const l: unknown[] = []; g.traverse((o) => { const m = o as THREE.InstancedMesh; l.push([o.name, o.type, m.count, m.instanceMatrix?.array.length]); }); return l; };
    const inteira = sis.malhas(lote, [128, 176]), { valor, vezes } = aosPedacos(sis.malhasAosPoucos(lote, [128, 176]));
    const malhas = [...inteira.camadas.cartoes, ...inteira.camadas.tufos, ...inteira.camadas.flores, ...inteira.camadas.beira];
    expect(ver(valor.grupo)).toEqual(ver(inteira.grupo));
    expect(vezes).toBeGreaterThan(malhas.length);
    inteira.dispose();
    valor.dispose();
    const feitas: THREE.InstancedMesh[] = [], somou = THREE.Group.prototype.add;
    THREE.Group.prototype.add = function (this: THREE.Group, ...o: THREE.Object3D[]) { for (const x of o) if ((x as THREE.InstancedMesh).isInstancedMesh) feitas.push(x as THREE.InstancedMesh); return somou.apply(this, o); } as typeof somou;
    try {
      const obra = sis.malhasAosPoucos(lote, [128, 176]);
      for (let k = 0; k < vezes - 1; k++) expect(obra.next().done).toBe(false);
      const recortadas = feitas.filter((m) => adiantarRecorteGrama(m));
      expect(recortadas.length).toBeGreaterThan(5);
      expect(lajeSob(136, 184)).not.toBeNull();
      obra.return(undefined as never);
      expect(recortadas.some((m) => adiantarRecorteGrama(m))).toBe(false);
      expect(lajeSob(136, 184)).toBeNull();
    } finally { THREE.Group.prototype.add = somou; }
  });
});

describe('DS23: as contas da simulação sem objeto por amostra', () => {
  const morros = (semente: number, forca: number, resolucao = 2): CampoNiveis => {
    const r = aleatorio(semente), f = [r(), r(), r(), r()];
    return criarCampoNiveis([16, -32], 48, 48, resolucao, (x, z) => forca * (Math.sin(x * (0.3 + f[0]) + f[1] * 6) * Math.cos(z * (0.3 + f[2]) + f[3] * 6) + 0.3 * Math.sin((x + z) * 1.3)));
  };

  it('a normal da fileira e o declive do triângulo são os do ponto', () => {
    for (const s of [1, 2, 3]) {
      const c = morros(s, 1.5, [1, 2, 4][s - 1]), nx = c.largura * c.resolucao, em = new Float32Array((nx + 1) * 3 + 5);
      for (const z of [0, 7, c.altura * c.resolucao]) {
        normaisDaFileira(c, z, em, 5);
        for (let x = 0; x <= nx; x++) { const n = normalDoVertice(c, x, z); expect([...em.subarray(5 + x * 3, 8 + x * 3)]).toEqual([n.x, n.y, n.z].map(Math.fround)); }
      }
      const r = aleatorio(s + 9);
      for (let k = 0; k < 3000; k++) {
        const ix = Math.floor(r() * nx), iz = Math.floor(r() * nx), baixo = r() < 0.5;
        const x = c.origem[0] + (ix + (baixo ? 0.25 : 0.75)) / c.resolucao, z = c.origem[1] + (iz + (baixo ? 0.75 : 0.25)) / c.resolucao, g = inclinacaoEm(c, x, z);
        expect(trianguloAte(c, ix, iz, baixo, g)).toBe(true);
        expect(trianguloAte(c, ix, iz, baixo, g - 1e-9)).toBe(false);
      }
    }
  });

  /** A procura escrita do jeito direto: um conjunto e uma lista. */
  function recantoDireto(r: CampoNiveis, x: number, z: number): boolean {
    const passo = 1 / r.resolucao, nx = r.largura * r.resolucao, nz = r.altura * r.resolucao, u = (x - r.origem[0]) / passo, v = (z - r.origem[1]) / passo, i0 = Math.floor(u), j0 = Math.floor(v);
    const andavel = (i: number, j: number, t: number): boolean => inclinacaoEm(r, r.origem[0] + (i + (t ? 0.25 : 0.75)) * passo, r.origem[1] + (j + (t ? 0.75 : 0.25)) * passo) <= REGRA_RELEVO.andarMaxGraus;
    const area = passo * passo * 0.5, fila: Array<[number, number, number]> = [[i0, j0, u - i0 >= v - j0 ? 0 : 1]], vistos = new Set([String(fila[0])]);
    let perto = 0;
    for (let k = 0; k < fila.length; k++) {
      const [i, j, t] = fila[k];
      if ((i - i0) ** 2 + (j - j0) ** 2 <= (REGRA_MONTANHA.folgaRaio / passo) ** 2) perto++;
      if (fila.length >= REGRA_MONTANHA.recanto / area) return REGRA_MONTANHA.folga / area - perto > 0;
      for (const [a, b] of t ? [[i, j], [i - 1, j], [i, j + 1]] : [[i, j], [i + 1, j], [i, j - 1]]) {
        if (a < 0 || b < 0 || a >= nx || b >= nz) return false;
        const id = String([a, b, 1 - t]);
        if (vistos.has(id) || !andavel(a, b, 1 - t)) continue;
        vistos.add(id);
        fila.push([a, b, 1 - t]);
      }
    }
    return true;
  }

  /** Salas de 10 u de lado entre paredes a pique, com uma porta aqui e ali. */
  const salas = (semente: number): CampoNiveis => criarCampoNiveis([16, -32], 48, 48, 2, (x, z) => {
    const porta = (a: number, b: number): boolean => Math.sin(Math.floor(a / 10) * 12.9 + Math.floor(b / 10) * 78.2 + semente) > 0.7 && Math.abs((((b % 10) + 10) % 10) - 5) < 2;
    const parede = (a: number, b: number): boolean => ((a % 10) + 10) % 10 < 1.5 && !porta(a, b);
    return parede(x, z) || parede(z, x) ? 8 : 0;
  });

  it('o recanto é o da procura direta, e uma procura não suja a seguinte', () => {
    let sim = 0, nao = 0;
    for (const [s, forca] of [[1, 1], [2, 1.6], [3, 2.4], [5, 0.2], [6, 0], [7, 0], [8, 0]]) {
      const relevo = forca ? morros(s, forca) : salas(s), m = new Mundo({ origem: relevo.origem, celulas: Array<string>(48).fill('.'.repeat(48)), relevo } as never, terrenosJson as never), r = aleatorio(s);
      for (let k = 0; k < 60; k++) {
        const x = 1 + r() * 46, z = 1 + r() * 46, tem = m.noRecanto({ x: x * m.celulaPx, y: z * m.celulaPx });
        expect(tem).toBe(recantoDireto(relevo, x + relevo.origem[0], z + relevo.origem[1]));
        if (tem) sim++; else nao++;
      }
    }
    expect([sim, nao].map((n) => n > 20), `${sim} ${nao}`).toEqual([true, true]);
  });

  it('o segmento barrado no primeiro passo devolve o próprio começo; o que anda, um ponto só dele', () => {
    const relevo = criarCampoNiveis([0, 0], 32, 32, 2, (x) => (x >= 10 && x < 12 ? (x - 10) * 20 : x >= 12 ? 40 : 0)), simbolo = Object.keys(terrenosJson)[0];
    const m = new Mundo({ origem: [0, 0], celulas: Array<string>(32).fill('.'.repeat(32)), relevo } as never, { ...terrenosJson, '.': { ...(terrenosJson as unknown as Record<string, object>)[simbolo], andavel: true } } as never), px = m.celulaPx;
    const colado = { x: 9.99 * px, y: 5 * px }, longe = { x: 20 * px, y: 5 * px };
    expect(m.limitarSegmento(colado, longe, SUPERFICIE)).toBe(colado);
    expect(m.limitarSegmento(colado, { x: colado.x + 0.0001, y: colado.y }, SUPERFICIE)).toBe(colado);
    const a = m.limitarSegmento({ x: 2 * px, y: 5 * px }, longe, SUPERFICIE), copia = { ...a }, b = m.limitarSegmento({ x: 2 * px, y: 20 * px }, { x: 6 * px, y: 20 * px }, SUPERFICIE);
    expect(a.x).toBeGreaterThan(9 * px);
    expect(a.x).toBeLessThanOrEqual(10.2 * px);
    expect(b).toEqual({ x: 6 * px, y: 20 * px });
    expect(a).toEqual(copia);
  });

  it('na diagonal, dois cantos fechados barram, e um só aberto deixa passar', () => {
    const legenda = { '.': { nome: 'chao', altura: 0, andavel: true }, '#': { nome: 'pedra', altura: 0, andavel: false } };
    const parar = (...celulas: string[]): number => { const m = new Mundo({ origem: [0, 0], celulas } as never, legenda as never), px = m.celulaPx; return m.limitarSegmento({ x: 0.5 * px, y: 0.5 * px }, { x: 1.5 * px, y: 1.5 * px }, SUPERFICIE).x / px; };
    expect([parar('..', '..'), parar('.#', '..'), parar('..', '#.')]).toEqual([1.5, 1.5, 1.5]);
    for (const x of [parar('.#', '#.'), parar('..', '.#')]) { expect(x).toBeGreaterThan(0.8); expect(x).toBeLessThan(1); }
  });

  it('a laje sob o ponto é a mais alta das que estão na cena, com chunk entrando e saindo, e a que barra não conta', () => {
    const r = aleatorio(4), postas = new Map<string, Array<{ lajes: Laje[]; tirar: () => void }>>();
    const umaLaje = (cx: number, cz: number): Laje => {
      const x = (cx + r()) * 16, z = (cz + r()) * 16, l = 2 + r() * 4, borda = [x - l, z - l, x + l, z - l, x + l, z + l, x - l, z + l];
      return { x, z, raio: l * Math.SQRT2, borda, a: 0, b: 0, c: r() * 50, barra: r() < 0.2 } as unknown as Laje;
    };
    let achou = 0;
    for (let k = 0; k < 3000; k++) {
      if (k % 10 === 0) {
        const cx = Math.floor(r() * 5) - 2, cz = Math.floor(r() * 5) - 2, pilha = postas.get(`${cx},${cz}`) ?? [];
        postas.set(`${cx},${cz}`, pilha);
        if (pilha.length > 1 || (pilha.length && r() < 0.3)) pilha.splice(Math.floor(r() * pilha.length), 1)[0].tirar();
        else { const lajes = Array.from({ length: 4 }, () => umaLaje(cx, cz)); pilha.push({ lajes, tirar: entregarLajes(cx, cz, lajes) }); }
      }
      const x = (r() - 0.5) * 90, z = (r() - 0.5) * 90;
      let certa: Laje | null = null;
      // Vale a última pilha de cada chunk, dos 3×3 em volta do ponto.
      for (const [onde, pilha] of postas) {
        const [cx, cz] = onde.split(',').map(Number);
        if (Math.abs(cx - Math.floor(x / 16)) > 1 || Math.abs(cz - Math.floor(z / 16)) > 1) continue;
        for (const l of pilha[pilha.length - 1]?.lajes ?? []) if (!l.barra && sobreALaje(l, x, z) && (!certa || l.c > certa.c)) certa = l;
      }
      expect(lajeSob(x, z)).toBe(certa);
      if (certa) achou++;
    }
    for (const pilha of postas.values()) for (const p of pilha) p.tirar();
    expect(achou).toBeGreaterThan(500);
    expect(lajeSob(0, 0)).toBeNull();
  });

  it('a água que pode tocar o ponto é a da área mínima em volta dele', () => {
    const base = (x: number, z: number): number => 3 + Math.sin(x * 0.01) + Math.cos(z * 0.013), r = aleatorio(5);
    let sim = 0;
    for (const semente of [42, 7]) for (let k = 0; k < 4000; k++) {
      const x = (r() - 0.5) * 500, z = (r() - 0.5) * 500, toca = aguaPodeTocar(x, z, 0, 0, semente, base);
      expect(toca).toBe(aguaPodeTocar(x, z, 1e-9, 1e-9, semente, base));
      if (toca) sim++;
    }
    expect(sim).toBeGreaterThan(100);
  });

  it('a neve perene adiantada no preparo deixa a janela nova igual à feita na troca, com a linha parada, andando ou saltando', () => {
    const L = 24, res = superficieJson.resolucao, N = L * res * (L * res), frieza = Float32Array.from({ length: 2 * N }, (_, k) => (k < N ? 40 + ((k * 37) % 160) : 3));
    type Aberta = { neve: Float32Array; pisoNeve: Float32Array; linhaDoAno: number };
    const aberta = (s: Superficie): Aberta => s as unknown as Aberta;
    const criar = (x0: number): Superficie => new Superficie({ ...superficieJson, origem: { x0, z0: 0 } } as unknown as SuperficieConfig, { largura: L, altura: L, celulas: Array<string>(L).fill('.'.repeat(L)), frieza });
    const atual = criar(0), clima = { temperatura: 5, neve: 0, chuva: 0.3 } as never, faixa = (8 * res) * (L * res);
    atual.passoEmPartes(1, clima, 0);
    for (const [naHora, depois] of [[90, 90], [80, 80.2], [80.2, 80], [90, 88], [82, 79], [79, 82], [52, 80], [90, 52], [NaN, 80], [80, NaN]]) {
      const adiantada = criar(8), naTroca = criar(8);
      aberta(atual).linhaDoAno = naHora;
      adiantada.adiantarNeve(atual);
      const preparada = aberta(adiantada).pisoNeve.slice();
      aberta(atual).linhaDoAno = depois;
      // Com a linha no lugar, a troca não refaz o piso.
      if (naHora === depois) aberta(adiantada).pisoNeve.fill(0.123);
      expect(adiantada.copiarSobreposicaoDe(atual)).toBe(N - faixa);
      if (naHora === depois) {
        expect(aberta(adiantada).pisoNeve.every((v) => v === Math.fround(0.123))).toBe(true);
        aberta(adiantada).pisoNeve.set(preparada);
      }
      naTroca.copiarSobreposicaoDe(atual);
      const caso = `${naHora} -> ${depois}`;
      expect(aberta(adiantada).pisoNeve, caso).toEqual(aberta(naTroca).pisoNeve);
      expect(aberta(adiantada).neve, caso).toEqual(aberta(naTroca).neve);
      expect(adiantada.textura, caso).toEqual(naTroca.textura);
      // A janela trocada segue a regra de sempre: a linha que anda pouco não a refaz.
      for (const s of [adiantada, naTroca]) s.passoEmPartes(1, clima, 0);
      expect(aberta(adiantada).neve, caso).toEqual(aberta(naTroca).neve);
    }
  });

  it('a memória da hidrografia que volta traz as listas de bacias dela', () => {
    const base = (x: number, z: number): number => 3 + Math.sin(x * 0.01) + Math.cos(z * 0.013), r = aleatorio(11);
    const pontos = Array.from({ length: 30 }, () => [(r() - 0.5) * 1500, (r() - 0.5) * 1500]);
    const agua = (lista: number[][]): unknown[] => lista.map(([x, z]) => [aguaPodeTocar(x, z, 0, 0, 42, base), aguaEm(x, z, 42, base)]);
    const fora = trocarMemoriaHidro();
    try {
      const certa = pontos.map((p) => { trocarMemoriaHidro(); return agua([p])[0]; });
      expect(certa.filter((c) => (c as unknown[])[0]).length).toBeGreaterThan(3);
      for (let k = 1; k < pontos.length; k++) {
        trocarMemoriaHidro();
        agua([pontos[k]]);
        const principal = trocarMemoriaHidro();
        agua([pontos[k - 1]]);
        trocarMemoriaHidro(principal);
        // A alguns centímetros: a resposta guardada do próprio ponto não serve.
        const [x, z] = pontos[k], perto = agua([[x + 0.03, z]]);
        trocarMemoriaHidro();
        expect(perto).toEqual(agua([[x + 0.03, z]]));
      }
      // Uma memória só, com o lugar e a semente mudando a cada consulta: a mesma célula de outro mundo não serve.
      const toca = ([x, z]: number[], semente: number): boolean => aguaPodeTocar(x, z, 0, 0, semente, base);
      const daVez = pontos.map((p) => [42, 7].map((s) => { trocarMemoriaHidro(); return toca(p, s); }));
      expect(daVez.some(([a, b]) => a !== b)).toBe(true);
      trocarMemoriaHidro();
      expect(pontos.map((p) => [42, 7].map((s) => toca(p, s)))).toEqual(daVez);
    } finally { trocarMemoriaHidro(fora); }
  });
});

describe('DS23: o passe de sombra', () => {
  it('a assinatura muda com um número trocado, a mais ou a menos, também depois de crescer', () => {
    const s = new Assinatura(), escrever = (v: readonly number[]): boolean => { s.comecar(); for (const x of v) s.num(x); return s.terminar(); };
    const muitos = Array.from({ length: 9000 }, (_, k) => k / 7), outro = [...muitos.slice(0, -1), 0];
    expect([escrever([1, 2.5]), escrever([1, 2.5]), escrever([1, 2.25]), escrever([1]), escrever([1, 2.25]), escrever([1, 2.25])]).toEqual([true, false, true, true, true, false]);
    expect([escrever(muitos), escrever(muitos), escrever(outro), escrever(outro)]).toEqual([true, false, true, false]);
    s.limpar();
    expect(escrever(outro)).toBe(true);
  });

  it('a assinatura vê cada coisa da malha e do material que muda a sombra', () => {
    const s = new Assinatura(), mat = new THREE.MeshBasicMaterial(), m = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat, 3);
    const mudou = (): boolean => { s.comecar(); s.malha(m); return s.terminar(); };
    m.updateMatrixWorld();
    mudou();
    const mudancas: Array<() => void> = [
      () => { mat.shadowSide = THREE.FrontSide; }, () => { mat.shadowSide = THREE.BackSide; }, () => { mat.shadowSide = null; }, () => { mat.side = THREE.DoubleSide; }, () => { mat.alphaTest = 0.4; }, () => { mat.visible = false; },
      () => { mat.needsUpdate = true; }, () => { m.count = 2; }, () => { m.instanceMatrix.needsUpdate = true; }, () => { m.position.x = 0.1; m.updateMatrixWorld(); }, () => m.geometry.setDrawRange(0, 6), () => m.layers.set(3),
      () => { m.geometry.index!.needsUpdate = true; }, () => { m.geometry.attributes.position.needsUpdate = true; },
    ];
    for (const muda of mudancas) {
      expect(mudou(), String(muda)).toBe(false);
      muda();
      expect(mudou(), String(muda)).toBe(true);
    }
  });

  it('os pontinhos do caminho caem no traço, de passo em passo, e o último no fim', () => {
    const v = new PathView(new THREE.Scene()), traco = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 450 }];
    v.update(traco, 0, (q, em) => { em.x = q.x / 32; em.z = q.y / 32; return em; }, (l) => l.x * 0.5);
    const lido = Array.from({ length: v.dots.count }, (_, i) => { const m = new THREE.Matrix4(); v.dots.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixPosition(m); });
    expect(lido.length).toBeGreaterThan(10);
    const arco = lido.map((q) => (q.z > 1e-6 ? 300 / 32 + q.z : q.x)), passo = arco[1] - arco[0];
    for (const [i, q] of lido.entries()) {
      expect(Math.min(Math.abs(q.z), Math.abs(q.x - 300 / 32))).toBeLessThan(1e-5);
      expect(q.y).toBeCloseTo(0.09 + q.x * 0.5, 5);
      if (i > 0 && i < lido.length - 1) expect(arco[i] - arco[i - 1]).toBeCloseTo(passo, 4);
    }
    expect(lido[lido.length - 1].z).toBeCloseTo(450 / 32, 5);
  });

  it('o esmaecer dá um material por programa: a malha solta e a instanciada não dividem o mesmo', () => {
    const e = criarEsmaecer(), grupo = new THREE.Group(), mat = new THREE.MeshBasicMaterial();
    const soltas = [0, 1].map(() => new THREE.Mesh(new THREE.BoxGeometry(), mat)), instanciada = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat, 2);
    for (const m of [...soltas, instanciada]) { m.castShadow = true; marcarEsmaecivel(m); grupo.add(m); }
    e.entrar([grupo], 1000);
    expect(soltas[0].customDepthMaterial).toBeDefined();
    expect(soltas[1].customDepthMaterial).toBe(soltas[0].customDepthMaterial);
    expect(instanciada.customDepthMaterial).not.toBe(soltas[0].customDepthMaterial);
    e.concluir();
    expect(instanciada.customDepthMaterial).toBeUndefined();
  });
});
