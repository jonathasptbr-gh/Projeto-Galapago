import * as THREE from 'three';
import { criarFormasDaCena } from './formas_cena_view';
import { comLuzDaNoite, comSombraDaNoite } from './luz_dos_elementos';
import { comAtributoBrilho, instancias, novosPontos, pixelsAtlasAsas, pixelsDiscoSuave, texturaDeDados } from './malhas_cena';
import { criarRasteira, type OpcoesCenarioView, type PorPonto, type VentoDaRasteira } from './rasteira_view';
import { CenarioVivo, DEFS_CENA, maxPlantasCena, type ContextoCena, type ExtraCena, type MundoCena, type Ser } from './sim/cenario_vivo';
import { criarChaoLembrado, type LeituraDoChao, type LugarMudado } from './sim/chao_lembrado';
import type { TrocaDeJanela } from './sim/continuidade';
import type { JogadorMicro } from './sim/microfauna';
import { A_MAIS_MAX, pertoNaVista, tetoNaVista } from './sim/vista_larga';
import { subirAte } from './subir_atributo';

/**
 * CENÁRIO VIVO (E3e): o desenho e a ligação. A regra é `sim/cenario_vivo.ts`.
 * Só vida visual, sem sombra, em no máximo CINCO chamadas com teto (a mesma
 * receita do E3d):
 * - **pontos** (`THREE.Points`): de longe, todo ser vira um ponto e cada flor
 *   além de `flor_perto_m` também (a folhagem rasteira de longe some na grama);
 * - **vagalumes** (`THREE.Points` aditivo): sempre pontos, piscando, de
 *   tamanho fixo na tela: na câmera alta um ponto de mundo some (sub-pixel).
 *   R10: cada um é um disco de borda suave (textura minúscula), miolo claro e
 *   halo saturado, piscando mais forte (`vagalume_novo`; fixo desde o R19);
 * - **formas**: de perto, o corpo da libélula e da borboleta, e o esquilo com o buraco dele (`formas_cena_view`);
 * - **asas** (`InstancedMesh` de um quadrado): de perto, as duas asas da
 *   borboleta e da libélula, batendo. R10: borboleta e libélula quase no
 *   tamanho real ("não precisamos de insetos gigantes"), destacadas por cores
 *   mais vivas e um brilho leve (emissão por instância, atributo `brilho`).
 *   R17: o desenho vem de um atlas (`pixelsAtlasAsas`): a borboleta com a 2ª
 *   cor e o preto na borda e na mancha, até `borboleta_perto_m`; a libélula
 *   com dois pares batendo sem parar, agitados;
 * - **rasteira**: a flor e a folhagem baixa de perto (`rasteira_view`).
 *
 * Aqui fica o laço único dos seres: a ordem deles dá a vaga de cada um nas formas, nas asas e nos pontos, e os pontos dos seres vêm
 * depois dos da rasteira. Se o chão lido ainda vale, responde `sim/chao_lembrado`.
 */

/** O mundo como o cenário vivo o lê: a regra e o desenho. */
export type MundoCenaView = MundoCena & LeituraDoChao;

export interface CenarioVivoView {
  /** R18: `extra` traz os abalos e o vento que leva os voadores. */
  quadro(dt: number, j: JogadorMicro, ctx: ContextoCena, m: MundoCenaView, fugindo: readonly { x: number; z: number }[], extra?: ExtraCena): void;
  chamar(x: number, z: number, m: MundoCenaView, noite: boolean): number;
  /**
   * R17 (d): o chão mudou (cratera, aterro): relê a altura das plantas e dos
   * seres no próximo quadro (antes a flor ficava no ar sobre a cratera).
   */
  chaoMudou(onde: LugarMudado): void;
  /** DS20: a janela andou: relê só o chão do que ela alcança e o dos `lugares` (lajes que entraram ou saíram), do quadro seguinte em diante. */
  janelaMudou(troca: TrocaDeJanela, lugares?: readonly LugarMudado[]): void;
  /** B62: a lista de árvores mudou; os esquilos relêem os troncos (com `troca`, só os que ela alcança). */
  troncosMudaram(troca?: TrocaDeJanela): void;
  /**
   * AC19: monta as manchas e a rasteira em volta de `(x, z)` de uma vez (a
   * abertura, atrás da tela de carregamento): o 1º quadro do jogo já as acha.
   */
  antecipar(x: number, z: number, posicao: number, m: MundoCenaView): void;
  /** AC19: ms da rasteira no último quadro (o chão das plantas novas e o refazer), para o registro (`vida_plantas`). */
  plantasMs(): number;
  readonly sim: CenarioVivo;
  estado(): Record<string, unknown>;
}

const MAX = tetoNaVista(DEFS_CENA.populacao.max, DEFS_CENA.populacao.raio_m, A_MAIS_MAX) + 16;
/** R17: a libélula tem quatro asas (dois pares); a borboleta, duas. */
const MAX_ASAS = MAX * 4;
const COR = { corpoBorboleta: 0x2a2420 };

/**
 * R17: o desenho das asas pelo atlas (`pixelsAtlasAsas`): recorte, 2ª cor
 * (`asaInfo.rgb`, por instância) e tinta preta; `asaInfo.w` escolhe a metade
 * (0 borboleta, 1 libélula). Vem por cima do brilho (`comBrilho`), no mesmo
 * programa: nenhuma chamada a mais.
 */
function comDesenhoDasAsas(mat: THREE.MeshLambertMaterial, atlas: THREE.Texture, tinta: number): void {
  const antes = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    antes.call(mat, sh, r);
    sh.uniforms.uAsasAtlas = { value: atlas };
    sh.uniforms.uAsaTinta = { value: tinta };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 asaInfo;\nvarying vec4 vAsaInfo;\nvarying vec2 vAsaUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAsaInfo = asaInfo;\nvAsaUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uAsasAtlas;\nuniform float uAsaTinta;\nvarying vec4 vAsaInfo;\nvarying vec2 vAsaUv;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec4 asaDesenho = texture2D(uAsasAtlas, vec2((vAsaUv.x + vAsaInfo.w) * 0.5, vAsaUv.y));
      if (asaDesenho.a < 0.5) discard;
      diffuseColor.rgb = mix(diffuseColor.rgb, vAsaInfo.rgb, asaDesenho.r) * (1.0 - uAsaTinta * asaDesenho.g);`);
  };
  mat.customProgramCacheKey = () => 'cenario-asas-r17';
}

export function criarCenarioVivoView(scene: THREE.Scene, semente: number, vento?: VentoDaRasteira, opcoes: OpcoesCenarioView = {}): CenarioVivoView {
  const sim = new CenarioVivo(semente);
  const chao = criarChaoLembrado(MAX);
  const MAX_PONTOS = MAX + maxPlantasCena();
  const D = DEFS_CENA.desenho, DT = D.detalhe;
  const VN = D.vagalume_novo, BN = D.borboleta_nova, LN = D.libelula_nova;

  // A ordem em que os materiais nascem é a do desenho (o three ordena os opacos por ela): formas, asas, rasteira, pontos, vagalumes.
  const formas = criarFormasDaCena(MAX * 2, chao);
  // A asa: um quadrado no plano do chão, da raiz (z = 0) à ponta (z = 1).
  const asaGeo = new THREE.PlaneGeometry(1, 1);
  asaGeo.rotateX(-Math.PI / 2);
  asaGeo.translate(0, 0, 0.5);
  const asas = instancias(asaGeo, MAX_ASAS, 'cenario-asas', THREE.DoubleSide);
  const brilhoAsas = comAtributoBrilho(asas, MAX_ASAS);
  // R17: a 2ª cor e a metade do atlas (0 borboleta, 1 libélula) por asa.
  const asaInfo = new THREE.InstancedBufferAttribute(new Float32Array(MAX_ASAS * 4), 4);
  asaInfo.setUsage(THREE.DynamicDrawUsage);
  asas.geometry.setAttribute('asaInfo', asaInfo);
  comDesenhoDasAsas(asas.material as THREE.MeshLambertMaterial, texturaDeDados(pixelsAtlasAsas(DT.textura_px), 2 * DT.textura_px, DT.textura_px), DT.tinta);
  const rasteira = criarRasteira(sim, chao, vento, opcoes);
  const pontos = novosPontos(MAX_PONTOS, 'cenario-pontos', comLuzDaNoite(new THREE.PointsMaterial({ size: D.ponto_m, vertexColors: true, sizeAttenuation: false })));
  const disco = new THREE.DataTexture(pixelsDiscoSuave(VN.textura_px, VN.miolo, VN.halo), VN.textura_px, VN.textura_px, THREE.RGBAFormat);
  disco.colorSpace = THREE.SRGBColorSpace;
  disco.magFilter = THREE.LinearFilter;
  disco.minFilter = THREE.LinearFilter;
  disco.generateMipmaps = false;
  disco.needsUpdate = true;
  // R10: o vagalume é o disco suave (fixo desde o R19).
  const matLuzes = new THREE.PointsMaterial({
    map: disco, size: VN.px, vertexColors: true, sizeAttenuation: false, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  });
  const luzes = novosPontos(MAX, 'cenario-vagalumes', matLuzes);
  for (const im of [formas.malha, asas, rasteira.malha]) comSombraDaNoite(im.material as THREE.MeshLambertMaterial);
  scene.add(formas.malha, asas, rasteira.malha, pontos.obj, luzes.obj);

  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  const c = new THREE.Color(), c2 = new THREE.Color();
  let tempo = 0;
  const ultimos = { formas: 0, asas: 0, rasteira: 0, pontos: 0, vagalumes: 0, chamadas: 0 };
  /** Quantas asas o quadro já pôs (zerada no começo do `quadro`). */
  let na = 0;

  const ponto = (alvo: { pos: Float32Array; cor: Float32Array }, i: number, x: number, y: number, z: number, cor: THREE.Color, k = 1): void => {
    alvo.pos[i * 3] = x; alvo.pos[i * 3 + 1] = y; alvo.pos[i * 3 + 2] = z;
    alvo.cor[i * 3] = cor.r * k; alvo.cor[i * 3 + 1] = cor.g * k; alvo.cor[i * 3 + 2] = cor.b * k;
  };

  const florDeLonge: PorPonto = (i, x, y, z, cor) => ponto(pontos, i, x, y, z, cor);

  /** `cor2` a 2ª cor do desenho; `metade` a do atlas (0 borboleta, 1 libélula). */
  const asa = (x: number, y: number, z: number, rumo: number, bate: number, larg: number, comp: number, cor: THREE.Color, brilho: number, cor2: THREE.Color, metade: number): void => {
    for (let lado = 1; lado >= -1; lado -= 2) {
      if (na >= MAX_ASAS) return;
      o.position.set(x, y, z);
      o.rotation.set(bate * lado, -rumo, 0);
      o.scale.set(larg, 1, comp * lado);
      o.updateMatrix();
      asas.setMatrixAt(na, o.matrix);
      asas.setColorAt(na, cor);
      brilhoAsas.setX(na, brilho);
      asaInfo.setXYZW(na, cor2.r, cor2.g, cor2.b, metade);
      na++;
    }
  };
  /** O laço da borboleta e da libélula em volta do lugar delas, no instante `tt` (raio `r`, ritmo `w`). */
  const lacoX = (s: Ser, tt: number, r: number, w: number): number => s.casaX + (s.der?.ox ?? 0) + Math.cos(tt * w + s.fase * 6) * r + Math.sin(tt * 1.3) * 0.3;
  const lacoZ = (s: Ser, tt: number, r: number, w: number): number => s.casaZ + (s.der?.oz ?? 0) + Math.sin(tt * w * 1.4 + s.fase * 4) * r * 0.8;

  return {
    sim,
    quadro(dt, j, ctx, m, fugindo, extra) {
      tempo += dt;
      // R10: borboleta e libélula no tamanho novo (fixo desde o R19).
      const kb = BN.x;
      sim.passo(dt, j, ctx, m, fugindo, extra);
      rasteira.quadro(j, m, !!extra?.adiar, florDeLonge);
      chao.enxugar();
      formas.abrir(sim.seres);
      na = 0;
      let np = rasteira.pontos(), nl = 0;
      for (const s of sim.seres.values()) {
        const t = tempo + s.fase * 17;
        // R18c: no clima ruim some aos poucos (o voador desce para a vegetação e encolhe; o esquilo, na copa).
        const al = s.alfa;
        if (al <= 0.02) continue;
        if (s.esp === 'vagalume') {
          // Deriva lenta sobre o capim e pisca (aditivo: apagado some).
          // R18: levado pelo vento (`der`), o enxame se espalha e sobe; depois volta.
          const dv = s.der;
          const x = s.casaX + (dv?.ox ?? 0) + Math.cos(t * 0.31 + s.fase * 7) * 0.9;
          const z = s.casaZ + (dv?.oz ?? 0) + Math.sin(t * 0.27 + s.fase * 5) * 0.9;
          const y = chao.doSer(s.id, s.casaX, s.casaZ, m, 0.5) + s.alto + 0.3 * Math.sin(t * 0.5 + s.fase * 3) + 0.6 * (dv?.disp ?? 0);
          const brilho = Math.pow(Math.max(0, Math.sin(t * 1.7 + s.fase * 20)), 3);
          // Novo: a cor está na textura (miolo e halo); o vértice só dá o pisca.
          if (nl < MAX) {
            ponto(luzes, nl++, x, y - (1 - al) * s.alto, z, c.setRGB(1, 1, 1), (VN.brilho[0] + (VN.brilho[1] - VN.brilho[0]) * brilho) * al);
          }
          continue;
        }
        let x = s.x, z = s.z, y: number, rumo: number;
        if (s.esp === 'borboleta' || s.esp === 'libelula') {
          const lib = s.esp === 'libelula';
          // Laço em volta do lugar; a libélula mais larga e mais rápida; R25: a borboleta, em volta da flor dela.
          const r = lib ? 2 : 0.55, w = lib ? 0.9 : 0.5;
          // R18: empurrada pelo vento ou por um abalo (`der`), retoma o laço depois.
          x = lacoX(s, t, r, w);
          z = lacoZ(s, t, r, w);
          rumo = Math.atan2(lacoZ(s, t + 0.05, r, w) - z, lacoX(s, t + 0.05, r, w) - x);
          y = chao.doSer(s.id, s.casaX, s.casaZ, m, 0.5) + s.alto * (0.3 + 0.7 * al) + (lib ? 0.08 * Math.sin(t * 2) : 0.22 * Math.abs(Math.sin(t * 2.6))) + 0.5 * (s.der?.disp ?? 0);
        } else {
          // R18e: o esquilo (e o buraco dele) em forma, a qualquer distância.
          formas.esquilo(s, t, dt, m);
          continue;
        }
        // R17: a borboleta segue forma (com o desenho) mais longe; são poucas.
        const longe = Math.hypot(x - j.x, z - j.z) > pertoNaVista(s.esp === 'borboleta' ? DT.borboleta_perto_m : D.perto_m);
        if (s.esp === 'borboleta') {
          const cores = BN.cores;
          const k = Math.floor(s.fase * cores.length) % cores.length;
          c.setHex(cores[k]);
          c2.setHex(DT.cores2_borboleta[k % DT.cores2_borboleta.length]);
        } else c.setHex(LN.corpo);
        if (longe) {
          if (np < MAX_PONTOS) ponto(pontos, np++, x, y, z, c);
          continue;
        }
        if (s.esp === 'borboleta') {
          const kba = kb * al;
          asa(x, y, z, rumo, 0.9 * Math.sin(t * 16), 0.09 * kba, 0.11 * kba, c, BN.brilho, c2, 0);
          formas.corpo(x, y, z, rumo, 0.05 * kba, 0.015 * kba, 0.015 * kba, c.setHex(COR.corpoBorboleta));
        } else {
          const kl = LN.x * al;
          formas.corpo(x, y, z, rumo, 0.1 * kl, 0.014 * kl, 0.014 * kl, c, LN.brilho);
          // R17: dois pares batendo sem parar, agitados: ritmo próprio de cada
          // uma (~8–10 Hz), o par de trás defasado e um tremor na amplitude.
          const LB = DT.libelula_bate;
          const fase = t * (LB.rad_s[0] + (LB.rad_s[1] - LB.rad_s[0]) * ((s.fase * 7.31) % 1));
          const amp = LB.amplitude * (1 - LB.tremor + LB.tremor * Math.sin(t * 7.3 + s.fase * 11));
          c.setHex(LN.asa);
          const ux = Math.cos(rumo) * kl, uz = Math.sin(rumo) * kl;
          asa(x + ux * 0.04, y + 0.01 * kl, z + uz * 0.04, rumo, amp * Math.sin(fase), 0.035 * kl, 0.1 * kl, c, LN.brilho, c, 1);
          asa(x + ux * 0.004, y + 0.01 * kl, z + uz * 0.004, rumo, amp * Math.sin(fase - LB.fase_tras), 0.035 * kl, 0.095 * kl, c, LN.brilho, c, 1);
        }
      }
      const nf = formas.fechar(), nr = rasteira.malha.count;
      asas.count = na;
      asas.visible = na > 0;
      subirAte(asas.instanceMatrix, na);
      subirAte(asas.instanceColor, na);
      subirAte(brilhoAsas, na);
      subirAte(asaInfo, na);
      pontos.geo.setDrawRange(0, np);
      pontos.obj.visible = np > 0;
      subirAte(pontos.geo.attributes.position as THREE.BufferAttribute, np);
      subirAte(pontos.geo.attributes.color as THREE.BufferAttribute, np);
      luzes.geo.setDrawRange(0, nl);
      luzes.obj.visible = nl > 0;
      subirAte(luzes.geo.attributes.position as THREE.BufferAttribute, nl);
      subirAte(luzes.geo.attributes.color as THREE.BufferAttribute, nl);
      ultimos.formas = nf;
      ultimos.asas = na;
      ultimos.rasteira = nr;
      ultimos.pontos = np;
      ultimos.vagalumes = nl;
      ultimos.chamadas = +(nf > 0) + +(na > 0) + +(nr > 0) + +(np > 0) + +(nl > 0);
    },
    chamar(x, z, m, noite) {
      return sim.chamar(x, z, m, noite);
    },
    chaoMudou(onde) {
      chao.relevoMudou(onde);
      sim.relevoMudou();
      rasteira.refazer('ja');
    },
    janelaMudou(troca, lugares = []) {
      chao.janelaMudou(troca, lugares);
      rasteira.refazer('aosPoucos');
    },
    troncosMudaram: (troca) => sim.troncosMudaram(troca),
    antecipar(x, z, posicao, m) {
      sim.prepararManchas(x, z, m, posicao);
      rasteira.deUmaVez({ x, z, movendo: false, correndo: false, noAr: false, escondida: false }, m, florDeLonge);
    },
    plantasMs: rasteira.ms,
    estado() {
      return { ...sim.estado(), desenho: { ...ultimos }, preparo: { ...rasteira.preparo, pontosPlantas: rasteira.pontos() } };
    },
  };
}
