/** A GRADE VIVA na v2: a água da janela, o passo dela e as perguntas sobre ela. Sem three. */
import aguaJson from '@dados/agua.json';
import { E } from '@web/registro_desempenho';
import { alturaDoLeito, aguaSobreSelo, campoAguaDaJanela } from '@web/mundo_chunks';
import { bocasDaChave, bocasDaTabela, chaveBocas, type BocasJanela } from '@web/sim/mapa/bocas_janela';
import { pesoAguaEditavel, trechoSolto } from '@web/sim/mapa/edicao_relevo';
import { fluxoVisual, type BocaPluma } from '@web/sim/agua_fluidez';
import { fluxoVisualGrade } from '@web/sim/agua_poca';
import { nivelContatoRespingo, type ContatoRespingo } from '@web/sim/agua_respingos';
import { aguaFixaEm, tetoAguaFixaEm } from '@web/sim/mapa/relevo';
import { TAMANHO_CHUNK } from '@web/sim/mapa/campo';
import { FOLGA_LAMINA } from '@web/sim/relevo';
import { chover } from '@web/sim/chuva_agua';
import type { Agua } from '@web/sim/agua';
import type { MapaGerado } from '@web/sim/mapa/janela';
import type { FaceDaAgua, Jogo, Quadro, Sistema } from '../tipos';

const PASSO = 1 / 30, TETO_ACC = 1 / 10, MAX_PASSOS = 3;
/** Os mesmos do ensaio da troca de hoje (`aquecer_troca.ts`, onde é privado): fogo, água e superfície repetem a lista. */
const DESLOCAMENTOS = [[TAMANHO_CHUNK, 0], [0, TAMANHO_CHUNK], [-TAMANHO_CHUNK, -TAMANHO_CHUNK]] as const;

interface Memo { x: number; z: number; semente: number; r: ReturnType<typeof aguaFixaEm> }
const novoMemo = (): Memo => ({ x: NaN, z: NaN, semente: NaN, r: null });
function fixaMemo(m: Memo, x: number, z: number, semente: number): Memo['r'] {
  if (x !== m.x || z !== m.z || semente !== m.semente) { m.r = aguaFixaEm(x, z, semente); m.x = x; m.z = z; m.semente = semente; }
  return m.r;
}
function herdar(nova: Agua, antes: Agua, dx: number, dz: number): void {
  nova.copiarSobreposicaoDe(antes, dx, dz);
  nova.preencherFaixaNova(antes, dx, dz);
}

/** Dado puro, em metros de mundo; esvaziada no começo do `passo`. */
type Pedido =
  | { tipo: 'deitar'; x: number; z: number; volume: number; raio: number }
  | { tipo: 'chover'; intensidade: number; segundos: number }
  | { tipo: 'encher'; cheia: 0 | 1 };

export function criarAgua(jogo: Pick<Jogo, 'janela' | 'clima' | 'mudancas' | 'medicao'>) {
  const s = { acc: 0, passoChuva: 0, trocaQuente: false };
  const pedidos: Pedido[] = [];
  const memoCorrente = novoMemo(), memosContato = new WeakMap<ContatoRespingo, Memo>();
  const tabelas = new WeakMap<MapaGerado, BocasJanela>(), porChave = new Map<number, readonly BocaPluma[]>();

  const indice = (x: number, z: number): number => {
    const { mapa, agua } = jogo.janela, c = { x: Math.floor(x - mapa.origem[0]), y: Math.floor(z - mapa.origem[1]) };
    return agua.dentro(c) ? agua.indice(c) : -1;
  };
  const bocas = (x: number, z: number): readonly BocaPluma[] => {
    const cx = chaveBocas(x), cz = chaveBocas(z), chave = cx * 0x200000 + cz;
    let r = porChave.get(chave);
    if (!r) {
      const t = performance.now(), { mapa } = jogo.janela, tabela = tabelas.get(mapa);
      r = (tabela && bocasDaTabela(tabela, cx, cz, mapa.semente)) ?? bocasDaChave(cx, cz, mapa.semente);
      porChave.set(chave, r);
      jogo.medicao.etapa(E.agua_bocas, performance.now() - t);
    }
    return r;
  };
  const umPasso = (agua: Agua, chuva: number): void => {
    chover(agua, chuva, PASSO, s.passoChuva++);
    agua.passo(PASSO);
  };
  function atender(p: Pedido): void {
    const { agua, mapa } = jogo.janela;
    if (p.tipo === 'deitar') agua.adicionarAgua({ x: Math.floor(p.x - mapa.origem[0]), y: Math.floor(p.z - mapa.origem[1]) }, p.volume, p.raio);
    else if (p.tipo === 'encher') agua.cheia = agua.encharque = p.cheia;
    else for (let k = 0; k < Math.round(p.segundos / PASSO); k++) umPasso(agua, p.intensidade);
  }

  return {
    mudou: {
      janela: ({ antes, agora }) => {
        herdar(agora.agua, antes.agua, agora.origem.x - antes.origem.x, agora.origem.y - antes.origem.y);
        porChave.clear();
      },
      salto: 'não o afeta', // o que ela guarda está na janela, e a janela já avisou
      // Supõe o campo (`mapa.relevo`) de todas já com o selo: `aguaSobreSelo` lê o chão dali (hoje, `sincronizarCampo` antes).
      relevo: ({ selo, emPreparo }) => {
        for (const j of [jogo.janela, ...emPreparo]) if (j.agua) aguaSobreSelo(j.agua, j.mapa, selo);
      },
      queimada: 'não o afeta',
      copas: 'não o afeta',
      lajes: 'não o afeta',
    },
    // Supõe as bacias do Worker já instaladas pelo streaming (`instalarBaciasDoEstatico`): a memória da hidrografia não é dela.
    preparar(em) {
      if (em.estatico?.bocas) tabelas.set(em.mapa, em.estatico.bocas);
      em.agua ??= campoAguaDaJanela(em.mapa, aguaJson, em.estatico);
      if (s.trocaQuente) return;
      s.trocaQuente = true;
      const copia = campoAguaDaJanela(em.mapa, aguaJson, em.estatico);
      for (const [dx, dz] of DESLOCAMENTOS) herdar(copia, em.agua, dx, dz);
    },

    // --- momento ---
    passo(q: Quadro): void {
      for (const p of pedidos) atender(p);
      pedidos.length = 0;
      s.acc = Math.min(s.acc + q.dt, TETO_ACC);
      for (let n = 0; s.acc >= PASSO && n < MAX_PASSOS; n++) {
        umPasso(jogo.janela.agua, jogo.clima.chuva); // o clima do quadro ANTERIOR: ele só anda em `ceu`
        s.acc -= PASSO;
      }
    },

    // --- perguntas ---
    get cheia() { return jogo.janela.agua.sobeCheia; },
    crua(x, z) { const i = indice(x, z); return i < 0 ? 0 : jogo.janela.agua.agua[i]; },
    lamina(x, z) {
      const i = indice(x, z), a = jogo.janela.agua;
      return i < 0 || a.agua[i] <= 0.01 ? -Infinity : a.chao[i] + a.agua[i];
    },
    corrente(x, z) {
      const { mapa, agua: a } = jogo.janela, fixa = fixaMemo(memoCorrente, x, z, mapa.semente);
      if (fixa && !trechoSolto(jogo.mudancas.edicoes, x, z)) {
        const f = fluxoVisual(fixa, x, z, bocas(x, z));
        return [f[0] * f[2], f[1] * f[2]];
      }
      const i = indice(x, z);
      if (i < 0) return [0, 0];
      const f = a.fluxo[i], g = fluxoVisualGrade(f.x, f.y, a.agua[i]);
      return [g[0] * g[2], g[1] * g[2]];
    },
    contato(c) {
      const { mapa, agua: a } = jogo.janela, edicoes = jogo.mudancas.edicoes;
      c.nivel = null;
      c.leito = alturaDoLeito(mapa, c.x, c.z);
      const i = indice(c.x, c.z);
      if (i < 0) return;
      const vivo = !a.rios.has(i) && a.agua[i] > 0.015;
      if (!vivo && tetoAguaFixaEm(c.x, c.z, mapa.semente) + a.sobeCheia + FOLGA_LAMINA <= c.leito + 0.015) return;
      let memo = memosContato.get(c);
      if (!memo) memosContato.set(c, (memo = novoMemo()));
      const fixa = fixaMemo(memo, c.x, c.z, mapa.semente);
      c.nivel = nivelContatoRespingo({
        nivelFixo: fixa ? fixa.nivel + a.sobeCheia + FOLGA_LAMINA : null,
        nivelVivo: vivo ? a.chao[i] + a.agua[i] + 0.004 : null,
        leito: c.leito, pesoAguaEditavel: edicoes.length ? pesoAguaEditavel(edicoes, c.x, c.z) : 0,
      });
    },
    bocas,

    // --- pedidos: valem no `passo` ---
    deitar(x, z, volume, raio) { pedidos.push({ tipo: 'deitar', x, z, volume, raio }); },
    chover(intensidade, segundos) { pedidos.push({ tipo: 'chover', intensidade, segundos }); },
    encher(cheia) { pedidos.push({ tipo: 'encher', cheia }); },
  } satisfies Sistema & FaceDaAgua & Record<string, unknown>;
}
