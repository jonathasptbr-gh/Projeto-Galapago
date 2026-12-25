import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { malhaDaAgua, soltarMalhaDaAgua } from '../src/agua_malha_view';
import { configurarQualidadeAgua, luzAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { PERFIS } from '../src/qualidade';
import { ALCANCE_MALHA, JANELAS_MALHA, LADO_MALHA, meiaPrecisao, sortearMalha } from '../src/sim/agua_malha';
import { CORRENTEZA_MAX } from '../src/sim/agua_fluidez';
import { etapasDoJogo, type ContextoTesteGpu } from '../src/teste_gpu_jogo';
import { Glsl, conferir, grade, trecho } from './apoio/glsl';
import { FONTE_MINIMO_AGUA, compilar } from './apoio/shader';

/** DS30: as etapas dos riscos da água no TESTE DE GPU, e o limiar deles na lâmina. */

const ONDE: readonly [number, number] = [-733.4, 1210.7], TEMPO = 20017.3; // horas de jogo: a deriva das marolas já passou de uma janela
const frag = compilar(materialAguaRasa(), FONTE_MINIMO_AGUA).fragmentShader;
const agua = (funcao: string, ...defines: string[]): Glsl =>
  new Glsl(`${trecho(frag, '#include <common>', '#include <color_fragment>')}\n${funcao}`, ['BEIRA_POCA', ...defines]);

/** A leitura filtrada da placa sobre os dados da malha: os quatro texels em volta, em anel. */
function leitura(dados: Uint16Array): { em(u: number, v: number, camada?: number): number[] } {
  const texel = (i: number, j: number, camada: number): number =>
    THREE.DataUtils.fromHalfFloat(dados[(camada * LADO_MALHA + (j & (LADO_MALHA - 1))) * LADO_MALHA + (i & (LADO_MALHA - 1))]!);
  return { em(u, v, camada = 0) {
    const x = u * LADO_MALHA - 0.5, y = v * LADO_MALHA - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    const linha = (k: number): number => texel(i, k, camada) * (1 - a) + texel(i + 1, k, camada) * a;
    return [linha(j) * (1 - b) + linha(j + 1) * b, 0, 0, 1];
  } };
}

describe('a malha do ruído da água', () => {
  it('a meia precisão é a do three, a menos do último bit', () => {
    for (const n of [0, 1, 3, 4, 5, 255, 1023, 32768, 40000, 65535])
      expect(Math.abs(THREE.DataUtils.fromHalfFloat(meiaPrecisao(n)) - n / 65536)).toBeLessThan(1 / 2048);
  });

  it('lida, dá os riscos e as marolas da conta até a borda do alcance, com a corrente mais forte', () => {
    const g = agua('float alvo(vec2 p, vec2 dir, float vel, float lido) { return aguaRiscos(p, dir, vel, uAguaTempo, 1.3, 0.0, lido > 0.5); }', 'AGUA_MALHA').por({ uAguaTempo: TEMPO, tAguaMalha: leitura(sortearMalha(...ONDE, TEMPO)), uAguaMalhaPerto: [...ONDE, ALCANCE_MALHA ** 2] });
    const borda = ALCANCE_MALHA * 0.999, giros = Array.from({ length: 12 }, (_, k) => (k * Math.PI) / 6);
    const pontos = grade([0, 0.37 * borda, borda], giros).map(([r, a]) => [ONDE[0] + r! * Math.cos(a!), ONDE[1] + r! * Math.sin(a!)]);
    const riscos = g.funcao<number>('alvo'), perto = g.funcao<boolean>('aguaMalhaPerto');
    for (const p of pontos) {
      expect(perto(p)).toBe(true);
      for (const [a, vel] of grade([0.4, 2.1, 5], [0, 0.6, CORRENTEZA_MAX])) {
        const dir = [Math.cos(a!), Math.sin(a!)];
        expect(Math.abs(riscos(p, dir, vel!, 1) - riscos(p, dir, vel!, 0))).toBeLessThan(2e-3);
      }
    }
    expect(perto([ONDE[0] + ALCANCE_MALHA * 1.001, ONDE[1]])).toBe(false);
    const lido = g.funcao<number>('aguaRuidoLido'), conta = g.funcao<number>('aguaRuido');
    JANELAS_MALHA.slice(2).forEach(({ escala, deriva }, k) => conferir(pontos.map(([x, z]): [number, number] => [x! * escala + TEMPO * deriva[0], z! * escala + TEMPO * deriva[1]]),
      (x, z) => lido([x, z], k + 2), (x, z) => conta([x, z]), 2e-3));
  });

  it('sem a etapa a lâmina não declara a textura e nunca lê a malha', () => {
    const g = agua('');
    expect(() => g.por({ tAguaMalha: leitura(new Uint16Array(1)) })).toThrow('não declara');
    expect(g.funcao('aguaMalhaPerto')([...ONDE])).toBe(false);
  });
});

describe('os riscos da correnteza na lâmina', () => {
  const alvo = `vec2 alvo() { aguaRiscosLinha = 0.0; aguaLago = 0.0; ${trecho(frag, 'vec2 dirF = vFluxoAgua.xy;', 'aguaLago = 1.0 - smoothstep')} return vec2(espumaFluxo, aguaRiscosLinha); }`;
  const pontos = grade(Array.from({ length: 30 }, (_, k) => k * 0.61 - 9), Array.from({ length: 10 }, (_, k) => k * 0.83 - 4));
  const espuma = (texto: string, vel: number, ...defines: string[]): number[] => {
    const g = agua(texto, ...defines).por({ uAguaTempo: 3.1, uAguaEspumaForca: 1, vFluxoAgua: [0.6, 0.8, vel, 1] });
    return pontos.map(([x, z]) => g.por({ vAguaXZ: [x, z] }).funcao<number[]>('alvo')()[0]!);
  };

  it('param de se calcular só onde não chegam a meio degrau de cor', () => {
    const sempre = alvo.replace('bool comRisco = rio > 0.001;', 'bool comRisco = true;');
    expect(sempre).not.toBe(alvo);
    for (const vel of [0, 0.003, 0.005, 0.006, 0.01, 0.02, 0.05, 0.3]) {
      const com = espuma(alvo, vel), inteira = espuma(sempre, vel);
      for (const [k, e] of inteira.entries()) expect(Math.abs(com[k]! - e), `${vel}`).toBeLessThan(0.5 / 255);
    }
    expect(espuma(alvo, 0.001).every((e) => e === 0)).toBe(true);
    expect(Math.max(...espuma(alvo, 0.3))).toBeGreaterThan(0.3);
  });

  it('na etapa `agua-sem-riscos` não há nenhum, nem marolas', () => {
    expect(espuma(alvo, 1, 'AGUA_SEM_RISCOS').every((e) => e === 0)).toBe(true);
    const lago = `float alvo() { float vel = 0.0; ${trecho(frag, 'aguaLago = 1.0 - smoothstep', 'if (uAguaChuva > 0.0')} return aguaLago; }`;
    expect(['', 'AGUA_SEM_RISCOS'].map((d) => agua(lago, d).funcao('alvo')())).toEqual([1, 0]);
  });
});

describe('as etapas dos riscos no TESTE DE GPU', () => {
  const montar = (): { cena: THREE.Scene; laminas: THREE.Material[]; etapa: (id: string) => ReturnType<typeof etapasDoJogo>[number] | undefined } => {
    const cena = new THREE.Scene(), laminas = [materialAguaRasa(), materialAguaRasa(undefined, { fixa: true })], lobo = new THREE.Object3D();
    lobo.position.set(ONDE[0], 30, ONDE[1]);
    for (const m of laminas) cena.add(new THREE.Mesh(new THREE.BufferGeometry(), m));
    const ctx = { pipeline: { dpr: 1 }, cena, perfil: () => PERFIS.alta, sol: () => null, lobo: () => lobo, camera: () => new THREE.OrthographicCamera() } as unknown as ContextoTesteGpu;
    return { cena, laminas, etapa: (id) => etapasDoJogo(ctx).find((e) => e.id === id) };
  };

  it('o programa só existe durante a etapa, e a textura, durante o teste', () => {
    const { laminas, etapa } = montar(), antes = laminas.map((m) => JSON.stringify(m.defines));
    const programa = (m: THREE.Material): string => compilar(m, FONTE_MINIMO_AGUA).fragmentShader;
    const textos = laminas.map(programa);
    for (const [id, chave] of [['agua-riscos-textura', 'AGUA_MALHA'], ['agua-sem-riscos', 'AGUA_SEM_RISCOS']] as const) {
      luzAgua.uAguaTempo.value = TEMPO;
      const versoes = laminas.map((m) => m.version), desfazer = etapa(id)!.aplicar();
      expect(laminas.every((m, k) => chave in m.defines! && m.version > versoes[k]!), id).toBe(true);
      const textura = malhaDaAgua.tAguaMalha.value, solta = vi.fn();
      expect(!!textura).toBe(id === 'agua-riscos-textura');
      if (textura) {
        textura.addEventListener('dispose', solta);
        expect(malhaDaAgua.uAguaMalhaPerto.value.toArray()).toEqual([...ONDE, ALCANCE_MALHA ** 2]);
        expect(Buffer.compare(Buffer.from((textura.image.data as Uint16Array).buffer), Buffer.from(sortearMalha(...ONDE, TEMPO).buffer))).toBe(0);
        expect([textura.format, textura.type, textura.magFilter, textura.wrapS]).toEqual([THREE.RedFormat, THREE.HalfFloatType, THREE.LinearFilter, THREE.RepeatWrapping]);
      }
      const vestidas = laminas.map((m) => m.version);
      desfazer();
      expect(laminas.map((m) => JSON.stringify(m.defines))).toEqual(antes);
      expect(laminas.every((m, k) => m.version > vestidas[k]!)).toBe(true);
      expect(luzAgua.tAguaMalha.value).toBeNull();
      // Entre os blocos ela fica; só o fim do teste a solta.
      if (textura) {
        const outra = etapa(id)!.aplicar();
        expect(malhaDaAgua.tAguaMalha.value).toBe(textura);
        outra();
        expect(solta).not.toHaveBeenCalled();
        soltarMalhaDaAgua();
        expect(solta).toHaveBeenCalledTimes(1);
      }
    }
    expect(laminas.map(programa)).toEqual(textos);
    luzAgua.uAguaTempo.value = 0;
    configurarQualidadeAgua(PERFIS.alta.refracaoAgua, PERFIS.alta.causticas, PERFIS.alta.reflexoAgua, PERFIS.alta.fluidezAgua);
  });

  it('só entram com água à vista', () => {
    const { cena, etapa } = montar();
    cena.children.forEach((o) => { o.visible = false; });
    expect([etapa('agua-riscos-textura'), etapa('agua-sem-riscos')]).toEqual([undefined, undefined]);
  });
});
