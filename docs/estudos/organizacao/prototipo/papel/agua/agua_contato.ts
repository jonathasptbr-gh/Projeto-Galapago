/** O ANIMAL NA ÁGUA: sustenta o corpo, o rastro da corrida, as patas, os respingos e a boia. */
import * as THREE from 'three';
import { PX_CELULA as PX } from '@/streaming_comum';
import { RespingosAguaView } from '@/agua_respingos_view';
import { adiarEpicentros, avancarRastroAgua, criarRastroAgua, tempoDoPasso, type EpicentroAgua } from '@/sim/agua_fluidez';
import type { ContatoRespingo } from '@/sim/agua_respingos';
import { corpoNaBoia, ondasDaBoia } from '@/sim/boia_rastro';
import { PROF_NADO } from '@/sim/agua';
import type { AguaDoCorpo } from '@/sim/mundo';
import type { FaceDoContato, Jogo, Quadro, Sistema } from './tipos';

const LAMINA_SUSTENTA = 0.1, RASTRO = { passo_s: 0.25, volume: 0.12, raio: 0.7 };
const OSSOS = ['FFL', 'FFR', 'FFBL', 'FFBR'];
const vazio = (): ContatoRespingo => ({ x: 0, y: 0, z: 0, nivel: null, leito: 0 });

export type ContatoDaAgua = Sistema & FaceDoContato & { sustenta(): void; corrida(q: Quadro): void; passo(q: Quadro): void };

export function criarContatoDaAgua(jogo: Pick<Jogo, 'cena3d' | 'janela' | 'cena' | 'corpo' | 'chao' | 'agua' | 'microfauna' | 'habilidades' | 'fatos'>): ContatoDaAgua {
  const respingos = new RespingosAguaView(jogo.cena3d);
  let corridaS = 0, historico = criarRastroAgua(), atraso = 0, pulso = false, atacava = false, tempoRastro = 0;
  let ossos: THREE.Object3D[] | null = null, peito: THREE.Object3D | undefined;
  let criatura: FaceDoContato['criatura'] = null, patas: number[] | undefined;
  let epicentros: EpicentroAgua[] = [], ponta: EpicentroAgua | null = null;
  const ponto = new THREE.Vector3(), xz = new Array<number>(8).fill(0), contatos = OSSOS.map(vazio), contatoCorpo = vazio();

  const aqui = (p: { x: number; y: number }): { x: number; z: number } => {
    const o = jogo.janela!.origem;
    return { x: o.x + p.x / PX, z: o.y + p.y / PX };
  };
  const aguaDoCorpo: AguaDoCorpo = {
    lamina(p) { const { x, z } = aqui(p); return jogo.chao.fundura(x, z) >= LAMINA_SUSTENTA ? jogo.chao.lamina(x, z) : null; },
    profNado: () => (jogo.corpo!.correSobreAgua() ? 0 : PROF_NADO * jogo.corpo!.eu.porte),
  };
  const doOsso = (o: THREE.Object3D): THREE.Vector3 =>
    (jogo.corpo!.ossosFrescos ? ponto.setFromMatrixPosition(o.matrixWorld) : o.getWorldPosition(ponto));
  const lerPatas = (): number[] | undefined => {
    const raiz = jogo.cena?.wolf.root;
    if (!raiz) return undefined;
    ossos ??= OSSOS.map((n) => raiz.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o);
    if (ossos.length !== 4) return undefined;
    for (let i = 0; i < 4; i++) {
      doOsso(ossos[i]);
      xz[i * 2] = ponto.x; xz[i * 2 + 1] = ponto.z;
      const c = contatos[i];
      c.x = ponto.x; c.y = ponto.y; c.z = ponto.z;
      jogo.agua.contato(c);
    }
    return xz;
  };

  return {
    nome: 'agua_contato',
    aquecer: 'os pontos do respingo já compilam com as malhas vazias do boot',
    preparar: 'nada dele é da janela',
    rebase: 'rastro, respingos e contatos estão em ponto de mundo',
    troca: 'idem; a `Mundo` nova só ganha a água no `sustenta` do quadro seguinte, como hoje',
    mudou: 'lê o chão a cada quadro',
    tela: 'só o tamanho do ponto, lido no desenho',
    gravar: 'o rastro não vai ao save',

    sustenta() { jogo.janela!.mundo.agua = aguaDoCorpo; },
    corrida(q) {
      if (q.pausa) return; // com `dt` 0 não bastava: zeraria `corridaS` parada
      const eu = jogo.corpo!.eu;
      if (!jogo.corpo!.correSobreAgua() || eu.noAr()) { corridaS = 0; return; }
      if (!jogo.habilidades.podeSeguir('agua', q.dt)) return;
      if ((corridaS += q.dt) < RASTRO.passo_s) return;
      corridaS = 0;
      const { x, z } = aqui(eu.pos);
      jogo.fatos.abalar('agua', x, z);
      if (jogo.chao.fundura(x, z) > 0.05) return;
      jogo.agua.deitar(jogo.janela!.mundo.celulaDe(eu.pos), RASTRO.volume, RASTRO.raio);
    },
    passo(q) {
      if (q.pausa) atraso += q.dt;
      tempoRastro = q.tempo - atraso;
      const { eu, sobra } = jogo.corpo!, { x, z } = aqui(eu.pos);
      pulso ||= ['pulo:on', 'pulo:off', 'pulo:auto'].some((e) => jogo.fatos.corpo.includes(e));
      if (!q.pausa) {
        const profundidade = eu.noAr() && !pulso ? 0 : jogo.chao.funduraDoCorpo(x, z);
        const [correnteX, correnteZ] = jogo.agua.corrente(x, z);
        historico = avancarRastroAgua(historico, { x, z, tempo: tempoDoPasso(tempoRastro, sobra), profundidade, correnteX, correnteZ,
          dirX: eu.olhar.x, dirZ: eu.olhar.y, acao: pulso || (!!eu.ataque && !atacava) });
        atacava = !!eu.ataque;
      }
      const r = historico.contato, pes = lerPatas();
      criatura = { x, z, ...r, dirX: eu.olhar.x, dirZ: eu.olhar.y };
      patas = r.aneis > 0 ? pes : undefined;
      peito ??= jogo.cena?.wolf.root.getObjectByName('Torso3');
      if (peito) {
        doOsso(peito);
        contatoCorpo.x = ponto.x; contatoCorpo.z = ponto.z; contatoCorpo.y = ponto.y - 0.14;
        jogo.agua.contato(contatoCorpo);
      }
      if (!q.pausa) respingos.simulacao.atualizar({ tempo: tempoRastro, x, z, andando: eu.emDeslocamento() && !eu.ataque,
        noAr: eu.noAr(), dirX: eu.olhar.x, dirZ: eu.olhar.y, contatos: pes ? contatos : [], corpo: peito ? contatoCorpo : undefined });
      if (!q.pausa) pulso = false;
      epicentros = adiarEpicentros(historico.epicentros, atraso).concat(jogo.microfauna?.ondas(q.tempo) ?? []);
      ponta = historico.ponta ? adiarEpicentros([historico.ponta], atraso)[0] : null;
      // FURO: escreve no uniform da GRAMA. Falta `grama.boia(…)`; o guardião DONO não vê (a raiz é `jogo`).
      const u = jogo.cena?.grama?.uniforms;
      if (u) {
        const boia = { dados: u.uBoiaOndas.value as Float32Array, caixa: u.uBoiaCaixa.value as Float32Array, toques: u.uBoiaToques.value as Float32Array };
        ondasDaBoia(epicentros, q.tempo, boia);
        corpoNaBoia(boia, x, z, !eu.noAr(), q.sim);
      }
    },

    get criatura() { return criatura; },
    get patas() { return patas; },
    get nivelDoCorpo() { return contatoCorpo.nivel; },
    get epicentros() { return epicentros; },
    get ponta() { return ponta; },
    get tempoRastro() { return tempoRastro; },
    respingos,
  };
}
