/**
 * O DESVIO DA CORRIDA (operador; docs/guias/desvio.md): quem é sagaz olha uns metros à frente e contorna o
 * que vem, antes de encostar. A cada poucos passos sai daqui a trilha até ali: a que ele faria sem nada na frente, empurrada para o
 * lado só onde precisa. Dela o corpo tira o rumo e, sem passagem, o freio. Não sabe qual é o animal. Puro.
 */
import { distanciaAoEixo as aoEixo } from './contato';
import { pontoEm } from './trajetoria';
import { type Vec2, add, angle, clamp, distance, dot, length, mul, normalized, rotated, sub, v2, wrapPi } from './vec';

/** O desvio de um animal (`desvia`, em `corpos.json`): quem não o tem bate no que vem. */
export interface DadosDoDesvio {
  /** Quanto adiante ele olha (s, na velocidade da corrida). */
  readonly olha_s: number;
  /** A que distância do que barra ele gosta de passar, além do contato (m). No vão estreito, passa rente. */
  readonly folga_m: number;
  /** O freio diante do que não tem passagem (m/s²). */
  readonly freia_m_s2: number;
  /** Quanto o corpo se deita na curva, em partes da inclinação que a segura, e até quanto (graus). */
  readonly deita: number;
  readonly deita_ate: number;
}

/** O que vem por aí e não é chão: um bicho, um animal grande, o golpe de outro. Lugar, raio e para onde vai por segundo. Em px da sim. */
export interface Perigo {
  readonly p: Vec2;
  readonly raio: number;
  readonly vai: Vec2;
}

/** Um obstáculo do chão para este corpo. `raio`: onde ele encosta (px). `pula`: dá para pular por cima. */
export interface NoCaminho {
  readonly a: Vec2;
  readonly b: Vec2;
  readonly raio: number;
  readonly pula: boolean;
}

export interface PedidoDeDesvio {
  readonly de: Vec2;
  /** Para onde ele vai agora (unitário). */
  readonly rumo: Vec2;
  /** A velocidade da corrida (px/s). */
  readonly vel: number;
  readonly pxPorM: number;
  /** Até onde a linha vai (px). */
  readonly ate: number;
  /** Sem passagem na grade, ele a rodeia rente, pelo lado que avança antes? */
  readonly rodeia: boolean;
  /** Para onde ele iria de `p`, com `s` px de linha andados, sem nada na frente, e quanto da linha este rumo anda. */
  segue(p: Vec2, s: number): { mira: Vec2; ao: Vec2 };
  /** O quanto um passo de `dt` s leva o rumo `de` para `para`. */
  vira(de: Vec2, para: Vec2, dt: number): Vec2;
  /** O chão ali o barra (paredão, borda)? */
  barra(p: Vec2): boolean;
  /** O que barra de `a` para `b` é um degrau que ele pula sozinho? */
  degrau(a: Vec2, b: Vec2): boolean;
  /** O que barra a até `VE_DE_LADO_M` da linha, ou a `m` metros dela. */
  obstaculos(m?: number): readonly NoCaminho[];
  readonly perigos: readonly Perigo[];
}

/** O rumo a tomar e quanto da velocidade cabe (1: toda). */
export interface Desviado { readonly mira: Vec2; readonly freio: number }

/** A grade da procura (m): de quanto em quanto ao longo e de lado, e quantas para cada lado. Mais comprida que isto ela não é. */
const AO_LONGO_M = 0.3, AO_LADO_M = 0.12, LADOS = 22, ETAPAS_MAX = 24, FAIXAS = 2 * LADOS + 1;
/** Quantas faixas ele muda por etapa, no máximo: o quanto a trilha se abre. */
const ABRE = 3, ABERTURAS = 2 * ABRE + 1;
/** Mais perto do contato que isto (m) não se planeja passar. */
const RENTE_M = 0.03;
/** Os pesos da escolha: sair da linha, abrir, mudar de abertura, passar perto, pular, passar perto do que se move e ser pego por ele (mais que tudo: só se não há outro lugar). */
const SAI = 1, ABRIR = 0.12, MUDA = 0.5, PERTO = 3, PULA = 1.6, MOVE = 7, BATE = 60;
/** A que distância (m) da trilha ele mira. */
const MIRA_M = 0.75;
/** Em que partes dela ele mira quando a reta até lá corta a quina do que contorna, e o quanto (m) a reta passa do contato. */
const MIRA_ANTES = [1, 0.75, 0.55, 0.4], LIMPA_M = 0.03;
/** Do que se move ele se afasta mais (em partes da folga). */
const FOLGA_DO_VIVO = 1.4;
/** Sem passagem, ele chega a tanto (m) do que barra, e nunca mais devagar que isto (em partes da corrida). */
const CHEGA_M = 0.25, DEVAGAR = 0.22;
/** Parado ali, só volta a andar se couber mais que isto (m): no limite, ele piscava entre parar e galopar. */
const RETOMA_M = 0.2;
/** Se de todo jeito o que se move o pega, e parado ali não, ele cede a tanto da corrida até aquilo passar; a menos que isto (m) já conta como pego. */
const CEDE = 0.2, QUASE_M = 0.15;
/** A curva da linha mais fechada que isto dobra as faixas de dentro umas sobre as outras. */
const DOBRA = 0.8;
/** A cada quantos passos a trilha se refaz, e o cosseno do quanto o pedido vira para refazê-la já. */
const REFAZ = 4, MESMO_RUMO = Math.cos((6 * Math.PI) / 180);

/** Diante do que não tem passagem, a esta distância (m) ele escolhe por que lado o rodeia, rente: os rumos que tenta (rad), quantas etapas olha, quanto (m) tem de avançar para valer a pena e quanto o outro lado tem de ser mais curto para trocar. */
const RODEIA_A_M = 2, AO_LADO = [0, 0.35, 0.7, 1.05, 1.4, 1.75, 2.1] as const, RODEIA_ETAPAS = 30, AVANCA_M = 0.5, TROCA = 0.6, AO_LARGO_M = 0.1;
/** Virando de uma vez, ele guarda ao menos tanto da corrida. */
const NA_VIRADA = 0.45;

const INVALIDO = Infinity;

export class Desvio {
  /** O que vem por aí, posto de fora a cada quadro, uma lista por quem a põe: os bichos são dos golpes; o golpe de outro animal terá a dele. */
  readonly perigos = new Map<string, readonly Perigo[]>();
  /** A trilha de agora (px), a partir dele; vazia, ele segue a linha. */
  trilha: Vec2[] = [];
  /** A trilha não passa: ele freia. */
  semSaida = false;
  /** Ele cede a vez ao que vem de lado. */
  private cede = false;
  /** Sem passagem, ele já parou. */
  private parado = false;
  /** O relevo fecha a linha: o pulo e o contorno dele são do corpo. */
  relevo = false;

  /** O que barra por perto, da última procura (px). */
  private perto: NoCaminho[] = [];
  /** O que se move e chega perto da linha, da última procura (px). */
  private vivos: readonly Perigo[] = [];
  private readonly custo = new Float64Array(FAIXAS * ABERTURAS);
  private readonly seguinte = new Float64Array(FAIXAS * ABERTURAS);
  /** De que abertura cada estado veio, por etapa. */
  private readonly veio = new Int8Array((ETAPAS_MAX + 1) * FAIXAS * ABERTURAS);
  private readonly noPonto = new Float64Array(FAIXAS);

  /** Quantos passos ainda vale a trilha de agora, para onde ele queria ir e a que velocidade (px/s), quando ela foi feita. */
  private espera = 0;
  private queria: Vec2 = { x: 0, y: 0 };
  private vel = 1;
  /** Por que lado ele rodeia o que não tem passagem (0: não rodeia). */
  private lado = 0;

  /** Esquece a trilha: a próxima se faz no passo seguinte. */
  largar(): void {
    this.espera = 0;
    this.livrar();
  }

  private livrar(): void {
    this.trilha = [];
    this.semSaida = this.relevo = this.cede = this.parado = false;
    this.lado = 0;
  }

  rebasear(dx: number, dy: number): void {
    this.perto = this.perto.map((c) => ({ ...c, a: v2(c.a.x - dx, c.a.y - dy), b: v2(c.b.x - dx, c.b.y - dy) }));
    for (const p of this.trilha) {
      p.x -= dx;
      p.y -= dy;
    }
    // (cópias: o ponto é de quem o pôs)
    for (const [quem, lista] of this.perigos) this.perigos.set(quem, lista.map((v) => ({ ...v, p: v2(v.p.x - dx, v.p.y - dy) })));
    this.vivos = [];
  }

  /** O rumo deste passo; `null`, nada na frente, e ele segue como seguia. A trilha se refaz a cada `REFAZ` passos, ou quando o pedido vira. */
  passo(de: Vec2, rumo: Vec2, quer: Vec2, pxPorM: number, pedido: () => PedidoDeDesvio, d: DadosDoDesvio): Desviado | null {
    if (this.espera > 0 && dot(quer, this.queria) > MESMO_RUMO) this.espera--;
    else {
      this.espera = REFAZ - 1;
      this.queria = quer;
      const q = pedido();
      this.vel = q.vel;
      this.procurar(q, d);
    }
    if (!this.trilha.length) return null;
    // O que falta da trilha, a partir de onde ele está nela.
    let i = 0;
    while (i < this.trilha.length - 2 && distance(de, this.trilha[i + 1]) < distance(de, this.trilha[i])) i++;
    const falta = this.trilha.slice(i);
    const resta = Math.max(0, distance(de, this.trilha[this.trilha.length - 1]) / pxPorM - CHEGA_M);
    const mira = this.semCortar(de, falta, pxPorM), para = (a: number): number => clamp((Math.sqrt(2 * d.freia_m_s2 * a) * pxPorM) / this.vel, 0, 1);
    this.parado = this.semSaida && resta <= (this.parado ? RETOMA_M : 0);
    if (this.semSaida) return { mira, freio: this.parado ? 0 : Math.max(DEVAGAR, para(resta)) };
    return { mira, freio: this.cede ? CEDE : this.lado ? clamp(dot(rumo, normalized(sub(mira, de))), NA_VIRADA, 1) : 1 };
  }

  /** O ponto da trilha mais adiante a que a reta não corta a quina do que ele contorna. */
  private semCortar(de: Vec2, trilha: Vec2[], px: number): Vec2 {
    let p = de;
    const fora = (v: Perigo, q: Vec2, t: number): number => Math.hypot(v.p.x + v.vai.x * t - q.x, v.p.y + v.vai.y * t - q.y) - v.raio;
    for (const k of MIRA_ANTES) {
      p = pontoEm(trilha, MIRA_M * px * k) ?? de;
      const solta = this.vivos.every((v) => [0.5, 1].every((t) => fora(v, add(de, mul(sub(p, de), t)), (distance(de, p) * t) / this.vel) > Math.min(LIMPA_M * px, fora(v, de, 0) - 0.1)));
      if (solta && this.perto.every((c) => c.pula || [0.25, 0.5, 0.75, 1].every((t) => aoEixo(add(de, mul(sub(p, de), t)), c) > Math.min(c.raio + LIMPA_M * px, aoEixo(de, c) - 0.1)))) break;
    }
    return p;
  }

  private procurar(q: PedidoDeDesvio, d: DadosDoDesvio): void {
    const px = q.pxPorM, ao = AO_LONGO_M * px, lado = AO_LADO_M * px, folga = d.folga_m * px;
    const etapas = Math.min(ETAPAS_MAX, Math.ceil((d.olha_s * q.vel) / ao), Math.ceil(q.ate / ao));
    if (etapas < 1) return this.livrar();
    const linha = this.semNada(q, etapas, ao);
    // O degrau que ele pula sozinho fica para o pulo: a procura acaba antes dele. O paredão é obstáculo.
    let n = 0, parede = false;
    while (n < etapas && (parede || !q.barra(linha[n + 1]) || !q.degrau(linha[n], linha[n + 1]))) parede = q.barra(linha[++n]) || parede;
    const perto = this.perto = q.obstaculos().filter((c) => passaPerto(linha, c, LADOS * lado + folga + c.raio));
    const vivos = this.vivos = q.perigos.filter((v) => this.encontra(linha, v, q.vel, ao, v.raio + folga * FOLGA_DO_VIVO));
    const livre = !parede && !vivos.length && perto.every((c) => !passaPerto(linha.slice(1, n + 1), c, c.raio + folga));
    this.relevo = parede;
    if (livre || n < 1) return this.livrar();
    // Quem já está encostado pode sair: só não chega mais perto.
    const ali = perto.map((c) => Math.min(RENTE_M * px, aoEixo(q.de, c) - c.raio - 0.3));
    this.custo.fill(INVALIDO);
    // Ele já vem virado: a trilha parte do rumo dele, e não do da linha.
    const torto = wrapPi(angle(q.rumo) - angle(sub(linha[1], linha[0])));
    const k0 = ABRE + Math.round(clamp(Math.tan(clamp(torto, -1.2, 1.2)) * (AO_LONGO_M / AO_LADO_M), -ABRE, ABRE));
    this.custo[LADOS * ABERTURAS + k0] = 0;
    let chega = 0;
    const normais = linha.map((_, i) => { const t = normalized(sub(linha[Math.min(i + 1, etapas)], linha[Math.max(i - 1, 0)])); return { x: -t.y, y: t.x }; });
    for (let i = 1; i <= n; i++) {
      const nrm = normais[i], curva = wrapPi(angle(normais[i]) - angle(normais[i - 1])) / AO_LONGO_M;
      const t = (i * ao) / q.vel;
      for (let j = 0; j < FAIXAS; j++) this.noPonto[j] = NaN;
      const ponto = (j: number): number => {
        const dm = (j - LADOS) * AO_LADO_M, p = { x: linha[i].x + nrm.x * dm * px, y: linha[i].y + nrm.y * dm * px };
        if (dm * curva > DOBRA || ((parede || j !== LADOS) && q.barra(p))) return INVALIDO;
        let c = SAI * dm * dm;
        for (let k = 0; k < perto.length; k++) {
          const o = perto[k], f = aoEixo(p, o) - o.raio;
          if (o.pula) { if (f < 0) c += PULA; continue; }
          if (f < ali[k]) return INVALIDO;
          if (f < folga) c += PERTO * (1 - f / folga) ** 2;
        }
        for (const v of vivos) {
          const f = Math.hypot(v.p.x + v.vai.x * t - p.x, v.p.y + v.vai.y * t - p.y) - v.raio, g = folga * FOLGA_DO_VIVO;
          if (f < g) c += f < 0 ? BATE * (1 - f / px) : MOVE * (1 - f / g) ** 2;
        }
        return c;
      };
      this.seguinte.fill(INVALIDO);
      let algum = false;
      for (let j = 0; j < FAIXAS; j++) for (let k = 0; k < ABERTURAS; k++) {
        const c0 = this.custo[j * ABERTURAS + k];
        if (c0 === INVALIDO) continue;
        for (let k2 = Math.max(0, k - 1); k2 <= Math.min(ABERTURAS - 1, k + 1); k2++) {
          const j2 = j + k2 - ABRE;
          if (j2 < 0 || j2 >= FAIXAS) continue;
          if (Number.isNaN(this.noPonto[j2])) this.noPonto[j2] = ponto(j2);
          const c = c0 + this.noPonto[j2] + ABRIR * (k2 - ABRE) ** 2 + MUDA * (k2 - k) ** 2, e = j2 * ABERTURAS + k2;
          if (c < this.seguinte[e]) {
            this.seguinte[e] = c;
            this.veio[i * FAIXAS * ABERTURAS + e] = k;
            algum = true;
          }
        }
      }
      if (!algum) break;
      this.custo.set(this.seguinte);
      chega = i;
    }
    this.semSaida = chega < n;
    this.cede = false;
    if (!this.semSaida) this.lado = 0;
    else if (q.rodeia && chega * ao < RODEIA_A_M * px) {
      const volta = this.rodear(q, ao);
      this.semSaida = !volta;
      this.trilha = volta ?? [{ ...q.de }, add(q.de, mul(normalized(sub(q.segue(q.de, 0).mira, q.de)), Math.max(1, chega * ao)))];
      return;
    }
    if (chega < 1) {
      this.trilha = [{ ...q.de }, add(q.de, q.rumo)];
      return;
    }
    let e = 0;
    for (let i = 1; i < this.custo.length; i++) if (this.custo[i] < this.custo[e]) e = i;
    const trilha: Vec2[] = [];
    for (let i = chega; i >= 1; i--) {
      const j = Math.floor(e / ABERTURAS), k = e % ABERTURAS, dm = (j - LADOS) * lado;
      trilha.push({ x: linha[i].x + normais[i].x * dm, y: linha[i].y + normais[i].y * dm });
      e = (j - (k - ABRE)) * ABERTURAS + this.veio[i * FAIXAS * ABERTURAS + e];
    }
    trilha.push({ ...q.de });
    this.trilha = trilha.reverse();
    const parado = linha.map(() => q.de);
    this.cede = vivos.some((v) => this.encontra(this.trilha, v, q.vel, ao, v.raio + QUASE_M * px)) && !vivos.some((v) => this.encontra(parado, v, q.vel, ao, v.raio + RENTE_M * px));
  }

  /** O que barra é mais largo que a grade: rente a ele, pelo lado que avança antes; `null`, nenhum avança (de frente para um paredão, um beco). */
  private rodear(q: PedidoDeDesvio, ao: number): Vec2[] | null {
    const quer = normalized(sub(q.segue(q.de, 0).mira, q.de));
    const todos = q.obstaculos(RODEIA_ETAPAS * AO_LONGO_M);
    const livre = (a: Vec2, p: Vec2, largo: number): boolean => !q.barra(p) && !q.barra(mul(add(a, p), 0.5)) && todos.every((c) => c.pula || aoEixo(p, c) > Math.min(c.raio + largo, aoEixo(a, c) - 0.1));
    const por = (l: number, largo = AO_LARGO_M * q.pxPorM): Vec2[] | null => {
      const r: Vec2[] = [{ ...q.de }];
      // onde o que barra o desviou primeiro: é dali que se conta o avanço
      let p = q.de, onde: Vec2 | null = null;
      const avancou = (): boolean => !!onde && dot(sub(p, onde), quer) > AVANCA_M * q.pxPorM;
      for (let i = 0; i < RODEIA_ETAPAS; i++) {
        const g = AO_LADO.find((a) => livre(p, add(p, mul(rotated(quer, a * l), ao)), largo));
        if (g === undefined) break;
        if (g > 0) onde ??= p;
        p = add(p, mul(rotated(quer, g * l), ao));
        r.push(p);
        if (g === 0 && avancou()) return r;
      }
      return avancou() && r.length > RODEIA_ETAPAS ? r : null;
    };
    const mesmo = this.lado || Math.sign(wrapPi(angle(q.rumo) - angle(quer))) || 1, rente = RENTE_M * q.pxPorM, um = por(mesmo) ?? por(mesmo, rente), outro = por(-mesmo) ?? por(-mesmo, rente);
    const troca = !!outro && (!um || outro.length < um.length * (this.lado ? TROCA : 1));
    this.lado = um || outro ? (troca ? -mesmo : mesmo) : 0;
    return troca ? outro : um;
  }

  /** Por onde ele iria sem nada na frente, de `ao` em `ao` px. */
  private semNada(q: PedidoDeDesvio, etapas: number, ao: number): Vec2[] {
    const r: Vec2[] = [{ ...q.de }];
    let p = q.de, rumo = q.rumo, s = 0;
    for (let i = 0; i < etapas; i++) {
      const { mira, ao: t } = q.segue(p, s), para = sub(mira, p);
      if (length(para) > 0.01) rumo = q.vira(rumo, normalized(para), ao / q.vel);
      p = add(p, mul(rumo, ao));
      s += ao * Math.max(0.2, dot(rumo, t));
      r.push(p);
    }
    return r;
  }

  /** O que se move chega a menos de `perto` px dele, na hora em que ele passa? */
  private encontra(linha: readonly Vec2[], v: Perigo, vel: number, ao: number, perto: number): boolean {
    let s = -ao;
    return linha.some((p, i) => {
      // (de lado ele anda mais que uma etapa)
      s += Math.max(ao, i ? distance(p, linha[i - 1]) : 0);
      return Math.hypot(v.p.x + (v.vai.x * s) / vel - p.x, v.p.y + (v.vai.y * s) / vel - p.y) < perto;
    });
  }
}

const passaPerto = (linha: readonly Vec2[], c: NoCaminho, perto: number): boolean => linha.some((p) => aoEixo(p, c) < perto);
