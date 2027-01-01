import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { afterEach, describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { aguaMenor } from '../src/agua_menor';
import {
  caixaDoReflexo, CENTRO_DO_CORPO, corpoRefletido, FORCA_NO_LAGO, informarAnimal, ladoDoAlvo, nivelDoRioPerto, projecaoEspelhada, RAIO_DO_CORPO, type CameraDaAgua,
} from '../src/agua_reflexo_corpo';
import { configurarQualidadeAgua, copiarFundoAgua, criarPocas, ligarAguaDoQuadro, ligarFundoAgua, luzAgua, materialAguaRasa, NOME_NEVOA_DA_QUEDA } from '../src/agua_relevo_view';
import { CameraVista } from '../src/camera_vista';
import { campoAguaDaJanela, origemDoSelo } from '../src/mundo_chunks';
import type { Pipeline } from '../src/render';
import { SEMENTE_MUNDO } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { montarLobo } from '../src/world_gen';
import { Glsl, trecho } from './apoio/glsl';
import { compilar, FONTE_MINIMO_AGUA } from './apoio/shader';

// O passe do alvo menor tem os testes dele (`agua_menor.test.ts`).
aguaMenor.escolha = 0;

afterEach(() => {
  informarAnimal(null);
  ligarFundoAgua(null);
  configurarQualidadeAgua(true, true, 'cena');
});

/** A câmera do jogo olhando para `alvo`, com `olho` (infinito = ortográfica), e os termos dela na água. */
function camera(alvo: THREE.Vector3, olho = Infinity): { cam: CameraVista; agua: CameraDaAgua } {
  const cam = new CameraVista(-4, 4, 7, -7, 1, 200);
  cam.olho = olho;
  cam.position.copy(alvo).add(new THREE.Vector3(5, 20, 14).normalize().multiplyScalar(Number.isFinite(olho) ? olho : 40));
  cam.lookAt(alvo);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  const direita = new THREE.Vector3(), cima = new THREE.Vector3(), tras = new THREE.Vector3();
  cam.matrixWorld.extractBasis(direita, cima, tras);
  return { cam, agua: { pos: cam.position, dir: tras.negate(), direita, cima, meiaTela: new THREE.Vector2(4, 7), olho: Number.isFinite(olho) ? olho : 0 } };
}

const CENAS = [['ortográfica', Infinity, 0], ['na câmera próxima', 14, 0], ['longe da origem', Infinity, -90_000]] as const;

/** O reflexo pronto: a projeção do alvo e a leitura da lâmina, na GLSL que o jogo compila. */
function montar(olho: number, longe: number) {
  const pe = new THREE.Vector3(longe + 3, 2.1, longe - 4), nivel = 2.3, comprimento = 1.2;
  const { cam, agua } = camera(pe, olho);
  const caixa = new THREE.Vector4();
  const perto = caixaDoReflexo({ raiz: new THREE.Object3D(), comprimento, nivel }, pe, agua, caixa)!;
  const p = projecaoEspelhada(cam.projectionMatrix, cam.matrixWorldInverse, nivel, caixa, agua.olho > 0 ? perto : 1, 4 * RAIO_DO_CORPO * comprimento, new THREE.Matrix4());
  const { fragmentShader } = compilar(materialAguaRasa(), FONTE_MINIMO_AGUA);
  let lido: number[] = [];
  const v = (x: THREE.Vector3): number[] => x.toArray();
  const texto = trecho(fragmentShader, '// O ponto (relativo à câmera, na base dela', '#include <color_fragment>');
  const decl = 'uniform vec3 uAguaCamPos;\nuniform vec3 uAguaCamDir;\nuniform vec3 uAguaCamDireita;\nuniform vec3 uAguaCamCima;\nuniform vec2 uAguaMeiaTela;\nuniform float uAguaOlho;\n';
  // O avaliador corre em float32; perto da origem, para o teste medir a conta e não o arredondamento.
  const base = new THREE.Vector3(longe, 0, longe);
  const ler = new Glsl(decl + texto).por({
    uAguaCamPos: v(agua.pos.clone().sub(base)), uAguaCamDir: v(agua.dir), uAguaCamDireita: v(agua.direita), uAguaCamCima: v(agua.cima),
    uAguaMeiaTela: agua.meiaTela.toArray(), uAguaOlho: agua.olho, uAguaCorpoCaixa: caixa.toArray(), uAguaCorpoLugar: [pe.x - longe, nivel, pe.z - longe],
    tAguaCorpo: { em: (x: number, y: number) => { lido = [x, y]; return [0.2, 0.1, 0, 0.5]; } },
  }).funcao<number[]>('aguaCorpoRefletido');
  /** Onde a lâmina no ponto `o` lê o alvo com o raio `d`, em 0..1; `null` = não leu. */
  const leitura = (o: THREE.Vector3, d: THREE.Vector3): number[] | null => {
    lido = [];
    const cor = ler(v(o.clone().sub(base)), v(d));
    if (!lido.length) { expect(cor[3]).toBe(0); return null; }
    return lido;
  };
  const noAlvo = (h: THREE.Vector3): THREE.Vector4 => new THREE.Vector4(h.x, h.y, h.z, 1).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(p);
  return { pe, nivel, comprimento, cam, agua, caixa, noAlvo, leitura, ler };
}

describe('o reflexo do animal do jogador', () => {
  it.each(CENAS)('%s: a água lê, em cada ponto, o pedaço do corpo que o raio dela acha', (_n, olho, longe) => {
    const { pe, nivel, agua, noAlvo, leitura } = montar(olho, longe);
    let n = 0;
    // A lâmina da poça ao lado não fica no nível em que o corpo foi espelhado.
    for (const agualvo of [nivel, nivel - 0.15, nivel + 0.1]) for (const [x, y, z] of [[0, 0.5, 0], [0.4, 0.7, 0.2], [-0.5, 0.35, -0.3], [0.1, 0.9, 0.5]]) {
      for (const [ox, oz] of [[0, 0], [0.03, -0.02]]) {
        const normal = new THREE.Vector3(ox, 1, oz).normalize();
        let h = new THREE.Vector3(pe.x + x, nivel + y, pe.z + z), o = h.clone(), d = new THREE.Vector3();
        // De trás para a frente: a água de onde o raio, na onda, chega a `h` (na perspectiva a vista muda com o ponto).
        for (let k = 0; k < 30; k++) {
          const vista = agua.olho > 0 ? o.clone().sub(agua.pos).normalize() : agua.dir.clone();
          d = vista.reflect(normal);
          // Com onda, a lâmina supõe o acerto ao lado do centro do corpo: `h` vai para lá.
          if (ox) {
            const plano = new THREE.Vector3(d.x, 0, d.z).normalize(), r = h.clone().sub(pe).setY(0);
            h = h.clone().addScaledVector(plano, -r.dot(plano));
          }
          o = h.clone().addScaledVector(d, -(h.y - agualvo) / d.y);
        }
        const q = noAlvo(h), lido = leitura(o, d);
        expect(lido, 'dentro do retângulo').not.toBeNull();
        // Um décimo de pixel no alvo de 128. Na perspectiva, a poça de outro nível erra até um: ali conta em que ponto do raio o corpo está.
        const folga = agua.olho > 0 && agualvo !== nivel ? 8e-3 : 8e-4;
        expect(Math.abs((q.x / q.w) * 0.5 + 0.5 - lido![0])).toBeLessThan(folga);
        expect(Math.abs((q.y / q.w) * 0.5 + 0.5 - lido![1])).toBeLessThan(folga);
        n++;
      }
    }
    expect(n).toBe(24);
  });

  it.each(CENAS)('%s: o que está sob a água é cortado, o mais baixo do raio tapa o resto e a face não vira', (_n, olho, longe) => {
    const { pe, nivel, comprimento, cam, noAlvo } = montar(olho, longe);
    const z = (h: number, dx = 0): number => { const q = noAlvo(new THREE.Vector3(pe.x + dx, nivel + h, pe.z)); return q.z / q.w; };
    expect(z(-0.02)).toBeLessThan(-1);
    expect(z(0.02)).toBeGreaterThan(-1);
    expect(z(0.5)).toBeGreaterThan(z(0.2));
    expect(z(2 * RAIO_DO_CORPO * comprimento)).toBeLessThan(1);
    const giro = (f: (p: THREE.Vector3) => { x: number; y: number }): number => {
      const [a, b, c] = [[0, 0.3, 0], [0.3, 0.3, 0], [0, 0.3, 0.3]].map(([x, y, w]) => f(new THREE.Vector3(pe.x + x, nivel + y, pe.z + w)));
      return Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    };
    // O chão de cima, visto de cima, no reflexo se vê por baixo: é a outra face, com o mesmo giro que o corpo teria.
    const alvo = giro((p) => { const q = noAlvo(p); return { x: q.x / q.w, y: q.y / q.w }; });
    expect(alvo).toBe(-giro((p) => p.project(cam)));
  });

  it.each(CENAS)('%s: com o animal longe do centro da tela, o retângulo ainda o contém, justo', (_n, olho, longe) => {
    const comprimento = 1.2, nivel = 2.3, r = RAIO_DO_CORPO * comprimento, caixa = new THREE.Vector4();
    for (const [dx, dz] of [[2, 1], [-2, -3], [1.5, 3]]) {
      const alvo = new THREE.Vector3(longe, 2, longe), pe = alvo.clone().add(new THREE.Vector3(dx, 0.1, dz)), { cam, agua } = camera(alvo, olho);
      expect(caixaDoReflexo({ raiz: new THREE.Object3D(), comprimento, nivel }, pe, agua, caixa)).not.toBeNull();
      const centro = new THREE.Vector3(pe.x, 2 * nivel - pe.y - CENTRO_DO_CORPO * comprimento, pe.z), lados = [0, 0, 0, 0];
      for (let k = 0; k < 400; k++) {
        const y = 1 - (2 * k + 1) / 400, s = Math.sqrt(1 - y * y), g = k * 2.39996;
        const p = new THREE.Vector3(s * Math.cos(g), y, s * Math.sin(g)).multiplyScalar(r).add(centro).project(cam);
        const qx = (p.x - caixa.x) * caixa.z, qy = (p.y - caixa.y) * caixa.w;
        [qx, -qx, qy, -qy].forEach((q, i) => { lados[i] = Math.max(lados[i], q); });
      }
      for (const l of lados) { expect(l).toBeLessThan(1.02); expect(l).toBeGreaterThan(0.8); }
    }
  });

  it.each(CENAS)('%s: a poça ladeira acima, atrás do animal, não o mostra; a da frente e a do nível dele, sim', (_n, olho, longe) => {
    const { pe, nivel, agua, leitura } = montar(olho, longe);
    const atras = new THREE.Vector3(agua.dir.x, 0, agua.dir.z).normalize();
    const le = (acima: number, longeDele: number): boolean => {
      const o = pe.clone().setY(nivel + acima).addScaledVector(atras, longeDele);
      const vista = agua.olho > 0 ? o.clone().sub(agua.pos).normalize() : agua.dir.clone();
      return leitura(o, vista.reflect(new THREE.Vector3(0, 1, 0))) !== null;
    };
    for (const d of [0.1, 0.3, 0.5]) for (const acima of [0.5, 1]) expect(le(acima, d), `${acima} acima, ${d} atrás`).toBe(false);
    expect([le(0, 0.2), le(0.1, 0.2), le(0, -0.3), le(0.5, -0.2)]).toEqual([true, true, true, true]);
  });

  it('na borda do corpo a cor não escurece, e fora do retângulo (ou sem reflexo) nada se lê', () => {
    const { pe, nivel, agua, leitura, ler } = montar(Infinity, 0);
    const d = agua.dir.clone().reflect(new THREE.Vector3(0, 1, 0)), o = new THREE.Vector3(pe.x, nivel + 0.5, pe.z).addScaledVector(d, -0.5 / d.y);
    expect(ler(o.toArray(), d.toArray()).map((c) => +c.toFixed(4))).toEqual([0.4, 0.2, 0, 0.5]);
    expect(leitura(o.clone().add(new THREE.Vector3(3, 0, 0)), d)).toBeNull();
  });

  it('o retângulo contém o lobo inteiro em todos os clipes', async () => {
    const b = readFileSync(new URL('../public/models/Lobo.glb', import.meta.url));
    const gltf = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
    const { wolf } = montarLobo(new THREE.Scene(), gltf as never, 0, 0, 0);
    const comprimento = wolf.comprimento!, centro = new THREE.Vector3(0, CENTRO_DO_CORPO * comprimento, 0), p = new THREE.Vector3();
    let pior = 0;
    for (const clipe of gltf.animations) {
      wolf.mixer.stopAllAction();
      wolf.mixer.clipAction(clipe).reset().play();
      for (let k = 0; k < 6; k++) {
        wolf.mixer.setTime((clipe.duration * k) / 6);
        wolf.root.updateMatrixWorld(true);
        wolf.root.traverse((o) => {
          const m = o as THREE.SkinnedMesh;
          if (!m.isSkinnedMesh) return;
          for (let i = 0; i < m.geometry.attributes.position.count; i += 7) pior = Math.max(pior, m.localToWorld(m.getVertexPosition(i, p)).distanceTo(centro));
        });
      }
    }
    expect(pior / comprimento).toBeLessThan(RAIO_DO_CORPO);
    expect(pior / comprimento).toBeGreaterThan(RAIO_DO_CORPO * 0.6);
  });

  it('o lado do alvo segue o tamanho na tela em degraus, com teto', () => {
    expect([10, 64, 65, 300, 4000].map(ladoDoAlvo)).toEqual([64, 64, 128, 320, 512]);
  });
});

describe('o passe do reflexo do animal no quadro', () => {
  /** Um quadro com o corpo, uma moita e uma lâmina (`qual`), por um renderer que anota. */
  function quadro(qual: 'poca' | 'fixa', x = 0, nevoa = false) {
    const w = 720, h = 1280, prof = new THREE.DepthTexture(w, h);
    const alvo = new THREE.WebGLRenderTarget(w, h, { depthTexture: new THREE.DepthTexture(w, h) });
    ligarFundoAgua({ textura: new THREE.FramebufferTexture(w, h), profundidade: prof, alvoProf: new THREE.WebGLRenderTarget(w, h, { depthTexture: prof }), copiado: false });
    const raiz = new THREE.Group(), osso = new THREE.Group(), pele = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    raiz.add(osso.add(pele));
    raiz.position.x = x;
    raiz.updateMatrixWorld(true);
    const moita = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    const lamina = new THREE.Mesh(new THREE.BufferGeometry(), materialAguaRasa(undefined, { fixa: qual === 'fixa' }));
    const { cam } = camera(new THREE.Vector3()), daQueda = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    daQueda.name = NOME_NEVOA_DA_QUEDA;
    let atual = alvo, limpo = 0x123456;
    const feito: string[] = [], desenhadas: { o: THREE.Object3D; m: THREE.Material; c: THREE.Camera; alvo: THREE.WebGLRenderTarget }[] = [];
    const item = (o: THREE.Mesh) => ({ object: o, geometry: o.geometry, material: o.material as THREE.Material, group: null });
    const renderer = {
      getRenderTarget: () => atual,
      setRenderTarget: (t: THREE.WebGLRenderTarget) => { atual = t; feito.push(t === alvo ? 'cena' : 'outro'); },
      copyFramebufferToTexture: () => feito.push('cor'), copyTextureToTexture: () => feito.push('prof'),
      getClearColor: (c: THREE.Color) => c.setHex(limpo), getClearAlpha: () => 1,
      setClearColor: (c: THREE.ColorRepresentation) => { limpo = new THREE.Color(c).getHex(); },
      clear: (cor: boolean, p: boolean) => { if (cor && p && limpo === 0) feito.push('limpa'); },
      renderLists: { get: () => ({ opaque: [item(moita), item(pele)], transparent: [item(lamina), ...(nevoa ? [item(daQueda)] : [])] }) },
      renderBufferDirect: (c: THREE.Camera, _s: unknown, _g: unknown, m: THREE.Material, o: THREE.Object3D) => { if (o !== lamina) desenhadas.push({ o, m, c, alvo: atual }); },
    } as unknown as THREE.WebGLRenderer;
    const desenhar = (): void => { for (let k = 0; k < 2; k++) copiarFundoAgua(renderer, new THREE.Scene(), cam); };
    return { raiz, pele, cam, alvo, feito, desenhadas, desenhar, limpo: () => limpo };
  }
  const caixa = (): number[] => corpoRefletido.uAguaCorpoCaixa.value.toArray();

  it('na poça: uma vez por quadro, só as malhas do animal, com os materiais dele, e religa a cena', () => {
    const q = quadro('poca');
    informarAnimal({ raiz: q.raiz, comprimento: 1.2, nivel: 0.1, naPoca: true });
    q.desenhar();
    expect(q.feito).toEqual(['cor', 'outro', 'limpa', 'cena']);
    expect(q.limpo()).toBe(0x123456);
    expect(q.desenhadas.map((d) => [d.o, d.m])).toEqual([[q.pele, q.pele.material]]);
    const [d] = q.desenhadas;
    expect(d.alvo.texture).toBe(corpoRefletido.tAguaCorpo.value);
    expect(d.alvo.texture.colorSpace).toBe(THREE.SRGBColorSpace);
    // A luz e a névoa do corpo são as da câmera do quadro; só a projeção muda. Sem outra câmera, o three não a trocaria.
    expect(d.c).not.toBe(q.cam);
    expect(d.c.matrixWorldInverse.equals(q.cam.matrixWorldInverse)).toBe(true);
    expect((d.c as THREE.OrthographicCamera).isOrthographicCamera).toBe(true);
    expect(corpoRefletido.uAguaCorpoLugar.value.toArray()).toEqual([0, 0.1, 0]);
    expect(caixa()[3]).toBeGreaterThan(0);
    expect([d.alvo.width, d.alvo.height]).toEqual([ladoDoAlvo(720 / -caixa()[2]), ladoDoAlvo(1280 / caixa()[3])]);
    expect(d.alvo.width).toBeGreaterThan(64);
  });

  it('sem animal perto da água, fora da tela ou só com o céu: nada se desenha nem se lê', () => {
    for (const [qual, x, com, modo] of [['poca', 0, false, 'cena'], ['poca', 40, true, 'cena'], ['fixa', 0, false, 'cena'], ['poca', 0, true, 'ceu']] as const) {
      const q = quadro(qual, x);
      configurarQualidadeAgua(true, true, modo);
      corpoRefletido.uAguaCorpoCaixa.value.set(0, 0, -1, 1);
      informarAnimal(com ? { raiz: q.raiz, comprimento: 1.2, nivel: 0.1, naPoca: true } : null);
      q.desenhar();
      expect(q.desenhadas.filter((d) => d.o === q.pele)).toEqual([]);
      expect(caixa()).toEqual([0, 0, 0, 0]);
      expect(q.feito).toEqual(['cor']);
    }
    expect(luzAgua.uAguaCorpoCaixa).toBe(corpoRefletido.uAguaCorpoCaixa);
  });

  it('no seco, só a poça ao pé dele o mostra, no nível do pé; longe de toda água, nada', () => {
    for (const naPoca of [true, false]) {
      const q = quadro('poca');
      informarAnimal({ raiz: q.raiz, comprimento: 1.2, nivel: null, naPoca });
      q.desenhar();
      expect(q.desenhadas.map((d) => d.o), `naPoca: ${naPoca}`).toEqual(naPoca ? [q.pele] : []);
    }
    expect(corpoRefletido.uAguaCorpoLugar.value.y).toBe(0);
  });

  it('o nível é o do rio ou lago mais perto, até 7 u da linha d\'água, e acompanha quem anda e a lâmina que troca', () => {
    const lago = (y: number, x0: number, margens: number[]): THREE.Mesh => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(margens.flatMap((_, i) => [i, 0, 0]), 3));
      g.setAttribute('margemAgua', new THREE.Float32BufferAttribute(margens, 1));
      const m = new THREE.Mesh(g);
      m.position.set(x0, y, 0);
      m.updateMatrixWorld();
      return m;
    };
    // O alto começa na terra (a margem funda em -3 não é água) e só molha em x = 102.
    const alto = lago(5, 100, [-3, -2, 1]), baixo = lago(2, 120, [0.5, 1]), dois = [alto, baixo];
    const perto = (x: number, l = dois): number | null => nivelDoRioPerto(x, 0, l);
    expect([96, 94, 110, 114, 121, 129].map((x) => perto(x))).toEqual([5, null, null, 2, 2, null]);
    expect(perto(96)).toBe(5);
    expect(perto(96.1, [lago(7, 100, [1, 1, 1])]), 'outra lâmina no lugar').toBe(7);
    expect(perto(96.1, []), 'sem lâmina').toBeNull();
  });

  it('a lâmina do lago e a da poça leem o animal pela mesma conta; no lago ele é mais fraco', () => {
    for (const fixa of [true, false]) {
      const f = compilar(materialAguaRasa(undefined, { fixa })).fragmentShader, i = f.indexOf('vec4 animal = aguaCorpoRefletido(vAguaMundo, dirRef);');
      expect(i).toBeGreaterThan(0);
      expect(f.slice(f.indexOf('#ifdef BEIRA_VIVA', i), f.indexOf('#endif', i))).toContain(`animal.a *= ${FORCA_NO_LAGO};`);
      expect(f).not.toMatch(/espelho/i);
    }
  });

  it('a névoa da queda à vista copia também a profundidade; sem ela, a de outro quadro não fica; sem refração nem animal nada se copia', () => {
    const q = quadro('poca', 0, true);
    q.desenhar();
    expect(q.feito).toEqual(['cor', 'prof', 'cena']);
    expect(luzAgua.tAguaProf.value).not.toBeNull();
    const r = quadro('poca'), pipeline = { antesDaCena: null as Pipeline['antesDaCena'], fundoAgua: { copiado: false } as never };
    ligarAguaDoQuadro(pipeline);
    pipeline.antesDaCena!(r.cam, 720, 1280);
    r.desenhar();
    expect([r.feito, luzAgua.tAguaProf.value]).toEqual([['cor'], null]);
    const s = quadro('poca');
    configurarQualidadeAgua(false, true, 'ceu');
    s.desenhar();
    expect(s.feito).toEqual([]);
  });

  it('há água ao pé dele só com poça ao alcance, ou na cheia', () => {
    const [ox, oz] = origemDoSelo(SEMENTE_MUNDO), mapa = gerarJanela(ox, oz, SEMENTE_MUNDO), agua = campoAguaDaJanela(mapa, aguaJson);
    const pocas = criarPocas(new THREE.Group()), x = ox + 40.5, z = oz + 30.5;
    expect(pocas.aoPeDe(x, z), 'sem janela').toBe(false);
    agua.agua.fill(0);
    agua.agua[30 * agua.largura + 40] = 0.05;
    pocas.atualizar(agua, mapa, 0);
    expect([0, 7, -7, 9, -9].map((d) => [pocas.aoPeDe(x + d, z), pocas.aoPeDe(x, z + d)])).toEqual([[true, true], [true, true], [true, true], [false, false], [false, false]]);
    expect(pocas.aoPeDe(ox - 50, oz - 50), 'fora da janela').toBe(false);
    agua.aplicarCheia(0.1);
    expect(pocas.aoPeDe(x + 20, z)).toBe(true);
    pocas.dispose();
  });
});
