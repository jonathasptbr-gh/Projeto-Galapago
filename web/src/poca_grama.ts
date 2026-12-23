import * as THREE from 'three';
import { LIMIAR_MARGEM_POCA } from './sim/agua_poca';
import { smoothstep } from './sim/rng';

/**
 * A POÇA NO GRAMADO (`OTIM.pocaNaGrama`, desligada): a grama lê onde há água
 * de chuva e encurta ali, até a poça aparecer entre as lâminas. Uma textura de
 * um byte por célula da janela, uma leitura por vértice; sem poça (ou com a
 * opção desligada), o vértice não lê a textura. A densidade da grama não muda.
 */

/** O que sobra da altura no fundo da poça: as pontas ainda furam a lâmina d'água. */
export const ALTURA_NA_POCA = 0.16;
/** Profundidade (u) em que a grama já está toda baixa. */
export const FUNDO_DA_POCA = 0.025;

/** Quanto a poça baixa a grama (0..1) com esta profundidade desenhada (u). */
export function baixaDaPoca(prof: number): number {
  return smoothstep(LIMIAR_MARGEM_POCA * 0.5, FUNDO_DA_POCA, prof);
}

const textura = (dados: Uint8Array<ArrayBuffer>, L: number, A: number): THREE.DataTexture => {
  const t = new THREE.DataTexture(dados, L, A, THREE.RedFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
};

/** Os uniformes de `GLSL_POCA_GRAMA`; em `uPocaCaixa`, a origem (xz) e 1/tamanho da janela (0: sem poça). */
export const UNIFORMES_POCA_GRAMA = {
  tPoca: { value: textura(new Uint8Array(1), 1, 1) },
  uPocaCaixa: { value: new THREE.Vector4() },
};

/** `sobraNaPoca(p)`: a fração da altura que a grama de base `p` (xz de mundo) tem. */
export const GLSL_POCA_GRAMA = `uniform sampler2D tPoca;
uniform vec4 uPocaCaixa;
float sobraNaPoca(vec2 p) {
  if (uPocaCaixa.z <= 0.0) return 1.0;
  vec2 q = (p - uPocaCaixa.xy) * uPocaCaixa.zw;
  if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) return 1.0;
  return 1.0 - ${(1 - ALTURA_NA_POCA).toFixed(3)} * texture2D(tPoca, q).r;
}
`;

/** O que a textura lê da água da janela. */
export interface AguaDaPoca {
  readonly largura: number;
  readonly altura: number;
  /** Células de rio e lago: ali a grama não nasce, e a cheia não é poça. */
  ehFixa(i: number): boolean;
}

/** Profundidade (u) da poça que o botão do TELEPORTE procura. */
const POCA_QUE_SE_VE = 0.03;

/** As poças fundas no gramado (`mascara` > 0) da janela de origem `origem`: o meio de cada célula, no mundo. `pelado` diz onde a grama saiu (cratera). */
export function pocasNoGramado(
  agua: AguaDaPoca & { readonly agua: ArrayLike<number> }, mascara: ArrayLike<number>, origem: readonly [number, number],
  pelado: (x: number, z: number) => boolean = () => false,
): { x: number; z: number }[] {
  const achadas: { x: number; z: number }[] = [];
  for (let i = 0; i < agua.agua.length; i++) {
    if (agua.agua[i] < POCA_QUE_SE_VE || agua.ehFixa(i) || !(mascara[i] > 0)) continue;
    const x = i % agua.largura, z = Math.floor(i / agua.largura), p = { x: origem[0] + x + 0.5, z: origem[1] + z + 0.5 };
    // Longe da borda da janela: a poça tem de caber na tela.
    if (Math.min(x, z, agua.largura - x, agua.altura - z) > 8 && !pelado(p.x, p.z)) achadas.push(p);
  }
  return achadas;
}

/** A última pintura: igual a ela, não se percorre a janela outra vez. */
const pintada = { agua: null as AguaDaPoca | null, prof: null as ArrayLike<number> | null, versao: -1, x: 0, z: 0 };

/** Leva à textura a profundidade desenhada das poças (`prof`, por célula, que muda com `versao`); `null` desliga. */
export function pintarPocaNaGrama(agua: AguaDaPoca | null, origem: readonly [number, number], prof: ArrayLike<number>, versao: number): void {
  const caixa = UNIFORMES_POCA_GRAMA.uPocaCaixa.value;
  if (!agua || prof.length !== agua.largura * agua.altura) {
    caixa.set(0, 0, 0, 0);
    pintada.agua = null;
    return;
  }
  if (pintada.agua === agua && pintada.prof === prof && pintada.versao === versao && pintada.x === origem[0] && pintada.z === origem[1]) return;
  Object.assign(pintada, { agua, prof, versao, x: origem[0], z: origem[1] });
  const { largura: L, altura: A } = agua;
  let t = UNIFORMES_POCA_GRAMA.tPoca.value;
  if (t.image.width !== L || t.image.height !== A) {
    t.dispose();
    t = UNIFORMES_POCA_GRAMA.tPoca.value = textura(new Uint8Array(L * A), L, A);
  }
  const dados = t.image.data as Uint8Array;
  // Só sobe quando um byte muda: a poça parada não custa envio.
  let mudou = false, tem = false;
  for (let i = 0; i < dados.length; i++) {
    const v = prof[i] > 0 && !agua.ehFixa(i) ? Math.round(baixaDaPoca(prof[i]) * 255) : 0;
    if (v > 0) tem = true;
    if (dados[i] !== v) { dados[i] = v; mudou = true; }
  }
  if (mudou) t.needsUpdate = true;
  if (tem) caixa.set(origem[0], origem[1], 1 / L, 1 / A);
  else caixa.set(0, 0, 0, 0);
}
