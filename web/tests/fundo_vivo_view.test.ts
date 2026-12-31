import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { criarFundoVivo } from '../src/fundo_vivo_view';
import { criarNuvens } from '../src/nuvens';
import { fundoVivoDoChunk, type FundoVivo } from '../src/sim/mapa/fundo_vivo';
import { fundoDoLago } from '../src/sim/mapa/fundo_lago';
import { baciasDoRelevo } from '../src/sim/mapa/relevo';

const b = baciasDoRelevo(-450, -450, 900, 900, 42).find((l) => !l.pantano && fundoDoLago(l, 42) === 'lodo')!;
const [cx, cz] = [Math.floor(b.lagoX / 16), Math.floor(b.lagoZ / 16)];
const dados = (): FundoVivo => fundoVivoDoChunk(cx, cz, 42)!;
const criar = (): ReturnType<typeof criarFundoVivo> => criarFundoVivo({}, criarNuvens(), { uBeiraCheia: { value: 0 }, uBeiraSecura: { value: 0 } });

describe('o fundo vivo na cena', () => {
  it('no Artístico nenhuma malha existe nem há tronco para os peixes; no Natural o chunk já montado ganha a dele', () => {
    const f = criar(), g = new THREE.Group(), d = dados();
    f.por(g, d, cx, cz);
    expect(g.children).toHaveLength(0);
    expect([...f.troncos()]).toHaveLength(0);
    expect(f.apoios()).toEqual({ formas: [], colisores: [] });
    f.ligar(true);
    // As mesmas listas enquanto nenhum chunk muda: o chão só refaz os colisores quando elas trocam.
    expect(f.apoios()).toBe(f.apoios());
    expect(f.apoios().formas).toEqual(d.apoios);
    expect(f.apoios().colisores).toHaveLength(d.apoios.length);
    expect(g.children).toHaveLength(1);
    expect([...f.troncos()]).toEqual(d.troncos.length ? [d.troncos] : []);
    const outro = new THREE.Group();
    f.por(outro, d, cx + 1, cz);
    expect(outro.children).toHaveLength(1);
  });

  it('desligar e soltar o chunk soltam a geometria, e religar a refaz', () => {
    const f = criar(), g = new THREE.Group(), soltar = f.por(g, dados(), cx, cz);
    let soltas = 0;
    const vigiar = (): THREE.Mesh => {
      const m = g.children[0] as THREE.Mesh;
      m.geometry.addEventListener('dispose', () => soltas++);
      return m;
    };
    f.ligar(true);
    const primeira = vigiar();
    f.ligar(false);
    expect([g.children.length, soltas]).toEqual([0, 1]);
    f.ligar(true);
    expect(vigiar()).not.toBe(primeira);
    soltar();
    expect([g.children.length, soltas]).toEqual([0, 2]);
    // O chunk solto não volta com o MODO.
    f.ligar(false);
    f.ligar(true);
    expect(g.children).toHaveLength(0);
  });

  it('a sombra desenha só a madeira, e a vista volta a desenhar tudo', () => {
    const f = criar(), g = new THREE.Group(), d = dados();
    f.ligar(true);
    f.por(g, d, cx, cz);
    const m = g.children[0] as THREE.Mesh, passe = [null, null, null, null, m.geometry, null, null] as unknown as Parameters<THREE.Mesh['onBeforeShadow']>;
    expect(m.castShadow).toBe(d.solidos > 0);
    m.onBeforeShadow(...passe);
    expect(m.geometry.drawRange.count).toBe(d.solidos);
    m.onAfterShadow(...passe);
    expect(m.geometry.drawRange.count).toBe(Infinity);
  });
});
