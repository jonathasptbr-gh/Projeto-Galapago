/**
 * AS PEDRAS SOLTAS QUE MUDARAM DE LUGAR (`sim/pedra_solta`): quem as leva na boca, as arrasta ou as empurra, e onde ficaram, até o
 * jogo fechar. A do mapa some de onde nasceu, no desenho e nas listas da janela; no lugar novo ela volta a barrar e a marcar a água.
 */
import type { AlvoDeGolpe } from '../sim/alvos';
import { difAngulo } from '../sim/angulos';
import { medidasDe } from '../sim/animal';
import { obstaculosNaAgua } from '../sim/agua_fluidez';
import { anda, empurrar, encosta, golpear, type DadosDoEmpurrao } from '../sim/empurrao';
import { golpesDe } from '../sim/golpes';
import { SUPERFICIE } from '../sim/mundo';
import { PedraSolta, pesoDaPedra, pontosDaPedra, type PedraDoPlano } from '../sim/pedra_solta';
import type { Circulo } from '../sim/mapa/lajes_montanha';
import { PX_CELULA as PX } from '../streaming_comum';
import { bateEm, chaveDoTronco, type Barreira, type Vara } from '../sim/tronco_levado';
import type { Vec2 } from '../sim/vec';
import { esconderPedras, pedraNaTela, type PedraNaTela } from '../pedras_view';
import { cascaVista } from '../troncos_view';
import { PASSA_M, PERTO_M, PRENDE_S, RELE_S, cabeNaJanela, comPedras, emVoltaDe, varaComoBarreira } from '../barreiras';
import type { FaceDasPedras, Jogo, Ponto, Quadro, Sistema } from './tipos';

/** Menor que isto (kg), nenhuma boca a procura: é seixo. */
const SEIXO_KG = 3;
/** Ela passa por cima do que é mais baixo que esta parte da altura dela, e nunca do que passa de `PASSA_M`. */
const PASSA_POR = 0.5;
/** Parada isto (s), fica; a presa o é até quem a empurra se afastar isto (m). */
const FICA_S = 0.15, LARGA_M = 1.2;
/** Subindo mais que isto por metro andado, é parede; descendo, mais que isto. E a folga (m) do passo curto. */
const SOBE_ATE = 1.1, DESCE_ATE = 2.6, FOLGA_M = 0.05;
/** Na boca, gira no máximo isto (rad/s), e não vai para o lado de quem a puxa: até isto (rad) do rumo dele. */
const VIRA_RAD_S = 2.2, NA_FRENTE = 0.9;
/** De quanto em quanto (m) a boca procura a quina dela, e de quão longe (m) a olha. */
const QUINA_M = 0.04, LONGE_M = 5;
/** Na boca, o chão embaixo dela passa do de quem a leva no máximo isto (m). */
const SOBE_COM_ELA_M = 0.8;
/** Solta, fica ao menos a isto (m) do paredão, olhado em volta: o chão que sobe mais que isto por metro, e não a ladeira que se anda. */
const RENTE_M = 0.1, PAREDE_SOBE = 3.5, EM_VOLTA: Readonly<ReadonlyArray<readonly [number, number]>> = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)]);
/** Solta há isto (s) sem o meio andar isto (m), fica, mesmo que ainda balance. */
const BALANCA_S = 1.5, BALANCA_M = 0.03;
/** O meio do corpo de quem joga, para a pedra que rola sozinha (m). */
const CORPO_M = 0.25;
/** TESTE: a que distância dela ele aparece (m). */
const PEDRA_AO_LADO_M = 1.5;

interface Mudada { readonly chave: string; readonly p: PedraSolta; readonly tela: PedraNaTela }
interface Movendo { readonly m: Mudada; barreiras: Barreira[]; alto: (x: number, z: number) => number; releS: number; paradaS: number; presaS: number; tocada: boolean; visto: { x: number; y: number; z: number; s: number } }

export function criarPedras(jogo: Pick<Jogo, 'palco' | 'cena' | 'janela' | 'chao' | 'corte' | 'criatura' | 'troncos'>) {
  const mudadas = new Map<string, Mudada>(), fora = new Set<string>();
  /** As que andam, fora das listas da janela até pararem; a da boca também. */
  const soltas = new Map<Mudada, Movendo>();
  let naBoca: { b: Movendo; local: readonly [number, number, number]; rumo: number; arrasta: boolean } | null = null;
  const presas = new Set<string>();
  let versao = 0, dtS = 0;
  const alvos = new WeakMap<PedraDoPlano | PedraSolta, Pedra>();

  const leito = (x: number, z: number): number => Math.max(jogo.chao.leito(x, z), jogo.chao.lajes.topo(x, z));
  const chaveDe = (p: Ponto): string => chaveDoTronco(p.x, p.z);

  /** As listas da janela com cada uma no lugar de agora; as que andam ficam fora delas. */
  function entregar(): void {
    const paradas: PedraSolta[] = [];
    for (const m of mudadas.values()) {
      const aqui = soltas.has(m) || jogo.chao.dentro(m.p.x, m.p.z);
      m.tela.ver(aqui);
      if (aqui && !soltas.has(m)) paradas.push(m.p);
    }
    versao++;
    jogo.cena.porPedras({ fora: new Set(fora), colisores: paradas.map((p) => p.colisor(leito(p.x, p.z))), naAgua: obstaculosNaAgua(paradas.map((p) => p.item()), jogo.chao.aguaDoMapa) });
  }
  /** Ela sai das listas e passa a andar. */
  function soltar(qual: PedraDoPlano | PedraSolta, avisa = true): Movendo | null {
    let m: Mudada | undefined;
    if (qual instanceof PedraSolta) m = [...mudadas.values()].find((o) => o.p === qual);
    else {
      const p = new PedraSolta(qual), tela = pedraNaTela(jogo.palco, qual, (itens) => jogo.cena.montarFlora(itens));
      if (!tela) return null;
      m = { chave: chaveDe(qual), p, tela };
      mudadas.set(m.chave, m);
      fora.add(m.chave);
    }
    if (!m) return null;
    const ja = soltas.get(m);
    if (ja) return ja;
    const b: Movendo = { m, barreiras: [], alto: leito, releS: 0, paradaS: 0, presaS: 0, tocada: false, visto: { x: m.p.x, y: m.p.y, z: m.p.z, s: 0 } }, { x, z } = m.p, r = m.p.solta.raio + m.p.solta.vara.L / 2;
    soltas.set(m, b);
    olharEmVolta(b);
    m.p.lerChao(b.alto);
    m.tela.por(m.p);
    m.tela.solta(true);
    if (!avisa) return b;
    entregar();
    // O que estava apoiado nela também se mexe.
    for (const o of mudadas.values()) if (!soltas.has(o) && Math.hypot(o.p.x - x, o.p.z - z) < r + o.p.solta.raio + o.p.solta.vara.L / 2 && o.p.y > m.p.y) soltar(o.p);
    jogo.troncos.reapoiar();
    return b;
  }
  function olharEmVolta(b: Movendo): void {
    const { solta: { vara }, alto } = b.m.p, passa = Math.min(PASSA_M, alto * 2 * PASSA_POR);
    b.barreiras = [...emVoltaDe(jogo, vara, passa), ...jogo.troncos.andando()];
    b.alto = comPedras(jogo, vara, leito, passa);
    b.releS = RELE_S;
  }
  /** A que anda sozinha também não entra no corpo de quem está no caminho. */
  const cabeSozinha = (b: Movendo): ((v: Vara) => boolean) => {
    const { x, z } = jogo.chao.cena(jogo.criatura.corpo.pos), ele = [{ ax: x, az: z, bx: x, bz: z, raio: CORPO_M }], pode = cabe(b);
    return (v) => !bateEm(b.m.p.solta.vara, v, b.m.p.solta.raio, ele) && pode(v);
  };
  const cabe = (b: Movendo) => (v: Vara): boolean => {
    const { p } = b.m, { vara, raio } = p.solta;
    if (bateEm(vara, v, raio, b.barreiras) || !cabeNaJanela(jogo, v)) return false;
    for (const o of soltas.values()) if (o !== b && bateEm(vara, v, raio, [varaComoBarreira(o.m.p.solta.vara, o.m.p.solta.raio)])) return false;
    // O chão na ponta que vai à frente: o degrau a para, e o barranco não.
    const mx = v.x + (v.dx * v.L) / 2, mz = v.z + (v.dz * v.L) / 2, dx = mx - p.x, dz = mz - p.z, d = Math.hypot(dx, dz);
    if (d < 1e-5) return true;
    const k = raio / d, sobe = b.alto(mx + dx * k, mz + dz * k) - b.alto(p.x + dx * k, p.z + dz * k);
    return sobe < SOBE_ATE * d + FOLGA_M && sobe > -DESCE_ATE * d - FOLGA_M;
  };
  function assentar(b: Movendo): void {
    soltas.delete(b.m);
    b.m.tela.por(b.m.p);
    b.m.tela.solta(false);
    entregar();
  }

  class Pedra implements AlvoDeGolpe {
    readonly tipo = 'pedra';
    readonly pos: Vec2 = { x: 0, y: 0 };
    y = 0;
    readonly alto = 0;
    readonly segura = true;
    readonly inteiro = true;
    readonly caido = false;
    readonly id: string;
    readonly kg: number;
    readonly miudo: boolean;
    raio = 0;
    private malha: Float32Array | null = null;
    constructor(readonly qual: PedraDoPlano | PedraSolta) {
      const it = qual instanceof PedraSolta ? qual.it : qual;
      this.id = `pedra:${chaveDe(it)}`;
      this.kg = pesoDaPedra(it);
      this.miudo = this.kg < 2 * SEIXO_KG;
    }
    private get viva(): PedraSolta { return this.qual instanceof PedraSolta ? this.qual : (mudadas.get(chaveDe(this.qual))?.p ?? (this.parada ??= new PedraSolta(this.qual))); }
    /** A do mapa, só para saber a forma dela. */
    private parada: PedraSolta | null = null;
    aqui(x: number, z: number): this {
      const p = this.viva, { vara: v, raio } = p.solta, t = Math.max(0, Math.min(v.L, (x - v.x) * v.dx + (z - v.z) * v.dz));
      this.raio = raio;
      this.pos.x = v.x + v.dx * t;
      this.pos.y = v.z + v.dz * t;
      this.y = p.y;
      return this;
    }
    casca(de: Ponto, saida: { x: number; y: number; z: number }): boolean {
      const p = this.viva;
      this.malha ??= Float32Array.from(pontosDaPedra(p.it));
      const ox = de.x - this.pos.x, oz = de.z - this.pos.y, l = Math.hypot(ox, oz) || 1, [dx, dz] = [ox / l, oz / l];
      // A quina de cima do lado de quem morde: no meio do topo de uma larga, a cabeça entraria nela.
      const naQuina = (malha: Float32Array, m: { x: number; y: number; z: number }): boolean => {
        const longe = { x: m.x + dx * LONGE_M, z: m.z + dz * LONGE_M }, q = { x: 0, y: 0, z: 0 };
        let melhor = -Infinity;
        for (let k = this.raio; k > -this.raio; k -= QUINA_M) {
          if (!cascaVista(malha, longe, { x: m.x + dx * k, y: m.y, z: m.z + dz * k }, q, [0])) continue;
          const fora = (q.x - m.x) * dx + (q.z - m.z) * dz + q.y;
          if (fora > melhor) { melhor = fora; Object.assign(saida, q); }
        }
        return melhor > -Infinity;
      };
      // A malha é a de onde ela nasceu: quem olha vai até lá.
      if (p.giro[3] === 1) {
        const a = p.paraDentro({ x: this.pos.x, y: p.y, z: this.pos.y });
        if (!naQuina(this.malha, { x: p.de.x + a[0], y: p.de.y + a[1], z: p.de.z + a[2] })) return false;
        saida.x += p.x - p.de.x; saida.y += p.y - p.de.y; saida.z += p.z - p.de.z;
        return true;
      }
      const virada = new Float32Array(this.malha.length), q = { x: 0, y: 0, z: 0 };
      for (let i = 0; i < virada.length; i += 3) {
        p.paraFora([this.malha[i] - p.de.x, this.malha[i + 1] - p.de.y, this.malha[i + 2] - p.de.z], q);
        virada.set([q.x, q.y, q.z], i);
      }
      return naQuina(virada, { x: this.pos.x, y: p.y, z: this.pos.y });
    }
    empurrar(dir: Vec2, forca: number, _zonzoS = 0, kg = 0): void {
      const pode = medidasDe(jogo.criatura.corpo.animal).empurra?.pedra_kg;
      if (!(kg > 0) || !pode || this.kg > pode[1]) return;
      const b = soltar(this.qual);
      if (!b) return;
      golpear(b.m.p.solta, { x: this.pos.x, z: this.pos.y }, { x: dir.x, z: dir.y }, forca, kg);
      b.m.p.saltar();
      b.tocada = true;
    }
    prender(onde?: { x: number; y: number; z: number }, arrasta = false): void {
      const b = soltar(this.qual), { olhar } = jogo.criatura.corpo;
      if (!b) return;
      const p = b.m.p;
      p.solta.vx = p.solta.vz = p.solta.w = 0;
      naBoca = { b, local: p.paraDentro(onde ?? { x: this.pos.x, y: p.y + p.alto, z: this.pos.y }), rumo: Math.atan2(olhar.y, olhar.x), arrasta };
    }
    mordido(saida: { x: number; y: number; z: number }): boolean {
      if (!naBoca) return false;
      naBoca.b.m.p.paraFora(naBoca.local, saida);
      return true;
    }
    levar(boca: Ponto, alto: number, quanto: number): boolean {
      if (!naBoca) return false;
      const { b, local, arrasta } = naBoca, { p } = b.m, { olhar } = jogo.criatura.corpo, rumo = Math.atan2(olhar.y, olhar.x), q = { x: 0, y: 0, z: 0 };
      if (b.releS <= 0) olharEmVolta(b);
      p.paraFora(local, q);
      if (!arrasta) {
        const gira = difAngulo(rumo, naBoca.rumo), c = Math.cos(gira), s = Math.sin(gira), ox = p.x - q.x, oz = p.z - q.z, bx = q.x + (boca.x - q.x) * quanto, bz = q.z + (boca.z - q.z) * quanto, { x: ex, z: ez } = jogo.chao.cena(jogo.criatura.corpo.pos);
        const teto = Math.max(jogo.chao.comLaje(ex, ez), jogo.chao.apoioAlto(ex, ez) ?? -Infinity) + jogo.criatura.corpo.z / PX + SOBE_COM_ELA_M, by = q.y + (Math.min(teto, jogo.chao.comLaje(boca.x, boca.z)) + alto - q.y) * quanto, x = bx + ox * c - oz * s, y = by + p.y - q.y, z = bz + oz * c + ox * s, era = { x: p.x, y: p.y, z: p.z };
        naBoca.rumo = rumo;
        // Diante do paredão ela não sobe nele: recolhe-se para junto de quem a leva.
        for (let k = 1; k > -0.1; k -= 0.25) {
          p.erguer(ex + (x - ex) * k, y, ez + (z - ez) * k, k === 1 ? gira : 0, b.alto);
          if (p.y - p.alto <= teto) break;
          if (k <= 0) p.erguer(era.x, era.y, era.z, 0, b.alto);
        }
        b.m.tela.por(p);
        return true;
      }
      // O meio dela vai atrás da boca, como o de um reboque, mas nunca para cima de quem puxa.
      const ate = { x: q.x + (boca.x - q.x) * quanto, z: q.z + (boca.z - q.z) * quanto }, era = Math.atan2(p.z - q.z, p.x - q.x), segue = Math.atan2(p.z - ate.z, p.x - ate.x), lado = difAngulo(segue, rumo);
      const gira = Math.max(-VIRA_RAD_S * dtS, Math.min(VIRA_RAD_S * dtS, difAngulo(rumo + Math.max(-NA_FRENTE, Math.min(NA_FRENTE, lado)), era)));
      const ir = (g: number): Vara => { const c = Math.cos(g), s = Math.sin(g), ox = p.x - q.x, oz = p.z - q.z; return p.varaCom(ate.x + ox * c - oz * s - p.x, ate.z + oz * c + ox * s - p.z, g); };
      const antes = p.solta.vara, nova = [gira, 0].map(ir).find(cabe(b));
      if (nova) p.solta.vara = nova;
      p.passo(dtS, nova ? antes : p.solta.vara, () => false, b.alto, true);
      b.m.tela.por(p);
      return true;
    }
    soltar(de: Ponto): void {
      if (!naBoca) return;
      const { b } = naBoca, { p } = b.m;
      naBoca = null;
      olharEmVolta(b);
      // Solta dentro do que a barra, parte de onde quem a levava está.
      const { vara, raio } = p.solta, teto = b.alto(de.x, de.z) + SOBE_COM_ELA_M, longe = raio + vara.L / 2 + RENTE_M;
      // Rente ao paredão, ao assentar ela encostaria nele e iria parar no alto: afasta-se antes.
      for (let k = 0; k < 6; k++) {
        const alto = EM_VOLTA.filter(([cx, cz]) => {
          let antes = b.alto(p.x, p.z), sobe = 0;
          for (let d = RENTE_M; d < longe + RENTE_M; d += RENTE_M) { const aqui = b.alto(p.x + cx * Math.min(d, longe), p.z + cz * Math.min(d, longe)); sobe = Math.max(sobe, aqui - antes); antes = aqui; }
          return antes > teto && sobe > PAREDE_SOBE * RENTE_M;
        }), fx = alto.reduce((s, [cx]) => s - cx, 0), fz = alto.reduce((s, [, cz]) => s - cz, 0), f = Math.hypot(fx, fz);
        if (f < 0.1) break;
        p.erguer(p.x + (fx / f) * RENTE_M, p.y, p.z + (fz / f) * RENTE_M, 0, b.alto);
      }
      const x = p.x, z = p.z, livre = (v: Vara): boolean => cabeNaJanela(jogo, v) && !b.barreiras.some((o) => bateEm({ ...v, x: v.x + 1e4 }, v, raio, [o]));
      if (!livre(p.solta.vara)) for (let k = 0.2; k <= 1; k += 0.2) {
        const v = p.varaCom((de.x - x) * k, (de.z - z) * k, 0);
        if (!livre(v) && k < 1) continue;
        p.erguer(x + (de.x - x) * k, p.y, z + (de.z - z) * k, 0, b.alto);
        break;
      }
      b.paradaS = 0;
    }
  }
  /** As de agora: as que saíram, menos a da boca, e as do mapa. Nesta ordem, a que sai no meio da conta não entra duas vezes. */
  function* daqui(): Generator<PedraDoPlano | PedraSolta> {
    for (const m of mudadas.values()) if (!soltas.has(m) || soltas.get(m) !== naBoca?.b) yield m.p;
    yield* jogo.cena.pedras();
  }
  /** Até onde (m) a maior delas vai, do meio. */
  const LARGA = 1.1;
  /** As paradas, com o que o empurrão pergunta a cada passo. */
  const pesos = new WeakMap<PedraDoPlano, number>();
  const pesoDe = (q: PedraDoPlano | PedraSolta): number => {
    if (q instanceof PedraSolta) return q.kg;
    let kg = pesos.get(q);
    if (kg === undefined) pesos.set(q, (kg = pesoDaPedra(q)));
    return kg;
  };
  const moldes = new WeakMap<PedraDoPlano, PedraSolta>();
  const formaDe = (q: PedraDoPlano | PedraSolta): PedraSolta => {
    if (q instanceof PedraSolta) return q;
    let p = moldes.get(q);
    if (!p) moldes.set(q, (p = new PedraSolta(q)));
    return p;
  };
  const daForca = (quem: DadosDoEmpurrao | undefined, kg: number): boolean => !!quem?.pedra_kg && kg >= quem.pedra_kg[0] && kg <= quem.pedra_kg[1];

  return {
    mudou: {
      // As listas são as da janela: as de fora não entram.
      janela: () => { if (mudadas.size) entregar(); }, salto: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: ({ onde }) => reassentar(onde), relevo: () => reassentar(),
    },
    passo({ dt }: Quadro): void {
      dtS = dt;
      // O chunk que volta pode trazer a malha inteira.
      if (fora.size) for (const f of jogo.cena.florasDaJanela()) esconderPedras(f, fora);
      for (const b of [...soltas.values()]) {
        b.releS -= dt;
        if (b === naBoca?.b) continue;
        if (b.releS <= 0) olharEmVolta(b);
        const { p } = b.m;
        // A que foi empurrada já andou neste quadro.
        b.paradaS = b.tocada || p.passo(dt, null, cabeSozinha(b), b.alto) ? 0 : b.paradaS + dt;
        b.tocada = false;
        b.visto = Math.hypot(p.x - b.visto.x, p.y - b.visto.y, p.z - b.visto.z) > BALANCA_M ? { x: p.x, y: p.y, z: p.z, s: 0 } : { ...b.visto, s: b.visto.s + dt };
        if (b.paradaS < FICA_S && b.presaS < PRENDE_S && b.visto.s < BALANCA_S) b.m.tela.por(p);
        else {
          if (b.presaS >= PRENDE_S) presas.add(b.m.chave);
          assentar(b);
        }
      }
      if (!presas.size) return;
      const ela = jogo.chao.cena(jogo.criatura.corpo.pos);
      for (const c of presas) {
        const p = mudadas.get(c)?.p;
        if (p && Math.hypot(ela.x - p.x, ela.z - p.z) < LARGA + LARGA_M) continue;
        presas.delete(c);
        versao++;
      }
    },
    empurrar(quem: DadosDoEmpurrao, de: Ponto, ate: Ponto, rumo: Ponto, corre: boolean, dt: number): Ponto {
      if (!quem.pedra_kg) return ate;
      const alcance = quem.frente_m + quem.meia_m + LARGA;
      for (const q of daqui()) {
        if (Math.abs(q.x - ate.x) > alcance || Math.abs(q.z - ate.z) > alcance || !daForca(quem, pesoDe(q))) continue;
        if (q instanceof PedraSolta && [...presas].some((c) => mudadas.get(c)?.p === q)) continue;
        if (encosta(formaDe(q).solta, ate, rumo, quem)) soltar(q);
      }
      let p = ate;
      for (const b of soltas.values()) {
        const { p: dela } = b.m;
        if (b === naBoca?.b || Math.abs(dela.x - p.x) > alcance || Math.abs(dela.z - p.z) > alcance || dela.noAr) continue;
        const antes = dela.solta.vara, r = empurrar(dela.solta, quem, de, p, rumo, corre, dt, cabe(b));
        if (!r) continue;
        p = r;
        dela.passo(dt, antes, cabe(b), b.alto);
        b.tocada = r.preso || anda(dela.solta);
        b.presaS = r.preso ? b.presaS + dt : 0;
      }
      return p;
    },
    solta(p: Ponto): boolean {
      const quem = medidasDe(jogo.criatura.corpo.animal).empurra, c = chaveDe(p);
      for (const m of mudadas.values()) if (chaveDe(m.p) === c) return !presas.has(m.chave) && daForca(quem, m.p.kg);
      const it = jogo.cena.pedras().find((o) => chaveDe(o) === c);
      return !!it && daForca(quem, pesoDe(it));
    },
    versaoDasSoltas: () => versao,
    andando: () => [...soltas.values()].filter((b) => b !== naBoca?.b).map((b) => varaComoBarreira(b.m.p.solta.vara, b.m.p.solta.raio)),
    alvos(x: number, z: number, raio: number, visita: (a: AlvoDeGolpe) => void): void {
      const ela = jogo.chao.cena(jogo.criatura.corpo.pos);
      for (const q of daqui()) {
        if (Math.abs(q.x - x) > raio + LARGA || Math.abs(q.z - z) > raio + LARGA || pesoDe(q) < SEIXO_KG) continue;
        let a = alvos.get(q);
        if (!a) alvos.set(q, (a = new Pedra(q)));
        a.aqui(x, z);
        // Em cima dela não há como puxá-la.
        if (Math.hypot(a.pos.x - x, a.pos.y - z) <= raio + a.raio && Math.hypot(a.pos.x - ela.x, a.pos.y - ela.z) > a.raio) visita(a);
      }
    },
    testes: {
      aoLado(x: number, z: number, n: number) {
        const { mundo } = jogo.janela, { animal } = jogo.criatura.corpo, c = golpesDe(animal).carrega, { empurra } = medidasDe(animal);
        // A pequena, a média, a grande, na medida da força dele.
        const faixas = empurra?.pedra_kg ? [[12, 60], [100, 300], [450, empurra.pedra_kg[1]]] : c ? [[c.leva_kg * 0.4, c.leva_kg], [c.leva_kg * 1.75, c.maximo_kg], [c.maximo_kg * 1.1, 800]] : [[8, 800]];
        const [min, max] = faixas[n % faixas.length];
        let melhor: { x: number; z: number; olha: Vec2; kg: number; d: number } | null = null;
        for (const q of daqui()) {
          const d = Math.hypot(q.x - x, q.z - z), kg = pesoDe(q);
          if (kg < min || kg > max || d > PERTO_M || d >= (melhor?.d ?? Infinity)) continue;
          for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4, px = q.x + PEDRA_AO_LADO_M * Math.cos(a), pz = q.z + PEDRA_AO_LADO_M * Math.sin(a), atras = jogo.chao.px(px + 2 * Math.cos(a), pz + 2 * Math.sin(a)), ali = jogo.chao.px(px, pz);
            if (!jogo.chao.dentro(px, pz) || jogo.chao.fundura(px, pz) > 0 || !mundo.andavel(mundo.celulaDe(ali), SUPERFICIE) || !mundo.caminhoLivre(ali, atras, SUPERFICIE)) continue;
            melhor = { x: px, z: pz, olha: { x: -Math.cos(a), y: -Math.sin(a) }, kg, d };
            break;
          }
        }
        return melhor;
      },
    },
  } satisfies Sistema & FaceDasPedras & Record<string, unknown>;

  /** O chão mudou (`onde`, ou em toda parte) debaixo das que ficaram: elas se apoiam no de agora. */
  function reassentar(onde: readonly Circulo[] | null = null): void {
    const estas = [...mudadas.values()].filter((m) => !soltas.has(m) && jogo.chao.dentro(m.p.x, m.p.z) && (!onde || onde.some((o) => Math.hypot(o.x - m.p.x, o.z - m.p.z) < o.raio + LARGA)));
    for (const m of estas) soltar(m.p, false);
    if (estas.length) entregar();
  }
}
