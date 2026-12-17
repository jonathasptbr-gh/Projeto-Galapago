import * as THREE from 'three';
import perigoJson from './data/perigo.json';
import { Perigo, passoDoPerigo, type ConsultasPerigo, type DefsPerigo, type JogadorPerigo } from './sim/perigo';
import {
  CACADORES_TESTE, Cacadores, ESPECIES, type Cacador, type ConsultasCacador, type DefsCacadores, type Especie,
  type GolpeDela, type Motivo, type Zona,
} from './sim/cacadores';
import type { Sobrevivencia } from './sobrevivencia';

/**
 * PERIGO (E4 → E4b-1 do esqueleto): os CAÇADORES (um carnívoro solitário e
 * um herbívoro de manada, cada um no seu lugar de afinidade), a presa, a
 * ZONA VERMELHA dos ataques e o fogo que queima. Com CAÇADORES: ANTIGO (teste
 * da versão) volta o predador genérico do E4. A regra é `sim/cacadores.ts` e
 * `sim/perigo.ts`; aqui só o desenho (formas simples, sem arte nova) e a
 * ligação com a SOBREVIVÊNCIA. O motivo se lê pela POSTURA e pelo RITMO, sem
 * ícone: agachado e parado (fome), trote rodeando (território), corrida
 * direta à comida (disputa), alto e parado entre ela e o lugar (cria),
 * cabeça baixa e pata cavando (aviso do herbívoro). Desligada, nada aparece,
 * nada morde e nada queima. Poucas malhas pequenas, sem sombra.
 */
const DEFS = perigoJson as unknown as DefsPerigo;
const DC = perigoJson.cacadores as unknown as DefsCacadores;

export type Quem = 'predador' | 'presa' | Especie;
export const QUEM: readonly Quem[] = ['predador', 'presa', 'carnivoro', 'herbivoro'];

export interface MundoDoPerigo extends ConsultasPerigo, ConsultasCacador {
  /** Altura do chão (onde o corpo pisa) no ponto de mundo. */
  altura(x: number, z: number): number;
}

/** O que o perigo devolve ao `main` no quadro: o golpe que acertou (empurra a criatura). */
export interface GolpeNaCriatura { dx: number; dz: number; metros: number }

export interface PerigoView {
  quadro(dt: number, j: JogadorPerigo, m: MundoDoPerigo): GolpeNaCriatura | null;
  estado(): Record<string, unknown>;
  /** E2b: onde está cada bicho (mundo, m), para a marca e o tiro. */
  bicho(quem: Quem): { x: number; z: number } | null;
  /** E2b: o rosnado (tiro sem elemento) a partir da criatura em (x, z). */
  rosnado(x: number, z: number): string;
  /** Teste: a presa e o predador (ANTIGO) ou o carnívoro (NOVOS) no próximo quadro. */
  chamar(): void;
  /** B43 (teste): um predador novo a `perto_teste_m` dela; com os caçadores novos, o carnívoro perto. */
  predadorPerto(): void;
  /** Teste (E4b-1): o caçador com o lugar a ~7 m dela (CARNÍVORO / HERBÍVORO PERTO). */
  trazer(esp: Especie): boolean;
  /** E2b: o empurrão do tiro, do bote ou do esbarrão; a presa pega repõe fome. */
  esbarrao(quem: Quem, dx: number, dz: number, metros: number): string;
  /** E4b-1: o golpe dela num caçador (fogo, bote, esbarrão, mordida). */
  ferir(quem: Quem, golpe: GolpeDela, fator?: number): string;
}

/** Corpo de um caçador: grupo, corpo, cabeça e (herbívoro) chifres e pata. */
interface CorpoCacador {
  g: THREE.Group;
  corpo: THREE.Mesh;
  cabeca: THREE.Group;
  pata: THREE.Mesh;
  cria: THREE.Mesh[];
  manada: THREE.Mesh[];
  zonaBase: THREE.Mesh;
  zonaCarga: THREE.Mesh;
  zonaLinhaBase: THREE.Mesh;
  zonaLinhaCarga: THREE.Mesh;
  /** Fase do balanço do passo (o ritmo). */
  fase: number;
  px: number;
  pz: number;
}

const COR = {
  carnivoro: { corpo: 0x4a3a30, cabeca: 0x6e231b, cria: 0x5a4a3e },
  herbivoro: { corpo: 0x8b7355, cabeca: 0x6b5640, cria: 0xb49a78 },
};
const COR_ZONA = 0xd41a14;

function montarCacador(scene: THREE.Scene, esp: Especie): CorpoCacador {
  const herb = esp === 'herbivoro';
  const cor = COR[esp];
  const g = new THREE.Group();
  const raio = herb ? 0.42 : 0.3;
  const comp = herb ? 1.0 : 0.8;
  const corpo = new THREE.Mesh(new THREE.CapsuleGeometry(raio, comp, 3, 8), new THREE.MeshLambertMaterial({ color: cor.corpo }));
  corpo.rotation.z = Math.PI / 2;
  const cabeca = new THREE.Group();
  const cab = new THREE.Mesh(
    new THREE.BoxGeometry(herb ? 0.42 : 0.34, herb ? 0.36 : 0.28, herb ? 0.36 : 0.28),
    new THREE.MeshLambertMaterial({ color: cor.cabeca }),
  );
  cab.position.x = herb ? 0.2 : 0.16;
  cabeca.add(cab);
  if (herb) {
    const mat = new THREE.MeshLambertMaterial({ color: 0xe6dcc4 });
    for (const s of [-1, 1]) {
      const chifre = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 6), mat);
      chifre.position.set(0.22, 0.24, s * 0.15);
      chifre.rotation.z = -0.5;
      cabeca.add(chifre);
    }
  }
  cabeca.position.set(comp / 2 + raio * 0.7, 0.12, 0);
  const pata = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.1), new THREE.MeshLambertMaterial({ color: cor.cabeca }));
  pata.position.set(comp / 2, -raio, 0.12);
  g.add(corpo, cabeca, pata);
  g.visible = false;

  const cria: THREE.Mesh[] = [];
  const matCria = new THREE.MeshLambertMaterial({ color: cor.cria });
  for (let k = 0; k < 2; k++) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(herb ? 0.2 : 0.14, 8, 6), matCria);
    f.scale.set(1.4, 0.9, 1);
    f.visible = false;
    cria.push(f);
  }
  const manada: THREE.Mesh[] = [];
  if (herb) {
    const geo = new THREE.CapsuleGeometry(raio * 0.9, comp * 0.9, 3, 8);
    geo.rotateZ(Math.PI / 2);
    const mat = new THREE.MeshLambertMaterial({ color: 0x806a4e });
    for (let k = 0; k < (DC.herbivoro.manada ?? 3); k++) {
      const b = new THREE.Mesh(geo, mat);
      b.visible = false;
      manada.push(b);
    }
  }

  // A zona vermelha: o fundo (a área toda, fraco) e a carga (cresce até encher).
  const matBase = new THREE.MeshBasicMaterial({ color: COR_ZONA, transparent: true, opacity: 0.22, depthTest: false, depthWrite: false });
  const matCarga = new THREE.MeshBasicMaterial({ color: COR_ZONA, transparent: true, opacity: 0.5, depthTest: false, depthWrite: false });
  const disco = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
  const faixa = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
  const zona = (geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => {
    const z = new THREE.Mesh(geo, mat);
    z.renderOrder = 20;
    z.visible = false;
    z.frustumCulled = false;
    return z;
  };
  const c: CorpoCacador = {
    g, corpo, cabeca, pata, cria, manada,
    zonaBase: zona(disco, matBase), zonaCarga: zona(disco, matCarga),
    zonaLinhaBase: zona(faixa, matBase), zonaLinhaCarga: zona(faixa, matCarga),
    fase: 0, px: 0, pz: 0,
  };
  scene.add(g, ...cria, ...manada, c.zonaBase, c.zonaCarga, c.zonaLinhaBase, c.zonaLinhaCarga);
  return c;
}

/** A zona vermelha no chão: o fundo mostra onde o golpe cai; a carga cresce até encher. */
function desenharZona(v: CorpoCacador, z: Zona | null, m: MundoDoPerigo): void {
  const circ = !!z && !z.linha, lin = !!z && z.linha;
  v.zonaBase.visible = v.zonaCarga.visible = circ;
  v.zonaLinhaBase.visible = v.zonaLinhaCarga.visible = lin;
  if (!z) return;
  const u = Math.min(1, z.t / Math.max(z.prep, 0.01));
  if (circ) {
    const y = m.altura(z.x0, z.z0) + 0.06;
    v.zonaBase.position.set(z.x0, y, z.z0);
    v.zonaBase.scale.setScalar(z.raio);
    v.zonaCarga.position.set(z.x0, y + 0.005, z.z0);
    v.zonaCarga.scale.setScalar(Math.max(0.02, z.raio * u));
    return;
  }
  const L = Math.hypot(z.x1 - z.x0, z.z1 - z.z0);
  const ang = -Math.atan2(z.z1 - z.z0, z.x1 - z.x0);
  const y = m.altura((z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2) + 0.06;
  v.zonaLinhaBase.position.set(z.x0, y, z.z0);
  v.zonaLinhaBase.rotation.y = ang;
  v.zonaLinhaBase.scale.set(L, 1, z.raio * 2);
  v.zonaLinhaCarga.position.set(z.x0, y + 0.005, z.z0);
  v.zonaLinhaCarga.rotation.y = ang;
  v.zonaLinhaCarga.scale.set(Math.max(0.02, L * u), 1, z.raio * 2);
}

/**
 * A POSTURA e o RITMO pelo estado (o jogador lê o motivo sem ícone):
 * `baixa` abaixa o corpo, `cabeca` inclina (+ para baixo), `ritmo` é a
 * frequência do balanço do passo, `alto` estica para cima.
 */
function postura(c: Cacador, tempo: number): { baixa: number; cabeca: number; ritmo: number; alto: number; pata: number; tremor: number } {
  const p = { baixa: 0, cabeca: 0, ritmo: 0, alto: 1, pata: 0, tremor: 0 };
  if (c.ataque) {
    // Carregando o golpe: agacha e treme (a emboscada mais rente ao chão).
    p.baixa = c.ataque.emboscada ? 0.5 : 0.3;
    p.cabeca = 0.2;
    p.tremor = 0.03;
    return p;
  }
  switch (c.estado) {
    case 'ronda': p.ritmo = 5; break;
    case 'emboscada': p.baixa = 0.55; p.cabeca = 0.15; p.ritmo = c.t > 4 ? 3 : 0; break;
    case 'perseguir': case 'fugir': p.ritmo = 16; p.cabeca = -0.1; break;
    case 'disputa': p.ritmo = 14; p.cabeca = 0.25; break;
    case 'rodear': p.ritmo = 10; p.cabeca = -0.15; break;
    case 'guardar': p.alto = 1.18; p.cabeca = -0.3; p.ritmo = 3; break;
    case 'aviso': p.cabeca = 0.6; p.pata = Math.sin(tempo * 9); p.ritmo = 0; p.tremor = 0.012; break;
    case 'comer': p.cabeca = 0.7; break;
    case 'vigiar': p.alto = 1.08; p.cabeca = -0.2; break;
    case 'recuar': p.ritmo = c.folego < 0.3 ? 4 : 8; p.cabeca = c.folego < 0.3 ? 0.4 : 0; break;
    case 'descanso': p.cabeca = 0.35; p.ritmo = 0; break;
  }
  return p;
}

export function criarPerigoView(scene: THREE.Scene, sobrevivencia: Sobrevivencia, semente: number): PerigoView {
  const perigo = new Perigo(DEFS, semente);
  const cacadores = new Cacadores(DC, DEFS.predador, semente);

  const predador = new THREE.Group();
  const corpoPred = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.32, 0.8, 3, 8),
    new THREE.MeshLambertMaterial({ color: 0x4a2a24 }),
  );
  corpoPred.rotation.z = Math.PI / 2; // deitada ao longo do x local
  const cabeca = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.3, 0.3),
    new THREE.MeshLambertMaterial({ color: 0x8a1f17 }),
  );
  cabeca.position.set(0.72, 0.12, 0);
  predador.add(corpoPred, cabeca);
  predador.visible = false;

  const presa = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xd8c08a }),
  );
  presa.scale.set(1.3, 0.9, 1);
  presa.visible = false;
  scene.add(predador, presa);

  const vistas: Record<Especie, CorpoCacador> = {
    carnivoro: montarCacador(scene, 'carnivoro'),
    herbivoro: montarCacador(scene, 'herbivoro'),
  };

  let tempo = 0;
  const pedidos = new Set<Especie>();

  const desenharCacador = (esp: Especie, c: Cacador | null, dt: number, m: MundoDoPerigo): void => {
    const v = vistas[esp];
    v.g.visible = !!c && c.estado !== 'ausente';
    for (const f of v.cria) f.visible = false;
    for (const b of v.manada) b.visible = false;
    desenharZona(v, c && c.estado !== 'ausente' ? c.ataque : null, m);
    if (!c || c.estado === 'ausente') return;
    const herb = esp === 'herbivoro';
    const p = postura(c, tempo);
    const movendo = Math.hypot(c.x - v.px, c.z - v.pz) > 0.002;
    v.px = c.x;
    v.pz = c.z;
    v.fase += dt * (movendo ? Math.max(p.ritmo, 4) : p.ritmo);
    const pulo = Math.abs(Math.sin(v.fase)) * (p.ritmo >= 10 ? 0.12 : 0.05) * (movendo || p.ritmo > 0 ? 1 : 0);
    // O salto: o arco no ar durante o golpe.
    const arco = c.golpeT > 0 && c.golpeTipo === 'salto' ? Math.sin(Math.PI * (1 - c.golpeT / DC.ataques.golpe_s)) * 0.9 : 0;
    const alturaBase = herb ? 0.46 : 0.34;
    const tremor = p.tremor ? Math.sin(tempo * 60) * p.tremor : 0;
    v.g.position.set(c.x + tremor, m.altura(c.x, c.z) + alturaBase * (1 - p.baixa) + pulo + arco, c.z);
    v.g.rotation.y = -c.rumo;
    v.g.scale.set(1, (1 - p.baixa * 0.5) * p.alto, 1);
    v.cabeca.rotation.z = -p.cabeca;
    v.pata.rotation.z = p.pata * 0.6;
    // Cria (filhotes) no lugar; a manada do herbívoro em volta dele.
    if (c.cria) {
      v.cria.forEach((f, k) => {
        const a = k * Math.PI + tempo * 0.2;
        const x = c.lugar.x + Math.cos(a) * 0.7, z = c.lugar.z + Math.sin(a) * 0.7;
        f.position.set(x, m.altura(x, z) + 0.14, z);
        f.rotation.y = -a;
        f.visible = true;
      });
    }
    v.manada.forEach((b, k) => {
      const a = (k / v.manada.length) * Math.PI * 2 + tempo * 0.05;
      const r = 2.2 + k * 0.7;
      const x = c.lugar.x + Math.cos(a) * r, z = c.lugar.z + Math.sin(a) * r;
      b.position.set(x, m.altura(x, z) + 0.42 + Math.abs(Math.sin(tempo * 1.3 + k)) * 0.02, z);
      b.rotation.y = -(a + Math.PI / 2);
      b.visible = true;
    });
  };

  return {
    quadro(dt, j, m) {
      tempo += dt;
      const ligada = sobrevivencia.ligada() && !sobrevivencia.morta();
      const novos = CACADORES_TESTE.novos;
      perigo.semPredador = novos;
      const r = passoDoPerigo(ligada, perigo, dt, sobrevivencia.relogio(), j, m);
      if (r.dano > 0 && r.causa) sobrevivencia.ferir(r.dano, r.causa);
      if (r.fome > 0) sobrevivencia.reporFome(r.fome);
      let golpe: GolpeNaCriatura | null = null;
      if (!ligada || !novos) cacadores.limpar();
      else {
        const jc = {
          x: j.x, z: j.z, noAr: j.noAr, escondido: j.escondido, dieta: sobrevivencia.dieta(), corridaMax: j.corridaMax,
          comida: perigo.presa ? { x: perigo.presa.x, z: perigo.presa.z } : null,
        };
        for (const esp of pedidos) cacadores.trazer(esp, jc, m);
        pedidos.clear();
        const rc = cacadores.passo(dt, sobrevivencia.relogio(), jc, m);
        if (rc.dano > 0) sobrevivencia.ferir(rc.dano, 'predador');
        if (rc.comeuPresa) perigo.presa = null;
        golpe = rc.golpe;
      }

      const p = perigo.predador;
      predador.visible = !!p;
      if (p) {
        predador.position.set(p.x, m.altura(p.x, p.z) + 0.34, p.z);
        predador.rotation.y = -p.rumo;
      }
      const s = perigo.presa;
      presa.visible = !!s;
      if (s) {
        const pulo = s.estado === 'vagando' ? 0 : Math.abs(Math.sin(tempo * 12)) * 0.15;
        presa.position.set(s.x, m.altura(s.x, s.z) + 0.18 + pulo, s.z);
        presa.rotation.y = -s.rumo;
      }
      for (const esp of ESPECIES) desenharCacador(esp, cacadores.bichos[esp], dt, m);
      return golpe;
    },
    estado: () => ({ ...perigo.estado(), cacadores: CACADORES_TESTE.novos ? cacadores.estado() : 'antigo' }),
    rosnado(x, z) {
      const d = DEFS.predador;
      return cacadores.rosnado(x, z, d.raio_rosnado_m ?? 6, d.pausa_rosnado_s ?? 1.5) || perigo.rosnado(x, z);
    },
    chamar() {
      perigo.proxPresa = 0;
      if (CACADORES_TESTE.novos) pedidos.add('carnivoro');
      else perigo.proxPredador = 0;
    },
    predadorPerto() {
      if (CACADORES_TESTE.novos) pedidos.add('carnivoro');
      else perigo.predadorPerto();
    },
    trazer(esp) {
      if (!CACADORES_TESTE.novos || !sobrevivencia.ligada()) return false;
      pedidos.add(esp);
      return true;
    },
    bicho: (quem) => {
      const b = quem === 'predador' ? perigo.predador : quem === 'presa' ? perigo.presa : cacadores.bichos[quem];
      if (!b || ('estado' in b && b.estado === 'ausente')) return null;
      return { x: b.x, z: b.z };
    },
    esbarrao(quem, dx, dz, metros) {
      if (quem === 'carnivoro' || quem === 'herbivoro') {
        const c = cacadores.bichos[quem];
        const l = Math.hypot(dx, dz);
        if (c && l > 1e-6) c.empurrao = { x: (dx / l) * metros, z: (dz / l) * metros };
        return c ? `${quem}:esbarrado` : '';
      }
      const r = perigo.esbarrao(quem, dx, dz, metros);
      if (r === 'presa:pega') sobrevivencia.reporFome(DEFS.presa.fome);
      return r;
    },
    ferir(quem, golpe, fator = 1) {
      if (quem !== 'carnivoro' && quem !== 'herbivoro') return '';
      return cacadores.ferir(quem, golpe, 0, 0, 0, fator);
    },
  };
}

/** Teste (⚙ › SOBREVIVÊNCIA): o motivo forçado, em ciclo NATURAL → FOME → TERRITÓRIO → DISPUTA → CRIA. */
export function proximoMotivo(m: Motivo | null): Motivo | null {
  const ordem: (Motivo | null)[] = [null, 'fome', 'territorio', 'disputa', 'cria'];
  return ordem[(ordem.indexOf(m) + 1) % ordem.length];
}

export function rotuloMotivo(m: Motivo | null): string {
  return m === null ? 'NATURAL' : m === 'territorio' ? 'TERRITÓRIO' : m.toUpperCase();
}
