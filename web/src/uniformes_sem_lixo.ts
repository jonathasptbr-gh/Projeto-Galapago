import type * as THREE from 'three';

/*
 * O ENVIO DOS UNIFORMES DO THREE SEM LIXO (DS23).
 *
 * O three guarda o último valor mandado de cada uniforme num array comum e o compara e copia por funções que
 * servem a todos os tipos: cada número com vírgula que passa por elas vira um objeto novo na memória. As
 * matrizes, vetores e cores de cada desenho deixavam dezenas de KB por quadro. Aqui cada uniforme desses manda
 * por uma função do tamanho dele, com o último valor num `Float64Array`: a mesma comparação, o mesmo valor
 * mandado. Só trocar o array de dentro piora: a função comum do three passa a criar um objeto a cada leitura.
 */

type Gl = WebGL2RenderingContext;
type Lista = ArrayLike<number>;
/** O valor de um uniforme de vetor, cor, matriz ou lista de números. */
interface Valor { x?: number; y: number; z: number; w: number; r?: number; g: number; b: number; elements?: Lista }
type Mandar = (this: Uniforme, gl: Gl, v: never, texturas?: unknown) => void;
/** Um uniforme do three (`WebGLUniforms`): simples (`cache` e `type`), lista (também com `size`) ou estrutura (`seq`). */
interface Uniforme { addr: WebGLUniformLocation; cache?: number[]; type?: number; size?: number; seq?: Uniforme[]; setValue: Mandar; mandado?: Float64Array; deTres?: Mandar }
interface Programa { getUniforms(): Uniforme }

const F2 = new Float32Array(2), F3 = new Float32Array(3), F4 = new Float32Array(4), M3 = new Float32Array(9), M4 = new Float32Array(16);

/** O que não é um dos objetos de sempre (uma lista de números) vai pelo caminho do three, que recomeça sem lembrar nada. */
function peloTres(u: Uniforme, gl: Gl, v: unknown): void {
  u.mandado!.fill(NaN);
  u.cache!.length = 0;
  u.deTres!.call(u, gl, v as never);
}

function vetor2(this: Uniforme, gl: Gl, v: Valor): void {
  if (v.x === undefined) return peloTres(this, gl, v);
  const c = this.mandado!, x = v.x, y = v.y;
  if (c[0] === x && c[1] === y) return;
  F2[0] = c[0] = x;
  F2[1] = c[1] = y;
  gl.uniform2fv(this.addr, F2);
}

function vetor3(this: Uniforme, gl: Gl, v: Valor): void {
  let x: number, y: number, z: number;
  if (v.x !== undefined) {
    x = v.x;
    y = v.y;
    z = v.z;
  } else if (v.r !== undefined) {
    x = v.r;
    y = v.g;
    z = v.b;
  } else return peloTres(this, gl, v);
  const c = this.mandado!;
  if (c[0] === x && c[1] === y && c[2] === z) return;
  F3[0] = c[0] = x;
  F3[1] = c[1] = y;
  F3[2] = c[2] = z;
  gl.uniform3fv(this.addr, F3);
}

function vetor4(this: Uniforme, gl: Gl, v: Valor): void {
  if (v.x === undefined) return peloTres(this, gl, v);
  const c = this.mandado!, x = v.x, y = v.y, z = v.z, w = v.w;
  if (c[0] === x && c[1] === y && c[2] === z && c[3] === w) return;
  F4[0] = c[0] = x;
  F4[1] = c[1] = y;
  F4[2] = c[2] = z;
  F4[3] = c[3] = w;
  gl.uniform4fv(this.addr, F4);
}

function matriz3(this: Uniforme, gl: Gl, v: Valor): void {
  const e = v.elements;
  if (e === undefined) return peloTres(this, gl, v);
  const c = this.mandado!;
  let i = 0;
  while (i < 9 && c[i] === e[i]) i++;
  if (i === 9) return;
  for (i = 0; i < 9; i++) M3[i] = c[i] = e[i];
  gl.uniformMatrix3fv(this.addr, false, M3);
}

function matriz4(this: Uniforme, gl: Gl, v: Valor): void {
  const e = v.elements;
  if (e === undefined) return peloTres(this, gl, v);
  const c = this.mandado!;
  let i = 0;
  while (i < 16 && c[i] === e[i]) i++;
  if (i === 16) return;
  for (i = 0; i < 16; i++) M4[i] = c[i] = e[i];
  gl.uniformMatrix4fv(this.addr, false, M4);
}

/** Por tipo de uniforme simples (constantes do WebGL: vec2, vec3, vec4, mat3 e mat4), quantos números e quem manda. O float solto não faz lixo. */
const ENVIOS: Readonly<Record<number, readonly [number, Mandar]>> = {
  0x8b50: [2, vetor2 as Mandar], 0x8b51: [3, vetor3 as Mandar], 0x8b52: [4, vetor4 as Mandar], 0x8b5b: [9, matriz3 as Mandar], 0x8b5c: [16, matriz4 as Mandar],
};

function trocarEnvio(u: Uniforme): void {
  if (u.seq) for (const f of u.seq) trocarEnvio(f);
  const envio = u.size === undefined && u.cache !== undefined ? ENVIOS[u.type ?? -1] : undefined;
  if (envio === undefined) return;
  // O NaN de partida difere de tudo: o primeiro valor sempre sobe.
  u.mandado = new Float64Array(envio[0]).fill(NaN);
  u.deTres = u.setValue;
  u.setValue = envio[1];
}

/** Esquece o último valor mandado (o do three e o daqui): o próximo sobe de novo. */
export function esquecerMandados(u: Uniforme): void {
  if (u.cache) u.cache.length = 0;
  u.mandado?.fill(NaN);
  if (u.seq) for (const f of u.seq) esquecerMandados(f);
}

const vistos = new WeakSet<object>();

/**
 * Troca o envio nos programas novos. Pedir os uniformes de um programa espera ele compilar: a troca fica para
 * quando o próprio three os pedir.
 */
export function tirarLixoDosUniformes(renderer: THREE.WebGLRenderer): void {
  const programas = renderer.info.programs as unknown as Programa[] | null;
  if (!programas) return;
  // Todo quadro, a lista inteira: o programa novo pode cair em qualquer lugar dela (quem sai dá a vaga ao último).
  for (const p of programas) {
    if (vistos.has(p)) continue;
    vistos.add(p);
    const pedir = p.getUniforms;
    p.getUniforms = (): Uniforme => {
      const u = pedir.call(p);
      p.getUniforms = pedir;
      trocarEnvio(u);
      return u;
    };
  }
}
