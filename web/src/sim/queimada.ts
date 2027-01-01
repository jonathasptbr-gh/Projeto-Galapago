/**
 * A QUEIMADA QUE FICA — LÓGICA PURA (operador: o que o jogador viu queimar fica como foi; longe dele o fogo segue, por alto).
 * A grade do fogo é só a janela. O que sai dela fica aqui, em blocos do mundo: quanto sobrou de cada camada em cada célula
 * tocada. Na volta, a célula cresce de uma vez os dias que passaram. O fogo que ardia ao sair, ou que chegou à borda da janela,
 * deixa uma PONTA fora dela: quando o mato em volta entra na janela, uma conta só, sem sorteio e sem vento, diz até onde a frente
 * foi no mato seco desde então, o que já queimou, o que ainda arde e o que rebrotou. A chuva e o fim da seca fecham as pontas.
 * Nenhuma célula queima antes da última hora em que ela a teve à vista (`visto`): o que ela viu escapar, escapou.
 * Vai ao save como texto. Números em `dados/fogo.json` (`longe`).
 */
import type { Agua } from './agua';
import { finito, numerosDe, secao } from './cfg';
import { AMBIENTE_NEUTRO, CAMADAS, PADRAO, type AmbienteFogo, type Fogo, rebrotaPorAlto } from './fogo';

/** Reserva do JSON (mesmos valores). */
export const PADRAO_LONGE = {
  /** `frente_ms`: a velocidade da frente onde o limiar de acender é 1 (o mato mais difícil de acender a atrasa na mesma proporção); os tetos do que se guarda. */
  longe: { frente_ms: 0.13, blocos: 1024, pontas: 2048 },
};
/** O lado do bloco (células). */
const BLOCO = 16;
const CELULAS = BLOCO * BLOCO;
/** O que sobrou se grava em 64 passos, uma letra por camada. */
const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', CHEIA = LETRAS.length - 1;

/** `crescidos`: até quando a rebrota dele já foi contada; `resta`: três frações por célula (1: inteira, ou não há). */
interface Bloco { crescidos: number; resta: Float32Array; /** Como ele vai ao save, até mudar. */ texto?: string }
/**
 * A célula de mundo, do mato seco, que ardeu no relógio de `t` a `ate` e pode ter passado o fogo adiante. `fim`: quando a chuva, a neve
 * ou o fim da seca pararam o fogo dela (`Infinity`: ainda não); `arde`: ainda ardia ao sair da vista. Só vive fora da janela: dentro, a grade sabe.
 */
interface Ponta { readonly x: number; readonly z: number; readonly t: number; readonly ate: number; fim: number; readonly arde: boolean }
/** De quantos dias de rebrota, ou de quantos segundos, em quantos o diário ganha uma linha, e quantas linhas ele guarda. */
const DIARIO = { dias: 0.25, s: 600, linhas: 256 };
/** Quantas paradas do fogo e quantos blocos vistos, dos mais novos, se guardam. */
const PARADAS = 64, VISTOS = 2048;
/** Quantos blocos longe dela rebrotam a cada troca: só o que já voltou inteiro sai do save, e não há pressa. */
const PODA = 24;

const chave = (x: number, z: number): string => `${x},${z}`;
/** Os blocos que a janela da grade toca. */
function blocosDe({ origem: [ox, oz], largura, altura }: Fogo): string[] {
  const nomes: string[] = [];
  for (let z = Math.floor(oz / BLOCO); z * BLOCO < oz + altura; z++) for (let x = Math.floor(ox / BLOCO); x * BLOCO < ox + largura; x++) nomes.push(chave(x, z));
  return nomes;
}
const inteira = (r: Float32Array, k: number): boolean => r[k] >= 1 && r[k + 1] >= 1 && r[k + 2] >= 1;

export class Queimada {
  private readonly cfg: Readonly<(typeof PADRAO_LONGE)['longe']>;
  private readonly rebrota: readonly [number, number, number];
  private readonly blocos = new Map<string, Bloco>();
  private readonly pontas = new Map<string, Ponta>();
  /** Os dias de rebrota desde sempre, no ritmo de cada estação. */
  private crescidos = 0;
  /** A última secura em que o fogo ainda andava. */
  private secura = 0;
  private relogio = 0;
  /** Os dias de rebrota e a secura em cada hora do relógio: quem queimou antes já cresceu mais, e a mata que não estava seca não queimou. */
  private diario: [number, number, number][] = [];
  /** O relógio em que cada bloco saiu da vista pela última vez, do mais antigo ao mais novo; só enquanto há fogo de antes disso. */
  private readonly visto = new Map<string, number>();
  /** O bloco visto mais novo que o teto fez esquecer: o fogo de antes dele não anda mais. */
  private esquece = -1;
  /** Quando a chuva, a neve ou o fim da seca pararam o fogo. */
  private paradas: number[] = [];
  private seco = false;
  /** Onde a poda dos blocos parou. */
  private roda = 0;

  constructor(private readonly cru: unknown = {}) {
    this.cfg = numerosDe(cru, PADRAO_LONGE).longe;
    const { capim, arbusto, arvore } = numerosDe(secao(cru, 'camadas'), PADRAO.camadas);
    this.rebrota = [capim.rebrota_dias, arbusto.rebrota_dias, arvore.rebrota_dias];
  }

  /** Há o que envelhecer? Sem isto o quadro não lê o ambiente. */
  get guarda(): boolean {
    return this.blocos.size > 0 || this.pontas.size > 0;
  }

  /** O tempo passa para o que está fora da janela. */
  passo(fogo: Fogo, amb: Readonly<Pick<AmbienteFogo, 'secura' | 'chuva' | 'neve' | 'crescimento' | 'dias'>>): void {
    this.crescidos += amb.dias * amb.crescimento;
    this.relogio = fogo.relogio;
    const seco = fogo.arSeco(amb), [t, c] = this.diario.at(-1) ?? [-Infinity, 0];
    if (seco) this.secura = amb.secura;
    else if (this.seco) {
      if (this.paradas.push(this.relogio) > PARADAS) this.paradas.shift();
      for (const p of this.pontas.values()) p.fim = Math.min(p.fim, this.relogio);
    }
    this.seco = seco;
    if ((this.crescidos - c >= DIARIO.dias || this.relogio - t >= DIARIO.s) && this.diario.push([this.relogio, this.crescidos, this.secura]) > DIARIO.linhas) this.diario.shift();
  }

  /** Os dias de rebrota desde o relógio `t`, e a secura que havia nele. */
  private na(t: number): { dias: number; secura: number } {
    const D = this.diario;
    let k = D.length - 1;
    while (k >= 0 && D[k][0] > t) k--;
    const agora = [this.relogio, this.crescidos, this.secura] as const, [t0, c0, s0] = D[Math.max(0, k)] ?? agora, [t1, c1, s1] = (k < 0 ? D[0] : D[k + 1]) ?? agora, f = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
    return { dias: this.crescidos - (c0 + (c1 - c0) * f), secura: s0 + (s1 - s0) * f };
  }

  /** Quando parou a frente que ardia em `t` (`Infinity`: ainda anda). De antes das paradas guardadas, parou ali mesmo. */
  private fim(t: number): number {
    return this.paradas.length >= PARADAS && t < this.paradas[0] ? t : this.paradas.find((p) => p >= t) ?? Infinity;
  }

  /** A janela `depois` tomou o lugar de `antes` (`null`: nenhuma fica): guarda o que saiu e as pontas do fogo. */
  sair(antes: Fogo, depois: Fogo | null): void {
    this.guardar(antes, depois);
    this.podar();
    this.aparar();
  }

  private guardar(antes: Fogo, depois: Fogo | null): void {
    const agora = this.relogio, L = antes.largura, [ox, oz] = antes.origem;
    let b: Bloco | null = null, doBloco = '', primeira = Infinity;
    for (const i of antes.ativos()) {
      const lx = i % L, lz = Math.floor(i / L), x = ox + lx, z = oz + lz, fica = depois?.dentro({ x: x - depois.origem[0], y: z - depois.origem[1] }) ?? false;
      const arde = antes.calor[i] > 0, t = antes.acesaEm[i], seca = t >= 0, borda = lx === 0 || lz === 0 || lx === L - 1 || lz === antes.altura - 1;
      if (seca) primeira = Math.min(primeira, t);
      if (seca && t > this.esquece && ((arde && !fica) || borda)) {
        this.apontar({ x, z, t, arde, ate: arde ? Math.max(t + antes.duracao(i), agora + 1) : antes.apagouEm[i], fim: !arde ? this.fim(t) : this.seco ? Infinity : agora });
      }
      if (fica || !(arde || antes.queimado[i] > 0)) continue;
      // O que arde no mato verde acaba de queimar e para ali.
      const bx = Math.floor(x / BLOCO), bz = Math.floor(z / BLOCO), nome = chave(bx, bz), k = 3 * ((z - bz * BLOCO) * BLOCO + x - bx * BLOCO);
      if (!b || nome !== doBloco) b = this.bloco((doBloco = nome));
      const { resta } = b;
      CAMADAS.forEach((camada, c) => {
        const carga = antes.carga[camada][i];
        resta[k + c] = carga <= 0 ? 1 : arde && !seca && antes.acesas[i] & (1 << c) ? 0 : Math.min(1, antes.resta[camada][i] / carga);
      });
      b.texto = undefined;
    }
    for (const k of blocosDe(antes)) {
      this.visto.delete(k);
      this.visto.set(k, agora);
    }
    for (const p of this.pontas.values()) primeira = Math.min(primeira, p.t);
    for (const [k, t] of this.visto) {
      if (t >= primeira && this.visto.size <= VISTOS) break;
      this.visto.delete(k);
      if (t >= primeira) this.esquece = t;
    }
    for (const [k, p] of this.pontas) if (p.t <= this.esquece) this.pontas.delete(k);
  }

  /** A janela nova chegou: devolve a ela o que estava guardado e faz a conta do fogo que correu fora de vista. */
  entrar(agora: Fogo, antes: Fogo | null, agua?: Agua): void {
    const [ox, oz] = agora.origem, L = agora.largura, nova = (x: number, z: number): boolean => !antes || !antes.dentro({ x: x - antes.origem[0], y: z - antes.origem[1] });
    for (const nome of blocosDe(agora)) {
      const b = this.blocos.get(nome), [bx, bz] = nome.split(',').map(Number);
      if (!b) continue;
      this.crescer(b);
      let sobra = false;
      for (let c = 0; c < CELULAS; c++) {
        const k = c * 3, x = bx * BLOCO + (c % BLOCO), z = bz * BLOCO + Math.floor(c / BLOCO), dentro = agora.dentro({ x: x - ox, y: z - oz });
        if (inteira(b.resta, k)) continue;
        if (!dentro) {
          sobra = true;
          continue;
        }
        if (nova(x, z)) agora.restaurar((z - oz) * L + x - ox, b.resta[k], b.resta[k + 1], b.resta[k + 2]);
        b.resta.fill(1, k, k + 3);
      }
      b.texto = undefined;
      if (!sobra) this.blocos.delete(nome);
    }
    this.correr(agora, nova, agua);
  }

  /** A frente anda das pontas pelo mato seco que acabou de entrar. */
  private correr(fogo: Fogo, nova: (x: number, z: number) => boolean, agua?: Agua): void {
    if (!this.pontas.size) return;
    const [ox, oz] = fogo.origem, L = fogo.largura, A = fogo.altura, amb: AmbienteFogo = { ...AMBIENTE_NEUTRO }, agora = this.relogio, { frente_ms } = this.cfg;
    const quando = new Float64Array(L * A).fill(Infinity), parada = new Float64Array(L * A), secas = new Uint8Array(L * A), fila = new Fila(), alcancadas: number[] = [];
    const vizinhas = (x: number, z: number, t: number, ate: number, fim: number): void => {
      amb.secura = this.na(t).secura;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const c = { x: x + dx - ox, y: z + dz - oz };
        if ((!dx && !dz) || !fogo.dentro(c) || !nova(x + dx, z + dz)) continue;
        const i = fogo.indice(c);
        // (o limiar já traz o desvio de cada célula: a frente não anda reta)
        if (t >= quando[i] || !fogo.podeQueimar(i)) continue;
        const u = fogo.umidade(i, amb, agua), seca = fogo.seca(i, amb, agua);
        if (!seca && (u >= PADRAO.campo.umidade_nao_queima || !fogo.chamusca(i))) continue;
        const chega = Math.max(t + (Math.hypot(dx, dz) * fogo.limiar(i, u)) / frente_ms, this.visto.get(chave(Math.floor((x + dx) / BLOCO), Math.floor((z + dz) / BLOCO))) ?? -1);
        if (chega >= Math.min(agora, fim, ate) || chega >= quando[i]) continue;
        if (quando[i] === Infinity) alcancadas.push(i);
        quando[i] = chega;
        parada[i] = fim;
        secas[i] = Number(seca);
        // A borda do verde chamusca e não passa adiante.
        if (seca) fila.por(i, chega);
      }
    };
    // Primeiro, o que cada ponta deixou nela mesma; depois, o que ela passou adiante.
    for (const { x, z, t, ate, fim, arde } of this.pontas.values()) {
      if (!fogo.dentro({ x: x - ox, y: z - oz }) || !nova(x, z)) continue;
      const i = (z - oz) * L + x - ox;
      quando[i] = t;
      if (arde) this.acabar(fogo, i, t, fim, true);
      else fogo.ardeu(i, t, ate, this.na(ate).dias);
    }
    for (const [k, { x, z, t, ate, fim }] of this.pontas) {
      const lx = x - ox, lz = z - oz;
      if (lx < -1 || lz < -1 || lx > L || lz > A) continue;
      vizinhas(x, z, t, ate, fim);
      // Dentro da janela, é a grade que guarda quando ela ardeu.
      if (fogo.dentro({ x: lx, y: lz })) this.pontas.delete(k);
    }
    for (let i = fila.tirar(); i >= 0; i = fila.tirar()) vizinhas(ox + (i % L), oz + Math.floor(i / L), quando[i], quando[i] + fogo.duracao(i), parada[i]);
    for (const i of alcancadas) this.acabar(fogo, i, quando[i], parada[i], secas[i] === 1);
  }

  /** A célula em que o fogo chegou no relógio `t`: ainda arde, ou queimou até acabar ou até a chuva, e rebrotou desde então. */
  private acabar(fogo: Fogo, i: number, t: number, fim: number, seca: boolean): void {
    const apaga = t + fogo.duracao(i);
    if (apaga > this.relogio && fim === Infinity) {
      fogo.reacender(i, t, seca);
      return;
    }
    const ate = Math.min(apaga, fim), { dias } = this.na(ate);
    fogo.restaurar(i, ...rebrotaPorAlto(fogo.sobraDepois(i, ate - t), dias, this.rebrota));
    if (seca) fogo.ardeu(i, t, ate, dias);
  }

  private apontar(p: Ponta): void {
    this.pontas.set(chave(p.x, p.z), p);
  }

  private crescer(b: Bloco): void {
    const dias = this.crescidos - b.crescidos;
    b.crescidos = this.crescidos;
    if (dias <= 0) return;
    b.texto = undefined;
    for (let k = 0; k < b.resta.length; k += 3) if (!inteira(b.resta, k)) b.resta.set(rebrotaPorAlto([b.resta[k], b.resta[k + 1], b.resta[k + 2]], dias, this.rebrota), k);
  }

  private bloco(k: string): Bloco {
    const b = this.blocos.get(k) ?? { crescidos: this.crescidos, resta: new Float32Array(3 * CELULAS).fill(1) };
    this.crescer(b);
    this.blocos.set(k, b);
    return b;
  }

  /** O bloco que já rebrotou por inteiro sai: uns poucos por vez, em roda. */
  private podar(): void {
    const chaves = [...this.blocos.keys()];
    for (let n = Math.min(PODA, chaves.length); n > 0; n--) {
      const k = chaves[this.roda++ % chaves.length], b = this.blocos.get(k);
      if (!b) continue;
      this.crescer(b);
      if (b.resta.every((v) => v >= 1)) this.blocos.delete(k);
    }
  }

  /** Acima do teto, saem os mais antigos. */
  private aparar(): void {
    for (const [mapa, teto] of [[this.blocos, this.cfg.blocos], [this.pontas, this.cfg.pontas]] as const) for (const k of mapa.keys()) {
      if (mapa.size <= teto) break;
      mapa.delete(k);
    }
  }

  // ------------------------------------------------------------- o save

  /** O texto do save, com a janela de agora junto; vazio se nada queimou. O jogo segue como estava. */
  texto(fogo: Fogo): string {
    const c = new Queimada(this.cru);
    c.crescidos = this.crescidos;
    c.relogio = fogo.relogio;
    c.paradas = this.paradas;
    c.seco = this.seco;
    c.esquece = this.esquece;
    for (const [k, t] of this.visto) c.visto.set(k, t);
    // Só os blocos da janela mudam aqui: os outros vão como estão, com o texto já feito.
    const daqui = new Set(blocosDe(fogo));
    for (const [k, b] of this.blocos) c.blocos.set(k, daqui.has(k) ? { crescidos: b.crescidos, resta: b.resta.slice() } : b);
    for (const [k, p] of this.pontas) c.pontas.set(k, { ...p });
    c.guardar(fogo, null);
    c.aparar();
    if (!c.guarda) return '';
    const arredonda = (n: number): number => Math.round(n * 1000) / 1000;
    return JSON.stringify({
      relogio: arredonda(c.relogio), crescidos: arredonda(c.crescidos), secura: arredonda(this.secura), seco: this.seco, paradas: this.paradas.map(arredonda), diario: this.diario.map((l) => l.map(arredonda)),
      visto: Object.fromEntries([...c.visto].map(([k, t]) => [k, arredonda(t)])), esquece: arredonda(c.esquece),
      blocos: Object.fromEntries([...c.blocos].map(([k, b]) => [k, [arredonda(b.crescidos), (b.texto ??= escrever(b.resta))]])),
      pontas: [...c.pontas.values()].map((p) => [p.x, p.z, arredonda(p.t), arredonda(p.ate), Number.isFinite(p.fim) ? arredonda(p.fim) : -1, Number(p.arde)]),
    });
  }

  /** Lê o texto do save e acerta o relógio do fogo; o que não se entende é queimada nenhuma. */
  ler(texto: string | null | undefined, fogo: Fogo): void {
    if (!texto) return;
    try {
      const d = JSON.parse(texto) as { relogio: unknown; crescidos: unknown; secura: unknown; seco: unknown; paradas: unknown[]; diario: unknown[]; visto: Record<string, unknown>; esquece: unknown; blocos: Record<string, unknown>; pontas: unknown[] };
      const { relogio, crescidos, secura } = d;
      if (!finito(relogio) || !finito(crescidos) || !finito(secura)) return;
      const numeros = (l: unknown, n: number): l is number[] => Array.isArray(l) && l.length === n && l.every(finito);
      this.relogio = fogo.relogio = relogio;
      this.crescidos = crescidos;
      this.secura = secura;
      this.seco = d.seco === true;
      this.paradas = d.paradas.filter(finito);
      this.diario = d.diario.filter((l): l is [number, number, number] => numeros(l, 3));
      for (const [k, t] of Object.entries(d.visto)) if (finito(t)) this.visto.set(k, t);
      if (finito(d.esquece)) this.esquece = d.esquece;
      for (const [k, v] of Object.entries(d.blocos)) {
        const [quando, texto] = Array.isArray(v) ? (v as unknown[]) : [], resta = finito(quando) && typeof texto === 'string' && /^-?\d+,-?\d+$/.test(k) ? decifrar(texto) : null;
        if (resta) this.blocos.set(k, { crescidos: quando as number, resta, texto: texto as string });
      }
      for (const p of d.pontas) {
        if (!numeros(p, 6)) continue;
        const [x, z, t, ate, fim, arde] = p;
        this.apontar({ x, z, t, ate, fim: fim < 0 ? Infinity : fim, arde: arde === 1 });
      }
    } catch {
      // Texto estragado: o mundo abre sem ela.
    }
    this.aparar();
  }
}

/** Trechos de células iguais: quantas (até 64) e as três camadas. */
function escrever(resta: Float32Array): string {
  let s = '', antes = '', n = 0;
  const soltar = (): void => { if (n) s += LETRAS[n - 1] + antes; };
  for (let k = 0; k < resta.length; k += 3) {
    const t = LETRAS[Math.round(resta[k] * CHEIA)] + LETRAS[Math.round(resta[k + 1] * CHEIA)] + LETRAS[Math.round(resta[k + 2] * CHEIA)];
    if (t === antes && n < 64) n++;
    else {
      soltar();
      antes = t;
      n = 1;
    }
  }
  soltar();
  return s;
}

function decifrar(s: string): Float32Array | null {
  const resta = new Float32Array(3 * CELULAS);
  let k = 0;
  for (let c = 0; c < s.length; c += 4) {
    const [n, a, b, d] = [0, 1, 2, 3].map((q) => LETRAS.indexOf(s[c + q] ?? ' '));
    if (Math.min(n, a, b, d) < 0 || k + 3 * (n + 1) > resta.length) return null;
    for (let q = 0; q <= n; q++, k += 3) resta.set([a / CHEIA, b / CHEIA, d / CHEIA], k);
  }
  return k === resta.length ? resta : null;
}

/** A próxima célula é sempre a de menor tempo. */
class Fila {
  private readonly itens: { i: number; t: number }[] = [];

  por(i: number, t: number): void {
    const f = this.itens;
    let k = f.push({ i, t }) - 1;
    while (k > 0) {
      const pai = (k - 1) >> 1;
      if (f[pai].t <= f[k].t) break;
      [f[pai], f[k]] = [f[k], f[pai]];
      k = pai;
    }
  }

  /** −1: vazia. */
  tirar(): number {
    const f = this.itens, topo = f[0], ultimo = f.pop();
    if (!topo || !ultimo) return -1;
    if (f.length) {
      f[0] = ultimo;
      for (let k = 0; ;) {
        const e = 2 * k + 1, d = e + 1, m = d < f.length && f[d].t < f[e].t ? d : e;
        if (m >= f.length || f[m].t >= f[k].t) break;
        [f[m], f[k]] = [f[k], f[m]];
        k = m;
      }
    }
    return topo.i;
  }
}
