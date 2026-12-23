/**
 * GRAMA ALTA NO CAMPO E NA MATA (R27, operador) — LÓGICA PURA.
 *
 * O capim alto da beira dos rios (CB2) também longe da água: a grama que já
 * existe no lugar cresce (`CrescerDaGrama`), sem instância nem chamada a mais.
 * Duas formas, cada uma na sua grade de mundo (a célula sorteia se há, onde, o
 * tamanho e a altura, então a mancha é a mesma em qualquer chunk):
 *
 * - **tufo**: pequeno e espalhado;
 * - **monte**: do porte da faixa alta da beira (a altura `CRESCE_MAX` e a
 *   largura dela), alto no miolo e descendo até a borda. Nasce em grupos de
 *   dois a quatro, e o tom mais quente (`tomDosMontes`) o destaca do campo.
 *
 * Quando a criatura passa, abre para os lados e volta, pelo mesmo caminho da
 * beira (`passagem`). Não a esconde e não dá fruto.
 */
import { climaEm } from './beira_plantas';
import { elevacao } from './campo';
import { inicioDoMundo } from './inicio';
import { aguaComBordaEm } from './relevo';
import { hash2, ruidoValor, smoothstep } from './ruido';

/** Quantas vezes a grama cresce, no máximo: rente à água (`grama_chunk`) e no miolo da mancha alta. */
export const CRESCE_MAX = 2.2;

export const FORMAS_ALTAS = {
  tufo: { grade: 3.2, chance: 0.4, raio: [0.45, 0.9] as const, alto: [1.7, CRESCE_MAX] as const, sal: 93503 },
  monte: { grade: 4.8, chance: 0.8, raio: [1, 2.1] as const, alto: [1.9, CRESCE_MAX] as const, sal: 94513 },
} as const;
/** O grupo de montes: num quadrado de `lado` células, só as de um canto de `cheio` × `cheio`, em `chance` dos quadrados. */
const GRUPO_MONTE = { lado: 3, cheio: 2, chance: 0.85, sal: 96517 } as const;

/** A célula `(i, k)` da grade dos montes está no grupo do quadrado dela? */
function noGrupo(i: number, k: number, semente: number): boolean {
  const { lado, cheio, chance, sal } = GRUPO_MONTE, gi = Math.floor(i / lado), gk = Math.floor(k / lado), s = (sal + semente) | 0;
  if (hash2(gi, gk, s) >= chance) return false;
  const canto = (h: number): number => Math.floor(h * (lado - cheio + 1));
  const di = i - gi * lado - canto(hash2(gi, gk, s + 1)), dk = k - gk * lado - canto(hash2(gi, gk, s + 2));
  return di >= 0 && di < cheio && dk >= 0 && dk < cheio;
}
/** Distância mínima da borda da mancha à linha d'água (u): além do capim da beira (`CRESCE_LONGE`). */
export const ALTA_LONGE_AGUA = 3.2;
/** Serra máxima do clima (0–1): a grama alta não sobe a serra. */
export const ALTA_SERRA_MAX = 0.4;
/** A clareira em que o jogo começa fica baixa até esta distância (u). */
const LONGE_DO_INICIO = 3.5;

/** Uma mancha de grama alta: o centro, o raio (u) e quantas vezes a grama do miolo cresce. */
export interface ManchaAlta { x: number; z: number; raio: number; alto: number }

/** A mancha da forma na célula `(i, k)` da grade dela, ou `null` (sem sorteio, perto da água, na serra ou no início). */
export function manchaDaCelula(forma: keyof typeof FORMAS_ALTAS, i: number, k: number, semente: number): ManchaAlta | null {
  const F = FORMAS_ALTAS[forma], s = (F.sal + semente) | 0;
  if (hash2(i, k, s) >= F.chance || (forma === 'monte' && !noGrupo(i, k, semente))) return null;
  const raio = F.raio[0] + (F.raio[1] - F.raio[0]) * hash2(i, k, s + 3);
  // A mancha cabe na célula: duas da mesma forma nunca se fundem.
  const vao = Math.max(0, F.grade - 2 * raio);
  const x = i * F.grade + raio + vao * hash2(i, k, s + 1), z = k * F.grade + raio + vao * hash2(i, k, s + 2);
  const [ix, iz] = inicioDoMundo(semente);
  if (Math.hypot(x - ix - 0.5, z - iz - 0.5) < LONGE_DO_INICIO + raio) return null;
  if (elevacao(x, z, semente) <= 0 || climaEm(x, z, semente).serra > ALTA_SERRA_MAX) return null;
  if (aguaComBordaEm(x, z, semente).borda > -ALTA_LONGE_AGUA - raio) return null;
  return { x, z, raio, alto: F.alto[0] + (F.alto[1] - F.alto[0]) * hash2(i, k, s + 4) };
}

const S_BORDA = 95507;

/** Quantas vezes a grama cresce em `(x, z)` por causa da mancha `m` (1 fora dela). */
export function crescerNaMancha(m: ManchaAlta, x: number, z: number, semente: number): number {
  const d = Math.hypot(x - m.x, z - m.z) / m.raio;
  if (d >= 1) return 1;
  // A borda recortada pelo ruído do lugar: a mancha não lê como um disco.
  const recorte = 0.35 * ruidoValor(x / 0.8, z / 0.8, S_BORDA + semente);
  return 1 + (m.alto - 1) * (1 - smoothstep(0.4, 1, d + recorte * d));
}

/** O monte da célula em que o ponto cai, ou `null`; cada célula é lida do mundo uma vez. */
function monteDoPonto(semente: number): (x: number, z: number) => ManchaAlta | null {
  const G = FORMAS_ALTAS.monte.grade, lidos = new Map<string, ManchaAlta | null>();
  return (x, z) => {
    const i = Math.floor(x / G), k = Math.floor(z / G), chave = `${i},${k}`;
    let m = lidos.get(chave);
    if (m === undefined) lidos.set(chave, (m = manchaDaCelula('monte', i, k, semente)));
    return m;
  };
}

/** B87: o ponto cai no miolo de um monte? A moita de esconder não nasce ali: a grama alta tem de aparecer. */
export function miolosDosMontes(semente: number): (x: number, z: number) => boolean {
  const monte = monteDoPonto(semente);
  return (x, z) => {
    const m = monte(x, z);
    return !!m && Math.hypot(x - m.x, z - m.z) < 0.8 * m.raio;
  };
}

/** B87: 0..1, quanto o ponto é do alto de um monte: a grama ali puxa para o tom quente, que o destaca do campo sem o fazer maior. */
export function tomDosMontes(semente: number): (x: number, z: number) => number {
  const monte = monteDoPonto(semente);
  return (x, z) => {
    const m = monte(x, z);
    return m ? (crescerNaMancha(m, x, z, semente) - 1) / (m.alto - 1) : 0;
  };
}

/** Quantas vezes a grama cresce no ponto pelas manchas (1 fora delas). Cada mancha é lida do mundo uma vez, só quando a célula dela é consultada. */
export function campoGramaAlta(semente: number): (x: number, z: number) => number {
  const lidas = { tufo: new Map<string, ManchaAlta | null>(), monte: new Map<string, ManchaAlta | null>() };
  return (x, z) => {
    let k = 1;
    for (const forma of ['tufo', 'monte'] as const) {
      // A mancha cabe na célula dela: só a célula do ponto interessa.
      const G = FORMAS_ALTAS[forma].grade, i = Math.floor(x / G), j = Math.floor(z / G), chave = `${i},${j}`;
      let m = lidas[forma].get(chave);
      if (m === undefined) lidas[forma].set(chave, (m = manchaDaCelula(forma, i, j, semente)));
      if (m) k = Math.max(k, crescerNaMancha(m, x, z, semente));
    }
    return k;
  };
}
