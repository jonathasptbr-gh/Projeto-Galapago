import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { dividirEmRamos, estadoPercurso, novoTipo, percorrerTipo, tirarTipo } from '../src/percurso_cena';
import { sorteio } from '../src/sim/rng';

/** DS27: a lista por ramo dá as mesmas malhas que percorrer a cena inteira, mude o que mudar nela. */

const planta = novoTipo((o) => (o.name === 'planta' ? o : null));
const fruto = novoTipo((o) => (o.name === 'fruto' ? o.id : null));

function achadas(cena: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  percorrerTipo(cena, planta, (o) => out.push(o));
  return out;
}

/** A força bruta: as do nome com todos os pais visíveis. */
function bruta(cena: THREE.Object3D): Set<THREE.Object3D> {
  const out = new Set<THREE.Object3D>();
  cena.traverse((o) => {
    if (o.name !== 'planta') return;
    for (let p = o.parent; p; p = p.parent) if (!p.visible) return;
    out.add(o);
  });
  return out;
}

function comNome(nome: string): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = nome;
  return o;
}

afterEach(() => {
  estadoPercurso.conferir = false;
  estadoPercurso.divergencias = 0;
});

describe('percurso por ramo', () => {
  it('entrar, sair, trocar de pai, esconder e mostrar, em qualquer nível: sempre as da força bruta', () => {
    for (const semente of [3, 42, 977]) {
      const r = sorteio(semente), de = <T>(l: T[]): T => l[Math.floor(r() * l.length)];
      const cena = new THREE.Scene(), chunks = new THREE.Group();
      dividirEmRamos(chunks);
      cena.add(chunks);
      const nos: THREE.Object3D[] = [];
      for (let k = 0; k < 40; k++) nos.push(comNome(de(['planta', 'planta', 'grupo', 'fruto'])));
      estadoPercurso.conferir = true;
      let vistas = 0;
      for (let q = 0; q < 600; q++) {
        const o = de(nos), acao = r();
        if (acao < 0.35) {
          const pai = de<THREE.Object3D>([cena, chunks, chunks, ...nos]);
          let laco = false;
          for (let p: THREE.Object3D | null = pai; p; p = p.parent) laco ||= p === o;
          if (!laco) pai.add(o);
        } else if (acao < 0.45) o.removeFromParent();
        else if (acao < 0.6) o.visible = !o.visible;
        else if (acao < 0.62) chunks.visible = !chunks.visible;
        const lista = achadas(cena), certas = bruta(cena);
        expect(lista.length).toBe(certas.size);
        expect(new Set(lista)).toEqual(certas);
        percorrerTipo(cena, fruto, () => {});
        vistas += lista.length;
      }
      expect(vistas).toBeGreaterThan(200);
      expect(estadoPercurso.divergencias).toBe(0);
    }
  });

  it('parada, nenhuma lista se refaz; o que entra num chunk refaz só a dele', () => {
    const cena = new THREE.Scene(), chunks = new THREE.Group();
    dividirEmRamos(chunks);
    cena.add(chunks);
    for (let k = 0; k < 5; k++) chunks.add(new THREE.Group().add(new THREE.Group().add(comNome('planta'))));
    expect(achadas(cena)).toHaveLength(5);
    const antes = estadoPercurso.refeitas;
    chunks.children[1].visible = false;
    for (let q = 0; q < 4; q++) expect(achadas(cena)).toHaveLength(4);
    expect(estadoPercurso.refeitas).toBe(antes);
    chunks.children[2].children[0].add(comNome('planta'));
    expect(achadas(cena)).toHaveLength(5);
    expect(estadoPercurso.refeitas).toBe(antes + 1);
    // O chunk que sai e volta não se refaz.
    const c = chunks.children[3];
    c.removeFromParent();
    expect(achadas(cena)).toHaveLength(4);
    chunks.add(c);
    expect(achadas(cena)).toHaveLength(5);
    expect(estadoPercurso.refeitas).toBe(antes + 1);
  });

  it('o tipo que nasce depois das listas acha tudo; o que sai deixa de ser procurado, e o lugar dele serve a outro', () => {
    const cena = new THREE.Scene(), grupo = comNome('grupo');
    cena.add(comNome('planta'), grupo);
    expect(achadas(cena)).toHaveLength(1);
    let perguntas = 0;
    const tarde = novoTipo((o) => { perguntas++; return o.name === 'grupo' ? o : null; }), vistos: unknown[] = [];
    percorrerTipo(cena, tarde, (o) => vistos.push(o));
    expect(vistos).toEqual([grupo]);
    expect(achadas(cena)).toHaveLength(1);
    tirarTipo(tarde);
    perguntas = 0;
    cena.add(comNome('planta'));
    expect([achadas(cena).length, perguntas]).toEqual([2, 0]);
    const outro = novoTipo((o) => (o.name === 'planta' ? o : null));
    expect(outro.id).toBe(tarde.id);
    vistos.length = 0;
    percorrerTipo(cena, outro, (o) => vistos.push(o));
    expect(vistos).toHaveLength(2);
  });

  it('a conferência acusa a malha que ficou de fora e a que sobrou', () => {
    const cena = new THREE.Scene(), o = comNome('nada');
    cena.add(o);
    expect(achadas(cena)).toHaveLength(0);
    // Mudou de nome sem sair nem entrar: a lista não tem como saber.
    o.name = 'planta';
    estadoPercurso.conferir = true;
    achadas(cena);
    expect(estadoPercurso.divergencias).toBe(1);
    const outro = comNome('planta');
    cena.add(outro);
    achadas(cena);
    outro.name = 'nada';
    achadas(cena);
    expect(estadoPercurso.divergencias).toBe(2);
  });
});
