/**
 * RT8: o relevo de fora da montanha — vales, colinas, barrancos, ravinas,
 * desníveis e os degraus da serra baixa. Soma-se ao chão DEPOIS da água
 * (`relevo.alturaProcedural`), como os paredões da montanha: os rios e os lagos
 * ficam onde estão, e o chão ao lado sobe até eles correrem no fundo.
 *
 * Tudo que não é ravina só ergue o chão, e nada muda a menos de `RENTE` u da
 * lâmina: a água não fica no ar nem é tapada. Puro em `(x, z, semente)`; zero
 * com a opção desligada.
 */
import { sitioBacia, baciaEm } from './bacia';
import { SERRA_DO_CLIMA, elevacao, sal } from './campo';
import { MONTANHA, RAIO_MACICO, VAGAS, chaveDoMundo, primeiraMontanha, vagaDoPonto } from './montanha';
import { RELEVO_NOVO } from './relevo_opcao';
import { clamp01, fbm, hash2, ruidoValor, smoothstep } from './ruido';
import { TAU } from '../vec';

/** A água perto de um ponto: a distância (u) à linha dela e o nível, contínuos; `lamina` é o nível sem a planície aterrada, que é seca. */
export interface AguaPerto { dist: number; nivel: number; lamina: number }

/** O chão de antes das formas e a água dele: vêm de `relevo.ts`, para não haver ciclo. */
export interface ChaoDeBase {
  /** O chão cortado pela água, com os paredões da montanha. */
  chao(x: number, z: number, semente: number): number;
  /** A distância com sinal à beira desenhada (positiva dentro); exata só rente a ela. */
  borda(x: number, z: number, semente: number): number;
  /** A distância à calha (rio e lago) e às lagoas, contínua (`hidrografia.foraDaAguaEm`). */
  fora(x: number, z: number, semente: number): { calha: number; lagoa: number };
  perto(x: number, z: number, alcance: number, semente: number): AguaPerto;
}

/** Distância (u) à lâmina até onde nenhuma forma mexe no chão, e onde elas valem inteiras. */
const RENTE = 0.8;
const INTEIRO = 9;
/** Distância (u) à água até onde o vale se sente. */
const ALCANCE = 44;
/** O chão ao lado do rio fica pelo menos isto (u) acima da água (B84), a esta distância, e a correção some nesta faixa. */
const LADO_ALTO = 1;
const LADO_LONGE = 12;
const LADO_VINCO = 0.3;
const LADO_SOME: readonly [number, number] = [17, 38];
/** A faixa (u do cume) em que a correção assume o lugar do vale da montanha (`pesoDaMontanha`). */
const LADO_NA_MONTANHA: readonly [number, number] = [455, 490];

/** Até onde (u) a distância às lagoas é medida (a caixa delas acaba aí): antes disso elas apagam as formas. */
export const FORA_LAGOA = 4;

/** Vale: o quanto (u) o chão longe da água sobe, e até que distância. */
const VALE_ALTO: readonly [number, number] = [0.8, 3];
const VALE_FIM = 26;
/** Barranco da beira: onde (u da lâmina) a parede começa, a altura mínima (u) e a faixa do ruído em que existe. */
const BARRANCO_PE = 2.2;
const BARRANCO_MIN = 1.1;
const BARRANCO_ONDE: readonly [number, number] = [0.5, 0.72];

/** Desnível: altura (u) e tamanho (u) das ondas do chão. */
const DESNIVEL = 1;
const DESNIVEL_ESCALA = 11;
/** A ondulação larga por baixo dele: altura (u) e tamanho (u). */
const ONDA = 1.8;
const ONDA_ESCALA = 30;

/** Colinas: uma por célula de `COLINA_PASSO` u, com esta chance; altura e raio (u). */
export const COLINA_PASSO = 44;
const COLINA_CHANCE = 0.85;
const COLINA_ALTA: readonly [number, number] = [3, 8];
const COLINA_RAIO: readonly [number, number] = [11, 21];
/** Quantas vezes a colina é mais comprida que larga, no máximo, e o comprimento (u) máximo dela do meio à ponta. */
const COLINA_COMPRIDA = 2;
const COLINA_PONTA = 34;
/** Quanto o pé da colina fica longe do eixo da água (u). */
const COLINA_DA_AGUA = 6;
/** O contorno da colina ondula até esta fração do raio. */
const COLINA_TORTA = 0.24;
/** Barranco da encosta: chance por colina, onde no raio ele corta, quanto do pé some e a largura (rad) do corte. */
const CORTE_CHANCE = 0.55;
const CORTE_ONDE = 0.55;
const CORTE_FUNDO = 0.78;
const CORTE_LARGO: readonly [number, number] = [0.45, 0.95];

/** Degraus da serra baixa: desnível (u), patamar, parede (fração da subida) e a faixa do ruído em que existem. */
const DEGRAU = 4;
const DEGRAU_PATAMAR = 0.25;
/** A altura (u) da serra pela elevação, em reta (a do perfil, sem o corte da água): é ela que os degraus partem. */
const DEGRAU_BASE = -2.5;
const DEGRAU_SOBE = 15;
const DEGRAU_PAREDE = 0.34;
const DEGRAU_ONDE: readonly [number, number] = [0.4, 0.55];

/** Ravinas: uma por célula, com esta chance; fundo (u), distância (u) da cabeça à água e passo (u) da linha. */
export const RAVINA_PASSO = 64;
const RAVINA_CHANCE = 0.9;
const RAVINA_FUNDO: readonly [number, number] = [2, 4];
const RAVINA_LONGE: readonly [number, number] = [22, 36];
const RAVINA_TRECHO = 1.5;
const RAVINA_PONTOS = 40;
/** O corte mais fundo (u) que a ravina abre para descer sempre: além dele ela não nasce. */
const RAVINA_CORTE = 4;
/** Meia largura (u) do fundo, a subida (u por u) da parede mais mansa e da mais íngreme. */
const RAVINA_MEIA = 1;
const RAVINA_PAREDE: readonly [number, number] = [0.8, 1.7];
/** Quanto a parede empina longe da linha: ela alcança qualquer chão antes de `RAVINA_ALCANCE`. */
const RAVINA_EMPINA = 0.02;
/** Comprimento (u) da rampa da cabeça e a subida mínima (u por u) do fundo. */
const RAVINA_CABECA = 9;
const RAVINA_DESCE = 0.02;
/** Até onde (u da linha) a ravina alcança. */
const RAVINA_ALCANCE = 8;

/** Perto do sítio da bacia do início as formas são mais suaves: a fração lá, e a faixa (u) em que chega a 1. */
const INICIO_SUAVE = 0.3;
const INICIO_FAIXA: readonly [number, number] = [45, 130];
/** Raio (u) do cume em que as formas voltam ao pé da montanha. */
const FORA_DA_MONTANHA = RAIO_MACICO + 60;

const S_VALE = 15013;
const S_BARRANCO = 15031;
const S_DESNIVEL = 15053;
const S_COLINA = 15073;
const S_DEGRAU = 15091;
const S_RAVINA = 15107;

/** Lado (u) da treliça em que a água perto é medida: entre os nós ela é uma média lisa, sem o vinco no meio de duas curvas do rio. */
const TRELICA = 4;

/** Uma colina: `raio` é a meia largura (u); no rumo `giro` ela é `comprida` vezes mais longa. */
export interface Colina { x: number; z: number; raio: number; alto: number; rumo: number; comprida: number; giro: number; corte: number; largo: number }
/** Uma ravina: os pontos da linha (x, z) da cabeça à água, o fundo (u) e o chão de cima em cada um. */
export interface Ravina { pontos: Float64Array; fundo: Float64Array; topo: Float64Array; corte: number }

/** Memórias por mundo (`chaveDoMundo`): só poupam conta. */
let mundo = Number.NaN;
const colinas = new Map<number, Colina | null>();
const ravinas = new Map<number, Ravina | null>();
/** `x`, `z`, distância, nível e nível só das lâminas por nó da treliça da água. */
const NUMEROS_DO_NO = 5;
const nos = new Float64Array(VAGAS * NUMEROS_DO_NO).fill(Number.NaN);
/** `x`, `z` e a soma de tudo, menos a ravina e com ela. */
const lisas = new Float64Array(VAGAS * 3).fill(Number.NaN);
const somas = new Float64Array(VAGAS * 3).fill(Number.NaN);
const inicio: [number, number] = [0, 0];

function abrirMundo(semente: number): void {
  const chave = chaveDoMundo(semente);
  if (chave === mundo) return;
  mundo = chave;
  colinas.clear();
  ravinas.clear();
  nos.fill(Number.NaN);
  lisas.fill(Number.NaN);
  somas.fill(Number.NaN);
  const b = baciaEm(0, 0, semente);
  [inicio[0], inicio[1]] = sitioBacia(b.gx, b.gz, semente);
}

/** Um valor por célula da grade, com teto de tamanho. */
function daCelula<T>(memo: Map<number, T>, i: number, j: number, criar: () => T): T {
  const chave = (i + 0x100000) * 0x200000 + (j + 0x100000);
  let v = memo.get(chave);
  if (v === undefined) {
    v = criar();
    if (memo.size > 4096) memo.clear();
    memo.set(chave, v);
  }
  return v;
}

/** 0..1: quanto o ponto já está fora da montanha: 0 até o fim do maciço, 1 depois da coroa em volta dele. */
function foraDaMontanha(x: number, z: number, semente: number): number {
  if (!MONTANHA.ligada) return 1;
  const m = primeiraMontanha(semente);
  return smoothstep(RAIO_MACICO, FORA_DA_MONTANHA, Math.hypot(x - m.x, z - m.z));
}

/** 0..1: a força das formas no ponto: suave no início, nenhuma na montanha. */
function forcaDoLugar(x: number, z: number, semente: number): number {
  return (INICIO_SUAVE + (1 - INICIO_SUAVE) * smoothstep(INICIO_FAIXA[0], INICIO_FAIXA[1], Math.hypot(x - inicio[0], z - inicio[1]))) * foraDaMontanha(x, z, semente);
}

/** 0..1: a força da correção do lado do rio: na montanha ela entra onde o vale da montanha acaba, antes das formas. */
function ladoDoLugar(x: number, z: number, semente: number, forca: number): number {
  if (!MONTANHA.ligada) return Math.min(1, forca / INICIO_SUAVE);
  const m = primeiraMontanha(semente);
  return smoothstep(LADO_NA_MONTANHA[0], LADO_NA_MONTANHA[1], Math.hypot(x - m.x, z - m.z));
}

/** O degrau de perfil patamar e parede: `f` em desníveis; devolve quanto o chão se afasta da encosta lisa, em desníveis. */
const perfil = (f: number, patamar: number, parede: number): number => patamar * f + (1 - patamar) * smoothstep(1 - parede, 1, f) - f;

function no(i: number, j: number, semente: number, base: ChaoDeBase): number {
  const x = i * TRELICA, z = j * TRELICA, v = vagaDoPonto(i / 2, j / 2) * NUMEROS_DO_NO;
  if (nos[v] !== x || nos[v + 1] !== z) {
    const a = base.perto(x, z, ALCANCE, semente);
    nos[v] = x;
    nos[v + 1] = z;
    nos[v + 2] = a.dist;
    nos[v + 3] = a.nivel;
    nos[v + 4] = a.lamina;
  }
  return v;
}

/** O peso do nó `a` (−1, 0, 1) com o ponto a `f` (−0,5..0,5) do nó do meio. */
const pesoDoNo = (a: number, f: number): number => (a === 0 ? 0.75 - f * f : 0.5 * (0.5 + a * f) ** 2);

const perto: AguaPerto = { dist: 0, nivel: 0, lamina: 0 };
/** A água perto do ponto, pela treliça: `perto.nivel` é `-Infinity` onde nenhum canto tem água por perto, e `perto.lamina` passa a ele, sem degrau, onde só há planície seca. */
function medirAgua(x: number, z: number, semente: number, base: ChaoDeBase): void {
  // B-spline quadrática: os três nós mais perto em cada eixo.
  const u = x / TRELICA, w = z / TRELICA, i = Math.round(u), j = Math.round(w), fx = u - i, fz = w - j;
  perto.dist = 0;
  let nivel = 0, pesos = 0, lamina = 0, pesosDaLamina = 0;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    const p = pesoDoNo(a, fx) * pesoDoNo(b, fz), v = no(i + a, j + b, semente, base);
    perto.dist += p * nos[v + 2];
    if (nos[v + 2] < ALCANCE) { nivel += p * nos[v + 3]; pesos += p; }
    if (!Number.isNaN(nos[v + 4])) { lamina += p * nos[v + 4]; pesosDaLamina += p; }
  }
  perto.nivel = pesos > 0 ? nivel / pesos : -Infinity;
  // O nó sem lâmina vale o nível: dividir só pelos que a têm daria um degrau no chão onde o último deles sai de alcance.
  perto.lamina = pesosDaLamina > 0 ? lamina + (1 - pesosDaLamina) * perto.nivel : perto.nivel;
}

/** A colina da célula `(i, j)`; `null` se a sorte, a água ou a montanha não deixam. */
export function colinaDaCelula(i: number, j: number, semente: number, base: ChaoDeBase): Colina | null {
  abrirMundo(semente);
  return daCelula(colinas, i, j, () => {
    const s = sal(S_COLINA, semente), sorte = (q: number): number => hash2(i * 16 + q, j, s);
    if (sorte(0) > COLINA_CHANCE) return null;
    const x = (i + 0.2 + 0.6 * sorte(1)) * COLINA_PASSO, z = (j + 0.2 + 0.6 * sorte(2)) * COLINA_PASSO;
    const porte = sorte(3), forca = forcaDoLugar(x, z, semente);
    medirAgua(x, z, semente, base);
    // A colina encolhe até caber longe da água; a que ficaria pequena demais não nasce.
    const cabe = (perto.dist - COLINA_DA_AGUA) / (1 + COLINA_TORTA);
    const raio = Math.min(COLINA_RAIO[0] + (COLINA_RAIO[1] - COLINA_RAIO[0]) * porte, cabe);
    if (raio < COLINA_RAIO[0]) return null;
    const comprida = Math.max(1, Math.min(1 + (COLINA_COMPRIDA - 1) * sorte(5), Math.min(cabe, COLINA_PONTA) / raio));
    const p = (raio - COLINA_RAIO[0]) / (COLINA_RAIO[1] - COLINA_RAIO[0]);
    const alto = (COLINA_ALTA[0] + (COLINA_ALTA[1] - COLINA_ALTA[0]) * p * (0.75 + 0.25 * sorte(4))) * forca;
    return {
      x, z, raio, alto, comprida, giro: TAU * sorte(6), rumo: TAU * sorte(7),
      corte: sorte(8) < CORTE_CHANCE ? forca : 0, largo: CORTE_LARGO[0] + (CORTE_LARGO[1] - CORTE_LARGO[0]) * sorte(9),
    };
  });
}

/** A altura (u) da colina `c` no ponto. */
function alturaDaColina(c: Colina, x: number, z: number, semente: number): number {
  const dx = x - c.x, dz = z - c.z, r = Math.hypot(dx, dz);
  if (r >= c.raio * c.comprida * (1 + COLINA_TORTA)) return 0;
  const cos = Math.cos(c.giro), sen = Math.sin(c.giro);
  // Alongada num rumo, com o contorno torto.
  const q0 = Math.hypot((dx * cos + dz * sen) / c.comprida, dz * cos - dx * sen) / c.raio;
  const q = q0 * (1 + COLINA_TORTA * 2 * (fbm(x / 15, z / 15, sal(S_COLINA + 7, semente), 2) - 0.5) * smoothstep(0, 0.4, q0));
  if (q >= 1) return 0;
  const h = c.alto * (1 - q * q) ** 2;
  if (c.corte <= 0 || r === 0) return h;
  // O barranco da encosta: num lado o pé sumiu, e sobra a parede de terra.
  const lado = Math.abs(((Math.atan2(dz, dx) - c.rumo) % TAU + TAU + Math.PI) % TAU - Math.PI);
  const w = c.corte * (1 - smoothstep(c.largo * 0.55, c.largo, lado)) * smoothstep(0.15, 0.35, q);
  if (w <= 0) return h;
  const meia = Math.min(0.12, (0.32 * CORTE_FUNDO * c.alto * 0.5) / c.raio);
  return h * (1 - CORTE_FUNDO * w * smoothstep(CORTE_ONDE - meia, CORTE_ONDE + meia, q));
}

/** 0..1: 0 na água desenhada e 1 a `RENTE` u da beira dela. */
const foraDaBeira = (x: number, z: number, semente: number, base: ChaoDeBase): number => smoothstep(0, RENTE, -base.borda(x, z, semente));

/** Tudo que ergue o chão no ponto (u), sem as ravinas. */
function somaLisa(x: number, z: number, semente: number, base: ChaoDeBase): number {
  const v = vagaDoPonto(x, z) * 3;
  if (lisas[v] === x && lisas[v + 1] === z) return lisas[v + 2];
  const soma = calcularLisa(x, z, semente, base);
  lisas[v] = x;
  lisas[v + 1] = z;
  lisas[v + 2] = soma;
  return soma;
}

/** O quanto (u) o vale sobe longe da água no ponto, com a força cheia. */
function alturaDoVale(x: number, z: number, semente: number): number {
  return VALE_ALTO[0] + (VALE_ALTO[1] - VALE_ALTO[0]) * smoothstep(0.3, 0.7, ruidoValor(x / 60, z / 60, sal(S_VALE, semente)));
}

/** 0..1: quanto a beira da água é barranco no ponto, com o vale de `vale` u ali. */
function barrancoEm(x: number, z: number, semente: number, vale: number): number {
  return smoothstep(BARRANCO_ONDE[0], BARRANCO_ONDE[1], fbm(x / 26, z / 26, sal(S_BARRANCO, semente), 2)) * smoothstep(BARRANCO_MIN * 0.8, BARRANCO_MIN, vale);
}

/** DS11: a altura (u) do barranco que a beira da água ganha no ponto; a margem do rio a lê. */
export function barrancoDaBeira(x: number, z: number, semente: number): number {
  if (!RELEVO_NOVO.ligada) return 0;
  abrirMundo(semente);
  const vale = forcaDoLugar(x, z, semente) * alturaDoVale(x, z, semente);
  return vale * barrancoEm(x, z, semente, vale);
}

function calcularLisa(x: number, z: number, semente: number, base: ChaoDeBase): number {
  const forca = forcaDoLugar(x, z, semente);
  const doLado = ladoDoLugar(x, z, semente, forca);
  if (forca <= 0 && doLado <= 0) return 0;
  const rente = foraDaBeira(x, z, semente, base);
  if (rente <= 0) return 0;
  const { calha: fora, lagoa } = base.fora(x, z, semente);
  // A lagoa apaga as formas em volta dela; a beira desenhada, rente à água.
  const seco = rente * smoothstep(RENTE, FORA_LAGOA, lagoa), livre = seco * smoothstep(RENTE, INTEIRO, fora);
  if (seco <= 0) return 0;
  medirAgua(x, z, semente, base);
  let soma = 0;
  // B84: o chão ao lado da água nunca fica abaixo dela. Na coroa da montanha o rio desce depressa, e a planície seca
  // logo abaixo puxava o nível para menos que o dele: ali vale a lâmina, onde ela é mais alta.
  if (perto.dist < LADO_SOME[1] && perto.nivel > -Infinity) {
    const nivel = perto.nivel + Math.max(0, perto.lamina - perto.nivel) * (1 - foraDaMontanha(x, z, semente));
    const alvo = nivel + LADO_ALTO * smoothstep(0, LADO_LONGE, perto.dist);
    const falta = alvo - base.chao(x, z, semente);
    // O máximo suave: a correção nasce sem vinco onde o chão cruza o nível.
    soma += 0.5 * (falta + Math.sqrt(falta * falta + LADO_VINCO)) * seco * smoothstep(RENTE, 3.5, fora) * (1 - smoothstep(LADO_SOME[0], LADO_SOME[1], perto.dist)) * doLado;
  }
  if (forca <= 0) return soma;
  // O vale: longe da água o chão é mais alto; em trechos a beira sobe de uma vez, em barranco.
  const vale = forca * alturaDoVale(x, z, semente);
  const manso = livre * smoothstep(3, VALE_FIM, perto.dist);
  const b = perto.dist < VALE_FIM ? barrancoEm(x, z, semente, vale) : 0;
  soma += vale * (b > 0 ? manso + b * (seco * smoothstep(BARRANCO_PE, BARRANCO_PE + 0.9 * vale, fora) - manso) : manso);
  soma += forca * DESNIVEL * livre * fbm(x / DESNIVEL_ESCALA, z / DESNIVEL_ESCALA, sal(S_DESNIVEL, semente), 2);
  soma += forca * ONDA * livre * ruidoValor(x / ONDA_ESCALA, z / ONDA_ESCALA, sal(S_DESNIVEL + 5, semente));
  const ci = Math.floor(x / COLINA_PASSO), cj = Math.floor(z / COLINA_PASSO);
  let morro = 0;
  for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
    const c = colinaDaCelula(i, j, semente, base);
    if (!c) continue;
    const h = alturaDaColina(c, x, z, semente);
    // Duas que se tocam se unem sem somar as alturas.
    if (h > 0) morro = morro + h - (morro * h) / (COLINA_ALTA[1] + 1);
  }
  soma += morro * seco * smoothstep(RENTE, 4, fora);
  // A serra baixa: patamar e parede, com rampas onde o ruído os apaga.
  const h = elevacao(x - 0.5, z - 0.5, semente), serra = smoothstep(SERRA_DO_CLIMA[0] - 0.04, SERRA_DO_CLIMA[0] + 0.04, h);
  if (serra > 0) {
    const onde = serra * forca * livre * smoothstep(DEGRAU_ONDE[0], DEGRAU_ONDE[1], fbm(x / 40, z / 40, sal(S_DEGRAU, semente), 2));
    if (onde > 0) {
      const u = (DEGRAU_BASE + DEGRAU_SOBE * h) / DEGRAU + 0.5 * ruidoValor(x / 19, z / 19, sal(S_DEGRAU + 3, semente));
      soma += onde * DEGRAU * (perfil(u - Math.floor(u), DEGRAU_PATAMAR, DEGRAU_PAREDE) + (1 - DEGRAU_PATAMAR) * (1 - DEGRAU_PAREDE));
    }
  }
  return soma;
}

/** A ravina da célula `(i, j)`: de uma cabeça no alto até a água mais perto, sempre descendo; `null` se não dá. */
export function ravinaDaCelula(i: number, j: number, semente: number, base: ChaoDeBase): Ravina | null {
  abrirMundo(semente);
  return daCelula(ravinas, i, j, () => criarRavina(i, j, semente, base));
}

/** Uma célula da grade das ravinas, pronta. */
export interface RavinaPronta { i: number; j: number; ravina: Ravina | null }

/** DS20: as ravinas que o chão de qualquer ponto do retângulo lê, para o Worker as mandar à thread principal. */
export function ravinasNaArea(x0: number, z0: number, x1: number, z1: number, semente: number, base: ChaoDeBase): RavinaPronta[] {
  const out: RavinaPronta[] = [], i1 = Math.floor(x1 / RAVINA_PASSO) + 1, j1 = Math.floor(z1 / RAVINA_PASSO) + 1;
  for (let j = Math.floor(z0 / RAVINA_PASSO) - 1; j <= j1; j++) for (let i = Math.floor(x0 / RAVINA_PASSO) - 1; i <= i1; i++) {
    out.push({ i, j, ravina: ravinaDaCelula(i, j, semente, base) });
  }
  return out;
}

/** DS20: põe na memória desta thread as ravinas prontas; traçar uma a frio custa dezenas de ms no quadro. */
export function instalarRavinas(semente: number, prontas: readonly RavinaPronta[]): void {
  abrirMundo(semente);
  for (const { i, j, ravina } of prontas) daCelula(ravinas, i, j, () => ravina);
}

/** Cabeças sorteadas por célula: fica a primeira que dá uma ravina. */
const CABECAS = 10;

function criarRavina(i: number, j: number, semente: number, base: ChaoDeBase): Ravina | null {
  const s = sal(S_RAVINA, semente);
  if (hash2(i, j, s) > RAVINA_CHANCE) return null;
  for (let k = 0; k < CABECAS; k++) {
    const x = (i + 0.1 + 0.8 * hash2(i * 32 + k, j, s + 1)) * RAVINA_PASSO, z = (j + 0.1 + 0.8 * hash2(i * 32 + k, j, s + 2)) * RAVINA_PASSO;
    medirAgua(x, z, semente, base);
    const r = perto.dist > RAVINA_LONGE[0] && perto.dist < RAVINA_LONGE[1] ? ravinaDaCabeca(x, z, hash2(i, j, s + 3), semente, base) : null;
    if (r) return r;
  }
  return null;
}

/** A ravina que desce de `(x, z)` à água; `porte` (0..1) é o fundo dela. */
function ravinaDaCabeca(x: number, z: number, porte: number, semente: number, base: ChaoDeBase): Ravina | null {
  const s = sal(S_RAVINA, semente);
  const forca = forcaDoLugar(x, z, semente);
  if (forca < 0.7) return null;
  const xs: number[] = [], topo: number[] = [];
  let chegou = false;
  for (let k = 0; k < RAVINA_PONTOS && !chegou; k++) {
    xs.push(x, z);
    topo.push(base.chao(x, z, semente) + somaLisa(x, z, semente, base));
    const fora = base.fora(x, z, semente);
    // A lagoa apaga o corte: a ravina não passa por ela.
    if (fora.lagoa < FORA_LAGOA) return null;
    chegou = fora.calha < RENTE + 0.4 || foraDaBeira(x, z, semente, base) < 1;
    // Morro abaixo até a água, com voltas.
    medirAgua(x + 1, z, semente, base);
    let gx = -perto.dist;
    medirAgua(x - 1, z, semente, base);
    gx += perto.dist;
    medirAgua(x, z + 1, semente, base);
    let gz = -perto.dist;
    medirAgua(x, z - 1, semente, base);
    gz += perto.dist;
    const l = Math.hypot(gx, gz);
    if (l < 0.3) break;
    medirAgua(x, z, semente, base);
    const a = Math.atan2(gz, gx) + 2.6 * (ruidoValor(x / 9, z / 9, s + 5) - 0.5) * smoothstep(3, 9, perto.dist);
    x += RAVINA_TRECHO * Math.cos(a);
    z += RAVINA_TRECHO * Math.sin(a);
  }
  const n = topo.length;
  if (!chegou || n < 12) return null;
  const alto = (RAVINA_FUNDO[0] + (RAVINA_FUNDO[1] - RAVINA_FUNDO[0]) * porte) * forca;
  const fundo = new Float64Array(n);
  let nivel = Infinity, corte = 0;
  for (let k = 0; k < n; k++) {
    const daCabeca = k * RAVINA_TRECHO, daBoca = (n - 1 - k) * RAVINA_TRECHO;
    nivel = Math.min(topo[k] - alto * smoothstep(0, RAVINA_CABECA, daCabeca) * smoothstep(0, 8, daBoca), nivel - RAVINA_DESCE * RAVINA_TRECHO);
    // Nunca abaixo da boca: o fundo chega à beira por cima.
    fundo[k] = Math.max(nivel, topo[n - 1] + RAVINA_DESCE * daBoca);
    corte = Math.max(corte, topo[k] - fundo[k]);
  }
  // O fundo erguido pela boca pode sair mais alto que o chão, ou a vala ficar rasa: não é ravina.
  if (corte > RAVINA_CORTE || corte < RAVINA_FUNDO[0]) return null;
  return { pontos: Float64Array.from(xs), fundo, topo: Float64Array.from(topo), corte };
}

/** O chão `h` cortado pelas ravinas perto do ponto. */
function comRavinas(h: number, x: number, z: number, semente: number, base: ChaoDeBase): number {
  const ci = Math.floor(x / RAVINA_PASSO), cj = Math.floor(z / RAVINA_PASSO);
  let chao = h, parede = 0;
  for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
    const r = ravinaDaCelula(i, j, semente, base);
    if (!r) continue;
    const p = r.pontos;
    for (let k = 0; k + 1 < r.fundo.length; k++) {
      const ax = p[k * 2], az = p[k * 2 + 1], sx = p[k * 2 + 2] - ax, sz = p[k * 2 + 3] - az;
      if (Math.abs(x - ax) > RAVINA_ALCANCE + RAVINA_TRECHO || Math.abs(z - az) > RAVINA_ALCANCE + RAVINA_TRECHO) continue;
      const t = clamp01(((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz));
      const d = Math.hypot(x - ax - sx * t, z - az - sz * t);
      if (d >= RAVINA_ALCANCE) continue;
      if (parede === 0) parede = RAVINA_PAREDE[0] + (RAVINA_PAREDE[1] - RAVINA_PAREDE[0]) * smoothstep(0.3, 0.7, ruidoValor(x / 7, z / 7, sal(S_RAVINA + 9, semente)));
      const sobe = Math.max(0, d - RAVINA_MEIA);
      chao = Math.min(chao, r.fundo[k] + (r.fundo[k + 1] - r.fundo[k]) * t + sobe * parede * smoothstep(-0.6, 1.2, sobe) * (1 + RAVINA_EMPINA * sobe * sobe));
    }
  }
  return chao;
}

/** O que as formas somam (u) ao chão `base.chao` no ponto; zero com a opção desligada. */
export function formasDoRelevo(x: number, z: number, semente: number, base: ChaoDeBase): number {
  if (!RELEVO_NOVO.ligada) return 0;
  abrirMundo(semente);
  const v = vagaDoPonto(x, z) * 3;
  if (somas[v] === x && somas[v + 1] === z) return somas[v + 2];
  const chao = base.chao(x, z, semente), lisa = somaLisa(x, z, semente, base);
  const rente = foraDaBeira(x, z, semente, base);
  let soma = 0;
  if (rente > 0) {
    const cortado = comRavinas(chao + lisa, x, z, semente, base) - chao - lisa;
    // A ravina também acaba antes da lagoa.
    soma = lisa + (cortado < 0 ? cortado * rente * smoothstep(RENTE, FORA_LAGOA, base.fora(x, z, semente).lagoa) : 0);
  }
  somas[v] = x;
  somas[v + 1] = z;
  somas[v + 2] = soma;
  return soma;
}
