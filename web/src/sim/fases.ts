/**
 * FASES E RELATÓRIO (E5b do esqueleto, 2026-12-17; refaz o E5). Regra pura,
 * sem DOM, relógio nem `Math.random` (o sorteio entra por fora); números no
 * bloco `fases` de `dados/necessidades.json`. Guia:
 * `docs/guias/criatura.md#fases-e-relatório-e5b`.
 *
 * - **Fases:** bola de pelo → filhote → adulto, pela idade em dias de jogo
 *   (tempo do E1: real × RELÓGIO DE TESTE). Cada fase dura uma troca de lua
 *   (`lua_dias`, 7): a lua que fecha a fase aplica o tema dela.
 * - **Vivência:** o que ela fez (correr, andar, nadar, pular, passar frio,
 *   caçar, comer fruta, pastar, cada habilidade) é contado no dia (desde a
 *   manhã) e na semana (desde a última lua). Cada vivência tem uma
 *   referência (`ref`): o placar é quantidade ÷ referência.
 * - **Relatório:** B43 — só quando ela DORME à noite (toque ou desmaio),
 *   uma vez por noite. Traz 3 opções do tema da fase, as que mais casam com
 *   o que ela viveu no dia (depois a semana, depois a ordem dos dados).
 * - **Noites acumulam, a lua aplica:** cada escolha soma `peso_escolha` à
 *   opção; na troca de lua a vivência da semana soma `peso_vivencia`
 *   (repartido pelo placar) e uma opção é sorteada pelos pesos (favorece,
 *   não garante). Sem escolhas, a vivência decide sozinha.
 * - **Três camadas:** especialização (multiplica a receita de gasto da
 *   barra: `"sprint.sede": 0.8` = correr gasta 20 % menos sede), adaptação
 *   (soma aos números do corpo: velocidade, pulo, frio, dano) e evolução
 *   (nome e efeito no relatório; o modelo do lobo não muda).
 * - **Tema por fase:** bola de pelo → arquétipo (classes de partes);
 *   filhote → elemento inicial (no jogo libera uma habilidade a cada
 *   `libera_dias`; no teste as quatro seguem no seletor); adulto →
 *   desempenho e, com `segundo_elemento_chance` por relatório, o segundo
 *   elemento.
 * - **Aperfeiçoamento do adulto:** usar a ação melhora o número dela
 *   (correr → velocidade, pular → pulo, caçar → dano), até um teto, sem
 *   mudar o corpo.
 * - **A morte zera** idade, vivência, pesos e mudanças.
 */
import { ehRegistro, finito, taxa } from './cfg';

export type Traco = 'velocidade' | 'pulo' | 'frio' | 'dano';
export const TRACOS: readonly Traco[] = ['velocidade', 'pulo', 'frio', 'dano'];

export type Tema = 'arquetipo' | 'elemento' | 'desempenho';
export type Elemento = 'fogo' | 'agua' | 'vento' | 'cratera';
export const ELEMENTOS: readonly Elemento[] = ['fogo', 'agua', 'vento', 'cratera'];

export type Vivencia =
  | 'correr' | 'andar' | 'nadar' | 'pular' | 'frio' | 'cacar' | 'fruta' | 'pasto'
  | 'fogo' | 'agua' | 'vento' | 'cratera';

export interface DefsFase {
  nome: string;
  /** Idade (dias de jogo) em que a fase acaba; `null` na última. */
  ate_dias: number | null;
  /** Multiplicador do tamanho do lobo. */
  escala: number;
  velocidade: number;
  pulo: number;
  /** Resistência ao frio: divide o dano e a fome do frio. */
  frio: number;
  /** Dano dos golpes dela (mordida, bote, esbarrão, fogo) nos caçadores. */
  dano: number;
  tema: Tema;
}

export interface DefsVivencia {
  nome: string;
  /** `s` = segundos reais; `x` = vezes. */
  unidade: 's' | 'x';
  /** Quantidade que vale 1 no placar. */
  ref: number;
}

export interface DefsOpcao {
  /** As vivências que puxam esta opção. */
  de: Vivencia[];
  /** Nome da evolução (texto). */
  nome: string;
  /** Classe de parte (arquétipo). */
  classe?: string;
  /** Tema elemento: o elemento que ela molda. */
  elemento?: Elemento;
  /** Especialização: `"<ação|evento|frio>.<fome|sede|sono>"` → multiplicador do gasto. */
  receita: Record<string, number>;
  /** Adaptação: soma ao número (0,1 = +10 % do número da fase). */
  numeros: Partial<Record<Traco, number>>;
}

export interface DefsAperfeicoamento {
  de: Vivencia;
  /** Ganho por unidade usada (s ou vez). */
  por: number;
  max: number;
}

export interface DefsFases {
  fases: DefsFase[];
  /** Luz abaixo disto é noite: dormindo, depois do dia, abre o relatório (B43). */
  luz_anoitecer: number;
  /** Luz acima disto é dia (rearma o relatório e começa o dia da vivência). */
  luz_dia: number;
  /** Dias de jogo entre trocas de fase da lua. */
  lua_dias: number;
  /** Peso de cada escolha noturna. */
  peso_escolha: number;
  /** Peso total da vivência da semana na troca de lua. */
  peso_vivencia: number;
  /** Adulto: chance, por relatório, de uma opção ser o segundo elemento. */
  segundo_elemento_chance: number;
  /** Elemento inicial: no jogo, libera mais uma habilidade a cada tantos dias. */
  libera_dias: number;
  vivencias: Record<Vivencia, DefsVivencia>;
  temas: Record<Tema, { nome: string; opcoes: Record<string, DefsOpcao> }>;
  aperfeicoamento: Partial<Record<Traco, DefsAperfeicoamento>>;
  /** Teto da soma das melhoras das luas em cada número (0,35 = +35 %). */
  teto_melhoras: Record<Traco, number>;
  /** O menos que uma especialização deixa o gasto (0,5 = metade). */
  receita_min: number;
}

/** Uma opção do relatório (ou uma mudança já aplicada). */
export interface Opcao {
  /** `tema:id` (o segundo elemento é `segundo:<elemento>`). */
  chave: string;
  tema: Tema;
  nome: string;
  classe?: string;
  elemento?: Elemento;
  segundo?: boolean;
  receita: Record<string, number>;
  numeros: Partial<Record<Traco, number>>;
}

/** O que a lua fez. */
export interface TrocaDeLua {
  lua: number;
  tema: Tema;
  /** A mudança sorteada, ou `null` (sem peso nenhum). */
  mudanca: Opcao | null;
  /** Os pesos do sorteio (para o relatório e o registro). */
  pesos: Record<string, number>;
  /** Veio só da vivência (nenhuma escolha na semana). */
  soVivencia: boolean;
  /** O nome de cada chave dos pesos (o painel). */
  nomes: Record<string, string>;
}

export type Contagem = Partial<Record<Vivencia, number>>;

const VAZIO = (): Contagem => ({});

export class CicloDeVida {
  /** Idade em dias de jogo. */
  idadeDias = 0;
  /** O relatório está aberto, esperando a escolha. */
  relatorioAberto = false;
  /** As 3 opções do relatório aberto. */
  opcoes: Opcao[] = [];
  /** Vivência do dia (desde a manhã), da semana (desde a lua) e do adulto (aperfeiçoamento). */
  dia: Contagem = VAZIO();
  semana: Contagem = VAZIO();
  adulto: Contagem = VAZIO();
  /** Peso de cada opção escolhida nesta semana. */
  pesos: Record<string, number> = {};
  /** Escolhas desta semana (chaves, em ordem). */
  escolhas: string[] = [];
  /** Mudanças aplicadas pelas luas, em ordem. */
  mudancas: Opcao[] = [];
  /** Luas já passadas. */
  luas = 0;
  /** A última troca de lua (o painel mostra e some). */
  ultimaLua: TrocaDeLua | null = null;
  private viuDia = false;
  private viuNoite = false;

  constructor(
    private readonly defs: DefsFases,
    /** Segundos reais de um dia de jogo a 1×. */
    private readonly sPorDia: number,
    /** Sorteio em [0, 1) (quem chama passa o `Math.random`; o teste, um fixo). */
    private readonly sorteio: () => number = () => 0.5,
  ) {}

  indiceFase(idade = this.idadeDias): number {
    const f = this.defs.fases;
    for (let i = 0; i < f.length; i++) {
      const ate = f[i].ate_dias;
      if (ate === null || idade < ate) return i;
    }
    return f.length - 1;
  }

  fase(): DefsFase {
    return this.defs.fases[this.indiceFase()];
  }

  tema(): Tema {
    return this.fase().tema;
  }

  /** Conta uma vivência (`q` segundos reais ou vezes). Pausada pelo relatório, não conta. */
  viver(v: Vivencia, q = 1): void {
    if (!(q > 0) || this.relatorioAberto) return;
    this.dia[v] = (this.dia[v] ?? 0) + q;
    this.semana[v] = (this.semana[v] ?? 0) + q;
    if (this.tema() === 'desempenho') this.adulto[v] = (this.adulto[v] ?? 0) + q;
  }

  /**
   * Avança `dt` segundos de jogo (reais × relógio de teste) com a luz do sol
   * e se ela dorme. Devolve o que mudou: a fase, o relatório que abriu (B43:
   * só dormindo à noite) e a troca de lua (que aplica a mudança).
   */
  passo(dt: number, luzSolar: number, dormindo: boolean): { mudouFase: boolean; abriuRelatorio: boolean; lua: TrocaDeLua | null } {
    const antes = this.indiceFase();
    let lua: TrocaDeLua | null = null;
    if (dt > 0 && !this.relatorioAberto) {
      const idade0 = this.idadeDias;
      this.idadeDias += dt / this.sPorDia;
      const L = this.defs.lua_dias;
      if (Math.floor(this.idadeDias / L) > Math.floor(idade0 / L)) lua = this.trocarLua(this.defs.fases[this.indiceFase(idade0)].tema);
    }
    if (luzSolar >= this.defs.luz_dia) {
      this.viuDia = true;
      // A manhã começa o dia da vivência.
      if (this.viuNoite) {
        this.viuNoite = false;
        this.dia = VAZIO();
      }
    }
    const noite = ehNoite(luzSolar, this.defs);
    if (noite) this.viuNoite = true;
    let abriu = false;
    if (!lua && dormindo && this.viuDia && !this.relatorioAberto && noite) {
      this.viuDia = false;
      this.abrir();
      abriu = true;
    }
    return { mudouFase: this.indiceFase() !== antes, abriuRelatorio: abriu, lua };
  }

  /** Abre o relatório (a noite, ou o botão ABRIR RELATÓRIO AGORA). */
  abrir(): void {
    this.opcoes = this.opcoesDoDia();
    this.relatorioAberto = true;
  }

  /** Placar de uma opção numa contagem. */
  placar(o: Pick<DefsOpcao, 'de'>, c: Contagem): number {
    let s = 0;
    for (const v of o.de) s += (c[v] ?? 0) / Math.max(1e-9, this.defs.vivencias[v].ref);
    return s;
  }

  /** As 3 opções da noite: as que mais casam com o dia, depois a semana, depois a ordem dos dados. */
  opcoesDoDia(): Opcao[] {
    const tema = this.tema();
    const lista = Object.entries(this.defs.temas[tema].opcoes)
      .filter(([, o]) => !(tema === 'elemento' && o.elemento && this.elementos().includes(o.elemento)))
      .map(([id, o], i) => ({ id, o, i, dia: this.placar(o, this.dia), semana: this.placar(o, this.semana) }));
    lista.sort((a, b) => b.dia - a.dia || b.semana - a.semana || a.i - b.i);
    const r = lista.slice(0, 3).map(({ id, o }) => opcaoDe(tema, id, o));
    // Adulto, com o primeiro elemento e sem o segundo: às vezes o segundo aparece no lugar da 3ª.
    if (tema === 'desempenho' && this.elementos().length === 1 && this.sorteio() < this.defs.segundo_elemento_chance) {
      const s = this.segundoElemento();
      if (s) r[Math.min(2, r.length - 1)] = s;
    }
    return r;
  }

  /** O segundo elemento que mais casa com a semana (fora o que ela já tem). */
  private segundoElemento(): Opcao | null {
    const ops = Object.entries(this.defs.temas.elemento.opcoes).filter(([, o]) => o.elemento && !this.elementos().includes(o.elemento));
    if (!ops.length) return null;
    ops.sort((a, b) => this.placar(b[1], this.semana) - this.placar(a[1], this.semana));
    const [id, o] = ops[0];
    return { ...opcaoDe('elemento', id, o), chave: `segundo:${o.elemento}`, tema: 'desempenho', segundo: true, nome: `SEGUNDO ELEMENTO: ${o.nome}` };
  }

  /** A escolha da noite (índice da opção). Soma peso; quem aplica é a lua. */
  escolher(i: number): Opcao | null {
    if (!this.relatorioAberto) return null;
    const o = this.opcoes[i];
    if (!o) return null;
    this.relatorioAberto = false;
    this.pesos[o.chave] = (this.pesos[o.chave] ?? 0) + this.defs.peso_escolha;
    this.escolhas.push(o.chave);
    this.lembrar.set(o.chave, o);
    this.opcoes = [];
    return o;
  }

  /** Fecha o relatório sem escolher (o botão de teste, ou a morte). */
  fechar(): void {
    this.relatorioAberto = false;
    this.opcoes = [];
  }

  /** As opções escolhidas na semana (para achar o segundo elemento na hora da lua). */
  private readonly lembrar = new Map<string, Opcao>();

  /** Os pesos que a lua vai sortear agora (escolhas + vivência da semana). */
  pesosDaLua(tema: Tema): { pesos: Record<string, number>; opcoes: Map<string, Opcao> } {
    const opcoes = new Map<string, Opcao>();
    const pesos: Record<string, number> = {};
    const defsTema = this.defs.temas[tema].opcoes;
    const placares: [string, number][] = [];
    for (const [id, o] of Object.entries(defsTema)) {
      if (tema === 'elemento' && o.elemento && this.elementos().includes(o.elemento)) continue;
      const op = opcaoDe(tema, id, o);
      opcoes.set(op.chave, op);
      placares.push([op.chave, this.placar(o, this.semana)]);
    }
    const total = placares.reduce((s, [, p]) => s + p, 0);
    if (total > 0) for (const [k, p] of placares) if (p > 0) pesos[k] = (p / total) * this.defs.peso_vivencia;
    for (const [k, p] of Object.entries(this.pesos)) {
      const op = opcoes.get(k) ?? this.lembrar.get(k);
      if (!op) continue;
      opcoes.set(k, op);
      pesos[k] = (pesos[k] ?? 0) + p;
    }
    return { pesos, opcoes };
  }

  /** A troca de lua: sorteia pelos pesos, aplica e começa a semana nova. */
  trocarLua(tema: Tema = this.tema()): TrocaDeLua {
    const { pesos, opcoes } = this.pesosDaLua(tema);
    const soVivencia = this.escolhas.length === 0;
    const chave = sortearPeso(pesos, this.sorteio());
    const mudanca = chave ? opcoes.get(chave) ?? null : null;
    if (mudanca) this.mudancas.push(mudanca);
    this.luas++;
    this.semana = VAZIO();
    this.pesos = {};
    this.escolhas = [];
    this.lembrar.clear();
    const nomes: Record<string, string> = {};
    for (const k of Object.keys(pesos)) nomes[k] = opcoes.get(k)?.nome ?? k;
    const r = { lua: this.luas, tema, mudanca, pesos, soVivencia, nomes };
    this.ultimaLua = r;
    return r;
  }

  /** Teste: pula a idade até a próxima troca de lua e a aplica. */
  pularParaLua(): { mudouFase: boolean; lua: TrocaDeLua } {
    const antes = this.indiceFase();
    const tema = this.tema();
    const L = this.defs.lua_dias;
    this.fechar();
    this.idadeDias = (Math.floor(this.idadeDias / L + 1e-9) + 1) * L;
    const lua = this.trocarLua(tema);
    return { mudouFase: this.indiceFase() !== antes, lua };
  }

  /** Teste: põe a idade no começo da fase `i` (as mudanças ficam). */
  irParaFase(i: number): void {
    const f = this.defs.fases;
    const k = Math.max(0, Math.min(f.length - 1, i));
    this.idadeDias = k === 0 ? 0 : f[k - 1].ate_dias ?? 0;
    this.luas = Math.floor(this.idadeDias / this.defs.lua_dias);
    this.fechar();
    this.semana = VAZIO();
    this.pesos = {};
    this.escolhas = [];
  }

  /** Os elementos que ela já moldou (inicial, depois o segundo). */
  elementos(): Elemento[] {
    const r: Elemento[] = [];
    for (const m of this.mudancas) if (m.elemento && !r.includes(m.elemento)) r.push(m.elemento);
    return r;
  }

  /** Especialização: o multiplicador do gasto `alvo.nec` (produto das mudanças). */
  receita(): Record<string, number> {
    const r: Record<string, number> = {};
    for (const m of this.mudancas) for (const [k, x] of Object.entries(m.receita)) r[k] = (r[k] ?? 1) * x;
    for (const k of Object.keys(r)) r[k] = Math.max(this.defs.receita_min, r[k]);
    return r;
  }

  /** As melhoras das luas num número, sem o teto. */
  private somaDasLuas(t: Traco): number {
    let soma = 0;
    for (const m of this.mudancas) soma += m.numeros[t] ?? 0;
    return soma;
  }

  /** As luas já deram a este número tudo o que podem? */
  noTeto(t: Traco): boolean {
    return this.somaDasLuas(t) >= this.defs.teto_melhoras[t] - 1e-9;
  }

  /** Aperfeiçoamento do adulto (0..max) de um traço. */
  aperfeicoamento(t: Traco): number {
    const a = this.defs.aperfeicoamento[t];
    if (!a) return 0;
    return Math.min(a.max, (this.adulto[a.de] ?? 0) * a.por);
  }

  /** O número que vale agora: o da fase × (1 + adaptações, até o teto) × (1 + aperfeiçoamento). */
  fator(t: Traco): number {
    return this.fase()[t] * (1 + Math.min(this.defs.teto_melhoras[t], this.somaDasLuas(t))) * (1 + this.aperfeicoamento(t));
  }

  /** E5c: o que vai ao save (cópias; as opções são dados planos). */
  exportar(): EstadoCiclo {
    const c = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
    return {
      idadeDias: this.idadeDias, luas: this.luas,
      dia: { ...this.dia }, semana: { ...this.semana }, adulto: { ...this.adulto },
      pesos: { ...this.pesos }, escolhas: [...this.escolhas], mudancas: c(this.mudancas),
      lembrar: c([...this.lembrar.entries()]), viuDia: this.viuDia, viuNoite: this.viuNoite,
      relatorioAberto: this.relatorioAberto, opcoes: c(this.opcoes),
    };
  }

  /** E5c: volta do save (o que falta ou não é número vira o começo). */
  importar(e: EstadoCiclo): void {
    this.zerar();
    const num = (v: unknown): number => taxa(v, 0);
    const cont = (o: unknown): Contagem => {
      const r: Contagem = VAZIO();
      if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (k in this.defs.vivencias) r[k as Vivencia] = num(v);
      return r;
    };
    this.idadeDias = num(e.idadeDias);
    this.luas = Math.floor(num(e.luas));
    this.dia = cont(e.dia);
    this.semana = cont(e.semana);
    this.adulto = cont(e.adulto);
    for (const [k, v] of Object.entries(e.pesos ?? {})) if (num(v) > 0) this.pesos[k] = num(v);
    this.escolhas = Array.isArray(e.escolhas) ? e.escolhas.filter((k) => typeof k === 'string') : [];
    this.mudancas = Array.isArray(e.mudancas) ? e.mudancas.filter(opcaoValida) : [];
    for (const par of Array.isArray(e.lembrar) ? e.lembrar : []) if (Array.isArray(par) && typeof par[0] === 'string' && opcaoValida(par[1])) this.lembrar.set(par[0], par[1]);
    this.viuDia = !!e.viuDia;
    this.viuNoite = !!e.viuNoite;
    const ops = Array.isArray(e.opcoes) ? e.opcoes.filter(opcaoValida) : [];
    if (e.relatorioAberto && ops.length) {
      this.relatorioAberto = true;
      this.opcoes = ops;
    }
  }

  /** A morte: tudo volta ao começo. */
  zerar(): void {
    this.idadeDias = 0;
    this.fechar();
    this.dia = VAZIO();
    this.semana = VAZIO();
    this.adulto = VAZIO();
    this.pesos = {};
    this.escolhas = [];
    this.mudancas = [];
    this.lembrar.clear();
    this.luas = 0;
    this.ultimaLua = null;
    this.viuDia = false;
    this.viuNoite = false;
  }
}

/** E5c: o ciclo no save (`sim/salvar_vida`). */
export interface EstadoCiclo {
  idadeDias: number;
  luas: number;
  dia: Contagem;
  semana: Contagem;
  adulto: Contagem;
  pesos: Record<string, number>;
  escolhas: string[];
  mudancas: Opcao[];
  lembrar: [string, Opcao][];
  viuDia: boolean;
  viuNoite: boolean;
  relatorioAberto: boolean;
  opcoes: Opcao[];
}

/** E5c: uma opção lida do save tem o mínimo para valer (chave, tema, nome, receita e números). */
function opcaoValida(o: unknown): o is Opcao {
  if (!o || typeof o !== 'object') return false;
  const p = o as Record<string, unknown>;
  return typeof p.chave === 'string' && typeof p.tema === 'string' && typeof p.nome === 'string'
    && !!p.receita && typeof p.receita === 'object' && !!p.numeros && typeof p.numeros === 'object';
}

/** E5c: a troca de lua lida do save dá para mostrar no painel? */
export function luaValida(o: unknown): o is TrocaDeLua {
  if (!ehRegistro(o)) return false;
  const numeros = ehRegistro(o.pesos) && Object.values(o.pesos).every(finito);
  return finito(o.lua) && typeof o.tema === 'string' && numeros && ehRegistro(o.nomes) && (o.mudanca === null || opcaoValida(o.mudanca));
}

function opcaoDe(tema: Tema, id: string, o: DefsOpcao): Opcao {
  return { chave: `${tema}:${id}`, tema, nome: o.nome, classe: o.classe, elemento: o.elemento, receita: { ...o.receita }, numeros: { ...o.numeros } };
}

/** Sorteio pelos pesos (`u` em [0, 1)); `null` sem peso nenhum. Ordem estável das chaves. */
export function sortearPeso(pesos: Record<string, number>, u: number): string | null {
  const itens = Object.entries(pesos).filter(([, p]) => p > 0);
  const total = itens.reduce((s, [, p]) => s + p, 0);
  if (!(total > 0)) return null;
  let alvo = Math.min(Math.max(u, 0), 1 - 1e-12) * total;
  for (const [k, p] of itens) {
    if (alvo < p) return k;
    alvo -= p;
  }
  return itens[itens.length - 1][0];
}

/** B43: é noite (para o relatório): a luz do sol abaixo de `luz_anoitecer`. */
export function ehNoite(luzSolar: number, defs: Pick<DefsFases, 'luz_anoitecer'>): boolean {
  return luzSolar < defs.luz_anoitecer;
}

/**
 * O que o corpo recebe: desligada, tudo 1 (o jogo de antes, o lobo no
 * tamanho normal e sem relatório).
 */
export function fatoresDoCiclo(ligada: boolean, c: CicloDeVida): Record<'escala' | Traco, number> {
  if (!ligada) return { escala: 1, velocidade: 1, pulo: 1, frio: 1, dano: 1 };
  return { escala: c.fase().escala, velocidade: c.fator('velocidade'), pulo: c.fator('pulo'), frio: c.fator('frio'), dano: c.fator('dano') };
}

/** No jogo, as habilidades liberadas na idade: o elemento inicial, e mais uma a cada `libera_dias` depois dele. */
export function habilidadesLiberadas(inicial: Elemento | null, diasDesde: number, liberaDias: number): Elemento[] {
  if (!inicial) return [];
  const resto = ELEMENTOS.filter((e) => e !== inicial);
  const n = Math.min(resto.length, Math.floor(Math.max(0, diasDesde) / Math.max(1e-9, liberaDias)));
  return [inicial, ...resto.slice(0, n)];
}

/** Rótulo curto do traço. */
export function nomeDoTraco(t: Traco): string {
  return t === 'velocidade' ? 'VELOCIDADE' : t === 'pulo' ? 'PULO' : t === 'frio' ? 'RESISTÊNCIA AO FRIO' : 'DANO';
}

const NOME_ALVO: Record<string, string> = {
  sprint: 'CORRER', trote: 'TROTAR', andando: 'ANDAR', parado: 'PARADA', nado: 'NADAR',
  pulo: 'PULO', bote: 'BOTE', mordida: 'MORDIDA', esbarrao: 'ESBARRÃO', comando: 'COMANDO',
  fogo: 'FOGO', vento: 'VENTO', cratera: 'CRATERA', agua: 'ÁGUA', frio: 'FRIO',
};

/** O efeito das camadas em texto: "CORRER −20 % SEDE · VELOCIDADE +10 %". */
export function textoDoEfeito(o: Pick<Opcao, 'receita' | 'numeros'>): string {
  const p: string[] = [];
  const pct = (v: number): string => `${Math.round(Math.abs(v) * 100)} %`;
  for (const [k, x] of Object.entries(o.receita)) {
    const [alvo, nec] = k.split('.');
    p.push(`${NOME_ALVO[alvo] ?? alvo.toUpperCase()} ${x < 1 ? '−' : '+'}${pct(1 - x)} ${nec.toUpperCase()}`);
  }
  for (const t of TRACOS) {
    const v = o.numeros[t];
    if (v) p.push(`${nomeDoTraco(t)} ${v > 0 ? '+' : '−'}${pct(v)}`);
  }
  return p.join(' · ');
}

/** A vivência do dia em texto: "CORREU 40 s · PULOU 12×" (as 4 maiores pelo placar). */
export function textoDaVivencia(c: Contagem, defs: Pick<DefsFases, 'vivencias'>): string {
  const itens = (Object.entries(c) as [Vivencia, number][])
    .filter(([, q]) => q > 0)
    .sort((a, b) => b[1] / defs.vivencias[b[0]].ref - a[1] / defs.vivencias[a[0]].ref)
    .slice(0, 4);
  if (!itens.length) return 'QUASE NADA';
  return itens.map(([v, q]) => {
    const d = defs.vivencias[v];
    return d.unidade === 's' ? `${d.nome} ${Math.round(q)} s` : `${d.nome} ${Math.round(q)}×`;
  }).join(' · ');
}
