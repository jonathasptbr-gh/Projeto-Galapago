/** O ANIMAL NA ÁGUA na v2: a corrida que molha, o rastro, as patas e os respingos. */
import * as THREE from 'three';
import { RespingosAguaView } from '@web/agua_respingos_view';
import { avancarRastroAgua, criarRastroAgua, tempoDoPasso, type EpicentroAgua } from '@web/sim/agua_fluidez';
import type { ContatoRespingo } from '@web/sim/agua_respingos';
import type { FatosDoCorpo, Jogo, Mutavel, Quadro, Sistema } from '../tipos';

const RASTRO = { passo_s: 0.25, volume: 0.12, raio: 0.7 } as const;
const OSSOS = ['FFL', 'FFR', 'FFBL', 'FFBR'] as const;
const TOCAM = ['pulo:on', 'pulo:off', 'pulo:auto'] as const;
const vazio = (): ContatoRespingo => ({ x: 0, y: 0, z: 0, nivel: null, leito: 0 });

/** O que `passo` entrega ao desenho da água e à grama: por argumento, então a ordem errada não compila. Um objeto só, reescrito. */
export interface Rastro {
  readonly criatura: { x: number; z: number; aneis: number; esteira: number; dirX: number; dirZ: number };
  readonly patas: number[] | undefined;
  readonly nivelDoCorpo: number | null;
  readonly epicentros: readonly EpicentroAgua[];
  readonly ponta: EpicentroAgua | null;
}

export function criarContatoDaAgua(jogo: Pick<Jogo, 'palco' | 'pipeline' | 'cena' | 'ceu' | 'corpo' | 'chao' | 'agua' | 'fauna' | 'sobrevivencia'>) {
  const respingos = new RespingosAguaView(jogo.palco); // `palco` é da casca: já existe
  const s = { corridaS: 0, atacava: false, historico: criarRastroAgua() };
  const modelo = { ossos: null as THREE.Object3D[] | null, peito: undefined as THREE.Object3D | undefined };
  const ponto = new THREE.Vector3(), xz = new Array<number>(8).fill(0), contatos = OSSOS.map(vazio), contatoCorpo = vazio();
  const rastro: Mutavel<Rastro> = {
    criatura: { x: 0, z: 0, aneis: 0, esteira: 0, dirX: 0, dirZ: 0 }, patas: undefined, nivelDoCorpo: null, epicentros: [], ponta: null,
  };

  const doOsso = (o: THREE.Object3D): THREE.Vector3 =>
    (jogo.corpo.ossosFrescos ? ponto.setFromMatrixPosition(o.matrixWorld) : o.getWorldPosition(ponto));
  function lerPatas(): number[] | undefined {
    const raiz = jogo.cena.wolf.root;
    const ossos = (modelo.ossos ??= OSSOS.map((n) => raiz.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o));
    if (ossos.length !== 4) return undefined;
    for (let i = 0; i < 4; i++) {
      doOsso(ossos[i]);
      xz[i * 2] = ponto.x; xz[i * 2 + 1] = ponto.z;
      const c = contatos[i];
      c.x = ponto.x; c.y = ponto.y; c.z = ponto.z;
      jogo.agua.contato(c);
    }
    return xz;
  }

  return {
    mudou: {
      // Guarda pontos do mundo (rastro, respingos), em metros e por segundos: a troca não os envelhece.
      janela: 'não o afeta',
      salto: 'não o afeta', // a própria conta corta a linha quando o ponto pula (`avancarRastroAgua`, `RespingosAgua`)
      relevo: 'relê a cada uso',
      queimada: 'não o afeta',
      copas: 'não o afeta',
      lajes: 'não o afeta',
    },

    // --- momentos, na ordem do quadro ---
    /** Antes de `agua.passo`, que atende o pedido no mesmo quadro. O abalo só chega aos bichos no quadro seguinte. */
    corrida(q: Quadro): void {
      const eu = jogo.corpo.eu;
      if (!jogo.corpo.correSobreAgua() || eu.noAr()) { s.corridaS = 0; return; }
      if (!jogo.sobrevivencia.habilidadeContinua(q.dt)) return;
      if ((s.corridaS += q.dt) < RASTRO.passo_s) return;
      s.corridaS = 0;
      const p = jogo.chao.local(eu.pos);
      jogo.fauna.abalar('agua', p.x, p.y);
      if (jogo.chao.fundura(p.x, p.y) <= 0.05) jogo.agua.deitar(p.x, p.y, RASTRO.volume, RASTRO.raio);
    },
    passo(q: Quadro, fatos: FatosDoCorpo): Rastro {
      const { eu, sobra } = jogo.corpo, { x, y: z } = jogo.chao.local(eu.pos);
      const pulso = TOCAM.some((e) => fatos.eventos.includes(e));
      const profundidade = eu.noAr() && !pulso ? 0 : jogo.chao.funduraDela(x, z);
      const [correnteX, correnteZ] = jogo.agua.corrente(x, z);
      const h = (s.historico = avancarRastroAgua(s.historico, { x, z, tempo: tempoDoPasso(q.tempo, sobra), profundidade, correnteX, correnteZ,
        dirX: eu.olhar.x, dirZ: eu.olhar.y, acao: pulso || (!!eu.ataque && !s.atacava) }));
      s.atacava = !!eu.ataque;
      const pes = lerPatas(), peito = (modelo.peito ??= jogo.cena.wolf.root.getObjectByName('Torso3'));
      if (peito) {
        doOsso(peito);
        contatoCorpo.x = ponto.x; contatoCorpo.z = ponto.z; contatoCorpo.y = ponto.y - 0.14;
        jogo.agua.contato(contatoCorpo);
      }
      respingos.simulacao.atualizar({ tempo: q.tempo, x, z, andando: eu.emDeslocamento() && !eu.ataque,
        noAr: eu.noAr(), dirX: eu.olhar.x, dirZ: eu.olhar.y, contatos: pes ? contatos : [], corpo: peito ? contatoCorpo : undefined });
      rastro.criatura = { x, z, ...h.contato, dirX: eu.olhar.x, dirZ: eu.olhar.y };
      rastro.patas = h.contato.aneis > 0 ? pes : undefined;
      rastro.nivelDoCorpo = contatoCorpo.nivel;
      rastro.epicentros = h.epicentros.concat(jogo.fauna.ondas(q.tempo));
      rastro.ponta = h.ponta ?? null;
      return rastro;
    },
    /** Era a vista da água quem os desenhava: os respingos são daqui. */
    desenho(q: Quadro): void {
      respingos.atualizar(q.tempo, jogo.pipeline.getSize().h, jogo.ceu.luzGotas);
    },
  } satisfies Sistema & Record<string, unknown>;
}
