import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { atualizarLuzDaAgua, configurarEstiloAgua, geometriaPocas, luzAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { ACIMA_MINIMO, ALFA_CHAO, ALFA_DA_PECA, ALFA_LEITO, GLSL_ACIMA_DO_LEITO, GLSL_CORES_DA_AGUA } from '../src/agua_fundura';
import { ESTILO_PADRAO, lerEstilo, type CoresDaAgua } from '../src/estilo';
import { aguaSobreSelo, campoAguaDaJanela } from '../src/mundo_chunks';
import { fundosEm } from '../src/sim/mapa/fundo_lago';
import { fundoVivoDoChunk } from '../src/sim/mapa/fundo_vivo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { CANAIS_VIVA, CANAL_DO_FUNDO, laminaDoCampo, margemETetoDoCampo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { aguaComBordaEm, aguaFixaEm } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { aplicarEdicoes, SELO_RELEVO } from '../src/sim/mapa/edicao_relevo';
import { COR_DO_RIO_NA_TERRA, campoDaCorDoRio } from '../src/sim/agua_poca';
import { criarFundoVivo } from '../src/fundo_vivo_view';
import { criarNuvens } from '../src/nuvens';
import { geometriaDaLamina, geometriaTerrenoRelevo } from '../src/terreno_relevo_view';
import { Glsl, trecho } from './apoio/glsl';
import { compilar } from './apoio/shader';

/** A cor da água de cada fundo: só no lago dele, até a linha d'água, na cheia também; o rio é claro, e a poça, a dela. */

const L = 16, A = ESTILO_PADRAO.agua;
const linear = (h: string): number[] => new THREE.Color(h).toArray();
const colunas = (c: CoresDaAgua): number[][] => [linear(c.rasa), linear(c.funda), c.absorcao];
const luzDoDia = (semLua = 0): void => atualizarLuzDaAgua(0, new THREE.Color(1, 1, 1), new THREE.Color(), new THREE.PerspectiveCamera(), undefined, undefined, undefined, semLua);
afterEach(() => configurarEstiloAgua(A));

/** O lago de folhas de (-312, -689), semente 42, e o de lodo de (384, 130). */
const FOLHAS = [-312, -689] as const, LODO = [384, 130] as const;
const chunk = ([x, z]: readonly [number, number]) => gerarChunkRelevo(Math.floor(x / L), Math.floor(z / L), 42);

describe('a cor da água', () => {
  it('a poça lê as cores dela dos dados, com teto, e o que falta cai no padrão', () => {
    const { poca } = lerEstilo({ agua: { poca: { rasa: '#010203', reflexo: 9, brilho: 9, absorcao: [99, 'x'] } } }).agua;
    expect(poca).toEqual({ rasa: '#010203', funda: A.poca.funda, absorcao: [40, A.poca.absorcao[1], A.poca.absorcao[2]], reflexo: 2, brilho: 3 });
  });

  it('sem tinta é a clara; toda de lodo ou de folhas, a deles; no meio, a mistura', () => {
    configurarEstiloAgua(A);
    const u = luzAgua, g = new Glsl(GLSL_CORES_DA_AGUA).por({
      uAguaRasa: u.uAguaRasa.value.toArray(), uAguaFunda: u.uAguaFunda.value.toArray(), uAguaAbsorcao: u.uAguaAbsorcao.value.toArray(),
      uAguaLodo: u.uAguaLodo.value.elements, uAguaFolhas: u.uAguaFolhas.value.elements,
    }), cores = g.funcao<number[][]>('aguaCores');
    const confere = (tinta: number[], quer: number[][]): void => cores(tinta).forEach((c, i) => c.forEach((n, e) => expect(n).toBeCloseTo(quer[i][e], 5)));
    confere([0, 0], colunas(A));
    confere([1, 0], colunas(A.lodo));
    confere([0, 1], colunas(A.folhas));
    confere([0.25, 0.5], colunas(A).map((c, i) => c.map((n, e) => 0.25 * n + 0.25 * colunas(A.lodo)[i][e] + 0.5 * colunas(A.folhas)[i][e])));
  });

  it('de noite escurecem todas juntas, e a absorção fica', () => {
    configurarEstiloAgua(A);
    luzDoDia();
    const todas = (): number[][] => [[...luzAgua.uAguaRasa.value.toArray(), ...luzAgua.uAguaFunda.value.toArray(), ...luzAgua.uAguaAbsorcao.value.toArray()], ...[luzAgua.uAguaLodo, luzAgua.uAguaFolhas, luzAgua.uAguaPoca].map((m) => [...m.value.elements])];
    const dia = todas();
    luzDoDia(1);
    const noite = todas(), perde = noite[0][0] / dia[0][0];
    expect(perde).toBeLessThan(0.6);
    for (const [k, m] of noite.entries()) m.forEach((n, i) => expect(n).toBeCloseTo(dia[k][i] * (i < 6 ? perde : 1), 6));
    luzDoDia();
    expect(todas()).toEqual(dia);
  });

  it('a lâmina e o fundo vivo usam a mesma conta, e só a da grade conhece a cor da poça', () => {
    const fixa = compilar(materialAguaRasa()).fragmentShader;
    expect(fixa).toContain(GLSL_CORES_DA_AGUA);
    const [antes, depois] = fixa.split('aguaAqui = aguaCores(vTintaAgua.xy);');
    expect(antes).toContain('#ifdef BEIRA_POCA\nuniform mat3 uAguaPoca;');
    expect(depois.split('#endif')[0]).toContain('#ifdef BEIRA_POCA\n    aguaAqui = aguaAqui * (1.0 - vTintaAgua.z) + uAguaPoca * vTintaAgua.z;');
  });

  it('a lâmina da poça troca a cor, o reflexo e o brilho pelos dela; a fixa, nunca', () => {
    configurarEstiloAgua(A);
    const u = luzAgua, texto = compilar(materialAguaRasa()).fragmentShader, conta = 'aguaAqui = aguaCores' + trecho(texto, 'aguaAqui = aguaCores', 'diffuseColor.rgb = mix(aguaAqui[0]').slice('aguaAqui = aguaCores'.length);
    const roda = (defines: string[], poca: number, turvo = 0): unknown => {
      const g = new Glsl(`${GLSL_CORES_DA_AGUA}varying vec3 vTintaAgua; varying float vTurvoAgua; mat3 aguaAqui; vec2 aguaEspelha; uniform float uAguaReflexo; uniform float uAguaBrilho; uniform mat3 uAguaPoca; uniform vec2 uAguaPocaEspelha;\nvoid roda() { ${conta} }`, defines).por({
        uAguaRasa: u.uAguaRasa.value.toArray(), uAguaFunda: u.uAguaFunda.value.toArray(), uAguaAbsorcao: u.uAguaAbsorcao.value.toArray(), uAguaLodo: u.uAguaLodo.value.elements, uAguaFolhas: u.uAguaFolhas.value.elements,
        uAguaPoca: u.uAguaPoca.value.elements, uAguaPocaEspelha: u.uAguaPocaEspelha.value.toArray(), uAguaReflexo: u.uAguaReflexo.value, uAguaBrilho: u.uAguaBrilho.value, vTintaAgua: [0, 0, poca], vTurvoAgua: turvo,
      });
      g.funcao('roda')();
      return [g.ler('aguaAqui'), g.ler('aguaEspelha')].flat(2);
    };
    const confere = (v: unknown, c: CoresDaAgua, espelha: number[]): void => [...colunas(c).flat(), ...espelha].forEach((n, i) => expect((v as number[])[i]).toBeCloseTo(n, 5));
    confere(roda(['BEIRA_POCA'], 1), A.poca, [A.poca.reflexo, A.poca.brilho]);
    confere(roda(['BEIRA_POCA'], 0), A, [A.reflexo, A.brilho]);
    confere(roda([], 1), A, [A.reflexo, A.brilho]);
    // A turva espelha um pouco mais; a poça de chuva, também no pântano, só o dela.
    confere(roda(['BEIRA_POCA'], 0, 1), A, [1.25 * A.reflexo, A.brilho]);
    confere(roda(['BEIRA_POCA'], 1, 1), A.poca, [A.poca.reflexo, A.poca.brilho]);
    expect(texto).toContain('clamp(fresnelRef * aguaEspelha.x * ');
    expect(texto).toContain('brilho * aguaEspelha.y * semEspuma');
  });

  it('a peça do fundo, vista pela água do lago dela, tem só a água que há por cima', () => {
    configurarEstiloAgua(A);
    const u = luzAgua, dono = new THREE.Group(), f = criarFundoVivo({}, criarNuvens(), { uBeiraCheia: { value: 0 }, uBeiraSecura: { value: 0 } }), [cx, cz] = LODO.map((v) => Math.floor(v / L));
    f.ligar(true);
    f.por(dono, fundoVivoDoChunk(cx, cz, 42)!, cx, cz);
    const { tinta: lida } = (dono.children[0] as THREE.Mesh).geometry.attributes, dela = fundoVivoDoChunk(cx, cz, 42)!.tinta;
    expect(lida.count).toBe(dela.length / 4);
    for (let i = 0; i < lida.count; i++) expect([lida.getX(i), lida.getY(i)]).toEqual([dela[4 * i] / 255, dela[4 * i + 1] / 255]);
    const { fragmentShader: texto, vertexShader } = compilar((dono.children[0] as THREE.Mesh).material as THREE.Material);
    expect(vertexShader).toContain('vFundoTinta = tinta;');
    const conta = trecho(texto, 'float fundoAltura = 0.0;', '// A marca do leito') + trecho(texto, 'if (fundoNaAgua) gl_FragColor.a =', 'fundoAltura;') + 'fundoAltura;';
    // A cena guarda 8 bits: o que passa de 1 se corta, e o resto cai no degrau mais perto.
    const naCena = (n: number): number => { const l = new THREE.Color(Math.min(1, n), 0, 0).convertLinearToSRGB(); l.r = Math.round(l.r * 255) / 255; return l.convertSRGBToLinear().r; };
    const PECA = [0.3, 0.26, 0.2], TONA = 0.06, ALTA = 0.34;
    let maior = 0;
    for (const [tinta, c] of [[[0, 0], A], [[1, 0], A.lodo], [[0, 1], A.folhas]] as const) for (const cheia of [0, 0.15]) for (let k = 0; k < 12; k++) {
      const xz = [3.7 * k, 9.1 - 2.9 * k], fundura = ALTA + TONA + cheia;
      const g = new Glsl(`${GLSL_CORES_DA_AGUA}${GLSL_ACIMA_DO_LEITO}uniform float uBeiraCheia; uniform float uAguaOlho; uniform vec3 uAguaCamPos; uniform vec3 uAguaCamDir; uniform vec3 uAguaAbsorcaoTurva; uniform vec3 uAguaTurva; uniform vec3 uAguaLuz; varying vec3 vFundo; varying vec3 vFundoMundo; varying vec2 vFundoTinta; uniform vec4 peca; vec4 gl_FragColor;\nvoid roda() { gl_FragColor = peca; bool fundoNaAgua = true; bool fundoBoia = false; ${conta} }`).por({
        uAguaRasa: u.uAguaRasa.value.toArray(), uAguaFunda: u.uAguaFunda.value.toArray(), uAguaAbsorcao: u.uAguaAbsorcao.value.toArray(), uAguaLodo: u.uAguaLodo.value.elements, uAguaFolhas: u.uAguaFolhas.value.elements,
        uAguaOlho: 0, uAguaCamPos: [0, 0, 0], uAguaCamDir: [0, -1, 0], uAguaAbsorcaoTurva: A.absorcaoTurva, uAguaTurva: [0, 0, 0], uAguaLuz: [1, 1, 1], uBeiraCheia: cheia, vFundo: [ALTA, TONA, 0], vFundoMundo: [xz[0], 0, xz[1]], vFundoTinta: tinta, peca: [...PECA, 1],
      });
      g.funcao('roda')();
      const saiu = g.ler('gl_FragColor') as number[], alfa = Math.round(saiu[3] * 255) / 255, aMais = g.funcao<number>('aguaAMais')(fundura, xz);
      maior = Math.max(maior, aMais);
      // O fundo vivo segue sendo leito para a refração, e a tona é o teto do alfa dele.
      expect(alfa).toBeLessThan(0.5);
      const corpo = g.funcao<number[]>('aguaCorpoAceso')(g.funcao<number[][]>('aguaCores')(tinta), fundura + aMais, [0, 0, 0], 0, [1, 1, 1]), acima = g.funcao<number>('aguaAcima')(alfa);
      expect(acima).toBeCloseTo(ALTA / fundura, 1);
      const visto = g.funcao<number[]>('aguaAcimaDoLeito')(saiu.slice(0, 3).map(naCena), acima, c.absorcao.map((n) => n * aMais), corpo);
      // A lâmina por cima, e o que ela devia deixar ver: a peça sob a água que há sobre ela, com a parte da fundura a mais que lhe cabe.
      PECA.forEach((n, e) => {
        const passa = (y: number): number => Math.exp(-c.absorcao[e] * y), toda = passa(fundura + aMais), sua = passa((TONA + cheia) * (1 + aMais / fundura));
        expect(visto[e] * toda + corpo[e] * (1 - toda)).toBeCloseTo(n * sua + corpo[e] * (1 - sua), 1.7);
      });
    }
    // Passou por uma mancha funda, onde a compensação inteira não caberia na cena.
    expect(maior).toBeGreaterThan(0.6);
  });

  it('a fundura a mais é do meio do lago: nada na beira, e quanto mais fundo, mais fundo se vê', () => {
    const aMais = new Glsl(GLSL_CORES_DA_AGUA).funcao<number>('aguaAMais'), vistas: number[] = [];
    for (let k = 0; k < 60; k++) {
      const xz = [7.3 * k - 200, 130 - 4.1 * k];
      expect(aMais(0.05, xz)).toBe(0);
      vistas.push(aMais(0.33, xz));
      let antes = 0;
      for (let p = 0; p < 2.5; p += 0.02) {
        const ve = p + aMais(p, xz);
        expect(ve, `${p} em ${xz}`).toBeGreaterThanOrEqual(antes);
        antes = ve;
      }
    }
    expect([Math.min(...vistas) < 0.4, Math.max(...vistas) > 0.75]).toEqual([true, true]);
  });

  it('o que não é chão nem peça do fundo perde a fundura a mais inteira; o leito e o chão que a cheia cobre, nada', () => {
    const acima = new Glsl(GLSL_ACIMA_DO_LEITO).funcao<number>('aguaAcima');
    // Como a cena os guarda, em 8 bits.
    const lido = (a: number): number => acima(Math.round(a * 255) / 255);
    expect(lido(1)).toBeCloseTo(1, 5);
    for (const a of [ALFA_LEITO, ALFA_CHAO]) expect(lido(a)).toBeLessThan(ACIMA_MINIMO);
    expect(acima(ALFA_LEITO + ALFA_DA_PECA)).toBeCloseTo(1, 5);
  });

  it('a turva e a poça de chuva ficam fora da fundura a mais, e a onda, a marola e a cáustica leem o mesmo número', () => {
    for (const [turvo, poca, sobra] of [[0, 0, 1], [1, 0, 0], [0, 1, 0], [0.5, 0, 0.5]] as const) {
      const texto = compilar(materialAguaRasa()).fragmentShader, conta = trecho(texto, 'aguaDeSempre = clamp(vTurvoAgua', '#ifdef BEIRA_POCA\n    diffuseColor.rgb = mix(aguaCorpo');
      const g = new Glsl(`${GLSL_CORES_DA_AGUA}varying float vTurvoAgua; varying vec3 vTintaAgua; varying float vProfAgua; varying vec2 vAguaXZ; float aguaDeSempre; float fundaAMais;\nvoid roda() { ${conta} }`, ['BEIRA_POCA'])
        .por({ vTurvoAgua: turvo, vTintaAgua: [0, 0, poca], vProfAgua: 0.33, vAguaXZ: [5, 7] });
      g.funcao('roda')();
      // Lidos antes da outra chamada, que zera os globais.
      const [deSempre, aMais] = [g.ler('aguaDeSempre'), g.ler('fundaAMais')], inteira = g.funcao<number>('aguaAMais')(0.33, [5, 7]);
      expect(deSempre).toBe(1 - sobra);
      expect(inteira).toBeGreaterThan(0.1);
      expect(aMais).toBeCloseTo(sobra * inteira, 5);
    }
  });
});

describe('onde cada cor vale', () => {
  it.each([['folhas', FOLHAS, 1], ['lodo', LODO, 0]] as const)('no lago de %s a lâmina traz a cor inteira até a linha d’água', (_, lugar, canal) => {
    const c = chunk(lugar), m = margemETetoDoCampo(c)!, viva = vivaDoCampo(c, m.margem, m.conta)!, geo = geometriaDaLamina(laminaDoCampo(c)!, m.margem, viva, m.teto);
    const pos = geo.getAttribute('position'), tinta = geo.getAttribute('tintaAgua');
    let molhados = 0, secos = 0, naLinha = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), { agua, borda } = aguaComBordaEm(x, z, 42), t = canal ? tinta.getY(i) : tinta.getX(i);
      if (agua) {
        molhados++;
        const f = fundosEm(x, z, agua, 42);
        expect(t).toBeCloseTo(canal ? f.folhas : f.lodo, 1);
        if (borda < 0.3 && f.areia === 0 && t > 0.9) naLinha++;
      } else if (t > 0.5) secos++;
    }
    // O vértice seco do anel também a tem: sem isso a cor clara entrava em cunhas pela beira.
    expect([molhados > 200, naLinha > 0, secos > 0]).toEqual([true, true, true]);
  });

  it('o anel seco leva a média dos vizinhos molhados, e os dois lados da divisa do chunk concordam', () => {
    let aneis = 0, naDivisa = 0;
    const [x0, z0] = FOLHAS.map((v) => Math.floor(v / L)), lidos = new Map<string, number[]>();
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const c = gerarChunkRelevo(x0 + dx, z0 + dz, 42), m = margemETetoDoCampo(c), viva = m && vivaDoCampo(c, m.margem, m.conta), r = c.campo.resolucao, lado = c.campo.largura * r + 1;
      if (!viva) continue;
      for (let i = 0; i < viva.length / CANAIS_VIVA; i++) {
        const x = c.cx * L + (i % lado) / r, z = c.cz * L + Math.floor(i / lado) / r, f = [...viva.subarray(i * CANAIS_VIVA + CANAL_DO_FUNDO, (i + 1) * CANAIS_VIVA)], chave = `${x},${z}`;
        if (f.some((n) => n > 0) && !aguaFixaEm(x, z, 42)) aneis++;
        const outro = lidos.get(chave);
        // A margem de um chunk pode não contar o vértice da quina do outro: só vale o que os dois contaram.
        if (outro && f.some((n) => n > 0) && outro.some((n) => n > 0)) { naDivisa++; f.forEach((n, e) => expect(n, chave).toBeCloseTo(outro[e], 5)); }
        lidos.set(chave, f);
      }
    }
    expect([aneis > 50, naDivisa > 20]).toEqual([true, true]);
  });

  it('a peça do fundo leva a tinta da água do lugar dela', () => {
    for (const [lugar, canal] of [[FOLHAS, 1], [LODO, 0], [[936, -559], 2]] as const) {
      const f = fundoVivoDoChunk(Math.floor(lugar[0] / L), Math.floor(lugar[1] / L), 42)!;
      const media = [0, 1].map((e) => f.tinta.reduce((s, n, i) => s + (i % 4 === e ? n : 0), 0) / (f.tinta.length / 4) / 255);
      expect([f.tinta.length / 4, f.tinta.some((n, i) => i % 4 > 1 && n > 0)]).toEqual([f.fundo.length / 3, false]);
      [0, 1].forEach((e) => (e === canal ? expect(media[e]).toBeGreaterThan(0.8) : expect(media[e]).toBeLessThan(0.2)));
    }
  });

  it('o leito do chão lê folhas, plantas, pedra e areia, nesta ordem, e o lodo vem na várzea', () => {
    for (const [lugar, de] of [[FOLHAS, 'folhas'], [[936, -559], 'plantas'], [[-685, 183], 'pedra']] as const) {
      const c = chunk(lugar), geo = geometriaTerrenoRelevo(c), a = geo.getAttribute('fundoLago'), p = geo.getAttribute('position');
      let vistos = 0;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), { agua, borda } = aguaComBordaEm(x, z, 42);
        if (!agua || borda < 0.6) continue;
        const f = fundosEm(x, z, agua, 42);
        [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)].forEach((n, e) => expect(n).toBeCloseTo([f.folhas, f.plantas, f.pedra, f.areia][e], 1));
        if (f[de] > 0.9) vistos++;
      }
      expect(vistos, de).toBeGreaterThan(20);
    }
  });
});

describe('a água da grade', () => {
  it('a água solta leva a cor das células de rio mais perto, que se perde com a distância', () => {
    let lidas = 0;
    const campo = campoDaCorDoRio((x, z) => x === 2 && (z === 0 || z === 5), 20, 20, (_, z) => (lidas++, z ? [0, 1] : [1, 0]));
    expect(campo.em(2.5, 0.5)).toEqual({ tinta: [1, 0], peso: 1 });
    expect(lidas).toBe(1);
    expect(campo.em(2.5, 1.5)).toEqual({ tinta: [1, 0], peso: 1 });
    expect(campo.em(2.5, 5.5)).toEqual({ tinta: [0, 1], peso: 1 });
    // A 2 u de uma e a 3 u da outra, a segunda já entra um pouco.
    expect(campo.em(2.5, 2.5).tinta[0]).toBeCloseTo(0.9, 6);
    // No meio do caminho, metade de cada; e nenhum salto entre as duas.
    expect(campo.em(2.5, 3).tinta.map((n) => n.toFixed(6))).toEqual(['0.500000', '0.500000']);
    for (let z = 0.5; z < 5.5; z += 0.1) expect(Math.abs(campo.em(2.5, z).tinta[0] - campo.em(2.5, z + 0.1).tinta[0])).toBeLessThan(0.11);
    expect(campo.em(5.5, 5.5).peso).toBeCloseTo(0.5, 6);
    expect(campo.em(2.5 + 0.5 + COR_DO_RIO_NA_TERRA[1] + 1, 5.5)).toEqual({ tinta: [0, 0], peso: 0 });
    // A célula do lado de lá da borda da grade não conta, e cada cor se lê uma vez só.
    expect(campo.em(19.9, 4.5).peso).toBe(0);
    expect(lidas).toBe(2);
  });

  const [ox, oz] = FOLHAS.map((v) => (Math.floor(v / L) - 2) * L), mapa = gerarJanela(ox, oz, 42);
  /** A tinta (lodo, folhas, poça) dos vértices molhados, com a distância à margem do rio ou do lago. */
  const molhados = (agua: ReturnType<typeof campoAguaDaJanela>) => {
    const g = geometriaPocas(agua, mapa), pos = g.getAttribute('position'), t = g.getAttribute('tintaAgua'), prof = g.getAttribute('profAgua');
    return Array.from({ length: pos.count }, (_, i) => ({ x: pos.getX(i), z: pos.getZ(i), lodo: t.getX(i), folhas: t.getY(i), poca: t.getZ(i), prof: prof.getX(i) }))
      .filter((v) => v.prof > 0.01).map((v) => ({ ...v, borda: aguaComBordaEm(v.x, v.z, 42).borda }));
  };

  it('a poça da chuva, longe do lago, tem a cor dela', () => {
    const agua = campoAguaDaJanela(mapa, aguaJson);
    let i = 0;
    for (; agua.rios.has(i) || aguaComBordaEm(ox + (i % agua.largura), oz + Math.floor(i / agua.largura), 42).borda > -6; i++);
    agua.agua[i] = 0.2;
    const vs = molhados(agua).filter((v) => v.borda < -3);
    expect(vs.length).toBeGreaterThan(3);
    for (const v of vs) expect([v.lodo, v.folhas, v.poca]).toEqual([0, 0, 1]);
  });

  it('sem cheia, a poça encostada no lago toma a cor dele em cima da água dele', () => {
    const agua = campoAguaDaJanela(mapa, aguaJson), centro = (i: number): [number, number] => [ox + (i % agua.largura) + 0.5, oz + Math.floor(i / agua.largura) + 0.5];
    const i = Array.from(agua.rios.keys()).map((r) => r + 1).find((n) => { const [x, z] = centro(n), b = aguaComBordaEm(x, z, 42).borda; return !agua.rios.has(n) && Math.hypot(x - FOLHAS[0], z - FOLHAS[1]) < 24 && b > -1 && b < -0.1; })!;
    agua.agua[i] = 0.2;
    const [x, z] = centro(i), vs = molhados(agua).filter((v) => Math.hypot(v.x - x, v.z - z) < 1.5 && v.borda > 0);
    expect(vs.length).toBeGreaterThan(0);
    for (const v of vs) expect(v.poca).toBe(0);
  });

  it('a cheia tem a cor do lago de onde transborda, sem nada da poça', () => {
    const agua = campoAguaDaJanela(mapa, aguaJson);
    agua.aplicarCheia(0.11);
    for (let k = 0; k < 120; k++) agua.passo(1 / 30);
    const perto = molhados(agua).filter((v) => Math.hypot(v.x - FOLHAS[0], v.z - FOLHAS[1]) < 24), naTerra = perto.filter((v) => v.borda < -0.2 && v.borda > -0.9);
    expect(naTerra.length).toBeGreaterThan(20);
    expect(perto.filter((v) => v.borda > 0).every((v) => v.poca === 0)).toBe(true);
    // A maior parte da faixa alagada é do lago; o resto é a foz, de água clara.
    expect(naTerra.filter((v) => v.folhas > 0.8 && v.poca < 0.05).length).toBeGreaterThan(0.5 * naTerra.length);
  });

  it('a chuva na cratera longe da água tem a cor da poça; a cratera na beira do lago, a dele, sem emenda', () => {
    const craterar = (x: number, z: number) => {
      const [jx, jz] = [x, z].map((v) => (Math.floor(v / L) - 2) * L), m = gerarJanela(jx, jz, 42), agua = campoAguaDaJanela(m, aguaJson), selo = { x, z, ...SELO_RELEVO.cratera };
      aplicarEdicoes(m.relevo!, [selo]);
      aguaSobreSelo(agua, m, selo);
      agua.agua.forEach((_, i) => { if (!agua.rios.has(i) && Math.hypot(jx + (i % agua.largura) + 0.5 - x, jz + Math.floor(i / agua.largura) + 0.5 - z) < 3) agua.agua[i] = Math.max(agua.agua[i], 0.15); });
      const g = geometriaPocas(agua, m), p = g.getAttribute('position'), t = g.getAttribute('tintaAgua'), prof = g.getAttribute('profAgua'), idx = g.index!;
      const vs = Array.from({ length: p.count }, (_, i) => ({ d: Math.hypot(p.getX(i) - x, p.getZ(i) - z), borda: aguaComBordaEm(p.getX(i), p.getZ(i), 42).borda, prof: prof.getX(i), lodo: t.getX(i), poca: t.getZ(i) }));
      let salto = 0;
      for (let q = 0; q < idx.count; q += 3) for (let e = 0; e < 3; e++) {
        const [u, v] = [vs[idx.getX(q + e)], vs[idx.getX(q + (e + 1) % 3)]];
        if (Math.min(u.prof, v.prof) > 0.03 && Math.max(u.d, v.d) < 4) salto = Math.max(salto, Math.abs(u.poca - v.poca));
      }
      return { vs: vs.filter((v) => v.d < 1.5 && v.prof > 0.02), salto };
    };
    // Um chão seco da mesma janela do lago de lodo, a mais de 9 u de toda água.
    let longe: [number, number] | null = null;
    for (let z = 105; z < 165 && !longe; z++) for (let x = 361; x < 420 && !longe; x++) if (aguaComBordaEm(x, z, 42).borda < -9) longe = [x, z];
    const seca = craterar(...longe!), beira = craterar(384, 138);
    expect(seca.vs.length).toBeGreaterThan(8);
    for (const v of seca.vs) expect(v.poca).toBeCloseTo(1, 3);
    // Na terra que a cratera abriu, a mais de um passo da água do lago.
    const naTerra = beira.vs.filter((v) => v.borda < -0.6);
    expect(naTerra.length).toBeGreaterThan(4);
    for (const v of naTerra) expect([v.poca < 0.4, v.lodo > 0.9]).toEqual([true, true]);
    expect(beira.salto).toBeLessThan(0.4);
  });

  it.each([[42, 384, 130], [7, -706, -713], [2024, -590, -722]])('semente %i, em (%i, %i): na cheia a cor passa do lago à terra e à poça sem emenda', (s, x, z) => {
    const [jx, jz] = [x, z].map((v) => (Math.floor(v / L) - 2) * L), m = gerarJanela(jx, jz, s), agua = campoAguaDaJanela(m, aguaJson);
    agua.aplicarCheia(0.11);
    for (let k = 0; k < 120; k++) agua.passo(1 / 30);
    const g = geometriaPocas(agua, m), t = g.getAttribute('tintaAgua'), prof = g.getAttribute('profAgua'), turvo = g.getAttribute('turvoAgua'), pos = g.getAttribute('position'), idx = g.index!;
    const cor = (i: number): number[] => { const p = t.getZ(i), claro = 1 - turvo.getX(i); return [t.getX(i) * (1 - p) * claro, t.getY(i) * (1 - p) * claro, p * claro]; };
    let arestas = 0, saltos = 0;
    for (let q = 0; q < idx.count; q += 3) for (let e = 0; e < 3; e++) {
      const a = idx.getX(q + e), b = idx.getX(q + (e + 1) % 3);
      // Entre dois pontos da água fixa a cor é a do próprio lago.
      if (!(prof.getX(a) > 0.03 && prof.getX(b) > 0.03) || [a, b].every((i) => aguaFixaEm(pos.getX(i), pos.getZ(i), s))) continue;
      arestas++;
      const [ca, cb] = [cor(a), cor(b)];
      if (Math.max(...ca.map((n, k) => Math.abs(n - cb[k]))) > 0.5) saltos++;
    }
    if (process.env.CONTAGEM) console.log('EMENDAS', s, arestas, saltos);
    expect(arestas).toBeGreaterThan(1000);
    expect(saltos).toBeLessThan(0.004 * arestas);
  });
});
