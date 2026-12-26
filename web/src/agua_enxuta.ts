/**
 * O programa da água só com o que está ligado no lugar (`aguaEnxuta`), e o mesmo programa engordado com conta que
 * nunca roda (`comLastro`): as etapas `agua-enxuta` e `agua-lastro` do TESTE DE GPU (`teste_gpu_jogo.ts`), que dizem
 * se enxugar rende e se é pelo tamanho. Só mexe no texto do shader. As duas pedem os pontos de contato zerados, e a
 * imagem é a da água inteira sem eles: `bench/agua_enxuta.mjs` confere, pixel a pixel.
 */

type Cor = { r: number; g: number; b: number };
/** Os uniforms da água, como estão agora. */
export type UniformsDaAgua = Readonly<Record<string, { value: unknown }>>;

/** Zerados, somem; ligados, ficam como estão. */
const NUMEROS = ['uAguaChuva', 'uAguaEpicentrosN', 'uAguaOlho'] as const;
const CORES = ['uAguaBrilhoSol', 'uAguaBrilhoLua'] as const;
/** Chaves do perfil: 0 ou 1. */
const CHAVES = ['uAguaRefracao', 'uAguaMarolas', 'uAguaEspelhoLigado'] as const;

const numero = (u: UniformsDaAgua, nome: string): number => {
  const x = u[nome].value as number | Cor;
  return typeof x === 'number' ? x : x.r + x.g + x.b;
};

/** O fragmento com a troca feita; sem achar o trecho, erro: a etapa mediria a água inteira. */
function trocar(fragmento: string, trecho: RegExp, por: string, nome: string): string {
  if (!trecho.test(fragmento)) throw new Error(`água enxuta: não achei ${nome}`);
  return fragmento.replace(trecho, por);
}
/** O uniform vira constante. `valor` é texto de GLSL. */
const fixar = (f: string, nome: string, valor: string): string =>
  trocar(f, new RegExp(`uniform (?:\\w+ )?(float|vec3) ${nome};`), `const $1 ${nome} = ${valor};`, nome);

/**
 * O que foi fixado, para a chave de cache: o material é o mesmo em todo lugar, e o three guarda o programa pela chave.
 * Sem isto, os vagalumes usariam o programa do lago, sem o luar.
 */
export function chaveDaAgua(u: UniformsDaAgua): string {
  const zerados = [...NUMEROS, ...CORES, 'uAguaObstN'].map((n) => (numero(u, n) === 0 ? 0 : 1));
  return `${zerados.join('')}|${CHAVES.map((n) => numero(u, n)).join('-')}`;
}

/** O fragmento da água só com o que está ligado; `u` são os uniforms do material agora. */
export function aguaEnxuta(fragmento: string, u: UniformsDaAgua): string {
  let f = fragmento;
  for (const n of NUMEROS) if (numero(u, n) === 0) f = fixar(f, n, '0.0');
  for (const n of CORES) if (numero(u, n) === 0) f = fixar(f, n, 'vec3(0.0)');
  for (const n of CHAVES) f = fixar(f, n, numero(u, n).toFixed(1));
  if (numero(u, 'uAguaObstN') === 0) f = trocar(f, /flat (?:varying|in) (?:highp )?ivec2 vPedrasAgua;/, 'const ivec2 vPedrasAgua = ivec2(0);', 'vPedrasAgua');
  return f;
}

/** O mesmo fragmento com `blocos` trechos de `linhas` contas que nunca rodam (`uLastro` é 0), espalhados pelo `main`. */
export function comLastro(fragmento: string, blocos = 60, linhas = 8): string {
  const inicio = fragmento.search(/void main\s*\(\s*\)\s*\{/);
  if (inicio < 0) throw new Error('lastro: sem main');
  const pontos: number[] = [];
  let chave = 0, parentese = 0;
  for (let i = fragmento.indexOf('{', inicio); i < fragmento.length; i++) {
    const c = fragmento[i];
    if (c === '/' && fragmento[i + 1] === '/') { i = fragmento.indexOf('\n', i); continue; }
    if (c === '#') { i = fragmento.indexOf('\n', i); continue; }
    if (c === '{') chave++;
    else if (c === '}' && --chave === 0) break;
    else if (c === '(') parentese++;
    else if (c === ')') parentese--;
    // Só depois de uma declaração: nunca entre um `if` sem chaves e o `else` dele.
    else if (c === ';' && parentese === 0 && /[{};]\s*(?:\/\/[^\n]*\n\s*)*(?:mediump |highp )?(?:float|vec[234]) \w+ = [^;{}]*$/.test(fragmento.slice(Math.max(0, i - 400), i))) pontos.push(i + 1);
  }
  if (!pontos.length) throw new Error('lastro: sem lugar no main');
  const passo = Math.max(1, pontos.length / blocos), escolhidos = pontos.filter((_, k) => Math.floor(k / passo) !== Math.floor((k - 1) / passo));
  const extra = Math.ceil((blocos * linhas) / escolhidos.length);
  let s = fragmento, n = 0;
  for (const p of escolhidos.reverse()) {
    n++;
    const contas = Array.from({ length: extra }, (_, k) => `gLastro = fract(gLastro.yzwx * ${(1.1 + n * 0.013 + k * 0.17).toFixed(3)} + gLastro * ${(0.3 + n * 0.007 + k * 0.05).toFixed(3)});`).join(' ');
    s = `${s.slice(0, p)} if (uLastro > ${n}.0) { ${contas} }${s.slice(p)}`;
  }
  // O resultado entra na cor, e a conta não parte de zero, senão o compilador larga tudo; com `uLastro` 0, soma zero.
  const fim = s.lastIndexOf('}');
  return `${s.slice(0, inicio)}uniform float uLastro;\nvec4 gLastro;\n${s.slice(inicio, fim).replace('{', '{ gLastro = gl_FragCoord;')}  gl_FragColor.rgb += gLastro.rgb * uLastro;\n}${s.slice(fim + 1)}`;
}
