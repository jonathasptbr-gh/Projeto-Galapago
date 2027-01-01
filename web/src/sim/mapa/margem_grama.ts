/**
 * A MARGEM DA GRAMA: o que a água e a beira fazem com o fio (some, deita, cresce, gasta), numa grade lida só onde se pergunta.
 * Quem quer a distância à água, a praia ou o trilho do bebedouro pergunta aqui, e não refaz a conta.
 * Puro: sem `three`, DOM ou `Math.random`; roda no Worker.
 */
import { deUmaVez, type AosPoucos } from '../aos_poucos';
import { AVANCO_MAX, ONDA_AMP, beiraAnda, inclinacaoEm, microRelevoEm, receitaDaBeira } from '../beira_viva';
import { CRESCE_MAX } from './grama_alta';
import { fendaDaLaje, LARGURA_BANCO, ondaAltaEm, rochaDaLaje } from './hidrografia';
import { meioDaPraia } from './praia';
import { aguaComBordaEm, aguaPodeTocarArea, alturaProcedural, baseJogo, margemVivaDoRelevo } from './relevo';
import { ruidoValor, smoothstep } from './ruido';

/**
 * Margem viva (A8b): onde a grama começa a encolher e onde fica inteira, em
 * unidades de distância REAL à linha d'água (o contorno analítico de
 * `aguaComBordaEm`). O ruído largo desencontra a faixa (lama em manchas).
 */
const GRAMA_BEIRA: readonly [number, number] = [0.3, 1.8];
const S_GRAMA_BEIRA = 71023;
/**
 * Gramado até a água (R1): a grama fica inteira até `GRAMADO_BEIRA` u da
 * linha d'água e encolhe pouco até ela. Desde o chão da beira (2026-12-13)
 * nenhum fio entra na água: num fio d'água de ~1,2 u os fios até 0,45 u
 * dentro cobriam ~3/4 do canal (lia como tufos plantados no rio).
 */
const GRAMADO_BEIRA = 0.4;
/**
 * Chão da beira: abaixo desta distância interpolada à água vale a distância
 * EXATA (`aguaComBordaEm`) — a amostra de 1 u achata o fio d'água estreito e
 * dava distância positiva (terra) dentro dele. E a grama só nasce a partir
 * de `BEIRA_SECA` u da linha d'água.
 */
const PERTO_EXATO = 0.8;
const BEIRA_SECA = 0.03;
/** Passo (u) da grade fina e preguiçosa da distância exata rente à água. */
const PASSO_FINO = 0.5;
/**
 * N1 (revisão de naturalidade): a beira comum é vegetada até a água. A grama
 * fica inteira acima de `GRAMA_ALTA` u sobre a água e encurta até
 * `GRAMA_RENTE` do tamanho na linha d'água (a faixa em que o nível oscila);
 * só onde há lama com causa ela recua pela distância, como antes.
 */
const GRAMA_ALTA = 0.14;
const GRAMA_RENTE = 0.55;

/**
 * CB2 (operador, 2026-12-13: "a grama fica gradualmente maior conforme se
 * aproxima do rio"; o tapete baixo da CB leu como grama rasa): a altura da
 * grama cresce de ×1 a `CRESCE_LONGE` u da linha d'água até ×`CRESCE_MAX` a
 * `CRESCE_PERTO` u dela (rente à água a orla da N1 ainda a encurta um pouco).
 */
export const CRESCE_PERTO = 0.5;
export const CRESCE_LONGE = 3.2;
/**
 * CB3 (operador, 2026-12-14; refina a descida da CB2): a mancha de lama SEM
 * causa hídrica (`MargemViva.causaHidrica` < `BEBEDOURO_CAUSA` no trecho
 * do meio dela) é um bebedouro — onde os animais descem para beber — e ganha um
 * trilho de grama baixa e gasta (×`TRILHO_ALTURA`, fios ralos) da lama até
 * `TRILHO_ALCANCE` u da água, já no campo, no lugar da grama alta da margem.
 * A lama com causa (curva, água lenta, cascalho, várzea, banhado) não tem.
 */
const TRILHO_ALTURA = 0.42;
const TRILHO_ALCANCE = 4.6;
/** Desta distância (u) à água em diante a beira não muda a grama: nem trilho, nem gasto, nem altura. */
export const LONGE_DA_BEIRA = TRILHO_ALCANCE + 0.8;
const BEBEDOURO_CAUSA = 0.5;
/** CB3: meia extensão (u) do trecho da beira, em volta do meio da mancha, que tem de estar sem causa. */
const BEBEDOURO_TRECHO = 2;
const S_TRILHO = 71089;
/** Lama com causa na beira (`margemVivaDoRelevo.lama`) que conta como mancha. */
const DESCIDA_LAMA = 0.45;
/** Até onde (u, de cada lado) procura o fim da mancha ao longo da beira. */
const DESCIDA_VARRE = 6;
/** Meia largura (u) do trilho inteiro e a borda em que ele some (~1,2–1,8 u de largura). */
const DESCIDA_MEIA = 0.4;
const DESCIDA_BORDA = 0.5;

/** A orla da grama no banco de cascalho: quanto (u) ela começa antes do fim da praia (`meioDaPraia`), a faixa em que sobe e o ruído da borda. */
const BANCO_GRAMA_ANTES = 0.55;
const BANCO_GRAMA_FAIXA = 0.8;
const BANCO_GRAMA_RUIDO = 0.3;
/**
 * B22: na entrada do cascalho para o campo, a grama baixa do trilho do
 * bebedouro (CB3): rente ao fim do banco ×`TRILHO_ALTURA` (no lugar da
 * grama alta da margem) e crescendo até ×1 a `ENTRADA_ALCANCE` u dele, um
 * pouco rala (metade do gasto do trilho). Só onde o banco é largo
 * (cascalho de `ENTRADA_CASCALHO`): na ponta do banco a beira comum volta.
 */
const ENTRADA_ALCANCE = 2.6;
const ENTRADA_CASCALHO: readonly [number, number] = [0.3, 0.7];
const ENTRADA_GASTO = 0.5;
/**
 * B26 (lote L11): na rocha da laje (`rochaDaLaje`) a grama não nasce, só
 * nas fendas (`fendaDaLaje`): ali a orla fica em `FENDA_GRAMA` (rala, perto
 * do limiar) e a altura em ×`FENDA_ALTURA` — musgo e capim baixo, não a
 * grama alta da margem.
 */
const FENDA_GRAMA = 0.62;
/** Até onde (u da água) a grade de 1 u lê a receita da margem. */
const AMOSTRA_RECEITA = 5;
const FENDA_ALTURA = 0.5;

/** O alcance (u) do maior cartão da grama a partir do pé dele. */
const UM_CARTAO = 0.8;

/** A esta distância (u) da linha d'água o pé de um fio solto está seco. */
const SOLTA_SECA = 0.06;

/** Quanto (u) a grade pode errar a onda: mais perto da crista que isto, o fio solto pergunta a exata (~90 µs). */
const ERRO_DA_GRADE = 0.2;

/** A rampa suave 0..1, aparada fora da faixa. */
const suave = (t: number): number => smoothstep(0, 1, t);

type Ponto = (x: number, z: number) => number;

/** A grama pela água na área: tamanho e quanto o fio deita (R1). */
export interface MargemDaGrama {
  /** Fator 0..1 da grama (0 na água, 1 longe dela). */
  perto: (x: number, z: number) => number;
  /** A grama pode acabar a um cartão do ponto? */
  acabaPerto: (x: number, z: number) => boolean;
  /** O ponto está em terra, fora do alcance da onda? */
  seco: (x: number, z: number) => boolean;
  /** Um fio solto da borda pode nascer no ponto? Em terra, fora da rocha da laje e do cascalho. */
  solta: (x: number, z: number) => boolean;
  /** 0..1: quanto o fio deita — no gramado, rente à linha d'água (só em terra). */
  deitar: (x: number, z: number) => number;
  /**
   * CB2: fator da ALTURA da grama (1 longe da água, até `CRESCE_MAX` perto
   * dela; `TRILHO_ALTURA` no trilho do bebedouro).
   */
  crescer: (x: number, z: number) => number;
  /** CB3: 0..1, o trilho de grama gasta do bebedouro (1 no miolo dele). */
  trilho: (x: number, z: number) => number;
  /**
   * 0..1, quanto a grama é gasta (fios ralos, sem flor): o trilho do
   * bebedouro e, pela metade, a entrada do banco de cascalho (B22).
   */
  gastar: (x: number, z: number) => number;
}

/**
 * A grama pela distância à água na área (`undefined` sem água perto): o
 * contorno e a receita do gramado (R1) são amostrados numa grade de 1 u e
 * interpolados.
 */
export function margemDaGramaNaArea(
  x0: number,
  z0: number,
  largura: number,
  altura: number,
  semente: number,
): MargemDaGrama | undefined {
  return deUmaVez(margemDaGramaAosPoucos(x0, z0, largura, altura, semente));
}

export function* margemDaGramaAosPoucos(x0: number, z0: number, largura: number, altura: number, semente: number): AosPoucos<MargemDaGrama | undefined> {
  const grade = gradeDaMargem(x0, z0, largura, altura, semente);
  if (!grade) return undefined;
  yield* grade.lerTudo();
  return grade.temBeira() ? grade.margem : undefined;
}

/** Um campo da grade da margem ainda não criado (`alocar`). */
const SEM_CAMPO = new Float32Array(0);

/** O quanto um ponto da grade da margem já foi lido: a distância à água, a receita da margem, e a altura e a onda. */
const LIDO_DISTANCIA = 1, LIDO_RECEITA = 2, LIDO_TUDO = 3;

/** A grade de 1 u da margem na área e as contas sobre ela (`undefined` sem água que toque a área). */
export function gradeDaMargem(x0: number, z0: number, largura: number, altura: number, semente: number): {
  /** Cria os campos da receita e a grade fina; obrigatório antes de usar `margem` (`distancia` e `temBeira` não os usam). */
  alocar: () => void;
  /** Lê a grade inteira, no nível de `perto` (sem isto, cada conta lê os pontos que usa). */
  lerTudo: () => AosPoucos<void>;
  lidos: () => number;
  /** Algum ponto da grade está perto da beira? Sem nenhum, a grama da área é a de longe da água. */
  temBeira: () => boolean;
  /** A distância à água (u) interpolada. */
  distancia: (x: number, z: number) => number;
  margem: MargemDaGrama;
} | undefined {
  if (!aguaPodeTocarArea(x0, z0, largura, altura, semente)) return undefined;
  const nx = Math.ceil(largura) + 1;
  const nz = Math.ceil(altura) + 1;
  const dist = new Float32Array(nx * nz);
  // Os campos da receita nascem em `alocar`: a área consultada só longe da água guarda só a distância.
  let gram = SEM_CAMPO;
  let casc = SEM_CAMPO;
  // N1: altura do chão acima da água mais perto e lama com causa.
  let alto = SEM_CAMPO;
  let lama = SEM_CAMPO;
  let causa = SEM_CAMPO;
  let laje = SEM_CAMPO;
  // R7: a receita da beira viva (subida da crista = `ONDA_AMP` × fator,
  // inclinação, amplitude e grão do micro-relevo) para a linha da crista da
  // ondulação; o micro-relevo em si é exato no ponto.
  let rSobe = SEM_CAMPO;
  let rIncl = SEM_CAMPO;
  let rAmp = SEM_CAMPO;
  let rGrao = SEM_CAMPO;
  // Rente à água, a distância exata numa grade fina de `PASSO_FINO`, só nos
  // pontos pedidos (uma conta por ponto, não por instância: ~8× menos).
  const fx = Math.ceil(largura / PASSO_FINO) + 2;
  const fz = Math.ceil(altura / PASSO_FINO) + 2;
  let fino = SEM_CAMPO;
  const alocar = (): void => {
    if (gram !== SEM_CAMPO) return;
    const n = nx * nz;
    gram = new Float32Array(n);
    casc = new Float32Array(n);
    alto = new Float32Array(n).fill(1);
    lama = new Float32Array(n);
    causa = new Float32Array(n).fill(1);
    laje = new Float32Array(n);
    rSobe = new Float32Array(n);
    rIncl = new Float32Array(n).fill(1);
    rAmp = new Float32Array(n);
    rGrao = new Float32Array(n);
    fino = new Float32Array(fx * fz).fill(NaN);
  };
  const chao = (a: number, b: number): number => alturaProcedural(a, b, semente);
  const lido = new Uint8Array(nx * nz);
  let algum = false, procurada = false, cheia = false, nLidos = 0;
  /** Lê o ponto (x, z) da grade até o nível pedido (o que já foi lido não se repete). */
  const ler = (x: number, z: number, ate: number): void => {
    const i = z * nx + x;
    const antes = lido[i];
    if (antes >= ate) return;
    lido[i] = ate;
    if (antes < LIDO_DISTANCIA) {
      nLidos++;
      const b = aguaComBordaEm(x0 + x, z0 + z, semente).borda;
      dist[i] = Number.isFinite(b) ? Math.min(8, -b) : 8;
      if (dist[i] < GRAMA_BEIRA[1] + 1 + LARGURA_BANCO) algum = true;
    }
    // B22: a receita até `AMOSTRA_RECEITA` u (antes 3): a entrada do banco
    // de cascalho e a grama alta que cresce do fim dele vão até ~4,5 u.
    if (ate < LIDO_RECEITA || !(dist[i] < AMOSTRA_RECEITA)) return;
    const v = margemVivaDoRelevo(x0 + x, z0 + z, semente);
    gram[i] = v.gramado;
    casc[i] = v.cascalho;
    lama[i] = v.lama;
    causa[i] = v.causaHidrica;
    laje[i] = v.laje;
    if (ate < LIDO_TUDO) return;
    if (dist[i] < AVANCO_MAX + 1.5) {
      const rb = receitaDaBeira(v, inclinacaoEm(chao, x0 + x, z0 + z));
      rSobe[i] = ONDA_AMP * rb.fator;
      rIncl[i] = rb.incl;
      rAmp[i] = rb.amp;
      rGrao[i] = rb.grao;
    }
    if (Number.isFinite(v.nivel)) alto[i] = Math.min(1, alturaProcedural(x0 + x, z0 + z, semente) - v.nivel);
  };
  const lerTudo = function* (): AosPoucos<void> {
    alocar();
    for (let z = 0; z < nz; z++, yield) for (let x = 0; x < nx; x++) ler(x, z, LIDO_TUDO);
    cheia = true;
  };
  const temBeira = (): boolean => {
    if (!procurada && !cheia) {
      for (let z = 0; z < nz && !algum; z++) for (let x = 0; x < nx && !algum; x++) ler(x, z, LIDO_DISTANCIA);
      procurada = true;
    }
    return algum;
  };
  const lerp = (campo: Float32Array, x: number, z: number): number => {
    const fx = Math.min(nx - 1.001, Math.max(0, x - x0));
    const fz = Math.min(nz - 1.001, Math.max(0, z - z0));
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const u = fx - ix, v = fz - iz;
    const i = iz * nx + ix;
    if (!cheia) {
      const ate = campo === dist ? LIDO_DISTANCIA
        : campo === gram || campo === casc || campo === lama || campo === causa || campo === laje ? LIDO_RECEITA : LIDO_TUDO;
      ler(ix, iz, ate);
      ler(ix + 1, iz, ate);
      ler(ix, iz + 1, ate);
      ler(ix + 1, iz + 1, ate);
    }
    return (campo[i] * (1 - u) + campo[i + 1] * u) * (1 - v) + (campo[i + nx] * (1 - u) + campo[i + nx + 1] * u) * v;
  };
  const noFino = (ix: number, iz: number): number => {
    const i = Math.min(fz - 1, Math.max(0, iz)) * fx + Math.min(fx - 1, Math.max(0, ix));
    let v = fino[i];
    if (Number.isNaN(v)) {
      v = -aguaComBordaEm(x0 + (i % fx) * PASSO_FINO, z0 + Math.floor(i / fx) * PASSO_FINO, semente).borda;
      fino[i] = v;
    }
    return v;
  };
  const exata = (x: number, z: number): number => {
    const gx = (x - x0) / PASSO_FINO, gz = (z - z0) / PASSO_FINO;
    const ix = Math.floor(gx), iz = Math.floor(gz);
    const u = gx - ix, v = gz - iz;
    return (noFino(ix, iz) * (1 - u) + noFino(ix + 1, iz) * u) * (1 - v) +
      (noFino(ix, iz + 1) * (1 - u) + noFino(ix + 1, iz + 1) * u) * v;
  };
  const [a, b] = GRAMA_BEIRA;
  /** R7: até onde a crista da ondulação leva a linha no ponto (u terra adentro; `beira_viva.avancoDaOndaAlta`). */
  const ondaAlta = (x: number, z: number): number => {
    const micro = microRelevoEm(x, z, { amp: lerp(rAmp, x, z), grao: lerp(rGrao, x, z) });
    return beiraAnda(lerp(rSobe, x, z) - micro, lerp(rIncl, x, z));
  };
  /** B26: a rocha da laje no ponto (0 fora dela). */
  const rocha = (x: number, z: number, d: number): number => {
    const l = lerp(laje, x, z);
    return l > 0.15 ? rochaDaLaje(l, d, x, z, semente) : 0;
  };
  const perto = (x: number, z: number): number => {
    const di = lerp(dist, x, z);
    // R2: no banco de cascalho a grama só começa onde ele acaba.
    const cb = lerp(casc, x, z);
    const banco = LARGURA_BANCO * cb;
    if (di >= b + 0.5 + banco) return 1;
    const g0 = pertoSemLaje(x, z, di, cb);
    // B26: na rocha da laje, só a grama rala das fendas.
    const ro = rocha(x, z, di);
    if (ro <= 0) return g0;
    return g0 + (Math.min(g0, FENDA_GRAMA * fendaDaLaje(x, z, semente)) - g0) * ro;
  };
  const acabaPerto = (x: number, z: number): boolean => lerp(dist, x, z) < b + 0.5 + UM_CARTAO + LARGURA_BANCO * lerp(casc, x, z);
  /** O que sobra (u) de terra seca entre o ponto, à distância `d` da água, e a crista da onda. */
  const sobra = (d: number, onda: Ponto, x: number, z: number): number => d - SOLTA_SECA - (d < AVANCO_MAX + SOLTA_SECA ? Math.max(0, onda(x, z)) : 0);
  const seco = (x: number, z: number): boolean => {
    const di = lerp(dist, x, z);
    return sobra(di < PERTO_EXATO ? exata(x, z) : di, ondaAlta, x, z) > 0;
  };
  /** `seco` para o fio solto, que nasce na lama, onde a grade erra mais que a folga: a distância é a exata e, rente à crista, a onda também (longe da água pela grade, nem se pergunta). */
  const alemDaCrista = (x: number, z: number): boolean => {
    if (lerp(dist, x, z) > PERTO_EXATO + 1) return true;
    const d = -aguaComBordaEm(x, z, semente).borda, g = sobra(d, ondaAlta, x, z);
    return (Math.abs(g) > ERRO_DA_GRADE ? g : sobra(d, (a, b) => ondaAltaEm(a, b, semente, baseJogo), x, z)) > 0;
  };
  const solta = (x: number, z: number): boolean => lerp(casc, x, z) < 0.6 && rocha(x, z, lerp(dist, x, z)) < 0.3 && alemDaCrista(x, z);
  const pertoSemLaje = (x: number, z: number, di: number, cb: number): number => {
    // Chão da beira: rente à água, a distância exata; na água, nada — nem
    // no gramado (os fios deitados da R1 saíram).
    // R7: a grama conta da crista da ondulação, não da linha média.
    const d0 = di < PERTO_EXATO ? exata(x, z) : di;
    const d = d0 < AVANCO_MAX + BEIRA_SECA ? d0 - Math.max(0, ondaAlta(x, z)) : d0;
    if (d < BEIRA_SECA) return 0;
    const r = ruidoValor(x / 1.7, z / 1.7, S_GRAMA_BEIRA + semente) - 0.5;
    // No banco de cascalho a grama recua pela distância; B22: ela começa
    // onde a praia pintada acaba, sem a faixa de chão nu.
    const pb = suave(cb / 0.5);
    const de = a + (meioDaPraia(cb) - BANCO_GRAMA_ANTES - a) * pb;
    const faixa = (b - a) + (BANCO_GRAMA_FAIXA - (b - a)) * pb;
    const recua = suave((d + r * (0.9 + (BANCO_GRAMA_RUIDO - 0.9) * pb) - de) / faixa);
    // N1: fora dela, vegetada até a água — inteira acima da faixa em que o
    // nível oscila, mais curta rente à água; na água, nada (só no gramado).
    const h = lerp(alto, x, z) + r * 0.05;
    const vegetada = GRAMA_RENTE + (1 - GRAMA_RENTE) * suave(h / GRAMA_ALTA);
    // Na lama com causa (a mesma faixa que o chão pinta: até ~0,1 u acima da
    // água e sumindo de 0,6 a 1,7 u) a grama sai; em volta, fica.
    const naLama = suave((lerp(lama, x, z) - 0.32) / 0.23) * (1 - suave((h - 0.04) / 0.08)) *
      (1 - suave((d + r * 0.6 - 0.6) / 1.1));
    // O banco de cascalho continua sem grama até o fim dele.
    const semBanco = vegetada + (recua - vegetada) * suave(cb / 0.3);
    const normal = semBanco * (1 - naLama);
    const g = lerp(gram, x, z);
    if (g <= 0) return normal;
    // Gramado: inteira até perto da beira e encolhe pouco até a linha d'água.
    const gramado = 0.6 + 0.4 * suave((d + r * 0.3) / GRAMADO_BEIRA);
    return normal + (gramado - normal) * g;
  };
  const deitar = (x: number, z: number): number => {
    const d = lerp(dist, x, z);
    if (d >= 0.3) return 0;
    return lerp(gram, x, z) * (1 - suave((d + 0.05) / 0.3));
  };
  /**
   * CB3: o trilho do bebedouro. Do ponto, pela normal da beira (gradiente da
   * distância), acha o pé na linha d'água; se ali há lama (`lama` ≥
   * `DESCIDA_LAMA`), anda ao longo da beira até a mancha acabar dos dois
   * lados (até `DESCIDA_VARRE` u) e lê a causa hídrica no trecho do meio
   * dela (±`BEBEDOURO_TRECHO` u): sem causa ali, é bebedouro. O trilho é a faixa pela normal que passa pelo meio,
   * serpenteando um pouco (ruído de ~3 u) e sumindo no campo.
   */
  const bebedouro = (x: number, z: number, di: number): number => {
    if (di >= LONGE_DA_BEIRA) return 0;
    const gx = lerp(dist, x + 0.5, z) - lerp(dist, x - 0.5, z);
    const gz = lerp(dist, x, z + 0.5) - lerp(dist, x, z - 0.5);
    const gn = Math.hypot(gx, gz);
    if (gn < 1e-3) return 0;
    const nx = gx / gn, nz = gz / gn;
    const px = x - nx * di, pz = z - nz * di;
    const naBeira = (s: number): boolean => lerp(lama, px - nz * s, pz + nx * s) >= DESCIDA_LAMA;
    if (!naBeira(0)) return 0;
    let a = 0, b = 0;
    while (a > -DESCIDA_VARRE && naBeira(a - 0.5)) a -= 0.5;
    while (b < DESCIDA_VARRE && naBeira(b + 0.5)) b += 0.5;
    // Mancha pequena demais, ou longa demais (a poça da várzea e do banhado).
    if (b - a < 1 || a <= -DESCIDA_VARRE || b >= DESCIDA_VARRE) return 0;
    // Isolada: no trecho da beira por onde o trilho desce (até
    // `BEBEDOURO_TRECHO` u do meio da mancha) nenhum ponto tem causa hídrica
    // — a mancha cujo meio já entra na curva ou na água lenta não é bebedouro.
    const m = (a + b) / 2;
    for (let s = Math.max(a, m - BEBEDOURO_TRECHO); s <= Math.min(b, m + BEBEDOURO_TRECHO); s += 0.5) {
      if (lerp(causa, px - nz * s, pz + nx * s) >= BEBEDOURO_CAUSA) return 0;
    }
    const serpente = (ruidoValor(x / 3, z / 3, S_TRILHO + semente) - 0.5) * 0.9 * suave(di / 2);
    const lado = Math.abs(m + serpente);
    return (1 - suave((lado - DESCIDA_MEIA) / DESCIDA_BORDA)) *
      (1 - suave((di - TRILHO_ALCANCE + 0.8) / 1.2));
  };
  /**
   * B22: a entrada do banco de cascalho para o campo — [peso do banco largo,
   * 0..1 do fim do banco (1) até `ENTRADA_ALCANCE` u dele (0)].
   */
  const entrada = (x: number, z: number, di: number): [number, number] => {
    const cb = lerp(casc, x, z);
    const w = suave((cb - ENTRADA_CASCALHO[0]) / (ENTRADA_CASCALHO[1] - ENTRADA_CASCALHO[0]));
    if (w <= 0) return [0, 0];
    return [w, 1 - suave((di - meioDaPraia(cb)) / ENTRADA_ALCANCE)];
  };
  const trilho = (x: number, z: number): number => bebedouro(x, z, lerp(dist, x, z));
  /** O gasto: o trilho do bebedouro e, B22, metade dele na entrada do banco de cascalho. */
  const gastar = (x: number, z: number): number => {
    const di = lerp(dist, x, z);
    if (di >= LONGE_DA_BEIRA) return 0;
    const [w, e] = entrada(x, z, di);
    return Math.max(bebedouro(x, z, di), ENTRADA_GASTO * w * e);
  };
  const crescer = (x: number, z: number): number => {
    const di = lerp(dist, x, z);
    if (di >= LONGE_DA_BEIRA) return 1;
    const tr = bebedouro(x, z, di);
    const r = ruidoValor(x / 2.3, z / 2.3, S_GRAMA_BEIRA + 7 + semente) - 0.5;
    // Da beira (ou do fim do banco de cascalho) para o campo.
    const banco = LARGURA_BANCO * lerp(casc, x, z);
    const t = suave((di - banco + r * 0.8 - CRESCE_PERTO) / (CRESCE_LONGE - CRESCE_PERTO));
    let k = CRESCE_MAX + (1 - CRESCE_MAX) * t;
    // B22: do banco largo para o campo, a grama baixa do trilho (no lugar da
    // alta da margem), crescendo até a do campo.
    const [w, e] = entrada(x, z, di);
    if (w > 0) k += (1 + (TRILHO_ALTURA - 1) * e - k) * w;
    // B26: na rocha da laje, o capim baixo das fendas.
    const ro = rocha(x, z, di);
    if (ro > 0) k += (FENDA_ALTURA - k) * ro;
    return tr > 0 ? k + (TRILHO_ALTURA - k) * tr : k;
  };
  return { alocar, lerTudo, lidos: () => nLidos, temBeira, distancia: (x, z) => lerp(dist, x, z), margem: { perto, acabaPerto, seco, solta, deitar, crescer, trilho, gastar } };
}

/**
 * Fator 0..1 da grama pela distância à água na área (`undefined` sem água
 * perto). Ver `margemDaGramaNaArea`.
 * @soTeste mostra só o fator da água que `margemDaGramaNaArea` calcula com o resto.
 */
export function pertoDaAguaNaArea(
  x0: number,
  z0: number,
  largura: number,
  altura: number,
  semente: number,
): ((x: number, z: number) => number) | undefined {
  return margemDaGramaNaArea(x0, z0, largura, altura, semente)?.perto;
}
