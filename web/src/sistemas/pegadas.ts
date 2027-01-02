/** AS PEGADAS: a pata que pousa na lama deixa a marca, que some no tempo do jogo e mais depressa na chuva. */
import { aoVoltarContexto } from '../contexto_gl';
import { andarModelo, trajetoReto } from '../patas_lobo';
import { lamaNoPonto } from '../pegadas_lama';
import { criarPegadasView, type PegadasView } from '../pegadas_view';
import { MARCHA_LOBO_GALOPE, MARCHA_LOBO_PASSO, Passada, Pegadas, type PataNoChao } from '../sim/pegadas';
import { PX_CELULA as PX } from '../streaming_comum';
import type { FaceDasPegadas, Jogo, Quadro, Sistema, VistaDela } from './tipos';

/** O quadro do trecho ensaiado (s), e o passo (m) de quem anda sem esqueleto. */
const QUADRO_DO_ENSAIO = 1 / 60;
const PASSO_DO_ENSAIO = 0.05;

export function criarPegadas(jogo: Pick<Jogo, 'pipeline' | 'janela' | 'cena' | 'chao' | 'criatura' | 'clima'>) {
  const marcas = new Pegadas();
  let desenho: PegadasView | null = null;
  aoVoltarContexto(jogo.pipeline.renderer, () => desenho?.repintar());

  /** A lama do ponto decide se marca; `true` se marcou. */
  const pisar = (pata: PataNoChao): boolean =>
    marcas.marcar(pata, lamaNoPonto(jogo.janela.superficie, jogo.cena.conteudoAtual?.chunks, pata.x, pata.z, jogo.janela.mapa));

  return {
    // As marcas feitas ficam em metros de mundo e não mudam; a lama se lê a cada pouso, na janela e na malha de agora.
    mudou: { janela: 'relê a cada uso', salto: 'relê a cada uso', relevo: 'relê a cada uso', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta' },
    aquecer(): void {
      if (desenho) return;
      desenho = criarPegadasView();
      desenho.aquecer(jogo.pipeline.renderer);
    },
    passo({ dt, calendario }: Quadro, { corpo, pousos }: VistaDela): void {
      // O buraco do casco já é a marca do pesado.
      if (!jogo.criatura.medidas().casco) for (const pata of pousos) pisar(pata);
      marcas.passo(calendario, jogo.clima.chuva);
      const { x, z } = jogo.chao.cena(corpo.pos);
      desenho?.atualizar(jogo.pipeline.renderer, marcas.lista, marcas.versao, x, z, dt);
    },
    ensaiar(x0: number, z0: number, x1: number, z1: number, galope: boolean): number {
      const { corpo } = jogo.criatura, { wolf } = jogo.cena;
      let marcou = 0;
      const contar = (pata: PataNoChao): void => { if (pisar(pata)) marcou++; };
      if (wolf.patas) {
        const vel = (galope ? corpo.velocidade : corpo.velocidadeCaminhada) / PX;
        andarModelo(wolf, trajetoReto(x0, z0, x1, z1, galope ? 'Gallop' : 'Walk', vel, QUADRO_DO_ENSAIO), QUADRO_DO_ENSAIO, undefined, contar);
        return marcou;
      }
      const passada = new Passada(), rumo = Math.atan2(z1 - z0, x1 - x0);
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / PASSO_DO_ENSAIO));
      for (let i = 0; i <= n; i++) passada.avancar(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, rumo, galope ? MARCHA_LOBO_GALOPE : MARCHA_LOBO_PASSO).forEach(contar);
      return marcou;
    },
  } satisfies Sistema & FaceDasPegadas & Record<string, unknown>;
}
