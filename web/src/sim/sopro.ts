/**
 * SOPRO DO BOTE (B38, operador 2026-12-17) — LÓGICA PURA.
 *
 * Com a habilidade VENTO, o bote solta uma rajada LOCAL visível: uma onda que
 * sai da linha do bote (da decolagem ao pouso) e corre para fora, dobrando a
 * grama e balançando arbustos e copas por perto, cada vez mais devagar, até sumir.
 *
 * Por que precisa disto: as fontes do bote (`Vento.adicionarFonte`) só entram
 * no campo da CPU (`Vento.vetor`: fogo, partículas); os materiais da grama, da
 * flora e das copas leem só as bandas, as brisas e a força de fundo
 * (`sim/vento_porte`). Por isso o bote "a 2,2" nunca mexeu nada na tela.
 *
 * O desenho lê DOIS `vec4` (`uSopro`), que o sistema do vento enche a cada quadro:
 * `[0] = (ax, az, bx, bz)` — a linha do bote (m, coordenadas da cena) e
 * `[1] = (idade s, força, alcance m, 0)` — força 0: sem sopro. O empurrão
 * num ponto é RADIAL a partir da linha (para fora dela), na crista da onda
 * (`frenteDoSopro`) com um pequeno retorno atrás (o balanço de
 * volta), caindo com a idade e com a distância (`soproEm`). O `GLSL_SOPRO`
 * (dentro do `GLSL_VENTO_PORTE`) só declara o `uSopro`: a ponta das plantas
 * baixas mora em `sim/sopro_baixo`, a árvore no campo da CPU
 * (`sim/vento_arvores`) e as cortinas no `sim/pendulo`.
 */

import { clamp01, smoothstep } from './rng';

/**
 * A FRENTE do sopro (operador, 2026-12-23: "mais rápido no início do movimento
 * e ir diminuindo a velocidade até o fim"): sai a `SOPRO_ARRANQUE` (m/s) e o ar
 * a freia pelo arrasto (∝ v²), que tira o mesmo tanto da velocidade a cada
 * metro: cai a 1/e em `SOPRO_FREIO` (m). Não há trecho de velocidade constante.
 * Tudo o que anda com o sopro lê a frente daqui, nunca `velocidade × tempo`.
 */
export const SOPRO_ARRANQUE = 9;
export const SOPRO_FREIO = 2.2;
/** Onde (m) está a frente `t` s depois do sopro. */
export function frenteDoSopro(t: number): number {
  return SOPRO_FREIO * Math.log(1 + (SOPRO_ARRANQUE / SOPRO_FREIO) * Math.max(0, t));
}
/** Quando (s) a frente chega a `r` m: a inversa de `frenteDoSopro`. */
export function chegadaDoSopro(r: number): number {
  return (SOPRO_FREIO / SOPRO_ARRANQUE) * (Math.exp(Math.max(0, r) / SOPRO_FREIO) - 1);
}
/** A velocidade (m/s) da frente `t` s depois do sopro. */
export function velocidadeDoSopro(t: number): number {
  return SOPRO_ARRANQUE / (1 + (SOPRO_ARRANQUE / SOPRO_FREIO) * Math.max(0, t));
}
/** Meia largura (m) da crista. */
export const SOPRO_CRISTA = 0.9;
/** Onde (m) a frente já perdeu a força toda; começa a perder em 35% disso. */
export const SOPRO_FIM = 5.44;
/** Vida (s) do sopro: quando a frente chega a `SOPRO_FIM`. */
export const SOPRO_VIDA = chegadaDoSopro(SOPRO_FIM);
/** Quanto (1..0) resta da força com a frente a `r` m: depende da distância, não do tempo. */
export function restoDoSopro(r: number): number {
  return 1 - smoothstep(0.35 * SOPRO_FIM, SOPRO_FIM, r);
}
/** Alcance (m) a partir da linha: nada além disto (começa a cair em 55%). */
export const SOPRO_ALCANCE = 5.5;
/** O balanço de volta atrás da crista (fração da crista) e a distância dele (m). */
export const SOPRO_VOLTA = 0.35;
export const SOPRO_VOLTA_ATRAS = 1.3;
/** Ponta da planta: deslocamento por (força × altura), e o teto (fração da altura). */
export const SOPRO_PONTA = 0.3;
export const SOPRO_PONTA_TETO = 0.85;
/** Copa da árvore: deslocamento (u) por força, e o teto (u). */
export const SOPRO_COPA = 0.25;
export const SOPRO_COPA_TETO = 0.8;
/**
 * B41 (operador, 2026-12-17: "as árvores saltam para o lado"): a copa e o
 * tronco respondem como mola amortecida à crista que passa — período (s) e
 * amortecimento: volta devagar com um balanço pequeno do outro lado
 * (~20 %) e assenta em ~3 s.
 */
export const SOPRO_ARVORE_PERIODO = 2.4;
export const SOPRO_ARVORE_AMORTECE = 0.45;
/** As folhas: mais rápidas (reagem antes) e um pouco mais soltas que a copa. */
export const SOPRO_FOLHAS_PERIODO = 1.1;
export const SOPRO_FOLHAS_AMORTECE = 0.35;
/** Deslocamento a mais das folhas (u por força), por cima da copa. */
export const SOPRO_FOLHAS = 0.09;
/**
 * B41: o uniforme do sopro vive mais que a onda da grama (`SOPRO_VIDA`), para
 * a árvore ter tempo de voltar: a crista chega a 4 m em ~1,25 s e a mola
 * assenta ~3 s depois. A grama e o resto leem `soproEm`, que some em
 * `SOPRO_VIDA` como antes.
 */
export const SOPRO_VIDA_ARVORE = 5.4;
/** Teto (u) do a-mais das folhas. */
export const SOPRO_FOLHAS_TETO = 0.3;

/**
 * B50b (operador, 2026-12-17, sobre a 0.1.143): "o efeito de vento empurra a
 * árvore de repente, mas ela volta em velocidade normal; faça ela ser
 * empurrada na mesma velocidade e ritmo que ela retorna hoje. E faça as
 * folhas reagirem antes do tronco".
 *
 * Onde estava o degrau: a mola do B41 (a que saiu) era um seno amortecido
 * — sobe ao pico em ~0,47 s (a da árvore) e ~0,23 s (a das folhas), mas a
 * volta do pico ao zero leva ~0,87 s e ~0,36 s, com o balanço do outro lado
 * depois. A subida era ~2× mais rápida que a volta.
 *
 * O EMPURRÃO agora: a subida é meia onda (`½ − ½·cos`, sai e chega parada)
 * com a duração da VOLTA de hoje (`volta`: do pico ao primeiro zero da
 * mola); do pico em diante é a mola de hoje, igual. O tronco começa depois
 * (`atraso`) e sobe na duração da volta; as pontas da copa começam na hora e
 * chegam ao pico junto com ele (sobem um pouco mais devagar, nunca mais
 * rápido): no vértice, o peso das pontas (a camada das folhas do campo) mistura as duas.
 */
export interface Empurrao {
  a: number;
  wd: number;
  /** O pico da mola de hoje (s, sem a entrada) e o valor dele (para ir a 1). */
  tpk: number;
  norma: number;
  /** A volta de hoje (s): do pico ao primeiro zero. */
  volta: number;
  /** O atraso (s) do tronco na subida. O pico vem em `atraso + volta`. */
  atraso: number;
}

/** O empurrão da mola (período, amortecimento) com o tronco atrasado `atraso` s. */
export function criarEmpurrao(periodo: number, amortece: number, atraso: number): Empurrao {
  const w0 = (2 * Math.PI) / periodo;
  const a = amortece * w0;
  const wd = w0 * Math.sqrt(1 - amortece * amortece);
  const tpk = Math.atan2(wd, a) / wd;
  return { a, wd, tpk, norma: Math.exp(-a * tpk) * Math.sin(wd * tpk), volta: Math.PI / wd - tpk, atraso };
}

/**
 * O empurrão (pico 1) `tau` s depois da chegada, começando a subir em
 * `inicio` (0 = as pontas, `e.atraso` = o tronco): meia onda até o pico em
 * `e.atraso + e.volta`, e daí a mola de hoje (volta, balanço, assenta).
 */
export function curvaDoEmpurrao(tau: number, e: Empurrao, inicio: number): number {
  const tp = e.atraso + e.volta;
  if (!(tau > inicio)) return 0;
  if (tau < tp) return 0.5 - 0.5 * Math.cos((Math.PI * (tau - inicio)) / (tp - inicio));
  const u = e.tpk + tau - tp;
  return (Math.exp(-e.a * u) * Math.sin(e.wd * u)) / e.norma;
}

/** O atraso (s) do tronco na subida da mola da árvore (as pontas saem na hora). */
export const EMPURRAO_ATRASO_TRONCO = 0.3;

/**
 * B50d (TG2, operador 2026-12-18): "entre a inclinada leve inicial e o resto
 * do movimento a árvore dá uma parada: estica um pouco, para, depois termina
 * de esticar e volta". Era a camada das folhas: ela subia em ~0,36 s (a curva
 * própria, `EMPURRAO_FOLHAS`) e já VOLTAVA pela mola dela enquanto o tronco
 * ainda subia até ~1,2 s — nas pontas, a soma subia, parava (~0,4–0,8 s) e
 * voltava a subir.
 *
 * Agora as folhas saem na hora e ADIANTADAS (`subidaAdiantada`: sai e
 * chega parada, a velocidade máxima em 1/3 do tempo, ~40 % da subida feita
 * aí), mas sobem sem parar até o pico do TRONCO (`e.atraso + e.volta`); dali
 * voltam pela mola delas (mais rápida que a do tronco: a volta elástica). A
 * soma das pontas sobe contínua do começo ao pico.
 */
export function subidaAdiantada(u: number): number {
  const k = clamp01(Number.isFinite(u) ? u : 0);
  const r = 1 - k;
  return 1 - r * r * r * (1 + 3 * k);
}

/** B50d: a curva (pico 1) das folhas: sobe adiantada até o pico do tronco `e`, volta pela mola `f`. */
export function curvaDasFolhas(tau: number, e: Empurrao, f: Empurrao): number {
  const tp = e.atraso + e.volta;
  if (!(tau > 0)) return 0;
  if (tau < tp) return subidaAdiantada(tau / tp);
  const u = f.tpk + tau - tp;
  return (Math.exp(-f.a * u) * Math.sin(f.wd * u)) / f.norma;
}

/**
 * Enche `saida` (8 números, os dois `vec4` de `uSopro`) com o sopro de agora:
 * a linha de `a` a `b` (m), a `idade` (s) e a `forca`. Sem sopro (idade além
 * da vida, força ≤ 0 ou algum número inválido): força 0.
 */
export function dadosDoSopro(
  saida: Float32Array,
  a: { x: number; y: number },
  b: { x: number; y: number },
  idade: number,
  forca: number
): void {
  saida.fill(0);
  const ok = [a.x, a.y, b.x, b.y, idade, forca].every(Number.isFinite);
  // B41: vive até `SOPRO_VIDA_ARVORE` (a mola da árvore volta); a onda some em `SOPRO_VIDA`.
  if (!ok || forca <= 0 || idade < 0 || idade >= SOPRO_VIDA_ARVORE) return;
  saida[0] = a.x;
  saida[1] = a.y;
  saida[2] = b.x;
  saida[3] = b.y;
  saida[4] = idade;
  saida[5] = forca;
  saida[6] = SOPRO_ALCANCE;
}

/** O sopro do pulo que o jogo guarda: a linha em coordenada de MUNDO (m), a idade (s) e a força. */
export interface SoproDoBote {
  a: { x: number; y: number };
  b: { x: number; y: number };
  idade: number;
  forca: number;
}

/**
 * O sopro nasce da linha do bote (`de`→`ate`, posições locais da janela, com
 * `px` por unidade) já em mundo (`origem` = o canto da janela): a troca de
 * janela não mexe nele.
 */
export function soproDoBote(
  origem: { x: number; y: number },
  de: { x: number; y: number },
  ate: { x: number; y: number },
  px: number,
  forca: number
): SoproDoBote {
  return {
    a: { x: origem.x + de.x / px, y: origem.y + de.y / px },
    b: { x: origem.x + ate.x / px, y: origem.y + ate.y / px },
    idade: 0,
    forca,
  };
}

/** Um quadro do sopro guardado: envelhece `dt` e enche `saida` (o `uSopro`). Devolve o que segue guardado (nulo: acabou). */
export function passoDoSoproDoBote(sopro: SoproDoBote | null, dt: number, saida: Float32Array): SoproDoBote | null {
  if (!sopro) {
    if (saida[5] !== 0) saida.fill(0);
    return null;
  }
  sopro.idade += Math.max(0, dt);
  dadosDoSopro(saida, sopro.a, sopro.b, sopro.idade, sopro.forca);
  return saida[5] > 0 ? sopro : null;
}

/** De um ponto à linha do bote: o vetor (para fora da linha) e o comprimento `r`. */
export interface ForaDaLinha { dx: number; dz: number; r: number }

const FORA: ForaDaLinha = { dx: 0, dz: 0, r: 0 };

/**
 * O ponto (x, z) contra a linha do sopro no bloco `o` de `d` (`[ax, az, bx,
 * bz, …]`). Devolve sempre o MESMO objeto (o campo das árvores pergunta por
 * célula): vale até a próxima chamada.
 */
export function foraDaLinha(d: ArrayLike<number>, o: number, x: number, z: number): Readonly<ForaDaLinha> {
  const abx = d[o + 2] - d[o];
  const abz = d[o + 3] - d[o + 1];
  const l2 = Math.max(abx * abx + abz * abz, 1e-4);
  const t = clamp01(((x - d[o]) * abx + (z - d[o + 1]) * abz) / l2);
  FORA.dx = x - (d[o] + abx * t);
  FORA.dz = z - (d[o + 1] + abz * t);
  FORA.r = Math.hypot(FORA.dx, FORA.dz);
  return FORA;
}

/**
 * O sopro do bloco `i` de `antes` continua no bloco `j` de `agora`? O mesmo
 * lugar (os 4 primeiros números), vivo e com a idade sem voltar.
 */
export function mesmoSopro(antes: ArrayLike<number>, i: number, agora: ArrayLike<number>, j: number): boolean {
  return agora[j + 5] > 0 && agora[j + 4] >= antes[i + 4] - 1e-6
    && Math.abs(agora[j] - antes[i]) < 1e-4 && Math.abs(agora[j + 1] - antes[i + 1]) < 1e-4
    && Math.abs(agora[j + 2] - antes[i + 2]) < 1e-4 && Math.abs(agora[j + 3] - antes[i + 3]) < 1e-4;
}

/**
 * O empurrão (vetor xz, adimensional: força × forma da onda) do sopro no
 * ponto (x, z) do mundo. Para fora da linha; zero sem sopro ou fora do alcance.
 */
export function soproEm(d: ArrayLike<number>, x: number, z: number): { x: number; z: number } {
  const idade = d[4];
  const forca = d[5];
  const alcance = d[6];
  if (!(forca > 0) || idade >= SOPRO_VIDA) return { x: 0, z: 0 };
  const { dx, dz, r } = foraDaLinha(d, 0, x, z);
  if (r > alcance || r < 1e-3) return { x: 0, z: 0 };
  const frente = frenteDoSopro(idade);
  const q = (r - frente) / SOPRO_CRISTA;
  const q2 = (r - frente + SOPRO_VOLTA_ATRAS) / SOPRO_CRISTA;
  const onda = Math.exp(-q * q) - SOPRO_VOLTA * Math.exp(-q2 * q2);
  const k = forca * onda * restoDoSopro(frente) * (1 - smoothstep(0.55 * alcance, alcance, r));
  return { x: (dx / r) * k, z: (dz / r) * k };
}

/**
 * B50d (TG2, operador 2026-12-18): a ALTURA DO VENTO. O sopro do pulo e do
 * bote nasce perto do chão (`SOPRO_ALTURA` u); não faz sentido inclinar tanto
 * a copa de uma árvore muito alta. Acima dessa altura a força cai
 * (`forcaDoSoproNaAltura`: `e^(−(h−H)/QUEDA)`, com um `RESTO` que nunca some)
 * e a dobra usa a ALTURA EFETIVA (`alturaDoSopro`, a integral da força: o
 * ponto alto anda pouco mais que o ponto em H). Abaixo de H nada muda (grama,
 * flora, arbusto, árvore baixa). O vento do clima (rajada, ventania, brisa)
 * não passa por aqui: balança a árvore alta como antes.
 */
export const SOPRO_ALTURA = 2;
export const SOPRO_ALTURA_QUEDA = 2;
export const SOPRO_ALTURA_RESTO = 0.1;

/**
 * B50d: a fração (0..1] da força do sopro a `h` u acima do chão. Espelho do GLSL de `glslForcaDoSoproNaAltura`.
 * @soTeste cópia em TS da conta do shader; `tests/glsl_vento.test.ts` a compara com ele.
 */
export function forcaDoSoproNaAltura(h: number): number {
  const a = (Number.isFinite(h) ? h : 0) - SOPRO_ALTURA;
  if (!(a > 0)) return 1;
  return SOPRO_ALTURA_RESTO + (1 - SOPRO_ALTURA_RESTO) * Math.exp(-a / SOPRO_ALTURA_QUEDA);
}

/**
 * B50d: a altura efetiva (u) do ponto a `h` u para a dobra do sopro (a integral
 * de `forcaDoSoproNaAltura`). Espelho do GLSL de `glslAlturaDoSopro`.
 */
export function alturaDoSopro(h: number): number {
  const hh = Math.max(0, Number.isFinite(h) ? h : 0);
  const a = hh - SOPRO_ALTURA;
  if (!(a > 0)) return hh;
  return SOPRO_ALTURA + SOPRO_ALTURA_RESTO * a
    + (1 - SOPRO_ALTURA_RESTO) * SOPRO_ALTURA_QUEDA * (1 - Math.exp(-a / SOPRO_ALTURA_QUEDA));
}

/**
 * B48 (operador, 2026-12-17, sobre a 0.1.122): a BATIDA na árvore. Correndo,
 * o esbarrão numa árvore não gera vento (nada de sopro, linhas ou folhas do
 * pulo): só aquela árvore balança, isolada, pela mesma mola do B41 (curva com
 * um tempinho e volta devagar). Fica fora do `uSopro` — a grama, a flora, o
 * pêndulo e o vento visível leem só o `uSopro` (`soproEm`) e não a veem; só o
 * campo das árvores (`sim/vento_arvores`: copa, tronco e frutos) a soma.
 *
 * `UNIFORME_BATIDA` = `BATIDA_VAGAS` pares de `vec4`: `(x, z, dx, dz)` — a base da
 * árvore (m, cena) e o rumo do empurrão (unitário, de quem bateu para a
 * árvore) — e `(idade s, força, 0, 0)`. Força 0: vaga livre. Quem lê só a soma
 * na própria árvore batida (`MESMA_ARVORE_M`): não há queda com a distância.
 */
export const BATIDA_VAGAS = 2;
/** Força da batida (como a do sopro: × `SOPRO_COPA` na copa). */
export const BATIDA_FORCA = 1.3;

/**
 * Até esta distância (m) entre as bases é a MESMA árvore. Duas árvores vizinhas
 * ficam a 0,3 m ou mais (o sorteio dentro da célula, `sim/mapa/vegetacao`).
 */
export const MESMA_ARVORE_M = 0.15;

export interface Batida { x: number; z: number; dx: number; dz: number; idade: number; forca: number }

/** As batidas de agora (`dadosDaBatida`), que o campo das árvores lê na CPU. */
export const UNIFORME_BATIDA = { value: new Float32Array(8 * BATIDA_VAGAS) };

/**
 * Uma batida nova na árvore em `arvore` (m, cena), vinda de `de`: entra numa
 * vaga livre ou na mais velha. A mesma árvore batida há pouco (< 0,6 s) não
 * recomeça a curva. Devolve a lista (a mesma, alterada).
 */
export function baterArvore(lista: Batida[], de: { x: number; z: number }, arvore: { x: number; z: number }, forca = BATIDA_FORCA): Batida[] {
  let dx = arvore.x - de.x;
  let dz = arvore.z - de.z;
  const l = Math.hypot(dx, dz);
  if (!(l > 1e-4) || !Number.isFinite(l)) {
    dx = 1;
    dz = 0;
  } else {
    dx /= l;
    dz /= l;
  }
  const mesma = lista.find((b) => Math.hypot(b.x - arvore.x, b.z - arvore.z) < MESMA_ARVORE_M);
  if (mesma && mesma.idade < 0.6) return lista;
  const nova: Batida = { x: arvore.x, z: arvore.z, dx, dz, idade: 0, forca };
  if (mesma) Object.assign(mesma, nova);
  else if (lista.length < BATIDA_VAGAS) lista.push(nova);
  else {
    let i = 0;
    for (let k = 1; k < lista.length; k++) if (lista[k].idade > lista[i].idade) i = k;
    lista[i] = nova;
  }
  return lista;
}

/** Um passo: as batidas envelhecem e as que assentaram saem. */
export function passoDasBatidas(lista: Batida[], dt: number): Batida[] {
  for (const b of lista) b.idade += Math.max(0, dt);
  for (let i = lista.length - 1; i >= 0; i--) if (!(lista[i].idade < SOPRO_VIDA_ARVORE)) lista.splice(i, 1);
  return lista;
}

/** Enche `saida` (os `vec4` de `UNIFORME_BATIDA`) com as batidas de agora. */
export function dadosDaBatida(saida: Float32Array, lista: readonly Batida[]): void {
  saida.fill(0);
  for (let i = 0; i < Math.min(lista.length, BATIDA_VAGAS); i++) {
    const b = lista[i];
    if (![b.x, b.z, b.dx, b.dz, b.idade, b.forca].every(Number.isFinite) || b.forca <= 0) continue;
    if (b.idade < 0 || b.idade >= SOPRO_VIDA_ARVORE) continue;
    saida.set([b.x, b.z, b.dx, b.dz, b.idade, b.forca], i * 8);
  }
}

/**
 * B50b: uma PARCELA do empurrão na árvore — o rumo × a força já com as
 * quedas (distância, idade), SEM a curva no tempo, e `tau` (s desde a
 * chegada). A curva (`curvaDoEmpurrao`) entra depois, uma para o tronco, uma
 * para as pontas e uma para as folhas, sobre a mesma geometria.
 */
export interface Parcela { x: number; z: number; tau: number }

/** As parcelas das batidas (`UNIFORME_BATIDA`) na árvore batida. */
export function parcelasDaBatida(d: ArrayLike<number>): Parcela[] {
  const out: Parcela[] = [];
  for (let i = 0; i < BATIDA_VAGAS; i++) {
    const o = i * 8;
    const idade = d[o + 4];
    const forca = d[o + 5];
    if (!(forca > 0) || !(idade > 0) || idade >= SOPRO_VIDA_ARVORE) continue;
    const k = forca * (1 - smoothstep(0.8 * SOPRO_VIDA_ARVORE, SOPRO_VIDA_ARVORE, idade));
    out.push({ x: d[o + 2] * k, z: d[o + 3] * k, tau: idade });
  }
  return out;
}

/** A parcela do sopro do bote (`uSopro`) no ponto; `null` sem sopro. */
export function parcelaDoSopro(d: ArrayLike<number>, x: number, z: number): Parcela | null {
  const idade = d[4];
  const forca = d[5];
  const alcance = d[6];
  if (!(forca > 0) || idade >= SOPRO_VIDA_ARVORE) return null;
  const { dx, dz, r } = foraDaLinha(d, 0, x, z);
  if (r > alcance || r < 1e-3) return null;
  const tau = idade - chegadaDoSopro(r);
  if (!(tau > 0)) return null;
  const k = forca * restoDoSopro(r) * (1 - smoothstep(0.55 * alcance, alcance, r))
    * (1 - smoothstep(0.8 * SOPRO_VIDA_ARVORE, SOPRO_VIDA_ARVORE, idade));
  return { x: (dx / r) * k, z: (dz / r) * k, tau };
}

/** O empurrão na copa (u do mundo): o do tronco e o das pontas (com as folhas), cada um com os tetos. */
export interface EmpurraoNaCopa { tronco: { x: number; z: number }; pontas: { x: number; z: number } }

/** B50b: as parcelas somadas pelas três curvas (tronco, pontas, folhas), com os tetos. */
export function empurraoDasParcelas(ps: readonly Parcela[]): EmpurraoNaCopa {
  let tx = 0, tz = 0, px = 0, pz = 0, fx = 0, fz = 0;
  for (const p of ps) {
    const t = curvaDoEmpurrao(p.tau, EMPURRAO_ARVORE, EMPURRAO_ARVORE.atraso);
    const q = curvaDoEmpurrao(p.tau, EMPURRAO_ARVORE, 0);
    const f = curvaDasFolhas(p.tau, EMPURRAO_ARVORE, EMPURRAO_FOLHAS);
    tx += p.x * t; tz += p.z * t;
    px += p.x * q; pz += p.z * q;
    fx += p.x * f; fz += p.z * f;
  }
  const fo = comTeto(fx * SOPRO_FOLHAS, fz * SOPRO_FOLHAS, SOPRO_FOLHAS_TETO);
  return {
    tronco: comTeto(tx * SOPRO_COPA, tz * SOPRO_COPA, SOPRO_COPA_TETO),
    pontas: comTeto(px * SOPRO_COPA + fo.x, pz * SOPRO_COPA + fo.z, SOPRO_COPA_TETO),
  };
}

function comTeto(px: number, pz: number, teto: number): { x: number; z: number } {
  const l = Math.hypot(px, pz);
  return l > teto ? { x: (px * teto) / l, z: (pz * teto) / l } : { x: px, z: pz };
}

const f4 = (n: number): string => n.toFixed(4);
/** B50b: os empurrões das duas molas (o das folhas sai na hora: só as pontas o têm). */
export const EMPURRAO_ARVORE = criarEmpurrao(SOPRO_ARVORE_PERIODO, SOPRO_ARVORE_AMORTECE, EMPURRAO_ATRASO_TRONCO);
export const EMPURRAO_FOLHAS = criarEmpurrao(SOPRO_FOLHAS_PERIODO, SOPRO_FOLHAS_AMORTECE, 0);
/**
 * B50d: as expressões GLSL de `alturaDoSopro(h)` e `forcaDoSoproNaAltura(h)`
 * sobre a variável `h` (inline: sem função nova, nada colide entre os blocos).
 */
export function glslAlturaDoSopro(h: string): string {
  const a = `max(${h} - ${f4(SOPRO_ALTURA)}, 0.0)`;
  return `(min(max(${h}, 0.0), ${f4(SOPRO_ALTURA)}) + ${f4(SOPRO_ALTURA_RESTO)} * ${a}`
    + ` + ${f4((1 - SOPRO_ALTURA_RESTO) * SOPRO_ALTURA_QUEDA)} * (1.0 - exp(-${a} / ${f4(SOPRO_ALTURA_QUEDA)})))`;
}
export function glslForcaDoSoproNaAltura(h: string): string {
  return `(${f4(SOPRO_ALTURA_RESTO)} + ${f4(1 - SOPRO_ALTURA_RESTO)} * exp(-max(${h} - ${f4(SOPRO_ALTURA)}, 0.0) / ${f4(SOPRO_ALTURA_QUEDA)}))`;
}

/**
 * O uniforme do sopro em GLSL, dentro do `GLSL_VENTO_PORTE`: as cortinas do
 * salgueiro o leem (`sim/pendulo`, `pendSopro`).
 */
export const GLSL_SOPRO = `uniform vec4 uSopro[2];
`;
