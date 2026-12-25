import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { criarCenarioVivoView, type MundoCenaView } from '../src/cenario_vivo_view';
import { criarMicrofaunaView, type MundoMicroView } from '../src/microfauna_view';
import { desenharComOrigemFlutuante } from '../src/origem_render';
import { RECORTE_BICHOS, VistaDosBichos } from '../src/vista_bichos';

/** P8 — o bicho fora da vista não se desenha, e a imagem é a mesma: câmera que anda, gira, salta ou anda com o jogo parado. */
const DT = 1 / 30, FOLGA = RECORTE_BICHOS.folga_m;
afterEach(() => { RECORTE_BICHOS.folga_m = FOLGA; });

const LUGARES = {
  campo: { bioma: 'planicie', prof: () => 0 },
  mata: { bioma: 'floresta', prof: () => 0 },
  margem: { bioma: 'planicie', prof: (x: number) => (x < 3 ? 0 : x < 18 ? 0.3 : 2) },
} as const;
const mundoDe = ({ bioma, prof }: (typeof LUGARES)[keyof typeof LUGARES]): MundoCenaView & MundoMicroView => ({
  prof, bioma: () => bioma, junco: () => null, altura: (x: number, z: number) => 0.4 * Math.sin(x * 0.3) * Math.cos(z * 0.2), grama: () => 1,
  tronco: (x: number, z: number) => (bioma === 'floresta' ? { x: Math.round(x / 8) * 8 + 1, z: Math.round(z / 8) * 8 + 1, raio: 0.2, galho: 2 } : null),
}) as unknown as MundoCenaView & MundoMicroView;

/** As duas vidas numa cena; com `camera`, cortadas por ela. */
function vida(semente: number, m: MundoCenaView & MundoMicroView, noite: boolean, camera?: THREE.Camera) {
  const cena = new THREE.Scene(), ver = camera && ((): THREE.Camera => camera);
  const micro = criarMicrofaunaView(cena, semente, ver), vivo = criarCenarioVivoView(cena, semente, undefined, { camera: ver, orcamentoMs: Infinity });
  return {
    cena, vivo,
    quadro: (x: number, abalo: boolean): void => {
      const j = { x, z: 0, movendo: true, correndo: false, noAr: false, nadando: false, escondida: false };
      const extra = abalo ? { abalos: [{ tipo: 'bote', x, z: 0 }] } as never : undefined;
      micro.quadro(DT, j, { estacao: 0, noite, dias: 0, come: () => false, comFome: true }, m, null, extra);
      vivo.quadro(DT, j, { posicao: 0, noite }, m, [], extra);
    },
  };
}

interface Coisa { chave: string; x: number; y: number; z: number }
/** Tudo o que cada malha dos bichos desenha, na ordem, com matriz, cor e pose (a rasteira é planta: ninguém a corta). */
function desenhado(cena: THREE.Scene): Map<string, Coisa[]> {
  const out = new Map<string, Coisa[]>();
  for (const o of cena.children as (THREE.InstancedMesh | THREE.Points)[]) {
    if (o.name === 'cenario-rasteira') continue;
    const g = o.geometry, inst = (o as THREE.InstancedMesh).isInstancedMesh ? o as THREE.InstancedMesh : null;
    const attrs = inst ? [inst.instanceMatrix, inst.instanceColor, ...Object.values(g.attributes).filter((a) => (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute)]
      : [g.attributes.position, g.attributes.color];
    // (o `aCorpo` só vale no esquilo, as cores do corpo só nos bichos com forma e a mão (`aCorB.w`) só no pássaro: o resto do buffer é sobra)
    const vale = (a: unknown, i: number): boolean => (a === g.attributes.aCorpo ? g.attributes.aPoseCena.getX(i) === 1 : !/^aCor[ABC]$/.test(nomeDe(g, a)) || g.attributes.aPose.getX(i) !== 0);
    const n = !o.visible ? 0 : inst ? inst.count : g.drawRange.count, lista: Coisa[] = [];
    for (let i = 0; i < n; i++) {
      const chave = (attrs as (THREE.BufferAttribute | null)[]).flatMap((a) => (a && vale(a, i) ? [...a.array.slice(i * a.itemSize, (i + 1) * a.itemSize - (a === g.attributes.aCorB && g.attributes.aPose.getX(i) !== 1 ? 1 : 0))] : [])).join();
      const p = inst ? [12, 13, 14].map((k) => inst.instanceMatrix.array[i * 16 + k]) : [0, 1, 2].map((k) => g.attributes.position.array[i * 3 + k]);
      lista.push({ chave, x: p[0], y: p[1], z: p[2] });
    }
    out.set(o.name, lista);
  }
  return out;
}
const nomeDe = (g: THREE.BufferGeometry, a: unknown): string => Object.keys(g.attributes).find((k) => g.attributes[k] === a) ?? '';

/** Confere uma cena cortada com a inteira: o que falta está fora da vista, o resto é igual e na mesma ordem. Devolve quantos faltam. */
function conferir(cortada: THREE.Scene, inteira: THREE.Scene, camera: THREE.Camera, onde: string): number {
  const vista = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const a = desenhado(cortada), b = desenhado(inteira);
  let faltam = 0;
  for (const [nome, todos] of b) {
    const tem = a.get(nome)!;
    let i = 0;
    for (const c of todos) {
      if (tem[i]?.chave === c.chave) { i++; continue; }
      faltam++;
      // (meio metro: nenhum bicho espalha mais que isso em volta do ponto dele)
      if (vista.intersectsSphere(new THREE.Sphere(new THREE.Vector3(c.x, c.y, c.z), 0.5))) expect.fail(`${onde}: ${nome} sumiu à vista em ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`);
    }
    if (i !== tem.length) expect.fail(`${onde}: ${nome} tem ${tem.length - i} a mais ou fora de ordem`);
  }
  return faltam;
}

/** A câmera do jogo: ortográfica, de cima e de lado, com ~10 × 22 m à vista. */
function camera(): { cam: THREE.OrthographicCamera; mirar(x: number, z: number, yaw: number): void } {
  const cam = new THREE.OrthographicCamera(-5, 5, 11, -11, 0.1, 200);
  return { cam, mirar: (x, z, yaw) => { cam.position.set(x + 30 * Math.sin(yaw), 30, z + 30 * Math.cos(yaw)); cam.lookAt(x, 0, z); } };
}
/** O que o three faz antes de percorrer a cena. */
function desenhar(cena: THREE.Scene, cam: THREE.Camera): void {
  cam.updateMatrixWorld();
  cena.onBeforeRender(null as never, cena, cam, null as never, null as never, null as never);
}

describe('P8 — bichos fora da vista', () => {
  it.each((Object.keys(LUGARES) as (keyof typeof LUGARES)[]).flatMap((l) => [[l, false], [l, true]] as const))('%s, noite %s: a imagem é a mesma, e boa parte não se desenha', (lugar, noite) => {
    for (const semente of [42, 7]) {
      const m = mundoDe(LUGARES[lugar]), { cam, mirar } = camera();
      const cortada = vida(semente, m, noite, cam), inteira = vida(semente, m, noite);
      mirar(0, 0, 0);
      let faltam = 0, total = 0;
      for (let k = 0; k < 120; k++) {
        const x = k * 0.1, abalo = k === 55;
        cortada.quadro(x, abalo);
        inteira.quadro(x, abalo);
        // A câmera anda depois dos bichos; de tempos em tempos dá meia volta ou salta para longe.
        mirar(x + (k % 60 > 50 ? 18 : 0), 0, k * 0.02 + (k % 40 > 30 ? Math.PI / 2 : 0));
        desenhar(cortada.cena, cam);
        faltam += conferir(cortada.cena, inteira.cena, cam, `semente ${semente}, quadro ${k}`);
        // (nos pontos do cenário quase tudo é flor)
        for (const o of inteira.cena.children) if (/formas|asas|vagalumes|agua|buracos/.test(o.name)) total += (o as THREE.InstancedMesh).count ?? (o as THREE.Points).geometry.drawRange.count;
        if (k % 30 === 29) {
          // Pausa: a câmera anda e os bichos não.
          mirar(x - 15, 6, 1 + k);
          desenhar(cortada.cena, cam);
          conferir(cortada.cena, inteira.cena, cam, `semente ${semente}, pausa ${k}`);
        }
      }
      expect(faltam, `semente ${semente}`).toBeGreaterThan(total * 0.5);
    }
  });

  it('outro passe pede os de fora pela folga: infinita, nenhum falta', () => {
    RECORTE_BICHOS.folga_m = Infinity;
    const m = mundoDe(LUGARES.margem), { cam, mirar } = camera();
    const cortada = vida(42, m, false, cam), inteira = vida(42, m, false);
    for (let k = 0; k < 60; k++) {
      cortada.quadro(0, false);
      inteira.quadro(0, false);
      mirar(k % 2 ? 0 : 40, 0, k);
      desenhar(cortada.cena, cam);
      expect(conferir(cortada.cena, inteira.cena, cam, `quadro ${k}`)).toBe(0);
    }
  });

  it('com a câmera longe, nenhuma borboleta se desenha, e a contagem do registro diz quantas ficaram de fora', () => {
    const { cam, mirar } = camera(), { vivo, quadro } = vida(42, mundoDe(LUGARES.campo), false, cam);
    mirar(300, 0, 0);
    for (let k = 0; k < 60; k++) quadro(0, false);
    expect(vivo.sim.seres.size).toBeGreaterThan(20);
    expect(vivo.estado().desenho).toMatchObject({ formas: 0, asas: 0, fora: vivo.sim.seres.size });
  });

  it('longe da origem, remontar no meio do desenho não desfaz a vista partida', () => {
    const X = 100000.123, cena = new THREE.Scene(), { cam, mirar } = camera();
    let remontagens = 0;
    const vista = new VistaDosBichos(cena, () => cam, () => { remontagens++; vista.comecar(); });
    mirar(X, X, 0);
    vista.comecar();
    expect(vista.mostra(X + 60, 0, X)).toBe(false);
    mirar(X + 60, X, 0);
    let antes: number[] = [], depois: number[] = [];
    const render = (c: THREE.Scene, k: THREE.Camera): void => {
      antes = [...k.matrixWorldInverse.elements];
      c.onBeforeRender(null as never, c, k, null as never, null as never, null as never);
      depois = [...k.matrixWorldInverse.elements];
    };
    desenharComOrigemFlutuante({ render } as never, cena, cam);
    expect(remontagens).toBe(1);
    expect(depois).toEqual(antes);
    expect(depois.slice(12, 15)).toEqual(depois.slice(12, 15).map(Math.fround));
  });

  it('o desenho de outra câmera não remonta os bichos', () => {
    const m = mundoDe(LUGARES.campo), { cam, mirar } = camera(), outra = camera();
    const cortada = vida(42, m, false, cam);
    mirar(0, 0, 0);
    for (let k = 0; k < 30; k++) cortada.quadro(0, false);
    desenhar(cortada.cena, cam);
    const antes = JSON.stringify([...desenhado(cortada.cena)]);
    outra.mirar(20, 0, 0);
    desenhar(cortada.cena, outra.cam);
    expect(JSON.stringify([...desenhado(cortada.cena)])).toBe(antes);
  });
});
