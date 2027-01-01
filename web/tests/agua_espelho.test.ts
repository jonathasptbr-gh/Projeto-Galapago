import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apontarEspelho, aquecerEspelho, desenharEspelho, desligarEspelho, espelho, grupoDoEspelho, informarAnimal, JanelaDaAgua, recomecarEspelho, soltarEspelho, uniformsDoEspelho } from '../src/agua_espelho';
import { aguaMenor } from '../src/agua_menor';
import { CameraVista } from '../src/camera_vista';
import { configurarQualidadeAgua, copiarFundoAgua, ligarFundoAgua, ligarReflexoDaAgua, luzAgua, materialAguaRasa, NOME_NEVOA_DA_QUEDA } from '../src/agua_relevo_view';
import { registrarSombraSimples } from '../src/copa_sombra_simples';
import { registrarQueda, tirarFolhaCaida } from '../src/folha_caida';
import { gemeaDeSombra } from '../src/sombra_indexada';
import { comBoiaSobreALamina } from '../src/grama_view';
import { estadoPercurso } from '../src/percurso_cena';
import { sorteio } from '../src/sim/rng';
import { PERFIL } from '../src/qualidade';
import { Pipeline } from '../src/render';
import { OPCOES_PADRAO } from '../src/teste_gpu';
import { TesteGpuJogo, type ContextoTesteGpu } from '../src/teste_gpu_jogo';
import { Glsl, trecho } from './apoio/glsl';
import { compilar } from './apoio/shader';

// O passe do alvo menor tem os testes dele (`agua_menor.test.ts`).
aguaMenor.escolha = 0;

/** O que o passe do animal recebeu por último. */
const doAnimal = vi.hoisted(() => ({ corpo: null as { nivel: number } | null }));
vi.mock('../src/agua_reflexo_corpo', async (original) => ({ ...(await original<object>()), refletirCorpo: (c: { nivel: number } | null) => { doAnimal.corpo = c; } }));

afterEach(() => {
  informarAnimal(null);
  soltarEspelho();
  ligarFundoAgua(null);
  configurarQualidadeAgua(true, true);
  vi.unstubAllGlobals();
});

const malha = (nome: string, m: THREE.Material = new THREE.MeshBasicMaterial(), tipo?: string): THREE.Mesh => {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
  o.name = nome;
  if (tipo) o.userData = { tipo };
  return o;
};
/** Como as plantas do jogo: uma instância em cada lugar pedido. */
const planta = (nome: string, m: THREE.Material = new THREE.MeshBasicMaterial(), tipo?: string, lugares: number[][] = [[3, 2, -4]]): THREE.InstancedMesh => {
  const o = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, lugares.length);
  o.name = nome;
  if (tipo) o.userData = { tipo };
  lugares.forEach(([x, y, z], i) => o.setMatrixAt(i, new THREE.Matrix4().setPosition(x, y, z)));
  return o;
};
/** Uma lâmina de `lado` u com um vértice a cada 0,5 u, no meio da vista de `camera()`. */
const agua = (y = 2, x = 3, z = -4, lado = 4): THREE.Mesh => {
  const m = malha('lago_rio', materialAguaRasa(undefined, { fixa: true }));
  m.geometry = new THREE.PlaneGeometry(lado, lado, lado * 2, lado * 2).rotateX(-Math.PI / 2);
  m.position.set(x, y, z);
  m.updateMatrixWorld();
  return m;
};
function cameraPerto(): CameraVista {
  const c = new CameraVista(-4, 4, 7, -7, 1, 200);
  c.olho = 12;
  c.position.set(6, 9, 5);
  c.lookAt(3, 2, -4);
  c.updateProjectionMatrix();
  c.updateMatrixWorld();
  return c;
}
function camera(x = 3, z = -4): THREE.OrthographicCamera {
  const c = new THREE.OrthographicCamera(-4, 4, 7, -7, 1, 200);
  c.position.set(x + 5, 24, z + 14);
  c.lookAt(x, 2, z);
  c.updateMatrixWorld();
  return c;
}
/** Um renderer que só anota o que o espelho desenha. */
function renderer() {
  const feito: string[][] = [], info = { calls: 0, triangles: 0 };
  let alvo: unknown = null;
  const r = {
    autoClear: true, shadowMap: { autoUpdate: true, needsUpdate: true }, info: { render: info },
    getRenderTarget: () => alvo, setRenderTarget: (t: unknown) => { alvo = t; },
    getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 1, setClearColor: () => {}, clear: () => {},
    state: { buffers: { color: { setClear: () => {} } } },
    render: (c: THREE.Scene) => { feito.push(c.children.map((o) => o.name)); info.calls += c.children.length; info.triangles += 10; },
  };
  return { r: r as unknown as THREE.WebGLRenderer, cru: r, feito };
}

describe('o espelho de plantas', () => {
  it('reflete árvore, planta, beira e bicho; não reflete chão, grama, pedra, inseto, água, malha de sombra nem o animal, que tem o passe dele', () => {
    const lobo = new THREE.Group(), pele = malha('Corpo');
    lobo.name = 'Wolf';
    lobo.add(pele);
    const grupos = [planta('flora:Folhas_salgueiro', undefined, 'copa'), planta('flora:Troncos_salgueiro', undefined, 'tronco'), planta('flora:Samambaia', undefined, 'samambaia'), planta('beira:0'), planta('cenario-formas')];
    expect(grupos.map(grupoDoEspelho)).toEqual(['arvores', 'arvores', 'arbustos', 'beira', 'bichos']);
    const fora = [pele, malha('terreno_gerado'), planta('tufos:0'), planta('cartoes:0'), planta('flora:Pedras_da_agua', undefined, 'rocha'), planta('microfauna-formas'), malha('pocas_relevo'),
      planta('sombra-moita-beira'), planta('sombra-bloco:0:1,1|Folhas_salgueiro'), planta('prepasse:flora:Folhas_salgueiro')];
    expect(fora.map(grupoDoEspelho)).toEqual(fora.map(() => null));
  });

  it('o que boia (nenúfar, vitória-régia) sai do espelho; o junco e a moita ficam', () => {
    const feitos: THREE.Material[] = [], { r, cru } = renderer(), cena = new THREE.Scene(), beiraMat = new THREE.MeshLambertMaterial();
    comBoiaSobreALamina(beiraMat);
    cru.render = (c: THREE.Scene) => { feitos.push(...c.children.map((o) => (o as THREE.Mesh).material as THREE.Material)); };
    cena.add(agua(), planta('beira:0', beiraMat), planta('flora:Samambaia', new THREE.MeshBasicMaterial(), 'samambaia'));
    desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color());
    const [beira, baixa] = feitos.map((m) => compilar(m).vertexShader);
    expect(beira).toContain('vBeiraBoia = beiraPlano;');
    expect(beira).toMatch(/if \(vBeiraBoia > 0\.5\) gl_Position = vec4\(2\.0, 2\.0, 2\.0, 1\.0\);\s*}$/);
    expect(baixa).not.toContain('vBeiraBoia');
  });

  it('a água de qualquer nível lê o alvo onde está a imagem do que o raio dela acha', () => {
    const cam = camera(), alvo = new THREE.OrthographicCamera(), nivel = 2, w = 280, h = 500;
    alvo.matrixAutoUpdate = alvo.matrixWorldAutoUpdate = false;
    apontarEspelho(cam, nivel, w, h, alvo);
    const { fragmentShader } = compilar(materialAguaRasa(undefined, { fixa: true }));
    const u = uniformsDoEspelho, ler = new Glsl(trecho(fragmentShader, 'uniform sampler2D tAguaEspelho;', 'vec4 aguaEspelho('))
      .por({ uAguaEspelhoIda: u.uAguaEspelhoIda.value.toArray(), uAguaEspelhoBase: u.uAguaEspelhoBase.value.toArray(), uAguaEspelhoNivel: u.uAguaEspelhoNivel.value.toArray() }).funcao<number[]>('aguaNoEspelho');
    const d = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld).reflect(new THREE.Vector3(0, 1, 0));
    for (const nivelDela of [2, 1.6, 2.7]) for (const [x, y, z] of [[3, 3.5, -4], [4.2, 5, -6], [2, 2.9, -2]]) {
      const alto = new THREE.Vector3(x, y, z), o = alto.clone().addScaledVector(d, -(y - nivelDela) / d.y);
      const q = alto.clone().applyMatrix4(alvo.matrixWorldInverse).applyMatrix4(alvo.projectionMatrix), lido = ler(o.toArray(), nivelDela);
      expect(Math.abs(q.x * 0.5 + 0.5 - lido[0]) * w).toBeLessThan(0.05);
      expect(Math.abs(q.y * 0.5 + 0.5 - lido[1]) * h).toBeLessThan(0.05);
    }
  });

  it('andando, o mesmo ponto do mundo cai sempre no mesmo lugar do pixel do alvo', () => {
    const alvo = new THREE.OrthographicCamera(), w = 280, h = 500;
    alvo.matrixAutoUpdate = alvo.matrixWorldAutoUpdate = false;
    const fracao = (dx: number): number[] => {
      apontarEspelho(camera(3 + dx, -4 + dx / 3), 2, w, h, alvo);
      const p = new THREE.Vector3(3, 4, -4).applyMatrix4(alvo.matrixWorldInverse).applyMatrix4(alvo.projectionMatrix);
      return [(p.x * 0.5 + 0.5) * w, (p.y * 0.5 + 0.5) * h];
    };
    const [x0, y0] = fracao(0);
    for (const dx of [0.013, 0.2, 0.77]) {
      const [x, y] = fracao(dx);
      expect(Math.abs(x - x0 - Math.round(x - x0))).toBeLessThan(1e-3);
      expect(Math.abs(y - y0 - Math.round(y - y0))).toBeLessThan(1e-3);
    }
  });

  it('o nível é o de baixo entre os da tela, sem o que está fora dela', () => {
    const janela = new JanelaDaAgua();
    janela.conferir([agua(2, 3), agua(3, 4), agua(-9, 60)], camera());
    expect(janela.vazia).toBe(false);
    expect(janela.nivel).toBeCloseTo(2);
    janela.conferir([agua(-9, 60)], camera());
    expect(janela.vazia).toBe(true);
  });

  it('o corte não perde nada: o que se reflete em água à vista passa sempre, em qualquer nível, andando, e cai dentro da área desenhada', () => {
    const alvo = new THREE.OrthographicCamera(), v = new THREE.Vector4(), fora = new THREE.Vector3();
    alvo.matrixAutoUpdate = alvo.matrixWorldAutoUpdate = false;
    for (const semente of [3, 42, 977]) for (const perto of [false, true]) {
      const r = sorteio(semente), janela = new JanelaDaAgua(), cam = perto ? cameraPerto() : camera();
      const aguas = perto ? [agua(2, 2 + r() * 2)] : [agua(2, 2 + r() * 2), agua(2 + r(), 4, -7, 3)];
      janela.conferir(aguas, cam);
      const versao = janela.versao;
      let passam = 0, cortadas = 0;
      for (let k = 0; k < 400; k++) {
        // A janela da câmera ortográfica dura enquanto ela só anda.
        if (!perto && k % 20 === 0) { cam.position.x += (r() - 0.5) * 0.2; cam.updateMatrixWorld(); janela.conferir(aguas, cam); }
        const l = aguas[Math.floor(r() * aguas.length)], pos = l.geometry.attributes.position as THREE.BufferAttribute;
        const w = new THREE.Vector3().fromBufferAttribute(pos, Math.floor(r() * pos.count)).applyMatrix4(l.matrixWorld);
        const naTela = w.clone().project(cam);
        if (Math.abs(naTela.x) > 1 || Math.abs(naTela.y) > 1) continue;
        const d = perto ? w.clone().sub(cam.position).normalize() : new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld);
        d.y *= -1;
        // A onda entorta a leitura: o raio sai de outro ponto da água.
        const p = w.clone().add(new THREE.Vector3(r() - 0.5, 0, r() - 0.5).setLength(r() * 1.4)).addScaledVector(d, r() * 6), raio = 0.1 + r() * 2;
        fora.set(r() - 0.5, r() - 0.5, r() - 0.5).setLength(raio * r()).add(p);
        expect(janela.alcanca(fora.x, fora.y, fora.z, raio)).toBe(true);
        passam++;
        apontarEspelho(cam, janela.nivel, 280, 500, alvo);
        janela.tesoura(alvo, 280, 500, v);
        const q = p.clone().applyMatrix4(alvo.matrixWorldInverse).applyMatrix4(alvo.projectionMatrix), x = (q.x * 0.5 + 0.5) * 280, y = (q.y * 0.5 + 0.5) * 500;
        if (Math.abs(w.y - janela.nivel) < 1e-6) expect([x >= v.x, y >= v.y, x <= v.x + v.z, y <= v.y + v.w]).toEqual([true, true, true, true]);
        if (!janela.alcanca(3 + (r() - 0.5) * 60, 2 + r() * 4, -4 + (r() - 0.5) * 60, 0.5)) cortadas++;
      }
      expect(passam).toBeGreaterThan(100);
      expect(cortadas).toBeGreaterThan(passam / 2);
      if (!perto) expect(janela.versao).toBe(versao);
      else {
        // Atrás do olho e além do fundo, nada.
        const tras = new THREE.Vector3(0, 0, 1).transformDirection(cam.matrixWorld);
        for (const longe of [15, -400]) {
          const p = cam.position.clone().addScaledVector(tras, longe);
          p.y = 2 * janela.nivel - p.y;
          expect(janela.alcanca(p.x, p.y, p.z, 1)).toBe(false);
        }
      }
    }
  });

  it('o que sai por estar fora do alvo não pintaria nada nele, andando para qualquer lado; parada, a janela não sobra em volta da tela', () => {
    const alvo = new THREE.OrthographicCamera(), larga = [agua(2, 3, -4, 80)];
    alvo.matrixAutoUpdate = alvo.matrixWorldAutoUpdate = false;
    for (const semente of [5, 61, 804]) for (const perto of [false, true]) {
      const r = sorteio(semente), janela = new JanelaDaAgua(), cam = perto ? cameraPerto() : camera();
      // A tela não precisa estar no centro da câmera.
      const torta = semente === 61 ? -1 : 1;
      if (!perto) { cam.left = -4 + torta; cam.right = 4 + torta; cam.top = 7 - 2 * torta; cam.bottom = -7 - 2 * torta; cam.updateProjectionMatrix(); }
      let dentro = 0, fora = 0, rumo = 0;
      for (let k = 0; k < 300; k++) {
        if (k % 25 === 0) rumo = r() * 2 * Math.PI;
        if (k % 25 < 20) { cam.position.x += Math.cos(rumo) * 0.15; cam.position.z += Math.sin(rumo) * 0.15; cam.updateMatrixWorld(); }
        janela.conferir(larga, cam);
        apontarEspelho(cam, janela.nivel, 280, 500, alvo);
        for (let j = 0; j < 20; j++) {
          const p = new THREE.Vector3(cam.position.x - 5 + (r() - 0.5) * 24, 2 + r() * 3, cam.position.z - 14 + (r() - 0.5) * 34);
          const q = p.clone().applyMatrix4(alvo.matrixWorldInverse).applyMatrix4(alvo.projectionMatrix), passa = janela.alcanca(p.x, p.y, p.z, 0.05);
          // A planta grande que só encosta no alvo também passa.
          const raio = 0.5 + r() * 3, c = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).setLength(raio * 0.98).add(p);
          if (Math.abs(q.x) <= 1 && Math.abs(q.y) <= 1 && Math.abs(q.z) <= 1) { dentro++; expect([passa, janela.alcanca(c.x, c.y, c.z, raio)]).toEqual([true, true]); }
          else if (!passa) fora++;
        }
      }
      expect(dentro).toBeGreaterThan(300);
      expect(fora).toBeGreaterThan(300);
    }
    // A tela tem 4 u para cada lado; o alvo, 4,64.
    const cam = camera(), janela = new JanelaDaAgua(), lado = new THREE.Vector3(1, 0, 0).transformDirection(cam.matrixWorld);
    const cabe = (u: number): boolean => { const p = new THREE.Vector3(3, 2, -4).addScaledVector(lado, u); return janela.alcanca(p.x, p.y, p.z, 0.1); };
    const anda = (u: number): void => { cam.position.addScaledVector(lado, u); cam.updateMatrixWorld(); janela.conferir(larga, cam); };
    anda(0);
    expect([cabe(4.6), cabe(6), cabe(-4.6), cabe(-6)]).toEqual([true, false, true, false]);
    // Em pé, 7 u para cada lado, e o alvo 8,12.
    const alto = new THREE.Vector3(0, 1, 0).transformDirection(cam.matrixWorld);
    const noAlto = (u: number): boolean => { const p = new THREE.Vector3(3, 2, -4).addScaledVector(alto, u); return janela.alcanca(p.x, 2 * janela.nivel - p.y, p.z, 0.1); };
    expect([noAlto(8), noAlto(9.5), noAlto(-8), noAlto(-9.5)]).toEqual([true, false, true, false]);
    // Andando para a direita, a janela dura quase `ANDAR`, e só sobra desse lado.
    anda(0.3);
    const versao = janela.versao;
    expect([cabe(6.5), cabe(-6)]).toEqual([true, false]);
    for (let u = 0; u < 2; u += 0.2) anda(0.2);
    expect(janela.versao).toBe(versao);
    anda(0.4);
    expect(janela.versao).toBe(versao + 1);
    // Voltou: refaz logo. Parou: aperta uma vez só.
    anda(-0.4);
    expect(janela.versao).toBe(versao + 2);
    for (let k = 0; k < 3; k++) anda(0);
    expect(janela.versao).toBe(versao + 3);
  });

  it('a planta de triângulos soltos vai ao alvo com índice, sem vértice repetido, com os mesmos triângulos na mesma ordem; outro chunk da mesma planta não refaz a malha', () => {
    const { r, cru } = renderer(), cena = new THREE.Scene(), mat = new THREE.MeshBasicMaterial(), feitas: THREE.InstancedMesh[] = [];
    // Os programas do three, como depois de compilar: o do espelho lê a posição e o uv, e não a normal.
    const programas = new Map([['p', { getAttributes: () => ({ position: 0, uv: 0, instanceMatrix: 0 }) }]]);
    Object.assign(cru, { properties: { get: () => ({ programs: programas }) } });
    cru.render = (c: THREE.Scene) => { feitas.push(...(c.children as THREE.InstancedMesh[])); };
    const solta = new THREE.PlaneGeometry(1, 1, 3, 2).toNonIndexed(), doChunk = (): THREE.InstancedMesh => {
      const o = planta('flora:Samambaia', mat, 'samambaia');
      o.geometry = new THREE.BufferGeometry();
      for (const n in solta.attributes) o.geometry.setAttribute(n, solta.attributes[n]);
      return o;
    };
    const a = doChunk(), b = doChunk();
    cena.add(agua(), a, b);
    const quadro = (): void => { recomecarEspelho(); desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color()); };
    quadro();
    const g = feitas[0].geometry, i = g.index!, vertices = (nome: string): number[] => Array.from({ length: i.count }, (_, k) => [g.attributes[nome].getX(i.getX(k)), g.attributes[nome].getY(i.getX(k))]).flat();
    expect([i.count, g.attributes.position.count, g.attributes.normal]).toEqual([36, 12, undefined]);
    for (const nome of ['position', 'uv']) expect(vertices(nome)).toEqual(Array.from({ length: 36 }, (_, k) => [solta.attributes[nome].getX(k), solta.attributes[nome].getY(k)]).flat());
    a.visible = false;
    quadro();
    expect(feitas[1].geometry).toBe(g);
    expect(feitas[1].count).toBe(1);
  });

  it('a copa que a sombra ou a tela já cortou para o inverno vai inteira ao alvo, e a que se desenhou sem programa ganha o índice depois', () => {
    const { r, cru } = renderer(), cena = new THREE.Scene(), mat = new THREE.MeshBasicMaterial(), feitas: number[][] = [], malhas: THREE.Object3D[] = [];
    const programas = new Map<string, unknown>(), ativos = { position: 0, aT3: 0, instanceMatrix: 0 };
    Object.assign(cru, { properties: { get: () => ({ programs: programas }) } });
    cru.render = (c: THREE.Scene) => { const g = (c.children[0] as THREE.Mesh).geometry; feitas.push([g.index?.count ?? 0, g.attributes.position.count]); malhas.push(c.children[0]); };
    const o = planta('flora:Folhas_faia', mat, 'copa'), g = (o.geometry = new THREE.PlaneGeometry(1, 1, 3, 2).toNonIndexed());
    g.setAttribute('aT3', new THREE.Float32BufferAttribute(new Float32Array(36 * 4), 4));
    cena.add(agua(), o);
    const quadro = (): void => { recomecarEspelho(); espelho.comoGirando = true; desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color()); espelho.comoGirando = false; };
    quadro();
    programas.set('p', { getAttributes: () => ativos });
    quadro();
    // A sombra no inverno: a gêmea é a mesma, e todo cartão dela caiu.
    const gemea = gemeaDeSombra(g, ['position', 'aT3'])!, sombra = new THREE.MeshBasicMaterial();
    registrarQueda(sombra, { uQuedaT3: { value: 1 }, uRetem: { value: new THREE.Vector2(0, 1) } });
    expect([tirarFolhaCaida(gemea, o, sombra), gemea.index!.count]).toEqual([false, 0]);
    quadro();
    expect(malhas[2], 'o corte da sombra não refaz a malha do lote').toBe(malhas[1]);
    // Uma planta nova, com a gêmea já cortada, também.
    soltarEspelho();
    quadro();
    // Sem programa, os vértices ainda se repetem; o índice que há é só o do avesso.
    expect(feitas).toEqual([[36, 36], [36, 12], [36, 12], [36, 12]]);
    expect(gemea.index!.count, 'a da sombra fica como ela deixou').toBe(0);
  });

  it('a planta de vários chunks vai numa chamada só, sem a que não cai na água; só se refaz quando algo muda', () => {
    const { r, cru } = renderer(), cena = new THREE.Scene(), mat = new THREE.MeshBasicMaterial(), feitas: THREE.InstancedMesh[] = [];
    const a = planta('flora:Samambaia', mat, 'samambaia', [[3, 2, -4], [40, 2, 40], [3.5, 2, -4]]), b = planta('flora:Samambaia', mat, 'samambaia', [[2.5, 2, -4]]), longe = planta('flora:Samambaia', mat, 'samambaia', [[60, 2, 60]]);
    b.geometry = longe.geometry = a.geometry;
    cena.add(agua(), a, b, longe);
    cru.render = (c: THREE.Scene) => { feitas.push(...(c.children as THREE.InstancedMesh[])); };
    const quadro = (x = 3): THREE.InstancedMesh => { recomecarEspelho(); feitas.length = 0; desenharEspelho(r, cena, camera(x), 720, 1280, new THREE.Color()); expect(feitas).toHaveLength(1); return feitas[0]; };
    const m = quadro(), lugares = (): number[] => Array.from({ length: m.count }, (_, i) => m.instanceMatrix.array[i * 16 + 12]).sort();
    expect(lugares()).toEqual([2.5, 3, 3.5]);
    const versao = m.instanceMatrix.version;
    expect(quadro(3.5).instanceMatrix.version).toBe(versao);
    a.setMatrixAt(2, new THREE.Matrix4().setPosition(3.25, 2, -4));
    a.instanceMatrix.needsUpdate = true;
    expect(quadro()).toBe(m);
    expect(lugares()).toEqual([2.5, 3, 3.25]);
    b.visible = false;
    quadro();
    expect(lugares()).toEqual([3, 3.25]);
  });

  it('a instância que boia não vai no lote, e a luz soma as do céu e uma parte do sol', () => {
    const { r, cru } = renderer(), cena = new THREE.Scene(), beira = planta('beira:0', new THREE.MeshBasicMaterial(), undefined, [[3, 2, -4], [3.5, 2, -4], [2.5, 2, -4]]), feitas: THREE.InstancedMesh[] = [];
    // Coluna do atlas: o junco, o que boia e a moita (com o segundo tufo no canal livre).
    [[0, 0, 0], [3, 0, 0], [6, 0, 900]].forEach((tons, i) => beira.setColorAt(i, new THREE.Color(...tons)));
    cena.add(agua(), beira, new THREE.AmbientLight(0xffffff, Math.PI), new THREE.DirectionalLight(0xffffff, Math.PI));
    cru.render = (c: THREE.Scene) => { feitas.push(...(c.children as THREE.InstancedMesh[])); };
    desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color());
    const [m] = feitas, luz = compilar(m.material as THREE.Material).uniforms.uEspelhoLuz.value as THREE.Color;
    expect(Array.from({ length: m.count }, (_, i) => m.instanceMatrix.array[i * 16 + 12]).sort()).toEqual([2.5, 3]);
    expect(luz.r).toBeCloseTo(1.45);
  });

  it('o animal perto do rio ou do lago vai ao passe dele, no nível da água, em todo desenho; longe, fica o que o jogo pediu', () => {
    const { r } = renderer(), cena = new THREE.Scene(), raiz = new THREE.Object3D(), desenhar = (): void => desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color());
    cena.add(agua(2), planta('beira:0'));
    raiz.position.set(3, 2.4, -4);
    for (let k = 0; k < 3; k++) {
      informarAnimal({ raiz, comprimento: 1, nivel: null, naPoca: false });
      expect(doAnimal.corpo).toBeNull();
      desenhar();
      expect(doAnimal.corpo?.nivel).toBeCloseTo(2);
    }
    informarAnimal({ raiz, comprimento: 1, nivel: 2.2, naPoca: false });
    desenhar();
    expect(doAnimal.corpo?.nivel).toBe(2.2);
    raiz.position.set(30, 2.4, -4);
    recomecarEspelho();
    soltarEspelho();
    informarAnimal({ raiz, comprimento: 1, nivel: null, naPoca: false });
    desenhar();
    expect(doAnimal.corpo).toBeNull();
  });

  it('sem o espelho, o animal vai ao passe dele com poça ao pé, no nível dela ou no do próprio pé', () => {
    const raiz = new THREE.Object3D();
    raiz.position.y = 2.4;
    informarAnimal({ raiz, comprimento: 1, nivel: null, naPoca: true });
    expect(doAnimal.corpo).toEqual({ raiz, comprimento: 1, nivel: 2.4 });
    informarAnimal({ raiz, comprimento: 1, nivel: 2.1, naPoca: true });
    expect(doAnimal.corpo?.nivel).toBe(2.1);
    informarAnimal({ raiz, comprimento: 1, nivel: 2.1, naPoca: false });
    expect(doAnimal.corpo).toBeNull();
  });

  it('como se girasse, os lotes se refazem a cada alvo, com a câmera parada; a conferência do percurso não acusa nada', () => {
    const { r, cru } = renderer(), cena = new THREE.Scene(), feitas: THREE.InstancedMesh[] = [];
    cena.add(agua(), planta('beira:0'));
    cru.render = (c: THREE.Scene) => { feitas.push(...(c.children as THREE.InstancedMesh[])); };
    const versoes = (): number[] => [0, 1, 2].map(() => { recomecarEspelho(); desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color()); return feitas.at(-1)!.instanceMatrix.version; });
    estadoPercurso.conferir = true;
    try {
      const [a, b, c] = versoes();
      expect([b, c]).toEqual([a, a]);
      espelho.comoGirando = true;
      const relida = vi.spyOn(JanelaDaAgua.prototype, 'esquecer');
      expect(versoes()).toEqual([a + 1, a + 2, a + 3]);
      expect(relida).toHaveBeenCalledTimes(3);
      relida.mockRestore();
      expect(estadoPercurso.divergencias).toBe(0);
    } finally {
      espelho.comoGirando = estadoPercurso.conferir = false;
      estadoPercurso.divergencias = 0;
    }
  });

  it('só com poça e cheia à vista, nada se desenha', () => {
    const { r, feito } = renderer(), cena = new THREE.Scene(), poca = agua();
    poca.name = 'pocas_relevo';
    cena.add(poca, planta('beira:0'));
    const quadro = (): void => { recomecarEspelho(); desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color()); };
    quadro();
    expect([feito, espelho.gasto]).toEqual([[], { chamadas: 0, triangulos: 0 }]);
    // A cheia esconde o rio e o lago pelo material.
    const rio = agua();
    cena.add(rio);
    quadro();
    expect(feito).toHaveLength(1);
    (rio.material as THREE.Material).visible = false;
    quadro();
    expect([feito.length, espelho.gasto.chamadas]).toEqual([1, 0]);
  });

  it('refaz o alvo em todo quadro girando, um sim e um não andando e um em quatro parado; só com os grupos ligados, e devolve o estado do renderer', () => {
    const { r, cru, feito } = renderer(), cena = new THREE.Scene(), escondida = planta('beira:1');
    escondida.visible = false;
    cena.add(agua(), planta('flora:Folhas_salgueiro', undefined, 'copa'), planta('beira:0'), escondida, malha('terreno_gerado'));
    const quadros = (n: number, passo = 0, giro = 0): void => { for (let k = 1; k <= n; k++) { const c = camera(3 + k * passo); c.rotateY(k * giro); desenharEspelho(r, cena, c, 720, 1280, new THREE.Color()); } };
    quadros(5);
    expect(feito).toEqual([['flora:Folhas_salgueiro', 'beira:0'], ['flora:Folhas_salgueiro', 'beira:0']]);
    expect(espelho.gasto).toEqual({ chamadas: 2, triangulos: 10 });
    expect([cru.autoClear, cru.shadowMap.autoUpdate, cru.shadowMap.needsUpdate, cru.getRenderTarget()]).toEqual([true, true, true, null]);
    recomecarEspelho();
    feito.length = 0;
    quadros(6, 0.1);
    expect(feito).toHaveLength(3);
    recomecarEspelho();
    feito.length = 0;
    quadros(6, 0, 0.01);
    expect(feito).toHaveLength(6);
    recomecarEspelho();
    feito.length = 0;
    espelho.reflete.arvores = false;
    quadros(1);
    espelho.reflete.arvores = true;
    expect(feito).toEqual([['beira:0']]);
  });

  it('a câmera do desenho é a espelhada, com a vista partida em float32: direita segue à direita, também a 100 mil u da origem', () => {
    for (const x of [3, 100_003]) {
      const { r, cru } = renderer(), cena = new THREE.Scene(), cam = camera(x), certo = new THREE.OrthographicCamera();
      certo.matrixAutoUpdate = certo.matrixWorldAutoUpdate = false;
      cena.add(agua(2, x), planta('beira:0', undefined, undefined, [[x, 2, -4]]));
      let vista: THREE.Matrix4 | null = null, tudo: THREE.Matrix4 | null = null;
      cru.render = ((_c: THREE.Scene, k: THREE.Camera) => { vista = k.matrixWorldInverse.clone(); tudo = k.projectionMatrix.clone().multiply(vista); }) as never;
      soltarEspelho();
      desenharEspelho(r, cena, cam, 720, 1280, new THREE.Color());
      const { width: w, height: h } = uniformsDoEspelho.tAguaEspelho.value!.image as { width: number; height: number };
      apontarEspelho(cam, 2, w, h, certo);
      const p = new THREE.Vector3(x + 1, 4, -3), q = p.clone().applyMatrix4(certo.matrixWorldInverse).applyMatrix4(certo.projectionMatrix), feito = p.clone().applyMatrix4(tudo!);
      expect(q.x).toBeGreaterThan(0.1);
      for (const k of ['x', 'y', 'z'] as const) expect(feito[k]).toBeCloseTo(q[k], 6);
      expect(vista!.elements.slice(12, 15)).toEqual(vista!.elements.slice(12, 15).map(Math.fround));
      // A lâmina subtrai em float32: a base é um inteiro perto da câmera.
      const base = uniformsDoEspelho.uAguaEspelhoBase.value;
      expect(base.toArray().every(Number.isInteger)).toBe(true);
      expect(base.distanceTo(cam.position)).toBeLessThan(1);
    }
  });

  it('a planta no alto do paredão não se reflete no poço, e se reflete na água lá de cima; o bicho no ar, em qualquer uma', () => {
    const d = new THREE.Vector3(0, 0, -1).transformDirection(camera().matrixWorld).reflect(new THREE.Vector3(0, 1, 0));
    const acima = (alto: number): number[] => new THREE.Vector3(3, 2, -4).addScaledVector(d, alto / d.y).toArray();
    const nomes = (aguas: THREE.Mesh[], ...o: THREE.InstancedMesh[]): string[] => {
      const { r, feito } = renderer(), cena = new THREE.Scene();
      cena.add(...aguas, ...o);
      soltarEspelho();
      // A tela alta mostra também a água de cima.
      const cam = camera();
      cam.top = 12;
      cam.updateProjectionMatrix();
      desenharEspelho(r, cena, cam, 720, 1280, new THREE.Color());
      return feito.flat();
    };
    const moita = (alto: number): THREE.InstancedMesh => planta('beira:0', undefined, undefined, [acima(alto)]), bicho = planta('cenario-formas', undefined, undefined, [acima(8)]);
    expect(nomes([agua()], moita(5))).toEqual(['beira:0']);
    expect(nomes([agua()], moita(8), bicho)).toEqual(['cenario-formas']);
    const [x, y, z] = acima(8);
    expect(nomes([agua(), agua(y - 0.2, x, z, 2)], moita(8))).toEqual(['beira:0']);
  });

  it('com várias águas na tela, cada uma só reflete a planta de base até 6 u acima dela, com a força da altura', () => {
    const { fragmentShader } = compilar(materialAguaRasa(undefined, { fixa: true })), nivel = 2, cor = [0.2, 0.4, 0.1], ceu = [0.5, 0.6, 0.9];
    const feitos: THREE.Material[] = [], { r, cru } = renderer(), cena = new THREE.Scene();
    cru.render = (c: THREE.Scene) => { feitos.push(...c.children.map((o) => (o as THREE.Mesh).material as THREE.Material)); };
    cena.add(agua(), planta('beira:0'), planta('cenario-formas'));
    desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color());
    const [beira, bicho] = feitos.map((m) => compilar(m, THREE.ShaderLib.basic));
    expect(beira.vertexShader).toContain('vEspelhoBase = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).y - uAguaEspelhoNivel.x;');
    expect(bicho.vertexShader).toContain('vEspelhoBase = 0.0;');
    const pixel = new Glsl(trecho(beira.fragmentShader, 'vec4 pixelDoEspelho(', '\n}\n') + '\n}\n').funcao<number[]>('pixelDoEspelho');
    const texto = trecho(fragmentShader, 'uniform sampler2D tAguaEspelho;', '/** As plantas');
    /** O quanto da planta (de `base`, no ponto `alto`) a água a `acima` u da referência mostra; `cobre`: a parte do pixel do alvo que ela cobre. */
    const mostra = (base: number, alto: number, acima: number, cobre = 1): number => {
      const lido = pixel(cor, ceu, alto, base).map((x, i) => x * cobre + (i < 3 ? ceu[i] : 0) * (1 - cobre));
      const [r, , , forca] = new Glsl(texto).por({ uAguaEspelhoIda: new THREE.Matrix4().toArray(), uAguaEspelhoBase: [0, 0, 0], uAguaEspelhoNivel: [nivel, 0], tAguaEspelho: { em: () => lido } })
        .funcao<number[]>('aguaPlantas')([0, nivel + acima, 0], [0, 1, 0]);
      return forca * (ceu[0] - r) / (ceu[0] - cor[0]);
    };
    for (const queda of [6.5, 7, 10, 15, 25]) {
      // A água da margem dela: a força inteira no pé e metade na copa.
      expect(mostra(queda + 0.4, queda + 0.6, queda)).toBeCloseTo(0.8, 1);
      expect(mostra(queda + 0.4, queda + 6, queda)).toBeCloseTo(0.4, 1);
      // O poço, a borda da folha nele e o poço do meio, mais de 6 u abaixo da base.
      for (const acima of [0, (queda - 6) / 2, queda + 0.4 - 6]) for (const cobre of [1, 0.6, 0.2]) expect(mostra(queda + 0.4, queda + 3, acima, cobre)).toBeLessThan(1e-6);
    }
    // A copa alta da margem do poço continua nele, e não sobe ao rio de cima.
    expect(mostra(0.2, 8, 0)).toBeCloseTo(0.4, 2);
    expect(mostra(0.2, 5, 7)).toBe(0);
    // Nem a planta da margem do meio, que está abaixo dele; a que tem o pé na água, sim.
    for (const [base, rio] of [[6.1, 16], [8, 16], [8, 12], [7, 10]]) expect(mostra(base, base + 0.4, rio)).toBe(0);
    expect(mostra(9.4, 10.2, 10)).toBeCloseTo(0.8, 1);
    // O poço que mal entrou na tela, 8 u abaixo da referência, não pega a planta do rio de cima.
    expect(mostra(0.2, 1, -8)).toBe(0);
    expect(mostra(0.2, 0.4, -0.5)).toBeCloseTo(0.8, 2);
  });

  it('a planta que só muda de cor (a queimada) vai de novo ao lote', () => {
    const { r, cru } = renderer(), cena = new THREE.Scene(), a = planta('flora:Samambaia', undefined, 'samambaia'), tons: number[] = [];
    a.setColorAt(0, new THREE.Color(1, 1, 1));
    cena.add(agua(), a);
    cru.render = (c: THREE.Scene) => { tons.push((c.children[0] as THREE.InstancedMesh).instanceColor!.getX(0)); };
    const quadro = (): void => { recomecarEspelho(); desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color()); };
    quadro();
    a.setColorAt(0, new THREE.Color(0.25, 0, 0));
    a.instanceColor!.needsUpdate = true;
    quadro();
    expect(tons).toEqual([1, 0.25]);
  });

  it('um salto da câmera (o TELEPORTE) refaz o alvo já; sem água à vista ou desligado, a lâmina deixa de o ler', () => {
    const { r, feito } = renderer(), cena = new THREE.Scene(), ligado = uniformsDoEspelho.uAguaEspelhoLigado;
    cena.add(agua(), agua(2, 40), planta('beira:0', undefined, undefined, [[3, 2, -4], [40, 2, -4]]));
    const quadro = (x: number): void => desenharEspelho(r, cena, camera(x), 720, 1280, new THREE.Color());
    quadro(3);
    quadro(40);
    expect([feito.length, ligado.value]).toEqual([2, 1]);
    quadro(400);
    expect([feito.length, ligado.value]).toEqual([2, 0]);
    quadro(3);
    desligarEspelho();
    expect(ligado.value).toBe(0);
    quadro(3);
    expect([feito.length, ligado.value]).toEqual([4, 1]);
  });

  it('com a mesma escolha de instâncias a janela nova não reenvia nada; o lote sem planta à vista solta os buffers, e o material sai com o da planta', () => {
    const { r, cru } = renderer(), cena = new THREE.Scene(), mat = new THREE.MeshBasicMaterial(), feitas: THREE.InstancedMesh[] = [];
    const a = planta('flora:Samambaia', mat, 'samambaia');
    cena.add(agua(), a);
    cru.render = (c: THREE.Scene) => { feitas.push(...(c.children as THREE.InstancedMesh[])); };
    const quadro = (giro = 0): void => { const c = camera(); c.rotateY(giro); recomecarEspelho(); desenharEspelho(r, cena, c, 720, 1280, new THREE.Color()); };
    quadro();
    const [m] = feitas, versao = m.instanceMatrix.version, solta = vi.fn(), morre = vi.fn();
    quadro(0.02);
    expect([feitas.length, m.instanceMatrix.version]).toEqual([2, versao]);
    m.geometry.addEventListener('dispose', solta);
    (m.material as THREE.Material).addEventListener('dispose', morre);
    a.visible = false;
    for (let k = 0; k < 600; k++) quadro();
    expect(solta).not.toHaveBeenCalled();
    quadro();
    expect([solta.mock.calls.length, morre.mock.calls.length]).toEqual([1, 0]);
    a.visible = true;
    quadro();
    expect(feitas.at(-1)).not.toBe(m);
    expect(feitas.at(-1)!.material).toBe(m.material);
    const outra = vi.fn();
    feitas.at(-1)!.geometry.addEventListener('dispose', outra);
    mat.dispose();
    expect([morre.mock.calls.length, outra.mock.calls.length]).toEqual([1, 1]);
  });

  it('a copa simples, sem cor de vértice, leva a cor média da planta dela na própria malha, qualquer que seja a ordem', () => {
    const { r, cru } = renderer(), cena = new THREE.Scene(), feitas: THREE.InstancedMesh[] = [], mat = new THREE.MeshBasicMaterial({ name: 'copa-t3' });
    cru.render = (c: THREE.Scene) => { feitas.push(...(c.children as THREE.InstancedMesh[])); };
    const copa = (especie: string, cor: number[]): THREE.InstancedMesh => {
      const o = planta(`flora:Folhas_${especie}`, mat, 'copa'), g = (o.geometry = o.geometry.toNonIndexed()), n = g.attributes.position.count;
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => cor).flat(), 3));
      registrarSombraSimples(g.attributes.position, { position: new THREE.Float32BufferAttribute(new Float32Array(9), 3), aUvT3: new THREE.Float32BufferAttribute(new Float32Array(6), 2), aT3: new THREE.Float32BufferAttribute(new Float32Array(12), 4) } as never);
      return o;
    };
    cena.add(agua(), copa('salgueiro', [0.25, 0.5, 0]), copa('amieiro', [0, 0.75, 0.5]));
    desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color());
    expect(feitas.map((m) => [m.geometry.attributes.position.count, ...m.geometry.attributes.color.array])).toEqual([[3, 0.25, 0.5, 0], [3, 0, 0.75, 0.5]]);
    for (const m of feitas) expect((m.geometry.attributes.color as THREE.InstancedBufferAttribute).meshPerAttribute).toBeGreaterThan(1e5);
  });

  it.each([['em pé', 'flora:Folhas_salgueiro', 'copa-t3'], ['deitada', 'flora:Copas_caidas_larga@Folhas_salgueiro', 'copa-deitada-t3']])('a copa %s vai da base para o topo, com e sem índice, e a malha do lote não se refaz por isso', (_, nome, material) => {
    const { r, cru } = renderer(), cena = new THREE.Scene(), feitas: THREE.InstancedMesh[] = [], mat = new THREE.MeshBasicMaterial({ name: material });
    const programas = new Map<string, unknown>();
    Object.assign(cru, { properties: { get: () => ({ programs: programas }) } });
    cru.render = (c: THREE.Scene) => { feitas.push(...(c.children as THREE.InstancedMesh[])); };
    // Três cartões, do topo para a base; os dois triângulos do último repetem dois vértices.
    const v = [0, 3, 0, 1, 3, 0, 0, 3, 1, 0, 2, 0, 1, 2, 0, 0, 2, 1, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 1], n = v.length / 3;
    const o = planta(nome, mat, 'copa');
    o.geometry = o.geometry.toNonIndexed();
    const forma = { position: new THREE.Float32BufferAttribute(v, 3), aUvT3: new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2), aT3: new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4) };
    // Em pé, a forma é a da copa da sombra; a deitada vai com a dela mesma.
    if (material === 'copa-t3') registrarSombraSimples(o.geometry.attributes.position, forma as never);
    else {
      for (const a of Object.keys(o.geometry.attributes)) o.geometry.deleteAttribute(a);
      for (const [a, b] of Object.entries(forma)) o.geometry.setAttribute(a, b);
    }
    cena.add(agua(), o);
    const quadro = (): number[] => {
      recomecarEspelho();
      espelho.comoGirando = true;
      desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color());
      espelho.comoGirando = false;
      const { index, attributes: { position: p } } = feitas.at(-1)!.geometry;
      return Array.from({ length: index!.count }, (_, k) => [p.getX(index!.getX(k)), p.getY(index!.getX(k)), p.getZ(index!.getX(k))]).flat();
    };
    // O mesmo sentido em cada triângulo, e os triângulos do último ao primeiro.
    const avesso = [3, 2, 1, 0].flatMap((t) => v.slice(t * 9, t * 9 + 9));
    expect(quadro()).toEqual(avesso);
    quadro();
    expect(feitas[1], 'sem índice').toBe(feitas[0]);
    programas.set('p', { getAttributes: () => ({ position: 0, aUvT3: 0, aT3: 0, instanceMatrix: 0 }) });
    expect(quadro()).toEqual(avesso);
    expect(feitas[2].geometry.attributes.position.count).toBe(n - 2);
    quadro();
    expect(feitas[3], 'com índice').toBe(feitas[2]);
  });

  it('o aquecimento compila uma vez cada material que reflete, no alvo do espelho, também no chunk escondido', () => {
    const { r, cru } = renderer(), raiz = new THREE.Group(), mat = new THREE.MeshBasicMaterial(), feito: [string[], boolean][] = [];
    raiz.visible = false;
    raiz.add(planta('beira:0', mat), planta('beira:1', mat), planta('cenario-formas'), malha('terreno_gerado'));
    Object.assign(cru, { compile: (c: THREE.Scene) => feito.push([c.children.map((o) => o.name), cru.getRenderTarget() !== null]) });
    aquecerEspelho(r, raiz);
    aquecerEspelho(r, raiz);
    expect(feito).toEqual([[['beira:0', 'cenario-formas'], true]]);
    expect(cru.getRenderTarget()).toBeNull();
  });

  it('no jogo: a refração copia a cor, a névoa da queda copia a profundidade, e só o céu desliga o espelho', () => {
    const w = 9, h = 6, prof = new THREE.DepthTexture(w, h), alvo = new THREE.WebGLRenderTarget(w, h, { depthTexture: new THREE.DepthTexture(w, h) });
    const fundo = { textura: new THREE.FramebufferTexture(w, h), profundidade: prof, alvoProf: new THREE.WebGLRenderTarget(w, h, { depthTexture: prof }), copiado: false };
    ligarFundoAgua(fundo);
    const cena = new THREE.Scene(), aguas = [malha('lago_rio', materialAguaRasa(undefined, { fixa: true })), malha('pocas_relevo', materialAguaRasa())], nevoa = malha(NOME_NEVOA_DA_QUEDA), feito: string[] = [];
    let naLista = aguas;
    const { r, cru, feito: espelhos } = renderer();
    cena.add(agua(), planta('beira:0'));
    Object.assign(cru, {
      getRenderTarget: () => alvo, setRenderTarget: (t: unknown) => feito.push(t === alvo ? 'cena' : 'outro'), copyFramebufferToTexture: () => feito.push('cor'), copyTextureToTexture: () => feito.push('prof'),
      renderLists: { get: () => ({ opaque: [], transparent: naLista.map((object) => ({ object, geometry: object.geometry, material: object.material, group: null })) }) },
    });
    const pipeline = { renderer: r, antesDaCena: null as Pipeline['antesDaCena'], fundoAgua: fundo };
    ligarReflexoDaAgua(pipeline);
    const quadro = (): string[] => { fundo.copiado = false; pipeline.antesDaCena!(cena, camera(), 720, 1280); feito.length = 0; copiarFundoAgua(r, cena, camera()); return [...feito]; };
    expect([quadro(), luzAgua.tAguaProf.value, espelhos.length]).toEqual([['cor'], null, 1]);
    naLista = [...aguas, nevoa];
    expect(quadro()).toEqual(['cor', 'prof', 'cena']);
    expect(luzAgua.tAguaProf.value).toBe(prof);
    // Sem a névoa, a profundidade de outro quadro não fica.
    naLista = aguas;
    quadro();
    expect(luzAgua.tAguaProf.value).toBeNull();
    // Sem a refração ninguém lê a cor.
    configurarQualidadeAgua(false, true, 'cena');
    expect(quadro()).toEqual([]);
    const antes = espelhos.length;
    configurarQualidadeAgua(true, true, 'ceu');
    for (let k = 0; k < 5; k++) quadro();
    expect([espelhos.length, uniformsDoEspelho.uAguaEspelhoLigado.value]).toEqual([antes, 0]);
  });

  it('a câmera da água já é a do quadro antes da cena: o fundo dos lagos se desenha antes da primeira lâmina', () => {
    const { r } = renderer(), pipeline = { renderer: r, antesDaCena: null as Pipeline['antesDaCena'], fundoAgua: { copiado: false } as never };
    ligarReflexoDaAgua(pipeline);
    const cam = camera();
    for (const x of [3, 40]) {
      cam.position.x = x;
      pipeline.antesDaCena!(new THREE.Scene(), cam, 720, 1280);
      expect(luzAgua.uAguaCamPos.value.toArray()).toEqual(cam.position.toArray());
    }
  });

  it('na vista espelhada a face troca de lado, e o que está abaixo da água não se desenha', () => {
    const feitos: THREE.Material[] = [], { r, cru } = renderer(), cena = new THREE.Scene();
    cru.render = (c: THREE.Scene) => { feitos.push(...c.children.map((o) => (o as THREE.Mesh).material as THREE.Material)); };
    cena.add(agua(), planta('cenario-formas'), planta('beira:0', new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color());
    expect(feitos.map((m) => m.side)).toEqual([THREE.BackSide, THREE.DoubleSide]);
    expect(compilar(feitos[0]).fragmentShader).toContain('if (vEspelhoAlto < -0.3) discard;');
  });

  it('um erro no meio do espelho não deixa o renderer torto', () => {
    const { r, cru } = renderer(), cena = new THREE.Scene();
    cena.add(agua(), planta('cenario-formas'));
    cru.render = () => { throw new Error('caiu'); };
    expect(() => desenharEspelho(r, cena, camera(), 720, 1280, new THREE.Color())).toThrow('caiu');
    expect([cru.autoClear, cru.shadowMap.autoUpdate, cru.shadowMap.needsUpdate, cru.getRenderTarget()]).toEqual([true, true, true, null]);
  });

  it('o quadro do jogo chama o gancho antes de ligar o alvo da cena, e só quando há gancho', () => {
    const rodar = (gancho: Pipeline['antesDaCena']): string[] => {
      const feito: string[] = [], alvo = { width: 90, height: 160 };
      const falso = { renderer: { info: { reset() {} }, setRenderTarget: () => { feito.push('alvo'); throw new Error('fim'); } }, fundoAgua: {}, ordemOpacos() {}, target: alvo,
        antesDaCena: gancho && ((_c: unknown, _k: unknown, w: number, h: number) => { feito.push(`gancho ${w}x${h}`); }) };
      expect(() => Pipeline.prototype.render.call(falso as never, new THREE.Scene(), camera())).toThrow('fim');
      return feito;
    };
    expect(rodar(() => {})).toEqual(['gancho 90x160', 'alvo']);
    expect(rodar(null)).toEqual(['alvo']);
  });

  it('nas etapas da GPU a referência refaz o espelho em todo desenho e a etapa em nenhum; no fim, o ritmo do jogo volta', () => {
    const ouvinte = { addEventListener: () => {}, innerWidth: 360, innerHeight: 640 };
    vi.stubGlobal('window', ouvinte);
    vi.stubGlobal('document', { getElementById: () => null, addEventListener: () => {} });
    const cena = new THREE.Scene();
    cena.add(planta('beira:0'), agua());
    const { r, cru, feito } = renderer();
    Object.assign(cru, { info: { render: cru.info.render, programs: [] }, domElement: ouvinte, getContext: () => ({ readPixels() {} }) });
    let desenhos = 0;
    const pipeline = {
      renderer: r, dpr: 1, uniforms: { uBrumaForca: { value: 0 } }, antesDaCena: null as Pipeline['antesDaCena'], fundoAgua: { copiado: false } as never,
      render(c: THREE.Scene, k: THREE.Camera) { desenhos++; this.antesDaCena?.(c, k, 720, 1280); },
    };
    const cam = camera(), teste = new TesteGpuJogo({
      pipeline, cena, perfil: () => PERFIL, sol: () => null, lobo: () => null, camera: () => cam, prepararQuadro() {}, invalidarSombra() {},
      estavel: () => true, aoTerminar() {}, dadosRegistro: () => ({}),
    } as unknown as ContextoTesteGpu, { ...OPCOES_PADRAO });
    ligarReflexoDaAgua(pipeline);
    const antes = espelho.cada;
    for (const [id, rajada, certos] of [['agua-espelho', 1, ['1/0', '1/1']], ['agua-espelho', 2, ['2/0', '2/2']]] as const) {
      const vistos = new Set<string>();
      teste.iniciar({ rajada }, [id]);
      for (let q = 0; teste.ativo && q < 20000; q++) {
        desenhos = feito.length = 0;
        teste.quadro(performance.now() + q * 16);
        if (desenhos) vistos.add(`${desenhos}/${feito.length}`);
      }
      expect(teste.ativo, id).toBe(false);
      // desenhos do quadro / espelhos refeitos nele
      for (const c of certos) expect([...vistos], id).toContain(c);
      expect([...vistos].filter((v) => !v.endsWith('/0')), id).toEqual([certos[1]]);
      expect([espelho.cada, espelho.comoGirando]).toEqual([antes, false]);
    }
  });
});
