/**
 * O QUE ANDA NO AR (R22) — LÓGICA PURA: a névoa do vento e tudo o que ele leva.
 *
 * - **Véus** (`VeusDoVento`): o vento forte aparece como névoa — poucas
 *   fitas LARGAS (metros, não px), de corpo ralo e esgarçado, que correm no
 *   rumo do vento, alargam e somem. Nenhuma é um traço marcado (operador, R56).
 * - **Soltas** (`SoltasNoVento`): folha e lâmina de grama na MESMA mecânica.
 *   Cada uma é puxada para a velocidade do ar (fundo + rajada + sopro do pulo),
 *   cai no seu peso, vaivém de lado, sobe na rajada e pousa. Muda só o que ela
 *   é: peso, tamanho, cor e de onde sai.
 *   - SEM ORDEM (operador, R57): a faixa da rajada anda mais devagar que o ar
 *     dela; com todas iguais, as folhas se juntavam na frente e iam em linha.
 *     Por isso cada uma sente a faixa adiantada ou atrasada (`desloca`), leva a
 *     sua parte do ar (`leva`), com a sua pressa (`arrasto`) e o seu desvio.
 *   - A FOLHA sai da copa de uma árvore: a quantidade no ar é a soma das copas
 *     em volta × a estação (`intensidade`), e ela nunca passa da altura de onde
 *     caiu acima do chão (nem da copa de onde saiu). Sem árvore, sem folha.
 *   - A GRAMA sai do campo, só onde a rajada passa, rente ao chão.
 *
 * Orçamento fixo, determinístico (`Rng`), sem `three` nem DOM; as posições são
 * de mundo em 64 bits e o desenho (`ar_vento_view.ts`) as lê relativas ao foco.
 * Números: `dados/vento_visivel.json` (`veus`, `soltas`).
 */
import { Rng, clamp, clamp01, smoothstep } from './rng';
import { soproEm, velocidadeDoSopro } from './sopro';
import { rajadaEm } from './vento_porte';
import { misturaDeEstacao } from './tempo';
import { ventoVisivelEm, type AmostraChao, type VentoDoQuadro } from './vento_visivel';
import { FOLHAGENS } from './folhas_especie';
import { MEDIA_DO_ATLAS } from './folha_cartao';
import { estiloQuente, type ParamsEstiloGrama } from './grama_estilo';
import { quandoCai } from './mapa/folhas_chao';
import { soltaFolha, type CopaDaFolha } from './folhas_queda';
import dados from '../../../dados/vento_visivel.json';

const V = dados.veus;
const S = dados.soltas;

export type LeChao = (x: number, z: number) => AmostraChao | null;
/** Só a altura do que se vê (chão ou lâmina); `null` fora da janela. Bem mais barata que `LeChao`. */
export type LeAltura = (x: number, z: number) => number | null;

/** Onde se lê a rajada de quem a sente `desloca` m adiante no rumo do vento. */
function adiante(v: VentoDoQuadro, x: number, z: number, desloca: number): { x: number; z: number } {
  const l = Math.hypot(v.dirX, v.dirZ);
  return l > 1e-6 ? { x: x + (v.dirX / l) * desloca, z: z + (v.dirZ / l) * desloca } : { x, z };
}

/** A velocidade do ar (m/s) num ponto: fundo + rajada (lida `desloca` m adiante) no rumo do vento, mais o sopro do pulo. */
export function arEm(v: VentoDoQuadro, x: number, z: number, desloca = 0): { x: number; z: number; rajada: number } {
  const l = Math.hypot(v.dirX, v.dirZ);
  const p = adiante(v, x, z, desloca);
  const rajada = rajadaEm(v.bandas, p.x, p.z);
  const vel = l > 1e-6 ? (S.fundo_ms * Math.max(0, v.base) + S.rajada_ms * rajada) / l : 0;
  const s = soproEm(v.sopro, x, z);
  const f = velocidadeDoSopro(v.sopro[4]);
  return { x: v.dirX * vel + s.x * f, z: v.dirZ * vel + s.z * f, rajada };
}

/** O que o desenho faz com a cor da peça: a dela (a folha que cai da copa) ou a do lugar de onde saiu. */
export const MODO_PECA = { folhaNoAr: 0, folhaDoCapim: 1, capim: 2, folhaSeca: 3 } as const;

/** O modo e, na fração, a umidade do lugar: o `forma.z` do desenho. */
export const formaDaPeca = (modo: number, umido: number): number => modo + 0.4 * umido;

/** Onde a peça estava: a mancha da grama ali, a umidade e até que data já caiu folha no chão (0: nenhuma). */
export interface LugarDaPeca { quente: number; umidade: number; caiu: number }

/** `cor`: rgb na folha seca; nas da cor da grama, a mancha e o tufo. */
export interface PecaDoLugar {
  cor: readonly number[];
  modo: number;
  umido: number;
}

/** O lugar em (x, z): `quente` é o que o fio de grama dali leva no `aEstilo.x`. */
export function lugarDaPeca(x: number, z: number, estilo: ParamsEstiloGrama, umidade: number, caiu: number, fio?: number): LugarDaPeca {
  // Sem fio por perto, só a mancha do campo: o tom do bioma não se calcula aqui,
  // porque em região fria a consulta ao mundo travava o quadro.
  return { quente: fio ?? estiloQuente(x, z, estilo), umidade, caiu };
}

// --- véus -------------------------------------------------------------------

export const MAX_VEUS = V.max;
/** Pontos por fita, da cabeça (0) ao rabo. */
export const PONTOS_VEU = 16;

/** Em quantos pontos do trilho o véu lê o relevo ao nascer. */
const ALTURAS_VEU = 5;

interface Veu {
  x: number; z: number;
  /** A altura do trilho em `ALTURAS_VEU` pontos, do rabo no nascimento à cabeça no fim. */
  y: number[];
  dx: number; dz: number;
  vel: number; nasc: number; vida: number;
  comp: number; meia: number; alfa: number;
  onda: number; ritmo: number; fase: number;
}

export class VeusDoVento {
  private readonly veus: Veu[] = [];
  private readonly rng: Rng;
  tempo = 0;
  private acc = 0;
  nascidos = 0;
  private antes = { x: Number.NaN, z: Number.NaN };

  constructor(semente = 11) {
    this.rng = new Rng(semente);
  }

  get vivos(): number {
    return this.veus.length;
  }

  limpar(): void {
    this.veus.length = 0;
    this.acc = 0;
  }

  atualizar(dt: number, foco: { x: number; z: number }, vento: VentoDoQuadro, altura: LeAltura, orcamento = 1): void {
    const passo = Number.isFinite(dt) ? clamp(dt, 0, 0.25) : 0;
    this.tempo += passo;
    for (let i = this.veus.length - 1; i >= 0; i--) {
      if (this.tempo - this.veus[i].nasc >= this.veus[i].vida) this.veus.splice(i, 1);
    }
    if (!Number.isFinite(foco.x + foco.z)) return;
    if (Math.hypot(foco.x - this.antes.x, foco.z - this.antes.z) > S.teleporte) this.limpar();
    this.antes = { x: foco.x, z: foco.z };
    this.acc = Math.min(3, this.acc + passo * V.candidatos_s);
    const teto = Math.floor(MAX_VEUS * clamp01(orcamento));
    for (; this.acc >= 1; this.acc--) this.candidato(foco, vento, altura, teto);
  }

  private candidato(foco: { x: number; z: number }, vento: VentoDoQuadro, altura: LeAltura, teto: number): void {
    const r = this.rng;
    const a = r.next() * Math.PI * 2, d = V.raio * Math.sqrt(r.next());
    const x = foco.x + Math.cos(a) * d, z = foco.z + Math.sin(a) * d;
    const v = ventoVisivelEm(vento, x, z);
    // O sopro do pulo tem o desenho dele (`anel_pulo`).
    if (v.sopro || !(v.i > 0) || r.next() >= v.i || this.veus.length >= teto) return;
    const solo = altura(x, z);
    if (solo === null || !Number.isFinite(solo)) return;
    const vida = r.range(V.vida[0], V.vida[1]);
    const comp = r.range(V.comprimento[0], V.comprimento[1]);
    const alto = r.range(V.altura[0], V.altura[1]);
    const vel = r.range(V.velocidade[0], V.velocidade[1]) * (0.7 + 0.3 * v.i);
    // O trilho acompanha o relevo: em altura fixa a fita larga cortaria o morro.
    const y = Array.from({ length: ALTURAS_VEU }, (_v, k) => {
      const s = -comp + ((comp + vel * vida) * k) / (ALTURAS_VEU - 1);
      return (altura(x + v.dx * s, z + v.dz * s) ?? solo) + alto;
    });
    this.veus.push({
      x, z, y, dx: v.dx, dz: v.dz, vel,
      nasc: this.tempo, vida, comp,
      meia: r.range(V.meia_largura[0], V.meia_largura[1]),
      alfa: r.range(V.alfa[0], V.alfa[1]) * (0.6 + 0.4 * v.i),
      onda: r.range(V.onda[0], V.onda[1]), ritmo: r.range(V.onda_ritmo[0], V.onda_ritmo[1]),
      fase: r.range(0, 100),
    });
    this.nascidos++;
  }

  /**
   * As fitas para o desenho, coladas no começo dos buffers, `PONTOS_VEU` pontos
   * cada: `pos` (relativa a `origem`), `outro` (o vizinho rumo à cabeça),
   * `fita` = [meia largura (m), alfa, metros ao longo da fita, fase]. Devolve
   * quantas.
   */
  preencher(origem: { x: number; y: number; z: number }, pos: Float32Array, outro: Float32Array, fita: Float32Array): number {
    let n = 0;
    for (const v of this.veus) {
      const t = this.tempo - v.nasc;
      const u = t / v.vida;
      // Entra e sai devagar: a névoa se forma e se desfaz, não pisca.
      const env = smoothstep(0, 0.3, u) * (1 - smoothstep(0.45, 1, u));
      const larg = v.meia * (0.6 + 0.9 * u);
      const s0 = v.vel * t;
      const trilho = (ALTURAS_VEU - 1) / (v.comp + v.vel * v.vida);
      const ponto = (s: number, o: number, em: Float32Array): void => {
        const h = clamp((s + v.comp) * trilho, 0, ALTURAS_VEU - 1);
        const h0 = Math.min(ALTURAS_VEU - 2, Math.floor(h));
        const y = v.y[h0] + (v.y[h0 + 1] - v.y[h0]) * (h - h0);
        const lat = v.onda * Math.sin(v.ritmo * s + v.fase);
        em[o] = v.x + v.dx * s - v.dz * lat - origem.x;
        em[o + 1] = y + 0.35 * v.onda * Math.sin(0.7 * v.ritmo * s + 2 * v.fase) - origem.y;
        em[o + 2] = v.z + v.dz * s + v.dx * lat - origem.z;
      };
      const passo = v.comp / (PONTOS_VEU - 1);
      for (let j = 0; j < PONTOS_VEU; j++) {
        const k = n * PONTOS_VEU + j;
        const q = j / (PONTOS_VEU - 1);
        // O trilho fica no ar: a cabeça anda por ele e o rabo segue atrás.
        const s = s0 - j * passo;
        ponto(s, k * 3, pos);
        ponto(s + passo, k * 3, outro);
        fita[k * 4] = larg * (0.45 + 0.55 * Math.sin(Math.PI * clamp(q, 0.08, 0.92)));
        fita[k * 4 + 1] = v.alfa * env * Math.sin(Math.PI * q);
        fita[k * 4 + 2] = s;
        fita[k * 4 + 3] = v.fase;
      }
      n++;
    }
    return n;
  }
}

// --- soltas -----------------------------------------------------------------

export const FOLHA = 0;
export const GRAMA = 1;
export const MAX_SOLTAS = S.max;
export const MAX_GRAMA = S.grama.max;

/** Cor (rgb linear 0..1) por estação; lista vazia: a estação não tem. */
export type CoresPorEstacao = readonly (readonly (readonly number[])[])[];

export interface QuadroSoltas {
  dt: number;
  foco: { x: number; y: number; z: number };
  vento: VentoDoQuadro;
  /** 0..1: quanto cai de cada copa agora (estação, desfolha e vento do clima). */
  intensidade: number;
  posicaoEstacao: number;
  /** As copas inteiras da janela (a lista muda de identidade quando muda). */
  copas: readonly CopaDaFolha[];
  /** O chão de onde a lâmina sai, para a cor dela (`lugarDaPeca`). */
  lugar: (x: number, z: number) => LugarDaPeca;
  orcamento?: number;
}

interface Solta {
  tipo: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** O chão visível sob ela: anda até o lido `reler_chao` s adiante no caminho dela. */
  chao: number; chaoRumo: number; leitura: number;
  /** Quanto ela pode subir acima do chão e a altura absoluta que não passa. */
  sobe: number; teto: number;
  queda: number; giro: number; ritmo: number; fase: number;
  /** O jeito dela no vento: quanto (m) adiante lê a rajada, que parte do ar leva, com que pressa (1/s) e quanto abre para o lado (fração). */
  desloca: number; leva: number; arrasto: number; abre: number;
  /** A cor dela ou, na lâmina, a mancha do lugar e o tufo; e a umidade de lá. */
  r: number; g: number; b: number; umido: number; tam: number;
  idade: number;
  /** Segundos desde que pousou; −1 no ar. */
  pousada: number;
}

/** O peso da copa na conta das folhas: a área dela, com piso e teto, × quanto a espécie solta. */
export function pesoDaCopa(c: CopaDaFolha): number {
  if (!(c.topo - c.chao > 0.5)) return 0;
  return soltaFolha(c) * clamp((c.raio / S.folha.raio_ref) ** 2, S.folha.peso[0], S.folha.peso[1]);
}

/** Quantas folhas devem estar no ar com estas copas (soma de pesos) e esta intensidade. */
export function folhasNoAr(pesos: number, intensidade: number, teto = MAX_SOLTAS - MAX_GRAMA): number {
  return Math.min(teto, Math.max(0, pesos) * S.folha.por_copa * clamp01(intensidade));
}

/** A cor na posição contínua do ano: um tom de cada estação, pelo mesmo sorteio; a estação vazia usa a outra da virada (a pétala já nasce rosa) ou, fora dela, a última com cor. */
export function corDaEstacao(cores: CoresPorEstacao, posicaoEstacao: number, sorteio: number): [number, number, number] {
  const { de, para, t } = misturaDeEstacao(posicaoEstacao, 4);
  const ultima = [3, 2, 1].map((k) => cores[(de + k) % 4]).find((l) => l?.length);
  const a = cores[de]?.length ? cores[de] : cores[para]?.length ? cores[para] : ultima;
  const b = cores[para]?.length ? cores[para] : a;
  if (!a || !b) return [1, 1, 1];
  const ca = a[Math.floor(sorteio * a.length)];
  const cb = b[Math.floor(sorteio * b.length)];
  return [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t];
}

export class SoltasNoVento {
  private readonly lista: Solta[] = [];
  private readonly rng: Rng;
  private readonly coresEspecie: CoresPorEstacao[] = [];
  private accFolha = 0;
  private accGrama = 0;
  private perto: { c: CopaDaFolha; ate: number }[] = [];
  private pesos = 0;
  private copasLidas: readonly CopaDaFolha[] | null = null;
  private lidoX = Number.NaN;
  private lidoZ = Number.NaN;
  private focoX = Number.NaN;
  private focoZ = Number.NaN;
  /** Segundos em que o ar ainda se enche de uma vez (chegou agora: as copas e a intensidade vêm quadros depois). */
  private enchendo = 0;

  constructor(private readonly coresFolha: CoresPorEstacao, semente = 23) {
    this.rng = new Rng(semente);
  }

  limpar(): void {
    this.lista.length = 0;
    this.accFolha = this.accGrama = 0;
    this.focoX = this.focoZ = Number.NaN;
  }

  quantas(tipo?: number): number {
    return tipo === undefined ? this.lista.length : this.lista.reduce((n, s) => n + (s.tipo === tipo ? 1 : 0), 0);
  }

  /**
   * A peça que o anel do pulo leva (`anel_pulo`), na cor do lugar: folha sob
   * copa que solta folha, lâmina fora dela. A folha é a seca da espécie quando
   * a dela já caiu no chão; senão, como a lâmina, é da cor da grama dali.
   */
  pecaDoRolo(x: number, z: number, sorteio: number, lugar: LugarDaPeca): PecaDoLugar {
    const copa = this.perto.find(({ c }) => Math.hypot(x - c.x, z - c.z) < c.raio)?.c;
    const especie = copa?.folhagem === undefined ? undefined : FOLHAGENS[copa.folhagem];
    const [a, b = a] = especie?.seca ?? [];
    if (especie && a && lugar.caiu > quandoCai(especie, 0.1)) {
      const tom = 0.72 + 0.5 * ((sorteio * 13) % 1);
      return { modo: MODO_PECA.folhaSeca, umido: lugar.umidade, cor: a.map((v, k) => (v + (b[k] - v) * MEDIA_DO_ATLAS.veio) * tom) };
    }
    // Quem pinta é o shader da grama (`ar_vento_view`): aqui vão a mancha do lugar e o tufo.
    return { modo: copa ? MODO_PECA.folhaDoCapim : MODO_PECA.capim, umido: lugar.umidade, cor: [lugar.quente, sorteio, 0] };
  }

  /** As cores da folha desta copa: no outono, as da espécie (`folhas_especie`). */
  private coresDe(c: CopaDaFolha): CoresPorEstacao {
    const f = c.folhagem;
    if (f === undefined || !FOLHAGENS[f].seca.length) return this.coresFolha;
    return (this.coresEspecie[f] ??= this.coresFolha.map((l, e) => (e === 2 ? FOLHAGENS[f].seca : l)));
  }

  /** As que estão vivas, para quem confere. */
  get todas(): readonly Readonly<Solta>[] {
    return this.lista;
  }

  atualizar(q: QuadroSoltas, chao: LeChao, altura: LeAltura): void {
    const dt = Number.isFinite(q.dt) ? clamp(q.dt, 0, 0.1) : 0;
    if (!Number.isFinite(q.foco.x + q.foco.y + q.foco.z)) return;
    const orc = clamp01(q.orcamento ?? 1);
    // Teleporte (ou o primeiro quadro): o ar já se enche com as folhas a meio caminho.
    this.enchendo = Math.max(0, this.enchendo - dt);
    if (!(Math.hypot(q.foco.x - this.focoX, q.foco.z - this.focoZ) < S.teleporte)) {
      this.limpar();
      this.enchendo = S.encher_s;
    }
    this.focoX = q.foco.x;
    this.focoZ = q.foco.z;
    this.relerCopas(q);
    this.andar(q, dt, altura);
    this.soltarFolhas(q, dt, orc, altura);
    this.soltarGrama(q, dt, orc, chao);
  }

  /** As copas em volta do foco, com o peso acumulado para o sorteio. */
  private relerCopas(q: QuadroSoltas): void {
    if (q.copas === this.copasLidas && Math.hypot(q.foco.x - this.lidoX, q.foco.z - this.lidoZ) < 1.5) return;
    this.copasLidas = q.copas;
    this.lidoX = q.foco.x;
    this.lidoZ = q.foco.z;
    this.perto = [];
    this.pesos = 0;
    for (const c of q.copas) {
      if (Math.hypot(c.x - q.foco.x, c.z - q.foco.z) > S.raio) continue;
      const p = pesoDaCopa(c);
      if (!(p > 0)) continue;
      this.pesos += p;
      this.perto.push({ c, ate: this.pesos });
    }
  }

  private andar(q: QuadroSoltas, dt: number, altura: LeAltura): void {
    const longe = S.raio + 4;
    for (let i = this.lista.length - 1; i >= 0; i--) {
      const s = this.lista[i];
      s.idade += dt;
      if (s.pousada >= 0) s.pousada += dt;
      if (s.pousada > S.repouso_s || s.idade > S.vida_max || Math.hypot(s.x - q.foco.x, s.z - q.foco.z) > longe) {
        this.lista[i] = this.lista[this.lista.length - 1];
        this.lista.pop();
        continue;
      }
      if (s.pousada >= 0) continue;
      const ar = arEm(q.vento, s.x, s.z, s.desloca);
      const forca = Math.hypot(ar.x, ar.z);
      s.fase += s.ritmo * (1 + S.vaivem_rajada * ar.rajada) * dt;
      s.giro += s.ritmo * (S.giro + S.giro_vento * Math.min(1, forca / 5)) * dt;
      const k = 1 - Math.exp(-dt * s.arrasto);
      const lado = S.vaivem_ms * Math.sin(s.fase);
      const outro = S.vaivem_ms * Math.cos(0.83 * s.fase + s.ritmo);
      s.vx += ((ar.x - ar.z * s.abre) * s.leva + lado - s.vx) * k;
      s.vz += ((ar.z + ar.x * s.abre) * s.leva + outro - s.vz) * k;
      // A folha de frente cai devagar, de fio cai depressa; a rajada a sustenta e joga para cima.
      const cai = s.queda * (1 + 0.35 * Math.cos(2 * s.fase));
      const sobe = S.sustenta_ms * ar.rajada * (0.55 + 0.45 * Math.sin(1.7 * s.fase));
      s.vy += (sobe - cai - s.vy) * k;
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.y += s.vy * dt;
      s.leitura += dt;
      // Rente ao chão o erro aparece: relê no dobro do ritmo.
      const espera = s.y - s.chao < 0.8 ? S.reler_chao / 2 : S.reler_chao;
      if (s.leitura >= espera) {
        s.leitura = 0;
        const y = altura(s.x + s.vx * espera, s.z + s.vz * espera);
        // Fora da janela do mapa não há chão: some.
        if (y === null || !Number.isFinite(y)) s.idade = S.vida_max + 1;
        else s.chaoRumo = (y - s.chao) / espera;
      }
      s.chao += s.chaoRumo * dt;
      // A copa de onde saiu é limite firme; o que o chão impõe, ela alcança descendo.
      const alto = Math.min(s.teto, s.chao + s.sobe);
      if (s.y > alto) {
        s.y = s.y > s.teto ? s.teto : Math.max(alto, s.y - S.desce_ms * dt);
        s.vy = Math.min(0, s.vy);
      }
      if (s.y <= s.chao + 0.02) {
        s.y = s.chao + 0.02;
        s.pousada = 0;
      }
    }
  }

  private soltarFolhas(q: QuadroSoltas, dt: number, orc: number, altura: LeAltura): void {
    const F = S.folha;
    const teto = Math.floor((MAX_SOLTAS - MAX_GRAMA) * orc);
    const alvo = folhasNoAr(this.pesos * orc, q.intensidade, teto);
    if (!(alvo > 0)) {
      this.accFolha = 0;
      return;
    }
    // Nascem as que o tempo de queda pede; cada copa que a rajada pega solta mais.
    this.accFolha = Math.min(12, this.accFolha + (dt * alvo * (1 + F.mais_na_rajada)) / F.tempo_no_ar);
    let vivas = this.quantas(FOLHA);
    if (this.enchendo > 0) for (let falta = Math.round(alvo) - vivas; falta > 0; falta--) if (this.nascerFolha(q, this.rng.next(), altura)) vivas++;
    for (; this.accFolha >= 1; this.accFolha--) {
      if (vivas < teto && this.nascerFolha(q, 1, altura)) vivas++;
    }
  }

  /** `queda` 0..1: onde ela está entre o chão e a copa (1: acabou de soltar). */
  private nascerFolha(q: QuadroSoltas, queda: number, altura: LeAltura): boolean {
    const r = this.rng;
    const F = S.folha;
    const alvo = r.next() * this.pesos;
    const c = this.perto.find((p) => p.ate > alvo)?.c;
    if (!c) return false;
    const a = r.next() * Math.PI * 2;
    const d = c.raio * Math.sqrt(r.next());
    const x = c.x + Math.cos(a) * d;
    const z = c.z + Math.sin(a) * d;
    // A rajada que a solta é a que ela sente: na da copa, nasceriam em linha.
    const desloca = this.deslocar(), p = adiante(q.vento, x, z, desloca);
    if (queda >= 1 && r.next() * (1 + F.mais_na_rajada) > 1 + F.mais_na_rajada * Math.min(1, rajadaEm(q.vento.bandas, p.x, p.z))) return false;
    const solo = altura(x, z);
    if (solo === null || !Number.isFinite(solo)) return false;
    const alto = c.topo - c.chao;
    const y = Math.max(solo + 0.03, c.chao + alto * queda * r.range(0.7, 1));
    const cor = corDaEstacao(this.coresDe(c), q.posicaoEstacao, r.next());
    this.por({ tipo: FOLHA, x, y, z, chao: solo, sobe: alto, teto: c.topo, desloca, umido: 0 }, F, cor);
    return true;
  }

  private soltarGrama(q: QuadroSoltas, dt: number, orc: number, chao: LeChao): void {
    const G = S.grama;
    const r = this.rng;
    const teto = Math.floor(MAX_GRAMA * orc);
    this.accGrama = Math.min(6, this.accGrama + dt * G.candidatos_s * orc);
    let vivas = -1;
    for (; this.accGrama >= 1; this.accGrama--) {
      const a = r.next() * Math.PI * 2;
      const d = G.raio * Math.sqrt(r.next());
      const x = q.foco.x + Math.cos(a) * d;
      const z = q.foco.z + Math.sin(a) * d;
      const desloca = this.deslocar(), p = adiante(q.vento, x, z, desloca);
      const v = ventoVisivelEm(q.vento, p.x, p.z);
      // O sopro do pulo leva as do chão no anel dele (`anel_pulo`); aqui, só a rajada.
      if (v.sopro || !(v.i > 0) || r.next() >= v.i) continue;
      const c = chao(x, z);
      if (!c || c.agua || !Number.isFinite(c.y) || c.campo < G.campo_min || c.neve > 0.3) continue;
      if (vivas < 0) vivas = this.quantas(GRAMA);
      if (vivas >= teto) return;
      const y = c.y, lugar = q.lugar(x, z);
      this.por({ tipo: GRAMA, x, y: y + r.range(G.altura[0], G.altura[1]), z, chao: y, sobe: G.sobe, teto: Infinity, desloca, umido: lugar.umidade }, G, [lugar.quente, r.next(), 0]);
      vivas++;
    }
  }

  private deslocar(): number {
    return this.rng.range(-S.espalha, S.espalha);
  }

  private por(
    o: Pick<Solta, 'tipo' | 'x' | 'y' | 'z' | 'chao' | 'sobe' | 'teto' | 'desloca' | 'umido'>,
    de: { queda: readonly number[]; tamanho: readonly number[] }, cor: readonly number[],
  ): void {
    const r = this.rng, faixa = (f: readonly number[]): number => r.range(f[0], f[1]);
    this.lista.push({
      ...o, vx: 0, vy: 0, vz: 0, chaoRumo: 0, leitura: r.range(0, S.reler_chao),
      queda: faixa(de.queda), giro: r.range(0, Math.PI * 2), ritmo: faixa(S.ritmo), fase: r.range(0, Math.PI * 2),
      leva: faixa(S.leva), arrasto: faixa(S.arrasto), abre: r.range(-S.abre, S.abre),
      r: cor[0], g: cor[1], b: cor[2], tam: faixa(de.tamanho),
      idade: 0, pousada: -1,
    });
  }

  /**
   * Para o desenho, coladas no começo: `pos` (relativa a `origem`), `cor`
   * (rgb e alfa) e `forma` = [tamanho (m), giro (rad), `formaDaPeca`]. Devolve quantas.
   */
  preencher(origem: { x: number; y: number; z: number }, pos: Float32Array, cor: Float32Array, forma: Float32Array): number {
    this.lista.forEach((s, i) => {
      pos[i * 3] = s.x - origem.x;
      pos[i * 3 + 1] = s.y - origem.y;
      pos[i * 3 + 2] = s.z - origem.z;
      cor[i * 4] = s.r;
      cor[i * 4 + 1] = s.g;
      cor[i * 4 + 2] = s.b;
      // Perto do alcance ela esmaece: a tela deitada chega até lá.
      const longe = smoothstep(S.raio, S.raio + 4, Math.hypot(s.x - this.focoX, s.z - this.focoZ));
      cor[i * 4 + 3] = (1 - longe) * smoothstep(0, 0.25, s.idade) * (s.pousada < 0 ? 1 : 1 - smoothstep(0.4, 1, s.pousada / S.repouso_s));
      forma[i * 3] = s.tam;
      forma[i * 3 + 1] = s.giro;
      forma[i * 3 + 2] = formaDaPeca(s.tipo === GRAMA ? MODO_PECA.capim : MODO_PECA.folhaNoAr, s.umido);
    });
    return this.lista.length;
  }
}
