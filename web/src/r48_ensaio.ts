/**
 * R48, água brava — ENSAIO DE IMAGEM, só no ramo `claude/r48-ensaio`: não é código de jogo.
 * A cortina que cai a prumo, a espuma do pé, as gotas e a névoa, uma chamada cada, para todas as quedas perto.
 */
import * as THREE from 'three';
import { luzAgua } from './agua_relevo_view';
import { BEIRA_VIVA_GLSL, uniformsBeira } from './beira_viva_view';
import { cachoeirasNaArea, type Cachoeira } from './sim/mapa/cachoeiras';
import { alturaJogoEm } from './sim/mapa/altura_jogo';
import { R48_PEDRAS } from './sim/mapa/blocos_queda';
import { R48 } from './sim/mapa/hidrografia';
import { aguaFixaEm } from './sim/mapa/relevo';

interface Fio { a: number; meia0: number; meia1: number; desvio: number; v0: number; camada: number; volume: number }
interface Pe { x: number; z: number; dx: number; dz: number; meia: number; forca: number; nivel: number; parede: number }

const G = 9.8, BORDA = 0.72, N_LADO = 5;
const CINZA = new THREE.Color();
const tempoDoEnsaio = { value: 0 };
const VOLUME = Number(new URLSearchParams(globalThis.location?.search ?? '').get('espuma') ?? 1);
const NEVOA = Number(new URLSearchParams(globalThis.location?.search ?? '').get('nevoa') ?? 1);

/** Os fios de água de uma queda, pela versão. `w`: meia largura (u) da água na borda. */
function fiosDaVersao(versao: string, w: number, alto: number): Fio[] {
  if (versao === 'B') return [
    { a: -1.25, meia0: 0.62, meia1: 0.7, desvio: 0.1, v0: 1.2, camada: 0, volume: 0.8 },
    { a: 0.62, meia0: 0.72, meia1: 0.85, desvio: 0.1, v0: 1.2, camada: 0, volume: 0.8 },
    { a: -0.4, meia0: 0.31, meia1: 0.4, desvio: -0.1, v0: 1.35, camada: 0, volume: 0.6 },
  ];
  if (versao === 'C') return [
    { a: 0, meia0: 0.72, meia1: 0.95, desvio: 0, v0: 1.9, camada: 0, volume: 1 },
    { a: 0, meia0: 0.6, meia1: 1.25, desvio: 0, v0: 2.15, camada: 1, volume: 1.2 },
  ];
  const m = Math.min(1, alto / 6);
  return [
    { a: 0, meia0: w, meia1: w * 0.94, desvio: 0, v0: 1.25, camada: 0, volume: 0.4 + 0.6 * m },
    { a: 0.02, meia0: w * 0.92, meia1: w * 1.0, desvio: 0, v0: 1.42, camada: 1, volume: 0.4 + 0.6 * m },
  ];
}

class Malha {
  pos: number[] = []; nor: number[] = []; dado: number[] = []; mais: number[] = []; idx: number[] = [];
  /** Uma faixa de `linhas` × `N`: cada linha é (centro, lado, normal). */
  faixa(linhas: { x: number; y: number; z: number; t: number; q: number; meia: number; nx: number; ny: number; nz: number; pedra: number }[], lx: number, lz: number, n: number, camada: number, volume: number, sal: number): void {
    const de = this.pos.length / 3;
    linhas.forEach((l) => {
      for (let i = 0; i <= n; i++) {
        const a = ((i / n) * 2 - 1) * l.meia;
        this.pos.push(l.x + lx * a, l.y, l.z + lz * a);
        this.nor.push(l.nx, l.ny, l.nz);
        this.dado.push(((i / n) * 2 - 1) * linhas[0].meia * 0.6 + a * 0.4 + sal, l.t, l.meia - Math.abs(a), l.q);
        this.mais.push(camada, volume, l.pedra);
      }
    });
    for (let k = 0; k + 1 < linhas.length; k++) for (let i = 0; i < n; i++) {
      const a = de + k * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      this.idx.push(a, b, c, b, d, c);
    }
  }
  geometria(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('dado', new THREE.Float32BufferAttribute(this.dado, 4));
    g.setAttribute('mais', new THREE.Float32BufferAttribute(this.mais, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const RUIDOS = `
uniform float uR48T;
varying vec4 vDado;
varying vec3 vMais;
float r48Alto(vec2 p) {
  float bolo = aguaRuido(vec2(p.x * 1.25, p.y * 2.1));
  float fio = 0.62 * aguaRuido(vec2(p.x * 4.3 + 7.0, p.y * 1.25)) + 0.38 * aguaRuido(vec2(p.x * 11.0, p.y * 2.9 + 3.0));
  return 0.42 * bolo + 0.58 * fio;
}
// Espuma em bolhas: cristas redondas do ruído, em duas oitavas.
float r48Bolha(vec2 p) {
  float a = 1.0 - abs(2.0 * aguaRuido(p) - 1.0), b = 1.0 - abs(2.0 * aguaRuido(p * 2.3 + 4.7) - 1.0);
  return 0.65 * a + 0.35 * b;
}
`;
/** Relevo por derivada de tela (o mesmo do bumpmap do three), com a altura já calculada. */
const RELEVO = `
vec3 r48Relevo(vec3 pos, vec3 n, float h) {
  vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}
`;
/** A luz da espuma: mais neutra que a do sol, como a da lâmina. */
const LUZ_NEUTRA = `
  float r48Lum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  outgoingLight = mix(outgoingLight, vec3(r48Lum) * vec3(0.97, 1.0, 1.02), 0.5);
#include <opaque_fragment>`;

function material(nome: string, vertice: string, cor: string): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.name = nome;
  // Sem isto as duas malhas dividiriam o mesmo programa.
  m.customProgramCacheKey = () => nome;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uR48T: tempoDoEnsaio, uR48Rasa: luzAgua.uAguaRasa, uR48Funda: luzAgua.uAguaFunda, uBeiraTempo: uniformsBeira.uBeiraTempo, uBeiraOnda: uniformsBeira.uBeiraOnda });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${BEIRA_VIVA_GLSL}\n${RUIDOS}\nattribute vec4 dado;\nattribute vec3 mais;\nvarying vec3 vR48Pos;\n${MONTE}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  vDado = dado;\n  vMais = mais;\n${vertice}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vR48Pos = mvPosition.xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${BEIRA_VIVA_GLSL}\n${RUIDOS}\n${RELEVO}\nvarying vec2 vR48Dobra;\nvarying vec3 vR48Pos;\nuniform vec3 uR48Rasa;\nuniform vec3 uR48Funda;\nfloat r48H = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${cor}`)
      .replace('#include <normal_fragment_begin>', nome === 'r48_cortina' ? '#include <normal_fragment_begin>\n  normal = r48Relevo(vR48Pos, normal, r48H);' : '#include <normal_fragment_begin>')
      .replace('#include <opaque_fragment>', LUZ_NEUTRA);
  };
  return m;
}

const VERTICE_CORTINA = `
  {
    // Os bolos de água que descem: o véu tem barriga.
    float solto = smoothstep(0.04, 0.35, dado.w) * (1.0 - mais.z);
    float b = aguaRuido(vec2(dado.x * 1.25, (dado.y - uR48T) * 2.1));
    float bordaV = smoothstep(0.0, 0.3, dado.z);
    transformed += normal * (b - 0.35) * 0.42 * mais.y * solto * (0.4 + 0.6 * bordaV);
  }`;
const COR_CORTINA = `
  {
    float t = vDado.y - uR48T, cai = vDado.w, veu = vMais.x, naPedra = vMais.z;
    float h = r48Alto(vec2(vDado.x, t));
    // Vidro azul na borda, que se quebra em fios e vira branco na queda.
    float lim = mix(0.66, 0.26, smoothstep(0.0, 0.3, cai + 0.25 * naPedra));
    float branco = smoothstep(lim - 0.16, lim + 0.14, h);
    float fundo = smoothstep(0.2, 0.62, h);
    vec3 vidro = mix(uR48Rasa * vec3(0.80, 0.90, 0.92), mix(uR48Funda, uR48Rasa, 0.2 + 0.7 * fundo), smoothstep(-0.1, 0.35, vDado.y));
    vec3 alvo = mix(vec3(0.52, 0.68, 0.76), vec3(1.0), fundo);
    diffuseColor.rgb = mix(vidro, alvo, branco);
    float beira = smoothstep(0.02, 0.26, vDado.z + (h - 0.5) * (0.35 + 0.75 * cai));
    float cheio = mix(0.86 + 0.14 * branco, smoothstep(0.16, 0.36, h) * 0.95, smoothstep(0.1, 0.6, cai));
    float a = beira * cheio * smoothstep(-0.6, -0.25, vDado.y + 0.3 * (h - 0.5));
    // O véu de fora: só os fios que se soltam.
    float fora = smoothstep(0.5, 0.66, h) * smoothstep(0.03, 0.2, cai) * smoothstep(0.0, 0.4, vDado.z + (h - 0.55));
    if (veu > 1.5) {
      // A soleira: a mesma água de cima, com riscos, que emenda nela sem borda e se rasga na quina.
      float risco = smoothstep(0.60, 0.74, h);
      diffuseColor.rgb = mix(uR48Rasa * vec3(0.80, 0.90, 0.92), vec3(0.95), risco * mix(0.35, 0.85, smoothstep(-1.0, -0.2, vDado.y)));
      a = max(0.9, risco) * smoothstep(-1.57, -1.0, vDado.y) * smoothstep(0.02, 0.22, vDado.z) * (1.0 - smoothstep(-0.42, 0.0, vDado.y + 1.1 * (0.5 - h))) * (1.0 - smoothstep(-0.16, -0.01, vDado.y));
    } else {
      a = mix(a, fora * 0.85, veu);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98), veu * 0.7);
    }
    // Perto do pé a água já é espuma.
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.72, 0.82, 0.87), vec3(0.98), fundo), 0.6 * smoothstep(0.75, 1.0, cai));
    diffuseColor.a = a;
    if (a < 0.02) discard;
    r48H = h * 0.42 * smoothstep(0.0, 0.25, cai);
  }`;

/** `dado`: ao longo do pé, para fora, altura 0..1, distância à borda; `mais`: força, sal, 0. */
const VERTICE_ESPUMA = `
  {
    vec3 e0 = r48Monte(dado.xy, dado.z, mais.x);
    float d = 0.09, ex = r48Monte(dado.xy + vec2(d, 0.0), dado.z, mais.x).x, ez = r48Monte(dado.xy + vec2(0.0, d), dado.z, mais.x).x;
    transformed.y += e0.x;
    // A inclinação do monte entra na normal que já vem com a queda dele para os lados.
    vR48Dobra = vec2(ex - e0.x, ez - e0.x) / d;
    vDado.z = e0.y;
  }`;
/** (altura, claridade, 0) do monte de espuma no ponto (ao longo, para fora): bolotas que sobem e correm para fora. */
const MONTE = `
varying vec2 vR48Dobra;
vec3 r48Monte(vec2 q, float corpo, float forca) {
  vec2 p = vec2(q.x, q.y - uR48T * 0.75);
  float b = r48Bolha(p * 1.15), c = r48Bolha(p * 2.9 + 1.7), s = aguaRuido(vec2(q.x * 0.9 + 3.0, uR48T * 1.9));
  float v = 0.62 * b + 0.38 * c;
  return vec3(corpo * forca * (0.1 + 1.05 * v * v * (0.6 + 0.8 * s) + 0.25 * s), v, 0.0);
}`;
const COR_ESPUMA = `
  {
    vec2 p = vec2(vDado.x, vDado.y - uR48T * 0.75);
    float f = r48Bolha(p * 5.2 - vec2(uR48T * 0.2, 0.0)), g = aguaRuido(p * 11.0);
    float v = 0.62 * vDado.z + 0.25 * f + 0.13 * g;
    // A face que olha para baixo do rio e para o lado do sol clareia; o vão entre as bolotas fica azul.
    float luz = clamp(0.62 + 0.42 * vR48Dobra.x - 0.10 * vR48Dobra.y, 0.0, 1.0);
    float claro = smoothstep(0.34, 0.80, v) * (0.40 + 0.60 * luz);
    diffuseColor.rgb = mix(vec3(0.20, 0.36, 0.43), vec3(0.88, 0.92, 0.94), clamp(claro * 1.1, 0.0, 1.0));
    float a = smoothstep(0.06, 0.42, vDado.w * 1.35 + (v - 0.66) * 2.0) * smoothstep(0.0, 0.22, vDado.w + 0.12 * (v - 0.6));
    if (a < 0.02) discard;
    diffuseColor.a = a;
  }`;

export interface QuedaMedida { q: Cachoeira; versao: string }

export class AguaBrava {
  readonly grupo = new THREE.Group();
  private readonly gotas: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly nevoa: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly pes: Pe[] = [];

  constructor(scene: THREE.Scene, semente: number, x: number, z: number) {
    this.grupo.name = 'r48';
    const quedas = cachoeirasNaArea(x - 34, z - 34, x + 34, z + 34, semente).filter((q) => q.alto > 0.9);
    const cortina = new Malha(), espuma = new Malha(), gotas: number[] = [], sorte: number[] = [], nevoa: number[] = [], forma: number[] = [];
    let sal = 0, bocas = 0;
    const acaso = (): number => { const v = Math.sin(++sal * 91.7) * 43758.5453; return v - Math.floor(v); };
    for (const q of quedas) {
      const [bx, bz] = q.linha[0], [cx, cz] = q.linha[1], l = Math.hypot(cx - bx, cz - bz) || 1, dx = (cx - bx) / l, dz = (cz - bz) / l, lx = -dz, lz = dx;
      const versao = q.alto > 9 ? R48 : 'A';
      const em = (ao: number, lado: number): [number, number] => [bx + dx * ao + lx * lado, bz + dz * ao + lz * lado];
      const nivelEm = (ao: number, lado: number): number | null => aguaFixaEm(...em(ao, lado), semente)?.nivel ?? null;
      const topo = nivelEm(-0.35, 0), baixo = nivelEm(1.6, 0) ?? nivelEm(2, 0);
      if (topo === null || baixo === null) continue;
      const lado = (s: number): number => { let w = 0; while (w < 4 && nivelEm(-0.3, s * (w + 0.1)) !== null) w += 0.1; return w; };
      const wa = lado(-1), wb = lado(1), meio = (wb - wa) / 2, w = (wa + wb) / 2 - 0.05;
      if (bocas < 6) { const [mx, mz] = em(0, meio); r48Agua.uR48Boca.value[bocas].set(mx, mz, dx, dz); r48Agua.uR48BocaF.value[bocas++].set(topo, w); }
      const maior = q.alto > 9 ? 1 : Math.min(1, 0.3 + 0.1 * q.alto);
      // A lâmina fina que cobre a soleira, de lado a lado: os fios saem dela.
      {
        const m = versao === 'C' ? 0.72 : q.alto > 9 ? w + 0.12 : w + 0.16, linhas: Parameters<Malha['faixa']>[0] = [];
        for (const [ao, cai] of [[-1.25, 0], [-0.9, 0], [-0.5, 0], [-0.1, 0.005], [0.3, 0.02], [0.55, 0.05], [0.72, 0.13]]) {
          const [px, pz] = em(ao, versao === 'C' ? 0 : meio);
          linhas.push({ x: px, y: topo + 0.03 - cai, z: pz, t: (ao - BORDA) / 1.25, q: 0, meia: m, nx: dx * cai * 2, ny: 1, nz: dz * cai * 2, pedra: 1 });
        }
        cortina.faixa(linhas, lx, lz, 18, 2, 0, 3.3);
      }
      const batidas: { ao: number; lado: number; meia: number; y: number; forca: number }[] = [];
      for (const f of fiosDaVersao(versao, w, topo - baixo)) {
        const linhas: Parameters<Malha['faixa']>[0] = [], a0 = f.a + (versao === 'A' ? meio : 0);
        // O caminho de uma gota: rente à água até a borda, solta no ar, batendo no que houver embaixo.
        let ao = -0.9, y = topo + 0.02, vy = 0, vx = f.v0, t = -(BORDA + 0.9) / f.v0, noAr = 0, ultimoY = Infinity, ultimoAo = -9, tocou = false;
        const dt = 0.01;
        for (let k = 0; k < 900 && y > baixo - 0.1; k++) {
          const q01 = Math.min(1, Math.max(0, (topo - y) / (topo - baixo))), la = a0 + f.desvio * q01;
          const [px, pz] = em(ao, la), pedra = ao < BORDA ? -Infinity : alturaJogoEm(px, pz, semente);
          let emCima = 0;
          if (ao >= BORDA) {
            vy -= G * dt;
            y += vy * dt;
            noAr += dt;
            if (y < pedra + 0.07 && pedra > baixo + 0.2) {
              if (noAr > 0.6) batidas.push({ ao, lado: la, meia: f.meia0, y: pedra, forca: 0.38 * Math.min(1, f.meia0 / 0.6) });
              y = pedra + 0.07; vy = 0; vx = f.meia0 < 0.5 ? 1.9 : 1.0; noAr = 0; emCima = 1; tocou = true;
            }
          }
          ao += vx * dt;
          t += dt;
          if (Math.abs(y - ultimoY) > 0.32 || ao - ultimoAo > 0.16) {
            const m = Math.hypot(vx, vy) || 1;
            linhas.push({ x: px, y, z: pz, t, q: q01, meia: f.meia0 + (f.meia1 - f.meia0) * q01, nx: (-vy / m) * dx, ny: vx / m, nz: (-vy / m) * dz, pedra: emCima });
            ultimoY = y; ultimoAo = ao;
          }
        }
        if (linhas.length < 3) continue;
        const u = linhas[linhas.length - 1];
        cortina.faixa(linhas, lx, lz, Math.max(N_LADO, Math.round(f.meia0 * 9)), f.camada, f.volume, f.a * 3.1 + sal);
        if (!f.camada) batidas.push({ ao: (u.x - bx) * dx + (u.z - bz) * dz, lado: a0 + f.desvio, meia: f.meia1, y: baixo, forca: versao === 'B' ? (tocou ? 0.62 : 0.5) * (0.55 + f.meia0 * 0.6) : versao === 'C' ? 0.82 : maior });
      }
      for (const b of batidas) {
        const noPoco = b.y === baixo, h = (noPoco ? 0.95 : b.meia < 0.5 ? 0.4 : 0.6) * b.forca * VOLUME, meia = b.meia + (noPoco ? 0.55 : b.meia < 0.5 ? 0.45 : 0.1) * Math.max(0.5, b.forca), fora = (noPoco ? 1.55 : 0.75) * (0.45 + 0.55 * b.forca), tras = 0.8 * (0.4 + 0.6 * b.forca);
        // O monte de espuma: mais alto onde a água bate, morrendo no poço.
        const nI = Math.max(8, Math.round(meia * 18)), nJ = 22, de = espuma.pos.length / 3, sa = acaso() * 40;
        // O fio fino só respinga: sem monte.
        if (b.meia > 0.3) for (let j = 0; j <= nJ; j++) for (let i = 0; i <= nI; i++) {
          const a = (i / nI) * 2 - 1, s = -tras + (j / nJ) * (tras + fora), r = s < 0 ? -s / tras : s / fora, d = Math.hypot(a * Math.min(1, Math.abs(a) + 0.15), r * 1.03);
          const [px, pz] = em(b.ao + s, b.lado + a * meia);
          espuma.pos.push(px, b.y + (noPoco ? 0.03 : 0.0), pz);
          const inc = 0.55; espuma.nor.push(dx * inc * r * Math.sign(s) + lx * a * 0.5, 1, dz * inc * r * Math.sign(s) + lz * a * 0.5);
          espuma.dado.push(a * meia + sa, s, Math.max(0, 1 - d * d), Math.max(0, 1 - d));
          espuma.mais.push(h, sa, 0);
        }
        if (b.meia > 0.3) for (let j = 0; j < nJ; j++) for (let i = 0; i < nI; i++) { const a = de + j * (nI + 1) + i, c = a + nI + 1; espuma.idx.push(a, a + 1, c, a + 1, c + 1, c); }
        const n = Math.round((noPoco ? 85 : 16) * b.forca * (0.6 + 0.4 * b.meia) * VOLUME);
        for (let k = 0; k < n; k++) {
          const [px, pz] = em(b.ao - 0.1 + 0.4 * acaso(), b.lado + (acaso() * 2 - 1) * b.meia), sai = 0.4 + 1.5 * acaso(), giro = (acaso() - 0.5) * 2.4, c = Math.cos(giro), s = Math.sin(giro);
          gotas.push(px, b.y + 0.12, pz);
          sorte.push((dx * c - dz * s) * sai, (1.4 + 2.6 * acaso()) * Math.sqrt(b.forca), (dz * c + dx * s) * sai, acaso());
          forma.push((0.05 + 0.11 * acaso() ** 2) * (0.6 + 0.4 * b.forca));
        }
        if (noPoco) this.pes.push({ x: em(b.ao, b.lado)[0], z: em(b.ao, b.lado)[1], dx, dz, meia: b.meia, forca: b.forca * VOLUME ** 0.7, nivel: baixo, parede: q.alto > 9 ? b.ao - (versao === 'C' ? 2.1 : 1.3) : 0.6 });
        const alta = (versao === 'C' ? 1.5 : versao === 'B' ? 0.95 : 1.05) * NEVOA, nN = Math.round((noPoco ? (versao === 'C' ? 10 : 8) : 1) * b.forca * Math.min(1.5, NEVOA));
        if (q.alto > 2) for (let k = 0; k < nN; k++) {
          const [px, pz] = em(b.ao + 0.3 + 1.1 * acaso(), b.lado + (acaso() * 2 - 1) * (b.meia + 0.3));
          nevoa.push(px, b.y + 0.35, pz, acaso(), dx, dz, (1.0 + 0.8 * acaso()) * (0.6 + 0.4 * alta) * b.forca, 0.27 * Math.min(1.2, alta));
        }
      }
    }
    const malha = (g: THREE.BufferGeometry, m: THREE.Material, nome: string, ordem: number): void => {
      const o = new THREE.Mesh(g, m); o.name = nome; o.renderOrder = ordem; o.receiveShadow = true; o.frustumCulled = false; this.grupo.add(o);
    };
    malha(cortina.geometria(), material('r48_cortina', VERTICE_CORTINA, COR_CORTINA), 'r48-cortina', 2);
    malha(espuma.geometria(), material('r48_espuma', VERTICE_ESPUMA, COR_ESPUMA), 'r48-espuma', 3);

    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(gotas, 3));
    gg.setAttribute('sorte', new THREE.Float32BufferAttribute(sorte, 4));
    gg.setAttribute('forma', new THREE.Float32BufferAttribute(forma, 1));
    this.gotas = new THREE.Points(gg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: { uAltura: { value: 1 }, uLuz: { value: new THREE.Color(1, 1, 1) }, uR48T: tempoDoEnsaio, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
      vertexShader: `attribute vec4 sorte; attribute float forma; uniform float uAltura; uniform float uR48T; varying float vA;
        #include <fog_pars_vertex>
        void main() {
          float vida = 2.0 * sorte.y / 9.8 + 0.08, t = mod(uR48T + sorte.w * 7.0, vida);
          vec3 p = position + vec3(sorte.x, 0.0, sorte.z) * t; p.y += sorte.y * t - 4.9 * t * t;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = max(1.5, forma * uAltura * projectionMatrix[1][1] * 0.5 / gl_Position.w);
          vA = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.75, 1.0, t / vida));
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform vec3 uLuz; varying float vA;
        #include <fog_pars_fragment>
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0; float r = length(p);
          float a = (1.0 - smoothstep(0.55, 1.0, r)) * vA * 0.9; if (a < 0.02) discard;
          vec3 cor = mix(vec3(0.72, 0.85, 0.91), vec3(1.0), smoothstep(0.7, -0.5, p.y));
          gl_FragColor = vec4(cor * uLuz, a);
          #include <fog_fragment>
        }`,
    }));
    const gn = new THREE.InstancedBufferGeometry();
    gn.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    gn.setIndex([0, 1, 2, 0, 2, 3]);
    const ib = new THREE.InstancedInterleavedBuffer(new Float32Array(nevoa), 8);
    gn.setAttribute('onde', new THREE.InterleavedBufferAttribute(ib, 4, 0));
    gn.setAttribute('como', new THREE.InterleavedBufferAttribute(ib, 4, 4));
    gn.instanceCount = nevoa.length / 8;
    this.nevoa = new THREE.Mesh(gn, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: { uLuz: { value: new THREE.Color(1, 1, 1) }, uR48T: tempoDoEnsaio, uBeiraTempo: uniformsBeira.uBeiraTempo, uBeiraOnda: uniformsBeira.uBeiraOnda,
        tAguaProf: luzAgua.tAguaProf, uAguaTela: luzAgua.uAguaTela, uAguaOlho: luzAgua.uAguaOlho, uAguaPlano: luzAgua.uAguaPlano, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
      vertexShader: `attribute vec4 onde; attribute vec4 como; uniform float uR48T; varying vec2 vP; varying float vA; varying float vS; varying float vProf;
        #include <fog_pars_vertex>
        void main() {
          float t = fract(uR48T / 5.5 + onde.w), r = como.z * (0.55 + 0.9 * t);
          vec3 c = onde.xyz + vec3(como.x, 0.0, como.y) * (1.9 * t) + vec3(0.0, 1.25 * t + r * 0.35, 0.0);
          vec4 mvPosition = modelViewMatrix * vec4(c, 1.0);
          mvPosition.xy += position.xy * r * vec2(1.25, 0.95);
          vProf = -mvPosition.z;
          gl_Position = projectionMatrix * mvPosition;
          vP = position.xy; vS = onde.w * 37.0; vA = como.w * smoothstep(0.0, 0.18, t) * (1.0 - smoothstep(0.45, 1.0, t));
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform vec3 uLuz; uniform float uR48T; varying vec2 vP; varying float vA; varying float vS; varying float vProf;
        uniform sampler2D tAguaProf; uniform vec2 uAguaTela; uniform float uAguaOlho; uniform vec2 uAguaPlano;
        #include <fog_pars_fragment>
        ${BEIRA_VIVA_GLSL}
        void main() {
          float r = length(vP); if (r > 1.0) discard;
          float n = 0.65 * aguaRuido(vP * 1.7 + vec2(vS, vS - uR48T * 0.35)) + 0.35 * aguaRuido(vP * 4.1 + vec2(vS * 1.7, vS - uR48T * 0.6));
          float corpo = (1.0 - r * r); corpo *= corpo;
          float d = textureLod(tAguaProf, gl_FragCoord.xy / uAguaTela, 0.0).x;
          float cena = uAguaOlho > 0.0 ? uAguaPlano.x * uAguaPlano.y / (uAguaPlano.y - d * (uAguaPlano.y - uAguaPlano.x)) : uAguaPlano.x + d * (uAguaPlano.y - uAguaPlano.x);
          float a = vA * corpo * smoothstep(0.12, 0.75, n) * 2.0 * smoothstep(0.0, 0.9, cena - vProf);
          if (a < 0.004) discard;
          gl_FragColor = vec4(vec3(0.93, 0.97, 1.0) * uLuz, a);
          #include <fog_fragment>
        }`,
    }));
    for (const [o, nome, ordem] of [[this.gotas, 'r48-gotas', 4], [this.nevoa, 'r48-nevoa', 5]] as const) { o.name = nome; o.renderOrder = ordem; o.frustumCulled = false; this.grupo.add(o); }
    scene.add(this.grupo);
    this.pes.sort((a, b) => b.forca * b.meia - a.forca * a.meia);
    this.pes.slice(0, 6).forEach((p, i) => { r48Agua.uR48Pe.value[i].set(p.x, p.z, p.dx, p.dz); r48Agua.uR48PeF.value[i].set(p.meia, p.forca, p.nivel, p.parede); });
    R48_PEDRAS.forEach(([px, pz, r, sobe], i) => r48Agua.uR48Pedra.value[i].set(px, pz, r, sobe));
  }

  atualizar(tempo: number, alturaPx: number, luz: THREE.Color): void {
    tempoDoEnsaio.value = tempo;
    this.gotas.material.uniforms.uAltura.value = alturaPx;
    // Mais neutra que o sol, como a espuma da lâmina: gota e névoa não ficam amarelas.
    const cinza = 0.2126 * luz.r + 0.7152 * luz.g + 0.0722 * luz.b;
    for (const o of [this.gotas, this.nevoa]) (o.material.uniforms.uLuz.value as THREE.Color).copy(luz).lerp(CINZA.setRGB(cinza, cinza, cinza), 0.7);
  }

  /** Chamadas, triângulos e a área transparente (px do alvo de 720 de lado) das malhas na vista. */
  conta(camera: THREE.Camera, largura = 720, altura = 1560): Record<string, number> {
    const out: Record<string, number> = { chamadas: 0, triangulos: 0 };
    const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), v = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
    for (const o of this.grupo.children as THREE.Mesh[]) {
      out.chamadas++;
      const p = o.geometry.getAttribute('position'), ix = o.geometry.index;
      let px = 0;
      if (o.name === 'r48-nevoa') {
        const e = o.geometry.getAttribute('como'), n = (o.geometry as THREE.InstancedBufferGeometry).instanceCount;
        const w = o.geometry.getAttribute('onde'), escala = (altura / 2) * camera.projectionMatrix.elements[5];
        out.triangulos += 2 * n;
        for (let i = 0; i < n; i++) {
          v[0].set(w.getX(i), w.getY(i) + 1, w.getZ(i), 1).applyMatrix4(m);
          if (Math.abs(v[0].x / v[0].w) < 1 && Math.abs(v[0].y / v[0].w) < 1) px += Math.PI * 1.25 * 0.95 * ((e.getZ(i) * escala) / v[0].w) ** 2;
        }
      } else if (ix) {
        out.triangulos += ix.count / 3;
        for (let k = 0; k < ix.count; k += 3) {
          for (let c = 0; c < 3; c++) { const i = ix.getX(k + c); v[c].set(p.getX(i), p.getY(i), p.getZ(i), 1).applyMatrix4(m); v[c].divideScalar(v[c].w); }
          if (v.some((q) => Math.abs(q.x) < 1 && Math.abs(q.y) < 1)) px += (Math.abs((v[1].x - v[0].x) * (v[2].y - v[0].y) - (v[2].x - v[0].x) * (v[1].y - v[0].y)) / 2) * (largura / 2) * (altura / 2);
        }
      } else out.gotas = p.count;
      out[o.name] = Math.round(px);
    }
    return out;
  }
}

/** O que a lâmina lê: o pé de cada queda (para a espuma do poço) e as pedras da corredeira. */
export const r48Agua = {
  uR48Pe: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 1, 0)) },
  uR48PeF: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -99, 0)) },
  uR48Boca: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 1, 0)) },
  uR48BocaF: { value: Array.from({ length: 6 }, () => new THREE.Vector2(-99, 0)) },
  uR48Pedra: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0.1, 0)) },
};

/** A corredeira de ensaio na própria lâmina: ondas paradas, calombo sobre a pedra e o buraco branco atrás dela. */
export const R48_ONDA_GLSL = `
uniform vec4 uR48Pe[6];
uniform vec4 uR48PeF[6];
uniform vec4 uR48Boca[6];
uniform vec2 uR48BocaF[6];
uniform vec4 uR48Pedra[6];
// Altura (u) da água brava; \`branco\`: a espuma dela.
float r48Onda(vec2 p, vec2 dir, float forca, float t, out float branco) {
  branco = 0.0;
  if (forca <= 0.0) return 0.0;
  vec2 lado = vec2(-dir.y, dir.x);
  float n = aguaRuido(p * 0.8 + vec2(0.0, 0.15 * t)), n2 = aguaRuido(p * 2.1 - dir * t * 0.9);
  // Cristas curtas e curvas, atravessadas na corrente, que quase não saem do lugar.
  vec2 q = vec2(dot(p, vec2(0.985, 0.17)), dot(p, vec2(-0.17, 0.985)));
  float c1 = 1.0 - abs(2.0 * aguaRuido(vec2(q.x * 1.25 - t * 0.10, q.y * 0.62 + 0.2 * sin(t * 0.7))) - 1.0);
  float c2 = 1.0 - abs(2.0 * aguaRuido(vec2(q.x * 2.5 - t * 0.35 + 5.0, q.y * 1.3 + 2.0)) - 1.0);
  float crista = c1 * c1 * (0.6 + 0.4 * c2) + 0.22 * c2 * c2;
  float h = (0.26 * crista + 0.05 * n2) * forca * (0.55 + 0.75 * n);
  branco = forca * smoothstep(0.38, 0.95, crista * (0.75 + 0.5 * n));
  for (int k = 0; k < 6; k++) {
    vec2 r = p - uR48Pedra[k].xy; float R = uR48Pedra[k].z;
    float s = dot(r, dir) / R, l = dot(r, lado) / R;
    if (abs(l) > 3.0 || s < -3.0 || s > 8.0) continue;
    float funda = step(uR48Pedra[k].w, 0.0);
    // O calombo por cima da submersa; o travesseiro na cara da que sai.
    h += forca * R * mix(0.32 * exp(-((s + 1.25) * (s + 1.25) * 3.0 + l * l * 0.8)), 0.5 * exp(-((s + 0.1) * (s + 0.1) * 0.9 + l * l * 0.8)), funda);
    h -= forca * R * 0.3 * exp(-((s - 1.7) * (s - 1.7) * 1.4 + l * l * 0.9));
    float rabo = smoothstep(0.7, 1.5, s) * (1.0 - smoothstep(2.0, 7.0, s)) * exp(-l * l / (0.5 + 0.16 * max(s, 0.0)));
    float cara = (1.0 - funda) * exp(-((s + 1.1) * (s + 1.1) * 5.0 + l * l * 0.7));
    branco = max(branco, forca * max(rabo, 0.8 * cara));
  }
  return h;
}
`;

let atual: AguaBrava | null = null;
/** Monta uma vez, com a janela pronta, e anda o relógio. `__r48tempo` congela o instante (captura). */
export function r48Quadro(scene: THREE.Scene, camera: THREE.Camera, semente: number, x: number, z: number, alturaPx: number, luz: THREE.Color, tempo: number): void {
  if (!R48) return;
  atual ??= new AguaBrava(scene, semente, x, z);
  atual.atualizar(tempo, alturaPx, luz);
  (window as unknown as { __r48: unknown }).__r48 = { conta: () => atual?.conta(camera), grupo: atual.grupo, pes: atual.pes };
}
/** O relógio da água: o congelado da captura, ou o do jogo. */
export const r48Tempo = (t: number): number => (R48 ? (window as unknown as { __r48tempo?: number }).__r48tempo ?? t : t);
