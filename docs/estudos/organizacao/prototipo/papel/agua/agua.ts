/** A GRADE VIVA: a água da janela, o passo dela e as perguntas sobre ela. Sem three. */
import aguaJson from '@dados/agua.json';
import { alturaDoLeito, aguaSobreSelo, campoAguaDaJanela } from '@/mundo_chunks';
import { bocasDaChave, bocasDaTabela, chaveBocas, type BocasJanela } from '@/sim/mapa/bocas_janela';
import { pesoAguaEditavel, trechoSolto } from '@/sim/mapa/edicao_relevo';
import { fluxoVisual, type BocaPluma } from '@/sim/agua_fluidez';
import { fluxoVisualGrade } from '@/sim/agua_poca';
import { nivelContatoRespingo, type ContatoRespingo } from '@/sim/agua_respingos';
import { aguaFixaEm, tetoAguaFixaEm } from '@/sim/mapa/relevo';
import { FOLGA_LAMINA } from '@/sim/relevo';
import { chover } from '@/sim/chuva_agua';
import type { MapaGerado } from '@/sim/mapa/janela';
import type { FaceDaAgua, Jogo, Quadro, Sistema } from './tipos';

const PASSO = 1 / 30, TETO_ACC = 1 / 10, MAX_PASSOS = 3;
interface Memo { x: number; z: number; semente: number; r: ReturnType<typeof aguaFixaEm> }
const novoMemo = (): Memo => ({ x: NaN, z: NaN, semente: NaN, r: null });
function fixaMemo(m: Memo, x: number, z: number, semente: number): Memo['r'] {
  if (x !== m.x || z !== m.z || semente !== m.semente) { m.r = aguaFixaEm(x, z, semente); m.x = x; m.z = z; m.semente = semente; }
  return m.r;
}

export type AguaViva = Sistema & FaceDaAgua & { passo(q: Quadro): void };

export function criarAgua(jogo: Pick<Jogo, 'janela' | 'clima' | 'edicoes' | 'semente' | 'medicao'>): AguaViva {
  let acc = 0, passoChuva = 0;
  const memoCorrente = novoMemo(), memosContato = new WeakMap<ContatoRespingo, Memo>();
  const tabelas = new WeakMap<MapaGerado, BocasJanela>(), porChave = new Map<number, readonly BocaPluma[]>();

  const indice = (x: number, z: number): number => {
    const j = jogo.janela;
    if (!j) return -1;
    const c = { x: Math.floor(x - j.mapa.origem[0]), y: Math.floor(z - j.mapa.origem[1]) };
    return j.agua.dentro(c) ? j.agua.indice(c) : -1;
  };
  const bocas = (x: number, z: number): readonly BocaPluma[] => {
    const cx = chaveBocas(x), cz = chaveBocas(z), chave = cx * 0x200000 + cz;
    let r = porChave.get(chave);
    if (!r) {
      const t = performance.now(), tabela = jogo.janela && tabelas.get(jogo.janela.mapa);
      r = (tabela && bocasDaTabela(tabela, cx, cz, jogo.semente)) ?? bocasDaChave(cx, cz, jogo.semente);
      porChave.set(chave, r);
      jogo.medicao.etapa('agua_bocas', performance.now() - t);
    }
    return r;
  };
  const umPasso = (chuva: number): void => {
    const agua = jogo.janela!.agua;
    chover(agua, chuva, PASSO, passoChuva++);
    agua.passo(PASSO);
  };

  return {
    nome: 'agua',
    aquecer: 'a grade é só conta; o que compila é da vista',
    preparar(mapa, estatico, em) {
      if (estatico?.bocas) tabelas.set(mapa, estatico.bocas);
      em.agua = campoAguaDaJanela(mapa, aguaJson, estatico);
    },
    rebase: 'a grade é da janela, e o resto está em ponto de mundo',
    troca({ antes, agora }) {
      const dx = agora.origem.x - antes.origem.x, dz = agora.origem.y - antes.origem.y;
      agora.agua.copiarSobreposicaoDe(antes.agua, dx, dz);
      agora.agua.preencherFaixaNova(antes.agua, dx, dz);
      porChave.clear();
    },
    mudou(m) {
      if (m.tipo !== 'relevo') return;
      for (const j of m.janelas) if (j.agua) aguaSobreSelo(j.agua, j.mapa, m.selo);
    },
    tela: 'a grade não depende da tela',
    gravar: 'a volta ao jogo recomeça a água seca',

    passo(q) {
      acc = Math.min(acc + q.sim, TETO_ACC);
      for (let n = 0; acc >= PASSO && n < MAX_PASSOS; n++) {
        umPasso(jogo.clima.agora?.chuva ?? 0); // o clima do quadro ANTERIOR: ele só anda em `ceu`
        acc -= PASSO;
      }
    },

    get cheia() { return jogo.janela?.agua.sobeCheia ?? 0; },
    crua(x, z) { const i = indice(x, z); return i < 0 ? 0 : jogo.janela!.agua.agua[i]; },
    lamina(x, z) {
      const i = indice(x, z), a = jogo.janela?.agua;
      return i < 0 || !a || a.agua[i] <= 0.01 ? -Infinity : a.chao[i] + a.agua[i];
    },
    corrente(x, z) {
      const fixa = fixaMemo(memoCorrente, x, z, jogo.semente);
      if (fixa && !trechoSolto(jogo.edicoes, x, z)) {
        const f = fluxoVisual(fixa, x, z, bocas(x, z));
        return [f[0] * f[2], f[1] * f[2]];
      }
      const i = indice(x, z), a = jogo.janela?.agua, f = i >= 0 ? a?.fluxo[i] : null;
      if (!f || !a) return [0, 0];
      const g = fluxoVisualGrade(f.x, f.y, a.agua[i]);
      return [g[0] * g[2], g[1] * g[2]];
    },
    contato(c) {
      c.nivel = null;
      const j = jogo.janela;
      if (!j) return;
      c.leito = alturaDoLeito(j.mapa, c.x, c.z);
      const i = indice(c.x, c.z), a = j.agua;
      if (i < 0) return;
      const vivo = !a.rios.has(i) && a.agua[i] > 0.015;
      if (!vivo && tetoAguaFixaEm(c.x, c.z, j.mapa.semente) + a.sobeCheia + FOLGA_LAMINA <= c.leito + 0.015) return;
      let memo = memosContato.get(c);
      if (!memo) memosContato.set(c, (memo = novoMemo()));
      const fixa = fixaMemo(memo, c.x, c.z, j.mapa.semente);
      c.nivel = nivelContatoRespingo({
        nivelFixo: fixa ? fixa.nivel + a.sobeCheia + FOLGA_LAMINA : null,
        nivelVivo: vivo ? a.chao[i] + a.agua[i] + 0.004 : null,
        leito: c.leito, pesoAguaEditavel: jogo.edicoes.length ? pesoAguaEditavel(jogo.edicoes, c.x, c.z) : 0,
      });
    },
    bocas,
    deitar(p, volume, raio) { jogo.janela?.agua.adicionarAgua(p, volume, raio); },
    chover(intensidade, segundos) {
      if (jogo.janela) for (let k = 0; k < Math.round(segundos * 30); k++) umPasso(intensidade);
    },
    encher(cheia) { const a = jogo.janela?.agua; if (a) a.cheia = a.encharque = cheia; },
  };
}
