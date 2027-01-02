/**
 * A FORÇA DO CORPO (docs/guias/forca.md): correndo, quem empurra (`empurra`, em corpos.json) derruba a árvore pequena, empurra o
 * que está solto e para no que é grande demais. Aqui não se sabe que animal é; o que há no mundo, quem diz é `MundoQueCede`. Em px da sim.
 */
import { distanciaAoEixo, tNoEixo, type Colisor, type TipoColisor } from './contato';
import type { DadosDoEmpurrao } from './empurrao';
import type { Vec2 } from './vec';

/** O que o mundo responde a quem tem força (px da sim). */
export interface MundoQueCede {
  /** O tronco da árvore de pé neste lugar: o raio na altura do corte e a altura (m). */
  arvore(p: Vec2): { readonly raio: number; readonly altura: number } | null;
  derrubar(p: Vec2, rumo: Vec2): void;
  /** O tronco caído com o pé aqui, ou a pedra solta com o meio aqui, sai da frente? O que está preso, não. */
  solto(p: Vec2, tipo: TipoColisor): boolean;
  /** Muda quando muda o que `solto` responde. */
  versao(): number;
  /** Um passo dele, de `de` a `ate`: até onde vai, empurrando o que está solto. `salvo`: o pé do tronco em que vai subir. */
  empurrar(quem: DadosDoEmpurrao, de: Vec2, ate: Vec2, rumo: Vec2, corre: boolean, dt: number, salvo: Vec2 | null): Vec2;
}

/** A testa no que não cede: a meia largura dela (m), e o quanto de frente (cosseno) a batida é batida. */
const TESTA_M = 0.14, DE_FRENTE = 0.7;
/** A árvore que cai sai do caminho quando o meio dele, ou a testa, chega a isto (m) da casca: a largura do ombro. */
const TOCA_M = 0.3;

/** O que a força faz à pose: as patas firmes, ou o corpo que empurra. */
export type Postura = 'firma' | 'empurra';
/** Em quanto tempo (s) as patas se firmam e o corpo se põe a empurrar, e em quanto se soltam. */
const FIRMA_S = 0.14, SOLTA_S = 0.3;

export class ForcaDoCorpo {
  mundo: MundoQueCede | null = null;
  /** O que falta (s) das patas firmes. */
  firmeS = 0;
  private firma = 0;
  private empurra = 0;
  /** Nem firme nem a empurrar: começa outra coisa. */
  soltar(): void {
    this.firmeS = this.firma = this.empurra = 0;
  }
  /** Um passo das poses: `empurra`, algo sai da frente dele agora. */
  passo(dt: number, empurra: boolean): void {
    const vai = (v: number, on: boolean): number => (on ? Math.min(1, v + dt / FIRMA_S) : Math.max(0, v - dt / SOLTA_S));
    this.firma = vai(this.firma, this.firmeS > SOLTA_S);
    this.empurra = vai(this.empurra, empurra);
  }
  postura(): { readonly qual: Postura; readonly quanto: number } | null {
    return this.firma > 0 ? { qual: 'firma', quanto: this.firma } : this.empurra > 0 ? { qual: 'empurra', quanto: this.empurra } : null;
  }
  private versao = NaN;
  private soltos = new WeakMap<Colisor, boolean>();
  private readonly troncos = new WeakMap<Colisor, { readonly raio: number; readonly altura: number }>();
  /** As que ele já mandou ao chão: o colisor delas some no quadro seguinte. */
  private readonly caindo = new WeakSet<Colisor>();

  private tronco(c: Colisor): { readonly raio: number; readonly altura: number } {
    let t = this.troncos.get(c);
    if (!t) this.troncos.set(c, (t = this.mundo!.arvore(c.a) ?? { raio: Infinity, altura: Infinity }));
    return t;
  }
  /** Esta árvore ele derruba? */
  derruba(c: Colisor, { derruba }: DadosDoEmpurrao): boolean {
    if (!this.mundo) return false;
    const { raio, altura } = this.tronco(c);
    return this.caindo.has(c) || (raio <= derruba.raio_m && altura <= derruba.alto_m);
  }
  /** Este tronco caído, ou as raízes dele, ou esta pedra solta, sai da frente? O toco e a rocha presa, não. */
  solto(c: Colisor): boolean {
    if (!this.mundo || (c.tipo !== 'tronco' && (c.tipo !== 'pedra' || !c.pe) && (c.tipo !== 'raizes' || (c.a.x === c.b.x && c.a.y === c.b.y)))) return false;
    const v = this.mundo.versao();
    if (v !== this.versao) {
      this.versao = v;
      this.soltos = new WeakMap();
    }
    let s = this.soltos.get(c);
    if (s === undefined) this.soltos.set(c, (s = this.mundo.solto(c.pe ?? c.a, c.tipo)));
    return s;
  }

  /** O que a testa dele, em `testa`, derruba neste passo. */
  derrubar(perto: readonly Colisor[], p: Vec2, testa: Vec2, rumo: Vec2, quem: DadosDoEmpurrao, px: number): Colisor | null {
    let caiu: Colisor | null = null;
    for (const c of perto) {
      if (c.tipo !== 'arvore' || this.caindo.has(c) || !this.derruba(c, quem)) continue;
      if (distanciaAoEixo(c.a, { a: p, b: testa }) > (this.tronco(c).raio + TOCA_M) * px) continue;
      this.caindo.add(c);
      this.mundo!.derrubar(c.a, rumo);
      caiu = c;
    }
    return caiu;
  }
  /** O que barra a testa: quanto ela entrou nele (px) e o rumo dela para ele. `barra`: o que ele não atravessa. */
  bate(perto: readonly Colisor[], testa: Vec2, rumo: Vec2, px: number, barra: (c: Colisor) => boolean): { c: Colisor; fundo: number; nx: number; ny: number } | null {
    let melhor: { c: Colisor; fundo: number; nx: number; ny: number } | null = null;
    for (const c of perto) {
      const raio = c.tipo === 'arvore' && this.mundo ? Math.min(c.raio, this.tronco(c).raio * px) : c.raio, d = distanciaAoEixo(testa, c), fundo = raio + TESTA_M * px - d;
      if (fundo <= (melhor?.fundo ?? 0) || !barra(c)) continue;
      const t = tNoEixo(testa, c), x = c.a.x + (c.b.x - c.a.x) * t - testa.x, y = c.a.y + (c.b.y - c.a.y) * t - testa.y, l = Math.hypot(x, y);
      // Já com o meio dele na testa: é o rumo que vale.
      const nx = l > 1e-3 ? x / l : rumo.x, ny = l > 1e-3 ? y / l : rumo.y;
      if (nx * rumo.x + ny * rumo.y >= DE_FRENTE) melhor = { c, fundo, nx, ny };
    }
    return melhor;
  }
}
