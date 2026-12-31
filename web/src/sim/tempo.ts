/**
 * RELÓGIO DO MUNDO — calendário, dia/noite, sol, lua e fase.
 *
 * PURO, como o resto da `sim/`: sem DOM, sem `three`, sem `Math.random` e sem
 * ler relógio real. Quem avança é o laço de apresentação, com `avancar(dt)`; o
 * mesmo `dt` sempre dá o mesmo estado (testável e reproduzível).
 *
 * Fonte única dos números: `dados/calendario.json`. O número que manda é
 * `segundos_reais_por_dia` — todo o resto do calendário sai dele:
 *
 * | ritmo | dia     | semana (7 dias) | mês (28 dias) | ano (4 meses) |
 * |-------|---------|-----------------|---------------|---------------|
 * | 1×    | 6,4 min | 45 min          | ~3 h          | ~12 h         |
 * | 1000× | 0,39 s  | 2,7 s           | 10,8 s        | 43 s          |
 *
 * Calendário do item 5 (design de 2026-12-14; era dia de 24 min): ano de
 * ~12 h reais, 4 meses = 4 estações de 28 dias, cada mês uma lunação e cada
 * semana de 7 dias um quarto de lua (`semana` 0 nova, 1 crescente, 2 cheia,
 * 3 minguante). A noite guarda a proporção de antes (10–14 h de 24), então
 * dura ~2,7 min no verão e ~3,8 min no inverno.
 *
 * O acelerador (`velocidade`) multiplica SÓ a passagem do tempo: o calendário
 * (mês de 28 dias, quatro estações, a lua) não muda com ele.
 *
 * O ano começa no equinócio de primavera (dia 0) e as estações são os quatro
 * meses. O comprimento do dia NÃO é uma tabela por estação: ele sai da
 * declinação solar, que sobe e desce ao longo do ano (zero no dia 0, extremos
 * nos solstícios, dias 28 e 84) — assim não existe degrau na virada do mês.
 * Com latitude −30° e declinação máxima 24,1° isso dá 14 h de dia no solstício
 * de verão e 10 h no de inverno.
 *
 * A temperatura base é a da estação, mas a virada é SUAVE (B7; operador,
 * 2026-12-14): nos primeiros `dias_de_virada` (7) dias de cada estação ela
 * sai da base da anterior e chega à da atual em smoothstep. O meio e o fim de
 * cada estação ficam com o número da tabela.
 *
 * A lua usa o mesmo caminho do sol, defasada pela fase. Uma lunação = um mês,
 * então nova é o dia 0 e cheia o dia 14; no modo de teste a lua comprime junto
 * com o calendário em vez de desalinhar.
 */

import { numero, positivo, texto } from './cfg';
import { clamp, smoothstep } from './rng';
import { GRAU } from './vec';

export const SEGUNDOS_DIA = 86400;

export interface EstacaoConfig {
  id?: string;
  nome?: string;
  temperatura_base?: number;
}

export interface EscalaConfig {
  segundos_reais_por_dia?: number;
  dias_por_mes?: number;
  meses_por_ano?: number;
  dias_por_semana?: number;
  /** Dias da rampa suave da virada de estação (B7/B8; padrão 7, 0 = degrau). */
  dias_de_virada?: number;
}

export interface SolConfig {
  latitude_graus?: number;
  declinacao_max_graus?: number;
  amplitude_termica_c?: number;
  hora_do_calor?: number;
}

export interface LuaConfig {
  intensidade_min?: number;
  intensidade_max?: number;
  cor?: string;
}

export interface CalendarioConfig {
  escala?: EscalaConfig;
  /** Instante do jogo novo (dia do ano, hora). */
  inicio?: { dia_do_ano?: number; hora?: number };
  estacoes?: EstacaoConfig[];
  sol?: SolConfig;
  lua?: LuaConfig;
  ceu?: Record<string, unknown>;
}

/** Estado do relógio num instante. Tudo derivado de `segundos`. */
export interface EstadoTempo {
  /** Segundos de jogo desde o início do ano. */
  segundos: number;
  dia: number;
  diaNoAno: number;
  ano: number;
  estacao: number;
  nomeEstacao: string;
  diaDaEstacao: number;
  diasDaEstacao: number;
  /** Dias do ano (mês × meses): o clima usa para achar a estação do dia anterior. */
  diasPorAno: number;
  /** Semana do mês (0–3 com mês de 28 e semana de 7): um quarto de lua. */
  semana: number;
  /** Dia da semana (0 a diasPorSemana − 1). */
  diaDaSemana: number;
  diasPorSemana: number;
  /** 0–24, com fração. */
  hora: number;
  /** Fração do dia com sol (0–1): 0,5 = 12 h, 0,583 = 14 h. */
  luz: number;
  /** Horas do nascer e do pôr do sol. */
  nascer: number;
  porDoSol: number;
  elevacaoSol: number;
  azimuteSol: number;
  elevacaoLua: number;
  azimuteLua: number;
  /** 0 = nova, 0,25 = quarto crescente, 0,5 = cheia, 0,75 = quarto minguante. */
  faseLua: number;
  /** 0 (nova) a 1 (cheia). */
  iluminacaoLua: number;
  nomeFaseLua: string;
  /** 0 noite fechada … 1 dia claro, com crepúsculo entre −6° e +4°. */
  luzSolar: number;
  /** Luz da lua disponível (noite × iluminação). */
  luzLua: number;
  temperatura: number;
  /**
   * AC10 (virada suave da grama e do chão): a posição contínua na roda das
   * estações, `estacao − 1 + peso da virada` — a MESMA rampa de
   * `dias_de_virada` da temperatura e da paleta das copas
   * (`sim/folhagem.paletaDoAno`), então os três viram juntos. Inteira
   * (= `estacao`) depois da rampa; entre `estacao − 1` e `estacao` nos
   * primeiros dias. Lida por `misturaDeEstacao`.
   */
  posicaoEstacao: number;
}

interface Norm {
  sPorDia: number;
  diasMes: number;
  mesesAno: number;
  diasSemana: number;
  viradaDias: number;
  estacoes: { nome: string; temperatura: number }[];
  lat: number;
  declMax: number;
  ampTemp: number;
  horaCalor: number;
  luaMin: number;
  luaMax: number;
}

const ESTACOES_PADRAO = [
  { nome: 'Primavera', temperatura: 18 },
  { nome: 'Verão', temperatura: 27 },
  { nome: 'Outono', temperatura: 14 },
  { nome: 'Inverno', temperatura: 1 },
];

function normalizar(cfg: CalendarioConfig): Norm {
  const escala = cfg.escala ?? {};
  const sol = cfg.sol ?? {};
  const lua = cfg.lua ?? {};
  const estacoes =
    Array.isArray(cfg.estacoes) && cfg.estacoes.length
      ? cfg.estacoes.map((e, i) => ({
          nome: texto(e?.nome, `Estação ${i + 1}`),
          temperatura: numero(e?.temperatura_base, ESTACOES_PADRAO[i % 4].temperatura),
        }))
      : ESTACOES_PADRAO.map((e) => ({ ...e }));
  return {
    sPorDia: positivo(escala.segundos_reais_por_dia, 386),
    diasMes: Math.max(1, Math.round(positivo(escala.dias_por_mes, 28))),
    mesesAno: Math.max(1, Math.round(positivo(escala.meses_por_ano, 4))),
    diasSemana: Math.max(1, Math.round(positivo(escala.dias_por_semana, 7))),
    viradaDias: Math.max(0, numero(escala.dias_de_virada, DIAS_DE_VIRADA_PADRAO)),
    estacoes,
    lat: numero(sol.latitude_graus, -30),
    declMax: Math.abs(numero(sol.declinacao_max_graus, 24.1)),
    ampTemp: Math.max(0, numero(sol.amplitude_termica_c, 4)),
    horaCalor: numero(sol.hora_do_calor, 15),
    luaMin: Math.max(0, numero(lua.intensidade_min, 0.08)),
    luaMax: Math.max(0, numero(lua.intensidade_max, 0.5)),
  };
}

/** Declinação solar em graus no dia `d` do ano (negativa = verão do sul). */
export function declinacaoSolar(d: number, diasPorAno: number, declinacaoMax: number): number {
  return -declinacaoMax * Math.sin((2 * Math.PI * d) / Math.max(1, diasPorAno));
}

/** Fração do dia com sol a partir da declinação e da latitude (graus). */
export function fracaoDeLuz(declinacaoGraus: number, latitudeGraus: number): number {
  const t = -Math.tan(latitudeGraus * GRAU) * Math.tan(declinacaoGraus * GRAU);
  return Math.acos(clamp(t, -1, 1)) / Math.PI;
}

interface AltAz {
  elevacao: number;
  azimute: number;
}

/**
 * Elevação e azimute de um astro (graus). `horaAngular` em radianos: 0 no
 * meio-dia, negativo de manhã, positivo à tarde. Azimute a partir do norte,
 * crescendo para leste — o meio-dia do hemisfério sul fica no NORTE.
 */
function altAz(declinacaoGraus: number, latitudeGraus: number, horaAngular: number): AltAz {
  const lat = latitudeGraus * GRAU;
  const dec = declinacaoGraus * GRAU;
  const sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(horaAngular);
  const elevacao = Math.asin(clamp(sinAlt, -1, 1));
  const cosAlt = Math.cos(elevacao);
  const den = cosAlt * Math.cos(lat);
  let azimute: number;
  if (Math.abs(den) < 1e-6) {
    azimute = 0;
  } else {
    const cosAz = (Math.sin(dec) - sinAlt * Math.sin(lat)) / den;
    azimute = Math.acos(clamp(cosAz, -1, 1));
    if (horaAngular > 0) azimute = 2 * Math.PI - azimute;
  }
  return { elevacao: elevacao / GRAU, azimute: azimute / GRAU };
}

/** Direção do mundo PARA o astro (x leste, y cima, z sul; norte = −z). */
export function direcaoDoLuminar(azimuteGraus: number, elevacaoGraus: number): { x: number; y: number; z: number } {
  const az = azimuteGraus * GRAU;
  const el = elevacaoGraus * GRAU;
  const c = Math.cos(el);
  return { x: Math.sin(az) * c, y: Math.sin(el), z: -Math.cos(az) * c };
}

const NOMES_DA_FASE = [
  'lua nova',
  'crescente fina',
  'quarto crescente',
  'crescente gibosa',
  'lua cheia',
  'minguante gibosa',
  'quarto minguante',
  'minguante fina',
];

/** 0 = nova … 0,5 = cheia; 8 nomes para o HUD. */
export function nomeDaFase(fase: number): string {
  const f = ((fase % 1) + 1) % 1;
  return NOMES_DA_FASE[Math.round(f * 8) % 8];
}

/**
 * Segundos de jogo do JOGO NOVO: `inicio` do calendário (padrão dia 9 da
 * primavera, 9 h — o primeiro dia com a copa caduca cheia, depois da
 * brotação de 0–0,08 do ano; operador, 2026-12-14).
 */
export function segundosDoJogoNovo(cfg: CalendarioConfig = {}): number {
  const dia = Math.max(0, Math.floor(numero(cfg.inicio?.dia_do_ano, 9)));
  const hora = clamp(numero(cfg.inicio?.hora, 9), 0, 24);
  return dia * SEGUNDOS_DIA + hora * 3600;
}

/** Item 5 (operador, 2026-12-14): a data do HUD, "dia 10 · sem. 2", contando a partir de 1. */
export function rotuloData(e: { diaDaEstacao: number; semana: number }): string {
  return `dia ${e.diaDaEstacao + 1} · sem. ${e.semana + 1}`;
}

/** "06:32" a partir de 0–24 (arredonda para o minuto e fecha 24:00 em 00:00). */
export function formatarHora(hora: number): string {
  const total = ((Math.round(hora * 60) % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Velocidade aceita pelo relógio: −1000 a 1000; inválida = 1. */
export function velocidadeValida(v: number): number {
  return Number.isFinite(v) ? clamp(v, -1000, 1000) : 1;
}

/** Faixas do ACELERADOR (posição de −100 a 100): perto do meio, parado; depois, 1×; daí até a ponta, 1000× em log. */
const PARADO_ATE = 4;
const UM_ATE = 12;

/** R26: a velocidade na posição `pos` do ACELERADOR (esquerda = para trás). */
export function velocidadeDoSlider(pos: number): number {
  const p = clamp(Number.isFinite(pos) ? pos : 0, -100, 100);
  const a = Math.abs(p);
  if (a <= PARADO_ATE) return 0;
  const bruto = 10 ** ((3 * Math.max(0, a - UM_ATE)) / (100 - UM_ATE));
  const v = bruto < 10 ? Math.round(bruto * 10) / 10 : bruto < 100 ? Math.round(bruto) : Math.round(bruto / 5) * 5;
  return Math.sign(p) * v;
}

/** A posição do ACELERADOR para a velocidade `v`. */
export function sliderDaVelocidade(v: number): number {
  const a = Math.abs(v);
  if (a === 0) return 0;
  const p = a <= 1 ? (PARADO_ATE + UM_ATE) / 2 : UM_ATE + ((100 - UM_ATE) * Math.log10(a)) / 3;
  return Math.sign(v) * Math.round(p);
}

/** "PARADO", "1×", "−2,5×". */
export function rotuloVelocidade(v: number): string {
  if (v === 0) return 'PARADO';
  return `${v < 0 ? '−' : ''}${String(Math.round(Math.abs(v) * 10) / 10).replace('.', ',')}×`;
}

/** Dia da estação e hora em que cada lua se vê alta (a nova, ausente) e o céu já está escuro, em qualquer estação. */
export const NOITES_DE_LUA = {
  cheia: { diaDaEstacao: 14, hora: 23 },
  meia: { diaDaEstacao: 21, hora: 3.5 },
  nova: { diaDaEstacao: 27, hora: 23 },
} as const;

/** Horas antes do ocaso em que a sombra já é comprida: a 1×, ~30 s até o sol se pôr. */
export const HORAS_ANTES_DO_OCASO = 2;

export class Tempo {
  private readonly cfg: Norm;
  private _segundos: number;
  private _velocidade = 1;
  /** O último estado calculado: só vale enquanto `segundos` for o do relógio. */
  private _estado: Readonly<EstadoTempo> | null = null;

  constructor(cfg: CalendarioConfig = {}, opcoes: { segundos?: number } = {}) {
    this.cfg = normalizar(cfg);
    this._segundos = numero(opcoes.segundos, 0);
  }

  /** Multiplicador do relógio (1 = ritmo de projeto; 0 = parado; negativo = para trás; até 1000× em cada sentido). */
  get velocidade(): number {
    return this._velocidade;
  }

  /**
   * O acelerador muda SÓ quanto tempo de jogo passa por segundo real; o
   * calendário (mês, estações, lua) continua o mesmo. 1000× fecha o ano em
   * ~43 s. R26: 0 para o relógio e o negativo o volta; antes do instante 0
   * ele segue para o ano −1, sem degrau.
   */
  definirVelocidade(v: number): void {
    this._velocidade = velocidadeValida(v);
  }

  get diasPorMes(): number {
    return this.cfg.diasMes;
  }

  get mesesPorAno(): number {
    return this.cfg.mesesAno;
  }

  get diasPorSemana(): number {
    return this.cfg.diasSemana;
  }

  get diasPorAno(): number {
    return this.diasPorMes * this.mesesPorAno;
  }

  get segundosReaisPorDia(): number {
    return this.cfg.sPorDia;
  }

  /** Segundos de jogo por segundo real. */
  get fator(): number {
    return SEGUNDOS_DIA / this.segundosReaisPorDia;
  }

  get segundos(): number {
    return this._segundos;
  }

  set segundos(v: number) {
    this._segundos = Number.isFinite(v) ? v : 0;
  }

  /**
   * Quantos segundos de jogo passam em `dtReal` segundos reais, já acelerado. Nunca negativo: com o tempo voltando,
   * neve, poça e umidade seguem o clima de cada hora, como na ida.
   */
  segundosDeJogo(dtReal: number): number {
    if (!Number.isFinite(dtReal) || dtReal <= 0) return 0;
    return dtReal * this.fator * Math.abs(this._velocidade);
  }

  /** Anda o relógio com o tempo real decorrido (segundos), já acelerado, no sentido da velocidade. */
  avancar(dtReal: number): void {
    this._segundos += Math.sign(this._velocidade) * this.segundosDeJogo(dtReal);
  }

  /** Pula para estação/dia/hora (ferramenta de teste e de aparelho). */
  pularPara(alvo: { estacao?: number; diaDaEstacao?: number; hora?: number }): void {
    const diasAno = this.diasPorAno;
    const estacao = Math.max(0, Math.floor(numero(alvo.estacao, 0)));
    const dia = Math.max(0, Math.floor(numero(alvo.diaDaEstacao, 0)));
    const hora = numero(alvo.hora, 0);
    const d = (estacao * this.diasPorMes + dia) % diasAno;
    this._segundos = (((d * SEGUNDOS_DIA + hora * 3600) % (diasAno * SEGUNDOS_DIA)) + diasAno * SEGUNDOS_DIA) % (diasAno * SEGUNDOS_DIA);
  }

  /**
   * O estado no instante do relógio. Com o relógio parado devolve o mesmo
   * objeto (só leitura); quando anda, um novo — o que alguém guardou não muda.
   */
  estado(): Readonly<EstadoTempo> {
    if (this._estado === null || this._estado.segundos !== this._segundos) this._estado = this.calcularEstado();
    return this._estado;
  }

  private calcularEstado(): EstadoTempo {
    const diasAno = this.diasPorAno;
    const total = diasAno * SEGUNDOS_DIA;
    const t = ((this._segundos % total) + total) % total;
    const diaNoAno = Math.floor(t / SEGUNDOS_DIA);
    const fracaoDoDia = t / SEGUNDOS_DIA;
    const hora = (t - diaNoAno * SEGUNDOS_DIA) / 3600;
    const estacao = Math.min(this.mesesPorAno - 1, Math.floor(diaNoAno / this.diasPorMes));
    const diaDaEstacao = diaNoAno - estacao * this.diasPorMes;
    const dadosEstacao = this.cfg.estacoes[estacao % this.cfg.estacoes.length];

    // Dia FRACIONÁRIO: a declinação anda durante o dia, não em degraus à meia-noite.
    const declinacao = declinacaoSolar(fracaoDoDia, diasAno, this.cfg.declMax);
    const luz = fracaoDeLuz(declinacao, this.cfg.lat);
    const nascer = 12 - 12 * luz;
    const porDoSol = 12 + 12 * luz;

    const horaAngular = ((hora - 12) * Math.PI) / 12;
    const sol = altAz(declinacao, this.cfg.lat, horaAngular);

    // Lua: uma lunação por mês. `faseCiclo` conta DIAS ABSOLUTOS, não o dia do
    // ano, e não é reduzida a 0–1: assim o ângulo não dá laço na virada do ano
    // (4 lunações por ano, inteiro) nem na do mês.
    const diasAbsolutos = this._segundos / SEGUNDOS_DIA;
    const faseCiclo = diasAbsolutos / this.diasPorMes;
    const fase = ((faseCiclo % 1) + 1) % 1;
    const lua = altAz(declinacao, this.cfg.lat, horaAngular - 2 * Math.PI * faseCiclo);
    const iluminacaoLua = (1 - Math.cos(2 * Math.PI * fase)) / 2;

    const luzSolar = smoothstep(-6, 4, sol.elevacao);
    const luzLua = (1 - luzSolar) * iluminacaoLua;
    // B7 (virada suave, operador 2026-12-14): a base sai da estação anterior e
    // chega à da estação atual numa rampa suave nos primeiros `dias_de_virada`
    // dias (contínua, sem degrau à meia-noite da virada).
    const anterior = this.cfg.estacoes[(estacao + this.mesesPorAno - 1) % this.mesesPorAno % this.cfg.estacoes.length];
    const virada = pesoDaVirada(fracaoDoDia - estacao * this.diasPorMes, this.cfg.viradaDias);
    const temperatura =
      anterior.temperatura +
      (dadosEstacao.temperatura - anterior.temperatura) * virada +
      this.cfg.ampTemp * Math.cos((2 * Math.PI * (hora - this.cfg.horaCalor)) / 24);

    return {
      segundos: this._segundos,
      dia: Math.floor(this._segundos / SEGUNDOS_DIA),
      diaNoAno,
      ano: Math.floor(this._segundos / total),
      estacao,
      nomeEstacao: dadosEstacao.nome,
      diaDaEstacao,
      diasDaEstacao: this.diasPorMes,
      diasPorAno: diasAno,
      semana: Math.floor(diaDaEstacao / this.cfg.diasSemana),
      diaDaSemana: diaDaEstacao % this.cfg.diasSemana,
      diasPorSemana: this.cfg.diasSemana,
      hora,
      luz,
      nascer,
      porDoSol,
      elevacaoSol: sol.elevacao,
      azimuteSol: sol.azimute,
      elevacaoLua: lua.elevacao,
      azimuteLua: lua.azimute,
      faseLua: fase,
      iluminacaoLua,
      nomeFaseLua: nomeDaFase(fase),
      luzSolar,
      luzLua,
      temperatura,
      posicaoEstacao: estacao - 1 + virada,
    };
  }
}

/**
 * Dias da rampa de virada de estação (uma semana): a temperatura base
 * (`Tempo.estado`) e a paleta da folhagem (`sim/folhagem.paletaDoAno`) saem da
 * estação anterior e chegam à atual nesses primeiros dias. Termina antes do
 * dia 9, o do jogo novo, então a abertura vê a primavera inteira.
 */
export const DIAS_DE_VIRADA_PADRAO = 7;

/**
 * B7/B8: peso da estação atual (0 = ainda a anterior, 1 = já a atual) aos
 * `diasDesdeVirada` dias (fracionários) do começo da estação, numa rampa
 * smoothstep de `diasDeVirada` dias. Contínua e com derivada zero nas pontas;
 * `diasDeVirada` 0 volta ao degrau.
 */
export function pesoDaVirada(diasDesdeVirada: number, diasDeVirada: number = DIAS_DE_VIRADA_PADRAO): number {
  if (!Number.isFinite(diasDesdeVirada)) return 1;
  if (!(diasDeVirada > 0)) return diasDesdeVirada >= 0 ? 1 : 0;
  return smoothstep(0, diasDeVirada, diasDesdeVirada);
}

/**
 * AC10: a posição contínua na roda (`EstadoTempo.posicaoEstacao`, ou um
 * inteiro) em `total` estações: mistura `t` de `de` para `para`, e `atual`,
 * a estação que já começou (a de `para` durante a rampa). Não finito vira 0.
 */
export function misturaDeEstacao(posicao: number, total: number): { de: number; para: number; t: number; atual: number } {
  const n = Math.max(1, Math.floor(total));
  const p = Number.isFinite(posicao) ? posicao : 0;
  const base = Math.floor(p);
  const t = p - base;
  const de = ((base % n) + n) % n;
  const para = t > 0 ? (de + 1) % n : de;
  return { de, para, t, atual: para };
}
