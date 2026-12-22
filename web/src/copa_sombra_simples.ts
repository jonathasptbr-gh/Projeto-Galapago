import * as THREE from 'three';
import type { MalhaT3 } from './copa_t3_view';
import { cantosDoRamo, copiarVertice, naCelula, type GradeT3 } from './malha_t3';
import { aoMorrer, ehInstancia, soltarGeometria } from './sombra_indexada';

/*
 * AC15 — COPA SIMPLIFICADA SÓ NO MAPA DE SOMBRA (aprovada no TG2; fixa desde o RT2, sem chave).
 *
 * O TESTE DE GPU da 0.1.159 mediu que a copa T3 no mapa de sombra custa ~5 ms
 * (etapa `copas-fora-da-sombra`), quase tudo vértice: o mapa roda o vértice de
 * cada cartão de novo para o sol. Aqui o passe de sombra desenha a copa com
 * MENOS cartões, e a cor da copa na tela fica a mesma (a troca só existe dentro
 * do passe, como a gêmea indexada do lote 6).
 *
 * A forma: um ramo em cada `RAMOS_POR_CARTAO` (o 1º, o 4º, o 7º… na ordem do
 * asset, que anda pelos galhos: a escolha sai espalhada), cada um maior
 * (`ESCALA`, área × 3^0,8) no próprio centro, com o mesmo pedaço do atlas: o
 * recorte do alfa continua fazendo a renda (o D-L3, a forma opaca, foi
 * recusado). O ramo que cresce é puxado para o centro da copa o tanto que a
 * ponta dele cresceu, para o contorno da sombra não inchar. O miolo (os
 * billboards) e o que não é ramo (as cortinas do salgueiro) ficam inteiros: são
 * poucos vértices e dão o corpo da sombra. Medido fora do jogo (sol a 50°,
 * texel do mapa): a mesma área de sombra (±3 %), o contorno com IoU ~0,91 e
 * 44–52 % dos vértices na mata, no carvalho, na tília e na conífera (77 % no
 * salgueiro, pelas cortinas).
 */

/** Um ramo fica a cada tantos. */
export const RAMOS_POR_CARTAO = 3;
/** O lado do ramo que fica cresce `RAMOS_POR_CARTAO^EXPOENTE` (0,5 manteria a área somada; 0,4 compensa o que deixa de se sobrepor). */
export const EXPOENTE_ESCALA = 0.4;
export const ESCALA = RAMOS_POR_CARTAO ** EXPOENTE_ESCALA;

/**
 * A copa simplificada da sombra (pura: testada). `null` sem a grade do atlas
 * (asset sem `contornos`: não dá para saber o que é ramo) ou sem nada a tirar.
 * Sai sem normal útil nem cor (a sombra não lê): `n` e `c` são cópias do de
 * antes, para a malha continuar no formato `MalhaT3`.
 */
export function simplificarCopaDaSombra(m: MalhaT3, grade: GradeT3 | null): MalhaT3 | null {
  if (!grade) return null;
  const nv = m.c.length;
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < nv; i++) { cx += m.v[i * 3]; cy += m.v[i * 3 + 1]; cz += m.v[i * 3 + 2]; }
  cx /= nv; cy /= nv; cz /= nv;
  const out: MalhaT3 = { v: [], c: [], n: [], uv: [], b: [], tri: 0 };
  const pOut: number[] = [];
  let ramos = 0;
  let tirados = 0;
  for (let t = 0; t < nv; ) {
    if (m.b[t * 4 + 2] > 0 && t + 6 <= nv) {
      for (let k = 0; k < 6; k++) copiarVertice(out, pOut, m, t + k);
      out.tri += 2;
      t += 6;
      continue;
    }
    if (t + 3 > nv) break;
    if (cantosDoRamo(naCelula(m, t, 3, grade).pts) === null) {
      for (let k = 0; k < 3; k++) copiarVertice(out, pOut, m, t + k);
      out.tri++;
      t += 3;
      continue;
    }
    if (ramos++ % RAMOS_POR_CARTAO !== 0) {
      tirados++;
      t += 3;
      continue;
    }
    // Centro do ramo, o raio dele (ponta mais longe) e o puxão para o centro da copa.
    let mx = 0, my = 0, mz = 0;
    for (let k = 0; k < 3; k++) { mx += m.v[(t + k) * 3]; my += m.v[(t + k) * 3 + 1]; mz += m.v[(t + k) * 3 + 2]; }
    mx /= 3; my /= 3; mz /= 3;
    let raio = 0;
    for (let k = 0; k < 3; k++) raio = Math.max(raio, Math.hypot(m.v[(t + k) * 3] - mx, m.v[(t + k) * 3 + 1] - my, m.v[(t + k) * 3 + 2] - mz));
    const dx = mx - cx, dy = my - cy, dz = mz - cz;
    const d = Math.hypot(dx, dy, dz);
    const puxa = d > 1e-6 ? Math.min(d, raio * (ESCALA - 1)) / d : 0;
    const nx = mx - dx * puxa, ny = my - dy * puxa, nz = mz - dz * puxa;
    for (let k = 0; k < 3; k++) {
      const i = t + k;
      copiarVertice(out, pOut, m, i, nx + (m.v[i * 3] - mx) * ESCALA, ny + (m.v[i * 3 + 1] - my) * ESCALA, nz + (m.v[i * 3 + 2] - mz) * ESCALA);
    }
    out.tri++;
    t += 3;
  }
  if (tirados === 0) return null;
  if (m.p) out.p = pOut;
  return out;
}

/** Os atributos por vértice da copa simplificada (os mesmos nomes e formatos da copa da tela). */
export interface ModeloSombraSimples {
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  aUvT3: THREE.BufferAttribute;
  aT3: THREE.BufferAttribute;
}

/** A copa da tela (pelo atributo de posição, que os chunks e os blocos dividem) → a da sombra. */
const modelos = new WeakMap<object, ModeloSombraSimples>();

/** Liga a forma simplificada à copa cuja posição é `posicao` (a flora chama quando monta a copa T3). */
export function registrarSombraSimples(posicao: object, modelo: ModeloSombraSimples): void {
  modelos.set(posicao, modelo);
}

interface Montada {
  modelo: ModeloSombraSimples;
  geo: THREE.BufferGeometry;
}
const montadas = new WeakMap<THREE.BufferGeometry, Montada>();

/** Medição: copas trocadas pela simplificada no último passe (captura, testes). */
export const estadoSombraSimples = { trocadas: 0 };

/**
 * A geometria que o passe de sombra desenha no lugar de `geo` (a copa T3 de
 * um chunk ou de um bloco), ou `null` (não é copa T3 registrada). Os atributos de instância (`aCurva`) são os MESMOS objetos da
 * original; a esfera e a caixa também (o corte do passe não muda).
 */
export function geometriaDaSombraSimples(geo: THREE.BufferGeometry): THREE.BufferGeometry | null {
  if (geo.index !== null) return null;
  const pos = geo.attributes.position;
  const modelo = pos ? modelos.get(pos) : undefined;
  if (modelo === undefined) return null;
  let m = montadas.get(geo);
  if (m === undefined || m.modelo !== modelo) {
    if (m !== undefined) soltarGeometria(m.geo);
    const nova = new THREE.BufferGeometry();
    nova.name = `${geo.name}|sombra-simples`;
    nova.setAttribute('position', modelo.position);
    nova.setAttribute('aUvT3', modelo.aUvT3);
    nova.setAttribute('aT3', modelo.aT3);
    if (m === undefined) {
      aoMorrer(geo, () => {
        const atual = montadas.get(geo);
        if (atual) soltarGeometria(atual.geo);
        montadas.delete(geo);
      });
    }
    m = { modelo, geo: nova };
    montadas.set(geo, m);
  }
  const s = m.geo;
  for (const nome in geo.attributes) {
    const a = geo.attributes[nome];
    if (ehInstancia(a) && s.attributes[nome] !== a) s.setAttribute(nome, a);
  }
  for (const nome of Object.keys(s.attributes)) {
    if (ehInstancia(s.attributes[nome]) && geo.attributes[nome] !== s.attributes[nome]) s.deleteAttribute(nome);
  }
  s.boundingSphere = geo.boundingSphere;
  s.boundingBox = geo.boundingBox;
  return s;
}
