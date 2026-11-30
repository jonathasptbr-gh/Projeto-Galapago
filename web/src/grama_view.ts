import * as THREE from 'three';
import type { EstadoClima } from './sim/clima';
import {
  lerFlor,
  lerGrama,
  mascaraGrama,
  medidasDe,
  semearFlores,
  semearTufos,
  type Tufo,
} from './sim/vegetacao';

/**
 * GRAMA VOLUMÉTRICA — a metade de desenho (fatia de 2026-11-29).
 *
 * O operador pediu volume: o chão já tinha cor, grão e splat, mas era uma
 * superfície lisa. Aqui nascem **duas** `InstancedMesh` — os tufos de cerda e as
 * flores da primavera — sem textura nova, sem asset e sem material extra por
 * tufo: dois draw calls no total.
 *
 * A lista de tufos é pura (`sim/vegetacao.ts`, com teste); este arquivo só
 * monta geometria, matriz e patch de shader.
 *
 * O que o shader faz (e por quê):
 *
 * - **abre o caminho**: na BASE do tufo (não no vértice) ele amostra o splat da
 *   superfície e lê `A` (pegada). A cerda encurta (`1 - abre·A`) e a ponta é
 *   empurrada para LONGO do gradiente de `A`: duas amostras a 0,35 unidade, uma
 *   em −x e outra em −z, dão a direção "para fora do caminho". A direção nasce
 *   no MUNDO e é levada para o espaço local pela rotação da instância — o mesmo
 *   truque do vento em `world.ts`, senão cada tufo se abriria para o lado da
 *   sua própria rotação.
 * - **neve encurta e branqueia**: `R` (neve) do splat, lido na base, encurta a
 *   cerda e pinta a ponta de branco.
 * - **umidade escurece**: `G` do splat multiplica a cor.
 * - **vento**: a mesma direção e a mesma força das árvores (`world.wind`), com
 *   `uv.y^1.5` para a base ficar parada e só a ponta balançar.
 * - **cor**: duas cores por estação (`uGramaA`/`uGramaB`, escolhidas pelo hash
 *   da posição) com a base mais escura que a ponta — é isso que dá a leitura de
 *   volume numa malha de triângulos chapados.
 *
 * A máscara de grama (R8, 1 byte por célula) é compartilhada com o chão pelo
 * MESMO objeto de uniforme: `chao.uniforms.tMascaraGrama.value = <aqui>`. É ela
 * que impede a pisada de virar terra na grama (`chao_view.ts`) — na grama a
 * criatura abre caminho, não cava barro.
 *
 * Sem `castShadow`/`receiveShadow` e sem alpha: ~127 mil triângulos pequenos com
 * alpha test custariam mais do que economizam, e o sombreado já vem da normal
 * para cima. Um draw call para os tufos e um para as flores.
 */

/** Os uniforms que o chão publica (o mesmo objeto, não uma cópia). */
export type ChaoUniforms = Record<string, THREE.IUniform>;

export interface Grama {
  /** Grupo com os dois `InstancedMesh` (tufos e flores). */
  mesh: THREE.Object3D;
  /** R8 46×62 (ou o tamanho do mapa), Nearest, `flipY = false`. */
  mascara: THREE.DataTexture;
  /** Liga/desliga flor e troca a paleta da estação. */
  atualizar(estacao: number, clima: EstadoClima | null): void;
  /**
   * Uniformes vivos. O `world.ts` religa `uVentoTime/uVentoDir/uVentoForca`
   * nos MESMOS objetos do vento das árvores: a grama balança junto com a copa.
   */
  uniforms: Record<string, THREE.IUniform>;
  /** Quantos tufos e quantas flores foram semeados (orçamento/relatório). */
  tufos: number;
  flores: number;
}

/** Hash GLSL 2D (o mesmo de `chao_view.ts`/`folhagem_view.ts`). */
const HASH_GLSL = `float hashGrama(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}`;

/**
 * Precisão do jitter em unidade de mundo que o gradiente de `A` enxerga. É uma
 * constante de shader (menos um uniform): 0,35 unidade é meia célula, perto o
 * bastante para a borda do caminho e longe o bastante para o gradiente não
 * virar ruído de texel.
 */
const PASSO_FORA = 0.35;

/** Quanto a cerda é empurrada para fora, no máximo (unidade local ≈ mundo). */
const FORCA_FORA = 0.3;

// --- geometria --------------------------------------------------------------

/**
 * Quatro lâminas triangulares finas em estrela (giros de 45°). Cada lâmina tem
 * base de largura `largura`, ponta num ponto e `uv.y` de 0 (base) a 1 (ponta).
 * A normal é (0,1,0) em todos os vértices: a cerda é iluminada por cima, e o
 * `DoubleSide` não escurece o verso.
 *
 * A geometria já nasce em unidade de MUNDO na largura (`largura`) e em 1 na
 * altura: a matriz da instância leva só a rotação, a escala do tufo e a altura.
 * Assim o deslocamento que o shader soma em `transformed.xz` é lido em unidade
 * de mundo (a escala x/z da instância é ~1), e não em fração de lâmina.
 */
function geometriaTufo(largura: number): THREE.BufferGeometry {
  const meia = Math.max(0.008, largura) * 0.5;
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const LAMINAS = 4;
  for (let i = 0; i < LAMINAS; i++) {
    const a = (i * Math.PI) / 4;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    // Base esquerda, base direita e ponta (a ponta verga um pouco para o lado).
    const curva = 0.22 * (i % 2 === 0 ? 1 : -1);
    const base: [number, number, number][] = [
      [-meia * cos, 0, meia * sin],
      [meia * cos, 0, -meia * sin],
    ];
    const ponta: [number, number, number] = [curva * meia * 2 * cos, 1, -curva * meia * 2 * sin];
    for (const v of [base[0], base[1], ponta]) pos.push(v[0], v[1], v[2]);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
    // uv.x é o quanto a lâmina é larga (não usado); uv.y vai de 0 na base a 1 na ponta.
    uvs.push(0, 0, 1, 0, 0.5, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

/**
 * A flor: um cabinho fino (quadrado vertical de y=0 a 0,99) e dois quadrados
 * cruzados na ponta (y=1,02 a 1,5) — 6 triângulos. A geometria é medida em
 * "unidades de tamanho" (1 = `tamanho` do JSON), então a matriz da instância
 * carrega só `tamanho · escala`.
 *
 * `vHaste` sai do `position.y` no shader (não de um atributo novo): cabinho
 * verde, pétala com a cor sorteada.
 */
function geometriaFlor(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const quad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    n: [number, number, number]
  ) => {
    const vs = [a, b, c, a, c, d];
    for (const v of vs) pos.push(v[0], v[1], v[2]);
    for (let k = 0; k < 6; k++) nor.push(n[0], n[1], n[2]);
    for (let k = 0; k < 6; k++) uvs.push(k % 2, 0);
  };
  const haste = 0.012;
  // Cabinho (plano XY).
  quad([-haste, 0, 0], [haste, 0, 0], [haste, 0.99, 0], [-haste, 0.99, 0], [0, 1, 0]);
  // Duas pétalas cruzadas (plano XY e plano ZY), quadradas e pequenas.
  const r = 0.26;
  quad([-r, 1.02, 0], [r, 1.02, 0], [r, 1.5, 0], [-r, 1.5, 0], [0, 1, 0]);
  quad([0, 1.02, -r], [0, 1.02, r], [0, 1.5, r], [0, 1.5, -r], [0, 1, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

// --- shader da grama --------------------------------------------------------

const GRAMA_VERTICE_DECL = `uniform sampler2D tSplat;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform float uVentoForca;
uniform float uVentoAmp;
uniform float uGramaAbre;
uniform float uGramaEncurta;
varying float vUvY;
varying vec2 vBase;
varying float vNeve;
varying float vUmido;
`;

/**
 * Depois do `begin_vertex` (o `instanceMatrix` só entra no `project_vertex`,
 * então aqui `transformed` ainda é espaço local — é onde o vento do `world.ts`
 * também mexe). Tudo o que depende do chão é lido na BASE do tufo, uma vez por
 * vértice, e não por fragmento.
 */
const GRAMA_VERTICE_CODIGO = `#include <begin_vertex>
      vec3 gramaBase = vec3(0.0);
      mat3 gramaRot = mat3(1.0);
      #ifdef USE_INSTANCING
        gramaBase = instanceMatrix[3].xyz;
        gramaRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
      #endif
      vec3 gramaMundo = (modelMatrix * vec4(gramaBase, 1.0)).xyz;
      vBase = gramaMundo.xz;
      vUvY = uv.y;

      vec2 gramaUv = (gramaMundo.xz - uChaoOrigem) / max(uChaoTam, vec2(0.001));
      vec4 gramaSp = texture2D(tSplat, gramaUv);
      float gramaA = gramaSp.a;
      vNeve = gramaSp.r;
      vUmido = gramaSp.g;

      // "Para fora do caminho": a diferença de A entre a base e um passo em −x
      // e outro em −z (DUAS amostras; o gradiente central gastava quatro). A
      // direção é a mesma — aponta para onde A cai, longe do caminho — e com 4×
      // mais tufos o gargalo virou o VÉRTICE, não o triângulo. Onde A é 0 a
      // diferença é nula e a cerda fica parada.
      vec2 gramaD = vec2(${PASSO_FORA.toFixed(2)}) / max(uChaoTam, vec2(0.001));
      float gramaAx = texture2D(tSplat, gramaUv - vec2(gramaD.x, 0.0)).a;
      float gramaAz = texture2D(tSplat, gramaUv - vec2(0.0, gramaD.y)).a;
      vec2 gramaFora = normalize(vec2(gramaAx - gramaA, gramaAz - gramaA) + vec2(1e-5));
      // A direção nasce no MUNDO e vai para o local pela rotação da instância.
      vec3 foraMundo = vec3(gramaFora.x, 0.0, gramaFora.y);
      vec3 foraLocal = vec3(dot(gramaRot[0], foraMundo), dot(gramaRot[1], foraMundo), dot(gramaRot[2], foraMundo));
      vec2 foraXZ = length(foraLocal.xz) > 1e-5 ? normalize(foraLocal.xz) : vec2(0.0);

      // Neve encurta; a pegada abre (deita a cerda) e empurra a ponta para fora.
      transformed.y *= 1.0 - uGramaEncurta * smoothstep(0.2, 0.6, vNeve);
      transformed.y *= 1.0 - uGramaAbre * gramaA;
      transformed.xz += foraXZ * (${FORCA_FORA.toFixed(2)} * gramaA * uv.y);

      // Vento: mesma direção e mesma força das árvores; só a ponta anda.
      vec3 ventoMundo = vec3(uVentoDir.x, 0.0, uVentoDir.y);
      vec3 ventoLocal = vec3(dot(gramaRot[0], ventoMundo), dot(gramaRot[1], ventoMundo), dot(gramaRot[2], ventoMundo));
      vec2 dirVento = length(ventoLocal.xz) > 1e-4 ? normalize(ventoLocal.xz) : vec2(0.0);
      float forcaGrama = clamp((uVentoForca - 0.35) / 1.2, 0.0, 1.0);
      float ondaGrama = 0.75 + 0.25 * sin(uVentoTime * 1.0 + gramaBase.x * 0.45 + gramaBase.z * 0.33);
      transformed.xz += dirVento * (uVentoAmp * forcaGrama * ondaGrama * pow(uv.y, 1.5));`;

const GRAMA_FRAGMENTO_DECL = `uniform sampler2D tDetalhe;
uniform vec3 uGramaA;
uniform vec3 uGramaB;
uniform float uGramaMolhado;
varying float vUvY;
varying vec2 vBase;
varying float vNeve;
varying float vUmido;
${HASH_GLSL}
`;

/**
 * Depois do `color_fragment`. A base entra mais escura que a ponta — o
 * gradiente vertical é o que faz 4 triângulos chapados lerem como volume. A
 * neve só branqueia a PONTA (`smoothstep(0.45, 0.95, uv.y)`), então o tufo
 * parece enterrado na neve, não pintado de branco.
 */
const GRAMA_FRAGMENTO_CODIGO = `#include <color_fragment>
      // O grão do chão (a MESMA textura de detalhe) quebra a cor chapada.
      float gramaGrao = texture2D(tDetalhe, vBase * 0.45).r;
      float gramaHash = hashGrama(vBase);
      vec3 corGrama = mix(uGramaA, uGramaB, gramaHash) * (0.6 + 0.4 * vUvY);
      corGrama *= 0.86 + 0.28 * gramaGrao;
      corGrama *= 1.0 - uGramaMolhado * vUmido;
      corGrama = mix(
        corGrama,
        vec3(0.93, 0.96, 1.0),
        smoothstep(0.45, 0.95, vUvY) * smoothstep(0.15, 0.5, vNeve) * 0.9
      );
      diffuseColor.rgb *= corGrama;`;

// --- shader da flor ---------------------------------------------------------

const FLOR_VERTICE_DECL = `uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform float uVentoForca;
uniform float uFlorVento;
uniform float uFlor;
varying float vHaste;
varying vec2 vFlorBase;
`;

const FLOR_VERTICE_CODIGO = `#include <begin_vertex>
      // Cabinhi (y < 1) x pétala (y >= 1.02): separa o verde da cor sorteada.
      vHaste = step(position.y, 1.01);
      vec3 florBase = vec3(0.0);
      mat3 florRot = mat3(1.0);
      #ifdef USE_INSTANCING
        florBase = instanceMatrix[3].xyz;
        florRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
      #endif
      vFlorBase = (modelMatrix * vec4(florBase, 1.0)).xz;
      // Fora da primavera uFlor é 0 e a flor inteira colapsa na base: os
      // triângulos ficam degenerados e não chegam a rasterizar.
      transformed *= uFlor;
      vec3 ventoMundo = vec3(uVentoDir.x, 0.0, uVentoDir.y);
      vec3 ventoLocal = vec3(dot(florRot[0], ventoMundo), dot(florRot[1], ventoMundo), dot(florRot[2], ventoMundo));
      vec2 dirVento = length(ventoLocal.xz) > 1e-4 ? normalize(ventoLocal.xz) : vec2(0.0);
      float forcaFlor = clamp((uVentoForca - 0.35) / 1.2, 0.0, 1.0);
      transformed.xz += dirVento
        * (uFlorVento * uFlor * forcaFlor * pow(max(position.y, 0.0) / 1.5, 1.5));`;

const FLOR_FRAGMENTO_DECL = `uniform vec3 uFlorA;
uniform vec3 uFlorB;
uniform vec3 uFlorC;
varying float vHaste;
varying vec2 vFlorBase;
${HASH_GLSL}
`;

const FLOR_FRAGMENTO_CODIGO = `#include <color_fragment>
      float florHash = hashGrama(vFlorBase);
      vec3 corFlor = florHash < 0.34 ? uFlorA : (florHash < 0.67 ? uFlorB : uFlorC);
      corFlor *= 0.9 + 0.1 * (1.0 - vHaste);
      vec3 corHaste = vec3(0.30, 0.45, 0.20);
      diffuseColor.rgb *= mix(corFlor, corHaste, vHaste);`;

// --- textura ----------------------------------------------------------------

/** Máscara R8 1 byte por célula; `Nearest` porque é máscara, não imagem. */
function texturaMascara(bytes: Uint8Array, largura: number, altura: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(
    bytes,
    Math.max(1, largura),
    Math.max(1, altura),
    THREE.RedFormat,
    THREE.UnsignedByteType
  );
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  // Linha de 46 bytes não é múltipla de 4: com o alinhamento padrão o WebGL
  // completaria a linha e a máscara sairia deslocada.
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/** O canto do mundo que o chão usa (o mesmo `uChaoOrigem`), com reserva. */
function origemDoChao(chao: ChaoUniforms, padrao: [number, number]): [number, number] {
  const v = chao?.uChaoOrigem?.value as THREE.Vector2 | undefined;
  if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) return [v.x, v.y];
  return [padrao[0], padrao[1]];
}

/**
 * Cria a grama da cena.
 *
 * `celulas` é o mapa de símbolos (`cena.mundo.celulas` / `mundo.celulas`);
 * `chao` são os uniforms VIVOS do `chao_view` (splat, canto e tamanho do mundo
 * entram por referência — nada é copiado) e recebe de volta a máscara em
 * `tMascaraGrama`. `cfg` é o `dados/superficie.json` inteiro (seção `visual`).
 */
export function criarGrama(celulas: string[], chao: ChaoUniforms, cfg: unknown): Grama {
  const g = lerGrama(cfg);
  const f = lerFlor(cfg);

  const { largura, altura } = medidasDe(celulas);
  const bytes = mascaraGrama(celulas);
  const mascara = texturaMascara(bytes.length ? bytes : new Uint8Array(1), largura, altura);

  // O canto do mundo vem do chão: a máscara e o splat têm de cair no mesmo
  // lugar, senão a grama abre caminho no lugar errado.
  const origem = origemDoChao(chao, g.origem);
  g.origem = origem;
  f.origem = origem;

  const tufos = semearTufos(bytes, largura, altura, g);
  const flores = semearFlores(bytes, largura, altura, f);

  const uniforms: Record<string, THREE.IUniform> = {
    // Do chão, por REFERÊNCIA: o splat sobe em `chao.atualizar` e a grama vê.
    tSplat: chao.tSplat ?? { value: null },
    tDetalhe: chao.tDetalhe ?? { value: null },
    uChaoOrigem: chao.uChaoOrigem ?? { value: new THREE.Vector2(origem[0], origem[1]) },
    uChaoTam: chao.uChaoTam ?? { value: new THREE.Vector2(largura, altura) },
    // Vento: o `world.ts` troca estes três pelos objetos do vento das árvores.
    uVentoTime: { value: 0 },
    uVentoDir: { value: new THREE.Vector2(1, 0.18).normalize() },
    uVentoForca: { value: 0.38 },
    uVentoAmp: { value: g.vento },
    uGramaAbre: { value: g.abre },
    uGramaEncurta: { value: g.neve_encurta },
    uGramaMolhado: { value: g.molhado_escurece },
    uGramaA: { value: new THREE.Vector3(...g.cores[0][0]) },
    uGramaB: { value: new THREE.Vector3(...g.cores[0][1]) },
    // Flores.
    uFlor: { value: 1 },
    uFlorVento: { value: Math.max(0.01, f.tamanho * 1.2) },
    uFlorA: { value: new THREE.Vector3(...f.cores[0]) },
    uFlorB: { value: new THREE.Vector3(...(f.cores[1] ?? f.cores[0])) },
    uFlorC: { value: new THREE.Vector3(...(f.cores[2] ?? f.cores[0])) },
  };

  // O chão compartilha a máscara pelo MESMO objeto de uniform (o `chao_view`
  // já criou um 1×1 preto): trocar aqui o `.value` basta, sem recriar nada.
  if (chao.tMascaraGrama) chao.tMascaraGrama.value = mascara;
  else chao.tMascaraGrama = { value: mascara };

  const matGrama = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  matGrama.name = 'grama';
  matGrama.onBeforeCompile = (shader) => {
    for (const nome of Object.keys(uniforms)) shader.uniforms[nome] = uniforms[nome];
    shader.vertexShader = GRAMA_VERTICE_DECL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', GRAMA_VERTICE_CODIGO);
    shader.fragmentShader = GRAMA_FRAGMENTO_DECL + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      GRAMA_FRAGMENTO_CODIGO
    );
  };
  matGrama.customProgramCacheKey = () => 'grama';

  const matFlor = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  matFlor.name = 'flor';
  matFlor.onBeforeCompile = (shader) => {
    for (const nome of Object.keys(uniforms)) shader.uniforms[nome] = uniforms[nome];
    shader.vertexShader = FLOR_VERTICE_DECL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', FLOR_VERTICE_CODIGO);
    shader.fragmentShader = FLOR_FRAGMENTO_DECL + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      FLOR_FRAGMENTO_CODIGO
    );
  };
  matFlor.customProgramCacheKey = () => 'flor';

  const grupo = new THREE.Group();
  grupo.name = 'grama';

  const geoGrama = geometriaTufo(g.largura);
  const malhaTufos = new THREE.InstancedMesh(geoGrama, matGrama, Math.max(1, tufos.length));
  malhaTufos.count = tufos.length;
  malhaTufos.name = 'tufos';
  malhaTufos.castShadow = false;
  malhaTufos.receiveShadow = false;
  // As posições são fixas e o conjunto cobre o mapa inteiro: o culling por
  // instância só gastaria CPU e erraria (a matriz não sai do lugar).
  malhaTufos.frustumCulled = false;

  const posicao = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const escala = new THREE.Vector3();
  const matriz = new THREE.Matrix4();
  const eixoY = new THREE.Vector3(0, 1, 0);

  const alturaDe = (t: Tufo): number => g.altura[0] + (g.altura[1] - g.altura[0]) * ((t.escala - 0.8) / 0.45);
  for (let i = 0; i < tufos.length; i++) {
    const t = tufos[i];
    posicao.set(t.x, 0, t.z);
    quaternion.setFromAxisAngle(eixoY, t.giro);
    escala.set(t.escala, Math.max(0.02, alturaDe(t)), t.escala);
    matriz.compose(posicao, quaternion, escala);
    malhaTufos.setMatrixAt(i, matriz);
  }
  malhaTufos.instanceMatrix.needsUpdate = true;
  grupo.add(malhaTufos);

  const geoFlor = geometriaFlor();
  const malhaFlores = new THREE.InstancedMesh(geoFlor, matFlor, Math.max(1, flores.length));
  malhaFlores.count = flores.length;
  malhaFlores.name = 'flores';
  malhaFlores.castShadow = false;
  malhaFlores.receiveShadow = false;
  malhaFlores.frustumCulled = false;
  for (let i = 0; i < flores.length; i++) {
    const fl = flores[i];
    const s = Math.max(0.02, f.tamanho * fl.escala);
    posicao.set(fl.x, 0, fl.z);
    quaternion.setFromAxisAngle(eixoY, fl.giro);
    escala.set(s, s, s);
    matriz.compose(posicao, quaternion, escala);
    malhaFlores.setMatrixAt(i, matriz);
  }
  malhaFlores.instanceMatrix.needsUpdate = true;
  grupo.add(malhaFlores);

  // --- atualização ---------------------------------------------------------

  let estacaoAtual = -1;
  const atualizar = (estacao: number, clima: EstadoClima | null): void => {
    const total = g.cores.length;
    const est = Number.isFinite(estacao) ? Math.min(total - 1, Math.max(0, Math.floor(estacao))) : 0;
    if (est !== estacaoAtual) {
      estacaoAtual = est;
      const [a, b] = g.cores[est];
      (uniforms.uGramaA.value as THREE.Vector3).set(a[0], a[1], a[2]);
      (uniforms.uGramaB.value as THREE.Vector3).set(b[0], b[1], b[2]);
    }
    // Flores: só na primavera (estação 0) e nunca com neve no ar — a neve já
    // chega no splat, mas uma flor branca abrindo no meio da nevada seria
    // mentira. Fora disso o `uFlor` zera e o triângulo colapsa.
    const neveAgora = clima && Number.isFinite(clima.neve) ? Math.max(0, clima.neve) : 0;
    uniforms.uFlor.value = est === 0 && neveAgora < 0.15 ? 1 : 0;
  };

  // Estado inicial (primavera): a grama já nasce colorida antes do primeiro
  // quadro, igual ao chão, que começa com a tinta da primavera.
  atualizar(0, null);

  return {
    mesh: grupo,
    mascara,
    atualizar,
    uniforms,
    tufos: tufos.length,
    flores: flores.length,
  };
}
