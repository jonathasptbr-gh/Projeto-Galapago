/**
 * A ÁGUA PLANA do modo Artístico (docs/guias/agua.md#água-plana): três faixas de cor pela profundidade, espuma branca de
 * borda nítida e uns poucos riscos claros. Sem fundo refratado, reflexo, cáustica nem brilho. Ela se calcula em 1/3 do
 * lado (`agua_menor`) e se corta no pixel cheio. A lâmina e as cachoeiras dividem as cores e a chave (`AGUA_PLANA`), que é do material (o peixe também
 * a usa): no Natural nada disto entra no programa.
 */
import * as THREE from 'three';
import type { EstiloArtistico } from './estilo';

const CHAVE = 'AGUA_PLANA';
const materiais = new Set<THREE.Material>();
let ligada = false;

export const uniformsAguaPlana = {
  uPlanaRasa: { value: new THREE.Color() },
  uPlanaMeio: { value: new THREE.Color() },
  uPlanaFunda: { value: new THREE.Color() },
  uPlanaEspuma: { value: new THREE.Color() },
  uPlanaTurva: { value: new THREE.Color() },
  tPlanaRisco: { value: null as THREE.Texture | null },
};

export function configurarAguaPlana(e: Pick<EstiloArtistico, 'aguaRasa' | 'aguaMeio' | 'aguaFunda' | 'aguaEspuma' | 'aguaTurva'>): void {
  uniformsAguaPlana.uPlanaRasa.value.set(e.aguaRasa);
  uniformsAguaPlana.uPlanaMeio.value.set(e.aguaMeio);
  uniformsAguaPlana.uPlanaFunda.value.set(e.aguaFunda);
  uniformsAguaPlana.uPlanaEspuma.value.set(e.aguaEspuma);
  uniformsAguaPlana.uPlanaTurva.value.set(e.aguaTurva);
}

/** Em ordem fixa: o three põe as chaves no nome do programa na ordem em que entraram, e a que sai e volta compilaria outro igual. */
export const emOrdem = (d: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(d).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Põe ou tira a chave do material da água; só recompila se mudou. */
export function chavear(m: THREE.Material, chave: string, sim: boolean): void {
  const d = m.defines ?? {};
  if (chave in d === sim) return;
  m.defines = emOrdem(sim ? { ...d, [chave]: '' } : Object.fromEntries(Object.entries(d).filter(([k]) => k !== chave)));
  m.needsUpdate = true;
}

/** O material segue a chave, agora e nas trocas de modo. */
export function comAguaPlana(m: THREE.Material): void {
  materiais.add(m);
  m.addEventListener('dispose', () => materiais.delete(m));
  chavear(m, CHAVE, ligada);
}

export const aguaPlanaLigada = (): boolean => ligada;

export function definirAguaPlana(sim: boolean): void {
  ligada = sim;
  if (sim) uniformsAguaPlana.tPlanaRisco.value ??= texturaDoRisco();
  for (const m of materiais) chavear(m, CHAVE, ligada);
}

const CORES = `uniform vec3 uPlanaRasa;
uniform vec3 uPlanaMeio;
uniform vec3 uPlanaFunda;
uniform vec3 uPlanaEspuma;
uniform vec3 uPlanaTurva;
// A luz do lugar, mais neutra (o sol da tarde amarelava o azul e a espuma), e mais escura de noite.
vec3 planaLuz(vec3 cor, vec3 irr, float branco) {
  return cor * mix(irr, vec3(dot(irr, vec3(0.2126, 0.7152, 0.0722))), mix(0.45, 0.85, branco))
    * mix(0.32, 1.0, smoothstep(0.05, 0.45, max(uAguaLuz.r, max(uAguaLuz.g, uAguaLuz.b))));
}
`;

/** Quanto a faixa rasa cobre o fundo: a terra por baixo a afastava da cor das outras. */
const ALFA_RASA = 0.94;
/** Corta os campos e pinta, na água cheia e na que compõe: rgb, e quanto a água cobre o fundo. */
const PINTA = `float planaCorta(float campo) { float s = max(fwidth(campo), 1e-4); return smoothstep(-s, s, campo); }
vec4 planaPinta(vec3 campos, float margem, float linha, float turvo, vec3 irr) {
  float raso = planaCorta(campos.x);
  vec3 cor = mix(mix(uPlanaRasa, uPlanaMeio, raso), uPlanaFunda, planaCorta(campos.y));
  cor = mix(cor, uPlanaTurva, clamp(turvo, 0.0, 1.0));
  cor = mix(cor, cor * 1.3 + 0.10, planaCorta(campos.z));
  // A linha branca da margem e a espuma do que bate na água.
  float beira = 1.0 - planaCorta(margem - 0.10), espuma = max(beira, planaCorta(linha - 0.25 * beira - 0.23));
  return vec4(planaLuz(mix(cor, uPlanaEspuma, espuma), irr, espuma), mix(${ALFA_RASA}, 1.0, max(espuma, raso)));
}
`;

/** Onde acabam as faixas rasa e média (u de profundidade). */
const FAIXA_RASA = 0.13;
const FAIXA_MEIA = 0.3;
/** O ciclo (s) em que as duas fases do risco se revezam. */
const CICLO_RISCO = 2.2;
/** A textura do risco: o lado, em texels e em células de ruído (múltiplo de 5, ver `pixelsDoRisco`), e as células por unidade. */
export const RISCO_LADO = 256;
const RISCO_CELULAS = 60;
const CELULAS_POR_U = 5.8;
/** Em quantos rumos a textura se deita: cada ponto usa os dois mais perto da corrente dele. */
const RUMOS = 24;

/**
 * O risco deitado no eixo x: ruído somado ao longo dele, comprido no x e fino no y. A grade do ruído fica girada (3-4-5),
 * para os riscos não se alinharem em fileiras, e dá a volta: a textura repete sem emenda. Valores em 0–255.
 */
export function pixelsDoRisco(): Uint8Array {
  const volta = 5 * RISCO_CELULAS, dentro = (v: number): number => ((v % volta) + volta) % volta;
  const canto = (i: number, k: number): number => {
    let h = Math.imul(dentro(4 * i + 3 * k) + 1, 374761393) ^ Math.imul(dentro(4 * k - 3 * i) + 1, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const n = RISCO_LADO, ruido = new Float32Array(n * n), px = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x / n) * RISCO_CELULAS, v = (y / n) * RISCO_CELULAS, a = 0.8 * u - 0.6 * v, b = 0.6 * u + 0.8 * v;
      const i = Math.floor(a), k = Math.floor(b), s = (a - i) ** 2 * (3 - 2 * (a - i)), r = (b - k) ** 2 * (3 - 2 * (b - k));
      ruido[y * n + x] = (canto(i, k) * (1 - s) + canto(i + 1, k) * s) * (1 - r) + (canto(i, k + 1) * (1 - s) + canto(i + 1, k + 1) * s) * r;
    }
  }
  // Nove amostras a menos de uma célula uma da outra: mais longe, o risco vira pontos.
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let soma = 0;
      for (let i = -4; i <= 4; i++) soma += ruido[y * n + ((x + 4 * i + n) % n)];
      px[y * n + x] = Math.round((255 * soma) / 9);
    }
  }
  return px;
}

function texturaDoRisco(): THREE.DataTexture {
  const t = new THREE.DataTexture(pixelsDoRisco(), RISCO_LADO, RISCO_LADO, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export const DECLARA_AGUA_PLANA = `#ifdef AGUA_PLANA
${CORES}uniform sampler2D tPlanaRisco;
// A distância à linha d'água desenhada, já com o que ela anda e ondula; 1: longe.
float planaMargem = 1.0;
vec3 planaCampos = vec3(-1.0), planaIrr = vec3(0.0);
${PINTA}// O risco num rumo fixo: q é o ponto da água e anda, o quanto ela já levou o risco. O rumo não pode ser o do ponto: um grau
// de diferença entre vizinhos, longe da origem do mundo, o esticaria em manchas.
float planaLe(vec2 q, float rumo, float anda, float lod) {
  float a = rumo * ${(2 * Math.PI / RUMOS).toFixed(7)};
  vec2 d = vec2(cos(a), sin(a));
  return textureLod(tPlanaRisco, vec2(dot(q, d) - anda, dot(q, vec2(-d.y, d.x))) * ${(CELULAS_POR_U / RISCO_CELULAS).toFixed(7)} + mod(rumo, ${RUMOS.toFixed(1)}) * 0.37, lod).r;
}
// Duas fases que se revezam levam o risco com a água; cada trecho do rio está numa hora do ciclo, ou os riscos nasceriam e
// sumiriam todos juntos. Os dois rumos vizinhos se revezam do mesmo jeito onde a corrente vira.
float planaRisco(vec2 p, vec2 d, float v, float t, float ponto) {
  float lod = log2(max(1.0, ponto * ${(CELULAS_POR_U / RISCO_CELULAS * RISCO_LADO).toFixed(4)}));
  float f0 = fract(t / ${CICLO_RISCO.toFixed(1)} + 2.0 * aguaRuido(p * 0.17)), f1 = fract(f0 + 0.5), w = 1.0 - abs(2.0 * f0 - 1.0);
  float rumo = atan(d.y, d.x) * ${(RUMOS / (2 * Math.PI)).toFixed(7)}, r0 = floor(rumo), g = rumo - r0;
  float a0 = v * ${CICLO_RISCO.toFixed(1)} * (f0 - 0.5), a1 = v * ${CICLO_RISCO.toFixed(1)} * (f1 - 0.5) + 31.7;
  vec2 some = vec2(g, 1.0 - g), fase = vec2(1.0 - w, w);
  some *= 0.25 * some * some;
  fase *= 0.25 * fase * fase;
  return max(max(planaLe(p, r0, a0, lod) - some.x, planaLe(p, r0 + 1.0, a0, lod) - some.y) - fase.x,
             max(planaLe(p, r0, a1, lod) - some.x, planaLe(p, r0 + 1.0, a1, lod) - some.y) - fase.y);
}
#endif
`;

/**
 * A cor da lâmina, no lugar de toda a óptica dela. Cada desenho é um campo (a distância até a borda dele, positiva dentro), e só
 * `planaPinta` o corta: na água cheia, aqui mesmo; no alvo menor, os campos vão gravados e a lâmina que compõe corta no pixel cheio.
 */
export const COR_DA_AGUA_PLANA = `{
    vec3 irr = outgoingLight / max(diffuseColor.rgb, vec3(1e-3));
    vec2 px = fwidth(vAguaXZ);
    float ponto = max(max(px.x, px.y), 1e-4);
    float prof = max(vProfAgua, 0.0) + 0.05 * sin(vAguaXZ.x * 1.9 + 0.7 * sin(vAguaXZ.y * 1.3)) * smoothstep(0.02, 0.12, vProfAgua);
    // A fundura muda em linha reta dentro de cada triângulo: o ruído largo quebra as retas da faixa funda onde o fundo desce devagar.
    planaCampos.xy = vec2(prof - ${FAIXA_RASA}, prof + 0.16 * (aguaRuido(vAguaXZ * 1.1) - 0.5) - ${FAIXA_MEIA});
    // Água parada: uns poucos riscos em meia-lua, que nascem e somem no lugar.
    float corrente = vFluxoAgua.z, rumo = length(vFluxoAgua.xy), risco = -1.0;
    vec2 q = vec2(dot(vAguaXZ, vec2(0.83, 0.558)) * 0.42, dot(vAguaXZ, vec2(-0.558, 0.83)) * 0.95), e = fract(q) - 0.5;
    float sorte = aguaHash(floor(q)), vida = sin(uAguaTempo * 0.5 + sorte * 40.0);
    e.x += (sorte - 0.5) * 0.3;
    e.y += 0.88 * e.x * e.x - 0.05;
    float grosso = 0.055 * (1.0 - 9.0 * e.x * e.x) * smoothstep(0.0, 0.5, vida);
    if (sorte > 0.45) risco = min(grosso - abs(e.y), 9.0 * (grosso - 0.004)) - 0.3 * smoothstep(0.04, 0.10, corrente);
    // Água que corre: o risco vai no rumo da corrente e anda com ela.
    float corre = smoothstep(0.08, 0.2, corrente);
    if (corre > 0.0 && rumo > 1e-3)
      risco = max(risco, planaRisco(vAguaXZ, vFluxoAgua.xy / rumo, corrente, uAguaTempo, ponto) - 0.63 + 0.03 * clamp(corrente, 0.0, 1.2) - 0.3 * (1.0 - corre));
    planaCampos.z = min(risco, 2.0 * (prof - 0.15));
    planaIrr = irr;
#ifndef AGUA_MENOR
    vec4 cor = planaPinta(planaCampos, planaMargem, aguaEspumaLinha, vTurvoAgua, irr);
    outgoingLight = cor.rgb;
    diffuseColor.a = aguaCobertura * cor.a;
#endif
  }
`;

/** Os campos em 8 bits: a escala deles e a da luz. Onde o fundo desce devagar, 2 nas faixas já deixava a borda em degraus. */
const CAMPOS_NO_ALVO = 'vec3(5.0, 5.0, 3.0)';
const LUZ_NO_ALVO = '4.0';
/** O fim do fragmento da gêmea do alvo menor (`agua_menor`), no lugar de A, K e desvio. */
export const GRAVA_AGUA_PLANA = `gl_FragColor.rgb = planaIrr / ${LUZ_NO_ALVO};
  saiK = vec4(clamp(planaCampos * ${CAMPOS_NO_ALVO} + 0.5, 0.0, 1.0), gl_FragColor.a);
  saiD = vec4(vTurvoAgua, aguaEspumaLinha, (planaMargem + 0.1) * 2.0, gl_FragColor.a);`;

/** O fragmento da lâmina que compõe, no Artístico: os campos chegam filtrados, e a borda sai nítida no pixel cheio. */
export const FRAGMENTO_COMPOR_PLANA = `#include <common>
#include <color_pars_fragment>
#include <fog_pars_fragment>
uniform float opacity;
uniform vec2 uAguaTela;
uniform vec3 uAguaLuz;
uniform sampler2D tAguaA;
uniform sampler2D tAguaK;
uniform sampler2D tAguaD;
${CORES}${PINTA}void main() {
  vec2 uv = gl_FragCoord.xy / uAguaTela;
  vec4 d = texture2D(tAguaD, uv);
  float inv = 1.0 / max(d.a, 0.004), margem = d.b * inv * 0.5 - 0.1;
  vec4 cor = planaPinta((texture2D(tAguaK, uv).rgb * inv - 0.5) / ${CAMPOS_NO_ALVO}, margem, d.g * inv, d.r * inv, texture2D(tAguaA, uv).rgb * inv * ${LUZ_NO_ALVO});
  gl_FragColor = vec4(cor.rgb, vColor.a * opacity * cor.a * smoothstep(-0.02, 0.05, margem) * step(0.004, d.a));
  #include <fog_fragment>
}`;

/** A cachoeira: branca, com os fios que descem num tom claro só. Entra no fim da cor; `naSoleira` é a condição da água que chega à borda. */
export const DECLARA_QUEDA_PLANA = `#ifdef AGUA_PLANA\nuniform vec3 uAguaLuz;\n${CORES}float planaBranco = 0.0;\n#endif`;
export const corDaQuedaPlana = (naSoleira: string): string => `
#ifdef AGUA_PLANA
  {
    float claro = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 fio = ${naSoleira} ? uPlanaRasa : mix(uPlanaRasa, uPlanaEspuma, 0.55);
    diffuseColor.rgb = mix(fio, uPlanaEspuma, planaBranco = smoothstep(0.74, 0.78, claro));
    diffuseColor.a = smoothstep(0.42, 0.50, diffuseColor.a);
    // Rio acima da borda a lâmina já dá a cor: ali só o branco dela aparece.
    if (${naSoleira}) diffuseColor.a *= max(planaBranco, smoothstep(-0.58, -0.50, vDado.y));
    if (diffuseColor.a < 0.02) discard;
  }
#endif`;
/** A luz dela é a da lâmina, para as duas se emendarem na borda: a de cima, sem o relevo dos fios. */
export const LUZ_DA_QUEDA_PLANA = 'outgoingLight = planaLuz(diffuseColor.rgb, outgoingLight / max(diffuseColor.rgb, vec3(1e-3)), planaBranco);';
export const NORMAL_DA_QUEDA_PLANA = 'normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);';
/** Nem ela nem a lâmina leem a sombra do sol. */
export const SEM_SOMBRA_NA_PLANA = '#ifdef AGUA_PLANA\n#undef USE_SHADOWMAP\n#endif\n';
