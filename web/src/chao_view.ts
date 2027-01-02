import * as THREE from 'three';
import type { NuvensUniforms } from './nuvens';
import { GLSL_ESTILO_CHAO, uniformsEstiloChao } from './estilo_chao';
import { GLSL_COR_DO_PISO } from './cor_grama';
import { glslCor } from './glsl_comum';
import { encadearRemendo, remendar } from './remendo';
import { GLSL_QUEIMA_CHAO, UNIFORMES_QUEIMA_CHAO } from './queima_chao';
import { LADO_RESTOS, RESTOS_U, TOM_TERRA, ladrilhoDosRestos } from './sim/chao_restos';
import { numero, registro, secao, triplo } from './sim/cfg';
import type { EstadoClima } from './sim/clima';
import { MOLHA, TERRA_MOLHADA_X } from './sim/cor_do_chao';
import { ALTURA, LARGURA, X0, Z0 } from './sim/natureza';
import { smoothstep, sorteio } from './sim/rng';
import type { Superficie } from './sim/superficie';
import { misturaDeEstacao } from './sim/tempo';

/**
 * CHÃO — a metade de desenho da superfície (fatia C4 do plano de clima).
 *
 * Duas camadas na MESMA malha e no MESMO material do chão, sem draw call nem
 * material novo (o `MeshLambertMaterial` continua um só):
 *
 * 1. **detalhe**: uma textura 128×128 em tons de cinza gerada aqui (LCG
 *    determinístico, sem `Math.random`, sem asset) com mancha de baixa
 *    frequência, grão fino e riscos de grama. Amostrada em coordenada de
 *    MUNDO (`xz`), porque a malha exportada não tem UV útil: a mancha fica
 *    parada no chão quando a câmera anda. Multiplica a cor da base, então
 *    a mesma textura serve para grama, terra e areia — o que muda é a cor.
 * 2. **splat**: a textura RGBA da `sim/superficie.ts` (R neve, G umidade,
 *    B serapilheira, A pegada), amostrada pelo mesmo `xz` e reenviada à GPU
 *    só quando a sim suja (`consumirSujo()`).
 * 3. **máscara de grama**: uma textura R8 de 1 byte por célula, escrita pela
 *    `grama_view.ts` no uniform `tMascaraGrama` (o MESMO objeto: o chão não
 *    copia nada). É ela que impede a pisada de virar TERRA na grama — na
 *    grama a criatura abre caminho (as cerdas deitam) em vez de cavar barro.
 *    A trilha na NEVE continua valendo em qualquer terreno.
 *
 * O patch entra por `#include <map_fragment>` (e não por
 * `#include <color_fragment>`, que o `nuvens.ts` já usa no mesmo material):
 * os dois patches convivem, cada um no seu ponto de injeção. O `varying`
 * `vChaoXZ`/`vChaoNormal` é calculado em `#include <begin_vertex>` com
 * `modelMatrix`/`instanceMatrix`, como em `nuvens.ts`.
 *
 * A ordem do shader está descrita bloco a bloco no `FRAGMENTO_CODIGO` abaixo.
 * Números de desenho: `dados/superficie.json` → seção `visual`.
 * A sim NÃO lê essa seção, é só desenho.
 */

const _tintaPara = new THREE.Vector3();

/** O conjunto de uniforms vivos do chão (a grama lê os mesmos objetos). */
export type ChaoUniforms = Record<string, THREE.IUniform>;

export interface Chao {
  readonly uniforms: ChaoUniforms;
  /** Sobe o splat quando a sim sujou e atualiza a tinta da estação. */
  atualizar(s: Superficie, clima: EstadoClima | null, estacao: number): void;
  /** Chamado com os bytes do splat a cada subida (a casca de relevo se esconde sem neve/lama). */
  aoSubirSplat(fn: (textura: Uint8Array) => void): void;
}

/** Configuração de desenho já validada (todos os campos presentes). */
interface Visual {
  detalhe: { escala: number; base: number; forca: number };
  umidade: { forca: number; cor: [number, number, number] };
  serapilheira: { forca: number; cor: [number, number, number] };
  neve: { cor: [number, number, number]; forca: number };
  pegada: { terra: [number, number, number]; neve: [number, number, number]; forca: number };
  tinta: { forca: number; estacoes: [number, number, number][] };
}

/** A reserva: os mesmos valores de `dados/superficie.json` → `visual`. */
export const VISUAL_PADRAO: Visual = {
  detalhe: { escala: 0.45, base: 0.8, forca: 0.4 },
  umidade: { forca: 0.55, cor: [0.7, 0.76, 0.84] },
  serapilheira: { forca: 0.55, cor: [0.72, 0.55, 0.3] },
  neve: { cor: [0.88, 0.92, 0.99], forca: 0.18 },
  pegada: { terra: [0.4, 0.31, 0.21], neve: [0.62, 0.68, 0.76], forca: 0.85 },
  tinta: {
    forca: 0.35,
    estacoes: [
      [1.04, 1.02, 0.96],
      [1.0, 1.0, 1.0],
      [1.06, 0.95, 0.82],
      [0.92, 0.97, 1.07],
    ],
  },
};

const LADO_DETALHE = 128;

/** Hash inteiro 2D estável (o ruído de valor não depende de ordem de chamada). */
function hash2(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Ruído de valor periódico em `celulas`×`celulas` (emenda no giro da textura). */
function ruidoPeriodico(x: number, y: number, celulas: number): number {
  const fx = (x / LADO_DETALHE) * celulas;
  const fy = (y / LADO_DETALHE) * celulas;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = smoothstep(0, 1, fx - x0);
  const ty = smoothstep(0, 1, fy - y0);
  const xa = ((x0 % celulas) + celulas) % celulas;
  const ya = ((y0 % celulas) + celulas) % celulas;
  const xb = (xa + 1) % celulas;
  const yb = (ya + 1) % celulas;
  const a = hash2(xa, ya);
  const b = hash2(xb, ya);
  const c = hash2(xa, yb);
  const d = hash2(xb, yb);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

/**
 * Textura de detalhe: 128×128 em tons de cinza, avermelhada para o meio e com
 * contraste em torno de 0,5. Não é ruído branco puro — tem mancha de vegetação
 * (baixa frequência), grão fino e lâminas de grama curtas, para ler como chão
 * e não como estática de TV.
 */
function texturaDetalhe(): THREE.DataTexture {
  const n = LADO_DETALHE;
  const campo = new Float32Array(n * n);

  // 1) Mancha: duas oitavas de ruído de valor, centradas em zero. 18 células
  //    (~7 px) dá "reboleira" de vegetação; 41 células quebra o padrão.
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      campo[y * n + x] =
        (ruidoPeriodico(x, y, 18) - 0.5) * 0.46 + (ruidoPeriodico(x, y, 41) - 0.5) * 0.26;
    }
  }

  // 2) Grão fino, pixel a pixel.
  const rnd = sorteio(20261129);
  for (let i = 0; i < campo.length; i++) campo[i] += (rnd() - 0.5) * 0.26;

  // 3) Riscos de grama: lâminas curtas, quase verticais, com ponta mais clara.
  //    Coordenadas em módulo para a textura continuar emendando no repeat.
  const laminas = 460;
  for (let l = 0; l < laminas; l++) {
    const x0 = rnd() * n;
    const y0 = rnd() * n;
    const comp = 3 + rnd() * 10;
    const curva = (rnd() - 0.5) * 2.6;
    const brilho = (rnd() - 0.5) * 0.5;
    for (let t = 0; t < comp; t++) {
      const f = t / comp;
      const px = Math.round(x0 + curva * f * f);
      const py = Math.round(y0 + t);
      const i = (((py % n) + n) % n) * n + (((px % n) + n) % n);
      campo[i] += brilho * (0.35 + 0.65 * f);
    }
  }

  const dados = new Uint8Array(n * n);
  for (let i = 0; i < dados.length; i++) {
    const v = 0.5 + campo[i];
    dados[i] = Math.max(0, Math.min(255, Math.round(v * 255)));
  }

  const tex = new THREE.DataTexture(dados, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  // Mipmap: o grão é mais fino que o pixel da tela a alguns metros e sem isso
  // ele cintila no celular.
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** LC10: o ladrilho da terra exposta (`sim/chao_restos`). */
function texturaRestos(): THREE.DataTexture {
  const tex = new THREE.DataTexture(ladrilhoDosRestos(), LADO_RESTOS, LADO_RESTOS, THREE.RGFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Splat vazio de 1×1: o uniform existe antes da primeira `atualizar`. */
function texturaVazia(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Máscara de grama vazia (1×1 preto): o uniform existe e vale "sem grama" antes
 * da `grama_view.ts` escrever a de verdade. `unpackAlignment = 1` porque a
 * máscara real tem uma linha de 46 bytes, que não é múltipla de 4.
 */
function texturaMascaraVazia(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/** A textura do splat em cima do `Uint8Array` da sim (sem cópia). */
function texturaSplat(s: Superficie): THREE.DataTexture {
  const tex = new THREE.DataTexture(s.textura, s.larguraTex, s.alturaTex, THREE.RGBAFormat);
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  // Mipmap: o splat tem 92×124 texels e a tela tem ~4× mais pixels; sem isso
  // a borda da neve/pegada cintila no chão ao longe. O WebGL2 aceita mipmap
  // de textura não-potência, e o reenvio (45 KB + mips) é barato.
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// --- leitura do cfg ---------------------------------------------------------

/** `visual` é só desenho: daqui saem cores e forças, nunca regra de jogo. */
function visualDe(cfg: unknown): Visual {
  const vis = secao(cfg, 'visual');
  const de = secao(vis, 'detalhe');
  const um = secao(vis, 'umidade');
  const se = secao(vis, 'serapilheira');
  const ne = secao(vis, 'neve');
  const pe = secao(vis, 'pegada');
  const ti = secao(vis, 'tinta');

  const padraoTinta = VISUAL_PADRAO.tinta.estacoes;
  const lista = Array.isArray(ti.estacoes) ? ti.estacoes : [];
  const estacoes = padraoTinta.map((alvo, i) => triplo(lista[i], alvo));

  return {
    detalhe: {
      escala: numero(de.escala, VISUAL_PADRAO.detalhe.escala),
      base: numero(de.base, VISUAL_PADRAO.detalhe.base),
      forca: numero(de.forca, VISUAL_PADRAO.detalhe.forca),
    },
    umidade: {
      forca: numero(um.forca, VISUAL_PADRAO.umidade.forca),
      cor: triplo(um.cor, VISUAL_PADRAO.umidade.cor),
    },
    serapilheira: {
      forca: numero(se.forca, VISUAL_PADRAO.serapilheira.forca),
      cor: triplo(se.cor, VISUAL_PADRAO.serapilheira.cor),
    },
    neve: {
      cor: triplo(ne.cor, VISUAL_PADRAO.neve.cor),
      forca: numero(ne.forca, VISUAL_PADRAO.neve.forca),
    },
    pegada: {
      terra: triplo(pe.terra, VISUAL_PADRAO.pegada.terra),
      neve: triplo(pe.neve, VISUAL_PADRAO.pegada.neve),
      forca: numero(pe.forca, VISUAL_PADRAO.pegada.forca),
    },
    tinta: {
      forca: numero(ti.forca, VISUAL_PADRAO.tinta.forca),
      estacoes,
    },
  };
}

/** Resolução do splat em texels por célula (a mesma que a sim lê). */
function resolucaoDe(cfg: unknown): number {
  const res = Math.floor(numero(registro(cfg)?.resolucao, 2));
  return Math.min(8, Math.max(1, res));
}

/** Canto (x0,z0) do mundo em unidades — o mesmo `origem` que a sim usa. */
function origemDe(cfg: unknown): { x0: number; z0: number } {
  const origem = secao(cfg, 'origem');
  return { x0: numero(origem.x0, X0), z0: numero(origem.z0, Z0) };
}

// --- shader ----------------------------------------------------------------

const VERTICE_DECL = `varying vec2 vChaoXZ;
varying vec3 vChaoNormal;
`;

/**
 * Depois do `begin_vertex`: posição e normal de MUNDO do chão. O `#ifdef
 * USE_INSTANCING` é o mesmo de `nuvens.ts` (o chão da cena detalhada é
 * `InstancedMesh`; o do gerador não é).
 */
const VERTICE_CODIGO = `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec4 chaoMundo = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        vChaoNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
      #else
        vec4 chaoMundo = modelMatrix * vec4(transformed, 1.0);
        vChaoNormal = normalize(mat3(modelMatrix) * objectNormal);
      #endif
      vChaoXZ = chaoMundo.xz;`;

const FRAGMENTO_DECL = `uniform sampler2D tSplat;
uniform sampler2D tDetalhe;
uniform sampler2D tMascaraGrama;
uniform sampler2D tRestos;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uDetalheEscala;
uniform float uDetalheBase;
uniform float uDetalheForca;
uniform vec3 uUmidadeCor;
uniform float uUmidadeForca;
uniform vec3 uSerapilheiraCor;
uniform float uSerapilheiraForca;
uniform vec3 uNeveCor;
uniform float uNeveForca;
uniform vec3 uPegadaTerra;
uniform vec3 uPegadaNeve;
uniform float uPegadaForca;
uniform vec3 uTinta;
uniform float uTintaForca;
varying vec2 vChaoXZ;
varying vec3 vChaoNormal;
${GLSL_QUEIMA_CHAO}${GLSL_ESTILO_CHAO}
${GLSL_COR_DO_PISO}`;

/**
 * Depois do `map_fragment` (o `color_fragment`, do `nuvens.ts`, vem logo em
 * seguida e NÃO é tocado). A ordem é a do plano (§5.2): detalhe → umidade →
 * serapilheira → queimada → neve → pegada → tinta.
 */
const FRAGMENTO_CODIGO = `#include <map_fragment>
      // Splat e detalhe em coordenada de MUNDO (a malha não tem UV útil).
      vec2 chaoUv = (vChaoXZ - uChaoOrigem) / max(uChaoTam, vec2(0.001));
      vec4 sp = texture2D(tSplat, chaoUv);
      float grao = texture2D(tDetalhe, vChaoXZ * uDetalheEscala).r;

      vec3 cor = diffuseColor.rgb;

      // Máscara de grama (usada no estilo e na pegada, abaixo). A máscara é 1
      // byte por célula, filtrada linear; o ruído largo do detalhe empurra o
      // limiar, então a borda do gramado no chão é orgânica (antes: Nearest,
      // o quadrado da célula). Miolo continua exatamente 0/1.
      float gramaBruta = texture2D(tMascaraGrama, chaoUv).r;
      float gramaNaBorda = gramaBruta + (texture2D(tDetalhe, vChaoXZ * 0.045).r - 0.5) * 0.5;
      float grama = smoothstep(0.25, 0.75, gramaNaBorda);
      float faceUp = smoothstep(0.35, 0.75, normalize(vChaoNormal).y);

      // E5 (estilo_chao.ts): manchas quente/fria largas e clareiras de terra.
      float quenteChao = estiloQuente(vChaoXZ);
      // O ruído da clareira só roda onde o peso dela não é zero (fora do gramado,
      // encosta íngreme ou força 0 o produto já seria 0).
      float pesoTerra = grama * faceUp * uChaoTerraForca;
      vec2 terraFaixas = pesoTerra > 0.0 ? estiloTerraFaixas(vChaoXZ) * pesoTerra : vec2(0.0);
      float terraChao = terraFaixas.x;

      // 1) Detalhe: grão de vegetação multiplicando a cor do vértice; só
      //    \`uChaoGrao\` dele fica (chão pintado, não granulado).
      cor *= uDetalheBase + uDetalheForca * mix(0.5, grao, uChaoGrao);
      cor *= estiloTinta(quenteChao);
      // O piso do gramado tem a cor da grama de cima (a mesma conta, com o tom do lugar): o furo entre as lâminas
      // não lê como terra. Onde o bioma põe pedra, lama ou areia (pisoVerde), ela fica.
      float pisoVerde = 1.0;
      float quenteGrama = quenteChao;
      vec3 corSemVerde = cor;
      float verdeChao = smoothstep(0.1, 0.9, gramaNaBorda + (grao - 0.5) * 0.3) * faceUp * pisoVerde;
      if (verdeChao > 0.0) cor = mix(cor, corDoPiso(quenteGrama, vChaoXZ), verdeChao);
      // LC10: a terra da clareira, com torrão, rachadura e raiz (\`sim/chao_restos\`), na cor do lugar (LC5b), mais escura junto
      // da grama e onde a pata bate. Pedra, graveto e folha são peças de verdade (\`terra_solta_view\`, \`folhas_chao_view\`).
      vec4 terraLugar = vec4(uChaoTerra, 0.5);
      vec3 terraSolta = terraLugar.rgb;
      float terraRota = terraChao;
      float luzResto = 1.0;
      // As derivadas saem fora do if: dentro dele as implícitas são indefinidas na divisa.
      vec2 restoUv = vChaoXZ * ${(1 / RESTOS_U).toFixed(5)}, restoDx = dFdx(restoUv), restoDy = dFdy(restoUv);
      if (terraChao > 0.0) {
        vec4 resto = textureGrad(tRestos, restoUv, restoDx, restoDy);
        float batida = smoothstep(0.10, 0.55, sp.a) * uPegadaForca;
        float raiz = smoothstep(0.35, 0.65, resto.g) * (1.0 - 0.6 * batida);
        // Do verde do piso à terra em degradê, com o torrão furando antes; onde a grama acaba, só terra.
        float terraCor = terraFaixas.y;
        terraRota = max(uChaoTerraForca, terraChao) * smoothstep(0.0, 0.85, terraCor + (resto.r - ${TOM_TERRA.toFixed(2)}) * 3.9 * terraCor * max(0.0, uChaoTerraForca - terraCor));
        terraSolta = terraLugar.rgb * mix(0.8, 1.1, smoothstep(0.25, 0.8, terraChao)) * (1.0 - 0.2 * batida);
        terraSolta = mix(terraSolta, terraLugar.rgb * vec3(0.62, 0.55, 0.5), raiz);
        // A terra seca racha e esfarela; a fofa da mata é mais lisa.
        luzResto = mix(1.0, resto.r * ${(1 / TOM_TERRA).toFixed(4)}, mix(0.95, 0.6, terraLugar.w * (1.0 - raiz)));
        terraSolta *= luzResto;
      }
      // O miolo da clareira é a terra sobre o chão do bioma, e não sobre o verde do piso.
      float terraCheia = max(uChaoTerraForca, terraChao);
      vec3 terraMiolo = mix(corSemVerde, terraSolta, terraCheia);
      float terraPeso = terraRota / max(terraCheia, 0.01);
      cor = mix(cor, terraMiolo, terraPeso);

      // 2) Umidade: escurece e esfria. O smoothstep faz a chuva LEVE aparecer
      //    (G=0,05 já pinta) sem transformar uma garoa em chão encharcado.
      float umidChao = smoothstep(${MOLHA.join(', ')}, sp.g) * uUmidadeForca;
      cor = mix(cor, cor * uUmidadeCor, umidChao);
      // LC5b: a terra nua escurece bem mais na chuva, e clareia quando seca.
      cor *= mix(vec3(1.0), ${glslCor(TERRA_MOLHADA_X)}, terraRota * smoothstep(${MOLHA.join(', ')}, sp.g));

      // 3) Serapilheira: folha seca com o grão do detalhe.
      float folhaChao = sp.b * uSerapilheiraForca * (0.55 + 0.45 * grao);
      cor = mix(cor, uSerapilheiraCor * (0.82 + 0.40 * grao) * mix(1.0, luzResto, terraRota), folhaChao * (1.0 - 0.45 * terraRota));

      // 3b) Queimada (queima_chao.ts): o ruído entorta a borda e o miolo, e
      //     a célula não aparece. A brasa também acende (brasaChao, no
      //     emissivo). Sem marca na janela, nada é lido.
      vec3 brasaChao = vec3(0.0);
      vec2 queimaDx = dFdx(vChaoXZ), queimaDy = dFdy(vChaoXZ);
      if (uQueimaChaoCaixa.z > 0.0) {
        // (o pó do Natural tem ruído próprio)
        float manchaQueima = uQueimaChaoPo > 0.5 ? 0.0 : texture2D(tDetalhe, vChaoXZ * 0.11).r;
        cor = chaoQueimado(cor, vChaoXZ, queimaDx, queimaDy, manchaQueima, grao, 1.0, brasaChao);
      }

      // 4) Neve: cobre o chão; parede vertical (normal.y baixo) não recebe.
      //    O grão empurra a borda, então o contorno é orgânico, nunca degrau
      //    de texel; sem neve (sp.r = 0) a máscara é exatamente 0.
      float neveChao = smoothstep(0.0, 0.35, sp.r * (0.85 + 0.30 * grao)) * faceUp;
      vec3 corNeve = uNeveCor * (1.0 + (grao - 0.5) * uNeveForca);
      corNeve *= 1.0 - 0.18 * umidChao;
      cor = mix(cor, corNeve, neveChao);

      // 5) Pegada: trilha compacta na neve, terra batida FORA da grama. Onde há
      //    grama (máscara 1) a terra não entra: quem abre o caminho são as
      //    cerdas (grama_view.ts), e a pisada só escurece um pouco o chão.
      //    A máscara \`grama\` foi lida no começo.
      float pisadoChao = smoothstep(0.10, 0.55, sp.a) * faceUp * uPegadaForca;
      float trilhaNeve = smoothstep(0.2, 0.6, sp.r);
      vec3 corTerra = uPegadaTerra * (0.85 + 0.30 * grao);
      vec3 corNeveTrilha = uPegadaNeve * (0.85 + 0.30 * grao);
      // Terra: só no terreno sem grama e onde a neve não cobre (a neve tem a
      // própria trilha). Sem grama a soma das duas parcelas devolve o mix
      // original por smoothstep(0.2,0.6,sp.r): nada muda no chão de terra.
      cor = mix(cor, corTerra, pisadoChao * (1.0 - grama) * (1.0 - trilhaNeve));
      cor = mix(cor, corNeveTrilha, pisadoChao * trilhaNeve);
      // A pisada na grama ESCURECE o chão só de leve (a sombra da cerda
      // inclinada nos vãos), nunca pinta de marrom. A cerda inclina sem abrir
      // o chão (grama_view, 2026-12-13): a A7b/A7c escurecia 22% o chão que o
      // corredor descobria; sem corredor, 6% basta.
      cor *= 1.0 - 0.06 * smoothstep(0.02, 0.22, sp.a) * faceUp * grama * (1.0 - trilhaNeve);

      // 6) Sombra de contato do gramado (2026-11-30): onde a máscara diz
      //    grama, o piso escurece 10%. É o que fecha a leitura do carpete como
      //    um tapete com sombra embaixo — nos vãos entre cartões o chão não
      //    pode sair mais claro que a grama. NÃO muda a regra de não virar
      //    terra (essa é a parcela da pegada, acima).
      //    Na clareira de terra (E5) a grama sumiu: sem a sombra dela.
      cor *= 1.0 - 0.10 * grama * (1.0 - terraChao);

      // 7) Tinta sazonal por cima de tudo (outono quente, inverno frio).
      cor *= mix(vec3(1.0), uTinta, uTintaForca);

      diffuseColor.rgb = clamp(cor, 0.0, 1.0);`;

export function criarChao(mat: THREE.Material, cfg: unknown, _nuvens?: NuvensUniforms): Chao {
  // `nuvens` já está no material pelo patch de `nuvens.ts` (a sombra de nuvem
  // continua lá, no `color_fragment`); o parâmetro fica na assinatura para o
  // chamador garantir que os dois patches estão no mesmo material.
  const v = visualDe(cfg);
  const res = resolucaoDe(cfg);
  const origem = origemDe(cfg);

  let splat: THREE.DataTexture | null = null;
  let fonte: Uint8Array | null = null;
  let estacaoTinta = -1;

  const uniforms: ChaoUniforms = {
    tSplat: { value: texturaVazia() },
    tDetalhe: { value: texturaDetalhe() },
    tRestos: { value: texturaRestos() },
    // Escrita pela `grama_view.ts` (a máscara de 1 byte por célula): aqui ela
    // nasce 1×1 preto, que é "sem grama".
    tMascaraGrama: { value: texturaMascaraVazia() },
    uChaoOrigem: { value: new THREE.Vector2(origem.x0, origem.z0) },
    uChaoTam: { value: new THREE.Vector2(LARGURA, ALTURA) },
    uDetalheEscala: { value: v.detalhe.escala },
    uDetalheBase: { value: v.detalhe.base },
    uDetalheForca: { value: v.detalhe.forca },
    uUmidadeCor: { value: new THREE.Vector3(...v.umidade.cor) },
    uUmidadeForca: { value: v.umidade.forca },
    uSerapilheiraCor: { value: new THREE.Vector3(...v.serapilheira.cor) },
    uSerapilheiraForca: { value: v.serapilheira.forca },
    uNeveCor: { value: new THREE.Vector3(...v.neve.cor) },
    uNeveForca: { value: v.neve.forca },
    uPegadaTerra: { value: new THREE.Vector3(...v.pegada.terra) },
    uPegadaNeve: { value: new THREE.Vector3(...v.pegada.neve) },
    uPegadaForca: { value: v.pegada.forca },
    uTinta: { value: new THREE.Vector3(...v.tinta.estacoes[0]) },
    uTintaForca: { value: v.tinta.forca },
    // E5: chão pintado (forças em zero até `configurarEstiloChao`); a grama herda.
    ...uniformsEstiloChao(),
  };

  encadearRemendo(mat, 'chao', (shader) => remendar(shader, {
    uniforms: { ...uniforms, ...UNIFORMES_QUEIMA_CHAO },
    verticeDecl: VERTICE_DECL,
    vertice: [['#include <begin_vertex>', VERTICE_CODIGO]],
    fragmentoDecl: FRAGMENTO_DECL,
    fragmento: [
      ['#include <map_fragment>', FRAGMENTO_CODIGO],
      ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n      totalEmissiveRadiance += brasaChao;'],
    ],
  }));

  const atualizar = (s: Superficie, _clima: EstadoClima | null, estacao: number): void => {
    if (!s || !s.textura) return;

    // Splat: só recria quando a sim é outra; só reenvia quando ela sujou.
    if (!splat || fonte !== s.textura) {
      splat?.dispose();
      splat = texturaSplat(s);
      fonte = s.textura;
      uniforms.tSplat.value = splat;
      for (const fn of ouvintes) fn(s.textura);
    } else if (s.consumirSujo()) {
      splat.needsUpdate = true;
      for (const fn of ouvintes) fn(s.textura);
    }

    // O tamanho em unidades de mundo vem da própria grade (largura/altura de
    // texels ÷ resolução), então trocar o mapa não desalinha o splat.
    (uniforms.uChaoTam.value as THREE.Vector2).set(s.larguraTex / res, s.alturaTex / res);

    // Tinta da estação, com a virada suave (AC10): `estacao` pode ser a
    // posição contínua (`EstadoTempo.posicaoEstacao`), e nos primeiros
    // `dias_de_virada` a tinta vai da estação anterior à atual. Só reescreve
    // o uniform quando a rampa anda 1/512 (nada de passe nem textura novos).
    const { de, para, t } = misturaDeEstacao(estacao, v.tinta.estacoes.length);
    const chave = de * 1024 + Math.round(t * 512);
    if (chave !== estacaoTinta) {
      estacaoTinta = chave;
      const [r1, g1, b1] = v.tinta.estacoes[para];
      (uniforms.uTinta.value as THREE.Vector3).set(...v.tinta.estacoes[de]).lerp(_tintaPara.set(r1, g1, b1), t);
    }

    // Hoje o clima já chega desenhado no splat (R/G/B), então `clima` não
    // muda o desenho; o parâmetro fica para a próxima fatia (brilho de chuva,
    // poeira de verão) sem quebrar o contrato.
  };

  const ouvintes: Array<(textura: Uint8Array) => void> = [];
  return { uniforms, atualizar, aoSubirSplat: (fn) => ouvintes.push(fn) };
}
