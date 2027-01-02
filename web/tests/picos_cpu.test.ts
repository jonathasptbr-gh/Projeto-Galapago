/**
 * AC19 — picos de CPU: o cenário vivo e as poças em pedaços, com o mesmo
 * resultado de antes (feito de uma vez), e cada pedaço pequeno.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import aguaJson from '../../dados/agua.json';
import { campoAguaDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { SEMENTE_MUNDO } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import {
  CELULAS_POR_PEDACO_POCAS, IDADE_POCAS, LINHAS_POR_PEDACO_POCAS, criarPocas, geometriaPocas, obraGeometriaPocas,
} from '../src/agua_relevo_view';
import { chover } from '../src/sim/chuva_agua';
import { SELO_RELEVO, aplicarEdicoes } from '../src/sim/mapa/edicao_relevo';
import { campoGramaAlta } from '../src/sim/mapa/grama_alta';
import { margemDaGramaNaArea } from '../src/sim/mapa/margem_grama';
import { crescerDaGramaNaArea } from '../src/sim/mapa/regra_grama';
import { porteNaMata } from '../src/sim/mapa/mata_zonas';
import { baixaNaMargem } from '../src/sim/mapa/terra_nua';
import { smoothstep } from '../src/sim/mapa/ruido';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { porteDaSerra } from '../src/sim/mapa/zonas_serra';
import { criarCenarioVivoView, type MundoCenaView } from '../src/cenario_vivo_view';
import { PREPARO_PLANTAS } from '../src/rasteira_view';
import type { JogadorMicro } from '../src/sim/microfauna';
import type { Agua } from '../src/sim/agua';

/** Os atributos e o índice da malha, para comparar bit a bit. */
function assinatura(g: THREE.BufferGeometry): string[] {
  const out: string[] = [];
  for (const nome of Object.keys(g.attributes).sort()) out.push(nome, Array.from(g.getAttribute(nome).array as ArrayLike<number>).join(','));
  out.push('index', Array.from(g.index?.array ?? []).join(','));
  return out;
}

/** A janela do selo depois de `s` segundos de tempestade (chuva 1). */
function tempestade(s: number): { agua: Agua; mapa: ReturnType<typeof gerarJanela>; passo: number } {
  const [ox, oz] = origemDoSelo(SEMENTE_MUNDO);
  const mapa = gerarJanela(ox, oz, SEMENTE_MUNDO);
  const agua = campoAguaDaJanela(mapa, aguaJson);
  let passo = 0;
  for (; passo < s * 30; passo++) { chover(agua, 1, 1 / 30, passo); agua.passo(1 / 30); }
  return { agua, mapa, passo };
}

describe('poças em pedaços', () => {
  const { agua, mapa, passo: p0 } = tempestade(60);
  const regiao = { x0: 16, z0: 20, x1: 64, z1: 60 };

  it('a obra dá a mesma malha da conta de uma vez, mesmo com a água andando entre os pedaços', () => {
    const prof = Float32Array.from(agua.agua);
    const ref = geometriaPocas(agua, mapa, prof, regiao);
    expect(ref.getAttribute('position').count).toBeGreaterThan(1000);
    const obra = obraGeometriaPocas(agua, mapa, prof, regiao);
    let passo = p0, pedacos = 0, maiorMs = 0, totalMs = 0;
    let geo: THREE.BufferGeometry | null = null;
    for (;;) {
      const t = performance.now();
      const r = obra.next();
      const ms = performance.now() - t;
      pedacos++;
      totalMs += ms;
      maiorMs = Math.max(maiorMs, ms);
      if (r.done) { geo = r.value; break; }
      // Entre dois quadros a chuva e a água andam (fluxo, cheia).
      chover(agua, 1, 1 / 30, passo++);
      agua.passo(1 / 30);
    }
    expect(assinatura(geo)).toEqual(assinatura(ref));
    // Muitos pedaços; o maior é uma fração pequena do todo (o tempo só informa).
    expect(pedacos).toBeGreaterThan(20);
    console.log(`AC19 poças: ${pedacos} pedaços, total ${totalMs.toFixed(1)} ms, maior ${maiorMs.toFixed(2)} ms (Node)`);
  });

  it('cada pedaço tem no máximo CELULAS_POR_PEDACO_POCAS células (ou LINHAS_POR_PEDACO_POCAS linhas)', () => {
    // Conta as células visitadas entre dois `next`: o anel de cada célula molhada lê a profundidade dela.
    let lidas = 0;
    const prof = new Proxy(Float32Array.from(agua.agua), {
      get(alvo, k) {
        if (typeof k === 'string' && /^\d+$/.test(k)) lidas++;
        const v = Reflect.get(alvo, k);
        return typeof v === 'function' ? v.bind(alvo) : v;
      },
    }) as unknown as Float32Array;
    const obra = obraGeometriaPocas(agua, mapa, prof, regiao);
    let maior = 0;
    for (let r = obra.next(); !r.done; r = obra.next()) {
      maior = Math.max(maior, lidas);
      lidas = 0;
    }
    // Na varredura, uma leitura por célula de LINHAS linhas; nos vértices, até 4 vizinhos × 9 vértices por célula.
    expect(maior).toBeLessThanOrEqual(Math.max(agua.largura * LINHAS_POR_PEDACO_POCAS * 2, CELULAS_POR_PEDACO_POCAS * 9 * 4 * 3));
  });

  it('a lâmina: com orçamento zero, um pedaço por quadro, e a malha antiga fica até a nova ficar pronta', () => {
    const cena = new THREE.Group();
    const pocas = criarPocas(cena, { orcamentoMs: 0 });
    pocas.atualizar(agua, mapa, 0, regiao);
    const mesh = cena.getObjectByName('pocas_relevo') as THREE.Mesh;
    const primeira = mesh.geometry;
    // Janela nova: a malha sai inteira no mesmo quadro (como antes).
    expect(primeira.getAttribute('position').count).toBeGreaterThan(1000);
    let passo = p0 + 1000;
    for (let k = 0; k < 10; k++) { chover(agua, 1, 1 / 30, passo++); agua.passo(1 / 30); }
    let quadros = 0;
    let trocou = false;
    while (!trocou && quadros < 500) {
      pocas.atualizar(agua, mapa, 1 / 60, regiao);
      quadros++;
      trocou = mesh.geometry !== primeira;
      chover(agua, 1, 1 / 30, passo++);
      agua.passo(1 / 30);
    }
    expect(trocou).toBe(true);
    expect(pocas.estado.maiorPorQuadro).toBe(1);
    expect(pocas.estado.quadros).toBeGreaterThan(20);
    pocas.dispose();
  });
});

describe('a obra das poças diante da cratera e do giro da câmera', () => {
  const A = { x0: 16, z0: 20, x1: 64, z1: 60 };
  /** A lâmina com orçamento zero e uma obra já andando (a malha da janela nova à vista). */
  function comObra() {
    const t = tempestade(30);
    let passo = t.passo;
    const andar = (): void => { chover(t.agua, 1, 1 / 30, passo++); t.agua.passo(1 / 30); };
    const cena = new THREE.Group();
    const pocas = criarPocas(cena, { orcamentoMs: 0 });
    pocas.atualizar(t.agua, t.mapa, 0, A);
    const mesh = cena.getObjectByName('pocas_relevo') as THREE.Mesh;
    const g0 = mesh.geometry;
    andar();
    // A chuva deste passo muda pouco: quem começa a obra é a idade da malha.
    pocas.atualizar(t.agua, t.mapa, IDADE_POCAS, A);
    for (let k = 0; k < 4; k++) { andar(); pocas.atualizar(t.agua, t.mapa, 1 / 60, A); }
    // A obra anda e a malha de antes segue à vista.
    expect(mesh.geometry).toBe(g0);
    expect(pocas.estado.quadros).toBeGreaterThanOrEqual(5);
    return { ...t, andar, pocas, mesh, g0 };
  }

  it('relevo editado no meio: a obra recomeça com o relevo novo (nada de lâmina misturada)', () => {
    const { agua, mapa, andar, pocas, mesh, g0 } = comObra();
    aplicarEdicoes(mapa.relevo!, [{ x: mapa.origem[0] + 40, z: mapa.origem[1] + 40, ...SELO_RELEVO.cratera }]);
    pocas.atualizar(agua, mapa, 1 / 60, A);
    expect(pocas.estado.recomecos).toBe(1);
    // A obra nova copiou a água neste quadro: a referência é a conta de uma vez, agora, com a cratera.
    const ref = geometriaPocas(agua, mapa, pocas.profundidadeDesenhada().slice(), A);
    let quadros = 0;
    while (mesh.geometry === g0 && quadros++ < 500) { andar(); pocas.atualizar(agua, mapa, 1 / 60, A); }
    expect(assinatura(mesh.geometry)).toEqual(assinatura(ref));
    pocas.dispose();
  });

  it('região nova no meio: recomeça uma vez com o recorte novo; o giro contínuo não impede a obra de acabar', () => {
    const { agua, mapa, andar, pocas, mesh, g0 } = comObra();
    const B = { x0: 20, z0: 20, x1: 68, z1: 60 };
    pocas.atualizar(agua, mapa, 1 / 60, B);
    expect(pocas.estado.recomecos).toBe(1);
    const ref = geometriaPocas(agua, mapa, pocas.profundidadeDesenhada().slice(), B);
    // A câmera segue girando: um recorte diferente a cada quadro.
    let quadros = 0;
    while (mesh.geometry === g0 && quadros < 500) {
      andar();
      const d = 4 * ((quadros % 3) + 1);
      pocas.atualizar(agua, mapa, 1 / 60, { x0: 16 + d, z0: 20, x1: 64 + d, z1: 60 });
      quadros++;
    }
    expect(mesh.geometry).not.toBe(g0);
    expect(pocas.estado.recomecos).toBe(1);
    expect(quadros).toBeLessThan(200);
    expect(assinatura(mesh.geometry)).toEqual(assinatura(ref));
    // Acabou: a região que mudou entra logo na obra seguinte.
    const q0 = pocas.estado.quadros;
    pocas.atualizar(agua, mapa, 1 / 60, { x0: 28, z0: 20, x1: 76, z1: 60 });
    expect(pocas.estado.quadros).toBe(q0 + 1);
    pocas.dispose();
  });
});

describe('a grama da beira por ponto', () => {
  it('o crescer por ponto dá o mesmo número da área inteira, lendo só os pontos que usa', () => {
    const [ox, oz] = origemDoSelo(SEMENTE_MUNDO);
    let comparadas = 0, logoAlem = 0;
    for (let a = -3; a <= 3 && comparadas < 2; a++) for (let b = -3; b <= 3 && comparadas < 2; b++) {
      const x0 = Math.floor(ox / 32) * 32 + a * 32, z0 = Math.floor(oz / 32) * 32 + b * 32;
      const ref = margemDaGramaNaArea(x0, z0, 32, 32, SEMENTE_MUNDO);
      if (!ref) continue;
      const nova = crescerDaGramaNaArea(x0, z0, 32, 32, SEMENTE_MUNDO), alta = campoGramaAlta(SEMENTE_MUNDO);
      // R27: a grama alta soma ao fator da margem, menos onde a margem encurta a grama; na serra vale ainda o porte das zonas.
      // LC5: na mata o capim comum tem o porte da zona; o alto e o da margem, o deles. LC5b: rente à terra nua, baixo.
      const naZona = (k: number, x: number, z: number): number => (k <= 0.45 ? k : Math.max(0.45, k * porteDaSerra(x, z, SEMENTE_MUNDO) * baixaNaMargem(x, z, SEMENTE_MUNDO) * (1 + (porteNaMata(x, z, SEMENTE_MUNDO) - 1) * (1 - smoothstep(1, 1.3, k)))));
      const esperado = (x: number, z: number): number => { const k = ref.crescer(x, z); return naZona(k < 1 ? k : Math.max(k, alta(x, z)), x, z); };
      expect(nova.lidos()).toBe(0);
      let naBeira = 0;
      for (let i = 0; i < 400; i++) {
        const x = x0 + ((i * 7.31) % 32), z = z0 + ((i * 3.77) % 32);
        expect(nova.crescer(x, z)).toBeCloseTo(esperado(x, z), 12);
        if (ref.crescer(x, z) !== 1) naBeira++;
      }
      expect(naBeira).toBeGreaterThan(5);
      // Uma consulta na beira não lê a área (33 × 33 pontos) inteira.
      const uma = crescerDaGramaNaArea(x0, z0, 32, 32, SEMENTE_MUNDO);
      for (let i = 0; i < 400; i++) {
        const x = x0 + ((i * 7.31) % 32), z = z0 + ((i * 3.77) % 32);
        if (!(ref.crescer(x, z) < 1)) continue;
        uma.crescer(x, z);
        expect(uma.lidos()).toBeLessThan(33 * 33 / 4);
        break;
      }
      // Nem a consulta logo além da beira (o fator já é 1): a área não é varrida à procura de água.
      for (let i = 0; i < 400; i++) {
        const x = x0 + ((i * 7.31) % 32), z = z0 + ((i * 3.77) % 32);
        const d = -aguaComBordaEm(x, z, SEMENTE_MUNDO).borda;
        if (!(d > 4.3 && d < 5.4)) continue;
        const so = crescerDaGramaNaArea(x0, z0, 32, 32, SEMENTE_MUNDO);
        expect(so.crescer(x, z)).toBe(esperado(x, z));
        expect(so.lidos()).toBeLessThan(100);
        logoAlem++;
      }
      comparadas++;
    }
    expect(logoAlem).toBeGreaterThan(0);
    expect(comparadas).toBe(2);
  });
});

describe('cenário vivo sem o pico', () => {
  const jog = (x: number, z = 0): JogadorMicro => ({ x, z, movendo: true, correndo: true, noAr: false, escondida: false });
  const ctx = { posicao: 0.3, noite: false };
  /** Um mundo de campo com chão ondulado e grama variando; conta as leituras do chão. */
  const mundo = () => {
    const conta = { altura: 0, chao: 0 };
    const m: MundoCenaView = {
      prof: () => 0,
      bioma: () => 'planicie',
      junco: () => null,
      tronco: () => null,
      altura: (x, z) => { conta.altura++; return 0.3 * Math.sin(x * 0.37) + 0.2 * Math.cos(z * 0.21); },
      grama: (x, z) => 1 + 0.3 * Math.sin(x * 1.3 + z * 0.7),
      // Uma leitura do chão de planta = uma consulta de cratera (`semPlanta`).
      semPlanta: () => { conta.chao++; return false; },
    };
    return { m, conta };
  };
  /** A rasteira e as flores de longe (o começo do buffer de pontos; o resto são os seres, que voam). */
  const desenho = (cena: THREE.Scene, v: { estado(): Record<string, unknown> }): string[] => {
    const r = cena.getObjectByName('cenario-rasteira') as THREE.InstancedMesh;
    const p = cena.getObjectByName('cenario-pontos') as THREE.Points;
    const pos = p.geometry.getAttribute('position');
    const n = (v.estado().preparo as { pontosPlantas: number }).pontosPlantas;
    return [
      String(r.count),
      Array.from(r.instanceMatrix.array.slice(0, r.count * 16)).join(','),
      Array.from(r.instanceColor!.array.slice(0, r.count * 3)).join(','),
      Array.from((r.geometry.getAttribute('aRasteira').array as Float32Array).slice(0, r.count * 2)).join(','),
      Array.from((pos.array as Float32Array).slice(0, n * 3)).join(','),
    ];
  };

  it('com orçamento zero: uma planta por quadro, e o desenho final igual ao de uma vez', () => {
    const a = mundo(), b = mundo();
    const cenaA = new THREE.Scene(), cenaB = new THREE.Scene();
    const lenta = criarCenarioVivoView(cenaA, 7, undefined, { orcamentoMs: 0 });
    const inteira = criarCenarioVivoView(cenaB, 7, undefined, { orcamentoMs: Infinity });
    inteira.quadro(0.016, jog(3), ctx, b.m, []);
    const plantas = inteira.sim.plantas.length;
    expect(plantas).toBeGreaterThan(100);
    let quadros = 0, maiorAltura = 0;
    // Até o desenho aparecer, ela segue vazia; cada quadro lê no máximo um chão.
    for (; quadros < 5000; quadros++) {
      const h0 = a.conta.chao;
      lenta.quadro(0.016, jog(3), ctx, a.m, []);
      maiorAltura = Math.max(maiorAltura, a.conta.chao - h0);
      if ((cenaA.getObjectByName('cenario-rasteira') as THREE.InstancedMesh).count > 0) break;
    }
    expect(maiorAltura).toBeLessThanOrEqual(1);
    expect(quadros).toBeGreaterThan(plantas / 3);
    expect(desenho(cenaA, lenta)).toEqual(desenho(cenaB, inteira));
  });

  it('andando: o chão já lido não é relido; só as plantas novas, e o desenho segue o de uma vez', () => {
    const a = mundo(), b = mundo();
    const cenaA = new THREE.Scene(), cenaB = new THREE.Scene();
    const lenta = criarCenarioVivoView(cenaA, 11);
    const inteira = criarCenarioVivoView(cenaB, 11, undefined, { orcamentoMs: Infinity });
    lenta.antecipar(0, 0, ctx.posicao, a.m);
    // A de referência monta a lista no mesmo lugar (a ordem das plantas é a da distância a ele).
    inteira.quadro(1 / 60, jog(0), ctx, b.m, []);
    expect(desenho(cenaA, lenta)).toEqual(desenho(cenaB, inteira));
    const lidas0 = a.conta.chao;
    expect(lidas0).toBeGreaterThan(100);
    for (let k = 1; k <= 12; k++) {
      const x = k * 2.5;
      const antes = a.conta.chao;
      // Quadros bastantes para o preparo acabar (orçamento padrão) e um `refaz_s` passar.
      for (let q = 0; q < 90; q++) lenta.quadro(1 / 60, jog(x), ctx, a.m, []);
      for (let q = 0; q < 90; q++) inteira.quadro(1 / 60, jog(x), ctx, b.m, []);
      // Antes do AC19 cada lista nova relia o chão das ~centenas de plantas.
      expect(a.conta.chao - antes).toBeLessThan(lidas0 / 2);
      expect(desenho(cenaA, lenta)).toEqual(desenho(cenaB, inteira));
    }
    expect(PREPARO_PLANTAS.orcamentoMs).toBeGreaterThan(0);
  });

  it('o chão que muda (cratera, troca de janela) é relido, aos poucos', () => {
    const a = mundo();
    const cena = new THREE.Scene();
    const v = criarCenarioVivoView(cena, 3, undefined, { orcamentoMs: 0 });
    v.antecipar(0, 0, ctx.posicao, a.m);
    const n = (cena.getObjectByName('cenario-rasteira') as THREE.InstancedMesh).count;
    expect(n).toBeGreaterThan(0);
    const antes = desenho(cena, v);
    v.janelaMudou({ antes: [-200, -200], agora: [800, 800], largura: 400, altura: 400 });
    const h0 = a.conta.chao;
    v.quadro(0.016, jog(0), ctx, a.m, []);
    // Um quadro lê um chão e o desenho anterior fica.
    expect(a.conta.chao - h0).toBe(1);
    expect(desenho(cena, v)).toEqual(antes);
    for (let q = 0; q < 3000 && a.conta.chao - h0 < n; q++) v.quadro(0.016, jog(0), ctx, a.m, []);
    expect(a.conta.chao - h0).toBeGreaterThanOrEqual(n);
  });
});
