/**
 * O VENTO: o campo (brisa, rajada e vento forte, `sim/vento`), os ventos locais (`sim/vento_local`) e as batidas nas árvores,
 * e o que disso chega ao desenho (`vento_view`, `vento_arvores_view`). O que ele leva (`no_ar`) lê o que o `passo` devolve.
 */
import ventoJson from '../../../dados/vento.json';
import { ONDAS_FORTE_JOGO, SOPROS_BAIXOS_JOGO } from '../flora_vento';
import { OTIM } from '../otim';
import type { VentoMicro } from '../sim/abalo';
import { UNIFORME_RAJADAS_ARVORE } from '../sim/dobra_arvore';
import { golpesDe } from '../sim/golpes';
import { BATIDA_FORCA, UNIFORME_BATIDA, baterArvore, dadosDaBatida, passoDasBatidas, type Batida } from '../sim/sopro';
import type { Vec2 } from '../sim/vec';
import { Vento } from '../sim/vento';
import type { VentoDoQuadro } from '../sim/vento_visivel';
import { PX_CELULA as PX } from '../streaming_comum';
import { RAJADA_TESTE, SOPRO_PULO_TESTE } from '../testes_versao';
import { passoCampoArvores } from '../vento_arvores_view';
import { mandarCampo, mandarRumo, uniformesDoVento } from '../vento_view';
import type { FaceDoVento, FatosDoCorpo, Jogo, Ponto, Quadro, Sistema } from './tipos';

export function criarVento(jogo: Pick<Jogo, 'janela' | 'cena' | 'chao' | 'criatura' | 'elemento' | 'clima' | 'fauna'>) {
  const campo = new Vento(ventoJson);
  /** As árvores em que ela esbarrou: só elas balançam, sem sopro. */
  const batidas: Batida[] = [];

  const aqui = (): Vec2 => jogo.chao.local(jogo.criatura.corpo.pos);
  const soltarAnel = (de: Vec2, ate: Vec2): void => campo.local.soltarAnel(jogo.chao.local(de), jogo.chao.local(ate));

  return {
    // Tudo em metros de mundo, e cada `passo` lê onde ela está.
    mudou: { janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta' },

    /** O bote solta o vento: a linha dele (m), que derruba frutos, ou `null`. Sem o elemento não há vento, e é o tranco do pouso de quem derruba no bote que os derruba. */
    bote({ corpo, eventos }: FatosDoCorpo): { readonly de: Ponto; readonly ate: Ponto } | null {
      if (!jogo.elemento.ativo()) {
        if (!eventos.includes('bote:pouso') || !golpesDe(corpo.animal).bote) return null;
        const ali = jogo.chao.cena(corpo.pos);
        return { de: ali, ate: ali };
      }
      // O bicho só o sente no pouso: na saída, ele espantaria quem o bote vai derrubar.
      if (eventos.includes('bote:pouso')) {
        const c = aqui();
        jogo.fauna.abalar('vento', c.x, c.y);
      }
      if (!eventos.includes('bote:on')) return null;
      soltarAnel(corpo._boteDe, corpo._boteAte);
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
      para.uSopro.value.set(campo.local.dados);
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
      const rumo = campo.direcao(aqui()), onde = { x: 0, y: 0 };
      return (x, z) => {
        onde.x = x;
        onde.y = z;
        return campo.noQueVoa(onde, rumo);
      };
    },
    sopro: () => campo.local.anel,
    bater: (de: Ponto, arvore: Ponto, vezes = 1) => void baterArvore(batidas, de, arvore, BATIDA_FORCA * vezes),

    testes: {
      rajada(): void {
        const p = aqui(), d = campo.uniformizar(p).direcao, { atras, forca, entrada } = RAJADA_TESTE;
        campo.criarFrente({ x: p.x - d.x * atras, y: p.y - d.y * atras }, forca, entrada);
      },
      sopro(): void {
        const { pos, olhar } = jogo.criatura.corpo, d = SOPRO_PULO_TESTE.avanco * PX;
        soltarAnel(pos, { x: pos.x + olhar.x * d, y: pos.y + olhar.y * d });
      },
    },
  } satisfies Sistema & FaceDoVento & Record<string, unknown>;
}
