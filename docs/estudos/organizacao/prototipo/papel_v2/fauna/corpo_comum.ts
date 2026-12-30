// PAPEL: a E6b no formato (§3, Corpos). Um sistema, muitos corpos; o jogador é um id. Com o Corpo de HOJE, para mostrar o que segura.
import type { Corpo } from '@web/sim/corpo';
import type { AguaDoCorpo } from '@web/sim/mundo';
import { PX_CELULA as PX } from '@web/streaming_comum';
import type { FatosDoCorpo, IdCorpo, Impacto, Quadro, Sistema } from '../tipos';
import type { JogoComFauna } from './tipos_fauna';

/** A mesma ação, venha do dedo, do teclado, do instinto ou da rede. Metros de mundo. */
export type Acao = { tipo: 'andar'; rumo: { x: number; z: number }; forca: number } | { tipo: 'pulo' } | { tipo: 'golpe'; nome: string; mira: { x: number; z: number } };
export interface Pedido { readonly quem: IdCorpo; readonly acao: Acao }
export interface CorpoLido { readonly id: IdCorpo; readonly codigo: string; readonly x: number; readonly z: number; readonly noAr: boolean; readonly porte: number }

export interface FaceDosCorpos {
  readonly eu: IdCorpo;
  um(id: IdCorpo): CorpoLido | null;
  perto(x: number, z: number, raio: number): Iterable<CorpoLido>;
  pedir(p: Pedido): void;
}
interface Interno { readonly id: IdCorpo; readonly codigo: string; readonly corpo: Corpo; readonly agua: AguaDoCorpo; readonly fila: Acao[] }
const FIXO = 1 / 60;

export function criarCorpos(jogo: Pick<JogoComFauna, 'janela' | 'chao' | 'alvos'>, obedecer: (c: Corpo, a: Acao) => void) {
  const s = { sobra: 0 };
  const todos = new Map<IdCorpo, Interno>();
  const ler = (c: Interno): CorpoLido => {
    const l = jogo.chao.local(c.corpo.pos);
    return { id: c.id, codigo: c.codigo, x: l.x, z: l.y, noAr: c.corpo.noAr(), porte: c.corpo.porte };
  };
  return {
    mudou: {
      janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'relê a cada uso',
      queimada: 'não o afeta', copas: 'não o afeta', lajes: 'relê a cada uso',
    },
    rebase(dx, dz) { for (const c of todos.values()) c.corpo.rebasear(dx * PX, dz * PX); },
    passo(q: Quadro): void {
      for (const c of todos.values()) for (const a of c.fila.splice(0)) obedecer(c.corpo, a);
      const { mundo } = jogo.janela;
      for (s.sobra += q.dt; s.sobra >= FIXO; s.sobra -= FIXO) for (const c of todos.values()) {
        mundo.agua = c.agua; // REMENDO: a água "do corpo" mora no Mundo, que é da janela (main 3599, sim/mundo 105 e 230-242)
        c.corpo.passo(FIXO, mundo, jogo.alvos.lista.filter((a) => a.id !== c.id)); // REMENDO: senão ele mira em si mesmo
      }
    },
    /** Um grupo de fatos por corpo, depois da janela: metros de mundo. */
    fatos(): readonly FatosDoCorpo[] {
      return [...todos.values()].map((c) => {
        const { tiroComElemento } = c.corpo;
        const impactos: Impacto[] = c.corpo.drenarImpactos().map((p) => { const l = jogo.chao.local(p); return { x: l.x, z: l.y, comElemento: tiroComElemento }; });
        return { quem: c.id, eventos: c.corpo.drenarEventos(), tiroComElemento, impactos };
      });
    },
    por(c: Omit<Interno, 'fila'>): void { todos.set(c.id, { ...c, fila: [] }); },
    eu: 'eu',
    um: (id) => { const c = todos.get(id); return c ? ler(c) : null; },
    *perto(x, z, raio) { for (const c of todos.values()) { const l = ler(c); if (Math.hypot(l.x - x, l.z - z) <= raio) yield l; } },
    pedir: ({ quem, acao }) => { todos.get(quem)?.fila.push(acao); },
  } satisfies Sistema & FaceDosCorpos & Record<string, unknown>;
}
