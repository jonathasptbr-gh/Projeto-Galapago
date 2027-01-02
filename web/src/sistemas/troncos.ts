/**
 * OS TRONCOS CAÍDOS QUE MUDARAM DE LUGAR (`sim/tronco_levado`): quem os leva na boca, e onde ficaram, até o jogo fechar. O do mapa
 * some de onde nasceu, no desenho e nas listas da janela; no lugar novo ele volta a ser obstáculo, ponte e abrigo.
 */
import type { AlvoDeGolpe } from '../sim/alvos';
import { formasDeCaidas, pertoDoEixo, type FormaCaida } from '../sim/caidas';
import { CONTATO_DADOS, colisoresDaFlora, raioDoTroncoEmPe } from '../sim/contato';
import { chaveDe, type CaidaDoPlano } from '../sim/corte';
import { obstaculosNaAgua } from '../sim/agua_fluidez';
import { apoiar, bateEm, chaveDoTronco, emCimaDe, itemEm, pesoDoTronco, seguirABoca, varaDe, type Barreira, type Vara } from '../sim/tronco_levado';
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
/** TESTE: até onde (m) se procura um, e a que distância dele ela aparece. */
const PERTO_M = 90, AO_LADO_M = 1.6;

/** Um que não está como o mapa o pôs. */
interface Mudado { readonly chave: string; readonly de: CaidaDoPlano; agora: CaidaDoPlano; readonly tela: TroncoNaTela; /** Alguém o puxa, e ele só cede. */ cede: boolean }

export function criarTroncos(jogo: Pick<Jogo, 'palco' | 'cena' | 'janela' | 'chao' | 'corte' | 'criatura' | 'fauna'>) {
  const mudados = new Map<string, Mudado>();
  /** O que o mapa não desenha mais, por célula, e se saiu mesmo dali (o que só cede volta já). */
  const levados = { versao: 0, celulas: new Map<string, boolean>() };
  /** O da boca: por onde, em partes do comprimento, e o que o barra. */
  let naBoca: { m: Mudado; t: number; raio: number; vara: Vara; barreiras: Barreira[]; releS: number } | null = null;
  const alvos = new WeakMap<CaidaDoPlano, Tronco>();
  let dtS = 0;

  /** O chão em que ele se apoia: o de sempre, ou a água, que o segura. */
  const apoio = (raio: number) => (x: number, z: number): number => {
    const chao = Math.max(jogo.chao.leito(x, z), jogo.chao.lajes.topo(x, z)), nivel = jogo.chao.visivel(x, z);
    return nivel > chao + 0.02 ? Math.max(chao, nivel - (2 - DE_FORA) * raio) : chao;
  };
  const raioDe = (it: CaidaDoPlano): number => formasDeCaidas([it])[0].raio;

  /** As listas da janela com cada um no lugar de agora; o da boca fica fora delas. */
  function entregar(): void {
    levados.celulas.clear();
    for (const m of mudados.values()) {
      const c = chaveDe(m.de.x, m.de.z);
      levados.celulas.set(c, levados.celulas.get(c) || m === naBoca?.m || m.agora !== m.de);
    }
    levados.versao++;
    const parados: CaidaDoPlano[] = [];
    for (const m of mudados.values()) {
      const aqui = m === naBoca?.m || jogo.chao.dentro(m.agora.x, m.agora.z);
      m.tela.ver(aqui);
      if (aqui && m !== naBoca?.m) parados.push(m.agora);
    }
    // Boiando ou deitado no fundo, só é ponte enquanto passa da água.
    const formas = formasDeCaidas(parados).map((f) => ({ ...f, naAgua: true as const }));
    jogo.cena.porLevados({ fora: new Set(mudados.keys()), itens: parados, formas, colisores: colisoresDaFlora(parados), naAgua: obstaculosNaAgua(parados, jogo.chao.aguaDoMapa) });
  }
  /** Tira o do mapa do lugar: daqui em diante é este que se vê. */
  function mudar(it: CaidaDoPlano): Mudado | null {
    for (const m of mudados.values()) if (m.agora === it) return m;
    const tela = troncoNaTela(jogo.palco, it, (itens) => jogo.cena.montarFlora(itens));
    if (!tela) return null;
    const m: Mudado = { chave: chaveDoTronco(it.x, it.z), de: it, agora: it, tela, cede: false };
    tela.por(it);
    mudados.set(m.chave, m);
    return m;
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
      this.kg = pesoDoTronco(it);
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
    empurrar(): void {}
    ceder(dir: Vec2, forca: number): number {
      // (a recente segue as raízes e a copa: nela, só quem puxa se mexe)
      const m = Number.isFinite(this.kg) && (forca > 0 || [...mudados.values()].some((o) => o.agora === this.it)) ? mudar(this.it) : null;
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
      m.cede = false;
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
  /** O chão mudou debaixo dos que ficaram. */
  function reapoiar(): void {
    for (const m of mudados.values()) {
      if (m === naBoca?.m || m.agora === m.de || !cabeNaJanela(varaDe(m.agora))) continue;
      const v = varaDe(m.agora), a = apoiar(v, apoio(raioDe(m.agora)));
      if (!a) continue;
      m.agora = itemEm(m.de, v, a);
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
    },
    alvos(x, z, raio, visita): void {
      const { corpo } = jogo.criatura, ela = jogo.chao.cena(corpo.pos);
      for (const it of jogo.cena.troncos()) {
        let a = alvos.get(it);
        if (!a) alvos.set(it, (a = new Tronco(it)));
        a.aqui(x, z);
        // Em cima dele, ou nadando por cima, não há como puxá-lo.
        if (Math.hypot(a.pos.x - x, a.pos.y - z) <= raio && !emCimaDe(a.forma, ela.x, ela.z, 0)) visita(a);
      }
    },
    levados: () => levados,
    testes: {
      aoLado(x: number, z: number) {
        const { mundo } = jogo.janela, maximoKg = golpesDe(jogo.criatura.corpo.animal).carrega?.maximo_kg ?? 0;
        let melhor: { x: number; z: number; olha: Vec2; d: number } | null = null;
        for (const it of jogo.cena.troncos()) {
          const { dx, dz, L } = varaDe(it), d = Math.hypot(it.x - x, it.z - z);
          if (pesoDoTronco(it) > maximoKg || d > PERTO_M || d >= (melhor?.d ?? Infinity)) continue;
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
