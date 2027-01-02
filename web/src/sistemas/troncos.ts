/**
 * OS TRONCOS CAÍDOS QUE MUDARAM DE LUGAR (`sim/tronco_levado`): quem os leva na boca, e onde ficaram, até o jogo fechar. O do mapa
 * some de onde nasceu, no desenho e nas listas da janela; no lugar novo ele volta a ser obstáculo, ponte e abrigo.
 */
import type { AlvoDeGolpe } from '../sim/alvos';
import { formasDeCaidas, pertoDoEixo, type FormaCaida } from '../sim/caidas';
import { CONTATO_DADOS, colisoresDaFlora, raioDoTroncoEmPe } from '../sim/contato';
import { chaveDe, type CaidaDoPlano } from '../sim/corte';
import { obstaculosNaAgua } from '../sim/agua_fluidez';
import { apoiar, apoioDe, bateEm, chaveDoTronco, degrau, emCimaDe, itemEm, pesoNaBoca, seguirABoca, sobrePedras, temCopa, troncoSolto, varaDasRaizes, varaDe, type Apoio, type Barreira, type Vara } from '../sim/tronco_levado';
import { anda, empurrar, encosta, escorregar, golpear, type Solta } from '../sim/empurrao';
import { medidasDe } from '../sim/animal';
import { pesDaTouceira } from '../sim/arvore_deitada';
import { golpesDe } from '../sim/golpes';
import { SUPERFICIE } from '../sim/mundo';
import type { Vec2 } from '../sim/vec';
import { cascaVista, triangulosDoTronco, troncoNaTela, type TroncoNaTela } from '../troncos_view';
import type { FaceDosTroncos, Jogo, Quadro, Sistema } from './tipos';

/** Até onde (m), em volta dele, se olha o que o barra, e de quanto em quanto (s). */
const EM_VOLTA = 8, RELE_S = 0.5;
/** Por cima do que é mais baixo que isto (m), ele passa. */
const PASSA_M = 0.35;
/** Preso em alguma coisa, ele escapa da boca que foi além disto (m). */
const ESCAPA_M = 0.9;
/** O mais depressa que ele vai (m/s) e vira (rad/s): de uma vez, passaria por dentro do que o barra. */
const VAI_M_S = 5, VIRA_RAD_S = 2.5;
/** A ponta que ela segura sai do chão até isto (m). */
const ERGUE_M = 0.3;
/** O pesado demais cede isto (m) a quem o puxa com toda a força. */
const CEDE_M = 0.1;
/** Na água ele boia, com esta parte do raio de fora. */
const DE_FORA = 0.5;
/** O que se empurra: em quanto tempo (s) o desenho chega ao apoio de agora, descendo e subindo (o antigo nasce meio enterrado: tem de aflorar no toque); parado isto (s), fica; e o que não anda por isto (s), está preso, até quem o empurra se afastar isto (m). */
const ASSENTA_S = 0.05, AFLORA_S = 0.02, FICA_S = 0.2, PRENDE_S = 0.25, LARGA_M = 1.6;
/** O mais que os galhos da copa erguem a ponta (subida por metro). */
const GALHOS = 0.4;
/** Entre um ponto e outro em que o chão se lê cabe uma pedra baixa: ela conta isto (m) mais larga. */
const PEDRA_FOLGA_M = 0.08;
/** TESTE: até onde (m) se procura um, e a que distância dele ela aparece. */
const PERTO_M = 90, AO_LADO_M = 1.6;

/** Um que não está como o mapa o pôs. */
interface Mudado { readonly chave: string; readonly de: CaidaDoPlano; agora: CaidaDoPlano; readonly tela: TroncoNaTela; /** Alguém o puxa, e ele só cede. */ cede: boolean; /** É o de uma árvore cortada. */ readonly cortado: boolean; /** Ficou por cima das pedras baixas: foi empurrado, e não levado na boca. */ nasPedras: boolean; /** Quanto os galhos da copa o erguem além do chão (subida por metro). */ galhos: number; /** Os pés do capim que sai no torrão dele. */ readonly pes: readonly { x: number; z: number }[] }
/** Um que anda empurrado: o item de que saiu, o apoio desenhado e o de agora, o que o barra, o chão dele e há quanto (s) está parado ou preso. */
interface Movendo { readonly m: Mudado; readonly s: Solta; readonly raiz: CaidaDoPlano; readonly visto: Apoio; alvo: Apoio; barreiras: Barreira[]; alto: (x: number, z: number) => number; releS: number; paradoS: number; presoS: number; tocado: boolean }

export function criarTroncos(jogo: Pick<Jogo, 'palco' | 'cena' | 'janela' | 'chao' | 'corte' | 'criatura' | 'fauna'>) {
  const mudados = new Map<string, Mudado>();
  /** O que o mapa não desenha mais, por célula, e se saiu mesmo dali (o que só cede volta já). */
  const levados = { versao: 0, celulas: new Map<string, boolean>(), copas: new Set<string>() };
  /** O da boca: por onde, em partes do comprimento, e o que o barra. */
  let naBoca: { m: Mudado; t: number; raio: number; vara: Vara; barreiras: Barreira[]; releS: number } | null = null;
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
    const cortado = jogo.corte.deitados().includes(it), tela = troncoNaTela(jogo.palco, it, (itens) => jogo.cena.montarFlora(itens), cortado ? jogo.corte.levar(it) : []);
    if (!tela) return null;
    const m: Mudado = { chave: chaveDoTronco(it.x, it.z), de: it, agora: it, tela, cede: false, cortado, nasPedras: false, galhos: 0, pes: it.copa && !cortado ? pesDaTouceira(it) : [] };
    tela.por(it);
    mudados.set(m.chave, m);
    return m;
  }

  // --- o que se empurra ---

  /** Ele sai das listas e passa a andar. */
  function soltar(it: CaidaDoPlano): Movendo | null {
    const m = mudar(it);
    if (!m) return null;
    const s = troncoSolto(it), a = apoioDe(it), alto = m.nasPedras ? comPedras(s.vara, s.raio) : apoio(s.raio), b: Movendo = { m, s, raiz: it, visto: a, alvo: apoiar(s.vara, alto) ?? a, barreiras: [], alto, releS: 0, paradoS: 0, presoS: 0, tocado: false };
    // Só de onde ela caiu se sabe quanto os galhos a erguem do chão.
    if (it === m.de && temCopa(it)) m.galhos = Math.min(GALHOS, Math.max(0, a.sobe - (apoiar(s.vara, leito) ?? a).sobe));
    soltos.set(m, b);
    m.tela.solto(true);
    entregar();
    return b;
  }
  /** O que o barra agora, e as pedras baixas em que ele sobe. */
  function olharEmVolta(b: Movendo): void {
    const { raiz, s } = b, dele = (c: Barreira & { a?: unknown }): boolean => (c.ax !== c.bx || c.az !== c.bz) && Math.hypot(c.ax - raiz.x, c.az - raiz.z) < 0.01;
    const todas = emVoltaDe(s.vara);
    b.barreiras = todas.filter((c) => !dele(c));
    b.releS = RELE_S;
    b.alto = comPedras(s.vara, s.raio);
  }
  /** O chão dele, com as pedras baixas em volta. */
  const comPedras = (v: Vara, raio: number): ((x: number, z: number) => number) => sobrePedras(apoio(raio), jogo.cena.colisoresCorpo().filter((c) => c.tipo === 'pedra' && c.altura <= PASSA_M && Math.hypot(c.ax - v.x, c.az - v.z) < v.L + EM_VOLTA), PEDRA_FOLGA_M);
  const cabe = (b: Movendo) => (v: Vara): boolean => {
    const { s, barreiras } = b, r = s.raizes;
    if (bateEm(s.vara, v, s.raio, barreiras) || (r && bateEm(varaDasRaizes(s.vara, r), varaDasRaizes(v, r), r.raio, barreiras)) || !cabeNaJanela(v)) return false;
    for (const o of soltos.values()) {
      const u = o.s.vara;
      if (o !== b && bateEm(s.vara, v, s.raio, [{ ax: u.x, az: u.z, bx: u.x + u.dx * u.L, bz: u.z + u.dz * u.L, raio: o.s.raio }])) return false;
    }
    const a = apoiar(v, b.alto), d = Math.hypot(v.x + (v.dx * v.L) / 2 - s.vara.x - (s.vara.dx * v.L) / 2, v.z + (v.dz * v.L) / 2 - s.vara.z - (s.vara.dz * v.L) / 2);
    if (!a || degrau(b.alvo, a, v.L, d + Math.abs(v.dx * s.vara.dz - v.dz * s.vara.dx) * v.L * 0.5)) return false;
    b.alvo = a;
    return true;
  };
  const nosGalhos = ({ galhos }: Mudado, { y, sobe }: Apoio): Apoio => ({ y, sobe: sobe + galhos });
  /** Ele fica onde está, e volta às listas dali. */
  function assentar(b: Movendo): CaidaDoPlano {
    const { m, s } = b;
    soltos.delete(m);
    m.nasPedras = true;
    m.agora = itemEm(m.de, s.vara, nosGalhos(m, b.alvo));
    m.tela.por(m.agora);
    m.tela.solto(false);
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
  function emVoltaDe({ x, z, dx, dz, L }: Vara): Barreira[] {
    const mx = x + (dx * L) / 2, mz = z + (dz * L) / 2, perto = (ax: number, az: number, r: number): boolean => Math.hypot(ax - mx, az - mz) < L / 2 + r + EM_VOLTA;
    return [
      ...jogo.cena.colisoresCorpo().filter((c) => (c.tipo === 'tronco' || c.altura > PASSA_M) && perto((c.ax + c.bx) / 2, (c.az + c.bz) / 2, c.raio + Math.hypot(c.bx - c.ax, c.bz - c.az) / 2)),
      ...jogo.corte.dePe(jogo.cena.vegetacao.arvores).filter((a) => perto(a.x, a.z, 1)).map((a) => ({ ax: a.x, az: a.z, bx: a.x, bz: a.z, raio: raioDoTroncoEmPe(a.porte, CONTATO_DADOS.raio_arvore_m) })),
    ];
  }

  class Tronco implements AlvoDeGolpe {
    readonly tipo = 'tronco';
    readonly pos: Vec2 = { x: 0, y: 0 };
    y = 0;
    readonly alto = 0;
    readonly miudo = false;
    readonly caido = false;
    readonly id: string;
    readonly kg: number;
    readonly raio: number;
    readonly forma: FormaCaida;
    /** A malha dele, lida na primeira mordida. */
    private malha: Float32Array | null = null;
    constructor(readonly it: CaidaDoPlano, readonly segura = true) {
      [this.forma] = formasDeCaidas([it]);
      this.id = `tronco:${chaveDoTronco(it.x, it.z)}`;
      this.kg = pesoNaBoca(it);
      this.raio = this.forma.raio;
    }
    /** O ponto dele mais perto dali. */
    aqui(x: number, z: number): this {
      const { x0, y0, z0, x1, y1, z1 } = this.forma, { t } = pertoDoEixo(this.forma, x, z);
      this.pos.x = x0 + (x1 - x0) * t;
      this.pos.y = z0 + (z1 - z0) * t;
      this.y = y0 + (y1 - y0) * t;
      return this;
    }
    /** O desenhado é torto, e o recente fica erguido nos galhos: vale a malha, não a forma. */
    casca(de: { x: number; z: number }, saida: { x: number; y: number; z: number }): boolean {
      this.malha ??= triangulosDoTronco(this.it, (itens) => jogo.cena.montarFlora(itens));
      return cascaVista(this.malha, de, { x: this.pos.x, y: this.y, z: this.pos.y }, saida);
    }
    /** O golpe de quem pesa `kg`, no ponto em que o pegou. */
    empurrar(dir: Vec2, forca: number, _zonzoS = 0, kg = 0): void {
      if (!(kg > 0) || presos.has(this.it)) return;
      const b = [...soltos.values()].find((o) => o.raiz === this.it) ?? soltar(this.it);
      if (b) golpear(b.s, { x: this.pos.x, z: this.pos.y }, { x: dir.x, z: dir.y }, forca, kg);
    }
    ceder(dir: Vec2, forca: number): number {
      // (a recente segue as raízes e a copa: nela, só quem puxa se mexe)
      const m = !temCopa(this.it) && (forca > 0 || [...mudados.values()].some((o) => o.agora === this.it)) ? mudar(this.it) : null;
      if (!m) return 0;
      const d = CEDE_M * forca;
      m.tela.por({ ...m.agora, x: m.agora.x + dir.x * d, z: m.agora.z + dir.y * d });
      if (m.cede === forca > 0) return d;
      m.cede = forca > 0;
      m.tela.solto(m.cede);
      if (!m.cede && m.agora === m.de) {
        m.tela.soltar();
        mudados.delete(m.chave);
      }
      if (m.cede || m.agora === m.de) entregar();
      return d;
    }
    prender(): void {
      const m = mudar(this.it);
      if (!m) return;
      const vara = varaDe(this.it), t = pertoDoEixo(this.forma, this.pos.x, this.pos.y).t;
      m.cede = m.nasPedras = false;
      naBoca = { m, t, raio: this.raio, vara, barreiras: [], releS: 0 };
      m.tela.solto(true);
      entregar();
    }
    levar(boca: { x: number; z: number }, alto: number, quanto: number): boolean {
      const b = naBoca;
      if (!b) return false;
      if (b.releS <= 0) {
        b.barreiras = emVoltaDe(b.vara);
        b.releS = RELE_S;
      }
      const { vara, t, raio } = b, px = vara.x + vara.dx * vara.L * t, pz = vara.z + vara.dz * vara.L * t, falta = Math.hypot(boca.x - px, boca.z - pz);
      const vai = Math.min(quanto, (VAI_M_S * dtS) / (falta || 1)), ate = { x: px + (boca.x - px) * vai, z: pz + (boca.z - pz) * vai }, { olhar } = jogo.criatura.corpo;
      const nova = seguirABoca(vara, t, ate, { x: olhar.x, z: olhar.y }, VIRA_RAD_S * dtS);
      // Barrado de atravessado, ainda pode ir sem virar.
      const reta: Vara = { ...vara, x: vara.x + ate.x - px, z: vara.z + ate.z - pz };
      for (const v of [nova, reta]) {
        const a = bateEm(vara, v, raio, b.barreiras) || !cabeNaJanela(v) ? null : apoiar(v, apoio(raio));
        if (!a) continue;
        b.vara = v;
        // A ponta que ela segura sobe até a boca; a outra arrasta.
        const s = vara.L * t, longe = t < 0.5 ? vara.L : 0, ergue = Math.max(0, Math.min(ERGUE_M, jogo.chao.comLaje(ate.x, ate.z) + alto - raio - (a.y + a.sobe * s)));
        const sobe = a.sobe + ergue / (s - longe);
        b.m.agora = itemEm(b.m.de, v, { y: a.y + a.sobe * longe - sobe * longe, sobe });
        b.m.tela.por(b.m.agora);
        return true;
      }
      return falta < ESCAPA_M;
    }
    soltar(): void {
      const b = naBoca;
      if (!b) return;
      naBoca = null;
      const a = apoiar(b.vara, apoio(b.raio));
      if (a) b.m.agora = itemEm(b.m.de, b.vara, a);
      b.m.tela.por(b.m.agora);
      b.m.tela.solto(false);
      entregar();
    }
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
      if (fora(m) || m.agora === m.de || !cabeNaJanela(varaDe(m.agora))) continue;
      const v = varaDe(m.agora), raio = raioDe(m.agora), a = apoiar(v, m.nasPedras ? comPedras(v, raio) : apoio(raio));
      if (!a) continue;
      m.agora = itemEm(m.de, v, nosGalhos(m, a));
      m.tela.por(m.agora);
      m.tela.solto(false);
    }
    if (mudados.size) entregar();
  }
  const cabeNaJanela = ({ x, z, dx, dz, L }: Vara): boolean => jogo.chao.dentro(x, z) && jogo.chao.dentro(x + dx * L, z + dz * L);

  return {
    mudou: {
      // As listas são as da janela: as de fora não entram.
      janela: () => { if (mudados.size) entregar(); }, salto: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: reapoiar, relevo: reapoiar,
    },
    passo({ dt }: Quadro): void {
      dtS = dt;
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
        } else m.tela.por(itemEm(m.de, b.s.vara, v));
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
    testes: {
      aoLado(x: number, z: number) {
        const { mundo } = jogo.janela, { animal } = jogo.criatura.corpo, maximoKg = medidasDe(animal).empurra ? Infinity : golpesDe(animal).carrega?.maximo_kg ?? 0;
        let melhor: { x: number; z: number; olha: Vec2; d: number } | null = null;
        for (const it of jogo.cena.troncos()) {
          const { dx, dz, L } = varaDe(it), d = Math.hypot(it.x - x, it.z - z);
          if (pesoNaBoca(it) > maximoKg || d > PERTO_M || d >= (melhor?.d ?? Infinity)) continue;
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
