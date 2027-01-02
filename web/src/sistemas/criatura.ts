/** A CRIATURA: o corpo do jogador, o que se pede a ela, o passo fixo e o desenho dela no quadro. */
import acoesJson from '../../../dados/acoes.json';
import { gravarPreferencia, lerEscolhaDoJogador } from '../armazenamento';
import { CorpoView, nadoDe } from '../corpo_view';
import type { Ator } from '../corpos/ator';
import { desenhar } from '../corpos/atores';
import { pronto } from '../nucleo';
import { fatorVau } from '../sim/agua';
import { ANIMAIS, medidasDe, type Animal } from '../sim/animal';
import { naFaixa, sairDeLado, type Vao } from '../sim/baque';
import { criarComandos } from '../sim/comandos';
import { Corpo, type Defs } from '../sim/corpo';
import type { Vec2 } from '../sim/vec';
import { PX_CELULA as PX } from '../streaming_comum';
import type { FaceDaCriatura, FatosDoCorpo, Jogo, Ponto, Quadro, Sistema, VistaDela } from './tipos';

/** O passo da física (s): o mesmo em qualquer taxa de quadros. */
const PASSO_S = 1 / 60;
const CHAVE_PULO_AUTO = 'galapago-pulo-auto';
/** Deitada, ela amassa o mato: a largura dele, em partes da do lobo de pé, e quanto cresce por metro dela; e onde, em partes do comprimento, do meio à frente. */
const NINHO = 1.2, NINHO_POR_METRO = 3, AO_LONGO = [-0.36, -0.12, 0.12, 0.36] as const;

export function criarCriatura(jogo: Pick<Jogo, 'medicao' | 'janela' | 'cena' | 'chao' | 'alvos' | 'montanha' | 'clima' | 'corte' | 'troncos' | 'pedras' | 'elemento'>) {
  let corpo: Corpo | null = null;
  const desenho = new CorpoView();
  /** O desenho de cada animal nasce uma vez e fica na cena, à vista só o de agora. */
  const atores = new Map<Animal, Ator>();
  function atorDe(animal: Animal): Ator {
    let a = atores.get(animal);
    if (!a) atores.set(animal, (a = desenhar(animal, jogo.cena)));
    return a;
  }
  const atorDela = (): Ator => atorDe(pronto(corpo, 'criatura').animal);
  /** Ela vira `animal` onde está, e só o desenho dele fica à vista. */
  function vestir(animal: Animal): void {
    const dela = pronto(corpo, 'criatura');
    if (animal === dela.animal) return;
    const de = atorDela().root;
    crescer(1);
    dela.vestir(animal);
    atorDela().recomecar();
    surge = dorme;
    const ate = atorDela().root;
    ate.position.copy(de.position);
    ate.rotation.copy(de.rotation);
    de.visible = false;
    ate.visible = true;
  }
  /** Quantas vezes maior que o de verdade ela aparece. */
  let crescida = 1;
  function crescer(vezes: number): number {
    const ator = atorDela();
    if (ator.crescer) ator.crescer(vezes);
    return (crescida = ator.crescer ? vezes : 1);
  }
  /** Deitada, dormindo; e se surge assim no próximo quadro. */
  let dorme = false, surge = false;
  /** Os segundos de quadro que o passo fixo ainda não andou. */
  let sobra = 0;
  /** Onde o corpo estava no quadro anterior (px). */
  const antes: Vec2 = { x: 0, y: 0 };
  const comandos = criarComandos(() => (corpo ? { corpo, mundo: jogo.janela.mundo, alvos: jogo.alvos, naCena: jogo.chao.cena, elemento: jogo.elemento } : null));

  const correndo = (): boolean => !!corpo && corpo.correndo();
  /** Parada com a corrida ligada (no tiro, ou barrada), ou sem o elemento, ela cai na água. */
  const correSobreAgua = (): boolean => jogo.elemento.ativo() && correndo() && !corpo!.voando() && (corpo!.emDeslocamento() || corpo!.noAr());
  function marcarAntes(): void {
    const { pos } = pronto(corpo, 'criatura');
    antes.x = pos.x;
    antes.y = pos.y;
  }

  const baixo = (x: number, z: number): number => corpo!.sobreOBaixo(jogo.chao.px(x, z), jogo.janela.mundo);

  return {
    mudou: { janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'relê a cada uso', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'relê a cada uso' },
    rebase(dx: number, dz: number): void {
      corpo?.rebasear(dx * PX, dz * PX);
      desenho.rebasear(dx * PX, dz * PX);
      antes.x -= dx * PX;
      antes.y -= dz * PX;
    },

    aquecer(): void {
      for (const a of ANIMAIS) atorDe(a).root.visible = a === corpo?.animal;
    },

    nascer(pos: Vec2, animal?: Animal | null): Corpo {
      const novo = new Corpo(acoesJson as unknown as Defs);
      const puloGuardado = lerEscolhaDoJogador(CHAVE_PULO_AUTO);
      if (puloGuardado !== null) novo.puloAuto = puloGuardado === '1';
      if (animal) novo.vestir(animal);
      novo.pos = { ...pos };
      // A superfície fala em metros e o corpo em px; lê-se a janela de agora, então a troca não religa a regra.
      novo.terreno = {
        vento: () => jogo.clima.agora?.vento ?? 0,
        // Na água a marcha muda com a fundura; o deslizamento atrasa o passo por um instante.
        fatorVelocidade(px, py) {
          const { origem, superficie } = jogo.janela, x = origem.x + px / PX, z = origem.y + py / PX;
          const chao = jogo.montanha.fatorPasso() * superficie.fatorVelocidade(x, z, novo.olhar), agua = fatorVau(jogo.chao.funduraSentida(x, z), novo.porte, medidasDe(novo.animal).nado);
          // Correndo com o elemento, a água não atrasa ninguém; a quem nada bem, ela apressa.
          return agua > 1 ? Math.min(1, chao) * agua : chao * (correndo() && jogo.elemento.ativo() ? 1 : agua);
        },
      };
      const { px, cena } = jogo.chao, emPx = (p: Ponto): Vec2 => px(p.x, p.z);
      novo.forca.mundo = {
        arvore: (p) => jogo.corte.tronco(cena(p)),
        derrubar: (p, rumo) => jogo.corte.derrubar(cena(p), rumo.x, rumo.y),
        solto: (p, tipo) => (tipo === 'pedra' ? jogo.pedras.solta(cena(p)) : jogo.troncos.solto(cena(p))),
        versao: () => jogo.troncos.versaoDosSoltos() + jogo.pedras.versaoDasSoltas(),
        empurrar: (quem, de, ate, rumo, corre, dt, salvo) => {
          const la = cena(ate), daqui = cena(de), para = { x: rumo.x, z: rumo.y }, vai = jogo.pedras.empurrar(quem, daqui, jogo.troncos.empurrar(quem, daqui, la, para, corre, dt, salvo && cena(salvo)), para, corre, dt);
          return vai === la ? ate : emPx(vai);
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
      return {
        corpo: dela, eventos: dela.drenarEventos(),
        impactos: dela.drenarImpactos().map((p) => jogo.chao.cena(p)), crateras: dela.drenarCrateras().map((p) => jogo.chao.cena(p)),
      };
    },
    vista({ dt }: Quadro): VistaDela {
      const vista = desenho.quadro({ dt, corpo: pronto(corpo, 'criatura'), ator: atorDela(), chao: jogo.chao, fracao: sobra / PASSO_S, dorme, surge, tomba: jogo.elemento.tomba(), naLamina: correSobreAgua() || corpo!.voando(), folga: () => corpo!.folga(jogo.janela.mundo), ...(medidasDe(corpo!.animal).sobe_no_baixo ? { baixo } : {}) });
      surge = false;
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
    escolher: vestir,
    dormir(on: boolean): void { dorme = surge = on; },
    noMato(): readonly [number, readonly Ponto[] | undefined] {
      const ator = atorDela(), { animal, pos, olhar } = pronto(corpo, 'criatura'), onde = ator.deitado?.();
      if (!dorme) return [medidasDe(animal).abre, onde];
      const longo = ator.comprimento(), { x, z } = jogo.chao.cena(pos), largura = NINHO + NINHO_POR_METRO * longo;
      return [largura, onde ?? AO_LONGO.map((k) => ({ x: x + olhar.x * k * longo, z: z + olhar.y * k * longo }))];
    },
    ator: atorDela,
    crescer,
    crescida: () => crescida,
    medidas: () => medidasDe(pronto(corpo, 'criatura').animal),
    nado: () => nadoDe(corpo?.porte ?? 1),
    correndo,
    correSobreAgua,
    sobTronco: () => !!corpo?.sobTronco(),
    subiu: () => !!corpo && (corpo.foraDoChao() || corpo._naPonte !== null),
    abrirCaminho(v: Vao): boolean {
      const dela = pronto(corpo, 'criatura'), { x, z } = jogo.chao.cena(dela.pos), { raioCorpo: raio, passaPorCima: passa } = dela.limitesContato();
      // No ar quem a leva é o pulo.
      if (dela.foraDoChao()) return naFaixa(v.faixa, x, z, raio);
      const m = medidasDe(dela.animal), ate = sairDeLado(v, { x, z, raio, passa, alto: m.alto_m * (dela.porte / m.porte), fundo: 0.9 * nadoDe(dela.porte) });
      if (!ate) return false;
      dela.desistir();
      dela.pos = jogo.chao.px(ate.x, ate.z);
      return naFaixa(v.faixa, ate.x, ate.z, raio);
    },
    testes: {
      trocarAnimal(): string {
        const dela = pronto(corpo, 'criatura');
        vestir(ANIMAIS[(ANIMAIS.indexOf(dela.animal) + 1) % ANIMAIS.length]);
        return medidasDe(dela.animal).nome;
      },
    },
  } satisfies Sistema & FaceDaCriatura & Record<string, unknown>;
}
