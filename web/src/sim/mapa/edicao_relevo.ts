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
import { hash2, smoothstep } from './ruido';

export type TipoEdicaoRelevo = 'cratera' | 'aterro';

/** Um selo de edição em coordenadas de mundo (unidades). */
export interface EdicaoRelevo {
  x: number;
  z: number;
  raio: number;
  /** Negativa abre cratera; positiva levanta aterro. */
  altura: number;
}

/**
 * O campo de níveis com a contagem de selos já somados e as crateras entre
 * eles (o fundo delas perde a vegetação e vira terra: grama, flora e pesos do
 * chão leem esta lista, que viaja com o campo até o Worker).
 */
export type CampoEditavel = CampoNiveis & { edicoes?: number; crateras?: EdicaoRelevo[]; selos?: EdicaoRelevo[] };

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
  campo.crateras = crateras(edicoes);
  campo.selos = edicoes.map((e) => ({ ...e }));
  return edicoes.length - desde;
}

// --- rio interativo: o trecho em volta de cada selo é água dinâmica ---------

/**
 * A7b (operador, 2026-12-12): a água de grade vale só onde o relevo mudou. O
 * trecho de rio/lago que deixa de ser fixo é o disco do selo mais
 * `MARGEM_SOLTURA` células (era um raio fixo de 8 células, que soltava rio
 * intocado e pesava perto de rios e lagos). Ali a cratera enche com o rio e o
 * aterro represa; fora dele o rio continua fixo (barato) e a fronteira alimenta.
 */
export const MARGEM_SOLTURA = 1.5;
/**
 * Raio solto do selo de teste (raio 3); só os testes leem, o jogo usa `raioSoltura`.
 * @soTeste o raio do selo de teste; o jogo usa `raioSoltura`.
 */
export const RAIO_SOLTURA = SELO_RELEVO.cratera.raio + MARGEM_SOLTURA;
/** Faixa de mistura visual entre a água fixa e a editável, em células de mundo. */
export const FAIXA_AGUA = 1.0;

/** Raio (células, do centro) do trecho solto de um selo. */
export function raioSoltura(e: EdicaoRelevo): number {
  return e.raio + MARGEM_SOLTURA;
}

/** Peso contínuo da lâmina editável: 1 dentro, 0 fora, igual em todos os chunks. */
export function pesoAguaEditavel(selos: readonly EdicaoRelevo[], x: number, z: number): number {
  let peso = 0;
  for (const e of selos) {
    const r = raioSoltura(e);
    const d2 = (x - e.x) ** 2 + (z - e.z) ** 2;
    if (d2 >= (r + FAIXA_AGUA) ** 2) continue;
    if (d2 <= (r - FAIXA_AGUA) ** 2) return 1;
    peso = Math.max(peso, smoothstep(0, 1, (r + FAIXA_AGUA - Math.sqrt(d2)) / (2 * FAIXA_AGUA)));
  }
  return peso;
}

/** O ponto está no trecho solto de algum selo? */
export function trechoSolto(selos: readonly EdicaoRelevo[], x: number, z: number): boolean {
  for (const e of selos) if ((x - e.x) ** 2 + (z - e.z) ** 2 < raioSoltura(e) ** 2) return true;
  return false;
}

// --- fundo da cratera: sem vegetação, chão de terra e escombros -------------

/** Rebaixo (unidades) a partir do qual o chão é "fundo de cratera": sem planta. */
export const FUNDO_SEM_PLANTA = 0.12;

/** Só os selos que abrem cratera (altura negativa), copiados. */
export function crateras(edicoes: readonly EdicaoRelevo[]): EdicaoRelevo[] {
  return edicoes.filter((e) => e.altura < 0).map((e) => ({ ...e }));
}

/**
 * `crateras` com memória, para quem consulta ponto a ponto: refaz a lista
 * quando a de edições é outra ou cresceu (os selos só entram no fim e não
 * mudam depois).
 */
export function criarCraterasMemo(): (edicoes: readonly EdicaoRelevo[]) => readonly EdicaoRelevo[] {
  let de: readonly EdicaoRelevo[] | null = null;
  let n = 0;
  let lista: readonly EdicaoRelevo[] = [];
  return (edicoes) => {
    if (de !== edicoes || n !== edicoes.length) {
      lista = crateras(edicoes);
      de = edicoes;
      n = edicoes.length;
    }
    return lista;
  };
}

/** Rebaixo somado das crateras no ponto (positivo = mais fundo). */
function rebaixo(crs: readonly EdicaoRelevo[], x: number, z: number): number {
  let d = 0;
  for (const e of crs) d -= contribuicao(e, x, z);
  return d;
}

/**
 * 0..1: quanto o chão é terra revolvida (0 fora, 1 no miolo). A borda é uma
 * rampa curta pelo rebaixo, então o recorte segue a forma da cratera.
 */
export function terraDeCratera(crs: readonly EdicaoRelevo[], x: number, z: number): number {
  if (!crs.length) return 0;
  return smoothstep(0, 1, (rebaixo(crs, x, z) - 0.08) / 0.3);
}

/** O ponto é fundo de cratera (grama, sub-bosque e árvore não ficam)? */
export function fundoDeCratera(crs: readonly EdicaoRelevo[], x: number, z: number): boolean {
  return crs.length > 0 && rebaixo(crs, x, z) > FUNDO_SEM_PLANTA;
}

/**
 * Tira da lista (no lugar: a cena e a janela seguram a mesma) as árvores cujo
 * tronco fica no fundo de uma das crateras. Devolve quantas saíram. Mora aqui
 * (B2, 2026-12-14) para o preparo do Worker aplicar a mesma regra do caminho
 * síncrono.
 */
export function removerArvoresDasCrateras(
  vegetacao: { arvores: Array<{ x: number; z: number }> },
  crs: readonly EdicaoRelevo[]
): number {
  if (!crs.length) return 0;
  const antes = vegetacao.arvores.length;
  const ficam = vegetacao.arvores.filter((a) => !fundoDeCratera(crs, a.x, a.z));
  vegetacao.arvores.length = 0;
  vegetacao.arvores.push(...ficam);
  return antes - ficam.length;
}

/** Uma pedra de escombro no fundo de uma cratera (mundo). */
export interface Escombro {
  x: number;
  z: number;
  escala: number;
  giro: number;
}

const S_ESCOMBRO = 52009;

/**
 * Escombros (pedras pequenas) no fundo de cada cratera que toca o retângulo:
 * 3 a 5 por cratera, sorteados pelo centro do selo (o mesmo em qualquer
 * chunk/janela). Só os que caem no retângulo `[x0, x1) × [z0, z1)`.
 */
export function escombrosDasCrateras(
  crs: readonly EdicaoRelevo[], x0: number, z0: number, x1: number, z1: number,
): Escombro[] {
  const out: Escombro[] = [];
  for (const e of crs) {
    if (e.x + e.raio < x0 || e.x - e.raio > x1 || e.z + e.raio < z0 || e.z - e.raio > z1) continue;
    const kx = Math.round(e.x * 100), kz = Math.round(e.z * 100);
    const n = 3 + Math.floor(hash2(kx, kz, S_ESCOMBRO) * 3);
    for (let i = 0; i < n; i++) {
      const a = hash2(kx + i * 31, kz, S_ESCOMBRO + 1) * Math.PI * 2;
      const r = e.raio * 0.5 * Math.sqrt(hash2(kx, kz + i * 17, S_ESCOMBRO + 2));
      const x = e.x + Math.cos(a) * r, z = e.z + Math.sin(a) * r;
      if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
      out.push({
        x, z,
        escala: 0.12 + 0.16 * hash2(kx + i, kz - i, S_ESCOMBRO + 3),
        giro: hash2(kx - i, kz + i, S_ESCOMBRO + 4) * Math.PI * 2,
      });
    }
  }
  return out;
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

/**
 * L4: raio (células, do centro) até onde um selo muda o que o Worker prepara
 * de um chunk: o relevo e a grama (o disco, `edicoesTocamChunk`) e a margem,
 * a lâmina e a flora (o trecho solto da água com a faixa de mistura, como
 * `pesoSoltoDoChunk`). O halo de 1 célula vem de `seloTocaArea`.
 */
export function raioDeAlcance(e: EdicaoRelevo): number {
  return Math.max(e.raio, raioSoltura(e) + FAIXA_AGUA);
}

/**
 * L4: algum selo a partir do índice `desde` alcança os dados de chunk do
 * Worker (relevo, grama, margem, lâmina, flora) do chunk `(cx, cz)`? Fora
 * desse alcance o relevo do chunk e o trecho solto são os mesmos com ou sem
 * o selo: os dados que o Worker preparou antes dele continuam valendo.
 */
export function selosAlcancamChunk(
  edicoes: readonly EdicaoRelevo[],
  desde: number,
  cx: number,
  cz: number,
): boolean {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
  for (let k = Math.max(0, desde); k < edicoes.length; k++) {
    const e = edicoes[k];
    const r = raioDeAlcance(e);
    if (e.x + r >= x0 - 1 && e.x - r <= x0 + TAMANHO_CHUNK + 1 && e.z + r >= z0 - 1 && e.z - r <= z0 + TAMANHO_CHUNK + 1) {
      return true;
    }
  }
  return false;
}

/** L4: os chunks cujos dados do Worker o selo alcança (`selosAlcancamChunk`). */
export function chunksAlcancados(e: EdicaoRelevo): Array<[number, number]> {
  const r = raioDeAlcance(e);
  const out: Array<[number, number]> = [];
  // Um chunk a mais do lado de baixo (a divisa exata conta): o filtro decide.
  const cx0 = Math.floor((e.x - r - 1) / TAMANHO_CHUNK) - 1;
  const cx1 = Math.floor((e.x + r + 1) / TAMANHO_CHUNK);
  const cz0 = Math.floor((e.z - r - 1) / TAMANHO_CHUNK) - 1;
  const cz1 = Math.floor((e.z + r + 1) / TAMANHO_CHUNK);
  const so = [e];
  for (let cz = cz0; cz <= cz1; cz++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      if (selosAlcancamChunk(so, 0, cx, cz)) out.push([cx, cz]);
    }
  }
  return out;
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
