/** Selos locais de hidrografia: bacia e afluente, independentes de janela.
 * Cada região de 128 células pode ter um lago numa baixada e um afluente curto
 * que vem de terreno mais alto. A mesma função analítica corta o leito, informa
 * o nível fixo e a direção do fluxo, tanto na malha como na grade da água.
 * Não é enchimento global de bacias nem uma rede de rios até o mar.
 */
import { inicioDoMundo, SEMENTE_MUNDO } from './campo';
import { hash2 } from './ruido';

export interface AguaFixa {
  nivel: number;
  direcao: { x: number; y: number };
  tipo: 'lago' | 'rio';
}
export interface SeloAgua {
  x: number;
  z: number;
  nivel: number;
  /** Fonte do afluente, em terreno mais alto. */
  fonteX: number;
  fonteZ: number;
  /** Altura superficial da nascente. */
  fonteNivel: number;
}

const PASSO = 128;
const RAIO_LAGO = 4.5;
const RAIO_LEITO = 1.65;
/** Alcance de um selo regional: deslocamento da baixada + afluente + leito. */
const RAIO_BUSCA = 26;
/** Alcance do selo do início, medido do PONTO de início (lago até 20 + afluente). */
const RAIO_INICIO = 40;
const cache = new Map<string, SeloAgua | null>();
const inicios = new Map<number, [number, number]>();

function inicio(semente: number): [number, number] {
  let pos = inicios.get(semente);
  if (!pos) {
    pos = inicioDoMundo(semente);
    inicios.set(semente, pos);
  }
  return pos;
}

/** Uma posição candidata por região; não requer calcular relevo. */
function candidato(gx: number, gz: number, semente: number): [number, number] {
  return [
    gx * PASSO + PASSO / 2 + (hash2(gx, gz, semente + 3801) - 0.5) * 54,
    gz * PASSO + PASSO / 2 + (hash2(gx, gz, semente + 4013) - 0.5) * 54,
  ];
}

/** O selo parte do terreno SEM água: não há recursão ao cortar o leito. */
function preparar(
  x: number, z: number, semente: number, base: (x: number, z: number, semente: number) => number,
  obrigatorio: boolean,
): SeloAgua | null {
  let bx = x, bz = z, menor = Infinity;
  // Escolhe uma baixada da vizinhança (não o centro geométrico sorteado).
  for (let iz = -2; iz <= 2; iz++) for (let ix = -2; ix <= 2; ix++) {
    const px = x + ix * 2, pz = z + iz * 2;
    const h = base(px, pz, semente);
    if (h > 0.35 && h < menor) { bx = px; bz = pz; menor = h; }
  }
  if (!Number.isFinite(menor) && obrigatorio) {
    // Uma semente pode colocar a clareira numa faixa estreita de costa: procura
    // a baixada num anel AO REDOR do início (qualquer lado), longe o bastante
    // para não afogar o ponto de aparição; o anel de 5 a 7 é a última reserva.
    const [sx, sz] = inicio(semente);
    for (const [r0, r1] of [[7, 19.5], [5, 7]] as const) {
      for (let iz = -13; iz <= 13; iz++) for (let ix = -13; ix <= 13; ix++) {
        const px = sx + ix * 1.5, pz = sz + iz * 1.5;
        const dist = Math.hypot(px - sx, pz - sz);
        if (dist < r0 || dist >= r1) continue;
        const h = base(px, pz, semente);
        if (h > 0.35 && h < menor) { bx = px; bz = pz; menor = h; }
      }
      if (Number.isFinite(menor)) break;
    }
  }
  if (!Number.isFinite(menor)) return null;
  if (!obrigatorio && (menor > 5 || hash2(Math.floor(x), Math.floor(z), semente + 4109) > 0.68)) return null;
  let borda = Infinity;
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI * 2 / 12;
    borda = Math.min(borda, base(bx + 4.3 * Math.cos(a), bz + 4.3 * Math.sin(a), semente));
  }
  // A lâmina fica sob o aro, ou ligeiramente acima do mar se o início for
  // costeiro; a borda visual é a interseção com o relevo, não um círculo pintado.
  const nivel = Math.max(0.34, Math.min(menor + 0.08, borda - 0.025));
  let fonteX = bx + 13, fonteZ = bz + 8, maior = -Infinity;
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI * 2 / 12;
    const px = bx + 16 * Math.cos(a), pz = bz + 16 * Math.sin(a);
    const h = base(px, pz, semente);
    // Não passar o afluente por cima da clareira de início.
    const [sx, sz] = inicio(semente);
    if (obrigatorio && Math.hypot(px - sx, pz - sz) < 12) continue;
    if (h > maior) { maior = h; fonteX = px; fonteZ = pz; }
  }
  if (maior <= nivel + 0.08) return { x: bx, z: bz, nivel, fonteX: bx, fonteZ: bz, fonteNivel: nivel };
  return { x: bx, z: bz, nivel, fonteX, fonteZ, fonteNivel: Math.min(maior - 0.05, nivel + 0.8) };
}

function selo(gx: number, gz: number, semente: number, base: (x: number, z: number, semente: number) => number): SeloAgua | null {
  const chave = `${semente}:${gx}:${gz}`;
  if (cache.has(chave)) return cache.get(chave)!;
  const [x, z] = candidato(gx, gz, semente);
  const [sx, sz] = inicio(semente);
  const novo = Math.hypot(x - sx, z - sz) < RAIO_INICIO + RAIO_BUSCA
    ? null // o selo garantido do início tem prioridade nesta região
    : preparar(x, z, semente, base, false);
  if (cache.size > 128) cache.clear();
  cache.set(chave, novo);
  return novo;
}

/** Selos que podem afetar o ponto; nenhum depende do canto da janela. */
function proximos(
  x: number, z: number, semente: number, base: (x: number, z: number, semente: number) => number,
): SeloAgua[] {
  const [sx, sz] = inicio(semente);
  const out: SeloAgua[] = [];
  if (Math.abs(x - sx) < RAIO_INICIO && Math.abs(z - sz) < RAIO_INICIO) {
    const key = `${semente}:inicio`;
    if (!cache.has(key)) cache.set(key, preparar(sx + 11, sz + 7, semente, base, true));
    const especial = cache.get(key);
    if (especial) out.push(especial);
  }
  const gx = Math.floor(x / PASSO), gz = Math.floor(z / PASSO);
  for (let iz = gz - 1; iz <= gz + 1; iz++) for (let ix = gx - 1; ix <= gx + 1; ix++) {
    const [cx, cz] = candidato(ix, iz, semente);
    if (Math.abs(x - cx) > RAIO_BUSCA || Math.abs(z - cz) > RAIO_BUSCA) continue;
    const item = selo(ix, iz, semente, base);
    if (item) out.push(item);
  }
  return out;
}

/** No afluente, aproximação pela linha da fonte ao lago com meandro suave. */
function canal(s: SeloAgua, x: number, z: number): { distancia: number; nivel: number; dx: number; dz: number } {
  const vx = s.x - s.fonteX, vz = s.z - s.fonteZ;
  const len2 = vx * vx + vz * vz;
  if (len2 < 1) return { distancia: Infinity, nivel: s.nivel, dx: 0, dz: 0 };
  const t = Math.max(0, Math.min(1, ((x - s.fonteX) * vx + (z - s.fonteZ) * vz) / len2));
  const curvatura = Math.sin(t * Math.PI * 2) * 1.1 + Math.sin(t * Math.PI * 4) * 0.36;
  const curvaX = s.fonteX + vx * t - vz / Math.sqrt(len2) * curvatura;
  const curvaZ = s.fonteZ + vz * t + vx / Math.sqrt(len2) * curvatura;
  return {
    distancia: Math.hypot(x - curvaX, z - curvaZ),
    nivel: s.fonteNivel + (s.nivel - s.fonteNivel) * t,
    dx: vx / Math.sqrt(len2), dz: vz / Math.sqrt(len2),
  };
}

/** Retorna o chão escavado e, se houver lâmina, o nível fixo local. */
export function aguaSeloEm(
  x: number, z: number, semente: number = SEMENTE_MUNDO,
  base: (x: number, z: number, semente: number) => number,
): { chao: number; agua: AguaFixa | null } {
  const original = base(x, z, semente);
  let chao = original;
  let agua: AguaFixa | null = null;
  if (original <= 0.28) return { chao, agua };
  for (const s of proximos(x, z, semente, base)) {
    const r = Math.hypot(x - s.x, z - s.z);
    if (r < RAIO_LAGO) {
      const k = Math.max(0, 1 - (r / RAIO_LAGO) ** 2) ** 2;
      chao = Math.min(chao, original - Math.max(0, original - (s.nivel - 0.32)) * k);
      if (r < 4.2 && chao < s.nivel - 0.008) {
        agua = { nivel: s.nivel, direcao: { x: 0, y: 0 }, tipo: 'lago' };
      }
    }
    const c = canal(s, x, z);
    if (c.distancia < RAIO_LEITO) {
      const k = Math.max(0, 1 - (c.distancia / RAIO_LEITO) ** 2) ** 2;
      chao = Math.min(chao, original - Math.max(0, original - (c.nivel - 0.23)) * k);
      if (c.distancia < 1.15 && chao < c.nivel - 0.008 && !agua) {
        agua = { nivel: c.nivel, direcao: { x: c.dx, y: c.dz }, tipo: 'rio' };
      }
    }
  }
  return { chao, agua };
}

/** Rejeição conservadora de chunks sem lago nem afluente (sem amostrar vértices). */
export function seloPodeTocarArea(
  x0: number, z0: number, largura: number, altura: number, semente: number,
): boolean {
  const x1 = x0 + largura, z1 = z0 + altura;
  const [sx, sz] = inicio(semente);
  if (sx >= x0 - RAIO_INICIO && sx <= x1 + RAIO_INICIO &&
      sz >= z0 - RAIO_INICIO && sz <= z1 + RAIO_INICIO) return true;
  // O candidato pode sofrer jitter de ±27 dentro da região de 128.
  const margem = RAIO_BUSCA + 27;
  for (let gz = Math.floor((z0 - margem) / PASSO); gz <= Math.floor((z1 + margem) / PASSO); gz++) {
    for (let gx = Math.floor((x0 - margem) / PASSO); gx <= Math.floor((x1 + margem) / PASSO); gx++) {
      const [cx, cz] = candidato(gx, gz, semente);
      if (cx >= x0 - RAIO_BUSCA && cx <= x1 + RAIO_BUSCA &&
          cz >= z0 - RAIO_BUSCA && cz <= z1 + RAIO_BUSCA) return true;
    }
  }
  return false;
}

/** Leitura barata do nível fixo: fora dos selos não amostra o relevo. */
export function aguaFixaSeloEm(
  x: number, z: number, semente: number,
  base: (x: number, z: number, semente: number) => number,
): AguaFixa | null {
  if (!seloPodeTocarArea(x, z, 0, 0, semente) || !proximos(x, z, semente, base).length) return null;
  return aguaSeloEm(x, z, semente, base).agua;
}

/** Consulta determinística de um candidato regional (diagnóstico/calibração). */
export function seloDaRegiao(
  gx: number, gz: number, semente: number,
  base: (x: number, z: number, semente: number) => number,
): SeloAgua | null {
  return selo(gx, gz, semente, base);
}

/** Selo garantido perto do início, útil também para testes de nascimento. */
export function seloDoInicio(semente: number, base: (x: number, z: number, semente: number) => number): SeloAgua | null {
  const [x, z] = inicio(semente);
  return preparar(x + 11, z + 7, semente, base, true);
}
