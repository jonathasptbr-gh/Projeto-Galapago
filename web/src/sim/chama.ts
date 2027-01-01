/**
 * O CAMPO DA CHAMA (VF1d): o que o desenho lê do fogo. Só conta, sem regra de jogo e sem nada do desenho:
 *  - `CampoDaChama`: o calor e a altura do que queima em cada célula, macios no espaço e no tempo, e a luz que ele espalha no chão;
 *  - `listarChama`: os pedaços de meia célula que ardem à vista, com a altura do chão e a raiz puxada para o meio do calor;
 *  - `NuvensDeFumaca`: as nuvens, levadas pelo vento da fumaça da regra (`sim/fumaca`); a rasteira só se vê onde a da regra está;
 *  - `ordenarPorFundo`: de trás para a frente, por contagem.
 * O movimento é do fluido e do vértice (`chama_view`): aqui nada anda por quadro.
 */
import type { Fogo } from './fogo';
import { FUMACA_ESCONDE } from './fumaca';
import { type AlturaDoQueQueima, porteDaChama, restaDaCamada as resta } from './chama_altura';
import { ruidoValor } from './mapa/ruido';
import { type Rng, clamp, sementeDaCelula, smoothstep } from './rng';

/** Abaixo disto a célula não tem chama nenhuma. */
const FRIO = 0.004;
/** O calor macio a partir do qual a célula conta como fogo, a brasa do mato miúdo também: ali a fumaça rasteira não nasce. */
const ACESO = 0.05;
/** De quanto a quanto de chama a célula tem base no chão: abaixo, só brasa do mato miúdo ou o pé da árvore, e o fogo não se deita ali. */
const BASE = [0.2, 0.45] as const;
/** A base macia a partir da qual o desenho pinta alguma coisa (`chama_view`): abaixo disto em toda a volta, o pedaço nem entra na lista. */
export const BASE_A_VISTA = 0.1;
/** Raio, em células, de cada uma das passadas que espalham a luz. */
const RAIO_LUZ = 3;
/** Até onde a luz chega além da célula que arde (m). */
export const ALCANCE_DA_LUZ = 3 * RAIO_LUZ;

/** A altura anda a estas partes por segundo: a chama que nasce cresce, e a que perde a árvore desce até o capim, sem salto. */
const SOBE = 1.8, DESCE = 1.1;
/** A altura (m) da planta cuja chama é a mais alta de todas: dali para cima o porte é 1. */
const ADULTA = 5;

type Fonte = Pick<Fogo, 'largura' | 'altura' | 'origem' | 'calor' | 'resta' | 'carga' | 'acesas' | 'quentes'>;

/** De quanto a quanto do que resta a chama baixa: cheia até perto do fim, pois a fagulha leva metade da queima do capim para crescer. */
const ACABA = [0.1, 0.45] as const;
/** A carga de arbusto a partir da qual o mato do chão tem chama própria, mesmo sem planta desenhada na célula. */
const MATO_BAIXO = 0.3;
/** A chama baixa desse mato: entre quanto e quanto, conforme a moita, e o tamanho das moitas (células). Arde aos montes, com carvão no meio. */
const MOITA = { de: 0.2, ate: 0.325, cada: 1.3 } as const;
/** A chama baixa do chão da célula `i`, que é a mesma na janela que anda. */
function chamaDoMato(f: Fonte, i: number, resta: number): number {
  if (!(f.carga.arbusto[i] > MATO_BAIXO)) return 0.13 * smoothstep(0, 0.3, resta);
  const x = f.origem[0] + (i % f.largura), z = f.origem[1] + Math.floor(i / f.largura);
  // Até o último segundo, pois ele fere enquanto arde.
  return (MOITA.de + (MOITA.ate - MOITA.de) * smoothstep(0.25, 0.75, ruidoValor(x / MOITA.cada, z / MOITA.cada, 53))) * smoothstep(0, 0.02, resta);
}

/** Quanto de chama a célula mostra: cresce com o calor, fica cheia enquanto há o que queimar e deixa um resto baixo até o combustível acabar. `soChao`: a do capim, com as plantas à parte (`chama_planta`). */
export function forcaDaChama(f: Fonte, i: number, soChao = true): number {
  if (!(f.calor[i] > 0)) return 0;
  // O chão só arde alto enquanto há capim: depois, no chão da mata e da charneca fica uma chama baixa, aos montes, enquanto o mato arde (e fere), no resto só brasa. Quem queima alto é a planta (`chama_planta`).
  const capim = resta(f, 'capim', i), mato = resta(f, 'arbusto', i), arvore = resta(f, 'arvore', i);
  if (!soChao) {
    const moita = f.carga.arbusto[i] > MATO_BAIXO ? mato : 0;
    return Math.max(smoothstep(...ACABA, capim), 0.9 * smoothstep(...ACABA, moita), smoothstep(...ACABA, arvore), 0.27 * smoothstep(0, 0.25, Math.max(capim, moita, arvore))) * Math.min(1, 0.21 + f.calor[i]);
  }
  const cheia = smoothstep(ACABA[0], ACABA[1], capim), fim = 0.16 * smoothstep(0, 0.2, capim), baixa = mato > 0 ? chamaDoMato(f, i, mato) : 0, pe = 0.1 * smoothstep(0, 0.2, arvore);
  return Math.max(cheia, fim, baixa, pe) * Math.min(1, 0.21 + f.calor[i]);
}

/** Quanto de luz e de fumaça a chama dá pela altura (m) do que queima: 1 na árvore, um quarto no gramado. */
export const forteDe = (h: number): number => Math.sqrt(Math.min(1, h / ADULTA));

export class CampoDaChama {
  readonly calor: Float32Array;
  readonly macio: Float32Array;
  /** A altura (m) da planta que arde em cada célula, macia só no tempo. */
  readonly planta: Float32Array;
  /** A mesma, macia também no espaço: em volta da mais alta, a dela pesa mais. */
  readonly alta: Float32Array;
  /** Quanto de luz e de fumaça a célula dá: o calor macio pela altura do que arde. */
  readonly brilho: Float32Array;
  /** R: calor macio; G: a base, o fogo deitado no chão; B: luz no chão. Um texel por célula. */
  readonly pixels: Uint8Array;
  /** A caixa com calor, em células: [x0, z0, x1, z1), vazia sem fogo. */
  readonly caixa: [number, number, number, number] = [0, 0, 0, 0];
  /** A soma do calor macio, por porte: quanta fumaça sai. */
  total = 0;
  private readonly luz: Float32Array;
  private readonly aux: Float32Array;
  /** O que as plantas somam de luz e de fumaça. */
  readonly acima: Float32Array;
  /** A base que o arbusto de cada célula acende no chão (0..1): arde muito depois do capim. */
  readonly sob: Float32Array;
  /** 1 onde há base à vista na célula ou em alguma vizinha: fora dali o pedaço do chão não pintaria nada. */
  readonly pertoDaBase: Uint8Array;
  /** Quanto a chama de cada célula se deita no chão, antes de amaciar. */
  private readonly deita: Float32Array;
  /** ENSAIO: a base macia, sem passar pelos 8 bits. */
  readonly base: Float32Array;
  /** A altura que a da planta de cada célula busca. */
  private readonly busca: Float32Array;

  constructor(readonly largura: number, readonly altura: number, readonly origem: readonly [number, number]) {
    const n = largura * altura;
    this.calor = new Float32Array(n);
    this.macio = new Float32Array(n);
    this.alta = new Float32Array(n);
    this.brilho = new Float32Array(n);
    this.planta = new Float32Array(n);
    this.busca = new Float32Array(n);
    this.luz = new Float32Array(n);
    this.aux = new Float32Array(n);
    this.acima = new Float32Array(n);
    this.sob = new Float32Array(n);
    this.pertoDaBase = new Uint8Array(n);
    this.deita = new Float32Array(n);
    this.base = new Float32Array(n);
    this.pixels = new Uint8Array(n * 4);
  }

  get vazio(): boolean {
    return this.caixa[2] <= this.caixa[0];
  }

  /** A janela andou: o calor que já ardia continua no mesmo lugar do mundo. */
  herdar(antes: CampoDaChama): void {
    const dx = this.origem[0] - antes.origem[0], dz = this.origem[1] - antes.origem[1], [x0, z0, x1, z1] = antes.caixa, c = this.caixa;
    c[0] = clamp(x0 - dx, 1, this.largura - 1); c[2] = clamp(x1 - dx, 1, this.largura - 1);
    c[1] = clamp(z0 - dz, 1, this.altura - 1); c[3] = clamp(z1 - dz, 1, this.altura - 1);
    for (let z = c[1]; z < c[3]; z++) for (let x = c[0]; x < c[2]; x++) {
      const i = z * this.largura + x, j = (z + dz) * antes.largura + x + dx;
      this.calor[i] = antes.calor[j];
      this.planta[i] = antes.planta[j];
    }
  }

  /** Um passo de `dt` s. Com `luz` (Natural), o chão e o que as plantas somam; sem (Artístico), só o que cada célula arde, planta inclusive, e a altura dela. */
  passo(fogo: Fonte, plantas: Pick<AlturaDoQueQueima, 'medir'>, dt: number, luz = true): void {
    const { largura: L, altura: A, calor, macio, alta, brilho, planta, busca, deita, pertoDaBase, aux: alvo, caixa } = this;
    let [x0, z0, x1, z1] = caixa;
    if (x1 <= x0) { x0 = L; z0 = A; x1 = 0; z1 = 0; }
    const acesas: number[] = [];
    for (const i of fogo.quentes()) {
      const x = i % L, z = (i - x) / L;
      // Na borda da grade não há vizinha para ler: ali não se mostra chama, nem fica calor preso fora da caixa.
      if (!(fogo.calor[i] > 0) || x < 1 || z < 1 || x > L - 2 || z > A - 2) continue;
      acesas.push(i);
      if (x < x0) x0 = x;
      if (x >= x1) x1 = x + 1;
      if (z < z0) z0 = z;
      if (z >= z1) z1 = z + 1;
    }
    this.limpar(caixa);
    this.total = 0;
    if (x1 <= x0) { caixa.fill(0); return; }
    for (let z = z0; z < z1; z++) for (const v of [alvo, busca]) v.fill(0, z * L + x0, z * L + x1);
    for (const i of acesas) alvo[i] = forcaDaChama(fogo, i, luz);
    plantas.medir(fogo, acesas, busca, luz);
    const k = 1 - Math.exp(-dt * 5), sobe = 1 - Math.exp(-dt * SOBE), desce = 1 - Math.exp(-dt * DESCE);
    let a0 = L, b0 = A, a1 = 0, b1 = 0;
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      const i = z * L + x, v = calor[i] + (alvo[i] - calor[i]) * k;
      calor[i] = v < FRIO && alvo[i] === 0 ? 0 : v;
      deita[i] = calor[i] ? Math.max(calor[i] * smoothstep(BASE[0], BASE[1], calor[i]), this.sob[i]) : 0;
      planta[i] = calor[i] ? planta[i] + (busca[i] - planta[i]) * (busca[i] > planta[i] ? sobe : desce) : 0;
      if (!calor[i]) continue;
      if (x < a0) a0 = x;
      if (x >= a1) a1 = x + 1;
      if (z < b0) b0 = z;
      if (z >= b1) b1 = z + 1;
    }
    if (a1 <= a0) { caixa.fill(0); return; }
    if (!luz) { caixa[0] = a0; caixa[1] = b0; caixa[2] = a1; caixa[3] = b1; return; }
    // A volta que o macio alcança, sem a borda da grade.
    caixa[0] = Math.max(1, a0 - 1); caixa[1] = Math.max(1, b0 - 1); caixa[2] = Math.min(L - 1, a1 + 1); caixa[3] = Math.min(A - 1, b1 + 1);
    for (let z = caixa[1]; z < caixa[3]; z++) for (let x = caixa[0]; x < caixa[2]; x++) {
      const o = z * L + x;
      let c = 0, p = 0, h = 0, s = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const i = o + b * L + a;
        if (!calor[i]) continue;
        const peso = (a ? 1 : 2) * (b ? 1 : 2), w = peso * calor[i];
        c += w;
        s += peso * deita[i];
        p += w * planta[i];
        h += w * planta[i] * planta[i];
      }
      // Um foco sozinho já arde inteiro; a massa grande não passa de 1.
      macio[o] = 1 - Math.exp(-0.15 * c);
      const base = (1 - Math.exp(-0.15 * s)) * 255;
      this.pixels[o * 4 + 1] = base;
      this.base[o] = base / 255;
      if (this.pixels[o * 4 + 1] >= 255 * BASE_A_VISTA) for (let b = -L; b <= L; b += L) pertoDaBase.fill(1, o + b - 1, o + b + 2);
      alta[o] = p > 0 ? h / p : 0;
      this.total += brilho[o] = macio[o] * (0.6 + forteDe(alta[o])) + 0.3 * this.acima[o];
    }
    this.espalharLuz();
  }

  private espalharLuz(): void {
    const { largura: L, altura: A, caixa, luz, aux, macio, brilho, pixels } = this, R = 3 * RAIO_LUZ;
    const x0 = Math.max(0, caixa[0] - R), z0 = Math.max(0, caixa[1] - R), x1 = Math.min(L, caixa[2] + R), z1 = Math.min(A, caixa[3] + R);
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) luz[z * L + x] = brilho[z * L + x];
    // Três médias seguidas em cada eixo: quase um sino, sem os degraus da célula.
    for (let n = 0; n < 3; n++) {
      for (let z = z0; z < z1; z++) media(luz, aux, z * L + x0, 1, x1 - x0);
      for (let x = x0; x < x1; x++) media(aux, luz, z0 * L + x, L, z1 - z0);
    }
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      const i = z * L + x;
      pixels[i * 4] = macio[i] * 255;
      pixels[i * 4 + 2] = Math.min(255, luz[i] * 300);
    }
  }

  private limpar([x0, z0, x1, z1]: readonly number[]): void {
    const L = this.largura, R = 3 * RAIO_LUZ;
    if (x1 <= x0) return;
    for (let z = Math.max(0, z0 - R); z < Math.min(this.altura, z1 + R); z++) {
      const a = z * L + Math.max(0, x0 - R), b = z * L + Math.min(L, x1 + R);
      this.macio.fill(0, a, b);
      this.alta.fill(0, a, b);
      this.brilho.fill(0, a, b);
      this.pertoDaBase.fill(0, a, b);
      this.base.fill(0, a, b);
      this.pixels.fill(0, a * 4, b * 4);
    }
  }
}

/** A média corrida de raio `RAIO_LUZ` de uma fila de `n` células, `passo` a `passo`; fora dela, zero. */
function media(de: Float32Array, para: Float32Array, inicio: number, passo: number, n: number): void {
  const k = 1 / (2 * RAIO_LUZ + 1);
  let s = 0;
  for (let i = 0; i < Math.min(n, RAIO_LUZ); i++) s += de[inicio + i * passo];
  for (let i = 0; i < n; i++) {
    if (i + RAIO_LUZ < n) s += de[inicio + (i + RAIO_LUZ) * passo];
    para[inicio + i * passo] = s * k;
    if (i >= RAIO_LUZ) s -= de[inicio + (i - RAIO_LUZ) * passo];
  }
}

/** Números por pedaço na lista: centro (x, y, z), lados (sx, sz), inclinação do chão (gx, gz), altura da planta que arde, ânimo, semente, ladrilho, torção do chão. */
export const CAMPOS = 12;
/** O ladrilho num número só: a meia célula em x e em z, a partir da base, cada uma somada à metade disto (exato em 32 bits). */
export const LADRILHOS = 2048;

/** O chão das chamas: a altura nos cantos das células, lida uma vez por canto. */
export class ChaoDaChama {
  private readonly cantos: Float32Array;
  constructor(private readonly largura: number, altura: number, private readonly origem: readonly [number, number], private readonly alturaEm: (x: number, z: number) => number) {
    this.cantos = new Float32Array((largura + 1) * (altura + 1)).fill(NaN);
  }
  /** O chão mudou: relê. */
  esquecer(): void {
    this.cantos.fill(NaN);
  }
  canto(x: number, z: number): number {
    const i = z * (this.largura + 1) + x, h = this.cantos[i];
    return h === h ? h : (this.cantos[i] = this.alturaEm(this.origem[0] + x, this.origem[1] + z));
  }
}

/**
 * Puxa a raiz para o meio do calor, num eixo: `a`, `q` e `b` são o calor da vizinha, da célula e da outra vizinha. Onde ele é uma
 * ponta (foco) ou uma crista (cordão) as raízes se juntam numa massa só, em vez de um anel. Devolve quanto aperta e quanto desloca.
 */
export function juntaDaRaiz(a: number, q: number, b: number): { aperta: number; desloca: number } {
  return { aperta: 0.6 * clamp((q - (a + b) / 2) * 3.2, 0, 1), desloca: clamp((b - a) * 0.9, -0.4, 0.4) };
}

/**
 * Os pedaços que ardem (meia célula de lado, ou a célula `inteira`), em metros a partir de `base`; devolve quantos couberam em `para`.
 * `aVista(x, y, z)` decide, já em metros a partir de `base`.
 */
export function listarChama(campo: CampoDaChama, chao: ChaoDaChama, tempo: number, base: readonly [number, number, number], aVista: (x: number, y: number, z: number) => boolean, para: Float32Array, inteira = false): number {
  const { largura: L, macio, alta, caixa } = campo, [ox, oz] = campo.origem, cabem = Math.floor(para.length / CAMPOS);
  let n = 0;
  for (let z = caixa[1]; z < caixa[3]; z++) for (let x = caixa[0]; x < caixa[2]; x++) {
    const o = z * L + x, q = macio[o];
    // O desenho lê a base entre os centros das células: sem ela em toda a volta, o pedaço não pintaria nada.
    if (q < ACESO || !campo.pertoDaBase[o]) continue;
    const wx = ox + x, wz = oz + z, bx = wx - base[0], bz = wz - base[2];
    const h00 = chao.canto(x, z) - base[1], h10 = chao.canto(x + 1, z) - base[1], h01 = chao.canto(x, z + 1) - base[1], h11 = chao.canto(x + 1, z + 1) - base[1];
    if (!aVista(bx + 0.5, (h00 + h11) / 2, bz + 0.5)) continue;
    const jx = juntaDaRaiz(macio[o - 1], q, macio[o + 1]), jz = juntaDaRaiz(macio[o - L], q, macio[o + L]);
    const animo = 0.4 + 1.15 * smoothstep(0.3, 0.72, ruidoValor(wx * 0.31 + tempo * 0.22, wz * 0.31 - tempo * 0.17, 13));
    for (let k = 0; k < (inteira ? 1 : 4); k++) {
      if (n >= cabem) return n;
      const fx = inteira ? 0 : (k & 1) * 0.5 - 0.25, fz = inteira ? 0 : (k >> 1) * 0.5 - 0.25, lado = inteira ? 1 : 0.5;
      const u = 0.5 + fx * (1 - jx.aperta) + jx.desloca, v = 0.5 + fz * (1 - jz.aperta) + jz.desloca, p = n++ * CAMPOS;
      const gx = (h10 - h00) * (1 - v) + (h11 - h01) * v, gz = (h01 - h00) * (1 - u) + (h11 - h10) * u;
      para[p] = bx + u;
      para[p + 1] = h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v;
      para[p + 2] = bz + v;
      para[p + 3] = lado * (1 - jx.aperta);
      para[p + 4] = lado * (1 - jz.aperta);
      para[p + 5] = clamp(gx, -4, 4);
      para[p + 6] = clamp(gz, -4, 4);
      para[p + 7] = alta[o];
      para[p + 8] = animo;
      para[p + 9] = sementeDaCelula(wx * 2 + (k & 1), wz * 2 + (k >> 1), 11) / 4294967296;
      // O leito não segue a raiz: ladrilha o chão, para ser um só de uma célula à outra.
      para[p + 10] = (bx * 2 + (k & 1) + LADRILHOS / 2) * LADRILHOS + bz * 2 + (k >> 1) + LADRILHOS / 2;
      para[p + 11] = h00 - h10 - h01 + h11;
    }
  }
  return n;
}

/** Uma nuvem de fumaça: onde estava no último passo e como anda. */
export interface Nuvem {
  x: number; readonly y: number; z: number;
  /** Quando nasceu e o último passo dela, no relógio de quem as guarda. */
  readonly em: number;
  visto: number;
  readonly vida: number;
  vx: number; readonly vy: number; vz: number;
  /** Quanto do vento a leva e para que lado se abre (m/s). */
  readonly leva: number; readonly abreX: number; readonly abreZ: number;
  readonly r0: number; readonly r1: number;
  readonly forca: number;
  readonly semente: number;
  /** A que fica rente ao chão: só se vê onde a fumaça da regra está. */
  readonly rasteira: boolean;
  /** A rasteira e a alta: ficam no ar muito depois da comum. */
  readonly dura: boolean;
  /** Quanto dela se vê (0..1). */
  densa: number;
}
/** O ar em que a fumaça anda: em volta de que ponto a rasteira cobre o chão, para onde ela vai (m/s) e quanta a da regra tem no ponto (0..1). */
export interface ArDaFumaca {
  readonly foco: { readonly x: number; readonly z: number };
  leva(x: number, z: number): { readonly x: number; readonly y: number };
  regra(x: number, z: number): number;
}
/** A subida perde força com a altura (por segundo). */
const CANSA = 0.16;
export const MAX_NUVENS = 340;
/** O chão que uma nuvem que dura guarda só para si (raio, m). */
const LUGAR = 2.3;
/** A rasteira nasce onde não há outra a menos disto (m): com poucas no ar e, no incêndio que enche a tela, com muitas. */
const VAO = 2.6, VAO_CHEIO = 3.1, CHEIO = [60, 140] as const;
/** Em volta do foco, o chão que ela cobre: o lado do quadrado, em casas de 2 m, e quantas olha por passo (todas, em dez passos). */
const CASAS = 24, OLHA = 58;
/** O lado da grade em que se procura a vizinha. */
const LADO_CASAS = 16;
/** A partir desta parte da vida a que dura se desfaz e já não guarda o lugar. */
const VELHA = 0.7;
/** Da fumaça da regra, quanto a rasteira começa a mostrar e com quanto aparece inteira: antes de ela espantar, e onde esconde. */
const REGRA_VISTA = [0.08, FUMACA_ESCONDE] as const;

export class NuvensDeFumaca {
  readonly vivas: Nuvem[] = [];
  private sobra = 0;
  private vez = 0;
  /** A primeira nuvem de cada casa de `VAO_CHEIO` m em volta do foco e a seguinte de cada uma, contadas de 1 (0: acabou). */
  private readonly casas = new Uint16Array(LADO_CASAS * LADO_CASAS);
  private readonly seguinte = new Uint16Array(MAX_NUVENS + 1);
  constructor(private readonly sorte: Rng) {}

  /** A casa do ponto na linha ou na coluna; quem passa da borda conta na última. */
  private casaDe(v: number, foco: number): number {
    return clamp(Math.floor((v - foco) / VAO_CHEIO) + LADO_CASAS / 2, 0, LADO_CASAS - 1);
  }

  /** Há uma do mesmo feitio, das que duram e já entraram nas casas, a menos de `perto` m (até `VAO_CHEIO`): o ar parado não empilha fumaça. */
  private haOutra(x: number, z: number, rasteira: boolean, perto: number, foco: ArDaFumaca['foco']): boolean {
    const a = this.casaDe(x, foco.x), b = this.casaDe(z, foco.z);
    for (let l = Math.max(0, b - 1); l <= Math.min(LADO_CASAS - 1, b + 1); l++) for (let c = Math.max(0, a - 1); c <= Math.min(LADO_CASAS - 1, a + 1); c++) {
      for (let k = this.casas[l * LADO_CASAS + c]; k; k = this.seguinte[k]) {
        const o = this.vivas[k - 1];
        if (o.rasteira === rasteira && (o.x - x) ** 2 + (o.z - z) ** 2 < perto * perto) return true;
      }
    }
    return false;
  }

  /** A `i` entra na casa dela, se é das que guardam o lugar. */
  private guardar(i: number, tempo: number, foco: ArDaFumaca['foco']): void {
    const n = this.vivas[i];
    if (!n.dura || tempo - n.em >= VELHA * n.vida) return;
    const casa = this.casaDe(n.z, foco.z) * LADO_CASAS + this.casaDe(n.x, foco.x);
    this.seguinte[i + 1] = this.casas[casa];
    this.casas[casa] = i + 1;
  }

  /** Quanto a rasteira se vê no ponto: tanto quanto a da regra, e nada longe do foco, onde só ocuparia lugar. */
  private rasteiraEm(x: number, z: number, { foco, regra }: ArDaFumaca): number {
    return Math.max(Math.abs(x - foco.x), Math.abs(z - foco.z)) > CASAS + 3 ? 0 : smoothstep(...REGRA_VISTA, regra(x, z));
  }

  /** A rasteira nasce onde a fumaça da regra está e nenhuma cobre, longe do fogo ou depois dele: em volta do foco, o que esconde e espanta se vê. */
  private cobrir(campo: CampoDaChama, chao: ChaoDaChama, ar: ArDaFumaca, tempo: number): void {
    const { vivas, sorte } = this, { foco } = ar, { macio, largura: L, altura: A, origem } = campo;
    let rasteiras = 0;
    for (const n of vivas) if (n.rasteira) rasteiras++;
    const vao = VAO + (VAO_CHEIO - VAO) * smoothstep(...CHEIO, rasteiras);
    for (let k = 0; k < OLHA; k++) {
      // Aos saltos (173 não tem divisor comum com as casas), para não nascer em fila.
      const casa = (this.vez * 173) % (CASAS * CASAS), x = 2 * (Math.floor(foco.x / 2) - CASAS / 2 + (casa % CASAS) + sorte.next()), z = 2 * (Math.floor(foco.z / 2) - CASAS / 2 + Math.floor(casa / CASAS) + sorte.next());
      this.vez = (this.vez + 1) % (CASAS * CASAS);
      const cx = Math.floor(x - origem[0]), cz = Math.floor(z - origem[1]);
      if (vivas.length >= MAX_NUVENS || cx < 0 || cz < 0 || cx >= L || cz >= A || macio[cz * L + cx] > ACESO) continue;
      if (this.rasteiraEm(x, z, ar) < 0.2 || this.haOutra(x, z, true, vao, foco)) continue;
      const v = ar.leva(x, z), lado = sorte.range(0, 2 * Math.PI), abre = sorte.range(0, 0.15), abreX = Math.cos(lado) * abre, abreZ = Math.sin(lado) * abre;
      vivas.push({
        x, z, y: chao.canto(cx, cz) + sorte.range(0.4, 0.9), em: tempo, visto: tempo, vida: sorte.range(11, 17), vx: v.x + abreX, vz: v.y + abreZ, vy: sorte.range(0.08, 0.26), leva: 1, abreX, abreZ,
        r0: sorte.range(0.6, 0.9), r1: sorte.range(1.9, 2.5), forca: sorte.range(0.6, 0.85), semente: sorte.next(), rasteira: true, dura: true, densa: 0,
      });
      this.guardar(vivas.length - 1, tempo, foco);
    }
  }

  /** Leva as nuvens por `dt` s, tira as que acabaram e solta as novas sobre o campo que arde. */
  passo(campo: CampoDaChama, chao: ChaoDaChama, ar: ArDaFumaca, tempo: number, dt: number): void {
    const { vivas, sorte } = this, segue = 1 - Math.exp(-dt * 1.5), mostra = 1 - Math.exp(-dt * 2.5);
    this.casas.fill(0);
    // Da mais velha à mais nova: cada uma só acha as que chegaram antes dela, e é ela que cede.
    let ficam = 0;
    for (const n of vivas) {
      const quanto = n.dura && this.haOutra(n.x, n.z, n.rasteira, LUGAR, ar.foco) ? 0 : n.rasteira ? this.rasteiraEm(n.x, n.z, ar) : 1;
      if (tempo - n.em >= n.vida || (quanto === 0 && n.densa < 0.02)) continue;
      n.x += n.vx * (tempo - n.visto);
      n.z += n.vz * (tempo - n.visto);
      n.visto = tempo;
      const v = ar.leva(n.x, n.z);
      n.vx += (v.x * n.leva + n.abreX - n.vx) * segue;
      n.vz += (v.y * n.leva + n.abreZ - n.vz) * segue;
      n.densa += (quanto - n.densa) * mostra;
      vivas[ficam] = n;
      this.guardar(ficam++, tempo, ar.foco);
    }
    vivas.length = ficam;
    this.cobrir(campo, chao, ar, tempo);
    if (campo.vazio || campo.total <= 0) { this.sobra = 0; return; }
    const { total, macio, alta, brilho, largura: L, caixa, origem } = campo;
    // No vento a alta se espalha por mais céu: sai mais, para não virar tufo solto.
    const sopro = ar.leva(origem[0] + (caixa[0] + caixa[2]) / 2, origem[1] + (caixa[1] + caixa[3]) / 2), ralo = 1 + Math.min(1, Math.hypot(sopro.x, sopro.y) / 6);
    // O foco pequeno solta nuvem pequena: a do incêndio o cobriria inteiro.
    const junto = 0.65 + 0.35 * smoothstep(20, 150, total), comuns = Math.min(38, 1.5 + total * 0.1), altas = Math.min(3, 0.4 + total * 0.04) * ralo;
    this.sobra += dt * (comuns + altas) * Math.min(1, total * 0.8);
    for (; this.sobra >= 1; this.sobra--) {
      if (vivas.length >= MAX_NUVENS) continue;
      // A célula sai pelo peso do calor dela.
      let k = sorte.next() * total, em = -1;
      for (let z = caixa[1]; z < caixa[3] && k > 0; z++) for (let x = caixa[0]; x < caixa[2] && k > 0; x++) {
        const o = z * L + x;
        if (brilho[o] > 0) { k -= brilho[o]; em = o; }
      }
      if (em < 0) continue;
      const cx = em % L, cz = (em - cx) / L, x = origem[0] + cx, z = origem[1] + cz;
      // Aos golpes, e não uma cortina: há trechos do fogo que não fumegam.
      const golpe = ruidoValor(x * 0.4 + tempo * 0.35, z * 0.4, 29);
      if (golpe < 0.34) continue;
      // Do fogo saem duas: a que some logo acima dele e a alta, que fica no céu.
      const sobeAlta = sorte.next() * (comuns + altas) < altas, lado = sorte.range(0, 2 * Math.PI), abre = sorte.range(0.1, 0.4);
      // A que some logo se segura no calor; a alta anda com a da regra.
      const leva = sobeAlta ? sorte.range(0.85, 1.15) : sorte.range(0.4, 0.6), nx = x + sorte.next(), nz = z + sorte.next(), v = ar.leva(nx, nz), abreX = Math.cos(lado) * abre, abreZ = Math.sin(lado) * abre;
      // Ela nasce dentro da chama, entre o pé e a ponta das línguas comuns, e do tamanho do fogo.
      const forte = forteDe(alta[em]), porte = porteDaChama(alta[em]);
      vivas.push({
        x: nx, z: nz, y: chao.canto(cx, cz) + sorte.range(0.2, 0.95) * porte, em: tempo, visto: tempo, vida: sobeAlta ? sorte.range(16, 24) : sorte.range(3.2, 5),
        // Ela nasce devagar, no calor, e o vento a pega em seguida.
        vx: 0.4 * v.x + abreX, vz: 0.4 * v.y + abreZ, vy: sobeAlta ? sorte.range(1.5, 2.1) : sorte.range(0.85, 1.35) * (0.6 + 0.6 * forte), leva, abreX, abreZ,
        r0: sorte.range(0.3, 0.45) * (0.6 + 0.5 * forte), r1: (sobeAlta ? sorte.range(1.9, 2.6) : sorte.range(1.2, 1.95)) * (0.55 + 0.75 * forte) * junto,
        forca: (0.3 + 0.75 * forte) * (0.5 + 0.5 * macio[em]) * smoothstep(0.3, 0.65, golpe), semente: sorte.next(), rasteira: false, dura: sobeAlta, densa: 1,
      });
    }
  }
}

/** Onde a nuvem está no instante `tempo`, em metros de mundo, o raio e quanto ela já se desfez (`idade`, 0..1). */
export function nuvemEm(n: Nuvem, tempo: number, em: { x: number; y: number; z: number; r: number; idade: number }): void {
  const t = tempo - n.em, u = clamp(t / n.vida, 0, 1), desde = tempo - n.visto;
  em.x = n.x + n.vx * desde;
  em.z = n.z + n.vz * desde;
  em.y = n.y + (n.vy * (1 - Math.exp(-CANSA * t))) / CANSA;
  // O tamanho vem com o tempo no ar, e não com a parte da vida: perto do fogo a que dura é igual à que some.
  em.r = n.r0 + (n.r1 - n.r0) * (1 - Math.exp(-0.6 * t));
  // A que dura se abre como a comum, para no meio do caminho e só no fim se desfaz.
  em.idade = n.dura ? Math.max(Math.min(t / 4, 0.28), u * u) : u;
}

const FAIXAS = 512, conta = new Uint32Array(FAIXAS + 1);
/** `ordem` recebe 0..n−1 do menor `fundo` ao maior (de trás para a frente, com o fundo medido na direção do olho). */
export function ordenarPorFundo(fundo: Float32Array, n: number, ordem: Uint32Array): void {
  let a = Infinity, b = -Infinity;
  for (let i = 0; i < n; i++) { const f = fundo[i]; if (f < a) a = f; if (f > b) b = f; }
  const k = b > a ? (FAIXAS - 1) / (b - a) : 0;
  conta.fill(0);
  for (let i = 0; i < n; i++) conta[Math.floor((fundo[i] - a) * k) + 1]++;
  for (let i = 1; i <= FAIXAS; i++) conta[i] += conta[i - 1];
  for (let i = 0; i < n; i++) ordem[conta[Math.floor((fundo[i] - a) * k)]++] = i;
}
