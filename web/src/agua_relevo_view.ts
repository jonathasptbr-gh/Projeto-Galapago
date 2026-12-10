/** Lâmina temporária da água da simulação (chuva, emissão do corpo, escorrimento) sobre o
 * relevo do jogo, e o material de borda orgânica que ela divide com os lagos.
 *
 * Correção visual (2026-12-03, operador): a versão da T5 desenhava cada célula
 * molhada como um quadrado HORIZONTAL próprio, na altura média dela. Em encosta
 * as células vizinhas viravam degraus, cada plano atravessava o chão inclinado
 * e era cortado em linha reta — lâminas quadradas deslizando pelo terreno.
 *
 * Agora:
 * - a malha usa a MESMA treliça do terreno (2 vértices por célula, diagonal
 *   NW–SE) e os vértices são compartilhados entre células;
 * - a profundidade e o nível são interpolados entre os CENTROS das células
 *   (bilinear), então a água varia de vértice em vértice, não de célula em
 *   célula;
 * - a altura de cada vértice é `max(chão + película, min(nível, chão +
 *   profundidade))`: a água parada fica plana no nível dela e a que escorre
 *   acompanha a encosta logo acima do chão — nada flutua além da própria
 *   profundidade, nada é cortado em degrau;
 * - a cobertura (0..1) sai da profundidade e o fragmento recorta a borda com
 *   ruído de mundo, em vez do contorno quadrado da célula.
 *
 * O mar continua com a sua malha/textura por chunk.
 */
import * as THREE from 'three';
import type { Agua } from './sim/agua';
import { alturaChao } from './sim/mapa/altura_jogo';
import type { MapaGerado } from './sim/mapa/janela';
import { RESOLUCAO_RELEVO, aguaFixaEm } from './sim/mapa/relevo';
import { pesoAguaEditavel, type CampoEditavel } from './sim/mapa/edicao_relevo';
import { ESTILO_PADRAO, type EstiloAgua } from './estilo';

/** Profundidade abaixo da qual a célula conta como seca para o desenho. */
export const LIMIAR_POCA = 0.002;
/** Profundidade (unidades) a partir da qual a cobertura é total. */
export const PROF_CHEIA = 0.03;
/** Folga da película acima do chão (evita disputa de profundidade com a malha). */
export const PELICULA = 0.012;

const RASA = new THREE.Color('#4f9bc0');
const FUNDA = new THREE.Color('#245f86');
/** Desvio da refração (fração da tela) por unidade de `refracao` e de inclinação da onda. */
const FORCA_REFRACAO = 0.12;

// Os dois materiais (rio fixo por chunk e grade editável) dividem estes
// uniformes. A animação corre na GPU, sem reconstruir malha a cada quadro.
const luzAgua = {
  uAguaTempo: { value: 0 },
  uAguaLuz: { value: new THREE.Color(1, 1, 1) },
  uAguaSol: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
  uAguaCeu: { value: new THREE.Color('#8eabc1') },
  uAguaCamera: { value: new THREE.Vector3(0, 20, 10) },
  // A cor do vértice codifica a profundidade na reta rasa→funda da malha;
  // cada material informa os extremos próprios (poça ≠ lago).
  uAguaRasa: { value: new THREE.Color(ESTILO_PADRAO.agua.rasa) },
  uAguaFunda: { value: new THREE.Color(ESTILO_PADRAO.agua.funda) },
  uAguaEspuma: { value: new THREE.Color(ESTILO_PADRAO.agua.espuma) },
  uAguaEspumaForca: { value: ESTILO_PADRAO.agua.espumaForca },
  uAguaReflexo: { value: ESTILO_PADRAO.agua.reflexo },
  // Transparência e profundidade (A2): a cena opaca copiada antes da primeira
  // lâmina (`copiarFundoAgua`), o tamanho dela em pixels e a absorção por
  // unidade de caminho na água (r, g, b).
  tAguaFundo: { value: null as THREE.Texture | null },
  uAguaTela: { value: new THREE.Vector2(1, 1) },
  uAguaRefracao: { value: 0 },
  uAguaRefracaoForca: { value: ESTILO_PADRAO.agua.refracao * FORCA_REFRACAO },
  uAguaAbsorcao: { value: new THREE.Vector3(...ESTILO_PADRAO.agua.absorcao) },
  uAguaCausticas: { value: ESTILO_PADRAO.agua.causticas },
};

/**
 * Fundo da água (A2): a `Pipeline` guarda a textura no tamanho do alvo da cena
 * e zera `copiado` a cada quadro; a primeira lâmina de lago desenhada copia ali
 * o que já está no alvo (a cena opaca), uma vez por quadro.
 */
export interface FundoAgua {
  textura: THREE.FramebufferTexture;
  copiado: boolean;
}
let fundoAgua: FundoAgua | null = null;
let refracaoLigada = true;
let causticasEstilo = ESTILO_PADRAO.agua.causticas;
let causticasLigadas = true;

export function ligarFundoAgua(f: FundoAgua | null): void {
  fundoAgua = f;
}

/** Perfil de qualidade: a refração só no ALTA; as cáusticas cortam no BAIXA. Só uniforms. */
export function configurarQualidadeAgua(refracao: boolean, causticas: boolean): void {
  refracaoLigada = refracao;
  causticasLigadas = causticas;
  luzAgua.uAguaCausticas.value = causticas ? causticasEstilo : 0;
  if (!refracao) luzAgua.uAguaRefracao.value = 0;
}

/**
 * `onBeforeRender` das lâminas de lago/rio: na primeira do quadro, copia o alvo
 * atual (só a cena opaca e o que veio antes) para o fundo. Fora do alvo da
 * cena (tamanho diferente), desliga a refração naquele desenho.
 */
export function copiarFundoAgua(renderer: THREE.WebGLRenderer): void {
  const f = fundoAgua;
  const alvo = renderer.getRenderTarget();
  const img = f?.textura.image as { width: number; height: number } | undefined;
  if (!f || !img || !refracaoLigada || !alvo || alvo.width !== img.width || alvo.height !== img.height) {
    luzAgua.uAguaRefracao.value = 0;
    return;
  }
  if (!f.copiado) {
    renderer.copyFramebufferToTexture(f.textura);
    f.copiado = true;
    luzAgua.tAguaFundo.value = f.textura;
    luzAgua.uAguaTela.value.set(img.width, img.height);
  }
  luzAgua.uAguaRefracao.value = 1;
}

/** Paleta da água (`dados/estilo.json` → `agua`), compartilhada pelas poças, rios e lagos. */
export function configurarEstiloAgua(e: EstiloAgua): void {
  luzAgua.uAguaRasa.value.set(e.rasa);
  luzAgua.uAguaFunda.value.set(e.funda);
  luzAgua.uAguaEspuma.value.set(e.espuma);
  luzAgua.uAguaEspumaForca.value = e.espumaForca;
  luzAgua.uAguaReflexo.value = e.reflexo;
  luzAgua.uAguaRefracaoForca.value = e.refracao * FORCA_REFRACAO;
  luzAgua.uAguaAbsorcao.value.set(...e.absorcao);
  causticasEstilo = e.causticas;
  luzAgua.uAguaCausticas.value = causticasLigadas ? e.causticas : 0;
}

export function atualizarLuzDaAgua(
  tempo: number, luz: THREE.Color, sol: THREE.Vector3,
  ceu: THREE.Color, camera: THREE.Vector3,
): void {
  luzAgua.uAguaTempo.value = tempo;
  luzAgua.uAguaLuz.value.copy(luz);
  luzAgua.uAguaSol.value.copy(sol);
  luzAgua.uAguaCeu.value.copy(ceu);
  luzAgua.uAguaCamera.value.copy(camera);
}

function suave(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Material da água rasa (poças e lagos): Lambert com cor por vértice, onde o
 * alfa do vértice é a COBERTURA 0..1. O fragmento soma um ruído de mundo à
 * cobertura e recorta a borda com uma rampa curta: a margem fica irregular e
 * macia, e o miolo fica com a transparência da profundidade.
 */
export function materialAguaRasa(
  /** Extremos exatos das cores gravadas na malha (lagos e poças diferem). */
  paletaAntiga: readonly [THREE.Color, THREE.Color] = [RASA, FUNDA],
  /**
   * Água A1: a malha traz `margemAgua` (distância com sinal à margem, ver
   * `sim/agua_margem`) — água inteira até a beira, linha d'água nítida com
   * espuma fina e transparência pela profundidade. Sem isto (poças da
   * simulação), a borda continua saindo da cobertura.
   */
  opcoes: { contorno?: boolean } = {},
): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    // Só a face de cima: a lâmina nunca é vista por baixo, e a dupla face
    // transparente desenhava duas passadas com ordem instável.
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  material.name = opcoes.contorno ? 'agua_contorno' : 'agua_rasa';
  if (opcoes.contorno) material.defines = { AGUA_CONTORNO: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, luzAgua, {
      uAguaRasaAntiga: { value: paletaAntiga[0] },
      uAguaFundaAntiga: { value: paletaAntiga[1] },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
varying vec2 vAguaXZ;
varying vec3 vAguaMundo;
#ifdef AGUA_CONTORNO
attribute float margemAgua;
attribute float profAgua;
varying float vMargemAgua;
varying float vProfAgua;
#endif`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vAguaMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vAguaXZ = vAguaMundo.xz;
#ifdef AGUA_CONTORNO
  vMargemAgua = margemAgua;
  vProfAgua = profAgua;
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vAguaXZ;
varying vec3 vAguaMundo;
uniform float uAguaTempo;
uniform vec3 uAguaLuz;
uniform vec3 uAguaSol;
uniform vec3 uAguaCeu;
uniform vec3 uAguaCamera;
uniform vec3 uAguaRasaAntiga;
uniform vec3 uAguaFundaAntiga;
uniform vec3 uAguaRasa;
uniform vec3 uAguaFunda;
uniform vec3 uAguaEspuma;
uniform float uAguaEspumaForca;
uniform float uAguaReflexo;
uniform sampler2D tAguaFundo;
uniform vec2 uAguaTela;
uniform float uAguaRefracao;
uniform float uAguaRefracaoForca;
uniform vec3 uAguaAbsorcao;
uniform float uAguaCausticas;
float aguaEspumaLinha = 0.0;
#ifdef AGUA_CONTORNO
varying float vMargemAgua;
varying float vProfAgua;
float aguaCobertura = 1.0;
#endif
float aguaHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float aguaRuido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(aguaHash(i), aguaHash(i + vec2(1.0, 0.0)), u.x),
             mix(aguaHash(i + vec2(0.0, 1.0)), aguaHash(i + vec2(1.0, 1.0)), u.x), u.y);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  {
    float cobertura = diffuseColor.a;
    // A profundidade sai da posição da cor na reta codificada na malha e
    // escolhe entre a cor rasa e a funda da paleta.
    vec3 eixoAgua = uAguaFundaAntiga - uAguaRasaAntiga;
    float profCor = clamp(dot(diffuseColor.rgb - uAguaRasaAntiga, eixoAgua) / max(1e-5, dot(eixoAgua, eixoAgua)), 0.0, 1.0);
    diffuseColor.rgb = mix(uAguaRasa, uAguaFunda, profCor);
    float n = aguaRuido(vAguaXZ * 1.1) * 0.7 + aguaRuido(vAguaXZ * 2.9) * 0.3;
#ifdef AGUA_CONTORNO
    // Cristalino (A1): a margem é a linha onde o plano encontra o chão; o
    // ruído só a empurra um pouco para dentro (quebra trechos retos).
    float dMargem = vMargemAgua - (n - 0.45) * 0.3;
    float recorte = smoothstep(-0.02, 0.05, dMargem);
    // Espuma fina: uma linha nítida na beira e uma marola que vai e volta.
    float linha = 1.0 - smoothstep(0.05, 0.12 + 0.06 * n, dMargem);
    float vaivem = 0.24 + 0.05 * sin(uAguaTempo * 0.9 + n * 5.0);
    float marolaBeira = exp(-pow((dMargem - vaivem) / 0.035, 2.0)) * 0.3;
    aguaEspumaLinha = clamp(linha + marolaBeira, 0.0, 1.0) * clamp(uAguaEspumaForca * 2.0, 0.0, 1.0);
    // A2: a cor do vértice segue como a luz espalhada no corpo d'água; o
    // fundo, a absorção e a espuma entram depois da luz (outgoingLight).
    aguaCobertura = recorte * cobertura;
    diffuseColor.a = aguaCobertura;
#else
    float borda = smoothstep(0.06, 0.36, cobertura + (n - 0.5) * 0.24);
    // Brilho de contato com terra/pedra: acompanha o recorte, nunca vira
    // uma fita reta. Duas oscilações lentas custam menos que outra textura.
    float contato = smoothstep(0.12, 0.42, cobertura) *
                    (1.0 - smoothstep(0.64, 0.95, cobertura));
    float marola = 0.5 + 0.5 * sin(vAguaXZ.x * 2.1 + vAguaXZ.y * 1.4 - uAguaTempo * 0.8 + n * 2.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, uAguaEspuma, contato * marola * uAguaEspumaForca);
    diffuseColor.a = borda * (0.40 + 0.50 * cobertura);
#endif
  }`,
      )
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
  // Reflexo aproximado do céu/luminar: sem render target, tela extra ou
  // deslocamento da altura geométrica (a linha d'água segue o chão).
  vec3 vistaAgua = normalize(uAguaCamera - vAguaMundo);
  vec3 normalAgua = normalize(vec3(
    0.055 * sin(vAguaXZ.x * 1.7 + vAguaXZ.y * 0.8 - uAguaTempo * 1.0),
    1.0,
    0.045 * sin(vAguaXZ.x * 0.9 - vAguaXZ.y * 1.6 + uAguaTempo * 0.72)
  ));
  float luzSuperficie = clamp(max(uAguaLuz.r, max(uAguaLuz.g, uAguaLuz.b)), 0.0, 1.0);
  float fresnelAgua = pow(1.0 - max(0.0, dot(normalAgua, vistaAgua)), 3.0);
  // A espuma é branca e fosca: nem reflexo de céu nem brilho por cima dela.
  float semEspuma = 1.0 - aguaEspumaLinha;
#ifdef AGUA_CONTORNO
  {
    // Transparência e profundidade (A2). Lei de Beer por canal: o vermelho
    // some primeiro, então o raso deixa o leito em verde-água e o fundo fica
    // azul. O caminho da luz alonga com a inclinação da vista.
    vec3 irradAgua = outgoingLight / max(diffuseColor.rgb, vec3(1e-3));
    float profAgua = max(vProfAgua, 0.0);
    vec3 transm = exp(-uAguaAbsorcao * (profAgua / max(0.35, vistaAgua.y)));
    // Cáusticas: a rede clara onde dois ruídos em deriva se cruzam, no leito
    // raso e só com luz; somem no fundo.
    vec2 pc = vAguaXZ * 3.2 + normalAgua.xz * 2.0;
    float c1 = aguaRuido(pc + vec2(uAguaTempo * 0.21, uAguaTempo * 0.13));
    float c2 = aguaRuido(pc * 1.37 + vec2(-uAguaTempo * 0.17, uAguaTempo * 0.19) + 7.3);
    float caustica = (1.0 - smoothstep(0.0, 0.1, abs(c1 - c2))) *
                     smoothstep(0.01, 0.05, profAgua) * (1.0 - 0.6 * smoothstep(0.2, 0.6, profAgua)) *
                     uAguaCausticas * luzSuperficie;
    vec3 corpoAgua = outgoingLight;
    float alfaAgua = 1.0;
    if (uAguaRefracao > 0.5) {
      // Refração: o leito (a cena opaca, copiada antes da 1ª lâmina) visto
      // através da superfície ondulada; o desvio cresce com a profundidade.
      // O alfa da cena marca o leito (ALFA_LEITO, gravado pelo chão): só o
      // leito é desviado. O que está acima do leito — o lobo, troncos, a
      // margem — fica onde está; desviar tudo puxava pixels do lobo para a
      // água ao lado, um vulto ondulando no contorno dele.
      vec2 desvio = normalAgua.xz * uAguaRefracaoForca * clamp(profAgua * 5.0, 0.0, 1.0);
      vec2 uvFundo = gl_FragCoord.xy / uAguaTela;
      vec4 fundoAqui = texture2D(tAguaFundo, uvFundo);
      vec4 fundoDesv = texture2D(tAguaFundo, uvFundo + desvio);
      vec3 fundo = mix(fundoAqui.rgb, fundoDesv.rgb, step(fundoAqui.a, 0.5) * step(fundoDesv.a, 0.5));
      fundo *= 1.0 + caustica * 0.65;
      outgoingLight = fundo * transm + corpoAgua * (1.0 - transm);
    } else {
      // MÉDIA/BAIXA: sem cópia da cena; a mistura por alfa faz a absorção
      // média e a cáustica entra como luz somada sobre o leito.
      alfaAgua = clamp(1.0 - dot(transm, vec3(0.3333)), 0.2, 1.0);
      outgoingLight = corpoAgua + irradAgua * caustica * 0.18 * (1.0 - alfaAgua) / alfaAgua;
    }
    outgoingLight = mix(outgoingLight, uAguaEspuma * irradAgua, aguaEspumaLinha);
    diffuseColor.a = max(alfaAgua, aguaEspumaLinha * 0.92) * aguaCobertura;
  }
  float reflexoBase = 0.03;
#else
  float reflexoBase = 0.08;
#endif
  outgoingLight = mix(outgoingLight, uAguaCeu * luzSuperficie,
                      (reflexoBase + fresnelAgua * 0.38) * uAguaReflexo * diffuseColor.a * semEspuma);
  float reflexoSol = pow(max(0.0, dot(reflect(-normalize(uAguaSol), normalAgua), vistaAgua)), 42.0);
  // Cintilação esparsa: produto de dois ruídos que derivam em sentidos
  // diferentes. O produto de dois senos de antes formava uma grade de pontos.
  float faisca = aguaRuido(vAguaXZ * 3.1 + vec2(uAguaTempo * 0.35, -uAguaTempo * 0.22)) *
                 aguaRuido(vAguaXZ * 4.7 + vec2(-uAguaTempo * 0.27, uAguaTempo * 0.31) + 17.3);
  float cintilacao = smoothstep(0.5, 0.8, faisca);
  outgoingLight += uAguaLuz * (0.18 * reflexoSol + 0.04 * cintilacao)
                   * diffuseColor.a * semEspuma;`,
      );
  };
  return material;
}

/**
 * Malha contínua da água da simulação sobre a treliça do relevo. Só entram as
 * células molhadas e o anel em volta delas (onde a borda esmaece). Atributos:
 * posição, normal e cor RGBA (A = cobertura 0..1).
 */
export function geometriaPocas(agua: Agua, mapa: MapaGerado): THREE.BufferGeometry {
  const { largura, altura } = agua;
  const r = RESOLUCAO_RELEVO;
  const [ox, oz] = mapa.origem;
  const selos = (mapa.relevo as CampoEditavel | undefined)?.selos ?? [];
  const molhada = (x: number, z: number): boolean => {
    if (x < 0 || z < 0 || x >= largura || z >= altura) return false;
    const i = z * largura + x;
    // A borda editável precisa amostrar também a água fixa vizinha: sem isso
    // o nível interpolado cai ao chão da última célula (retângulos/degraus).
    return agua.agua[i] > LIMIAR_POCA &&
      (!agua.rios.has(i) || pesoAguaEditavel(selos, ox + x + 0.5, oz + z + 0.5) > 0);
  };

  // Células a desenhar: as molhadas e o anel de uma célula em volta.
  const celulas = new Set<number>();
  for (const i of agua.ativos()) {
    const x = i % largura, z = Math.floor(i / largura);
    if (!molhada(x, z)) continue;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= largura || nz >= altura) continue;
        if (agua.rios.has(nz * largura + nx) && !molhada(nx, nz)) continue;
        celulas.add(nz * largura + nx);
      }
    }
  }

  const pos: number[] = [];
  const cores: number[] = [];
  const cobertura: number[] = [];
  const indices: number[] = [];
  const vertices = new Map<number, number>();
  const ladoTrelica = largura * r + 1;
  const cor = new THREE.Color();

  /** Índice do vértice da treliça local `(u, v)` (em passos de 1/r), criado na 1ª vez. */
  const vertice = (u: number, v: number): number => {
    const chave = v * ladoTrelica + u;
    const existente = vertices.get(chave);
    if (existente !== undefined) return existente;
    const lx = u / r, lz = v / r;
    // Bilinear entre os centros das células (centro da célula k = k + 0,5).
    const fx = lx - 0.5, fz = lz - 0.5;
    const x0 = Math.floor(fx), z0 = Math.floor(fz);
    const tx = fx - x0, tz = fz - z0;
    let prof = 0, nivel = 0, pesoNivel = 0;
    let amostraRio = false;
    for (const [dx, dz, w] of [
      [0, 0, (1 - tx) * (1 - tz)], [1, 0, tx * (1 - tz)],
      [0, 1, (1 - tx) * tz], [1, 1, tx * tz],
    ] as const) {
      if (w <= 0 || !molhada(x0 + dx, z0 + dz)) continue;
      const i = (z0 + dz) * largura + x0 + dx;
      prof += w * agua.agua[i];
      if (mapa.celulas?.[z0 + dz]?.[x0 + dx] === '~') amostraRio = true;
      nivel += w * (agua.chao[i] + agua.agua[i]);
      pesoNivel += w;
    }
    const wx = ox + lx, wz = oz + lz;
    const chao = alturaChao(mapa.relevo, wx, wz, mapa.semente);
    const influencia = selos.length ? pesoAguaEditavel(selos, wx, wz) : 0;
    const fixa = (amostraRio || influencia > 0) ? aguaFixaEm(wx, wz, mapa.semente) : null;
    const mistura = fixa || amostraRio ? influencia : 1;
    // Plana no nível da água parada, mas nunca acima de chão + profundidade
    // interpolada. Na faixa compartilhada, converge para o MESMO nível da
    // malha fixa em vez de criar uma segunda lâmina em outra altura.
    const movel = pesoNivel > 0
      ? Math.max(chao + PELICULA, Math.min(nivel / pesoNivel + 0.004, chao + prof + PELICULA))
      : chao + PELICULA;
    const y = fixa ? movel * mistura + (fixa.nivel + 0.008) * (1 - mistura) : movel;
    const profVisual = fixa ? prof * mistura + Math.max(0, fixa.nivel - chao) * (1 - mistura) : prof;
    const c = suave(LIMIAR_POCA, fixa ? 0.18 : PROF_CHEIA, profVisual) * mistura;
    cor.copy(RASA).lerp(FUNDA, fixa ? Math.min(1, profVisual / 0.6) : suave(0.02, 0.25, profVisual));
    const n = pos.length / 3;
    pos.push(wx, y, wz);
    cores.push(cor.r, cor.g, cor.b, c);
    cobertura.push(c);
    vertices.set(chave, n);
    return n;
  };

  for (const i of celulas) {
    const x = i % largura, z = Math.floor(i / largura);
    for (let sv = 0; sv < r; sv++) {
      for (let su = 0; su < r; su++) {
        const u = x * r + su, v = z * r + sv;
        const a = vertice(u, v), b = vertice(u + 1, v);
        const s = vertice(u, v + 1), d = vertice(u + 1, v + 1);
        if (cobertura[a] + cobertura[b] + cobertura[s] + cobertura[d] <= 0) continue;
        // a→d→b e a→s→d: viradas para cima e na diagonal NW–SE do terreno.
        indices.push(a, d, b, a, s, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cores, 4));
  geo.setIndex(indices);
  if (indices.length) geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Uma lâmina da janela, reescrita só quando a simulação muda de versão. */
export function criarPocas(grupo: THREE.Object3D): {
  atualizar(agua: Agua, mapa: MapaGerado, dt: number): void;
  dispose(): void;
} {
  const material = materialAguaRasa();
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.name = 'pocas_relevo';
  // Ordem fixa: lagos/rios (2) e depois esta lâmina (3), que cobre a faixa
  // compartilhada do rio interativo; sem empate decidido pela distância.
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  grupo.add(mesh);
  let ultimaAgua: Agua | null = null;
  let ultimaVersao = -1;
  let acumulado = 0;
  return {
    atualizar(agua, mapa, dt): void {
      acumulado += Math.max(0, dt);
      if (ultimaAgua === agua && (ultimaVersao === agua.versao || acumulado < 0.1)) return;
      acumulado = 0;
      mesh.geometry.dispose();
      mesh.geometry = geometriaPocas(agua, mapa);
      ultimaAgua = agua;
      ultimaVersao = agua.versao;
    },
    dispose(): void {
      grupo.remove(mesh);
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
