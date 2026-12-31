/** A CRIATURA: o corpo do jogador, o que se pede a ela, o passo fixo e o desenho dela no quadro. */
import acoesJson from '../../../dados/acoes.json';
import { gravarPreferencia, lerEscolhaDoJogador } from '../armazenamento';
import { CorpoView, nadoDe } from '../corpo_view';
import { pronto } from '../nucleo';
import { fatorVau } from '../sim/agua';
import { criarComandos } from '../sim/comandos';
import { Corpo, type Defs } from '../sim/corpo';
import { imuneAoFogo } from '../sim/toque';
import type { Vec2 } from '../sim/vec';
import { PX_CELULA as PX } from '../streaming_comum';
import type { FaceDaCriatura, FatosDoCorpo, Jogo, Quadro, Sistema, VistaDela } from './tipos';

/** O passo da física (s): o mesmo em qualquer taxa de quadros. */
const PASSO_S = 1 / 60;
const CHAVE_PULO_AUTO = 'galapago-pulo-auto';

export function criarCriatura(jogo: Pick<Jogo, 'medicao' | 'janela' | 'cena' | 'chao' | 'alvos' | 'habilidades' | 'montanha' | 'fogo'>) {
  let corpo: Corpo | null = null;
  const desenho = new CorpoView();
  /** Os segundos de quadro que o passo fixo ainda não andou. */
  let sobra = 0;
  /** Onde o corpo estava no quadro anterior (px). */
  const antes: Vec2 = { x: 0, y: 0 };
  const comandos = criarComandos(() => (corpo ? { corpo, mundo: jogo.janela.mundo, alvos: jogo.alvos, comFogo: jogo.habilidades.fogo } : null));

  const correSobreAgua = (): boolean => !!corpo && jogo.habilidades.agua && corpo.correndo();
  function marcarAntes(): void {
    const { pos } = pronto(corpo, 'criatura');
    antes.x = pos.x;
    antes.y = pos.y;
  }

  return {
    mudou: { janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'relê a cada uso', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'relê a cada uso' },
    rebase(dx: number, dz: number): void {
      corpo?.rebasear(dx * PX, dz * PX);
      desenho.rebasear(dx * PX, dz * PX);
      antes.x -= dx * PX;
      antes.y -= dz * PX;
    },

    nascer(pos: Vec2): Corpo {
      const novo = new Corpo(acoesJson as unknown as Defs);
      const puloGuardado = lerEscolhaDoJogador(CHAVE_PULO_AUTO);
      if (puloGuardado !== null) novo.puloAuto = puloGuardado === '1';
      novo.pos = { ...pos };
      // A superfície e o fogo falam em metros e o corpo em px; lê-se a janela de agora, então a troca não religa a regra.
      novo.terreno = {
        // Na água a marcha cai com a fundura; o deslizamento atrasa o passo por um instante.
        fatorVelocidade(px, py) {
          const { origem, superficie } = jogo.janela, x = origem.x + px / PX, z = origem.y + py / PX;
          return jogo.montanha.fatorPasso() * superficie.fatorVelocidade(x, z, novo.olhar) * (correSobreAgua() ? 1 : fatorVau(jogo.chao.funduraSentida(x, z), novo.porte));
        },
        emChamas(px, py) {
          const { origem } = jogo.janela;
          return !imuneAoFogo(jogo.habilidades) && jogo.fogo.queimando(origem.x + px / PX, origem.y + py / PX);
        },
      };
      corpo = novo;
      return novo;
    },

    passo({ dt }: Quadro): void {
      const dela = pronto(corpo, 'criatura');
      sobra += dt;
      while (sobra >= PASSO_S) {
        dela.passo(PASSO_S, jogo.janela.mundo, jogo.alvos);
        sobra -= PASSO_S;
      }
    },
    /** O que ela fez desde o último quadro; quem lê esvazia. */
    fatos(): FatosDoCorpo {
      const dela = pronto(corpo, 'criatura');
      return { corpo: dela, eventos: dela.drenarEventos(), impactos: dela.drenarImpactos().map((p) => jogo.chao.cena(p)) };
    },
    vista({ dt }: Quadro): VistaDela {
      const vista = desenho.quadro({ dt, corpo: pronto(corpo, 'criatura'), ator: jogo.cena.wolf, chao: jogo.chao, fracao: sobra / PASSO_S, naLamina: correSobreAgua() });
      if (vista.andou) jogo.medicao.andou(Math.hypot(vista.andou.x, vista.andou.z));
      marcarAntes();
      return vista;
    },

    get corpo() { return pronto(corpo, 'criatura'); },
    antes,
    chegou: marcarAntes,
    sobra: () => sobra,
    comandos,
    ligarPuloAuto(on: boolean): void {
      pronto(corpo, 'criatura').puloAuto = on;
      gravarPreferencia(CHAVE_PULO_AUTO, on ? '1' : '0');
    },
    raiz: () => jogo.cena.wolf.root,
    osso: (o, alvo) => desenho.osso(o, alvo),
    nado: () => nadoDe(corpo?.porte ?? 1),
    correSobreAgua,
    subiu: () => !!corpo && (corpo.noAr() || corpo._naPonte !== null),
    /** O da nascença, na escala de agora. */
    comprimento() {
      const { comprimento, escalaNascenca, root } = jogo.cena.wolf;
      return comprimento && escalaNascenca ? comprimento * (root.scale.x / escalaNascenca) * PX : 0;
    },
  } satisfies Sistema & FaceDaCriatura & Record<string, unknown>;
}
