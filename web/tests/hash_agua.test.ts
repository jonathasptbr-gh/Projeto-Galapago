import { describe, expect, it } from 'vitest';
import { aguaEm, descreverBacia } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, alturaProcedural, baseJogo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { laminaDoCampo, margemDoCampo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';

/**
 * M-L1/M-L5 (RV-M, 2026-12-14): a água fixa, a margem e a lâmina byte a byte
 * iguais às gravadas antes da otimização de `pontoNoRio` e da memória de
 * `aguaEm`. Três sementes; em cada uma, chunks com rio (meio e perto da
 * nascente), lago e pântano, e uma grade de pontos soltos de `aguaEm`,
 * `aguaComBordaEm` e `alturaProcedural` em volta deles. Rodar com
 * `GRAVAR_HASH=1` imprime os valores (só para regravar numa mudança visível
 * aprovada).
 */

class Hash {
  private h = 0x811c9dc5 >>> 0;
  private readonly f = new Float64Array(1);
  private readonly b = new Uint8Array(this.f.buffer);
  num(v: number): void {
    // Em Float32, como o jogo guarda: o último bit do Float64 muda entre
    // versões do V8 (Node 22 do contêiner × Node 24 do CI) nas funções `Math.*`.
    this.f[0] = Math.fround(v);
    for (let i = 0; i < 8; i++) this.h = Math.imul(this.h ^ this.b[i], 0x01000193) >>> 0;
  }
  arr(a: ArrayLike<number> | null | undefined): void {
    if (!a) { this.num(-12345); return; }
    this.num(a.length);
    for (let i = 0; i < a.length; i++) this.num(a[i]);
  }
  get valor(): string { return this.h.toString(16).padStart(8, '0'); }
}

/** Chunks de interesse da semente: rio a 30% e 70%, nascente, lago e (se houver) pântano. */
function chunksDe(s: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const add = (x: number, z: number): void => {
    const c: [number, number] = [Math.floor(x / TAMANHO_CHUNK), Math.floor(z / TAMANHO_CHUNK)];
    if (!out.some((o) => o[0] === c[0] && o[1] === c[1])) out.push(c);
  };
  let pantano = false;
  for (const [gx, gz] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]]) {
    const b = descreverBacia(gx, gz, s, baseJogo);
    if (b.pantano && !pantano) { add(b.lagoX + 3, b.lagoZ); pantano = true; }
    if (gx === 0 && gz === 0) {
      add(b.lagoX + 4, b.lagoZ - 2);
      const r = b.rios[0];
      if (r) {
        const nf = r.fino.length / 2 - 1;
        for (const f of [0.05, 0.3, 0.7]) {
          const i = Math.floor(nf * f);
          add(r.fino[i * 2], r.fino[i * 2 + 1]);
        }
      }
    }
  }
  return out;
}

function hashDaSemente(s: number): { chunks: string; pontos: string; n: number } {
  const hc = new Hash(), hp = new Hash();
  const cs = chunksDe(s);
  for (const [cx, cz] of cs) {
    const c = gerarChunkRelevo(cx, cz, s);
    hc.arr(c.campo.base);
    const m = margemDoCampo(c);
    hc.arr(m);
    hc.arr(vivaDoCampo(c, m));
    const l = laminaDoCampo(c);
    // -1 no lugar do campo que não é array (`lado`). O chunk sem lâmina não
    // deixa marca: a que aparece ou some põe ou tira os arrays inteiros.
    if (l) {
      for (const v of Object.values(l)) {
        if (ArrayBuffer.isView(v)) hc.arr(v as unknown as ArrayLike<number>);
        else hc.num(-1);
      }
    }
    // Pontos soltos fora da treliça (passo 0,37 u, 1 u além do chunk).
    for (let z = cz * TAMANHO_CHUNK - 1; z < (cz + 1) * TAMANHO_CHUNK + 1; z += 0.37) {
      for (let x = cx * TAMANHO_CHUNK - 1; x < (cx + 1) * TAMANHO_CHUNK + 1; x += 0.37) {
        const a = aguaEm(x, z, s, baseJogo);
        hp.num(a.chao); hp.num(a.borda);
        if (a.agua) for (const v of Object.values(a.agua)) if (typeof v === 'number') hp.num(v);
        const b = aguaComBordaEm(x, z, s);
        hp.num(b.borda); hp.num(b.agua ? b.agua.nivel : -1);
        hp.num(alturaProcedural(x, z, s));
      }
    }
  }
  return { chunks: hc.valor, pontos: hp.valor, n: cs.length };
}

const GRAVADO: Record<number, { chunks: string; pontos: string; n: number }> = {
  42: { chunks: '2f1a3a9e', pontos: '9ee539cb', n: 5 },
  7: { chunks: '96c91077', pontos: 'a545b45a', n: 4 },
  2024: { chunks: '6324704c', pontos: '06b508a3', n: 5 },
};

describe('M-L1/M-L5 — água, margem e lâmina iguais às de antes', () => {
  for (const s of [42, 7, 2024]) {
    it(`semente ${s}`, () => {
      const h = hashDaSemente(s);
      if (process.env.GRAVAR_HASH) console.log(`HASH ${s}: ${JSON.stringify(h)}`);
      else expect(h).toEqual(GRAVADO[s]);
    });
  }
});
