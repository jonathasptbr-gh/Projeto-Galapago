/** Dados de relevo por chunk: alturas com halo, pesos e normais no miolo.
 * Estrutura clonável/transferível. Separada de ChunkMapa (o kernel da regra
 * não paga nada por ela).
 */
import { alturaEm, criarCampoNiveis, indiceNivel, normalDoVertice, type CampoNiveis } from '../niveis';
import { TAMANHO_CHUNK, SEMENTE_MUNDO, materiaisDoBioma } from './campo';
import { pesosHabitat } from './habitat';
import { coberturaDaMontanha, coberturaVazia } from './cobertura_montanha';
import { trilhaDoChunk } from './mata_zonas';
import { MONTANHA, RAIO_MACICO, pesoDaMontanha, primeiraMontanha } from './montanha';
import { alturaChao, alturaJogoEm, dentroDoCampo } from './altura_jogo';
import { alturaProcedural, pesosEmBytes, RESOLUCAO_RELEVO, VERSAO_RELEVO } from './relevo';
import { gerarRegiao, type MemoChunks } from './regiao';
import { smoothstep } from './ruido';
import { zonasDaSerra } from './serra_nova';
import { SERRA_VIVA, coberturaDaSerraEm, serraVazia } from './serra_viva';
import type { MapaGerado } from './janela';
import { aplicarEdicoes, contribuicao, crateras, terraDeCratera, type CampoEditavel, type EdicaoRelevo } from './edicao_relevo';

export interface ChunkRelevo {
  cx: number;
  cz: number;
  semente: number;
  versao: number;
  campo: CampoNiveis;
  pesos: Uint8Array; // RGBA intercalado, 33×33; soma de cada vértice = 255 (na montanha, `SOMA_NA_MONTANHA`)
  /** LC5: a terra da trilha de bicho por vértice (0..255); sem trilha no chunk, `null`. */
  trilha?: Uint8Array | null;
  normais: Float32Array; // xyz intercalado, mesmos vértices; halo evita emenda de luz
  /** `blocosNoCampo` já feito pelo Worker; sem o campo, faz-se na hora. */
  blocos?: Float32Array | null;
}

export interface OpcoesChunkRelevo {
  /**
   * Campo já pronto que cobre o chunk e o halo (o da janela): as alturas são
   * COPIADAS dele em vez de recalculadas. Mesma treliça global, mesmos valores.
   */
  fonte?: CampoNiveis;
  /** Recorte da regra `(x0−1, z0−1, 18×18)` já gerado. */
  regiao?: MapaGerado;
  /** Memória de chunks da regra, para gerar o recorte sem refazer vizinhos. */
  memo?: MemoChunks;
  /**
   * T6: selos de cratera/aterro. Sem `fonte`, são somados ao campo do chunk;
   * com `fonte` (já editada), só a contagem dela é herdada.
   */
  edicoes?: readonly EdicaoRelevo[];
  /**
   * Lote 11: os pesos finais (`pesos` de um `ChunkRelevo` do mesmo chunk,
   * com as crateras) já calculados — pelo Worker. Usados no lugar
   * de `pesosJogo` + crateras (que leem a hidrografia nas células de água).
   */
  pesos?: Uint8Array;
  /** LC5: a trilha do chunk (`ChunkRelevo.trilha`) já calculada, pelo Worker. */
  trilha?: Uint8Array | null;
}

/** Lado do recorte da regra que os pesos leem (chunk + 1 de cada lado). */
export const LADO_REGIAO_PESOS = TAMANHO_CHUNK + 2;

/** O recorte de células da regra que o chunk precisa para os pesos. */
export function regiaoDosPesos(cx: number, cz: number, semente: number, memo?: MemoChunks): MapaGerado {
  return gerarRegiao(
    cx * TAMANHO_CHUNK - 1,
    cz * TAMANHO_CHUNK - 1,
    LADO_REGIAO_PESOS,
    LADO_REGIAO_PESOS,
    semente,
    memo,
  );
}

/**
 * Pesos do chão: os pesos das CÉLULAS da regra, interpolados na
 * treliça de 0,5. O centro da célula (vértice ímpar) recebe o peso dela; a
 * aresta, a média de duas; o canto, a de quatro.
 *
 * O plano 0 (o antigo "areia" da costa, sem uso desde que o mar saiu) é a
 * TERRA: leito de lago e rio e fundo de cratera. A célula de água fixa leva
 * terra com um quarto do bioma que ela teria em seco, então a margem sai
 * terrosa e curta, no mesmo recorte orgânico do resto — não uma faixa de areia
 * clara (pedido do operador, 2026-12-04: a margem que convence é a da poça da
 * cratera).
 */
function pesosJogo(regiao: MapaGerado, r: number, lado: number): Uint8Array {
  const n = regiao.largura * regiao.altura;
  if (regiao.largura !== LADO_REGIAO_PESOS || regiao.altura !== LADO_REGIAO_PESOS) {
    throw new Error('recorte de pesos com tamanho errado');
  }
  // Pesos por célula do recorte (água fixa = terra + um pouco do bioma), 4 planos.
  const celula = new Float32Array(n * 4);
  for (let z = 0; z < regiao.altura; z++) {
    for (let x = 0; x < regiao.largura; x++) {
      const i = z * regiao.largura + x;
      if (regiao.biomas[z][x] === 'oceano') {
        const seco = materiaisDoBioma(pesosHabitat(regiao.origem[0] + x, regiao.origem[1] + z, undefined, undefined, undefined, undefined, regiao.semente));
        const somaSeco = seco[0] + seco[1] + seco[2] + seco[3];
        for (let k = 0; k < 4; k++) {
          celula[i * 4 + k] = (k === 0 ? 0.75 : 0) + (somaSeco > 0 ? 0.25 * seco[k] / somaSeco : k === 3 ? 0.25 : 0);
        }
        continue;
      }
      let soma = 0;
      for (let k = 0; k < 4; k++) soma += regiao.pesos[k * n + i];
      for (let k = 0; k < 4; k++) celula[i * 4 + k] = soma > 0 ? regiao.pesos[k * n + i] / soma : k === 3 ? 1 : 0;
    }
  }
  const out = new Uint8Array(lado * lado * 4);
  const p = [0, 0, 0, 0];
  for (let iz = 0; iz < lado; iz++) {
    // coordenada no espaço de células do recorte: o centro da célula k do chunk
    // (vértice 2k+1) é a célula k+1 do recorte.
    const u = iz / r - 0.5 + 1;
    const z0 = Math.floor(u), fz = u - z0;
    for (let ix = 0; ix < lado; ix++) {
      const v = ix / r - 0.5 + 1;
      const x0 = Math.floor(v), fx = v - x0;
      const x1 = Math.min(regiao.largura - 1, x0 + 1), z1 = Math.min(regiao.altura - 1, z0 + 1);
      const a = (z0 * regiao.largura + x0) * 4, b = (z0 * regiao.largura + x1) * 4;
      const c = (z1 * regiao.largura + x0) * 4, d = (z1 * regiao.largura + x1) * 4;
      for (let k = 0; k < 4; k++) {
        p[k] = (celula[a + k] * (1 - fx) + celula[b + k] * fx) * (1 - fz) +
          (celula[c + k] * (1 - fx) + celula[d + k] * fx) * fz;
      }
      out.set(pesosEmBytes(p), (iz * lado + ix) * 4);
    }
  }
  return out;
}

/**
 * B14: altura do chão do chunk em coordenada de mundo, também fora do campo
 * (o halo da margem e a inclinação da beira na divisa). Fora do campo, o
 * procedural MAIS os selos do campo (cratera/aterro), somados na mesma ordem
 * e em Float32 como `aplicarEdicoes`: o vizinho, que tem o ponto no próprio
 * campo, lê o mesmo valor. Sem selo é o `alturaChao` de sempre.
 */
export function chaoDoChunk(c: Pick<ChunkRelevo, 'campo' | 'semente'>): (x: number, z: number) => number {
  const selos = (c.campo as CampoEditavel).selos ?? [];
  if (!selos.length) return (x, z) => alturaChao(c.campo, x, z, c.semente);
  return (x, z) => {
    if (dentroDoCampo(c.campo, x, z)) return alturaEm(c.campo, x, z);
    let h = Math.fround(alturaJogoEm(x, z, c.semente));
    for (const e of selos) {
      const d = contribuicao(e, x, z);
      if (d !== 0) h = Math.fround(h + d);
    }
    return h;
  };
}

/** MA3: a soma dos quatro bytes do vértice que é todo da montanha; fora dela a soma é 255. O shader lê por ela quanto o ponto é de montanha (`terreno_relevo_view`). */
export const SOMA_NA_MONTANHA = 128;

/** MA4b: quanto da soma ainda sai na rocha em volta da cachoeira: abaixo de `SOMA_NA_MONTANHA`, o shader lê a rocha. */
export const TIRA_DA_QUEDA = 0.34;

/** Grama da cobertura em que o chão por baixo dos fios começa a ser verde e em que é todo. */
const VERDE_NO_CHAO: readonly [number, number] = [0.6, 1];

/** LC2: serra do clima em que o chão deixa de ser o do campo e em que é todo o da serra viva: antes de a grama abrir falhas (`gramaNaSerra`), ou o verde de baixo aparece em nódoa. */
const CAMPO_NA_SERRA: readonly [number, number] = [0.25, 0.48];
/** Quanto de rocha o chão vestido da serra nova sempre tem. */
const MARCA_DA_SERRA = 0.12;
/** LC2: quanto do chão nu mais fundo de terra já tem a cor da pedra; no solo raso é toda dela. */
const PEDRA_NO_CHAO = 0.6;

/**
 * MA3: na montanha a cor do chão sai da cobertura em cada vértice (0,5 u), não
 * da célula: grama no plano de mata ou campo que a célula já tinha, terra no
 * de terra, pedra solta e rocha no de rocha. Sem degrau de célula na divisa.
 */
function pesosDaMontanha(pesos: Uint8Array, campo: CampoNiveis, semente: number): void {
  const [ox, oz] = campo.origem, n = campo.largura * campo.resolucao, m = primeiraMontanha(semente);
  if (Math.hypot(Math.max(ox - m.x, 0, m.x - ox - campo.largura), Math.max(oz - m.z, 0, m.z - oz - campo.altura)) >= RAIO_MACICO) return;
  const chao = chaoDoChunk({ campo, semente });
  const c = coberturaVazia(), p = [0, 0, 0, 0];
  for (let iz = 0; iz <= n; iz++) for (let ix = 0; ix <= n; ix++) {
    coberturaDaMontanha(ox + ix / campo.resolucao, oz + iz / campo.resolucao, semente, chao, c);
    if (c.peso <= 0) continue;
    const k = (iz * (n + 1) + ix) * 4, verde = pesos[k + 2] + pesos[k + 3];
    const mata = verde > 0 ? pesos[k + 2] / verde : 0;
    // A terra que a célula já tinha é o leito e a beira: fica, menos onde a margem é de pedra e cascalho.
    const lavada = c.margem ? c.margem.zona * (1 - c.margem.comum) : 0, beira = (pesos[k] / 255) * (1 - lavada), resto = 1 - beira;
    // Na orla o verde é dos fios: por baixo deles já é a terra ou a pedra do lado.
    const chaoVerde = smoothstep(VERDE_NO_CHAO[0], VERDE_NO_CHAO[1], c.grama), nu = (1 - chaoVerde) / Math.max(1e-3, 1 - c.grama);
    const novo = [beira + resto * c.terra * nu, resto * (c.pedra + c.rocha) * nu, resto * chaoVerde * mata, resto * chaoVerde * (1 - mata)];
    for (let q = 0; q < 4; q++) p[q] = (pesos[k + q] / 255) * (1 - c.peso) + novo[q] * c.peso;
    const escala = (1 - (1 - SOMA_NA_MONTANHA / 255) * c.peso) * (1 - TIRA_DA_QUEDA * c.queda * smoothstep(0.97, 1, c.peso));
    pesosEmBytes(p).forEach((b, q) => { pesos[k + q] = Math.round(b * escala); });
  }
}

/**
 * LC2: na serra viva a parte de rocha que o bioma dava ao vértice se divide pela
 * cobertura entre terra rala e pedra. Os outros planos ficam, então a passagem para a mata e o campo é a de sempre.
 */
function pesosDaSerra(pesos: Uint8Array, campo: CampoNiveis, semente: number): void {
  const [ox, oz] = campo.origem, n = campo.largura * campo.resolucao, chao = chaoDoChunk({ campo, semente }), c = serraVazia(), p = [0, 0, 0, 0];
  for (let iz = 0; iz <= n; iz++) for (let ix = 0; ix <= n; ix++) {
    const k = (iz * (n + 1) + ix) * 4, daSerra = pesos[k + 1] / 255;
    if (daSerra <= 0) continue;
    const x = ox + ix / campo.resolucao, z = oz + iz / campo.resolucao, fora = 1 - pesoDaMontanha(x, z, semente);
    if (fora <= 0) continue;
    coberturaDaSerraEm(x, z, semente, chao, c);
    if (SERRA_VIVA.nova) {
      // Debaixo do capim e da urze o chão é o do campo e o da mata, que escurece sob o tapete.
      // Um pouco de rocha sempre fica: é ela que diz ao shader que ali não há clareira (`CLAREIRA_NA_SERRA`).
      const nu = c.peso > 0 ? 1 - c.grama : 0, marca = MARCA_DA_SERRA * smoothstep(0.15, 0.4, c.peso), muda = daSerra * fora, urzal = c.peso > 0 ? zonasDaSerra(x, z, semente).urze : 0, sombra = 0.25 + 0.4 * urzal, humo = (0.16 + 0.16 * urzal) * (1 - nu);
      for (let q = 0; q < 4; q++) p[q] = pesos[k + q] / 255;
      // O húmus escuro debaixo da urze.
      p[0] += muda * (humo + (c.peso > 0 ? c.terra : 0));
      p[1] = Math.max(0, p[1] + muda * Math.max(marca, c.peso > 0 ? c.rocha : 0) - muda);
      p[2] += muda * (1 - nu - humo) * sombra;
      p[3] += muda * (1 - nu - humo) * (1 - sombra);
      pesosEmBytes(p).forEach((b, q) => { pesos[k + q] = b; });
      continue;
    }
    // O vértice sem serra no clima ainda pode ter a rocha de uma célula vizinha: vira campo. Na serra o verde é
    // só dos fios, que por serem ralos deixam ver o chão.
    const verde = 1 - smoothstep(CAMPO_NA_SERRA[0], CAMPO_NA_SERRA[1], c.peso), nu = 1 - verde, rocha = PEDRA_NO_CHAO + (1 - PEDRA_NO_CHAO) * c.rocha / Math.max(1e-3, c.terra + c.rocha), muda = daSerra * fora;
    for (let q = 0; q < 4; q++) p[q] = pesos[k + q] / 255;
    p[0] += muda * nu * (1 - rocha);
    p[1] = Math.max(0, p[1] + muda * (nu * rocha - 1));
    p[2] += muda * verde * 0.45 * c.umido;
    p[3] += muda * verde * (1 - 0.45 * c.umido);
    pesosEmBytes(p).forEach((b, q) => { pesos[k + q] = b; });
  }
}

/** Relevo do chunk no perfil do jogo: alturas com halo, pesos do chão e normais. */
export function gerarChunkRelevo(
  cx: number,
  cz: number,
  semente = SEMENTE_MUNDO,
  opcoes: OpcoesChunkRelevo = {},
): ChunkRelevo {
  if (![cx, cz, semente].every(Number.isInteger)) throw new Error('chunk/semente precisam ser inteiros');
  const r = RESOLUCAO_RELEVO, n = TAMANHO_CHUNK * r, lado = n + 1;
  const ox = cx * TAMANHO_CHUNK, oz = cz * TAMANHO_CHUNK;
  let pesos: Uint8Array;
  const fonte = opcoes.fonte;
  let campo: CampoNiveis;
  if (fonte) {
    if (fonte.resolucao !== r) throw new Error('fonte com outra resolução');
    const fx = (ox - fonte.origem[0]) * r, fz = (oz - fonte.origem[1]) * r;
    const nfx = fonte.largura * r, nfz = fonte.altura * r;
    if (fx < 0 || fz < 0 || fx + n > nfx || fz + n > nfz) throw new Error('fonte não cobre o chunk');
    campo = criarCampoNiveis([ox, oz], TAMANHO_CHUNK, TAMANHO_CHUNK, r, () => 0);
    for (let z = -1; z <= n + 1; z++) {
      for (let x = -1; x <= n + 1; x++) {
        campo.base[indiceNivel(campo, x, z)] = fonte.base[indiceNivel(fonte, fx + x, fz + z)];
      }
    }
    const feitas = (fonte as CampoEditavel).edicoes;
    if (feitas !== undefined) (campo as CampoEditavel).edicoes = feitas;
    // B14: os selos da janela, para a altura fora do campo (`chaoDoChunk`).
    const selos = (fonte as CampoEditavel).selos;
    if (selos !== undefined) (campo as CampoEditavel).selos = selos;
  } else {
    campo = criarCampoNiveis([ox, oz], TAMANHO_CHUNK, TAMANHO_CHUNK, r, (x, z) => alturaProcedural(x, z, semente));
    if (opcoes.edicoes?.length) aplicarEdicoes(campo, opcoes.edicoes);
  }
  if (opcoes.pesos) {
    if (opcoes.pesos.length !== lado * lado * 4) throw new Error('pesos do chunk com tamanho errado');
    pesos = opcoes.pesos;
  } else {
    pesos = pesosJogo(opcoes.regiao ?? regiaoDosPesos(cx, cz, semente, opcoes.memo), r, lado);
    if (SERRA_VIVA.ligada) pesosDaSerra(pesos, campo, semente);
    if (MONTANHA.ligada) pesosDaMontanha(pesos, campo, semente);
    // Fundo de cratera: terra revolvida, sem a cor do bioma.
    const crs = fonte ? (fonte as CampoEditavel).crateras ?? [] : crateras(opcoes.edicoes ?? []);
    if (crs.length) {
      const p = [0, 0, 0, 0];
      for (let iz = 0; iz <= n; iz++) for (let ix = 0; ix <= n; ix++) {
        const t = terraDeCratera(crs, ox + ix / r, oz + iz / r);
        if (t <= 0) continue;
        const k = (iz * lado + ix) * 4;
        // A soma do vértice (`SOMA_NA_MONTANHA`) diz quanto ele é montanha: a cratera não a muda, mas abre a rocha da queda.
        const lida = pesos[k] + pesos[k + 1] + pesos[k + 2] + pesos[k + 3], soma = lida + Math.max(0, SOMA_NA_MONTANHA - lida) * t;
        for (let c = 0; c < 4; c++) p[c] = (pesos[k + c] / lida) * (1 - t) + (c === 0 ? t : 0);
        pesosEmBytes(p).forEach((b, c) => { pesos[k + c] = Math.round((b * soma) / 255); });
      }
    }
  }
  const normais = new Float32Array(lado * lado * 3);
  for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) {
    const normal = normalDoVertice(campo, x, z);
    normais.set([normal.x, normal.y, normal.z], (z * lado + x) * 3);
  }
  const trilha = opcoes.trilha !== undefined ? opcoes.trilha : trilhaDoChunk(ox, oz, TAMANHO_CHUNK, r, semente);
  return { cx, cz, semente, versao: VERSAO_RELEVO, campo, pesos, trilha, normais };
}
