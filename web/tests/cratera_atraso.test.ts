import { describe, expect, it } from 'vitest';
import { executarRefeitos, tirarDaFila, type ChunkRefeito } from '../src/chunks_refeitos';
import {
  COMPOSICAO_NUVEM,
  MAX_NUVEM,
  NuvemCratera,
  TEMPO_NUVEM,
  type SeloNuvem,
} from '../src/sim/nuvem_cratera';

/** Chunk falso: `jobs` passos até ficar pronto. */
interface Falso {
  id: string;
  feitos: number;
  jobs: number;
  passoJob(): boolean;
}
const falso = (id: string, jobs: number): Falso => ({
  id,
  feitos: 0,
  jobs,
  passoJob() {
    this.feitos++;
    return this.feitos >= this.jobs;
  },
});

describe('M-L9 — fila dos chunks refeitos (executarRefeitos)', () => {
  it('DS23: o que espera a GPU não roda a subida neste quadro, e o seguinte da fila anda', () => {
    const feitos: string[] = [];
    let cheia = true;
    const de = (nome: string, espera: () => boolean) => ({ passoJob: () => { feitos.push(nome); return true; }, esperaQuadro: espera });
    const fila = [{ chave: 'a', velho: de('va', () => false), novo: de('a', () => cheia), lote: 1 }, { chave: 'b', velho: de('vb', () => false), novo: de('b', () => false), lote: 1 }];
    const rodar = () => executarRefeitos(fila, 5, () => true, () => {}, () => {}, () => 0);
    expect(rodar()).toEqual({ trocados: 0, perdidos: 0, jobs: 1 });
    expect(feitos).toEqual(['b']);
    cheia = false;
    expect(rodar()).toEqual({ trocados: 2, perdidos: 0, jobs: 1 });
    expect(feitos).toEqual(['b', 'a']);
  });

  it('anda pelo menos um job por quadro e troca só quando o chunk fica pronto', () => {
    const cache = new Map<string, Falso>([['a', falso('a-velho', 1)]]);
    const fila: Array<ChunkRefeito<Falso>> = [{ chave: 'a', velho: cache.get('a')!, novo: falso('a-novo', 3), lote: 1 }];
    const trocados: string[] = [];
    const vale = (r: ChunkRefeito<Falso>): boolean => cache.get(r.chave) === r.velho;
    const trocar = (r: ChunkRefeito<Falso>): void => {
      cache.set(r.chave, r.novo);
      trocados.push(r.novo.id);
    };
    const soltos: string[] = [];
    const soltar = (r: ChunkRefeito<Falso>): void => void soltos.push(r.novo.id);
    // Relógio parado no orçamento: cada passada roda exatamente um job.
    let t = 0;
    const agora = (): number => (t += 10);
    expect(executarRefeitos(fila, 5, vale, trocar, soltar, agora)).toEqual({ trocados: 0, perdidos: 0, jobs: 1 });
    expect(cache.get('a')!.id).toBe('a-velho');
    executarRefeitos(fila, 5, vale, trocar, soltar, agora);
    expect(trocados).toEqual([]);
    expect(executarRefeitos(fila, 5, vale, trocar, soltar, agora)).toEqual({ trocados: 1, perdidos: 0, jobs: 1 });
    expect(cache.get('a')!.id).toBe('a-novo');
    expect(fila).toHaveLength(0);
    expect(soltos).toEqual([]);
  });

  it('B32: o 2º tiro num chunk do 1º segura os outros dele: a 1ª cratera nunca aparece cortada na divisa', () => {
    const cache = new Map<string, Falso>(['a', 'b', 'c', 'longe'].map((k) => [k, falso(`${k}-velho`, 1)]));
    const entra = (chave: string, id: string, lote: number, jobs: number): ChunkRefeito<Falso> => ({ chave, velho: cache.get(chave)!, novo: falso(id, jobs), lote });
    // O 1º tiro pegou a divisa de a e b; outro, longe, segue por conta própria.
    const fila = [entra('a', 'a-1', 1, 1), entra('b', 'b-1', 1, 9), entra('longe', 'longe-2', 2, 1)];
    expect(tirarDaFila(fila, 'b', 3)?.novo.id).toBe('b-1');
    expect(tirarDaFila(fila, 'c', 3)).toBeNull();
    fila.push(entra('b', 'b-3', 3, 4), entra('c', 'c-3', 3, 2));
    const telas: string[] = [];
    let t = 0;
    while (fila.length) {
      executarRefeitos(fila, 5, (r) => cache.get(r.chave) === r.velho, (r) => void cache.set(r.chave, r.novo), () => {}, () => (t += 10));
      telas.push(['a', 'b', 'c', 'longe'].map((k) => cache.get(k)!.id).join(' '));
    }
    expect([...new Set(telas)]).toEqual(['a-velho b-velho c-velho longe-velho', 'a-velho b-velho c-velho longe-2', 'a-1 b-3 c-3 longe-2']);
  });

  it('com orçamento folgado monta vários; velho que saiu do cache solta o novo sem montar', () => {
    const cache = new Map<string, Falso>([
      ['a', falso('a-velho', 1)],
      ['b', falso('b-velho', 1)],
    ]);
    const novoA = falso('a-novo', 8);
    const fila: Array<ChunkRefeito<Falso>> = [
      { chave: 'a', velho: cache.get('a')!, novo: novoA, lote: 1 },
      { chave: 'b', velho: cache.get('b')!, novo: falso('b-novo', 8), lote: 1 },
    ];
    // O `a` foi despejado (janela andou) antes de ficar pronto.
    cache.delete('a');
    const soltos: string[] = [];
    const feito = executarRefeitos(
      fila,
      Infinity,
      (r) => cache.get(r.chave) === r.velho,
      (r) => void cache.set(r.chave, r.novo),
      (r) => void soltos.push(r.novo.id),
      () => 0
    );
    expect(feito).toEqual({ trocados: 1, perdidos: 1, jobs: 8 });
    expect(novoA.feitos).toBe(0);
    expect(soltos).toEqual(['a-novo']);
    expect(cache.get('b')!.id).toBe('b-novo');
    expect(cache.has('a')).toBe(false);
  });

  it('os chunks do mesmo tiro trocam juntos, no quadro em que o último fica pronto', () => {
    const cache = new Map<string, Falso>([
      ['a', falso('a-velho', 1)],
      ['b', falso('b-velho', 1)],
      ['c', falso('c-velho', 1)],
    ]);
    const fila: Array<ChunkRefeito<Falso>> = [
      { chave: 'a', velho: cache.get('a')!, novo: falso('a-novo', 2), lote: 1 },
      { chave: 'b', velho: cache.get('b')!, novo: falso('b-novo', 3), lote: 1 },
      { chave: 'c', velho: cache.get('c')!, novo: falso('c-novo', 1), lote: 2 },
    ];
    const trocas: string[][] = [];
    const passada = (): void => {
      const agora: string[] = [];
      executarRefeitos(
        fila,
        0,
        (r) => cache.get(r.chave) === r.velho,
        (r) => {
          cache.set(r.chave, r.novo);
          agora.push(r.chave);
        },
        () => {},
        () => 0
      );
      trocas.push(agora);
    };
    // Um job por passada: a, a (pronto, espera b), b, b, b (lote 1 inteiro troca), c.
    for (let i = 0; i < 7; i++) passada();
    expect(trocas).toEqual([[], [], [], [], ['a', 'b'], ['c'], []]);
    expect(fila).toHaveLength(0);
  });
});

const seloTerra: SeloNuvem = { x: 120.5, z: -33.5, y: 1.2, raio: 3, agua: false, chunks: [[7, -3], [8, -3]] };
const seloAgua: SeloNuvem = { ...seloTerra, x: 98.25, agua: true, y: 0.4 };

function quadro(n: NuvemCratera, tempo: number): { pos: Float32Array; forma: Float32Array; cor: Float32Array } {
  const pos = new Float32Array(MAX_NUVEM * 3);
  const forma = new Float32Array(MAX_NUVEM * 2);
  const cor = new Float32Array(MAX_NUVEM * 3);
  n.preencher(tempo, pos, forma, cor);
  return { pos, forma, cor };
}
const visiveis = (forma: Float32Array): number => {
  let v = 0;
  for (let i = 0; i < MAX_NUVEM; i++) if (forma[i * 2 + 1] > 0) v++;
  return v;
};

describe('M-L9 — nuvem da cratera (pura)', () => {
  it('é determinística: o mesmo selo no mesmo tempo dá os mesmos buffers', () => {
    const a = new NuvemCratera();
    const b = new NuvemCratera();
    a.emitir(seloTerra, 10);
    b.emitir(seloTerra, 10);
    expect(quadro(a, 10.4)).toEqual(quadro(b, 10.4));
    // Outro ponto, outra nuvem.
    const c = new NuvemCratera();
    c.emitir({ ...seloTerra, x: 121.5 }, 10);
    expect(quadro(c, 10.4).pos).not.toEqual(quadro(a, 10.4).pos);
  });

  it('se sustenta enquanto um chunk do selo monta e some num fade depois', () => {
    const n = new NuvemCratera();
    const k = n.emitir(seloTerra, 0);
    let montando = true;
    const pendente = (cx: number, cz: number): boolean => montando && cx === 8 && cz === -3;
    // Muito além do mínimo, com o chunk ainda montando: continua inteira.
    n.atualizar(2, pendente);
    expect(n.sustentada(k)).toBe(true);
    expect(visiveis(quadro(n, 2).forma)).toBe(COMPOSICAO_NUVEM.terra.rolos);
    // Pronto: começa a sumir, com opacidade menor no meio do fade.
    montando = false;
    n.atualizar(2.1, pendente);
    expect(n.sustentada(k)).toBe(false);
    const meio = quadro(n, 2.1 + TEMPO_NUVEM.fade / 2).forma;
    const cheio = quadro(n, 2.1).forma;
    expect(meio[1]).toBeLessThan(cheio[1]);
    expect(meio[1]).toBeGreaterThan(0);
    n.atualizar(2.1 + TEMPO_NUVEM.fade + 0.001, pendente);
    expect(n.nuvensVivas).toBe(0);
    expect(n.ativos).toBe(0);
    expect(visiveis(quadro(n, 3).forma)).toBe(0);
  });

  it('dura o mínimo mesmo com os chunks já prontos, e não passa do teto', () => {
    const n = new NuvemCratera();
    const k = n.emitir(seloTerra, 5);
    n.atualizar(5 + TEMPO_NUVEM.minimo / 2, () => false);
    expect(n.sustentada(k)).toBe(true);
    n.atualizar(5 + TEMPO_NUVEM.minimo + 0.001, () => false);
    expect(n.sustentada(k)).toBe(false);
    const m = new NuvemCratera();
    const j = m.emitir(seloTerra, 0);
    m.atualizar(TEMPO_NUVEM.maximo, () => true);
    expect(m.sustentada(j)).toBe(false);
  });

  it('terra solta poeira e torrões; água, névoa e gotas que sobem e caem', () => {
    const t = new NuvemCratera();
    t.emitir(seloTerra, 0);
    const a = new NuvemCratera();
    a.emitir(seloAgua, 0);
    expect(t.ativos).toBe(COMPOSICAO_NUVEM.terra.rolos + COMPOSICAO_NUVEM.terra.balisticas);
    expect(a.ativos).toBe(COMPOSICAO_NUVEM.agua.rolos + COMPOSICAO_NUVEM.agua.balisticas);
    // Cores: a poeira é quente (r > b), a névoa/gota fria (b > r).
    const ct = quadro(t, 0.3).cor, ca = quadro(a, 0.3).cor;
    expect(ct[0]).toBeGreaterThan(ct[2]);
    expect(ca[2]).toBeGreaterThan(ca[0]);
    // As gotas (depois dos rolos) sobem acima da lâmina e voltam a ela.
    const i = COMPOSICAO_NUVEM.agua.rolos;
    const alto = quadro(a, 0.35).pos[i * 3 + 1];
    expect(alto).toBeGreaterThan(seloAgua.y + 0.5);
    // Sem NaN em lugar nenhum, em qualquer instante.
    for (const tempo of [0, 0.05, 0.5, 1.5, 3.9]) {
      for (const n of [t, a]) {
        const q = quadro(n, tempo);
        expect([...q.pos, ...q.forma, ...q.cor].every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('o pool cheio reaproveita as partículas mais velhas sem quebrar as nuvens', () => {
    const n = new NuvemCratera();
    for (let j = 0; j < 8; j++) n.emitir({ ...seloAgua, x: 100 + j }, j * 0.01);
    expect(n.ativos).toBe(MAX_NUVEM);
    // As primeiras perderam tudo e saíram; as últimas seguem vivas.
    expect(n.nuvensVivas).toBeLessThan(8);
    n.atualizar(TEMPO_NUVEM.maximo + TEMPO_NUVEM.fade + 1, () => true);
    n.atualizar(TEMPO_NUVEM.maximo + 2 * TEMPO_NUVEM.fade + 2, () => true);
    expect(n.ativos).toBe(0);
  });
});
