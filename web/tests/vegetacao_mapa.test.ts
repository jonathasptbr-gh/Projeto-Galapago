import { describe, expect, it } from 'vitest';
import {
  ALTURA_JANELA,
  LARGURA_JANELA,
  TAMANHO_CHUNK,
  elevacao,
  nivelDeJogo,
} from '../src/sim/mapa/campo';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { gerarJanela, type MapaGerado } from '../src/sim/mapa/janela';
import {
  gerarVegetacao,
  type ArvoreMapa,
  type VegetacaoMapa,
} from '../src/sim/mapa/vegetacao';

const MARGEM = 2;
const TAU = Math.PI * 2;

/** Janela que deixa o selo mundial de início no centro (a que a prévia 2D abre). */
function janelaDoSelo(): MapaGerado {
  const [seloX, seloZ] = inicioDoMundo();
  return gerarJanela(
    Math.floor((seloX - LARGURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK,
    Math.floor((seloZ - ALTURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK,
  );
}

// Janelas compartilhadas entre os testes de leitura: gerar uma janela custa
// ~50 ms e o teste não precisa repetir a mesma conta em cada `it`.
const JANELA_0 = gerarJanela(0, 0);
const VEGETACAO_0 = gerarVegetacao(JANELA_0);
const JANELA_SELO = janelaDoSelo();
const VEGETACAO_SELO = gerarVegetacao(JANELA_SELO);

function chave(x: number, z: number): string {
  return `${x.toFixed(9)},${z.toFixed(9)}`;
}

function celulaDe(pos: { x: number; z: number }): [number, number] {
  return [Math.floor(pos.x), Math.floor(pos.z)];
}

function distancia(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function contarBiomas(mapa: MapaGerado): Map<string, number> {
  const contagem = new Map<string, number>();
  for (const linha of mapa.biomas) {
    for (const bioma of linha) contagem.set(bioma, (contagem.get(bioma) ?? 0) + 1);
  }
  return contagem;
}

/** Bioma da célula de mundo que contém a árvore (posição fica dentro da célula). */
function biomaDaArvore(mapa: MapaGerado, arvore: ArvoreMapa): string | null {
  const [x, z] = celulaDe(arvore);
  const lx = x - mapa.origem[0];
  const lz = z - mapa.origem[1];
  if (lx < 0 || lx >= LARGURA_JANELA || lz < 0 || lz >= ALTURA_JANELA) return null;
  return mapa.biomas[lz][lx];
}

interface ContagemSobreposta {
  arvores: number;
  tufos: number;
}

/**
 * Compara árvores e tufos na região que as duas varreduras compartilham.
 *
 * A região é a interseção dos domínios varridos (janela + margem de 2), e não
 * só a interseção das janelas: assim os 2 anéis de margem entram no teste — uma
 * célula que é margem numa janela e miolo na outra tem de dar a mesma árvore.
 */
function compararSobreposicao(
  a: MapaGerado,
  b: MapaGerado,
  va: VegetacaoMapa = gerarVegetacao(a),
  vb: VegetacaoMapa = gerarVegetacao(b),
): ContagemSobreposta {
  const x0 = Math.max(a.origem[0] - MARGEM, b.origem[0] - MARGEM);
  const x1 = Math.min(a.origem[0] + LARGURA_JANELA + MARGEM - 1, b.origem[0] + LARGURA_JANELA + MARGEM - 1);
  const z0 = Math.max(a.origem[1] - MARGEM, b.origem[1] - MARGEM);
  const z1 = Math.min(a.origem[1] + ALTURA_JANELA + MARGEM - 1, b.origem[1] + ALTURA_JANELA + MARGEM - 1);

  const naRegiao = (item: { x: number; z: number }): boolean => {
    const [x, z] = celulaDe(item);
    return x >= x0 && x <= x1 && z >= z0 && z <= z1;
  };

  const arvoresA = new Map(va.arvores.filter(naRegiao).map((v) => [chave(v.x, v.z), v]));
  const arvoresB = new Map(vb.arvores.filter(naRegiao).map((v) => [chave(v.x, v.z), v]));
  expect(arvoresA.size).toBe(arvoresB.size);
  for (const [k, arvore] of arvoresA) {
    const outra = arvoresB.get(k);
    expect(outra, `árvore ${k} só aparece em uma janela`).toBeDefined();
    if (!outra) continue;
    expect(outra.especie).toBe(arvore.especie);
    expect(outra.nivel).toBe(arvore.nivel);
    expect(outra.altura).toBe(arvore.altura);
  }

  const tufosA = new Set(va.tufos.filter(naRegiao).map((v) => chave(v.x, v.z)));
  const tufosB = new Set(vb.tufos.filter(naRegiao).map((v) => chave(v.x, v.z)));
  expect(tufosA.size).toBe(tufosB.size);
  for (const k of tufosA) expect(tufosB.has(k), `tufo ${k} só aparece em uma janela`).toBe(true);

  return { arvores: arvoresA.size, tufos: tufosA.size };
}

describe('vegetação e POIs por janela (F3)', () => {
  it('é determinística: duas janelas iguais dão o mesmo JSON, na mesma ordem', () => {
    const a = gerarVegetacao(gerarJanela(0, 0));
    const b = gerarVegetacao(gerarJanela(0, 0));
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('só gera em terra, com números finitos e nível 0..8', () => {
    const vegetacao = VEGETACAO_0;
    expect(vegetacao.arvores.length).toBeGreaterThan(0);
    expect(vegetacao.tufos.length).toBeGreaterThan(0);

    // Acumula os problemas e falha no fim: um `expect` por tufo custa mais que
    // gerar a janela inteira.
    const problemas: string[] = [];
    const exigir = (condicao: boolean, mensagem: string): void => {
      if (!condicao) problemas.push(mensagem);
    };
    const finitos = (valores: number[]): boolean => valores.every((valor) => Number.isFinite(valor));

    for (const arvore of vegetacao.arvores) {
      exigir(
        finitos([arvore.x, arvore.z, arvore.nivel, arvore.altura, arvore.raio, arvore.giro, arvore.tom]),
        `árvore com número não finito em (${arvore.x},${arvore.z})`,
      );
      exigir(arvore.nivel > 0 && arvore.nivel <= 8, `árvore com nível ${arvore.nivel} fora de 0..8`);
      const [x, z] = celulaDe(arvore);
      exigir(elevacao(x, z) > 0, `árvore em célula de mar (${x},${z})`);
      exigir(
        arvore.altura >= 0.8 - 1e-9 && arvore.altura <= 1.5 + 1e-9,
        `altura ${arvore.altura} fora de 0,8..1,5`,
      );
      exigir(
        arvore.raio >= 0.55 - 1e-9 && arvore.raio <= 0.95 + 1e-9,
        `raio ${arvore.raio} fora de 0,55..0,95`,
      );
      exigir(arvore.giro >= 0 && arvore.giro < TAU + 1e-9, `giro ${arvore.giro} fora de 0..2π`);
      exigir(arvore.tom >= 0.85 - 1e-9 && arvore.tom <= 1.15 + 1e-9, `tom ${arvore.tom} fora de 0,85..1,15`);
    }

    for (const tufo of vegetacao.tufos) {
      exigir(
        finitos([tufo.x, tufo.z, tufo.nivel, tufo.altura, tufo.raio, tufo.giro]),
        `tufo com número não finito em (${tufo.x},${tufo.z})`,
      );
      exigir(tufo.nivel > 0 && tufo.nivel <= 8, `tufo com nível ${tufo.nivel} fora de 0..8`);
      const [x, z] = celulaDe(tufo);
      exigir(elevacao(x, z) > 0, `tufo em célula de mar (${x},${z})`);
      exigir(
        tufo.altura >= 0.12 - 1e-9 && tufo.altura <= 0.32 + 1e-9,
        `altura ${tufo.altura} fora de 0,12..0,32`,
      );
      exigir(tufo.raio >= 0.05 - 1e-9 && tufo.raio <= 0.1 + 1e-9, `raio ${tufo.raio} fora de 0,05..0,1`);
    }

    expect(problemas.slice(0, 10)).toEqual([]);
    expect(problemas).toHaveLength(0);
  });

  it('tem exatamente um início, POIs em terra e nada de vegetação dentro de POI', () => {
    const vegetacao = VEGETACAO_SELO;
    const inicios = vegetacao.pois.filter((poi) => poi.tipo === 'inicio');
    expect(inicios).toHaveLength(1);

    const [seloX, seloZ] = inicioDoMundo();
    expect(inicios[0].x).toBeCloseTo(seloX + 0.5, 9);
    expect(inicios[0].z).toBeCloseTo(seloZ + 0.5, 9);
    expect(inicios[0].raio).toBe(3.5);

    const problemas: string[] = [];
    for (const poi of vegetacao.pois) {
      const [x, z] = celulaDe(poi);
      if (elevacao(x, z) <= 0) problemas.push(`POI ${poi.tipo} em célula de mar (${x},${z})`);
      if (poi.tipo !== 'inicio') {
        const nivel = nivelDeJogo(elevacao(x, z));
        if (nivel < 1 || nivel > 4.5) problemas.push(`POI ${poi.tipo} com nível ${nivel}`);
        if (distancia(poi, inicios[0]) <= 8) problemas.push(`POI ${poi.tipo} a <= 8 do início`);
      }
    }
    for (const arvore of vegetacao.arvores) {
      for (const poi of vegetacao.pois) {
        if (distancia(arvore, poi) < poi.raio - 1e-9) {
          problemas.push(`${arvore.especie} dentro de ${poi.tipo}`);
        }
      }
    }
    for (const tufo of vegetacao.tufos) {
      for (const poi of vegetacao.pois) {
        if (distancia(tufo, poi) < poi.raio - 1e-9) problemas.push(`tufo dentro de ${poi.tipo}`);
      }
    }
    expect(problemas.slice(0, 10)).toEqual([]);
    expect(problemas).toHaveLength(0);
  });

  it('é mais densa na floresta do que na planície', () => {
    const mapa = JANELA_SELO;
    const vegetacao = VEGETACAO_SELO;
    const biomas = contarBiomas(mapa);
    const arvores = new Map<string, number>();
    for (const arvore of vegetacao.arvores) {
      const bioma = biomaDaArvore(mapa, arvore);
      if (!bioma) continue;
      arvores.set(bioma, (arvores.get(bioma) ?? 0) + 1);
    }

    const celulasFloresta = biomas.get('floresta') ?? 0;
    const celulasPlanicie = biomas.get('planicie') ?? 0;
    expect(celulasFloresta).toBeGreaterThan(0);
    expect(celulasPlanicie).toBeGreaterThan(0);

    const densidadeFloresta = (arvores.get('floresta') ?? 0) / celulasFloresta;
    const densidadePlanicie = (arvores.get('planicie') ?? 0) / celulasPlanicie;
    console.log(
      `densidade: floresta ${densidadeFloresta.toFixed(3)}/célula (${arvores.get('floresta') ?? 0}/${celulasFloresta}) · ` +
        `planície ${densidadePlanicie.toFixed(3)}/célula (${arvores.get('planicie') ?? 0}/${celulasPlanicie})`,
    );
    expect(densidadeFloresta).toBeGreaterThan(densidadePlanicie);
  });

  it('varre a margem de 2 células e nada escapa de [-2, 82)', () => {
    const mapa = JANELA_0;
    const vegetacao = VEGETACAO_0;
    const problemas: string[] = [];
    let fora = 0;
    let menorX = Infinity;
    let maiorX = -Infinity;
    let menorZ = Infinity;
    let maiorZ = -Infinity;
    for (const item of [...vegetacao.arvores, ...vegetacao.tufos]) {
      const lx = item.x - mapa.origem[0];
      const lz = item.z - mapa.origem[1];
      menorX = Math.min(menorX, lx);
      maiorX = Math.max(maiorX, lx);
      menorZ = Math.min(menorZ, lz);
      maiorZ = Math.max(maiorZ, lz);
      if (lx < -MARGEM || lx >= LARGURA_JANELA + MARGEM || lz < -MARGEM || lz >= ALTURA_JANELA + MARGEM) {
        problemas.push(`(${lx.toFixed(2)},${lz.toFixed(2)}) fora da margem`);
      }
      if (lx < 0 || lx >= LARGURA_JANELA || lz < 0 || lz >= ALTURA_JANELA) fora++;
    }
    console.log(
      `margem: ${fora} itens fora da janela · x ${menorX.toFixed(2)}..${maiorX.toFixed(2)} · ` +
        `z ${menorZ.toFixed(2)}..${maiorZ.toFixed(2)}`,
    );
    expect(problemas.slice(0, 10)).toEqual([]);
    expect(fora).toBeGreaterThan(0);
  });

  it('não pula ao deslizar a janela: mesma célula, mesma árvore (inclusive na margem)', () => {
    const sobreposta = compararSobreposicao(gerarJanela(-32, -32), gerarJanela(0, 0));
    console.log(
      `sobreposição (-32,-32)×(0,0): ${sobreposta.arvores} árvores · ${sobreposta.tufos} tufos idênticos`,
    );
    expect(sobreposta.arvores).toBeGreaterThan(0);
    expect(sobreposta.tufos).toBeGreaterThan(0);
  });

  it('mantém a vegetação em volta de um POI de grade nas duas janelas', () => {
    const mapaA = gerarJanela(192, -160);
    const mapaB = gerarJanela(224, -160);
    const vegetacaoA = gerarVegetacao(mapaA);
    const vegetacaoB = gerarVegetacao(mapaB);
    const pois = vegetacaoA.pois.filter((poi) => poi.tipo !== 'inicio');
    expect(pois.length).toBeGreaterThan(0);

    const sobreposta = compararSobreposicao(mapaA, mapaB, vegetacaoA, vegetacaoB);
    expect(sobreposta.arvores).toBeGreaterThan(0);

    const poi = pois[0];
    const perto = vegetacaoA.arvores.filter(
      (arvore) =>
        arvore.x >= 224 - MARGEM &&
        arvore.x < 224 + LARGURA_JANELA + MARGEM &&
        arvore.z >= -160 - MARGEM &&
        arvore.z < -160 + ALTURA_JANELA + MARGEM &&
        distancia(arvore, poi) < 8,
    );
    console.log(`POI de grade ${poi.tipo} (${poi.x.toFixed(1)},${poi.z.toFixed(1)}): ${perto.length} árvores a <8 células`);
    expect(perto.length).toBeGreaterThan(0);
  });

  it('registra contagens e tempo da janela do selo', () => {
    const mapa = JANELA_SELO;
    const t0 = performance.now();
    const vegetacao: VegetacaoMapa = gerarVegetacao(mapa);
    const ms = performance.now() - t0;
    console.log(
      `F3 vegetação: árvores ${vegetacao.arvores.length} · tufos ${vegetacao.tufos.length} · ` +
        `POIs ${vegetacao.pois.length} · ${ms.toFixed(1)} ms`,
    );
    expect(vegetacao.arvores.length).toBeGreaterThan(0);
    expect(vegetacao.tufos.length).toBeGreaterThan(0);
    expect(vegetacao.pois.length).toBeGreaterThan(0);
  });
});
