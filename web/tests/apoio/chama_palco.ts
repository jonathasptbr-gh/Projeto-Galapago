/** O palco da chama sem navegador: um fogo de mentira numa janela, a câmera do jogo e um renderizador que só conta. */
import * as THREE from 'three';
import { criarChamaView } from '../../src/chama_view';
import { criarChama } from '../../src/sistemas/chama';
import type { PlantaChao } from '../../src/sim/mapa/mancha_contato';
import type { ArvoreMapa } from '../../src/sim/mapa/vegetacao';
import { floraDoJogo, lerT3 } from './flora';
import type { FaceDoFogo, Jogo, Quadro } from '../../src/sistemas/tipos';

export function fogoFalso(largura = 80, altura = 80, origem: [number, number] = [0, 0]) {
  const n = largura * altura, de = (v: number): Float32Array => new Float32Array(n).fill(v);
  const f = {
    largura, altura, origem, calor: de(0), queimado: de(0),
    carga: { capim: de(1), arbusto: de(0), arvore: de(0) }, resta: { capim: de(1), arbusto: de(0), arvore: de(0) }, acesas: new Uint8Array(n),
    get temQuentes(): boolean { return f.quentes().length > 0; },
    quentes: (): number[] => [...f.calor.keys()].filter((i) => f.calor[i] > 0),
    acender: (x: number, z: number, resta = 1): void => { f.calor[z * largura + x] = 1; f.resta.capim[z * largura + x] = resta; f.acesas[z * largura + x] = 7; },
    apagar: (): void => { f.calor.fill(0); f.acesas.fill(0); },
  };
  return f;
}
/** As malhas do jogo lidas do disco, para a árvore arder como é desenhada. */
export function floraDaChama(): FloraDaChama {
  const asset = floraDoJogo(), { meshes } = lerT3();
  return { asset: () => asset, copas: async () => ({ flora: { malha: (nome: string) => meshes[nome] } }) as never };
}
type FloraDaChama = NonNullable<Parameters<typeof criarChama>[2]>;
export type FogoFalso = ReturnType<typeof fogoFalso>;
/** Tudo o que arde tem `h` m. */
export const plantasDe = (h: number): { medir(f: unknown, acesas: readonly number[], para: Float32Array): void } => ({ medir: (_f, acesas, para) => { for (const i of acesas) para[i] = h; } });

/** A câmera olha o ponto `foco` de `altura` m acima, inclinada `pitch` (−π/2: de cima). */
export function palcoDaChama(fogo: FaceDoFogo['grade'], { foco = [40, 0, 40], altura = 19, pitch = -1.05, chao = (): number => 0, arvores = [], plantas = [], capim = () => 0.35, flora }: { flora?: FloraDaChama;  foco?: [number, number, number]; altura?: number; pitch?: number; chao?: (x: number, z: number) => number; arvores?: ArvoreMapa[]; plantas?: PlantaChao[]; capim?: (x: number, z: number) => number } = {}) {
  const camera = new THREE.PerspectiveCamera(40, 9 / 19.5, 0.1, 200), focus = new THREE.Vector3(...foco), pintou = { vezes: 0, ordem: [] as string[], subiu: 0 };
  let geo: THREE.InstancedBufferGeometry | null = null, ondeArde: THREE.InstancedBufferGeometry | null = null;
  camera.position.set(foco[0], foco[1] - Math.sin(pitch) * altura, foco[2] + Math.cos(pitch) * altura);
  camera.lookAt(focus);
  camera.updateMatrixWorld();
  const u = (value: unknown): { value: unknown } => ({ value });
  const palco = new THREE.Scene();
  palco.fog = new THREE.Fog(0x808080, 30, 90);
  const estado = { autoClear: false, alvo: 'a tela' as unknown, alfa: 0.7, cor: new THREE.Color(0x123456) };
  const pipeline = {
    renderer: {
      get autoClear(): boolean { return estado.autoClear; }, set autoClear(v: boolean) { estado.autoClear = v; },
      getRenderTarget: () => estado.alvo, setRenderTarget: (a: unknown) => { estado.alvo = a; },
      getClearAlpha: () => estado.alfa, getClearColor: (c: THREE.Color) => c.copy(estado.cor), setClearColor: (c: THREE.ColorRepresentation, a: number) => { estado.cor.set(c); estado.alfa = a; },
      copyTextureToTexture: (_de: unknown, _para: unknown, { min, max }: THREE.Box2) => { pintou.subiu += (max.x - min.x) * (max.y - min.y); },
      render: (cena: THREE.Scene) => {
        const daqui = cena.children[0] as THREE.Mesh, nome = (daqui.material as THREE.Material).name;
        if (nome === 'chama-fumaca') { pintou.vezes++; pintou.ordem = []; geo = daqui.geometry as THREE.InstancedBufferGeometry; }
        if (nome === 'chama-intervalo') ondeArde = daqui.geometry as THREE.InstancedBufferGeometry;
        pintou.ordem.push(nome);
      },
    },
    cenaPorCima: new THREE.Scene(), uniforms: { tDepth: u(null), tScene: u(null), uVeu: u(new THREE.Vector2(50, 60)), uExposicao: u(1), tArQuente: u(null), uArQuente: u(new THREE.Vector3()), uBranco: u(4) },
    antesDoFinal: null as null | ((c: THREE.Camera, w: number, h: number) => void),
  };
  const janela = { mapa: { largura: fogo.largura, altura: fogo.altura, origem: fogo.origem, semente: 7 } }, face = { grade: fogo, fumaca: (x: number, z: number): number => regra.em(x, z), temFumaca: (): boolean => regra.em !== limpo }, limpo = (_x: number, _z: number): number => 0, regra = { em: limpo };
  const vista = criarChamaView(pipeline as never), chama = criarChama({
    palco, pipeline, janela, cena: { vegetacao: { arvores }, abrigosPlantas: () => plantas, grama: { alturaEm: capim } }, chao: { visivel: chao, leito: chao }, camera: { rig: { camera, focus } }, vento: { em: () => ({ x: 0.6, y: 0 }) }, fogo: face, corte: { dePe: (lista: unknown) => lista },
    ceu: { luzCena: new THREE.Color(1, 1, 1), luminaresAgua: { sol: new THREE.Vector3(0.4, 0.8, 0.2).normalize() } },
  } as unknown as Jogo, vista, flora);
  chama.tela({ modo: 'natural', largura: 720, altura: 1560, toque: true });
  let tempo = 0;
  const cola = pipeline.cenaPorCima.getObjectByName('fogo:chama')!;
  return {
    chama, conta: vista.conta, regra, camera, focus, cola, pintou, janela, estado, palco,
    /** A janela trocou, com o fogo dela. */
    trocar(f: FaceDoFogo['grade']): void {
      face.grade = f;
      janela.mapa = { largura: f.largura, altura: f.altura, origem: f.origem, semente: 7 };
      chama.mudou.janela();
    },
    /** Os uniformes da camada. */
    u: ((cola as THREE.Mesh).material as THREE.ShaderMaterial).uniforms,
    /** As caixas do fogo do último quadro, a partir do foco: o centro (x, z), a meia largura e de onde a onde vão (y). */
    caixas: (): number[][] => { const q = ondeArde!.getAttribute('iQ'), y = ondeArde!.getAttribute('iY'); return Array.from({ length: ondeArde!.instanceCount }, (_, i) => [q.getX(i), q.getY(i), q.getZ(i), q.getW(i), y.getX(i)]); },
    /** As nuvens do último quadro: os três atributos de cada uma. */
    lista: (): number[][] => Array.from({ length: geo!.instanceCount }, (_, i) => ['iA', 'iB', 'iC'].flatMap((n) => [...geo!.getAttribute(n).array.slice(i * 4, i * 4 + 4)])),
    /** `s` segundos a 60 quadros por segundo. */
    anda(s: number, quadros = Math.round(s * 60)): void {
      for (let i = 0; i < quadros; i++) {
        tempo += 1 / 60;
        chama.passo({ real: 1 / 60, dt: 1 / 60, tempo, calendario: 0, agora: tempo * 1000 } as Quadro);
        pipeline.antesDoFinal?.(camera, 720, 1560);
      }
    },
  };
}
