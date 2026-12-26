import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { RespingosChuvaView, type QuadroRespingosChuva } from '../src/agua_respingos_chuva_view';
import { ORCAMENTO } from '../src/sim/ritmo_quadros';
import {
  CampoDaLamina, GOTAS_POR_PINGO, LADO_LADRILHO, MARGEM_RESPINGO, MAX_GOTAS_LADRILHO, MAX_LADRILHOS, SEM_AGUA, VERTICES_POR_PEDACO,
  gotasNoLadrilho, lugarDoPingo, saltoNaMargem, sorteioDoLadrilho, type MalhaDaLamina,
} from '../src/sim/agua_respingos_chuva';
import { CHUVA_SEM_PINGO } from '../src/sim/chuva_agua';
import { Rng } from '../src/sim/rng';
import { aguaComBordaEm, aguaFixaEm } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { geometriaAguaInterior } from '../src/terreno_relevo_view';

/** Uma lâmina quadrada de 0,5 em 0,5 u: água até `raio` do centro, na altura `y`. */
function laminaRedonda(cx: number, cz: number, raio: number, y: number, meia = 8, alfa = 1): MalhaDaLamina {
  const posicao: number[] = [], margem: number[] = [], cor: number[] = [];
  for (let z = -meia; z <= meia; z += 0.5) for (let x = -meia; x <= meia; x += 0.5) {
    posicao.push(cx + x, y, cz + z);
    margem.push(Math.max(-2, Math.min(2, raio - Math.hypot(x, z))));
    cor.push(0, 0, 0, alfa);
  }
  return { posicao, margem, cor };
}

/** Faz a obra toda; devolve em quantos pedaços. */
function copiar(campo: CampoDaLamina, fixas: MalhaDaLamina[] | null, grade: MalhaDaLamina | null = null, origem: readonly [number, number] = campo.origem): number {
  let n = 1;
  for (const o = campo.obra(origem, fixas, grade); !o.next().done;) n++;
  return n;
}

describe('respingos da chuva: quantos', () => {
  it('sem pingo no ar, nenhum; e a quantidade cresce com a chuva, da garoa à tempestade', () => {
    for (const c of [0, -1, Number.NaN, 0.05, CHUVA_SEM_PINGO]) expect(gotasNoLadrilho(c)).toBe(0);
    let antes = 0;
    for (const c of [0.12, 0.2, 0.4, 0.55, 0.8, 0.95]) {
      const n = gotasNoLadrilho(c);
      expect(n, `chuva ${c}`).toBeGreaterThan(antes);
      expect(n % GOTAS_POR_PINGO).toBe(0);
      antes = n;
    }
    expect(gotasNoLadrilho(0.95)).toBeGreaterThan(5 * gotasNoLadrilho(0.2));
    expect(gotasNoLadrilho(0.95, 0.5)).toBeLessThan(0.6 * gotasNoLadrilho(0.95));
    expect(gotasNoLadrilho(0.95, 0)).toBe(0);
    expect(gotasNoLadrilho(CHUVA_SEM_PINGO + 1e-4, 0.01), 'o primeiro pingo no ar já respinga').toBe(GOTAS_POR_PINGO);
    expect(gotasNoLadrilho(9)).toBe(MAX_GOTAS_LADRILHO);
  });
});

describe('respingos da chuva: onde', () => {
  it('cada pingo cai dentro do ladrilho dele, por todo ele, e vizinhos não repetem o desenho', () => {
    for (const semente of [1, 7, 42]) {
      const rng = new Rng(semente);
      for (let k = 0; k < 20; k++) {
        const x = LADO_LADRILHO * rng.int(-400, 400), z = LADO_LADRILHO * rng.int(-400, 400), base = rng.next();
        const s = sorteioDoLadrilho(x, z);
        for (const v of s) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
        expect(sorteioDoLadrilho(x + LADO_LADRILHO, z)).not.toEqual(s);
        expect(sorteioDoLadrilho(x, z + LADO_LADRILHO)).not.toEqual(s);
        for (const eixo of [0, 1] as const) {
          const quartos = [0, 0, 0, 0], canto = [x, z][eixo];
          for (let q = 0; q < 400; q++) quartos[Math.floor((lugarDoPingo(base, s[eixo], q, eixo, canto) - canto) / LADO_LADRILHO * 4)]++;
          expect(quartos).toHaveLength(4);
          for (const n of quartos) expect(n).toBeGreaterThan(90);
        }
      }
    }
  });

  it('só dentro da água e na altura dela, seja onde for o lago; e os ladrilhos cobrem essa água toda', () => {
    for (const semente of [3, 11, 42, 99]) {
      const rng = new Rng(semente);
      const origem = [16 * rng.int(-40, 40), 16 * rng.int(-40, 40)] as const;
      const cx = origem[0] + rng.int(20, 60), cz = origem[1] + rng.int(20, 60), y = rng.range(-3, 30), raio = rng.range(2, 6);
      const campo = new CampoDaLamina(80, 80, 2);
      copiar(campo, [laminaRedonda(cx, cz, raio, y)], null, origem);
      const noLadrilho = (x: number, z: number) => campo.ladrilhos.find((l) => x >= l.x && x < l.x + LADO_LADRILHO && z >= l.z && z < l.z + LADO_LADRILHO);
      let dentro = 0;
      for (let k = 0; k < 2000; k++) {
        const x = cx + rng.range(-9, 9), z = cz + rng.range(-9, 9), d = raio - Math.hypot(x - cx, z - cz);
        const [alt, margem] = campo.em(x, z);
        if (saltoNaMargem(margem) > 0) {
          dentro++;
          expect(d, 'a gota nasce na água').toBeGreaterThan(0);
          expect(alt).toBeCloseTo(y, 4);
          expect(noLadrilho(x, z)?.baixo).toBeCloseTo(y, 4);
          expect(noLadrilho(x, z)?.alto).toBeCloseTo(y, 4);
        } else expect(d, 'a água do meio tem respingo').toBeLessThan(MARGEM_RESPINGO[0] + 0.1);
      }
      expect(dentro).toBeGreaterThan(100);
      expect(campo.ladrilhos.length, 'terra não entra na lista').toBeLessThanOrEqual((Math.ceil(2 * raio / LADO_LADRILHO) + 1) ** 2);
      expect(campo.em(origem[0] - 1, origem[1] + 5)).toEqual([0, SEM_AGUA]);
      expect(campo.em(origem[0] + 81, origem[1] + 5)).toEqual([0, SEM_AGUA]);
    }
  });

  it('a cheia sobe e cobre a terra: os respingos vão com ela, e voltam quando ela baixa', () => {
    const campo = new CampoDaLamina(80, 80, 2), noRio = [40, 40] as const, naTerra = [45, 40] as const;
    copiar(campo, [laminaRedonda(40, 40, 3, 1)]);
    expect(campo.em(...noRio)[0]).toBeCloseTo(1);
    expect(saltoNaMargem(campo.em(...naTerra)[1])).toBe(0);
    for (const sobe of [0.05, 0.1, 0.15]) {
      copiar(campo, null, laminaRedonda(40, 40, 3 + sobe * 40, 1 + sobe));
      expect(campo.em(...noRio)[0]).toBeCloseTo(1 + sobe);
    }
    expect(saltoNaMargem(campo.em(...naTerra)[1])).toBe(1);
    copiar(campo, null);
    expect(campo.em(...noRio)[0]).toBeCloseTo(1);
    expect(saltoNaMargem(campo.em(...naTerra)[1])).toBe(0);
  });

  it('enquanto a malha da cheia ainda não cobre o rio (alfa baixo), o rio não perde os respingos', () => {
    const campo = new CampoDaLamina(80, 80, 2), rio = laminaRedonda(40, 40, 3, 1);
    copiar(campo, [rio]);
    const antes = campo.dados.slice();
    copiar(campo, null, laminaRedonda(40, 40, 3, 5, 8, 0.4));
    expect(campo.dados).toEqual(antes);
    copiar(campo, null, laminaRedonda(40, 40, 3, 5, 8, 0.5));
    expect(campo.em(40, 40)[0]).toBeCloseTo(5);
    copiar(campo, [{ ...rio, cor: rio.cor.length ? Array.from(rio.cor, () => 0.2) : [] }]);
    expect(campo.em(40, 40)[1]).toBe(SEM_AGUA);
    expect(campo.ladrilhos).toEqual([]);
  });

  it('a obra repartida dá o mesmo que a inteira, e nenhum pedaço passa do limite', () => {
    // A última é molhada até os cantos: o primeiro e o último vértice contam.
    const malhas = [laminaRedonda(20, 20, 5, 1), laminaRedonda(40, 40, 30, 2, 39), laminaRedonda(60, 60, 9, 3, 10), laminaRedonda(74, 6, 20, 4, 5)];
    const vertices = malhas.reduce((n, m) => n + m.margem.length, 0), campo = new CampoDaLamina(80, 80, 2);
    expect(copiar(campo, malhas)).toBeGreaterThanOrEqual(Math.ceil(vertices / VERTICES_POR_PEDACO));
    for (const [x, z, y] of [[20, 20, 2], [40, 40, 2], [60, 60, 3], [69, 1, 4], [79, 11, 4]]) expect(campo.em(x, z)[0], `${x}, ${z}`).toBeCloseTo(y);
    for (const m of malhas) for (let v = 0; v < m.margem.length; v++) {
      if (m.margem[v] > 0) expect(campo.em(m.posicao[v * 3], m.posicao[v * 3 + 2])[1]).toBeGreaterThanOrEqual(m.margem[v] - 1e-5);
    }
  });
});

/** Os 5×5 chunks de uma janela com rio ou lago no miolo, montados como na cena. */
function janelaComAgua(semente: number): { origem: [number, number]; chunks: THREE.Group } {
  for (let n = 0; n < 400; n++) {
    const cx = (n % 20) * 3 - 30, cz = Math.floor(n / 20) * 3 - 30;
    if (!aguaFixaEm(cx * 16 + 8, cz * 16 + 8, semente)) continue;
    const chunks = new THREE.Group();
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const chunk = new THREE.Group(), geo = geometriaAguaInterior(gerarChunkRelevo(cx + dx, cz + dz, semente));
      if (geo) {
        const m = new THREE.Mesh(geo);
        m.name = 'lago_rio';
        chunk.add(m);
      }
      chunks.add(chunk);
    }
    return { origem: [(cx - 2) * 16, (cz - 2) * 16], chunks };
  }
  throw new Error(`sem água na semente ${semente}`);
}

function malhaDaLamina(l: MalhaDaLamina): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(l.posicao), 3));
  geo.setAttribute('margemAgua', new THREE.Float32BufferAttribute(Array.from(l.margem), 1));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from(l.cor), 4));
  const malha = new THREE.Mesh(geo);
  malha.name = 'lago_rio';
  return malha;
}

/** Uma janela de 80 u só com estas lâminas, uma por chunk. */
function janelaDe(origem: [number, number], ...laminas: MalhaDaLamina[]): { origem: [number, number]; chunks: THREE.Group } {
  const chunks = new THREE.Group();
  for (const l of laminas) chunks.add(new THREE.Group().add(malhaDaLamina(l)));
  return { origem, chunks };
}

/** A câmera olhando `foco` do sul, 45° para baixo, com `meia` u de meia-altura. */
function cameraEm(foco: THREE.Vector3, meia = 9.4, giro = 0): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-meia * 0.46, meia * 0.46, meia, -meia, 0.1, 200);
  camera.position.set(foco.x + 40 * Math.sin(giro), foco.y + 40, foco.z + 40 * Math.cos(giro));
  camera.lookAt(foco);
  return camera;
}

type Janela = ReturnType<typeof janelaDe>;
function quadro(j: Janela, muda: Partial<QuadroRespingosChuva> = {}): QuadroRespingosChuva {
  const foco = muda.foco ?? new THREE.Vector3(j.origem[0] + 40, 0, j.origem[1] + 40);
  return {
    chuva: 0.95, tempo: 1, janela: { origem: j.origem, largura: 80, altura: 80 }, camera: cameraEm(foco), foco,
    chunks: j.chunks, grade: null, escala: 1, alturaPixels: 1560, luz: new THREE.Color(1, 1, 1), ...muda,
  };
}

const respingos = (cena: THREE.Object3D) => cena.getObjectByName('particulas_respingos_chuva') as THREE.Points<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
type Pontos = ReturnType<typeof respingos>;
const versaoDaTextura = (p: Pontos): number => (p.material.uniforms.tLamina.value as THREE.Texture | null)?.version ?? 0;
const buffer = (p: Pontos) => p.geometry.getAttribute('ladrilho') as THREE.InstancedBufferAttribute;
/** `x,z → sorteio` dos ladrilhos no buffer. */
const ladrilhos = (p: Pontos): Map<string, string> => new Map(Array.from({ length: p.geometry.instanceCount }, (_, i) => {
  const a = Array.from(buffer(p).array.slice(i * 4, i * 4 + 4));
  return [`${a[0]},${a[1]}`, `${a[2]},${a[3]}`];
}));

/** Corre quadros até a cópia da água acabar (e a troca ser notada). */
function assentar(view: RespingosChuvaView, q: QuadroRespingosChuva, quadros = 80): void {
  for (let k = 0; k < quadros; k++) view.atualizar({ ...q, tempo: q.tempo + k / 60 });
}
function novaView(j: Janela, muda: Partial<QuadroRespingosChuva> = {}) {
  const cena = new THREE.Scene(), view = new RespingosChuvaView(cena);
  assentar(view, quadro(j, muda));
  return { view, p: respingos(cena) };
}
const lagoCheio = (y: number, origem: [number, number] = [0, 0]): Janela => janelaDe(origem, laminaRedonda(origem[0] + 40, origem[1] + 40, 60, y, 40));

describe('respingos da chuva: na cena', () => {
  it('nos rios e lagos do mapa, em várias sementes, nascem dentro do contorno e no nível da lâmina', () => {
    for (const semente of [42, 7, 20261130]) {
      const j = janelaComAgua(semente), { p } = novaView(j);
      const { image } = p.material.uniforms.tLamina.value as THREE.DataTexture;
      const campo = new CampoDaLamina(80, 80, 2);
      campo.origem = j.origem;
      campo.dados.set(image.data as Float32Array);
      expect(p.material.uniforms.uCaixa.value.toArray()).toEqual([...j.origem, 2, 0]);
      const rng = new Rng(semente);
      let nascem = 0;
      for (let k = 0; k < 4000; k++) {
        const x = j.origem[0] + rng.range(0, 80), z = j.origem[1] + rng.range(0, 80), [y, margem] = campo.em(x, z);
        if (saltoNaMargem(margem) === 0) continue;
        nascem++;
        const { agua, borda } = aguaComBordaEm(x, z, semente);
        expect(borda, `semente ${semente}: ${x}, ${z}`).toBeGreaterThan(-0.1);
        if (agua) expect(Math.abs(y - agua.nivel)).toBeLessThan(0.15);
      }
      expect(nascem, `semente ${semente}`).toBeGreaterThan(50);
    }
  }, 60_000);

  it('andar e girar a câmera não troca nenhum pingo do lugar: o ladrilho que segue à vista é o mesmo', () => {
    for (const origem of [[0, 0], [-640, 1280]] as [number, number][]) {
      const j = lagoCheio(0, origem), { view, p } = novaView(j), pingo = p.geometry.getAttribute('pingo') as THREE.BufferAttribute;
      let antes = ladrilhos(p), ficaram = 0;
      expect(antes.size).toBeGreaterThan(20);
      for (let k = 1; k <= 40; k++) {
        const foco = new THREE.Vector3(origem[0] + 40 + k * 0.4, 0, origem[1] + 40 - k * 0.2);
        view.atualizar(quadro(j, { tempo: 3 + k / 60, foco, camera: cameraEm(foco, 9.4, k * 0.1) }));
        const agora = ladrilhos(p);
        for (const [canto, sorte] of agora) {
          if (!antes.has(canto)) continue;
          ficaram++;
          expect(antes.get(canto)).toBe(sorte);
        }
        antes = agora;
      }
      expect(ficaram).toBeGreaterThan(400);
      expect(pingo.version, 'as posições nunca sobem').toBe(0);
    }
  });

  it('a água à vista tem todos os ladrilhos dela, na altura do foco, bem abaixo ou acima; o resto fica fora', () => {
    for (const y of [0, -12, -25, 9]) for (const giro of [0, 0.7, 2.4]) {
      const j = lagoCheio(y), camera = cameraEm(new THREE.Vector3(40, 0, 40), 6, giro), { p } = novaView(j, { camera });
      const tem = ladrilhos(p), olha = camera.getWorldDirection(new THREE.Vector3());
      const perto = new THREE.Vector3();
      let achados = 0;
      // A gota à vista pode estar no alto do salto e ter nascido até 0,3 u ao lado.
      for (let u = -1; u <= 1; u += 0.05) for (let v = -1; v <= 1; v += 0.05) for (const alto of [0, 0.24]) for (const [dx, dz] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) {
        perto.set(u, v, -1).unproject(camera);
        perto.addScaledVector(olha, (y + alto - perto.y) / olha.y);
        const canto = [perto.x + dx, perto.z + dz].map((c) => Math.floor(c / LADO_LADRILHO) * LADO_LADRILHO);
        if (canto.some((c) => c < 0 || c >= 80)) continue;
        achados++;
        if (!tem.has(canto.join())) throw new Error(`y ${y}, giro ${giro}: falta ${canto}`);
      }
      expect(achados).toBeGreaterThan(60);
      expect(tem.size, 'só o que a câmera vê').toBeLessThan(40);
    }
  });

  it('com água demais à vista, valem os ladrilhos mais perto do foco', () => {
    const j = lagoCheio(0), foco = new THREE.Vector3(30, 0, 44), { p } = novaView(j, { foco, camera: cameraEm(foco, 150) });
    const longe = (c: string): number => { const [x, z] = c.split(',').map(Number); return Math.hypot(x + 2 - foco.x, z + 2 - foco.z); };
    const tem = ladrilhos(p);
    expect(tem.size).toBe(MAX_LADRILHOS);
    const pior = Math.max(...[...tem.keys()].map(longe));
    for (let x = 0; x < 80; x += LADO_LADRILHO) for (let z = 0; z < 80; z += LADO_LADRILHO) {
      if (longe(`${x},${z}`) < pior - 1e-6) expect(tem.has(`${x},${z}`)).toBe(true);
    }
  });

  it('sem chuva não se desenha nem copia a água; sem água à vista, nada se desenha', () => {
    const cena = new THREE.Scene(), view = new RespingosChuvaView(cena), j = lagoCheio(0), p = respingos(cena);
    for (const chuva of [0, 0.05]) {
      assentar(view, quadro(j, { chuva }));
      expect(p.visible).toBe(false);
      expect(versaoDaTextura(p)).toBe(0);
    }
    assentar(view, quadro(j));
    expect(p.visible).toBe(true);
    view.atualizar(null);
    expect(p.visible).toBe(false);
    view.atualizar(quadro(j, { escala: 0 }));
    expect(p.visible).toBe(false);
    expect(novaView(janelaDe([0, 0], laminaRedonda(10, 10, 4, 0))).p.visible, 'a água está fora da tela').toBe(false);
  });

  it('a chuva que volta não usa a água velha: o lago que secou não respinga nem num quadro', () => {
    for (const quadrosAntes of [80, 4]) {
      const cena = new THREE.Scene(), view = new RespingosChuvaView(cena), p = respingos(cena), j = lagoCheio(0);
      assentar(view, quadro(j), quadrosAntes);
      view.atualizar(quadro(j, { tempo: 3, chuva: 0 }));
      const seco = janelaDe([0, 0]);
      for (let k = 0; k < 80; k++) {
        view.atualizar(quadro(seco, { tempo: 4 + k / 60 }));
        expect(p.visible, `quadro ${k}`).toBe(false);
      }
      assentar(view, quadro(j, { tempo: 6 }));
      expect(p.visible).toBe(true);
    }
  });

  it('a chuva para e volta com a mesma água: os respingos voltam', () => {
    const j = lagoCheio(0), { view, p } = novaView(j);
    for (let volta = 1; volta <= 3; volta++) {
      view.atualizar(quadro(j, { tempo: 3 * volta, chuva: 0 }));
      expect(p.visible).toBe(false);
      assentar(view, quadro(j, { tempo: 3 * volta + 0.1 }), 60);
      expect(p.visible, `volta ${volta}`).toBe(true);
    }
  });

  it('DS45: em 30 quadros a cópia da água leva metade deles', () => {
    const quadros = (vezes: number): number => {
      const cena = new THREE.Scene(), view = new RespingosChuvaView(cena), p = respingos(cena), j = lagoCheio(0);
      ORCAMENTO.vezes = vezes;
      let n = 0;
      for (; !p.visible && n < 200; n++) view.atualizar(quadro(j));
      ORCAMENTO.vezes = 1;
      return n;
    };
    const um = quadros(1);
    expect(um).toBeGreaterThan(6);
    expect(quadros(2)).toBeLessThanOrEqual(Math.ceil(um / 2) + 1);
  });

  it('a cheia que troca de malha a cada quadro sobe a textura até duas vezes por segundo', () => {
    const j = lagoCheio(0), { view, p } = novaView(j), v = versaoDaTextura(p);
    for (let k = 0; k < 240; k++) view.atualizar(quadro(j, { tempo: 3 + k / 60, grade: malhaDaLamina(laminaRedonda(40, 40, 5, 1 + k / 1000)) }));
    expect(versaoDaTextura(p) - v).toBeGreaterThanOrEqual(5);
    expect(versaoDaTextura(p) - v).toBeLessThanOrEqual(8);
  });

  it('a chuva e o perfil mudam a quantidade; parado, nada sobe à placa', () => {
    const j = lagoCheio(0), { view, p } = novaView(j), v0 = versaoDaTextura(p), l0 = buffer(p).version;
    for (const [chuva, escala] of [[0.95, 1], [0.2, 1], [0.95, 0.5]]) {
      view.atualizar(quadro(j, { tempo: 3, chuva, escala }));
      expect(p.geometry.drawRange).toEqual({ start: 0, count: gotasNoLadrilho(chuva, escala) });
    }
    assentar(view, quadro(j, { tempo: 3, alturaPixels: 900, luz: new THREE.Color(0.2, 0.3, 0.4) }));
    expect(versaoDaTextura(p), 'nada trocou').toBe(v0);
    expect(buffer(p).version).toBe(l0);
    const foco = new THREE.Vector3(40.01, 0, 40);
    view.atualizar(quadro(j, { tempo: 3, foco }));
    expect(buffer(p).version, 'a câmera andou sem trocar de ladrilho').toBe(l0);
    const u = p.material.uniforms;
    view.atualizar(quadro(j, { tempo: 3 + 79 / 60, alturaPixels: 900, luz: new THREE.Color(0.2, 0.3, 0.4) }));
    expect([u.uTempo.value, u.uAltura.value, u.uLuz.value.g]).toEqual([3 + 79 / 60, 900, 0.3]);
  });

  it('a cópia acompanha a água: a cheia que aparece e some, o chunk refeito, o escondido e a janela nova', () => {
    const j = janelaDe([0, 0], laminaRedonda(40, 40, 5, 0), laminaRedonda(44, 40, 3, 0.2)), { view, p } = novaView(j);
    const altura = (x: number, z: number): number => {
      const { data, width } = (p.material.uniforms.tLamina.value as THREE.DataTexture).image, [ox, oz] = p.material.uniforms.uCaixa.value.toArray();
      return (data as Float32Array)[((z - oz) * 2 * width + (x - ox) * 2) * 2];
    };
    let v = versaoDaTextura(p), tempo = 3;
    /** Corre os quadros com o que mudou: a textura sobe `sobe` vezes. */
    const confere = (muda: Partial<QuadroRespingosChuva>, sobe: number, oQue: string): void => {
      assentar(view, quadro(j, { tempo, ...muda }));
      tempo += 2;
      expect(versaoDaTextura(p), oQue).toBe(v += sobe);
    };
    const grade = malhaDaLamina(laminaRedonda(40, 40, 5, 2));
    confere({ grade }, 1, 'a cheia toma o rio');
    expect(altura(40, 40)).toBe(2);
    confere({ grade }, 0, 'a mesma cheia');
    grade.visible = false;
    confere({ grade }, 1, 'a cheia escondida deixa de valer');
    expect(altura(40, 40)).toBe(0);
    const [a, b] = j.chunks.children;
    expect(altura(45, 40)).toBeCloseTo(0.2);
    b.visible = false;
    confere({}, 1, 'o chunk escondido deixa de valer');
    expect(altura(45, 40)).toBe(0);
    (a.children[0] as THREE.Mesh).geometry = malhaDaLamina(laminaRedonda(40, 40, 5, 1)).geometry;
    confere({}, 1, 'a cratera refaz a malha do rio');
    expect(altura(40, 40)).toBe(1);
    a.add(new THREE.Mesh(malhaDaLamina(laminaRedonda(40, 40, 5, 7)).geometry));
    confere({}, 0, 'o que não é água fixa não conta');

    // A janela anda: até a obra acabar vale a cópia de antes, inteira, e o que está na memória dela pode subir.
    const nova: Janela = { origem: [16, 0], chunks: j.chunks }, foco = new THREE.Vector3(40, 0, 40), antes = ladrilhos(p);
    const { data } = (p.material.uniforms.tLamina.value as THREE.DataTexture).image, copia = (data as Float32Array).slice();
    let quadros = 0;
    for (; versaoDaTextura(p) === v && quadros < 60; quadros++) {
      if (quadros) expect(data).toEqual(copia);
      view.atualizar(quadro(nova, { tempo, foco }));
      if (versaoDaTextura(p) !== v) break;
      expect(p.material.uniforms.uCaixa.value.x).toBe(0);
      expect(p.visible).toBe(true);
    }
    expect(quadros).toBeGreaterThan(1);
    expect(quadros).toBeLessThan(60);
    v++;
    confere({ janela: { origem: nova.origem, largura: 80, altura: 80 }, foco }, 0, 'a janela nova já subiu');
    expect(p.material.uniforms.uCaixa.value.x).toBe(16);
    expect(altura(40, 40)).toBe(1);
    expect(ladrilhos(p), 'os mesmos pingos').toEqual(antes);
  });
});
