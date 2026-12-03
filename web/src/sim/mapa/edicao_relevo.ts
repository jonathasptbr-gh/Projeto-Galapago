/**
 * EDIÇÃO DO RELEVO (T6) — cratera e aterro como `delta` esparso sobre o campo.
 *
 * O relevo procedural continua sendo função pura de `(x, z, semente)`; a edição
 * é uma LISTA ordenada de selos de mundo (centro, raio, altura). O chão de
 * qualquer vértice é `base + Σ contribuições`, somadas na ORDEM da lista e
 * arredondadas a Float32 a cada soma — o mesmo arredondamento do campo. Assim o
 * campo da janela (editado aos poucos, selo a selo) e um chunk gerado do zero
 * (todos os selos de uma vez) dão os MESMOS bytes, e a emenda continua exata.
 *
 * O campo guarda em `edicoes` quantos selos da lista já recebeu: aplicar de novo
 * só soma os que faltam (idempotente). Um campo vindo do Worker com `k` selos
 * recebe na thread principal os que chegaram depois.
 *
 * Puro: sem DOM, `three`, `Math.random` nem storage.
 */
import { indiceNivel, type CampoNiveis } from '../niveis';
import { TAMANHO_CHUNK } from './campo';

export type TipoEdicaoRelevo = 'cratera' | 'aterro';

/** Um selo de edição em coordenadas de mundo (unidades). */
export interface EdicaoRelevo {
  x: number;
  z: number;
  raio: number;
  /** Negativa abre cratera; positiva levanta aterro. */
  altura: number;
}

/** O campo de níveis com a contagem de selos já somados. */
export type CampoEditavel = CampoNiveis & { edicoes?: number };

/**
 * Selos de teste da T6. Raio e profundidade dão encosta de ~22° (andável:
 * a falésia começa em 45°); dois selos empilhados chegam perto de 44°.
 */
export const SELO_RELEVO: Record<TipoEdicaoRelevo, { raio: number; altura: number }> = {
  cratera: { raio: 3, altura: -0.8 },
  aterro: { raio: 3, altura: 0.8 },
};

/** Teto de selos guardados (save pequeno, aplicação barata). */
export const MAX_EDICOES_RELEVO = 256;
/** Teto de |delta| somado no centro de um selo novo (unidades). */
export const MAX_DELTA_RELEVO = 1.6;

/** Contribuição de um selo no ponto: sino `(1 − r²/R²)²`, zero fora do raio. */
export function contribuicao(e: EdicaoRelevo, x: number, z: number): number {
  const dx = x - e.x, dz = z - e.z;
  const q = (dx * dx + dz * dz) / (e.raio * e.raio);
  if (q >= 1) return 0;
  const s = 1 - q;
  return e.altura * s * s;
}

/** Delta total da lista no ponto (diagnóstico e limites; o campo soma em Float32). */
export function deltaEm(edicoes: readonly EdicaoRelevo[], x: number, z: number): number {
  let d = 0;
  for (const e of edicoes) d += contribuicao(e, x, z);
  return d;
}

/**
 * Soma ao campo os selos `[campo.edicoes, edicoes.length)`, inclusive no halo
 * (as normais da borda saem dele). Devolve quantos selos somou.
 */
export function aplicarEdicoes(campo: CampoEditavel, edicoes: readonly EdicaoRelevo[]): number {
  const desde = campo.edicoes ?? 0;
  if (desde >= edicoes.length) return 0;
  const r = campo.resolucao;
  const nx = campo.largura * r, nz = campo.altura * r;
  for (let k = desde; k < edicoes.length; k++) {
    const e = edicoes[k];
    // Vértices locais (com halo, -1..n+1) dentro da caixa do selo.
    const ix0 = Math.max(-1, Math.ceil((e.x - e.raio - campo.origem[0]) * r));
    const ix1 = Math.min(nx + 1, Math.floor((e.x + e.raio - campo.origem[0]) * r));
    const iz0 = Math.max(-1, Math.ceil((e.z - e.raio - campo.origem[1]) * r));
    const iz1 = Math.min(nz + 1, Math.floor((e.z + e.raio - campo.origem[1]) * r));
    for (let iz = iz0; iz <= iz1; iz++) {
      // Coordenada GLOBAL da treliça primeiro, como em `criarCampoNiveis`.
      const z = (campo.origem[1] * r + iz) / r;
      for (let ix = ix0; ix <= ix1; ix++) {
        const x = (campo.origem[0] * r + ix) / r;
        const c = contribuicao(e, x, z);
        if (c === 0) continue;
        const i = indiceNivel(campo, ix, iz);
        campo.base[i] = campo.base[i] + c;
      }
    }
  }
  campo.edicoes = edicoes.length;
  return edicoes.length - desde;
}

/** O selo alcança o retângulo de células `[x0, x0+largura] × [z0, z0+altura]` (com o halo)? */
export function seloTocaArea(e: EdicaoRelevo, x0: number, z0: number, largura: number, altura: number, halo = 1): boolean {
  return (
    e.x + e.raio >= x0 - halo &&
    e.x - e.raio <= x0 + largura + halo &&
    e.z + e.raio >= z0 - halo &&
    e.z - e.raio <= z0 + altura + halo
  );
}

/** Algum selo a partir do índice `desde` alcança o chunk `(cx, cz)`? */
export function edicoesTocamChunk(
  edicoes: readonly EdicaoRelevo[],
  desde: number,
  cx: number,
  cz: number,
): boolean {
  for (let k = Math.max(0, desde); k < edicoes.length; k++) {
    if (seloTocaArea(edicoes[k], cx * TAMANHO_CHUNK, cz * TAMANHO_CHUNK, TAMANHO_CHUNK, TAMANHO_CHUNK)) return true;
  }
  return false;
}

/** Os chunks que um selo alcança (malha, halo das normais e grama). */
export function chunksDoSelo(e: EdicaoRelevo): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const cx0 = Math.floor((e.x - e.raio - 1) / TAMANHO_CHUNK);
  const cx1 = Math.floor((e.x + e.raio + 1) / TAMANHO_CHUNK);
  const cz0 = Math.floor((e.z - e.raio - 1) / TAMANHO_CHUNK);
  const cz1 = Math.floor((e.z + e.raio + 1) / TAMANHO_CHUNK);
  for (let cz = cz0; cz <= cz1; cz++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      if (edicoesTocamChunk([e], 0, cx, cz)) out.push([cx, cz]);
    }
  }
  return out;
}

/** Células de mundo cujo chão o selo muda (a água de grade sincroniza estas). */
export function celulasDoSelo(e: EdicaoRelevo): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let z = Math.floor(e.z - e.raio); z <= Math.floor(e.z + e.raio); z++) {
    for (let x = Math.floor(e.x - e.raio); x <= Math.floor(e.x + e.raio); x++) {
      // A célula [x, x+1] × [z, z+1] encosta no disco?
      const px = Math.max(x, Math.min(e.x, x + 1));
      const pz = Math.max(z, Math.min(e.z, z + 1));
      if ((px - e.x) ** 2 + (pz - e.z) ** 2 < e.raio * e.raio) out.push([x, z]);
    }
  }
  return out;
}

/**
 * Por que um selo novo seria recusado (`null` = aceito). `aguaFixa(x, z)` diz se
 * a CÉLULA de mundo é mar/lago/rio fixo: o selo não mexe em água fixa (o nível
 * fixo e a malha do mar são do relevo procedural).
 */
export function recusaEdicao(
  edicoes: readonly EdicaoRelevo[],
  nova: EdicaoRelevo,
  aguaFixa: (x: number, z: number) => boolean,
): string | null {
  if (![nova.x, nova.z, nova.raio, nova.altura].every(Number.isFinite) || nova.raio <= 0 || nova.altura === 0) {
    return 'selo inválido';
  }
  if (edicoes.length >= MAX_EDICOES_RELEVO) return 'limite de edições';
  if (Math.abs(deltaEm(edicoes, nova.x, nova.z) + nova.altura) > MAX_DELTA_RELEVO + 1e-9) {
    return 'o chão já foi mexido demais aqui';
  }
  for (const [x, z] of celulasDoSelo(nova)) if (aguaFixa(x, z)) return 'perto da água fixa';
  return null;
}

/** Valida um selo desconhecido (save). */
export function edicaoValida(v: unknown): v is EdicaoRelevo {
  if (typeof v !== 'object' || v === null) return false;
  const e = v as Record<string, unknown>;
  return (
    [e.x, e.z, e.raio, e.altura].every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    (e.raio as number) > 0 &&
    (e.raio as number) <= 8 &&
    Math.abs(e.altura as number) <= MAX_DELTA_RELEVO
  );
}
