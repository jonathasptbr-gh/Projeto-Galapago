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
import type { EstiloAgua } from './estilo';

/** Profundidade abaixo da qual a célula conta como seca para o desenho. */
export const LIMIAR_POCA = 0.002;
/** Profundidade (unidades) a partir da qual a cobertura é total. */
export const PROF_CHEIA = 0.03;
/** Folga da película acima do chão (evita disputa de profundidade com a malha). */
export const PELICULA = 0.012;

const RASA = new THREE.Color('#4f9bc0');
const FUNDA = new THREE.Color('#245f86');

// Os dois materiais (rio fixo por chunk e grade editável) dividem estes
// uniformes. A animação corre na GPU, sem reconstruir malha a cada quadro.
const luzAgua = {
  uAguaTempo: { value: 0 },
  uAguaLuz: { value: new THREE.Color(1, 1, 1) },
  uAguaSol: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
  uAguaCeu: { value: new THREE.Color('#8eabc1') },
  uAguaCamera: { value: new THREE.Vector3(0, 20, 10) },
  // ESTILO NOVO (E6): 0 = a água de antes, idêntica; 1 = paleta nova. A cor
  // do vértice está na reta rasa→funda da malha; cada material informa seus
  // extremos antigos para recuperar a profundidade sem recompilar nem refazer
  // malha na troca de estilo.
  uAguaEstilo: { value: 0 },
  uAguaRasa: { value: RASA.clone() },
  uAguaFunda: { value: FUNDA.clone() },
  uAguaEspuma: { value: new THREE.Color(0.62, 0.79, 0.83) },
  uAguaEspumaForca: { value: 0.22 },
  uAguaReflexo: { value: 1 },
};

const ESPUMA_ANTIGA = new THREE.Color(0.62, 0.79, 0.83);
let estiloAgua: EstiloAgua | null = null;
let aguaNova = false;

/** Números da água do estilo novo (`dados/estilo.json` → `agua`). */
export function configurarEstiloAgua(e: EstiloAgua): void {
  estiloAgua = e;
  setEstiloAgua(aguaNova);
}

/** Liga a água do estilo novo (todas as poças, rios e lagos dividem). */
export function setEstiloAgua(novo: boolean): void {
  aguaNova = novo;
  const e = novo ? estiloAgua : null;
  luzAgua.uAguaEstilo.value = e ? 1 : 0;
  luzAgua.uAguaRasa.value.set(e ? e.rasa : RASA);
  luzAgua.uAguaFunda.value.set(e ? e.funda : FUNDA);
  luzAgua.uAguaEspuma.value.set(e ? e.espuma : ESPUMA_ANTIGA);
  luzAgua.uAguaEspumaForca.value = e ? e.espumaForca : 0.22;
  luzAgua.uAguaReflexo.value = e ? e.reflexo : 1;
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
): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  material.name = 'agua_rasa';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, luzAgua, {
      uAguaRasaAntiga: { value: paletaAntiga[0] },
      uAguaFundaAntiga: { value: paletaAntiga[1] },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vAguaXZ;\nvarying vec3 vAguaMundo;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vAguaMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vAguaXZ = vAguaMundo.xz;',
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
uniform float uAguaEstilo;
uniform vec3 uAguaRasaAntiga;
uniform vec3 uAguaFundaAntiga;
uniform vec3 uAguaRasa;
uniform vec3 uAguaFunda;
uniform vec3 uAguaEspuma;
uniform float uAguaEspumaForca;
uniform float uAguaReflexo;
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
    // Estilo novo: a profundidade sai da posição da cor na reta antiga e
    // escolhe entre a rasa e a funda novas.
    vec3 eixoAgua = uAguaFundaAntiga - uAguaRasaAntiga;
    float profCor = clamp(dot(diffuseColor.rgb - uAguaRasaAntiga, eixoAgua) / max(1e-5, dot(eixoAgua, eixoAgua)), 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(uAguaRasa, uAguaFunda, profCor), uAguaEstilo);
    float n = aguaRuido(vAguaXZ * 1.1) * 0.7 + aguaRuido(vAguaXZ * 2.9) * 0.3;
    float borda = smoothstep(0.06, 0.36, cobertura + (n - 0.5) * 0.24);
    // Brilho de contato com terra/pedra: acompanha o recorte, nunca vira
    // uma fita reta. Duas oscilações lentas custam menos que outra textura.
    float contato = smoothstep(0.12, 0.42, cobertura) *
                    (1.0 - smoothstep(0.64, 0.95, cobertura));
    float marola = 0.5 + 0.5 * sin(vAguaXZ.x * 2.1 + vAguaXZ.y * 1.4 - uAguaTempo * 0.8 + n * 2.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, uAguaEspuma, contato * marola * uAguaEspumaForca);
    diffuseColor.a = borda * (0.40 + 0.50 * cobertura);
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
  outgoingLight = mix(outgoingLight, uAguaCeu * luzSuperficie,
                      (0.08 + fresnelAgua * 0.38) * uAguaReflexo * diffuseColor.a);
  float reflexoSol = pow(max(0.0, dot(reflect(-normalize(uAguaSol), normalAgua), vistaAgua)), 42.0);
  float cintilacao = smoothstep(0.52, 0.98,
    sin(vAguaXZ.x * 2.1 + vAguaXZ.y * 0.7 - uAguaTempo * 0.9) *
    sin(vAguaXZ.x * 0.8 - vAguaXZ.y * 1.9 + uAguaTempo * 0.65));
  outgoingLight += uAguaLuz * (0.18 * reflexoSol + 0.035 * cintilacao)
                   * diffuseColor.a;`,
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
  mesh.renderOrder = 2;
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
