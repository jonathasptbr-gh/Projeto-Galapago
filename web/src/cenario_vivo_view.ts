import * as THREE from 'three';
import type { JogadorMicro } from './sim/microfauna';
import { CenarioVivo, DEFS_CENA, type ContextoCena, type MundoCena, type Planta, type Ser } from './sim/cenario_vivo';

/**
 * CENÁRIO VIVO (E3e): o desenho e a ligação. A regra é `sim/cenario_vivo.ts`.
 * Só vida visual, sem sombra nem textura, em no máximo CINCO chamadas com teto
 * (a mesma receita do E3d):
 * - **pontos** (`THREE.Points`): de longe, todo ser vira um ponto e cada flor
 *   além de `flor_perto_m` também (a folhagem rasteira de longe some na grama);
 * - **vagalumes** (`THREE.Points` aditivo): sempre pontos, piscando, de
 *   tamanho fixo na tela: na câmera alta um ponto de mundo some (sub-pixel).
 *   Desde o R10 cada um é um disco de borda suave (textura minúscula de
 *   `vagalume_textura_px`, a `vagalume_redondo_px` na tela); o quadrado antigo
 *   (`vagalume_px`) fica no botão VAGALUME: QUADRADO;
 * - **formas** (`InstancedMesh` de icosaedro): de perto, o corpo do esquilo
 *   (corpo e cauda), da libélula e da borboleta (estas duas, com as asas,
 *   exageradas `voador_x` vezes, como a cigarra do E3d: em tamanho real
 *   sumiam na câmera alta; R10);
 * - **asas** (`InstancedMesh` de um quadrado): de perto, as duas asas da
 *   borboleta e da libélula, batendo;
 * - **rasteira** (`InstancedMesh` de octaedro): de perto, a cabeça da flor e
 *   a moita da folhagem rasteira, refeitas só quando a lista ou o lado
 *   perto/longe muda.
 * Desligado (CENÁRIO VIVO: OFF), nada roda e nada se desenha.
 */

export interface MundoCenaView extends MundoCena {
  /** Altura visível do chão (ou da água) no ponto (m, mundo). */
  altura(x: number, z: number): number;
}

/**
 * Botões de TESTES DA VERSÃO: CENÁRIO VIVO liga e desliga tudo; VOADORES
 * compara borboleta e libélula em 2× (`voador_x`) e no tamanho real; VAGALUME
 * compara o disco suave e o quadrado antigo (R10).
 */
export const ESTILO_CENARIO = { vivo: true, voadores2x: true, vagalumeRedondo: true };

/** Quantas vezes borboleta e libélula de perto saem maiores que o real. */
export function escalaVoador(estilo: { voadores2x: boolean } = ESTILO_CENARIO): number {
  return estilo.voadores2x ? DEFS_CENA.desenho.voador_x : 1;
}

/**
 * O disco do vagalume: `n`×`n` RGBA branco, alfa 1 no meio caindo suave a 0 na
 * borda (o pisca e a cor vêm do vértice; o modo aditivo soma pelo alfa).
 */
export function pixelsDiscoSuave(n: number): Uint8Array {
  const px = new Uint8Array(n * n * 4);
  const r = n / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
      const t = Math.min(1, Math.max(0, (1 - d) / 0.75));
      const a = t * t * (3 - 2 * t);
      const i = (y * n + x) * 4;
      px[i] = px[i + 1] = px[i + 2] = 255;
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

export function criarCenarioVivoView(scene: THREE.Scene, semente: number): CenarioVivoView {
  const sim = new CenarioVivo(semente);
  const D = DEFS_CENA.desenho;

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
  const formas = instancias(new THREE.IcosahedronGeometry(1, 0), MAX_FORMAS, 'cenario-formas');
  // A asa: um quadrado no plano do chão, da raiz (z = 0) à ponta (z = 1).
  const asaGeo = new THREE.PlaneGeometry(1, 1);
  asaGeo.rotateX(-Math.PI / 2);
  asaGeo.translate(0, 0, 0.5);
  const asas = instancias(asaGeo, MAX_ASAS, 'cenario-asas', THREE.DoubleSide);
  const rasteira = instancias(new THREE.OctahedronGeometry(1, 0), MAX_PLANTAS, 'cenario-rasteira');
  rasteira.instanceMatrix.setUsage(THREE.StaticDrawUsage);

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
  const nDisco = D.vagalume_textura_px;
  const disco = new THREE.DataTexture(pixelsDiscoSuave(nDisco), nDisco, nDisco, THREE.RGBAFormat);
  disco.magFilter = THREE.LinearFilter;
  disco.minFilter = THREE.LinearFilter;
  disco.generateMipmaps = false;
  disco.needsUpdate = true;
  let redondoAplicado: boolean | null = null;
  /** Troca o vagalume entre o disco e o quadrado (o material recompila só na troca). */
  const formaVagalume = (): void => {
    const redondo = ESTILO_CENARIO.vagalumeRedondo;
    if (redondo === redondoAplicado) return;
    redondoAplicado = redondo;
    const mat = luzes.obj.material as THREE.PointsMaterial;
    mat.map = redondo ? disco : null;
    mat.size = redondo ? D.vagalume_redondo_px : D.vagalume_px;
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
  let alturaPlantas = new WeakMap<Planta, number>();
  const alturaPlanta = (p: Planta, m: MundoCenaView): number => {
    let y = alturaPlantas.get(p);
    if (y === undefined) {
      y = m.altura(p.x, p.z);
      alturaPlantas.set(p, y);
    }
    return y;
  };

  let tempo = 0;
  /** As plantas de longe (pontos) ficam no começo do buffer de pontos, refeitas com a rasteira. */
  let pontosPlantas = 0;
  let versaoDesenhada = -1;
  let refX = Infinity, refZ = Infinity;
  let ultimos = { formas: 0, asas: 0, rasteira: 0, pontos: 0, vagalumes: 0, chamadas: 0 };
  let visivel = true;

  const ponto = (alvo: { pos: Float32Array; cor: Float32Array }, i: number, x: number, y: number, z: number, cor: THREE.Color, k = 1): void => {
    alvo.pos[i * 3] = x; alvo.pos[i * 3 + 1] = y; alvo.pos[i * 3 + 2] = z;
    alvo.cor[i * 3] = cor.r * k; alvo.cor[i * 3 + 1] = cor.g * k; alvo.cor[i * 3 + 2] = cor.b * k;
  };

  /** A rasteira de perto e as flores de longe (pontos): só quando a lista muda ou ela anda 1,5 m. */
  const refazerPlantas = (j: JogadorMicro, m: MundoCenaView): void => {
    if (sim.versaoPlantas === versaoDesenhada && Math.hypot(j.x - refX, j.z - refZ) < 1.5) return;
    if (sim.versaoPlantas !== versaoDesenhada) alturaPlantas = new WeakMap();
    versaoDesenhada = sim.versaoPlantas;
    refX = j.x;
    refZ = j.z;
    let nr = 0, np = 0;
    for (const p of sim.plantas) {
      const longe = Math.hypot(p.x - j.x, p.z - j.z) > D.flor_perto_m;
      if (longe && !p.flor) continue;
      const chao = alturaPlanta(p, m);
      c.setHex(p.cor);
      if (longe) {
        ponto(pontos, np++, p.x, chao + p.alto, p.z, c);
        continue;
      }
      o.position.set(p.x, chao + (p.flor ? p.alto : p.tam * 0.15), p.z);
      o.rotation.set(0, (p.x * 7.3 + p.z * 3.1) % 6.28, 0);
      // A flor: uma cabeça achatada (a forma mínima); a folhagem: uma moita baixa.
      if (p.flor) o.scale.set(p.tam, p.tam * 0.5, p.tam);
      else o.scale.set(p.tam, p.tam * 0.4, p.tam * 0.8);
      o.updateMatrix();
      rasteira.setMatrixAt(nr, o.matrix);
      rasteira.setColorAt(nr, c);
      nr++;
    }
    rasteira.count = nr;
    rasteira.instanceMatrix.needsUpdate = true;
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
      const kv = escalaVoador();
      sim.passo(dt, j, ctx, m, fugindo);
      refazerPlantas(j, m);
      if (alturas.size > MAX * 4) alturas.clear();
      let nf = 0, na = 0, np = pontosPlantas, nl = 0;
      const asa = (x: number, y: number, z: number, rumo: number, bate: number, larg: number, comp: number, cor: THREE.Color): void => {
        for (const lado of [1, -1]) {
          if (na >= MAX_ASAS) return;
          o.position.set(x, y, z);
          o.rotation.set(bate * lado, -rumo, 0);
          o.scale.set(larg, 1, comp * lado);
          o.updateMatrix();
          asas.setMatrixAt(na, o.matrix);
          asas.setColorAt(na, cor);
          na++;
        }
      };
      const corpo = (x: number, y: number, z: number, rumo: number, ex: number, ey: number, ez: number, cor: THREE.Color): void => {
        if (nf >= MAX_FORMAS) return;
        o.position.set(x, y, z);
        o.rotation.set(0, -rumo, 0);
        o.scale.set(ex, ey, ez);
        o.updateMatrix();
        formas.setMatrixAt(nf, o.matrix);
        formas.setColorAt(nf, cor);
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
          if (nl < MAX) ponto(luzes, nl++, x, y, z, c.setHex(COR.vagalume), 0.3 + 0.9 * brilho);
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
        if (s.esp === 'borboleta') c.setHex(CORES_BORBOLETA[Math.floor(s.fase * CORES_BORBOLETA.length) % CORES_BORBOLETA.length]);
        else c.setHex(s.esp === 'libelula' ? COR.libelula : COR.esquilo);
        if (longe) {
          if (np < MAX_PONTOS) ponto(pontos, np++, x, y, z, c);
          continue;
        }
        if (s.esp === 'borboleta') {
          asa(x, y, z, rumo, 0.9 * Math.sin(t * 16), 0.09 * kv, 0.11 * kv, c);
          corpo(x, y, z, rumo, 0.05 * kv, 0.015 * kv, 0.015 * kv, c.setHex(COR.corpoBorboleta));
        } else if (s.esp === 'libelula') {
          corpo(x, y, z, rumo, 0.1 * kv, 0.014 * kv, 0.014 * kv, c);
          const d = 0.02 * kv;
          asa(x + Math.cos(rumo) * d, y + 0.01 * kv, z + Math.sin(rumo) * d, rumo, 0.25 * Math.sin(t * 40), 0.035 * kv, 0.1 * kv, c.setHex(COR.asaLibelula));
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
      asas.count = na;
      asas.visible = na > 0;
      asas.instanceMatrix.needsUpdate = true;
      if (asas.instanceColor) asas.instanceColor.needsUpdate = true;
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
      return {
        ...sim.estado(), ligado: ESTILO_CENARIO.vivo,
        desenho: { ...ultimos, voador_x: escalaVoador(), vagalume: ESTILO_CENARIO.vagalumeRedondo ? 'redondo' : 'quadrado' },
      };
    },
  };
}
