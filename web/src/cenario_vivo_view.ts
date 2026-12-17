import * as THREE from 'three';
import type { JogadorMicro } from './sim/microfauna';
import { GLSL_FLOR_VENTO } from './sim/flor_vento';
import { GLSL_VENTO_PORTE } from './sim/vento_porte';
import { criarUniformesPassagem } from './flora_vento';
import { FLORES_VENTO, uFloresNoVento } from './flores_vento_view';
import type { WindUniforms } from './world';
import type { UniformesVentoPorte } from './pendulo_view';
import { CenarioVivo, DEFS_CENA, type ContextoCena, type MundoCena, type Planta, type Ser } from './sim/cenario_vivo';

/**
 * CENÁRIO VIVO (E3e): o desenho e a ligação. A regra é `sim/cenario_vivo.ts`.
 * Só vida visual, sem sombra, em no máximo CINCO chamadas com teto (a mesma
 * receita do E3d):
 * - **pontos** (`THREE.Points`): de longe, todo ser vira um ponto e cada flor
 *   além de `flor_perto_m` também (a folhagem rasteira de longe some na grama);
 * - **vagalumes** (`THREE.Points` aditivo): sempre pontos, piscando, de
 *   tamanho fixo na tela: na câmera alta um ponto de mundo some (sub-pixel).
 *   R10: cada um é um disco de borda suave (textura minúscula), miolo claro e
 *   halo saturado, piscando mais forte (`vagalume_novo`); o quadrado de antes
 *   (`vagalume_px`) fica no botão VAGALUME: ANTIGO;
 * - **formas** (`InstancedMesh` de icosaedro): de perto, o corpo do esquilo
 *   (corpo e cauda), da libélula e da borboleta;
 * - **asas** (`InstancedMesh` de um quadrado): de perto, as duas asas da
 *   borboleta e da libélula, batendo. R10: borboleta e libélula quase no
 *   tamanho real ("não precisamos de insetos gigantes"), destacadas por cores
 *   mais vivas e um brilho leve (emissão por instância, atributo `brilho`);
 * - **rasteira** (`InstancedMesh` de octaedro): de perto, a cabeça da flor e
 *   a moita da folhagem rasteira, refeitas só quando a lista ou o lado
 *   perto/longe muda. R10: o topo fica DENTRO da grama local
 *   (`flores_na_grama`), meio escondido às vezes; o ponto de longe acompanha.
 * Desligado (CENÁRIO VIVO: OFF), nada roda e nada se desenha.
 */

export interface MundoCenaView extends MundoCena {
  /** Altura visível do chão (ou da água) no ponto (m, mundo). */
  altura(x: number, z: number): number;
  /**
   * Quanto a grama cresce no ponto (1 o normal; maior na beira; abaixo de
   * 0,45 ela não nasce). Sem ele, 1.
   */
  grama?(x: number, z: number): number;
}

/**
 * Botões de TESTES DA VERSÃO: CENÁRIO VIVO liga e desliga tudo; VAGALUME,
 * BORBOLETA e LIBÉLULA comparam o novo (R10: cor e brilho) e o antigo; FLORES
 * compara as flores dentro da grama e acima dela (como antes).
 */
export const ESTILO_CENARIO = { vivo: true, vagalumeNovo: true, borboletaNova: true, libelulaNova: true, floresNaGrama: true };

/** Grama abaixo deste crescer não nasce (o `GRAMA_SOME` do `grama_lote`). */
const GRAMA_SOME = 0.45;

/**
 * Altura do topo da planta acima do chão (m). Na grama (R10): `fracao` (de
 * `h`, 0–1, fixo por planta) da grama local, nunca abaixo de `min_m`; acima
 * (antes): a flor a `alto`, a folhagem rasteira rente ao chão.
 */
export function topoDaPlanta(p: Pick<Planta, 'flor' | 'alto' | 'tam'>, crescer: number, h: number, naGrama: boolean): number {
  if (!naGrama) return p.flor ? p.alto : p.tam * 0.55;
  const g = DEFS_CENA.desenho.flores_na_grama;
  const grama = crescer < GRAMA_SOME ? 0 : g.grama_m * crescer;
  return Math.max(g.min_m, grama * (g.fracao[0] + (g.fracao[1] - g.fracao[0]) * h));
}

/**
 * O disco do vagalume: `n`×`n` RGBA, alfa 1 no meio caindo suave a 0 na
 * borda; a cor vai do `miolo` (claro) no centro ao `halo` (saturado) na
 * metade. O pisca vem do vértice (cinza); o modo aditivo soma pelo alfa.
 */
export function pixelsDiscoSuave(n: number, miolo = 0xffffff, halo = 0xffffff): Uint8Array {
  const px = new Uint8Array(n * n * 4);
  // Bytes sRGB direto do hex (a textura é sRGB; `THREE.Color` linearizaria).
  const rgb = (h: number): { r: number; g: number; b: number } => ({ r: ((h >> 16) & 255) / 255, g: ((h >> 8) & 255) / 255, b: (h & 255) / 255 });
  const cm = rgb(miolo), ch = rgb(halo);
  const r = n / 2;
  const suave = (a: number, b: number, v: number): number => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
      const a = 1 - suave(0.2, 1, d);
      const k = suave(0.15, 0.55, d);
      const i = (y * n + x) * 4;
      px[i] = Math.round((cm.r + (ch.r - cm.r) * k) * 255);
      px[i + 1] = Math.round((cm.g + (ch.g - cm.g) * k) * 255);
      px[i + 2] = Math.round((cm.b + (ch.b - cm.b) * k) * 255);
      px[i + 3] = Math.round(a * 255);
    }
  }
  return px;
}

export interface CenarioVivoView {
  quadro(dt: number, j: JogadorMicro, ctx: ContextoCena, m: MundoCenaView, fugindo: readonly { x: number; z: number }[]): void;
  chamar(x: number, z: number, m: MundoCenaView, noite: boolean): number;
  readonly sim: CenarioVivo;
  estado(): Record<string, unknown>;
}

const MAX = DEFS_CENA.populacao.max + 16;
const MAX_PLANTAS = DEFS_CENA.manchas.max_plantas;
const MAX_PONTOS = MAX + MAX_PLANTAS;
const MAX_FORMAS = MAX * 2;
const MAX_ASAS = MAX * 2;
const CORES_BORBOLETA = [0xf4f0e2, 0xf0c83a, 0xe8873a, 0x6a8ee0, 0xf0a8c8];
const COR = {
  esquilo: 0x8a4e2a, libelula: 0x2a8a96, asaLibelula: 0xd8eef2, corpoBorboleta: 0x2a2420, vagalume: 0xd8ff6a,
};

/** Emissão leve por instância: `brilho` × a própria cor (0 = só a luz da cena). */
function comBrilho(mat: THREE.MeshLambertMaterial): void {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float brilho;\nvarying float vBrilho;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBrilho = brilho;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBrilho;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vBrilho;');
  };
  mat.customProgramCacheKey = () => 'cenario-brilho';
}

/** R11: o vento que a rasteira lê (os MESMOS uniforms da grama e das árvores). */
export interface VentoDaRasteira {
  wind: WindUniforms;
  porte: UniformesVentoPorte;
}

/**
 * R11 (`sim/flor_vento`): a rasteira balança como o capim da mesma altura no
 * mesmo ponto — brisa, rajada e o sopro do bote pela mola rápida do B41. A
 * cabeça da flor anda inteira com a ponta (a haste é invisível); a moita de
 * folhagem dobra pelo alto e o pé fica. A instância só gira em Y e escala:
 * o empurrão do mundo vai ao local pelas colunas. `aRasteira` = (altura do
 * topo em m, 1 = cabeça rígida / 0 = moita). `uFloresNoVento` 0: parada.
 */
export const GLSL_RASTEIRA_VENTO = `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 rasteiraBase = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
        mat3 rasteiraRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
        float rasteiraH = max(aRasteira.x, 0.05);
        float rasteiraPeso = aRasteira.y > 0.5 ? 1.0 : clamp(0.5 + 0.5 * position.y, 0.0, 1.0);
        vec2 rasteiraEmpurra = florEmpurra(rasteiraBase.xz, rasteiraH) * (uFloresNoVento * rasteiraPeso);
        // A haste não estica: a ponta desce o que a inclinação pede.
        float rasteiraK = min(0.95, length(rasteiraEmpurra) / rasteiraH);
        vec3 rasteiraM = vec3(rasteiraEmpurra.x, -rasteiraH * (1.0 - sqrt(max(1.0 - rasteiraK * rasteiraK, 0.0))), rasteiraEmpurra.y);
        transformed += vec3(
          dot(rasteiraRot[0], rasteiraM) / max(dot(rasteiraRot[0], rasteiraRot[0]), 1e-6),
          dot(rasteiraRot[1], rasteiraM) / max(dot(rasteiraRot[1], rasteiraRot[1]), 1e-6),
          dot(rasteiraRot[2], rasteiraM) / max(dot(rasteiraRot[2], rasteiraRot[2]), 1e-6));
      #endif`;

/** R11: liga o vento da flor no material da rasteira (só uniforms; nenhuma chamada a mais). */
function comVentoDaFlor(mat: THREE.MeshLambertMaterial, vento: VentoDaRasteira): void {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uVentoTime = vento.wind.time;
    sh.uniforms.uVentoDir = vento.wind.dir;
    sh.uniforms.uVentoForca = vento.wind.force;
    sh.uniforms.uRajadas = vento.porte.uRajadas;
    sh.uniforms.uBrisas = vento.porte.uBrisas;
    sh.uniforms.uVentoBase = vento.porte.uVentoBase;
    sh.uniforms.uSopro = vento.porte.uSopro ?? { value: new Float32Array(8) };
    sh.uniforms.uFloresNoVento = uFloresNoVento;
    sh.vertexShader =
      `uniform float uVentoTime;\nuniform vec2 uVentoDir;\nuniform float uVentoForca;\nuniform float uFloresNoVento;\nattribute vec2 aRasteira;\n${GLSL_VENTO_PORTE}${GLSL_FLOR_VENTO}` +
      sh.vertexShader.replace('#include <begin_vertex>', GLSL_RASTEIRA_VENTO);
  };
  mat.customProgramCacheKey = () => 'cenario-rasteira-vento';
}

export function criarCenarioVivoView(scene: THREE.Scene, semente: number, vento?: VentoDaRasteira): CenarioVivoView {
  const sim = new CenarioVivo(semente);
  const D = DEFS_CENA.desenho;
  const VN = D.vagalume_novo, BN = D.borboleta_nova, LN = D.libelula_nova;

  const instancias = (geo: THREE.BufferGeometry, max: number, nome: string, lado: THREE.Side = THREE.FrontSide): THREE.InstancedMesh => {
    const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, side: lado }), max);
    im.name = nome;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    im.frustumCulled = false;
    im.castShadow = false;
    im.receiveShadow = false;
    im.count = 0;
    return im;
  };
  const comAtributoBrilho = (im: THREE.InstancedMesh, max: number): THREE.InstancedBufferAttribute => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    a.setUsage(THREE.DynamicDrawUsage);
    im.geometry.setAttribute('brilho', a);
    comBrilho(im.material as THREE.MeshLambertMaterial);
    return a;
  };
  const formas = instancias(new THREE.IcosahedronGeometry(1, 0), MAX_FORMAS, 'cenario-formas');
  const brilhoFormas = comAtributoBrilho(formas, MAX_FORMAS);
  // A asa: um quadrado no plano do chão, da raiz (z = 0) à ponta (z = 1).
  const asaGeo = new THREE.PlaneGeometry(1, 1);
  asaGeo.rotateX(-Math.PI / 2);
  asaGeo.translate(0, 0, 0.5);
  const asas = instancias(asaGeo, MAX_ASAS, 'cenario-asas', THREE.DoubleSide);
  const brilhoAsas = comAtributoBrilho(asas, MAX_ASAS);
  const rasteira = instancias(new THREE.OctahedronGeometry(1, 0), MAX_PLANTAS, 'cenario-rasteira');
  rasteira.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  // R11: a altura do topo e o tipo (cabeça/moita) por instância, para o vento.
  const aRasteira = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PLANTAS * 2), 2);
  rasteira.geometry.setAttribute('aRasteira', aRasteira);
  comVentoDaFlor(rasteira.material as THREE.MeshLambertMaterial, vento ?? {
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0 } },
    porte: criarUniformesPassagem(),
  });

  const novosPontos = (max: number, nome: string, mat: THREE.PointsMaterial): { pos: Float32Array; cor: Float32Array; geo: THREE.BufferGeometry; obj: THREE.Points } => {
    const pos = new Float32Array(max * 3), cor = new Float32Array(max * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(cor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const obj = new THREE.Points(geo, mat);
    obj.name = nome;
    obj.frustumCulled = false;
    return { pos, cor, geo, obj };
  };
  const pontos = novosPontos(MAX_PONTOS, 'cenario-pontos', new THREE.PointsMaterial({ size: D.ponto_m, vertexColors: true, sizeAttenuation: true }));
  const luzes = novosPontos(MAX, 'cenario-vagalumes', new THREE.PointsMaterial({
    size: D.vagalume_px, vertexColors: true, sizeAttenuation: false, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  const disco = new THREE.DataTexture(pixelsDiscoSuave(VN.textura_px, VN.miolo, VN.halo), VN.textura_px, VN.textura_px, THREE.RGBAFormat);
  disco.colorSpace = THREE.SRGBColorSpace;
  disco.magFilter = THREE.LinearFilter;
  disco.minFilter = THREE.LinearFilter;
  disco.generateMipmaps = false;
  disco.needsUpdate = true;
  let vagalumeAplicado: boolean | null = null;
  /** Troca o vagalume entre o disco novo e o quadrado antigo (o material recompila só na troca). */
  const formaVagalume = (): void => {
    const novo = ESTILO_CENARIO.vagalumeNovo;
    if (novo === vagalumeAplicado) return;
    vagalumeAplicado = novo;
    const mat = luzes.obj.material as THREE.PointsMaterial;
    mat.map = novo ? disco : null;
    mat.size = novo ? VN.px : D.vagalume_px;
    mat.needsUpdate = true;
  };
  formaVagalume();
  scene.add(formas, asas, rasteira, pontos.obj, luzes.obj);
  const objetos = [formas, asas, rasteira, pontos.obj, luzes.obj];

  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  const c = new THREE.Color();
  /** Altura do chão de cada ser (só reconsulta quando ele anda) e de cada planta. */
  const alturas = new Map<string, { x: number; z: number; y: number }>();
  const alturaSer = (s: Ser, x: number, z: number, m: MundoCenaView, tol: number): number => {
    const a = alturas.get(s.id);
    if (a && Math.abs(a.x - x) < tol && Math.abs(a.z - z) < tol) return a.y;
    const y = m.altura(x, z);
    alturas.set(s.id, { x, z, y });
    return y;
  };
  let chaoPlantas = new WeakMap<Planta, { chao: number; crescer: number }>();
  const chaoPlanta = (p: Planta, m: MundoCenaView): { chao: number; crescer: number } => {
    let a = chaoPlantas.get(p);
    if (a === undefined) {
      a = { chao: m.altura(p.x, p.z), crescer: m.grama ? m.grama(p.x, p.z) : 1 };
      chaoPlantas.set(p, a);
    }
    return a;
  };

  let tempo = 0;
  /** As plantas de longe (pontos) ficam no começo do buffer de pontos, refeitas com a rasteira. */
  let pontosPlantas = 0;
  let versaoDesenhada = -1;
  let floresDesenhadas: boolean | null = null;
  let refX = Infinity, refZ = Infinity;
  let ultimos = { formas: 0, asas: 0, rasteira: 0, pontos: 0, vagalumes: 0, chamadas: 0 };
  let visivel = true;

  const ponto = (alvo: { pos: Float32Array; cor: Float32Array }, i: number, x: number, y: number, z: number, cor: THREE.Color, k = 1): void => {
    alvo.pos[i * 3] = x; alvo.pos[i * 3 + 1] = y; alvo.pos[i * 3 + 2] = z;
    alvo.cor[i * 3] = cor.r * k; alvo.cor[i * 3 + 1] = cor.g * k; alvo.cor[i * 3 + 2] = cor.b * k;
  };

  /** A rasteira de perto e as flores de longe (pontos): só quando a lista muda, ela anda 1,5 m ou o botão FLORES troca. */
  const refazerPlantas = (j: JogadorMicro, m: MundoCenaView): void => {
    const naGrama = ESTILO_CENARIO.floresNaGrama;
    if (sim.versaoPlantas === versaoDesenhada && naGrama === floresDesenhadas && Math.hypot(j.x - refX, j.z - refZ) < 1.5) return;
    if (sim.versaoPlantas !== versaoDesenhada) chaoPlantas = new WeakMap();
    versaoDesenhada = sim.versaoPlantas;
    floresDesenhadas = naGrama;
    refX = j.x;
    refZ = j.z;
    let nr = 0, np = 0;
    for (const p of sim.plantas) {
      const longe = Math.hypot(p.x - j.x, p.z - j.z) > D.flor_perto_m;
      if (longe && !p.flor) continue;
      const { chao, crescer } = chaoPlanta(p, m);
      // Fração fixa por planta (o lugar dela): umas mais escondidas que outras.
      const h = (Math.abs(Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453)) % 1;
      const topo = topoDaPlanta(p, crescer, h, naGrama);
      c.setHex(p.cor);
      if (longe) {
        ponto(pontos, np++, p.x, chao + topo, p.z, c);
        continue;
      }
      // A flor: uma cabeça achatada (a forma mínima) com o centro no topo; a
      // folhagem: uma moita baixa com o topo no topo (nunca abaixo do chão).
      if (p.flor) {
        o.position.set(p.x, chao + topo, p.z);
        o.scale.set(p.tam, p.tam * 0.5, p.tam);
      } else {
        o.position.set(p.x, chao + Math.max(p.tam * 0.15, topo - p.tam * 0.4), p.z);
        o.scale.set(p.tam, p.tam * 0.4, p.tam * 0.8);
      }
      o.rotation.set(0, (p.x * 7.3 + p.z * 3.1) % 6.28, 0);
      o.updateMatrix();
      rasteira.setMatrixAt(nr, o.matrix);
      rasteira.setColorAt(nr, c);
      aRasteira.setXY(nr, topo, p.flor ? 1 : 0);
      nr++;
    }
    rasteira.count = nr;
    rasteira.instanceMatrix.needsUpdate = true;
    aRasteira.needsUpdate = true;
    if (rasteira.instanceColor) rasteira.instanceColor.needsUpdate = true;
    pontosPlantas = np;
  };

  const mostrar = (on: boolean): void => {
    if (on === visivel) return;
    visivel = on;
    for (const ob of objetos) ob.visible = on;
    if (!on) ultimos = { formas: 0, asas: 0, rasteira: 0, pontos: 0, vagalumes: 0, chamadas: 0 };
  };

  return {
    sim,
    quadro(dt, j, ctx, m, fugindo) {
      if (!ESTILO_CENARIO.vivo) {
        mostrar(false);
        return;
      }
      if (!visivel) {
        mostrar(true);
        versaoDesenhada = -1;
      }
      tempo += dt;
      formaVagalume();
      const vn = ESTILO_CENARIO.vagalumeNovo, bn = ESTILO_CENARIO.borboletaNova, ln = ESTILO_CENARIO.libelulaNova;
      const kb = bn ? BN.x : 1, kl = ln ? LN.x : 1;
      sim.passo(dt, j, ctx, m, fugindo);
      refazerPlantas(j, m);
      if (alturas.size > MAX * 4) alturas.clear();
      let nf = 0, na = 0, np = pontosPlantas, nl = 0;
      const asa = (x: number, y: number, z: number, rumo: number, bate: number, larg: number, comp: number, cor: THREE.Color, brilho: number): void => {
        for (const lado of [1, -1]) {
          if (na >= MAX_ASAS) return;
          o.position.set(x, y, z);
          o.rotation.set(bate * lado, -rumo, 0);
          o.scale.set(larg, 1, comp * lado);
          o.updateMatrix();
          asas.setMatrixAt(na, o.matrix);
          asas.setColorAt(na, cor);
          brilhoAsas.setX(na, brilho);
          na++;
        }
      };
      const corpo = (x: number, y: number, z: number, rumo: number, ex: number, ey: number, ez: number, cor: THREE.Color, brilho = 0): void => {
        if (nf >= MAX_FORMAS) return;
        o.position.set(x, y, z);
        o.rotation.set(0, -rumo, 0);
        o.scale.set(ex, ey, ez);
        o.updateMatrix();
        formas.setMatrixAt(nf, o.matrix);
        formas.setColorAt(nf, cor);
        brilhoFormas.setX(nf, brilho);
        nf++;
      };
      for (const s of sim.seres.values()) {
        const t = tempo + s.fase * 17;
        if (s.esp === 'vagalume') {
          // Deriva lenta sobre o capim e pisca (aditivo: apagado some).
          const x = s.casaX + Math.cos(t * 0.31 + s.fase * 7) * 0.9;
          const z = s.casaZ + Math.sin(t * 0.27 + s.fase * 5) * 0.9;
          const y = alturaSer(s, s.casaX, s.casaZ, m, 0.5) + s.alto + 0.3 * Math.sin(t * 0.5 + s.fase * 3);
          const brilho = Math.pow(Math.max(0, Math.sin(t * 1.7 + s.fase * 20)), 3);
          // Novo: a cor está na textura (miolo e halo); o vértice só dá o pisca.
          if (nl < MAX) {
            if (vn) ponto(luzes, nl++, x, y, z, c.setRGB(1, 1, 1), VN.brilho[0] + (VN.brilho[1] - VN.brilho[0]) * brilho);
            else ponto(luzes, nl++, x, y, z, c.setHex(COR.vagalume), 0.3 + 0.9 * brilho);
          }
          continue;
        }
        let x = s.x, z = s.z, y: number, rumo: number;
        if (s.esp === 'borboleta' || s.esp === 'libelula') {
          const lib = s.esp === 'libelula';
          // Laço em volta do lugar; a libélula mais larga e mais rápida.
          const r = lib ? 2 : 1.2, w = lib ? 0.9 : 0.5;
          const fx = (tt: number): number => s.casaX + Math.cos(tt * w + s.fase * 6) * r + Math.sin(tt * 1.3) * 0.3;
          const fz = (tt: number): number => s.casaZ + Math.sin(tt * w * 1.4 + s.fase * 4) * r * 0.8;
          x = fx(t);
          z = fz(t);
          rumo = Math.atan2(fz(t + 0.05) - z, fx(t + 0.05) - x);
          y = alturaSer(s, s.casaX, s.casaZ, m, 0.5) + s.alto + (lib ? 0.08 * Math.sin(t * 2) : 0.22 * Math.abs(Math.sin(t * 2.6)));
        } else {
          // Esquilo: no tronco sobe pela casca; solto pula no chão.
          const noTronco = s.estado === 'no_tronco' || s.sobe > 0;
          rumo = s.estado === 'fugindo' ? Math.atan2(s.trZ - s.z, s.trX - s.x) : s.fase * 6.28 + 0.4 * Math.sin(t * 0.3);
          if (noTronco) {
            const a = s.fase * 6.28;
            x = s.trX + Math.cos(a) * 0.22;
            z = s.trZ + Math.sin(a) * 0.22;
          }
          y = alturaSer(s, x, z, m, 0.3) + s.sobe + (s.estado === 'fugindo' ? Math.abs(Math.sin(t * 13)) * 0.1 : 0.06);
        }
        const longe = Math.hypot(x - j.x, z - j.z) > D.perto_m;
        if (s.esp === 'borboleta') {
          const cores = bn ? BN.cores : CORES_BORBOLETA;
          c.setHex(cores[Math.floor(s.fase * cores.length) % cores.length]);
        } else if (s.esp === 'libelula') c.setHex(ln ? LN.corpo : COR.libelula);
        else c.setHex(COR.esquilo);
        if (longe) {
          if (np < MAX_PONTOS) ponto(pontos, np++, x, y, z, c);
          continue;
        }
        if (s.esp === 'borboleta') {
          asa(x, y, z, rumo, 0.9 * Math.sin(t * 16), 0.09 * kb, 0.11 * kb, c, bn ? BN.brilho : 0);
          corpo(x, y, z, rumo, 0.05 * kb, 0.015 * kb, 0.015 * kb, c.setHex(COR.corpoBorboleta));
        } else if (s.esp === 'libelula') {
          corpo(x, y, z, rumo, 0.1 * kl, 0.014 * kl, 0.014 * kl, c, ln ? LN.brilho : 0);
          const d = 0.02 * kl;
          asa(x + Math.cos(rumo) * d, y + 0.01 * kl, z + Math.sin(rumo) * d, rumo, 0.25 * Math.sin(t * 40), 0.035 * kl, 0.1 * kl,
            c.setHex(ln ? LN.asa : COR.asaLibelula), ln ? LN.brilho : 0);
        } else {
          const subindo = s.estado === 'no_tronco' || s.sobe > 0;
          if (subindo) {
            // Agarrado na casca: o corpo em pé, a cauda para baixo.
            corpo(x, y, z, rumo, 0.06, 0.11, 0.06, c);
            corpo(x, y - 0.12, z, rumo, 0.05, 0.1, 0.07, c);
          } else {
            corpo(x, y, z, rumo, 0.12, 0.065, 0.06, c);
            corpo(x - Math.cos(rumo) * 0.13, y + 0.08, z - Math.sin(rumo) * 0.13, rumo, 0.06, 0.1, 0.06, c);
          }
        }
      }
      formas.count = nf;
      formas.visible = nf > 0;
      formas.instanceMatrix.needsUpdate = true;
      if (formas.instanceColor) formas.instanceColor.needsUpdate = true;
      brilhoFormas.needsUpdate = true;
      asas.count = na;
      asas.visible = na > 0;
      asas.instanceMatrix.needsUpdate = true;
      if (asas.instanceColor) asas.instanceColor.needsUpdate = true;
      brilhoAsas.needsUpdate = true;
      rasteira.visible = rasteira.count > 0;
      pontos.geo.setDrawRange(0, np);
      pontos.obj.visible = np > 0;
      (pontos.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (pontos.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      luzes.geo.setDrawRange(0, nl);
      luzes.obj.visible = nl > 0;
      (luzes.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (luzes.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      const chamadas = [nf, na, rasteira.count, np, nl].filter((n) => n > 0).length;
      ultimos = { formas: nf, asas: na, rasteira: rasteira.count, pontos: np, vagalumes: nl, chamadas };
    },
    chamar(x, z, m, noite) {
      return sim.chamar(x, z, m, noite);
    },
    estado() {
      const e = ESTILO_CENARIO;
      return {
        ...sim.estado(), ligado: e.vivo,
        desenho: {
          ...ultimos,
          vagalume: e.vagalumeNovo ? 'novo' : 'antigo', borboleta: e.borboletaNova ? 'nova' : 'antiga',
          libelula: e.libelulaNova ? 'nova' : 'antiga', flores: e.floresNaGrama ? 'na_grama' : 'acima',
          floresNoVento: FLORES_VENTO.ligado,
        },
      };
    },
  };
}
