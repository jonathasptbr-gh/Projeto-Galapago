/** A SILHUETA (MA4): a criatura por cima do relevo e da pedra alta que a tapam. O desenho é de `silhueta_lobo.ts`. */
import { colisoresDe } from '../sim/contato';
import { linhaDaVista } from '../sim/camera_proxima';
import { pedrasAltasDa, type FormasDaMontanha, type PedraAlta } from '../sim/mapa/formacoes_montanha';
import type { Vec2 } from '../sim/vec';
import { criarSilhueta as desenharNoLobo, type SilhuetaDoLobo } from '../silhueta_lobo';
import { PX_CELULA as PX } from '../streaming_comum';
import type { FaceDaSilhueta, Jogo, Quadro, Sistema, VistaDela } from './tipos';

/** Quanto (u) em volta dela se procura pedra que a tape, e a altura (u) a partir da qual tapa. */
const PEDRA_PERTO = 8;
const PEDRA_ALTA = 0.8;

export function criarSilhueta(jogo: Pick<Jogo, 'janela' | 'chao' | 'criatura' | 'camera'>) {
  /** Uma por desenho de animal. */
  const desenhos = new WeakMap<object, SilhuetaDoLobo>();
  /** As alturas são as da primeira leitura na janela: o selo do relevo não as refaz. */
  let daMontanha: { de: FormasDaMontanha; pedras: PedraAlta[] } | null = null;

  /** As pedras altas perto do corpo (px locais): os matacões, que já são colisores, e as formações. */
  function pedrasPerto(pos: Vec2): PedraAlta[] {
    const { mapa: m, mundo, origem } = jogo.janela, { chao } = jogo.chao.raio, out: PedraAlta[] = [];
    for (const c of colisoresDe(mundo).perto(pos, pos, PEDRA_PERTO * PX)) {
      if (c.tipo !== 'pedra' || c.altura < PEDRA_ALTA) continue;
      const x = (c.a.x + c.b.x) / 2 / PX + origem.x, z = (c.a.y + c.b.y) / 2 / PX + origem.y, de = chao(x, z);
      out.push({ x, z, raio: c.raio / PX, de, ate: de + c.altura });
    }
    if (!m.montanha) return out;
    if (daMontanha?.de !== m.montanha) {
      // Só as que a janela tem: o chão das outras teria de ser feito aqui, a frio, e travava a chegada por segundos.
      daMontanha = { de: m.montanha, pedras: m.montanha.formacoes.filter((f) => jogo.chao.dentro(f.x, f.z)).flatMap((f) => pedrasAltasDa(f, chao)) };
    }
    return out.concat(daMontanha.pedras);
  }
  function nascida(): SilhuetaDoLobo {
    const { root } = jogo.criatura.ator();
    let s = desenhos.get(root);
    if (!s) desenhos.set(root, (s = desenharNoLobo(root, jogo.criatura.medidas().porte)));
    return s;
  }

  return {
    mudou: { janela: 'relê a cada uso', salto: 'não o afeta', relevo: 'relê a cada uso', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta' },
    aquecer: () => void nascida(),
    /** Depois da câmera: é a linha dela, já no lugar, que o relevo tapa. */
    passo({ real }: Quadro, { x, z, chao, acima, meio }: VistaDela): void {
      const { rig } = jogo.camera, { corpo } = jogo.criatura, v = rig.vistaProxima();
      const linha = v ? linhaDaVista({ x, y: meio, z }, rig.focus, v) : { yaw: rig.yaw, pitch: rig.pitch + rig.ajustePitch };
      const ate = v ? Math.hypot(rig.camera.position.x - x, rig.camera.position.z - z) : Infinity;
      nascida().atualizar(jogo.chao.raio.chao, pedrasPerto(corpo.pos), x, chao + acima, z, corpo.olhar, linha.yaw, linha.pitch, corpo.porte, real, ate);
    },
    /** 0 a 1. */
    acesa: () => nascida().acesa,
  } satisfies Sistema & FaceDaSilhueta & Record<string, unknown>;
}
