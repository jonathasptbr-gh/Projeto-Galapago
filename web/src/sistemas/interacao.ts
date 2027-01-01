/**
 * A INTERAÇÃO: segurar é o mundo. O que ela tem ao alcance, o ícone do que segurar faz agora, o alvo aceso e a bocada que se
 * repete enquanto se segura. A regra é de `sim/interagir`; o dedo e a tecla pedem aqui, a cada quadro enquanto seguram, e
 * daqui sai o pedido aos comandos.
 */
import * as THREE from 'three';
import { acenderFruto, comerFruto, comidaAoAlcance, type Comivel } from '../frutos_view';
import { IconeView } from '../interacao_view';
import type { QuemSegura } from '../sim/caminho';
import { DEDO_NO_ITEM_PX, INTERAGIR, atenta, escolher, mesmoFruto, type Alcance, type Fazer } from '../sim/interagir';
import type { Vec2 } from '../sim/vec';
import type { FaceDaInteracao, FatosDoCorpo, Jogo, Quadro, Sistema } from './tipos';

/** De quanto em quanto (s) se procura o que ela alcança. */
const PROCURA_S = 0.1;
/** Ladeira acima a boca recua com o corpo: a altura se conta também do chão a isto (m) da coisa, do lado dela. Medido no modelo (`comer_perto.test.ts`). */
export const LADEIRA_M = 1.1;
/** O ícone fica isto (m) acima da coisa. */
const ACIMA_M = 0.45;

/** Uma coisa com que se interage: onde está (m, cena) e a que distância dela, na horizontal. */
interface Coisa { onde: { x: number; y: number; z: number }; d: number }
/** Quem sabe de um tipo de coisa. */
interface Fonte {
  perto(x: number, y: number, z: number, ate: Alcance): Coisa[];
  mesma(a: Coisa, b: Coisa): boolean;
  /** Segurou até o fim. */
  feita(c: Coisa): void;
  /** Só um alvo aceso por vez; `null`, nenhum. */
  acender(c: Coisa | null): void;
}
const FONTES: Readonly<Record<Fazer, Fonte>> = {
  comer: { perto: comidaAoAlcance, mesma: (a: Comivel, b: Comivel) => mesmoFruto(a, b), feita: comerFruto, acender: acenderFruto } as Fonte,
};
const FAZERES: readonly Fazer[] = Object.keys(FONTES) as Fazer[];
interface Item { oque: Fazer; coisa: Coisa; d: number }
const mesmo = (a: Item | null) => (b: Item): boolean => a?.oque === b.oque && FONTES[b.oque].mesma(a.coisa, b.coisa);

export function criarInteracao(jogo: Pick<Jogo, 'chao' | 'camera' | 'criatura' | 'caminho'>) {
  const icone = new IconeView();
  const tela = { largura: 0, altura: 0 };
  const naTela = new THREE.Vector3();
  let alvo: Item | null = null;
  /** O que está aceso no desenho. */
  let aceso: Item | null = null;
  /** O que ela faz agora. */
  let emCurso: Item | null = null;
  /** O que o dedo escolheu ao descer, até ele sair: vale assim que ela o alcança. */
  let escolhido: Item | null = null;
  /** Ele desceu em cima do escolhido, e o caminho dela leva até lá: ela não para por outro. */
  let mirou = false;
  const seguram = new Set<QuemSegura>();
  /** Quem segurava quando ela fez o que não se repete: só soltando e segurando de novo. */
  const fizeram = new Set<QuemSegura>();
  /** Quanto falta (s) para procurar de novo. */
  let espera = 0;

  /** Onde a coisa aparece, `acima` m acima dela, em px de CSS. */
  function projetar({ coisa: { onde } }: Item, acima = 0): Vec2 {
    naTela.set(onde.x, onde.y + acima, onde.z).project(jogo.camera.rig.camera);
    return { x: ((naTela.x + 1) / 2) * tela.largura, y: ((1 - naTela.y) / 2) * tela.altura };
  }
  /** Com o dedo parado no fim do traço, também. */
  const pode = (): boolean => !jogo.caminho.gesto()?.planejando() && atenta(jogo.criatura.corpo);
  /** Os que ela alcança, ou, com `ate`, os que estão até essa distância (m). */
  function aoAlcance(ate?: number): Item[] {
    const { x, z } = jogo.chao.cena(jogo.criatura.corpo.pos), y = jogo.chao.doCorpo(x, z, jogo.criatura.nado());
    return FAZERES.flatMap((oque) => {
      const ela = INTERAGIR.fazer[oque];
      return FONTES[oque].perto(x, y, z, { ...ela, alcance_m: ate ?? ela.alcance_m }).map((coisa) => ({ oque, coisa, d: coisa.d }));
    });
  }
  /** O caminho em curso acaba ao alcance dele? */
  function levaAte({ oque, coisa: { onde } }: Item): boolean {
    const fim = jogo.criatura.corpo.rota.at(-1), em = fim && jogo.chao.cena(fim);
    return !!em && Math.hypot(onde.x - em.x, onde.z - em.z) <= INTERAGIR.fazer[oque].alcance_m + INTERAGIR.folga_m;
  }
  /** A boca chega mesmo lá: nada no caminho, e a altura serve também no chão dele e no de onde ela vem (na ladeira ela se inclina). */
  function chega({ oque, coisa: { onde } }: Item): boolean {
    const { alto_m, baixo_m } = INTERAGIR.fazer[oque], { x, z } = jogo.chao.cena(jogo.criatura.corpo.pos), nado = jogo.criatura.nado();
    const antes = LADEIRA_M / Math.max(Math.hypot(x - onde.x, z - onde.z), 0.01);
    const sobe = onde.y - jogo.chao.doCorpo(onde.x, onde.z, nado), deTras = onde.y - jogo.chao.doCorpo(onde.x + (x - onde.x) * antes, onde.z + (z - onde.z) * antes, nado);
    return Math.max(sobe, deTras) <= alto_m && sobe >= -baixo_m && jogo.criatura.comandos.alcanca(oque, jogo.chao.px(onde.x, onde.z));
  }
  function procurar(): void {
    espera = PROCURA_S;
    const antes = alvo;
    alvo = null;
    if (!pode()) return;
    if (escolhido) alvo = aoAlcance(INTERAGIR.fazer[escolhido.oque].alcance_m + INTERAGIR.folga_m).find((i) => mesmo(escolhido)(i) && chega(i)) ?? null;
    if (!alvo && mirou && jogo.criatura.corpo.emRota()) return;
    alvo ??= escolher(aoAlcance().filter(chega), mesmo(antes), INTERAGIR.troca_m);
  }
  function comecar(): boolean {
    if (!alvo) return false;
    const { onde } = alvo.coisa;
    if (!jogo.criatura.comandos.interagir(alvo.oque, { ...jogo.chao.px(onde.x, onde.z), alto: onde.y }).startsWith('ok')) return false;
    emCurso = alvo;
    return true;
  }

  return {
    mudou: { janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'relê a cada uso', queimada: 'relê a cada uso', copas: 'não o afeta', lajes: 'relê a cada uso' },
    tela({ largura, altura }) {
      tela.largura = largura;
      tela.altura = altura;
    },

    passo({ real }: Quadro, { corpo, eventos }: FatosDoCorpo): void {
      espera -= real;
      if (emCurso && !corpo.fazendo()) {
        const { oque, coisa } = emCurso;
        // Acabou, ou foi interrompida.
        emCurso = null;
        espera = 0;
        if (eventos.includes(`fez:${oque}`)) {
          FONTES[oque].feita(coisa);
          if (!INTERAGIR.fazer[oque].repete) for (const quem of seguram) fizeram.add(quem);
        }
      }
      // Com algo em curso, o alvo é o dela.
      if (!emCurso && espera <= 0) procurar();
      if (alvo === aceso) return;
      aceso = alvo;
      for (const oque of FAZERES) FONTES[oque].acender(aceso?.oque === oque ? aceso.coisa : null);
    },
    /** Depois da câmera: o ícone vai aonde o alvo aparece. */
    icone(): void {
      if (alvo) icone.mostrar(alvo.oque, projetar(alvo, ACIMA_M), jogo.criatura.corpo.fazendo()?.quanto ?? 0);
      else icone.esconder();
    },

    baixou(dedo: Vec2): void {
      // Fora de um item, vale o que o ícone já mostrava: ela segue andando enquanto o dedo decide.
      escolhido = alvo;
      mirou = false;
      let perto = DEDO_NO_ITEM_PX;
      for (const i of aoAlcance(INTERAGIR.mira_m)) {
        const p = projetar(i), d = Math.hypot(p.x - dedo.x, p.y - dedo.y);
        // `z` acima de 1: atrás da câmera
        if (d > perto || naTela.z > 1) continue;
        perto = d;
        escolhido = i;
        mirou = levaAte(i);
      }
      if (!emCurso) procurar();
    },
    segurar(quem: QuemSegura): boolean {
      const jaPedia = seguram.has(quem);
      seguram.add(quem);
      if (emCurso || fizeram.has(quem)) return true;
      // Quem já segurava sem ter o quê espera a procura do quadro. Com as teclas a levando, começar só daria um tranco.
      if ((jaPedia && !alvo) || jogo.criatura.corpo.dirigindo()) return false;
      procurar();
      return comecar();
    },
    soltar(quem: QuemSegura): void {
      if (quem === 'dedo') {
        escolhido = null;
        mirou = false;
      }
      fizeram.delete(quem);
      seguram.delete(quem);
      if (seguram.size) return;
      if (emCurso) jogo.criatura.comandos.desistir();
      emCurso = null;
    },
    oferta: (): Fazer | null => alvo?.oque ?? null,
  } satisfies Sistema & FaceDaInteracao & Record<string, unknown>;
}
