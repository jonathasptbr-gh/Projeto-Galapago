/**
 * O VENTO: o campo (brisa, rajada e vento forte, `sim/vento`), o sopro do bote e as batidas nas árvores, e o que disso chega
 * ao desenho (`vento_view`, `vento_arvores_view`). A névoa, a poeira e as folhas no ar leem o que o `passo` devolve.
 */
import ventoJson from '../../../dados/vento.json';
import { ONDAS_FORTE_JOGO, SOPROS_BAIXOS_JOGO } from '../flora_vento';
import { OTIM } from '../otim';
import { SEM_VENTO, type VentoMicro } from '../sim/abalo';
import { UNIFORME_RAJADAS_ARVORE } from '../sim/dobra_arvore';
import {
  UNIFORME_BATIDA, baterArvore, dadosDaBatida, dadosDoSopro, passoDasBatidas, passoDoSoproDoBote, soproDoBote, soproEm,
  type Batida, type SoproDoBote,
} from '../sim/sopro';
import type { Vec2 } from '../sim/vec';
import { Vento } from '../sim/vento';
import type { VentoDoQuadro } from '../sim/vento_visivel';
import { PX_CELULA as PX } from '../streaming_comum';
import { RAJADA_TESTE, SOPRO_PULO_TESTE } from '../testes_versao';
import { passoCampoArvores } from '../vento_arvores_view';
import { mandarCampo, mandarRumo, uniformesDoVento } from '../vento_view';
import type { FaceDoVento, FatosDoCorpo, Jogo, Ponto, Quadro, Sistema } from './tipos';

/**
 * O vento do bote: a força é 2× a de um vendaval (a ventania multiplica por 2 a rajada de 0,55). `fontes`, `anel`, `raio` e
 * `duracao` são os empurrões em volta dela, que só o campo da CPU tem: o fogo os sente, e o rumo de quem voa, de leve; a tela mostra o sopro.
 */
const PULO = { fontes: 6, anel: 1.2, forca: 2.2, raio: 2.6, duracao: 1.6 } as const;

export function criarVento(jogo: Pick<Jogo, 'janela' | 'cena' | 'chao' | 'criatura' | 'clima' | 'habilidades' | 'fauna'>) {
  const campo = new Vento(ventoJson);
  /** O sopro que a tela mostra. Um só: o pulo seguinte toma o lugar dele, e quem ainda balança guarda o antigo. */
  let sopro: SoproDoBote | null = null;
  /** As árvores em que ela esbarrou: só elas balançam, sem sopro. */
  const batidas: Batida[] = [];

  const aqui = (): Vec2 => jogo.chao.local(jogo.criatura.corpo.pos);
  const soprar = (de: Vec2, ate: Vec2): void => { sopro = soproDoBote(jogo.janela.origem, de, ate, PX, PULO.forca); };

  // Quem voa: a rajada no ponto, no rumo do vento onde ela está, mais o sopro.
  const doSopro = new Float32Array(8), leva = { x: 0, z: 0 }, onde = { x: 0, y: 0 };
  let rumo: Vec2 = { x: 1, y: 0 };
  const levar: VentoMicro = (x, z) => {
    onde.x = x;
    onde.y = z;
    const r = campo.rajada(onde), s = doSopro[5] > 0 ? soproEm(doSopro, x, z) : SEM_VENTO;
    leva.x = rumo.x * r + s.x;
    leva.z = rumo.y * r + s.z;
    return leva;
  };

  return {
    // Tudo em metros de mundo, e cada `passo` lê onde ela está.
    mudou: { janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta' },

    /** O bote solta o vento, com a habilidade ligada: a linha dele (m), que derruba frutos, ou `null`. */
    bote({ corpo, eventos }: FatosDoCorpo): { readonly de: Ponto; readonly ate: Ponto } | null {
      if (!eventos.includes('bote:on') || !jogo.habilidades.vento) return null;
      soprar(corpo._boteDe, corpo._boteAte);
      const c = aqui();
      jogo.fauna.abalar('vento', c.x, c.y);
      for (let k = 0; k < PULO.fontes; k++) {
        const a = (k / PULO.fontes) * Math.PI * 2, dir = { x: Math.cos(a), y: Math.sin(a) };
        campo.adicionarFonte({ x: c.x + dir.x * PULO.anel, y: c.y + dir.y * PULO.anel }, dir, PULO.forca, PULO.raio, PULO.duracao);
      }
      return { de: jogo.chao.cena(corpo._boteDe), ate: jogo.chao.cena(corpo._boteAte) };
    },

    /** Devolve o ar deste quadro, com o rumo ainda do anterior. */
    passo({ dt }: Quadro): VentoDoQuadro {
      const p = aqui(), clima = jogo.clima.agora?.vento ?? 1, { wind, grama } = jogo.cena, para = uniformesDoVento(grama);
      campo.avancar(dt);
      campo.ambiente = clima;
      // A próxima rajada nasce atrás dela, não da origem do mundo.
      campo.centro = p;
      campo.semente = jogo.janela.mapa.semente;
      const u = campo.uniformizar(p), escalaRajada = 1.2 * (0.7 + 0.5 * clima);
      mandarCampo(para, campo, u, p, escalaRajada);
      sopro = passoDoSoproDoBote(sopro, dt, para.uSopro.value);
      SOPROS_BAIXOS_JOGO.passo(para.uSopro.value, dt);
      const ar: VentoDoQuadro = { bandas: para.uRajadas.value, base: u.forca, dirX: wind.dir.value.x, dirZ: wind.dir.value.y, sopro: para.uSopro.value };
      passoDasBatidas(batidas, dt);
      dadosDaBatida(UNIFORME_BATIDA.value, batidas);
      mandarRumo(wind, u, u.frente_total * escalaRajada, dt);
      const dir = wind.dir.value;
      ONDAS_FORTE_JOGO.passo(u.tempo, dir, p.x, p.y);
      if (OTIM.campoVentoArvores) {
        passoCampoArvores(dt, {
          fundo: u.forca, dir: { x: dir.x, z: dir.y }, tempo: u.tempo, ondas: ONDAS_FORTE_JOGO, rajadas: UNIFORME_RAJADAS_ARVORE.value,
          brisas: para.uBrisas.value, sopro: para.uSopro.value, batida: UNIFORME_BATIDA.value, centro: { x: p.x, z: p.y },
        });
      }
      return ar;
    },

    em: (x: number, z: number) => campo.vetor({ x, y: z }),
    quemVoa(): VentoMicro {
      if (sopro) dadosDoSopro(doSopro, sopro.a, sopro.b, sopro.idade, sopro.forca);
      else doSopro.fill(0);
      rumo = campo.direcao(aqui());
      return levar;
    },
    sopro: () => sopro,
    bater: (de: Ponto, arvore: Ponto) => void baterArvore(batidas, de, arvore),

    testes: {
      rajada(): void {
        const p = aqui(), d = campo.uniformizar(p).direcao, { atras, forca, entrada } = RAJADA_TESTE;
        campo.criarFrente({ x: p.x - d.x * atras, y: p.y - d.y * atras }, forca, entrada);
      },
      sopro(): void {
        const { pos, olhar } = jogo.criatura.corpo, d = SOPRO_PULO_TESTE.avanco * PX;
        soprar(pos, { x: pos.x + olhar.x * d, y: pos.y + olhar.y * d });
      },
    },
  } satisfies Sistema & FaceDoVento & Record<string, unknown>;
}
