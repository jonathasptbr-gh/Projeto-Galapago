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
 * | modo  | dia     | mês (28 dias) | ano (4 meses) |
 * |-------|---------|---------------|---------------|
 * | normal| 24 min  | 11 h 12 min   | 44 h 48 min   |
 * | teste | 20 s    | 1 min         | 4 min         |
 *
 * O ano começa no equinócio de primavera (dia 0) e as estações são os quatro
 * meses. O comprimento do dia NÃO é uma tabela por estação: ele sai da
 * declinação solar, que sobe e desce ao longo do ano (zero no dia 0, extremos
 * nos solstícios, dias 28 e 84) — assim não existe degrau na virada do mês.
 * Com latitude −30° e declinação máxima 24,1° isso dá 14 h de dia no solstício
 * de verão e 10 h no de inverno.
 *
 * A lua usa o mesmo caminho do sol, defasada pela fase. Uma lunação = um mês,
 * então nova é o dia 0 e cheia o dia 14; no modo de teste a lua comprime junto
 * com o calendário em vez de desalinhar.
 */

const SEGUNDOS_DIA = 86400;
const GRAU = Math.PI / 180;

export interface EstacaoConfig {
  id?: string;
  nome?: string;
  temperatura_base?: number;
}

export interface EscalaConfig {
  segundos_reais_por_dia?: number;
  dias_por_mes?: number;
  meses_por_ano?: number;
  modo_teste?: { dias_por_mes?: number; segundos_reais_por_dia?: number };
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
}

interface Norm {
  sPorDia: number;
  diasMes: number;
  mesesAno: number;
  teste: { diasMes: number; sPorDia: number };
  estacoes: { nome: string; temperatura: number }[];
  lat: number;
  declMax: number;
  ampTemp: number;
  horaCalor: number;
  luaMin: number;
  luaMax: number;
}

function num(v: unknown, padrao: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : padrao;
}

function positivo(v: unknown, padrao: number): number {
  const n = num(v, padrao);
  return n > 0 ? n : padrao;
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
  const teste = escala.modo_teste ?? {};
  const estacoes =
    Array.isArray(cfg.estacoes) && cfg.estacoes.length
      ? cfg.estacoes.map((e, i) => ({
          nome: typeof e?.nome === 'string' && e.nome ? e.nome : `Estação ${i + 1}`,
          temperatura: num(e?.temperatura_base, ESTACOES_PADRAO[i % 4].temperatura),
        }))
      : ESTACOES_PADRAO.map((e) => ({ ...e }));
  return {
    sPorDia: positivo(escala.segundos_reais_por_dia, 1440),
    diasMes: Math.max(1, Math.round(positivo(escala.dias_por_mes, 28))),
    mesesAno: Math.max(1, Math.round(positivo(escala.meses_por_ano, 4))),
    teste: {
      diasMes: Math.max(1, Math.round(positivo(teste.dias_por_mes, 3))),
      sPorDia: positivo(teste.segundos_reais_por_dia, 20),
    },
    estacoes,
    lat: num(sol.latitude_graus, -30),
    declMax: Math.abs(num(sol.declinacao_max_graus, 24.1)),
    ampTemp: Math.max(0, num(sol.amplitude_termica_c, 4)),
    horaCalor: num(sol.hora_do_calor, 15),
    luaMin: Math.max(0, num(lua.intensidade_min, 0.08)),
    luaMax: Math.max(0, num(lua.intensidade_max, 0.5)),
  };
}

/** Declinação solar em graus no dia `d` do ano (negativa = verão do sul). */
export function declinacaoSolar(d: number, diasPorAno: number, declinacaoMax: number): number {
  return -declinacaoMax * Math.sin((2 * Math.PI * d) / Math.max(1, diasPorAno));
}

/** Fração do dia com sol a partir da declinação e da latitude (graus). */
export function fracaoDeLuz(declinacaoGraus: number, latitudeGraus: number): number {
  const t = -Math.tan(latitudeGraus * GRAU) * Math.tan(declinacaoGraus * GRAU);
  return Math.acos(Math.max(-1, Math.min(1, t))) / Math.PI;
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
  const elevacao = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const cosAlt = Math.cos(elevacao);
  const den = cosAlt * Math.cos(lat);
  let azimute: number;
  if (Math.abs(den) < 1e-6) {
    azimute = 0;
  } else {
    const cosAz = (Math.sin(dec) - sinAlt * Math.sin(lat)) / den;
    azimute = Math.acos(Math.max(-1, Math.min(1, cosAz)));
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

/** 0 = nova … 0,5 = cheia; 8 nomes para o HUD. */
export function nomeDaFase(fase: number): string {
  const f = ((fase % 1) + 1) % 1;
  const nomes = [
    'lua nova',
    'crescente fina',
    'quarto crescente',
    'crescente gibosa',
    'lua cheia',
    'minguante gibosa',
    'quarto minguante',
    'minguante fina',
  ];
  return nomes[Math.round(f * 8) % 8];
}

/** "06:32" a partir de 0–24 (arredonda para o minuto e fecha 24:00 em 00:00). */
export function formatarHora(hora: number): string {
  const total = ((Math.round(hora * 60) % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export class Tempo {
  private readonly cfg: Norm;
  private _segundos: number;
  private _acelerado: boolean;

  constructor(cfg: CalendarioConfig = {}, opcoes: { acelerado?: boolean; segundos?: number } = {}) {
    this.cfg = normalizar(cfg);
    this._acelerado = opcoes.acelerado === true;
    this._segundos = Math.max(0, num(opcoes.segundos, 0));
  }

  get acelerado(): boolean {
    return this._acelerado;
  }

  get diasPorMes(): number {
    return this._acelerado ? this.cfg.teste.diasMes : this.cfg.diasMes;
  }

  get mesesPorAno(): number {
    return this.cfg.mesesAno;
  }

  get diasPorAno(): number {
    return this.diasPorMes * this.mesesPorAno;
  }

  get segundosReaisPorDia(): number {
    return this._acelerado ? this.cfg.teste.sPorDia : this.cfg.sPorDia;
  }

  /** Segundos de jogo por segundo real. */
  get fator(): number {
    return SEGUNDOS_DIA / this.segundosReaisPorDia;
  }

  get segundos(): number {
    return this._segundos;
  }

  set segundos(v: number) {
    this._segundos = Number.isFinite(v) ? Math.max(0, v) : 0;
  }

  /** Avança o relógio com o tempo real decorrido (segundos). */
  avancar(dtReal: number): void {
    if (!Number.isFinite(dtReal) || dtReal <= 0) return;
    this._segundos += dtReal * this.fator;
  }

  /**
   * Troca entre normal e acelerado mantendo a POSIÇÃO no ano e a HORA do dia.
   * Quem está no fim do verão continua no fim do verão, e o céu não salta ao
   * apertar o botão (a data anda alguns dias, a luz não).
   */
  definirAcelerado(on: boolean): void {
    if (on === this._acelerado) return;
    const horaFracao = (this._segundos % SEGUNDOS_DIA) / SEGUNDOS_DIA;
    const fracaoAno = (this._segundos / (this.diasPorAno * SEGUNDOS_DIA)) % 1;
    this._acelerado = on;
    const dia = Math.floor(fracaoAno * this.diasPorAno);
    this._segundos = (dia + horaFracao) * SEGUNDOS_DIA;
  }

  /** Pula para estação/dia/hora (ferramenta de teste e de aparelho). */
  pularPara(alvo: { estacao?: number; diaDaEstacao?: number; hora?: number }): void {
    const diasAno = this.diasPorAno;
    const estacao = Math.max(0, Math.floor(num(alvo.estacao, 0)));
    const dia = Math.max(0, Math.floor(num(alvo.diaDaEstacao, 0)));
    const hora = num(alvo.hora, 0);
    const d = (estacao * this.diasPorMes + dia) % diasAno;
    this._segundos = (((d * SEGUNDOS_DIA + hora * 3600) % (diasAno * SEGUNDOS_DIA)) + diasAno * SEGUNDOS_DIA) % (diasAno * SEGUNDOS_DIA);
  }

  estado(): EstadoTempo {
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

    const luzSolar = suave(-6, 4, sol.elevacao);
    const luzLua = (1 - luzSolar) * iluminacaoLua;
    const temperatura =
      dadosEstacao.temperatura +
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
    };
  }
}

/** smoothstep de `a` a `b` (fora dos extremos, 0 e 1). */
function suave(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
