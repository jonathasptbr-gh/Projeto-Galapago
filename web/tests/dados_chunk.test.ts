import { describe, expect, it } from 'vitest';
import type { LoteGrama } from '../src/sim/grama_lote';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { criarPacoteDoChunk, type DadosDoChunk } from '../src/sim/mapa/dados_chunk';
import { raioDeAlcance, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import type { MapaGerado } from '../src/sim/mapa/janela';
import type { FloraChunk, MargemChunk } from '../src/sim/mapa/preparo';

/** O pacote do Worker de um chunk: "o que foi calculado com N selos ainda vale para ESTE chunk?". */
describe('dados do chunk', () => {
  const T = TAMANHO_CHUNK, CX = 2, CZ = 3;
  const selo = (x: number, z: number): EdicaoRelevo => ({ x, z, raio: 3, altura: 0.8 });
  const dentro = selo(CX * T + 8, CZ * T + 8), longe = selo(CX * T + 200, CZ * T);
  /** Só ALCANÇA (margem, lâmina, flora): o disco dele, de que a grama depende, não encosta no chunk. */
  const quina = selo(CX * T - raioDeAlcance(dentro), CZ * T + 8);
  const lote = {} as LoteGrama, flora = {} as FloraChunk;
  const agua = { pesos: new Uint8Array(1), trilha: new Uint8Array(2), tom: new Int8Array(2), blocos: new Float32Array(3), quedas: [] } as unknown as MargemChunk;
  const doWorker = (baseSelos: number): DadosDoChunk => ({ lote, agua, flora, baseSelos });
  /** O campo da janela já com `noCampo` selos. */
  const pacote = (selos: EdicaoRelevo[], noCampo: number, dados?: DadosDoChunk) =>
    criarPacoteDoChunk(CX, CZ, { edicoesGrama: noCampo, relevo: { edicoes: noCampo } } as unknown as MapaGerado, () => selos, { ...dados, temDados: !!dados });

  it('nada mudou depois do pedido: tudo o que veio vale', () => {
    const selos = [dentro], p = pacote(selos, 1, doWorker(1));
    expect(p.pesos(selos)).toBe(agua.pesos);
    expect(p.flora(selos)).toBeNull(); // a flora segue a água, que só se decide no job da margem
    expect(p.decidirAgua(selos)).toBe(agua);
    expect([p.agua, p.flora(selos), p.lote, p.soltarVelhos()]).toEqual([agua, flora, lote, false]);
  });

  it('um selo longe não custa nada; um que alcança o chunk invalida pesos, água e flora, e a água decidida não muda depois', () => {
    const selos = [longe], p = pacote(selos, 0, doWorker(0));
    expect(p.decidirAgua(selos)).toBe(agua);
    selos.push(dentro);
    expect(p.pesos(selos)).toBeUndefined();
    expect(p.flora(selos)).toBeNull();
    expect(p.agua).toBe(agua); // a lâmina sai do mesmo relevo que a margem
    expect(p.decidirAgua(selos)).toBeUndefined();
    expect(p.agua).toBeUndefined();
  });

  it('o selo que o Worker viu e o campo da janela não (ou o contrário) conta como novo: vale o menor dos dois', () => {
    const selos = [dentro];
    expect(pacote(selos, 0, doWorker(1)).decidirAgua(selos)).toBeUndefined();
    expect(pacote(selos, 1, doWorker(0)).decidirAgua(selos)).toBeUndefined();
    expect(pacote(selos, 1, doWorker(1)).decidirAgua(selos)).toBe(agua);
    // Sem `baseSelos`: os do pedido da janela inteira.
    expect(pacote(selos, 1, { lote, agua, flora } as unknown as DadosDoChunk).decidirAgua(selos)).toBe(agua);
  });

  it('a grama tem régua própria: o disco do selo, contado só pelo que o plantio viu', () => {
    const naQuina = pacote([quina], 0, doWorker(0));
    naQuina.conferirLote();
    expect(naQuina.lote).toBe(lote);
    expect(naQuina.decidirAgua([quina])).toBeUndefined();
    // O campo da janela ainda sem o selo não importa: o lote já foi plantado com ele.
    const p = pacote([dentro], 0, doWorker(1));
    p.conferirLote();
    expect(p.lote).toBe(lote);
    const velho = pacote([dentro], 1, doWorker(0));
    velho.conferirLote();
    expect(velho.lote).toBeNull();
    velho.plantou(lote, 1);
    velho.conferirLote();
    expect(velho.lote).toBe(lote);
    velho.gastarLote();
    expect(velho.lote).toBeNull();
    // Janela que nunca viu selo: conta desde o primeiro.
    const semConta = criarPacoteDoChunk(CX, CZ, {} as MapaGerado, () => [dentro], { lote, temDados: true });
    semConta.conferirLote();
    expect(semConta.lote).toBeNull();
  });

  it('soltar os dados velhos guarda a trilha e as cachoeiras, e só elas; os dados novos entram inteiros', () => {
    const selos = [dentro], p = pacote(selos, 0, doWorker(0));
    expect(p.soltarVelhos()).toBe(true);
    expect([p.temDados, p.lote, p.blocos, p.decidirAgua(selos), p.flora(selos), p.pesos(selos)]).toEqual([false, null, undefined, undefined, null, undefined]);
    expect(p.trilha).toBe(agua.trilha);
    expect(p.tom).toBe(agua.tom);
    expect(p.quedas).toBe(agua.quedas);
    expect(p.soltarVelhos()).toBe(false);
    p.receber({ lote: null, agua: { ...agua, trilha: null }, baseSelos: 1 });
    expect([p.temDados, p.trilha]).toEqual([true, null]);
    const vazio = pacote(selos, 1);
    vazio.receber(doWorker(1));
    expect([vazio.lote, vazio.decidirAgua(selos), vazio.flora(selos)]).toEqual([lote, agua, flora]);
  });

  it('a conta feita aqui envelhece só com selo que alcança o chunk depois dela', () => {
    const selos = [dentro], p = pacote(selos, 0);
    expect([p.envelheceu(0), p.envelheceu(1)]).toEqual([true, false]);
    selos.push(longe);
    expect(p.envelheceu(1)).toBe(false);
    selos.push(quina);
    expect(p.envelheceu(1)).toBe(true);
  });
});
