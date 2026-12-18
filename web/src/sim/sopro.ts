/**
 * SOPRO DO BOTE (B38, operador 2026-12-17) — LÓGICA PURA.
 *
 * Com a habilidade VENTO, o bote solta uma rajada LOCAL visível: uma onda que
 * sai da linha do bote (da decolagem ao pouso) e corre para fora, dobrando a
 * grama e balançando arbustos e copas por perto, e some em ~1,6 s.
 *
 * Por que precisa disto: as fontes do bote (`Vento.adicionarFonte`) só entram
 * no campo da CPU (`Vento.vetor`: fogo, partículas); os materiais da grama, da
 * flora e das copas leem só as bandas, as brisas e a força de fundo
 * (`sim/vento_porte`). Por isso o bote "a 2,2" nunca mexeu nada na tela.
 *
 * O desenho lê DOIS `vec4` (`uSopro`), que o `main` enche a cada quadro:
 * `[0] = (ax, az, bx, bz)` — a linha do bote (m, coordenadas da cena) e
 * `[1] = (idade s, força, alcance m, 0)` — força 0: sem sopro. O empurrão
 * num ponto é RADIAL a partir da linha (para fora dela), na crista da onda
 * (que anda a `SOPRO_VELOCIDADE`) com um pequeno retorno atrás (o balanço de
 * volta), caindo com a idade e com a distância. O shader repete a conta de
 * `soproEm` com os mesmos números (`GLSL_SOPRO`, dentro do `GLSL_VENTO_PORTE`).
 * Custo: dois uniformes e, fora do alcance ou sem sopro, um teste por vértice.
 */

/** Velocidade (m/s) da crista da onda, a partir da linha do bote. */
export const SOPRO_VELOCIDADE = 3.2;
/** Meia largura (m) da crista. */
export const SOPRO_CRISTA = 0.9;
/** Vida (s) do sopro: some de vez aqui (começa a sumir em 35% dela). */
export const SOPRO_VIDA = 1.7;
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
 * tronco respondem como mola amortecida à crista que passa — período (s),
 * amortecimento e entrada (s, a curva começa parada): o pico vem ~0,5 s
 * depois da crista, volta devagar com um balanço pequeno do outro lado
 * (~20 %) e assenta em ~3 s.
 */
export const SOPRO_ARVORE_PERIODO = 2.4;
export const SOPRO_ARVORE_AMORTECE = 0.45;
export const SOPRO_ARVORE_ENTRADA = 0.45;
/** As folhas: mais rápidas (pico em ~0,25 s: reagem antes) e um pouco mais soltas que a copa. */
export const SOPRO_FOLHAS_PERIODO = 1.1;
export const SOPRO_FOLHAS_AMORTECE = 0.35;
export const SOPRO_FOLHAS_ENTRADA = 0.25;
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

export interface Mola { a: number; wd: number; entrada: number; pico: number }

/**
 * B50b (operador, 2026-12-17, sobre a 0.1.143): "o efeito de vento empurra a
 * árvore de repente, mas ela volta em velocidade normal; faça ela ser
 * empurrada na mesma velocidade e ritmo que ela retorna hoje. E faça as
 * folhas reagirem antes do tronco".
 *
 * Onde estava o degrau: a mola do B41 (`respostaDaMola`) é um seno amortecido
 * — sobe ao pico em ~0,47 s (a da árvore) e ~0,23 s (a das folhas), mas a
 * volta do pico ao zero leva ~0,87 s e ~0,36 s, com o balanço do outro lado
 * depois. A subida era ~2× mais rápida que a volta.
 *
 * O EMPURRÃO agora: a subida é meia onda (`½ − ½·cos`, sai e chega parada)
 * com a duração da VOLTA de hoje (`volta`: do pico ao primeiro zero da
 * mola); do pico em diante é a mola de hoje, igual. O tronco começa depois
 * (`atraso`) e sobe na duração da volta; as pontas da copa começam na hora e
 * chegam ao pico junto com ele (sobem um pouco mais devagar, nunca mais
 * rápido): no vértice, o peso das pontas (`pontaDaDobra`) mistura as duas.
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
  const k = Math.min(1, Math.max(0, Number.isFinite(u) ? u : 0));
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

/** A mola (período, amortecimento, entrada) com o pico medido, para a curva ir a 1. */
function criarMola(periodo: number, amortece: number, entrada: number): Mola {
  const w0 = (2 * Math.PI) / periodo;
  const a = amortece * w0;
  const wd = w0 * Math.sqrt(1 - amortece * amortece);
  let pico = 0;
  for (let t = 0; t < periodo; t += periodo / 2000) pico = Math.max(pico, liso(0, entrada, t) * Math.exp(-a * t) * Math.sin(wd * t));
  return { a, wd, entrada, pico };
}

/** A resposta (pico 1) da mola `tau` s depois da crista: começa parada, sobe, volta e assenta. */
export function respostaDaMola(tau: number, periodo: number, amortece: number, entrada: number): number {
  if (!(tau > 0)) return 0;
  const m = criarMola(periodo, amortece, entrada);
  // (só para os testes: o jogo usa as molas já medidas, `soproElasticoEm`)
  return (liso(0, entrada, tau) * Math.exp(-m.a * tau) * Math.sin(m.wd * tau)) / m.pico;
}

const liso = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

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

/**
 * O empurrão (vetor xz, adimensional: força × forma da onda) do sopro no
 * ponto (x, z) do mundo. Para fora da linha; zero sem sopro ou fora do alcance.
 */
export function soproEm(d: ArrayLike<number>, x: number, z: number): { x: number; z: number } {
  const idade = d[4];
  const forca = d[5];
  const alcance = d[6];
  if (!(forca > 0) || idade >= SOPRO_VIDA) return { x: 0, z: 0 };
  const abx = d[2] - d[0];
  const abz = d[3] - d[1];
  const l2 = Math.max(abx * abx + abz * abz, 1e-4);
  const t = Math.min(1, Math.max(0, ((x - d[0]) * abx + (z - d[1]) * abz) / l2));
  const dx = x - (d[0] + abx * t);
  const dz = z - (d[1] + abz * t);
  const r = Math.hypot(dx, dz);
  if (r > alcance || r < 1e-3) return { x: 0, z: 0 };
  const frente = idade * SOPRO_VELOCIDADE;
  const q = (r - frente) / SOPRO_CRISTA;
  const q2 = (r - frente + SOPRO_VOLTA_ATRAS) / SOPRO_CRISTA;
  const onda = Math.exp(-q * q) - SOPRO_VOLTA * Math.exp(-q2 * q2);
  const k = forca * onda * (1 - liso(0.35 * SOPRO_VIDA, SOPRO_VIDA, idade)) * (1 - liso(0.55 * alcance, alcance, r));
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

/** B50d: a fração (0..1] da força do sopro a `h` u acima do chão. */
export function forcaDoSoproNaAltura(h: number): number {
  const a = (Number.isFinite(h) ? h : 0) - SOPRO_ALTURA;
  if (!(a > 0)) return 1;
  return SOPRO_ALTURA_RESTO + (1 - SOPRO_ALTURA_RESTO) * Math.exp(-a / SOPRO_ALTURA_QUEDA);
}

/** B50d: a altura efetiva (u) do ponto a `h` u para a dobra do sopro (a integral de `forcaDoSoproNaAltura`). */
export function alturaDoSopro(h: number): number {
  const hh = Math.max(0, Number.isFinite(h) ? h : 0);
  const a = hh - SOPRO_ALTURA;
  if (!(a > 0)) return hh;
  return SOPRO_ALTURA + SOPRO_ALTURA_RESTO * a
    + (1 - SOPRO_ALTURA_RESTO) * SOPRO_ALTURA_QUEDA * (1 - Math.exp(-a / SOPRO_ALTURA_QUEDA));
}

/** O deslocamento (m) da ponta de uma planta de `altura` m pelo sopro (com o teto; B50d: pela altura efetiva). */
export function soproNaPonta(d: ArrayLike<number>, x: number, z: number, altura: number): { x: number; z: number } {
  const s = soproEm(d, x, z);
  const h = Math.max(alturaDoSopro(altura), 0.05);
  let px = s.x * SOPRO_PONTA * h;
  let pz = s.z * SOPRO_PONTA * h;
  const l = Math.hypot(px, pz);
  const teto = SOPRO_PONTA_TETO * h;
  if (l > teto) {
    px *= teto / l;
    pz *= teto / l;
  }
  return { x: px, z: pz };
}

/**
 * B48 (operador, 2026-12-17, sobre a 0.1.122): a BATIDA na árvore. Correndo,
 * o esbarrão numa árvore não gera vento (nada de sopro, linhas ou folhas do
 * pulo): só aquela árvore balança, isolada, pela mesma mola do B41 (curva com
 * um tempinho e volta devagar). Fica fora do `uSopro` — a grama, a flora, o
 * pêndulo e o vento visível leem só o `uSopro` (`soproEm`) e não a veem; só a
 * copa, o tronco e os frutos (`soproCopa`) a somam.
 *
 * `uBatida` = `BATIDA_VAGAS` pares de `vec4`: `(x, z, dx, dz)` — a base da
 * árvore (m, cena) e o rumo do empurrão (unitário, de quem bateu para a
 * árvore) — e `(idade s, força, raio m, 0)`. Força 0: vaga livre.
 */
export const BATIDA_VAGAS = 2;
/** Força da batida (como a do sopro: × `SOPRO_COPA` na copa). */
export const BATIDA_FORCA = 1.3;
/** Raio (m) em volta da base: só a árvore batida (cai a partir da metade). */
export const BATIDA_RAIO = 0.9;

export interface Batida { x: number; z: number; dx: number; dz: number; idade: number; forca: number }

/** O uniforme da batida (as copas, os troncos e os frutos o ligam em `ligarVentoCopa`). */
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
  const mesma = lista.find((b) => Math.hypot(b.x - arvore.x, b.z - arvore.z) < 0.3);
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

/** Enche `saida` (os `vec4` de `uBatida`) com as batidas de agora. */
export function dadosDaBatida(saida: Float32Array, lista: readonly Batida[]): void {
  saida.fill(0);
  for (let i = 0; i < Math.min(lista.length, BATIDA_VAGAS); i++) {
    const b = lista[i];
    if (![b.x, b.z, b.dx, b.dz, b.idade, b.forca].every(Number.isFinite) || b.forca <= 0) continue;
    if (b.idade < 0 || b.idade >= SOPRO_VIDA_ARVORE) continue;
    saida.set([b.x, b.z, b.dx, b.dz, b.idade, b.forca, BATIDA_RAIO, 0], i * 8);
  }
}

/**
 * B50b: uma PARCELA do empurrão na árvore — o rumo × a força já com as
 * quedas (distância, idade), SEM a curva no tempo, e `tau` (s desde a
 * chegada). A curva (`curvaDoEmpurrao`) entra depois, uma para o tronco, uma
 * para as pontas e uma para as folhas, sobre a mesma geometria.
 */
export interface Parcela { x: number; z: number; tau: number }

/** As parcelas da batida (`uBatida`) no ponto, como o shader (`batidaParcela`). */
export function parcelasDaBatida(d: ArrayLike<number>, x: number, z: number): Parcela[] {
  const out: Parcela[] = [];
  for (let i = 0; i < BATIDA_VAGAS; i++) {
    const o = i * 8;
    const idade = d[o + 4];
    const forca = d[o + 5];
    const raio = d[o + 6];
    if (!(forca > 0) || !(idade > 0) || idade >= SOPRO_VIDA_ARVORE) continue;
    const r = Math.hypot(x - d[o], z - d[o + 1]);
    if (!(r < raio)) continue;
    const k = forca * (1 - liso(0.5 * raio, raio, r)) * (1 - liso(0.8 * SOPRO_VIDA_ARVORE, SOPRO_VIDA_ARVORE, idade));
    out.push({ x: d[o + 2] * k, z: d[o + 3] * k, tau: idade });
  }
  return out;
}

/** A parcela do sopro do bote (`uSopro`) no ponto, como o shader (`soproParcela`); `null` sem sopro. */
export function parcelaDoSopro(d: ArrayLike<number>, x: number, z: number): Parcela | null {
  const idade = d[4];
  const forca = d[5];
  const alcance = d[6];
  if (!(forca > 0) || idade >= SOPRO_VIDA_ARVORE) return null;
  const abx = d[2] - d[0];
  const abz = d[3] - d[1];
  const l2 = Math.max(abx * abx + abz * abz, 1e-4);
  const t = Math.min(1, Math.max(0, ((x - d[0]) * abx + (z - d[1]) * abz) / l2));
  const dx = x - (d[0] + abx * t);
  const dz = z - (d[1] + abz * t);
  const r = Math.hypot(dx, dz);
  if (r > alcance || r < 1e-3) return null;
  const chegada = r / SOPRO_VELOCIDADE;
  const tau = idade - chegada;
  if (!(tau > 0)) return null;
  const k = forca * (1 - liso(0.35 * SOPRO_VIDA, SOPRO_VIDA, chegada)) * (1 - liso(0.55 * alcance, alcance, r))
    * (1 - liso(0.8 * SOPRO_VIDA_ARVORE, SOPRO_VIDA_ARVORE, idade));
  return { x: (dx / r) * k, z: (dz / r) * k, tau };
}

/** O empurrão na copa (u do mundo): o do tronco e o das pontas (com as folhas), cada um com os tetos. */
export interface EmpurraoNaCopa { tronco: { x: number; z: number }; pontas: { x: number; z: number } }

/** B50b: as parcelas somadas pelas três curvas (tronco, pontas, folhas), como o shader (`soproCopa`). */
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

/** O sopro e a batida juntos na copa, como o shader (`soproCopa`). */
export function empurraoNaCopa(sopro: ArrayLike<number>, batida: ArrayLike<number> | null, x: number, z: number): EmpurraoNaCopa {
  const ps = batida ? parcelasDaBatida(batida, x, z) : [];
  const s = parcelaDoSopro(sopro, x, z);
  if (s) ps.push(s);
  return empurraoDasParcelas(ps);
}

const misturar = (e: EmpurraoNaCopa, ponta: number): { x: number; z: number } => {
  const k = Math.min(1, Math.max(0, Number.isFinite(ponta) ? ponta : 0));
  return { x: e.tronco.x + (e.pontas.x - e.tronco.x) * k, z: e.tronco.z + (e.pontas.z - e.tronco.z) * k };
};

/**
 * A batida na copa (u do mundo), no ponto de peso `ponta` (0: o tronco, 1:
 * as pontas da copa, com as folhas; `pontaDaDobra`). B50b: sobe no ritmo da
 * volta, as pontas antes do tronco.
 */
export function batidaNaCopa(d: ArrayLike<number>, x: number, z: number, ponta = 0): { x: number; z: number } {
  return misturar(empurraoDasParcelas(parcelasDaBatida(d, x, z)), ponta);
}

const f4 = (n: number): string => n.toFixed(4);
/** B41: a mola das folhas (as flores do R11 ainda a usam), com o pico para normalizar a 1. */
export const MOLA_FOLHAS = criarMola(SOPRO_FOLHAS_PERIODO, SOPRO_FOLHAS_AMORTECE, SOPRO_FOLHAS_ENTRADA);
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
const glslEmp = (e: Empurrao, inicio: string): string =>
  `${inicio}, ${f4(e.atraso + e.volta)}, ${f4(e.a)}, ${f4(e.wd)}, ${f4(e.tpk)}, ${f4(e.norma)}`;

/**
 * O mesmo em GLSL: `soproEm(p)`, `soproPonta(p, altura)` (m, com o teto) e
 * `soproCopa(p)` (u do mundo, com o teto). Vai dentro do `GLSL_VENTO_PORTE`.
 */
export const GLSL_SOPRO = `uniform vec4 uSopro[2];
vec2 soproEm(vec2 p) {
  vec4 s1 = uSopro[1];
  if (s1.y <= 0.0 || s1.x >= ${f4(SOPRO_VIDA)}) return vec2(0.0);
  vec2 sa = uSopro[0].xy;
  vec2 sab = uSopro[0].zw - sa;
  float st = clamp(dot(p - sa, sab) / max(dot(sab, sab), 1e-4), 0.0, 1.0);
  vec2 sd = p - (sa + sab * st);
  float sr = length(sd);
  if (sr > s1.z || sr < 1e-3) return vec2(0.0);
  float sf = s1.x * ${f4(SOPRO_VELOCIDADE)};
  float sq = (sr - sf) / ${f4(SOPRO_CRISTA)};
  float sq2 = (sr - sf + ${f4(SOPRO_VOLTA_ATRAS)}) / ${f4(SOPRO_CRISTA)};
  float sOnda = exp(-sq * sq) - ${f4(SOPRO_VOLTA)} * exp(-sq2 * sq2);
  float sk = s1.y * sOnda * (1.0 - smoothstep(${f4(0.35 * SOPRO_VIDA)}, ${f4(SOPRO_VIDA)}, s1.x))
    * (1.0 - smoothstep(0.55 * s1.z, s1.z, sr));
  return sd / sr * sk;
}
vec2 soproPonta(vec2 p, float altura) {
  float sh = max(${glslAlturaDoSopro('altura')}, 0.05);
  vec2 s = soproEm(p) * (${f4(SOPRO_PONTA)} * sh);
  float sl = length(s);
  float steto = ${f4(SOPRO_PONTA_TETO)} * sh;
  return sl > steto ? s * (steto / sl) : s;
}
vec2 soproElastico(vec2 p, float ma, float mwd, float mon, float mpico) {
  vec4 s1 = uSopro[1];
  if (s1.y <= 0.0 || s1.x >= ${f4(SOPRO_VIDA_ARVORE)}) return vec2(0.0);
  vec2 sa = uSopro[0].xy;
  vec2 sab = uSopro[0].zw - sa;
  float st = clamp(dot(p - sa, sab) / max(dot(sab, sab), 1e-4), 0.0, 1.0);
  vec2 sd = p - (sa + sab * st);
  float sr = length(sd);
  if (sr > s1.z || sr < 1e-3) return vec2(0.0);
  float tau = s1.x - sr / ${f4(SOPRO_VELOCIDADE)};
  if (tau <= 0.0) return vec2(0.0);
  float mola = smoothstep(0.0, mon, tau) * exp(-ma * tau) * sin(mwd * tau) / mpico;
  float chegada = sr / ${f4(SOPRO_VELOCIDADE)};
  float sk = s1.y * mola * (1.0 - smoothstep(${f4(0.35 * SOPRO_VIDA)}, ${f4(SOPRO_VIDA)}, chegada))
    * (1.0 - smoothstep(0.55 * s1.z, s1.z, sr))
    * (1.0 - smoothstep(${f4(0.8 * SOPRO_VIDA_ARVORE)}, ${f4(SOPRO_VIDA_ARVORE)}, s1.x));
  return sd / sr * sk;
}
uniform vec4 uBatida[${2 * BATIDA_VAGAS}];
// B50b: a parcela (rumo × força com as quedas; z = tau, < 0: nada) e a curva do empurrão.
vec3 batidaParcela(vec2 p, vec4 a, vec4 b) {
  if (b.y <= 0.0 || b.x <= 0.0 || b.x >= ${f4(SOPRO_VIDA_ARVORE)}) return vec3(0.0, 0.0, -1.0);
  float br = length(p - a.xy);
  if (br >= b.z) return vec3(0.0, 0.0, -1.0);
  return vec3(a.zw * (b.y * (1.0 - smoothstep(0.5 * b.z, b.z, br))
    * (1.0 - smoothstep(${f4(0.8 * SOPRO_VIDA_ARVORE)}, ${f4(SOPRO_VIDA_ARVORE)}, b.x))), b.x);
}
vec3 soproParcela(vec2 p) {
  vec4 s1 = uSopro[1];
  if (s1.y <= 0.0 || s1.x >= ${f4(SOPRO_VIDA_ARVORE)}) return vec3(0.0, 0.0, -1.0);
  vec2 sa = uSopro[0].xy;
  vec2 sab = uSopro[0].zw - sa;
  float st = clamp(dot(p - sa, sab) / max(dot(sab, sab), 1e-4), 0.0, 1.0);
  vec2 sd = p - (sa + sab * st);
  float sr = length(sd);
  if (sr > s1.z || sr < 1e-3) return vec3(0.0, 0.0, -1.0);
  float chegada = sr / ${f4(SOPRO_VELOCIDADE)};
  float tau = s1.x - chegada;
  if (tau <= 0.0) return vec3(0.0, 0.0, -1.0);
  float sk = s1.y * (1.0 - smoothstep(${f4(0.35 * SOPRO_VIDA)}, ${f4(SOPRO_VIDA)}, chegada))
    * (1.0 - smoothstep(0.55 * s1.z, s1.z, sr))
    * (1.0 - smoothstep(${f4(0.8 * SOPRO_VIDA_ARVORE)}, ${f4(SOPRO_VIDA_ARVORE)}, s1.x));
  return vec3(sd / sr * sk, tau);
}
float empurrao(float t, float ini, float tp, float ea, float ewd, float etpk, float enorma) {
  if (t <= ini) return 0.0;
  if (t < tp) return 0.5 - 0.5 * cos(3.14159265 * (t - ini) / (tp - ini));
  float u = etpk + t - tp;
  return exp(-ea * u) * sin(ewd * u) / enorma;
}
// B50d: as folhas sobem adiantadas até o pico do tronco e voltam pela mola delas (curvaDasFolhas).
float folhasEmp(float t) {
  if (t <= 0.0) return 0.0;
  float tp = ${f4(EMPURRAO_ARVORE.atraso + EMPURRAO_ARVORE.volta)};
  if (t < tp) { float r = 1.0 - t / tp; return 1.0 - r * r * r * (1.0 + 3.0 * (t / tp)); }
  float u = ${f4(EMPURRAO_FOLHAS.tpk)} + t - tp;
  return exp(-${f4(EMPURRAO_FOLHAS.a)} * u) * sin(${f4(EMPURRAO_FOLHAS.wd)} * u) / ${f4(EMPURRAO_FOLHAS.norma)};
}
vec2 comTeto(vec2 v, float teto) {
  float l = length(v);
  return l > teto ? v * (teto / l) : v;
}
void somaParcela(vec3 q, inout vec2 tr, inout vec2 po, inout vec2 fo) {
  if (q.z <= 0.0) return;
  tr += q.xy * empurrao(q.z, ${glslEmp(EMPURRAO_ARVORE, f4(EMPURRAO_ARVORE.atraso))});
  po += q.xy * empurrao(q.z, ${glslEmp(EMPURRAO_ARVORE, '0.0')});
  fo += q.xy * folhasEmp(q.z);
}
// xy: o empurrão do tronco; zw: o das pontas da copa (com as folhas). u do mundo, com os tetos.
vec4 soproCopa(vec2 p) {
  vec2 tr = vec2(0.0);
  vec2 po = vec2(0.0);
  vec2 fo = vec2(0.0);
  somaParcela(soproParcela(p), tr, po, fo);
  somaParcela(batidaParcela(p, uBatida[0], uBatida[1]), tr, po, fo);
  somaParcela(batidaParcela(p, uBatida[2], uBatida[3]), tr, po, fo);
  vec2 f = comTeto(fo * ${f4(SOPRO_FOLHAS)}, ${f4(SOPRO_FOLHAS_TETO)});
  return vec4(comTeto(tr * ${f4(SOPRO_COPA)}, ${f4(SOPRO_COPA_TETO)}), comTeto(po * ${f4(SOPRO_COPA)} + f, ${f4(SOPRO_COPA_TETO)}));
}
`;

/**
 * B41: o empurrão ELÁSTICO (vetor xz, força × mola, adimensional) no ponto:
 * para fora da linha do bote, com a mola (`respostaDaMola`) contando da
 * chegada da crista ao ponto — sem salto: sobe, volta devagar e assenta. A
 * força cai com a distância e com a idade da crista na chegada (as mesmas do
 * B38) e tudo some em `SOPRO_VIDA_ARVORE`.
 */
export function soproElasticoEm(
  d: ArrayLike<number>, x: number, z: number, m: Mola,
): { x: number; z: number } {
  const idade = d[4];
  const forca = d[5];
  const alcance = d[6];
  if (!(forca > 0) || idade >= SOPRO_VIDA_ARVORE) return { x: 0, z: 0 };
  const abx = d[2] - d[0];
  const abz = d[3] - d[1];
  const l2 = Math.max(abx * abx + abz * abz, 1e-4);
  const t = Math.min(1, Math.max(0, ((x - d[0]) * abx + (z - d[1]) * abz) / l2));
  const dx = x - (d[0] + abx * t);
  const dz = z - (d[1] + abz * t);
  const r = Math.hypot(dx, dz);
  if (r > alcance || r < 1e-3) return { x: 0, z: 0 };
  const chegada = r / SOPRO_VELOCIDADE;
  const tau = idade - chegada;
  const mola = tau > 0 ? (liso(0, m.entrada, tau) * Math.exp(-m.a * tau) * Math.sin(m.wd * tau)) / m.pico : 0;
  const k = forca * mola * (1 - liso(0.35 * SOPRO_VIDA, SOPRO_VIDA, chegada)) * (1 - liso(0.55 * alcance, alcance, r))
    * (1 - liso(0.8 * SOPRO_VIDA_ARVORE, SOPRO_VIDA_ARVORE, idade));
  return { x: (dx / r) * k, z: (dz / r) * k };
}

function comTeto(px: number, pz: number, teto: number): { x: number; z: number } {
  const l = Math.hypot(px, pz);
  return l > teto ? { x: (px * teto) / l, z: (pz * teto) / l } : { x: px, z: pz };
}

/**
 * A parte rápida das folhas (u do mundo): o empurrão da mola das folhas
 * (B50b: sobe em meia onda na duração da volta dela, ~0,36 s). Só as pontas
 * da copa a têm (`soproNaCopa` com `ponta` 1).
 */
export function soproNasFolhas(d: ArrayLike<number>, x: number, z: number): { x: number; z: number } {
  const p = parcelaDoSopro(d, x, z);
  if (!p) return { x: 0, z: 0 };
  const f = curvaDasFolhas(p.tau, EMPURRAO_ARVORE, EMPURRAO_FOLHAS);
  return comTeto(p.x * f * SOPRO_FOLHAS, p.z * f * SOPRO_FOLHAS, SOPRO_FOLHAS_TETO);
}

/**
 * O sopro na copa (u do mundo), como o shader (`soproCopa`), no ponto de
 * peso `ponta` (`pontaDaDobra`: 0 o tronco, 1 as pontas da copa). B41: a
 * mola lenta da árvore e, nas pontas, a rápida das folhas. B50b: a subida
 * no ritmo da volta, as pontas saindo antes do tronco e chegando ao pico
 * junto; do pico em diante, a volta de hoje.
 */
export function soproNaCopa(d: ArrayLike<number>, x: number, z: number, ponta = 0): { x: number; z: number } {
  const p = parcelaDoSopro(d, x, z);
  return misturar(empurraoDasParcelas(p ? [p] : []), ponta);
}
