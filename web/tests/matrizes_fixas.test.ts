import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { conferirMatrizes, congelarFixo, fecharRamo } from '../src/matrizes_fixas';

/**
 * L1.2 (2026-12-15): a cena e os contêineres dos chunks sem
 * `matrixAutoUpdate` dão as MESMAS matrizes de mundo, número a número, que a
 * árvore toda com auto-atualização — quadro a quadro, com o lobo andando,
 * chunks (já congelados) entrando e saindo e a janela montada trocando.
 */

/** A árvore do jogo em miniatura; `congelar` liga o L1.2. */
function montar(congelar: boolean) {
  const fixo = (o: THREE.Object3D): void => { if (congelar) congelarFixo(o); };
  const cena = new THREE.Scene();
  fixo(cena);
  const mundo = new THREE.Group(); fixo(mundo); cena.add(mundo);
  const conteudo = new THREE.Group(); fixo(conteudo); mundo.add(conteudo);
  const chunks = new THREE.Group(); fixo(chunks); conteudo.add(chunks);
  const janela = new THREE.Group(); fixo(janela); conteudo.add(janela);
  const grama = new THREE.Group(); fixo(grama); janela.add(grama);
  grama.add(new THREE.Mesh());
  // O lobo: raiz que anda e um osso filho que gira.
  const lobo = new THREE.Group(); mundo.add(lobo);
  const osso = new THREE.Object3D(); osso.position.set(0.1, 0.4, 0.2); lobo.add(osso);
  // O sol e o alvo dele, direto na cena.
  const sol = new THREE.DirectionalLight(); cena.add(sol); cena.add(sol.target);
  const chunk = (cx: number, cz: number): THREE.Group => {
    // Como `montagem_chunk`: malhas posicionadas, depois `congelarMatrizes`.
    const g = new THREE.Group();
    const m = new THREE.Mesh(); m.position.set(cx * 16 + 3.25, 0.5, cz * 16 - 1.5); m.rotation.y = cx * 0.3;
    g.add(m);
    g.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
    if (congelar) fecharRamo(g);
    return g;
  };
  return { cena, chunks, janela, lobo, osso, sol, chunk };
}

function matrizes(o: THREE.Object3D): number[] {
  const out: number[] = [];
  o.traverse((x) => out.push(...x.matrixWorld.elements));
  return out;
}

describe('L1.2 — contêineres parados', () => {
  it('mesmas matrizes de mundo que a árvore com auto-atualização', () => {
    const a = montar(false), b = montar(true);
    expect(b.cena.matrixAutoUpdate).toBe(false);
    for (let q = 0; q < 12; q++) {
      for (const t of [a, b]) {
        t.lobo.position.set(q * 0.37, 1.2 + q * 0.01, -q * 0.21);
        t.lobo.rotation.y = q * 0.4;
        t.osso.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), q * 0.13);
        t.sol.position.set(q, 70, 3);
        t.sol.target.position.set(q, 0, 0);
        if (q % 3 === 0) t.chunks.add(t.chunk(q, -q));
        if (q % 4 === 3) t.chunks.remove(t.chunks.children[0]);
        if (q === 6) {
          // Janela nova montada (congelada como a do jogo) no lugar da antiga.
          const nova = new THREE.Group();
          if (t === b) congelarFixo(nova);
          nova.add(t.chunk(9, 9));
          t.janela.parent!.add(nova);
          t.janela.removeFromParent();
          t.janela = nova;
        }
        t.cena.updateMatrixWorld();
      }
      const ma = matrizes(a.cena), mb = matrizes(b.cena);
      expect(mb.length).toBe(ma.length);
      for (let k = 0; k < ma.length; k++) expect(Object.is(ma[k], mb[k])).toBe(true);
      expect(conferirMatrizes(b.cena)).toBe(0);
    }
  });

  it('acusa a matriz de mundo velha', () => {
    const b = montar(true);
    b.cena.updateMatrixWorld();
    b.lobo.matrixWorld.elements[12] += 1;
    expect(conferirMatrizes(b.cena)).toBeGreaterThan(0);
  });
});

describe('DS27 — ramo fechado (o chunk montado)', () => {
  const congelado = (x: number): THREE.Mesh => {
    const m = new THREE.Mesh();
    m.position.x = x;
    congelarFixo(m);
    return m;
  };
  /** Um chunk com um grupo dentro, já descido uma vez; `desceu` conta as visitas à folha. */
  function fechado() {
    const cena = new THREE.Scene(), chunk = new THREE.Group(), dentro = new THREE.Group(), folha = congelado(3);
    for (const o of [cena, chunk, dentro]) congelarFixo(o);
    fecharRamo(chunk);
    dentro.add(folha);
    chunk.add(dentro);
    cena.add(chunk);
    let visitas = 0;
    const original = folha.updateMatrixWorld;
    folha.updateMatrixWorld = function (f?: boolean) { visitas++; original.call(this, f); };
    cena.updateMatrixWorld();
    return { cena, chunk, dentro, folha, desceu: () => { const n = visitas; visitas = 0; return n; } };
  }

  it('parado, não desce', () => {
    const t = fechado();
    expect(t.desceu()).toBe(1);
    for (let q = 0; q < 5; q++) t.cena.updateMatrixWorld();
    expect(t.desceu()).toBe(0);
    expect(conferirMatrizes(t.cena)).toBe(0);
  });

  it('o que entra fundo no ramo, a qualquer hora, ganha a matriz; o que sai e volta também', () => {
    const t = fechado();
    for (let q = 0; q < 3; q++) {
      const novo = new THREE.Group(), neto = congelado(q + 1);
      novo.position.z = 5;
      congelarFixo(novo);
      t.dentro.add(novo);
      t.cena.updateMatrixWorld();
      expect(conferirMatrizes(t.cena)).toBe(0);
      // Dentro do que acabou de entrar.
      novo.add(neto);
      t.cena.updateMatrixWorld();
      expect(neto.matrixWorld.elements[12]).toBe(q + 1);
      expect(neto.matrixWorld.elements[14]).toBe(5);
      novo.removeFromParent();
      t.cena.updateMatrixWorld();
      novo.position.z = 9;
      congelarFixo(novo);
      t.chunk.add(novo);
      t.cena.updateMatrixWorld();
      expect(neto.matrixWorld.elements[14]).toBe(9);
      expect(conferirMatrizes(t.cena)).toBe(0);
    }
  });

  it('o objeto que se move dentro do ramo anda, com os filhos, e os parados seguem sem visita', () => {
    const t = fechado();
    const vivo = new THREE.Group(), filho = congelado(1);
    vivo.add(filho);
    t.dentro.add(vivo);
    t.cena.updateMatrixWorld();
    t.desceu();
    for (let q = 1; q < 5; q++) {
      vivo.position.y = q;
      t.cena.updateMatrixWorld();
      expect(filho.matrixWorld.elements[13]).toBe(q);
      expect(conferirMatrizes(t.cena)).toBe(0);
    }
    expect(t.desceu()).toBe(0);
    vivo.removeFromParent();
    t.cena.updateMatrixWorld();
    vivo.position.y = 50;
    t.cena.updateMatrixWorld();
    expect(filho.matrixWorld.elements[13]).toBe(4);
  });

  it('o que saiu do ramo deixa de avisá-lo, e as descidas não acumulam ouvintes', () => {
    const t = fechado(), fora = congelado(1);
    t.dentro.add(fora);
    t.cena.updateMatrixWorld();
    fora.removeFromParent();
    const poe = vi.spyOn(t.dentro, 'addEventListener'), tira = vi.spyOn(t.dentro, 'removeEventListener');
    t.cena.updateMatrixWorld();
    t.desceu();
    expect(poe).toHaveBeenCalledTimes(2);
    expect(tira).toHaveBeenCalledTimes(2);
    fora.add(congelado(2));
    t.cena.updateMatrixWorld();
    expect(t.desceu()).toBe(0);
  });

  it('a raiz ou um pai que se move leva o ramo inteiro', () => {
    const t = fechado();
    t.chunk.position.x = 10;
    t.chunk.updateMatrix();
    t.cena.updateMatrixWorld();
    expect(t.folha.matrixWorld.elements[12]).toBe(13);
    t.cena.position.x = 100;
    t.cena.updateMatrix();
    t.cena.updateMatrixWorld();
    expect(t.folha.matrixWorld.elements[12]).toBe(113);
    expect(conferirMatrizes(t.cena)).toBe(0);
    // Com `matrixAutoUpdate` na raiz, ela também se move sozinha.
    t.chunk.matrixAutoUpdate = true;
    t.chunk.position.x = 20;
    t.cena.updateMatrixWorld();
    expect(t.folha.matrixWorld.elements[12]).toBe(123);
  });
});
