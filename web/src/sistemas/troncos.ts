/**
 * OS TRONCOS CAÍDOS QUE MUDARAM DE LUGAR (`sim/tronco_levado`): quem os leva na boca, e onde ficaram; o do mapa, até o jogo fechar, e
 * a árvore cortada, também no save, que é do corte. O do mapa some de onde nasceu, no desenho e nas listas da janela; no lugar novo
 * ele volta a ser obstáculo, ponte e abrigo.
 */
import type { AlvoDeGolpe } from '../sim/alvos';
import { desceEm, formasDeCaidas, pertoDoEixo, type FormaCaida } from '../sim/caidas';
import { colisoresDaFlora } from '../sim/contato';
import { chaveDe, type CaidaDoPlano } from '../sim/corte';
import { obstaculosNaAgua } from '../sim/agua_fluidez';
import { alturaDoEixo, apoiar, apoioDe, bateEm, bateInteira, chaveDoTronco, comoSeVe, degrau, emCimaDe, centroDoTronco, equilibra, erguido, foraDoToco, galhoPerto, itemEm, paredeNaCopa, pesoNaBoca, pontaNoChao, naVara, seguirABoca, seguirDeCostas, temRaizes, troncoSolto, varaDe, type Apoio, type Barreira, type Vara } from '../sim/tronco_levado';
import { anda, empurrar, encosta, escorregar, golpear, type Solta } from '../sim/empurrao';
import { lequeDosDois, rebocar } from '../sim/reboque';
import { medidasDe } from '../sim/animal';
import { pesDaTouceira } from '../sim/arvore_deitada';
import { golpesDe } from '../sim/golpes';
import { SUPERFICIE } from '../sim/mundo';
import { clamp } from '../sim/rng';
import { wrapPi, type Vec2 } from '../sim/vec';
import { cascaVista, triangulosDoTronco, troncoNaTela, type TroncoNaTela } from '../troncos_view';
import { PERTO_M, PRENDE_S, RELE_S, cabeNaJanela, comPedras as chaoComPedras, emVoltaDe, varaComoBarreira } from '../barreiras';
import type { FaceDosTroncos, ForaDoLugar, Jogo, Quadro, Sistema } from './tipos';

/** Preso em alguma coisa, ele escapa da boca que foi além disto (m). */
const ESCAPA_M = 0.9;
/** O mais depressa que ele vai (m/s) e vira (rad/s): de uma vez, passaria por dentro do que o barra. */
const VAI_M_S = 5, VIRA_RAD_S = 2.5, VARRE_M_S = 2.5;
/** A ponta que ela segura sai do chão até isto (m). */
const ERGUE_M = 0.3;
/** De costas, com o pesado, ele a ergue isto (m), neste tempo (s). */
const ERGUE_PESADO_M = 0.14, ERGUE_PESADO_S = 0.25;
/** O que mal passa da força de quem o puxa cede isto (m); o mais pesado, na proporção, menos. */
const CEDE_M = 0.1;
/** Na água ele boia, com esta parte do raio de fora. */
const DE_FORA = 0.5;
/** O que se empurra: em quanto tempo (s) o desenho chega ao apoio de agora, descendo e subindo (o antigo nasce meio enterrado: tem de aflorar no toque); parado isto (s), fica; e o preso o é até quem o empurra se afastar isto (m). */
const ASSENTA_S = 0.05, AFLORA_S = 0.02, FICA_S = 0.2, LARGA_M = 1.6;
/** Na boca, de como ele estava deitado ao apoio de agora (s): o que se apoiava num barranco ou noutro tronco não salta. */
const POUSA_S = 0.12;
/** O pé da cortada, puxado de cima do toco, desce a isto (m/s). */
const CAI_DO_TOCO_M_S = 1.6;
/** Quem puxa pela copa fica a isto (rad) ou mais do meio dela, visto da boca, e a isto do tronco; e a folha cede o que for preciso para ele caber, com esta folga (rad), onde o pé vem reto atrás dele. */
const DA_COPA = 1.4, DO_TRONCO = 0.6, CEDE_A_COPA = 0.3;
/** O galho da beira da copa que a boca pega está a isto do chão (m). */
const GALHO_ALTO_M = 0.4;
/** O mais que os galhos da copa erguem a ponta (subida por metro). */
const GALHOS = 0.4;
/** TESTE: a que distância dele ela aparece (m). */
const AO_LADO_M = 1.6;

/** Um que não está como o mapa o pôs. */
interface Mudado { readonly chave: string; readonly de: CaidaDoPlano; agora: CaidaDoPlano; readonly tela: TroncoNaTela; /** Alguém o puxa, e ele só cede. */ cede: boolean; /** É o de uma árvore cortada: onde ela está, no save. */ readonly cortado: ForaDoLugar['onde'] | null; /** E quanto o pé dela já desceu do toco (m). */ baixa: number; /** Ficou por cima das pedras baixas: foi empurrado, e não levado na boca. */ nasPedras: boolean; /** Quanto os galhos da copa o erguem além do chão (subida por metro). */ galhos: number; /** Os pés do capim que sai no torrão dele. */ readonly pes: readonly { x: number; z: number }[] }
/** Um que anda empurrado: o item de que saiu, o apoio desenhado e o de agora, o que o barra, o chão dele e há quanto (s) está parado ou preso. */
interface Movendo { readonly m: Mudado; readonly s: Solta; readonly raiz: CaidaDoPlano; readonly visto: Apoio; alvo: Apoio; barreiras: Barreira[]; alto: (x: number, z: number) => number; releS: number; paradoS: number; presoS: number; tocado: boolean }

export function criarTroncos(jogo: Pick<Jogo, 'palco' | 'cena' | 'janela' | 'chao' | 'corte' | 'criatura' | 'fauna' | 'pedras'>) {
  const mudados = new Map<string, Mudado>();
  /** O que o mapa não desenha mais, por célula, e se saiu mesmo dali (o que só cede volta já). */
  const levados = { versao: 0, celulas: new Map<string, boolean>(), copas: new Set<string>() };
  /** O da boca: por onde, em partes do comprimento, e o que o barra. */
  let naBoca: { m: Mudado; t: number; /** Num galho da copa: a ponta do chão é sempre o pé. */ readonly pelaCopa: boolean; raio: number; vara: Vara; /** O que ele é além da vara: as medidas dele, paradas. */ readonly s: Solta; barreiras: Barreira[]; releS: number; /** Como estava deitado, e quanto disso ainda falta perder. */ readonly estava: Apoio; salto: Apoio | null; /** De costas: quanto (m) o ponto mordido fica para o lado do eixo e acima do apoio (com o pé no toco), o chão dele, com as pedras baixas, o apoio desenhado e quanto (m) ele o ergueu. */ arrasta: { lado: number; acima: number; alto: (x: number, z: number) => number; visto: Apoio; ergue: number } | null } | null = null;
  const alvos = new WeakMap<CaidaDoPlano, Tronco>();
  /** Os que andam empurrados: fora das listas da janela até pararem. */
  const soltos = new Map<Mudado, Movendo>();
  /** Os que não têm para onde ir, e a versão do que `solto` responde. */
  const presos = new Set<CaidaDoPlano>();
  let vSoltos = 0;
  /** Cada um como o corpo o empurra, e o círculo (m) que o contém. */
  const soltas = new WeakMap<CaidaDoPlano, { s: Solta; x: number; z: number; r: number }>();
  let dtS = 0;

  /** O chão em que ele se apoia: o de sempre, ou a água, que o segura. */
  const leito = (x: number, z: number): number => Math.max(jogo.chao.leito(x, z), jogo.chao.lajes.topo(x, z));
  const apoio = (raio: number) => (x: number, z: number): number => {
    const chao = leito(x, z), nivel = jogo.chao.visivel(x, z);
    return nivel > chao + 0.02 ? Math.max(chao, nivel - (2 - DE_FORA) * raio) : chao;
  };
  const fora = (m: Mudado): boolean => m === naBoca?.m || soltos.has(m);
  const raioDe = (it: CaidaDoPlano): number => formasDeCaidas([it])[0].raio;
  /** O pé da cortada que se mexe desce do toco. */
  function descer(m: Mudado, v: Vara): void {
    const passo = CAI_DO_TOCO_M_S * dtS;
    m.baixa += clamp(foraDoToco(m.de, v) - m.baixa, -passo, passo);
  }
  /** Ele para aqui. */
  function pousar(m: Mudado, v: Vara, apoia: Apoio): void {
    m.baixa = foraDoToco(m.de, v);
    por(m, v, apoia);
    m.tela.solto(false);
  }
  /** Ele passa a estar aqui: no desenho e, a cortada, no save. */
  function por(m: Mudado, v: Vara, apoia: Apoio): void {
    const it = itemEm(m.de, v, apoia);
    m.agora = m.cortado ? { ...it, baixa: m.baixa } : it;
    m.tela.por(comoSeVe(m.agora));
    if (m.cortado) m.cortado.lugar = { x: it.x, y: apoia.y, z: it.z, giro: it.giro, sobe: apoia.sobe };
  }

  /** As listas da janela com cada um no lugar de agora; o da boca fica fora delas. */
  function entregar(): void {
    levados.celulas.clear();
    levados.copas.clear();
    for (const m of mudados.values()) {
      // O da cortada quem esconde é o corte.
      if (m.cortado) continue;
      const c = chaveDe(m.de.x, m.de.z);
      levados.celulas.set(c, levados.celulas.get(c) || fora(m) || m.agora !== m.de);
      if (m.de.copa) levados.copas.add(chaveDe(m.de.copa.x, m.de.copa.z));
    }
    levados.versao++;
    const parados: CaidaDoPlano[] = [];
    for (const m of mudados.values()) {
      const aqui = fora(m) || jogo.chao.dentro(m.agora.x, m.agora.z);
      m.tela.ver(aqui);
      if (aqui && !fora(m)) parados.push(m.agora);
    }
    // Boiando ou deitado no fundo, só é ponte enquanto passa da água.
    const formas = formasDeCaidas(parados).map((f) => ({ ...f, naAgua: true as const }));
    jogo.cena.porLevados({ fora: new Set([...mudados.values()].filter((m) => !m.cortado).map((m) => m.chave)), pes: [...mudados.values()].flatMap((m) => m.pes), itens: parados, formas, colisores: colisoresDaFlora(parados), naAgua: obstaculosNaAgua(parados, jogo.chao.aguaDoMapa) });
  }
  /** Tira o do mapa do lugar: daqui em diante é este que se vê. */
  function mudar(it: CaidaDoPlano): Mudado | null {
    for (const m of mudados.values()) if (m.agora === it) return m;
    return nascer(it, jogo.corte.deitados().includes(it) ? jogo.corte.levar(it) : null);
  }
  function nascer(it: CaidaDoPlano, cortada: ForaDoLugar | null): Mudado | null {
    const tela = troncoNaTela(jogo.palco, it, (itens) => jogo.cena.montarFlora(itens), cortada?.itens);
    if (!tela) return null;
    const m: Mudado = { chave: chaveDoTronco(it.x, it.z), de: it, agora: it, tela, cede: false, cortado: cortada?.onde ?? null, baixa: 0, nasPedras: false, galhos: 0, pes: it.copa && !cortada ? pesDaTouceira(it) : [] };
    tela.por(it);
    mudados.set(m.chave, m);
    return m;
  }
  /** A janela para a qual as cortadas do save já vieram. */
  let trazidas: unknown = null;
  /** As cortadas que outra visita deixou nesta janela; antes das malhas, ainda não. */
  function trazer(): void {
    const la = jogo.corte.levadas();
    if (!la) return;
    trazidas = jogo.janela.mundo;
    let veio = false;
    for (const l of la) {
      const { x, y, z, giro, sobe } = l.onde.lugar;
      if (mudados.has(chaveDoTronco(l.de.x, l.de.z)) || !jogo.chao.dentro(x, z)) continue;
      const m = nascer(l.de, l);
      if (!m) continue;
      m.nasPedras = true;
      pousar(m, varaDe({ ...l.de, x, z, giro }), { y, sobe });
      veio = true;
    }
    if (veio) reapoiar();
  }

  // --- o que se empurra ---

  /** Ele sai das listas e passa a andar. */
  function soltar(it: CaidaDoPlano): Movendo | null {
    const m = mudar(it);
    if (!m) return null;
    const s = troncoSolto(it), a = apoioDe(it), alto = m.nasPedras ? comPedras(s.vara, s.raio) : apoio(s.raio), b: Movendo = { m, s, raiz: it, visto: a, alvo: apoiar(s.vara, alto) ?? a, barreiras: [], alto, releS: 0, paradoS: 0, presoS: 0, tocado: false };
    // Só de onde ela caiu se sabe quanto os galhos a erguem do chão.
    if (it === m.de && temRaizes(it)) m.galhos = Math.min(GALHOS, Math.max(0, a.sobe - (apoiar(s.vara, leito) ?? a).sobe));
    soltos.set(m, b);
    m.tela.solto(true);
    entregar();
    return b;
  }
  /** O que o barra agora, e as pedras baixas em que ele sobe. */
  function olharEmVolta(b: Movendo): void {
    const { raiz, s } = b, dele = (c: Barreira & { a?: unknown }): boolean => (c.ax !== c.bx || c.az !== c.bz) && Math.hypot(c.ax - raiz.x, c.az - raiz.z) < 0.01;
    b.barreiras = [...emVoltaDe(jogo, s.vara).filter((c) => !dele(c)), ...jogo.pedras.andando()];
    b.releS = RELE_S;
    b.alto = comPedras(s.vara, s.raio);
  }
  const comPedras = (v: Vara, raio: number): ((x: number, z: number) => number) => chaoComPedras(jogo, v, apoio(raio));
  const cabe = (b: Movendo) => (v: Vara): boolean => {
    const { s, barreiras } = b;
    if (bateInteira(s.vara, v, s, barreiras) || !cabeNaJanela(jogo, v)) return false;
    for (const o of soltos.values()) if (o !== b && bateEm(s.vara, v, s.raio, [varaComoBarreira(o.s.vara, o.s.raio)])) return false;
    const a = apoiar(v, b.alto), d = Math.hypot(v.x + (v.dx * v.L) / 2 - s.vara.x - (s.vara.dx * v.L) / 2, v.z + (v.dz * v.L) / 2 - s.vara.z - (s.vara.dz * v.L) / 2);
    if (!a || degrau(b.alvo, a, v.L, d + Math.abs(v.dx * s.vara.dz - v.dz * s.vara.dx) * v.L * 0.5) || paredeNaCopa(s, () => [s.vara, b.alvo], [v, a], b.alto)) return false;
    b.alvo = a;
    return true;
  };
  const nosGalhos = ({ galhos }: Mudado, { y, sobe }: Apoio): Apoio => ({ y, sobe: sobe + galhos });
  /** Ele fica onde está, e volta às listas dali. */
  function assentar(b: Movendo): CaidaDoPlano {
    const { m, s } = b;
    soltos.delete(m);
    m.nasPedras = true;
    pousar(m, s.vara, nosGalhos(m, b.alvo));
    entregar();
    return m.agora;
  }
  function soltaDe(it: CaidaDoPlano): { s: Solta; x: number; z: number; r: number } {
    let t = soltas.get(it);
    if (!t) {
      const s = troncoSolto(it), { vara: v } = s;
      soltas.set(it, (t = { s, x: v.x + (v.dx * v.L) / 2, z: v.z + (v.dz * v.L) / 2, r: v.L / 2 + s.raio + (s.raizes ? s.raizes.meio + s.raizes.raio : 0) }));
    }
    return t;
  }

  class Tronco implements AlvoDeGolpe {
    readonly tipo = 'tronco';
    readonly pos: Vec2 = { x: 0, y: 0 };
    y = 0;
    readonly alto = 0;
    readonly miudo = false;
    readonly caido = false;
    readonly id: string;
    kg = 0;
    readonly raio: number;
    readonly forma: FormaCaida;
    /** O galho da copa em que a boca pega, se não é o tronco. */
    private galho: ReturnType<typeof galhoPerto> = null;
    get soPuxado(): boolean { return !!this.galho; }
    /** A malha dele, lida na primeira mordida. */
    private malha: Float32Array | null = null;
    constructor(readonly it: CaidaDoPlano, readonly segura = true) {
      [this.forma] = formasDeCaidas([it]);
      this.id = `tronco:${chaveDoTronco(it.x, it.z)}`;
      this.raio = this.forma.raio;
    }
    /** O ponto dele mais perto dali. */
    aqui(x: number, z: number): this {
      const { x0, y0, z0, x1, y1, z1 } = this.forma, { t } = pertoDoEixo(this.forma, x, z);
      this.pos.x = x0 + (x1 - x0) * t;
      this.pos.y = z0 + (z1 - z0) * t;
      this.y = y0 + (y1 - y0) * t;
      // Só quem morde procura o galho: a testa vai ao tronco, e a folha cede.
      this.galho = golpesDe(jogo.criatura.corpo.animal).carrega ? galhoPerto(this.it, x, z) : null;
      if (this.galho) {
        const { s, lado } = this.galho, v = varaDe(this.it), p = naVara(v, s, lado);
        this.pos.x = p.x;
        this.pos.y = p.z;
        this.y = leito(p.x, p.z) + GALHO_ALTO_M;
        this.pesar(s / v.L);
      } else this.pesar(t);
      return this;
    }
    private pesar(t: number): void { this.kg = pesoNaBoca(this.it, t * varaDe(this.it).L); }
    /** O desenhado é torto, e o recente fica erguido nos galhos: vale a malha, não a forma. */
    casca(de: { x: number; z: number }, saida: { x: number; y: number; z: number }): boolean {
      if (this.galho) {
        saida.x = this.pos.x;
        saida.y = this.y;
        saida.z = this.pos.y;
        return true;
      }
      this.malha ??= triangulosDoTronco(comoSeVe(this.it), (itens) => jogo.cena.montarFlora(itens));
      return cascaVista(this.malha, de, { x: this.pos.x, y: this.y, z: this.pos.y }, saida);
    }
    /** O golpe de quem pesa `kg`, no ponto em que o pegou. */
    empurrar(dir: Vec2, forca: number, _zonzoS = 0, kg = 0): void {
      if (!(kg > 0) || presos.has(this.it)) return;
      const b = [...soltos.values()].find((o) => o.raiz === this.it) ?? soltar(this.it);
      if (b) golpear(b.s, { x: this.pos.x, z: this.pos.y }, { x: dir.x, z: dir.y }, forca, kg);
    }
    ceder(dir: Vec2, forca: number): number {
      // (a recente segue as raízes: nela, só quem puxa se mexe)
      const m = !temRaizes(this.it) && (forca > 0 || [...mudados.values()].some((o) => o.agora === this.it)) ? mudar(this.it) : null;
      if (!m) return 0;
      const d = CEDE_M * forca * Math.min(1, (golpesDe(jogo.criatura.corpo.animal).carrega?.maximo_kg ?? 0) / this.kg);
      m.tela.por(comoSeVe({ ...m.agora, x: m.agora.x + dir.x * d, z: m.agora.z + dir.y * d }));
      if (m.cede === forca > 0) return d;
      m.cede = forca > 0;
      m.tela.solto(m.cede);
      // A cortada que saiu das deitadas não volta a elas: fica com a malha dela.
      if (!m.cede && m.agora === m.de && !m.cortado) {
        m.tela.soltar();
        mudados.delete(m.chave);
      }
      if (m.cede || m.agora === m.de) entregar();
      return d;
    }
    prender(onde?: { x: number; y: number; z: number }, arrasta = false): void {
      const m = mudar(this.it);
      if (!m) return;
      const vara = varaDe(this.it), t = this.galho ? this.galho.s / vara.L : pertoDoEixo(this.forma, onde?.x ?? this.pos.x, onde?.z ?? this.pos.y).t, visto = apoioDe(this.it), p = naVara(vara, t * vara.L, 0), desceu = desceEm(this.it.baixa ?? 0, t * vara.L, this.it.escala[0]);
      // Na boca, o peso é o do ponto mordido, até ele a largar.
      this.pesar(t);
      m.cede = false;
      m.nasPedras = arrasta;
      naBoca = { m, t, pelaCopa: !!this.galho, raio: this.raio, vara, s: troncoSolto(this.it), barreiras: [], releS: 0, estava: { ...visto }, salto: null, arrasta: arrasta && onde ? { lado: (onde.z - p.z) * vara.dx - (onde.x - p.x) * vara.dz, acima: onde.y - visto.y - visto.sobe * t * vara.L + desceu, alto: apoio(this.raio), visto, ergue: 0 } : null };
      m.tela.solto(true);
      entregar();
    }
    atras(): (Vec2 & { abre?: number }) | null {
      const chao = naBoca && noChao(naBoca);
      if (!naBoca || chao === null) return null;
      // Pela copa, o que está diante da boca é ela toda, e o tronco até o pé.
      if (naBoca.pelaCopa && naBoca.arrasta && naBoca.s.copa) {
        const { vara: o, s: { copa: c }, t, arrasta: { lado } } = naBoca, s = t * o.L;
        const daCopa = Math.atan2(lado, c.x + c.L / 2 - s), doPe = Math.atan2(lado, chao - s);
        const { meio, abre } = lequeDosDois(daCopa, Math.min(DA_COPA, Math.PI - Math.abs(wrapPi(doPe - daCopa)) - CEDE_A_COPA), doPe, DO_TRONCO), x = Math.cos(meio), z = Math.sin(meio);
        return { x: o.dx * x + o.dz * z, y: o.dz * x - o.dx * z, abre };
      }
      const { vara: v, t } = naBoca, pra = chao > t * v.L ? 1 : -1;
      return { x: v.dx * pra, y: v.dz * pra };
    }
    mordido(saida: { x: number; y: number; z: number }): boolean {
      const b = naBoca, a = b?.arrasta;
      if (!b || !a) return false;
      const s = b.t * b.vara.L, p = naVara(b.vara, s, a.lado), v = desenhado(b, a);
      saida.x = p.x;
      saida.y = v.y + v.sobe * s + a.acima - desceEm(b.m.agora.baixa ?? 0, s, b.m.de.escala[0]);
      saida.z = p.z;
      return true;
    }
    levar(boca: { x: number; z: number }, alto: number, quanto: number): boolean {
      const b = naBoca;
      if (!b) return false;
      if (b.releS <= 0) {
        b.barreiras = [...emVoltaDe(jogo, b.vara), ...jogo.pedras.andando()];
        if (b.arrasta) b.arrasta.alto = comPedras(b.vara, b.raio);
        b.releS = RELE_S;
      }
      if (b.arrasta) return deCostas(b, b.arrasta, boca, quanto);
      const { vara, t, raio } = b, px = vara.x + vara.dx * vara.L * t, pz = vara.z + vara.dz * vara.L * t, falta = Math.hypot(boca.x - px, boca.z - pz);
      const vai = Math.min(quanto, (VAI_M_S * dtS) / (falta || 1)), ate = { x: px + (boca.x - px) * vai, z: pz + (boca.z - pz) * vai }, { olhar } = jogo.criatura.corpo;
      const s = vara.L * t, chao = noChao(b);
      // O equilibrado vai inteiro com ela e, barrado de atravessado, ainda pode ir sem virar. O outro é reboque.
      const jeitos = chao !== null ? [rebocar(vara, s, 0, chao, ate)]
        : [seguirABoca(vara, t, ate, { x: olhar.x, z: olhar.y }, VIRA_RAD_S * dtS), { ...vara, x: vara.x + ate.x - px, z: vara.z + ate.z - pz }];
      for (const v of jeitos) {
        const a = !v || bateInteira(vara, v, b.s, b.barreiras) || !cabeNaJanela(jogo, v) ? null : apoiar(v, apoio(raio));
        if (!v || !a || paredeNaCopa(b.s, () => [vara, apoiar(vara, apoio(raio))], [v, a], apoio(raio))) continue;
        b.vara = v;
        b.salto ??= { y: b.estava.y - a.y, sobe: b.estava.sobe - a.sobe };
        const fica = Math.exp(-dtS / POUSA_S);
        a.y += b.salto.y *= fica;
        a.sobe += b.salto.sobe *= fica;
        // A ponta que ela segura sobe até a boca; a outra arrasta.
        descer(b.m, v);
        const eixo = alturaDoEixo({ ...b.m.de, baixa: b.m.baixa }, s), ergue = Math.max(0, Math.min(ERGUE_M, jogo.chao.comLaje(ate.x, ate.z) + alto - eixo - (a.y + a.sobe * s)));
        por(b.m, v, erguido(a, vara.L, centroDoTronco(b.m.de), s, ergue));
        return true;
      }
      return falta < ESCAPA_M;
    }
    soltar(): void {
      const b = naBoca;
      if (!b) return;
      naBoca = null;
      const a = apoiar(b.vara, b.arrasta?.alto ?? apoio(b.raio));
      if (a) pousar(b.m, b.vara, a);
      else b.m.tela.solto(false);
      entregar();
    }
  }
  /** A ponta do que está na boca que fica no chão (m da raiz); `null`, ele equilibra nela. */
  const noChao = ({ m, t, pelaCopa, vara: { L } }: NonNullable<typeof naBoca>): number | null => {
    if (pelaCopa) return 0;
    const centro = centroDoTronco(m.de);
    return equilibra(L, centro, t * L) ? null : pontaNoChao(L, centro, t * L);
  };
  /** O pesado como se vê: pego pela ponta, ela sobe um pouco, e a outra risca o chão; pelo meio, ele não o tira do chão. */
  const desenhado = (b: NonNullable<typeof naBoca>, a: NonNullable<NonNullable<typeof naBoca>['arrasta']>): Apoio => {
    const { L } = b.vara;
    // (o galho está sempre além do meio do peso, ou quase: quem fica no chão é o pé)
    return noChao(b) === null ? a.visto : erguido(a.visto, L, b.pelaCopa ? 0 : centroDoTronco(b.m.de), b.t * L, a.ergue);
  };
  /** O pesado vem com a boca de quem anda de costas, deitado no chão; barrado, tenta sem virar, e fica. */
  function deCostas(b: NonNullable<typeof naBoca>, a: NonNullable<NonNullable<typeof naBoca>['arrasta']>, boca: { x: number; z: number }, k: number): true {
    const { vara } = b, s = b.t * vara.L, aqui = naVara(vara, s, a.lado), falta = k * Math.hypot(boca.x - aqui.x, boca.z - aqui.z);
    const ate = { x: aqui.x + (boca.x - aqui.x) * k, z: aqui.z + (boca.z - aqui.z) * k }, { olhar } = jogo.criatura.corpo, era = apoiar(vara, a.alto);
    let apoia = era;
    const chao = noChao(b), jeitos = chao !== null ? [rebocar(vara, s, a.lado, chao, ate)]
      : [seguirDeCostas(vara, s, a.lado, ate, { x: olhar.x, z: olhar.y }, VIRA_RAD_S * dtS, VARRE_M_S * dtS), { ...vara, x: vara.x + ate.x - aqui.x, z: vara.z + ate.z - aqui.z }];
    for (const v of jeitos) {
      const novo = !v || bateInteira(vara, v, b.s, b.barreiras) || !cabeNaJanela(jogo, v) ? null : apoiar(v, a.alto);
      if (!v || !novo || paredeNaCopa(b.s, () => [vara, era], [v, novo], a.alto) || (era && degrau(era, novo, v.L, falta + Math.abs(v.dx * vara.dz - v.dz * vara.dx) * v.L * 0.5))) continue;
      b.vara = v;
      apoia = novo;
      break;
    }
    if (apoia) {
      const meia = vara.L / 2, { visto } = a, sobe = 1 - Math.exp(-dtS / (apoia.y + apoia.sobe * meia > visto.y + visto.sobe * meia ? AFLORA_S : ASSENTA_S));
      visto.y += (apoia.y - visto.y) * sobe;
      visto.sobe += (apoia.sobe - visto.sobe) * sobe;
    }
    a.ergue += (ERGUE_PESADO_M - a.ergue) * (1 - Math.exp(-dtS / ERGUE_PESADO_S));
    descer(b.m, b.vara);
    por(b.m, b.vara, desenhado(b, a));
    return true;
  }
  function mostrar(lista: readonly CaidaDoPlano[], x: number, z: number, raio: number, visita: (a: AlvoDeGolpe) => void): void {
    const ela = jogo.chao.cena(jogo.criatura.corpo.pos);
    for (const it of lista) {
      let a = alvos.get(it);
      if (!a) alvos.set(it, (a = new Tronco(it)));
      a.aqui(x, z);
      // Em cima dele, ou nadando por cima, não há como puxá-lo.
      if (Math.hypot(a.pos.x - x, a.pos.y - z) <= raio && !emCimaDe(a.forma, ela.x, ela.z, 0)) visita(a);
    }
  }
  /** O chão mudou debaixo dos que ficaram. */
  function reapoiar(): void {
    for (const m of mudados.values()) {
      if (fora(m) || m.agora === m.de || !cabeNaJanela(jogo, varaDe(m.agora))) continue;
      const v = varaDe(m.agora), raio = raioDe(m.agora), a = apoiar(v, m.nasPedras ? comPedras(v, raio) : apoio(raio));
      if (!a) continue;
      pousar(m, v, nosGalhos(m, a));
    }
    if (mudados.size) entregar();
  }

  return {
    mudou: {
      // As listas são as da janela: as de fora não entram.
      janela: () => { if (mudados.size) entregar(); }, salto: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: reapoiar, relevo: reapoiar,
    },
    passo({ dt }: Quadro): void {
      dtS = dt;
      if (trazidas !== jogo.janela.mundo) trazer();
      if (naBoca) naBoca.releS -= dt;
      for (const b of [...soltos.values()]) {
        b.releS -= dt;
        if (b.releS <= 0) olharEmVolta(b);
        b.paradoS = b.tocado || escorregar(b.s, dt, cabe(b)) ? 0 : b.paradoS + dt;
        b.tocado = false;
        const { visto: v, m } = b, a = nosGalhos(m, b.alvo), meia = b.s.vara.L / 2, k = 1 - Math.exp(-dt / (a.y + a.sobe * meia > v.y + v.sobe * meia ? AFLORA_S : ASSENTA_S));
        v.y += (a.y - v.y) * k;
        v.sobe += (a.sobe - v.sobe) * k;
        if (b.paradoS >= FICA_S || b.presoS >= PRENDE_S) {
          const it = assentar(b);
          if (b.presoS >= PRENDE_S) presos.add(it);
          vSoltos++;
        } else {
          descer(m, b.s.vara);
          por(m, b.s.vara, v);
        }
      }
      if (!presos.size) return;
      const ela = jogo.chao.cena(jogo.criatura.corpo.pos);
      for (const it of presos) {
        const { x, z, r } = soltaDe(it);
        if (Math.hypot(ela.x - x, ela.z - z) < r + LARGA_M) continue;
        presos.delete(it);
        vSoltos++;
      }
    },
    empurrar(quem, de, ate, rumo, corre, dt, salvo) {
      const alcance = quem.frente_m + quem.meia_m;
      let p = ate;
      const um = (b: Movendo): void => {
        if (b.releS <= 0) olharEmVolta(b);
        const r = empurrar(b.s, quem, de, p, rumo, corre, dt, cabe(b));
        if (!r) return;
        p = r;
        b.tocado = r.preso || anda(b.s);
        b.presoS = r.preso ? b.presoS + dt : 0;
      };
      for (const lista of [jogo.cena.troncos(), jogo.corte.deitados()]) {
        for (const it of lista) {
          const { s, x, z, r } = soltaDe(it);
          if (Math.hypot(p.x - x, p.z - z) > r + alcance || presos.has(it) || (salvo && Math.hypot(salvo.x - it.x, salvo.z - it.z) < 0.02) || !encosta(s, p, rumo, quem)) continue;
          // O da cortada só sai da lista quando o corte a refaz.
          if (![...soltos.values()].some((b) => b.raiz === it)) soltar(it);
        }
      }
      for (const b of soltos.values()) um(b);
      return p;
    },
    solto(p): boolean {
      const aqui = (it: { x: number; z: number }): boolean => Math.hypot(it.x - p.x, it.z - p.z) < 0.02;
      for (const b of soltos.values()) if (aqui(b.raiz)) return true;
      const it = jogo.cena.troncos().find(aqui) ?? jogo.corte.deitados().find(aqui);
      return !!it && !presos.has(it);
    },
    versaoDosSoltos: () => vSoltos + levados.versao + jogo.corte.desenho().versao,
    alvos: (x, z, raio, visita) => mostrar(jogo.cena.troncos(), x, z, raio, visita),
    cortados: (x, z, raio, visita) => mostrar(jogo.corte.deitados(), x, z, raio, visita),
    levados: () => levados,
    reapoiar,
    andando: () => [...soltos.values()].map((b) => varaComoBarreira(b.s.vara, b.s.raio)),
    testes: {
      aoLado(x: number, z: number) {
        const { mundo } = jogo.janela, { animal } = jogo.criatura.corpo, maximoKg = medidasDe(animal).empurra ? Infinity : golpesDe(animal).carrega?.maximo_kg ?? 0;
        let melhor: { x: number; z: number; olha: Vec2; d: number } | null = null;
        for (const it of jogo.cena.troncos()) {
          const { dx, dz, L } = varaDe(it), d = Math.hypot(it.x - x, it.z - z);
          if (pesoNaBoca(it, L / 2) > maximoKg || d > PERTO_M || d >= (melhor?.d ?? Infinity)) continue;
          for (const lado of [AO_LADO_M, -AO_LADO_M]) {
            const px = it.x + (dx * L) / 2 - dz * lado, pz = it.z + (dz * L) / 2 + dx * lado;
            if (jogo.chao.dentro(px, pz) && jogo.chao.fundura(px, pz) <= 0 && mundo.andavel(mundo.celulaDe(jogo.chao.px(px, pz)), SUPERFICIE)) melhor = { x: px, z: pz, olha: { x: dz * Math.sign(lado), y: -dx * Math.sign(lado) }, d };
          }
        }
        return melhor;
      },
    },
  } satisfies Sistema & FaceDosTroncos & Record<string, unknown>;
}
