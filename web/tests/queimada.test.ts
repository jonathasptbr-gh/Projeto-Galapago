/** A queimada fora da janela: o que se viu volta como foi, e o fogo que ficou longe segue por alto. */
import { describe, expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { AMBIENTE_NEUTRO, CAMADAS, Fogo, fichaDaCelula, rebrotaPorAlto, type AmbienteFogo, type BiomaFogo } from '../src/sim/fogo';
import { PADRAO_LONGE, Queimada } from '../src/sim/queimada';
import { Rng } from '../src/sim/rng';

const L = 48, DT = 0.1, SEMENTES = [42, 7, 1234, 99];
const VERAO: AmbienteFogo = { ...AMBIENTE_NEUTRO, secura: 0.9, crescimento: 1, dias: 0 }, VERDE: AmbienteFogo = { ...VERAO, secura: 0.3 }, CHUVA: AmbienteFogo = { ...VERAO, chuva: 0.9, secura: 0.45 };
const REBROTA = CAMADAS.map((k) => fogoJson.camadas[k].rebrota_dias) as [number, number, number];

/** Um mundo de campo, com árvore a cada cinco células, e a faixa de outro bioma nas colunas `faixa`. */
class MundoDeTeste {
  fogo: Fogo;
  queimada = new Queimada(fogoJson);
  constructor(readonly semente: number, origem: [number, number] = [0, 0], readonly faixa: { bioma: BiomaFogo; de: number; ate: number } | null = null) {
    this.fogo = this.grade(origem);
  }
  grade([ox, oz]: [number, number]): Fogo {
    const f = new Fogo(L, L, [ox, oz], this.semente, fogoJson), q = this.faixa;
    for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
      const naFaixa = q && ox + x >= q.de && ox + x <= q.ate;
      f.definirCelula({ x, y }, fichaDaCelula(naFaixa ? q.bioma : 'campo', !naFaixa && (ox + x) % 5 === 0 && (oz + y) % 5 === 0 ? 'mata' : null, false, fogoJson));
    }
    return f;
  }
  ir(ox: number, oz = 0): void {
    const antes = this.fogo;
    this.fogo = this.grade([ox, oz]);
    this.fogo.copiarSobreposicaoDe(antes, ox - antes.origem[0], oz - antes.origem[1]);
    this.queimada.sair(antes, this.fogo);
    this.queimada.entrar(this.fogo, antes);
  }
  correr(s: number, amb = VERAO, dt = DT): void {
    for (let t = 0; t < s; t += dt) { this.fogo.passo(dt, amb); this.queimada.passo(this.fogo, amb); }
  }
  /** Até nada mais arder à vista. */
  apagar(amb = VERAO): void {
    while (this.fogo.temQuentes || this.fogo.brasas.voando.length) this.correr(5, amb);
  }
  acender(x: number, z: number, amb = VERAO): boolean {
    return this.fogo.acender({ x: x - this.fogo.origem[0], y: z - this.fogo.origem[1] }, amb);
  }
  /** O que há em cada célula, do jeito que se vê. */
  foto(): Record<string, number[]> {
    const f = this.fogo, out: Record<string, number[]> = {};
    for (let i = 0; i < L * L; i++) if (f.queimado[i] > 0) out[`${f.origem[0] + (i % L)},${f.origem[1] + Math.floor(i / L)}`] = [...CAMADAS.map((k) => f.resta[k][i]), f.queimado[i], Number(f.calor[i] > 0)];
    return out;
  }
  tocadas(x0 = -1e9, x1 = 1e9): number {
    return Object.keys(this.foto()).filter((k) => { const x = Number(k.split(',')[0]); return x >= x0 && x <= x1; }).length;
  }
}
const perto = (a: Record<string, number[]>, b: Record<string, number[]>, erro: number): void => {
  expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
  for (const k of Object.keys(a)) a[k].forEach((v, c) => expect(Math.abs(v - b[k][c]), k).toBeLessThanOrEqual(erro));
};
/** Um fogo pequeno, no verde, já apagado. */
const apagado = (s: number): MundoDeTeste => { const m = new MundoDeTeste(s); m.acender(24, 24, VERDE); m.acender(20, 20, VERDE); m.apagar(VERDE); expect(m.fogo.queimando()).toBe(0); return m; };

it('o JSON e a reserva são os mesmos números', () => expect(fogoJson.longe).toEqual(PADRAO_LONGE.longe));

describe('o que o jogador viu queimar', () => {
  it.each(SEMENTES)('volta exatamente como foi, de longe e de passagem (semente %i)', (s) => {
    const m = apagado(s), antes = m.foto();
    expect(Object.keys(antes).length).toBeGreaterThan(15);
    m.ir(640, -320);
    expect(m.foto()).toEqual({});
    m.ir(0);
    perto(antes, m.foto(), 1e-6);
    // Metade sai, metade fica.
    m.ir(16);
    m.ir(16, 32);
    m.ir(0);
    perto(antes, m.foto(), 1e-6);
  });

  it.each(SEMENTES)('o fogo que passou de uma janela para a outra segue por alto quando sai da segunda (semente %i)', (s) => {
    const [direto, passou] = [new MundoDeTeste(s), new MundoDeTeste(s)];
    for (const m of [direto, passou]) {
      m.acender(26, 24);
      m.correr(50);
      if (m === passou) { m.ir(16, 0); m.ir(0); }
      const antes = m.tocadas();
      m.ir(640);
      m.correr(250);
      m.ir(0);
      expect(m.tocadas()).toBeGreaterThan(antes * 2);
    }
    // As brasas no ar não são as mesmas: a borda muda um pouco.
    expect(Math.abs(passou.tocadas() / direto.tocadas() - 1)).toBeLessThan(0.02);
  });

  it.each(SEMENTES)('fora dali rebrota como se ela tivesse ficado (semente %i)', (s) => {
    for (const dias of [1, 4, 9, 20]) {
      const ficou = apagado(s), saiu = apagado(s), passa = (m: MundoDeTeste): void => m.correr(20, { ...VERDE, crescimento: 1.5, dias: (dias * DT) / 20 / 1.5 });
      saiu.ir(640);
      passa(ficou);
      passa(saiu);
      saiu.ir(0);
      perto(ficou.foto(), saiu.foto(), 0.03);
    }
  });

  it('a conta de uma vez é a dos passos pequenos, de qualquer ponto de partida', () => {
    const r = new Rng(5);
    for (let k = 0; k < 40; k++) {
      const de = [r.next(), r.next(), r.next()] as [number, number, number], dias = r.next() * 40;
      let aos = de;
      for (let p = 0; p < 4000; p++) aos = rebrotaPorAlto(aos, dias / 4000, REBROTA);
      rebrotaPorAlto(de, dias, REBROTA).forEach((v, c) => expect(v).toBeCloseTo(aos[c], 2));
    }
  });

  it('a cratera feita depois continua terra nua, e a queimada não volta nela', () => {
    const m = apagado(42);
    m.ir(640);
    const nua = m.grade([0, 0]);
    nua.removerCombustivel({ x: 24, y: 24 }, true);
    m.queimada.entrar(nua, m.fogo);
    expect(nua.queimado[24 * L + 24]).toBe(0);
    expect(nua.queimado[20 * L + 20]).toBeGreaterThan(0);
  });

  it('a árvore queimada que ficou de pé no aterro volta sem copa', () => {
    const m = new MundoDeTeste(42), i = 25 * L + 25;
    m.acender(25, 25, VERDE);
    m.correr(300, VERDE);
    const copa = m.fogo.resta.arvore[i];
    expect(copa).toBeLessThan(0.1);
    m.fogo.removerCombustivel({ x: 25, y: 25 }, true, true);
    const grade = m.grade.bind(m);
    m.grade = (o) => { const f = grade(o); if (o[0] === 0) f.removerCombustivel({ x: 25, y: 25 }, true, true); return f; };
    m.ir(640);
    m.ir(0);
    expect(m.fogo.exposta[i]).toBe(1);
    expect(m.fogo.resta.arvore[i]).toBeCloseTo(copa, 5);
  });
});

describe('o fogo que ficou longe', () => {
  it.each(SEMENTES)('no mato seco seguiu, tanto quanto teria seguido de verdade, e a mesma volta dá o mesmo (semente %i)', (s) => {
    for (const fora of [150, 300, 600]) {
      const [vivo, a, b] = [0, 1, 2].map(() => { const m = new MundoDeTeste(s); m.acender(24, 24); m.correr(120); return m; });
      const antes = a.tocadas();
      vivo.correr(fora);
      for (const m of [a, b]) { m.ir(640); m.correr(fora); m.ir(0); }
      expect(a.foto()).toEqual(b.foto());
      expect(a.tocadas()).toBeGreaterThan(antes);
      expect(a.tocadas() / vivo.tocadas(), `${fora} s`).toBeGreaterThan(0.8);
      expect(a.tocadas() / vivo.tocadas(), `${fora} s`).toBeLessThan(1.25);
      // A frente ainda arde na volta, enquanto há o que queimar.
      if (fora < 600) expect(a.fogo.queimando()).toBeGreaterThan(0);
    }
  });

  it.each(SEMENTES)('acaba: dias depois tudo queimou e já rebrota por igual, e nada arde (semente %i)', (s) => {
    const m = new MundoDeTeste(s);
    m.acender(24, 24);
    m.correr(120);
    m.ir(640);
    m.correr(4000);
    m.correr(400, { ...VERAO, dias: (6 * DT) / 400 });
    m.ir(0);
    expect(m.fogo.queimando()).toBe(0);
    // Com seis dias o capim voltou e o arbusto está no meio: a marca ainda se vê em quase tudo.
    expect(m.tocadas()).toBeGreaterThan(0.9 * L * L);
    const f = m.fogo, i = 5 * L + 6, j = 24 * L + 26;
    expect(f.resta.capim[i]).toBeCloseTo(f.carga.capim[i], 5);
    expect(Math.abs(f.resta.arbusto[i] - f.resta.arbusto[j])).toBeLessThan(0.02);
  });

  it('no mato verde não vai adiante, e o que ardia acaba de queimar', () => {
    const m = new MundoDeTeste(7);
    m.acender(24, 24, VERDE);
    m.correr(60, VERDE);
    const antes = Object.keys(m.foto()).sort();
    expect(m.fogo.queimando()).toBeGreaterThan(0);
    m.ir(640);
    m.correr(300, VERDE);
    m.ir(0);
    expect(m.fogo.queimando()).toBe(0);
    expect(Object.keys(m.foto()).sort()).toEqual(antes);
  });

  it.each(['agua', 'margem'] as const)('para em %s', (bioma) => {
    const m = new MundoDeTeste(42, [0, 0], { bioma, de: 32, ate: 35 });
    m.acender(24, 24);
    m.correr(50);
    m.ir(640);
    m.correr(4000);
    m.ir(0);
    expect(m.tocadas(0, 31)).toBeGreaterThan(0.95 * 32 * L);
    expect(m.tocadas(32)).toBe(0);
  });

  it('a chuva o para onde ele estava, e o sol de depois não o acende de novo', () => {
    const [seco, molhado] = [false, true].map((chove) => {
      const m = new MundoDeTeste(42);
      m.acender(24, 24);
      m.correr(120);
      m.ir(640);
      m.correr(80);
      if (chove) m.correr(5, CHUVA);
      m.correr(600);
      m.ir(0);
      return m;
    });
    expect(molhado.fogo.queimando()).toBe(0);
    expect(molhado.tocadas()).toBeLessThan(0.6 * seco.tocadas());
    const ficou = molhado.tocadas();
    molhado.correr(300);
    expect(molhado.tocadas()).toBe(ficou);
  });

  it.each(SEMENTES)('que chegou à borda da janela segue no mato que entra depois (semente %i)', (s) => {
    const m = new MundoDeTeste(s);
    m.acender(40, 24);
    m.correr(600);
    expect(m.tocadas(47, 47)).toBeGreaterThan(20);
    m.ir(16);
    expect(m.tocadas(48, 63)).toBeGreaterThan(100);
    // Janela a janela, a frente não passa de onde o tempo dá.
    m.ir(32);
    m.ir(48);
    m.ir(64);
    m.ir(80);
    expect(m.tocadas(40 + 80)).toBe(0);
  });

  /** O que ela viu inteiro na janela 0 ao sair: tudo o que tem o que queimar e não queimou. */
  const inteiras = (m: MundoDeTeste): string[] => { const f = m.foto(); return Array.from({ length: L * L }, (_, i) => `${i % L},${Math.floor(i / L)}`).filter((k) => !f[k]); };
  const queimaram = (m: MundoDeTeste, antes: string[]): number => { const f = m.foto(); return antes.filter((k) => f[k]).length; };
  const OUTONO: AmbienteFogo = { ...VERAO, secura: 0.6 };

  it.each(SEMENTES)('o que ela viu escapar escapou: a mata que só seca depois não queima na volta, nem de longe, nem ao abrir (semente %i)', (s) => {
    const novo = (): MundoDeTeste => { const m = new MundoDeTeste(s, [0, 0], { bioma: 'floresta', de: 24, ate: 200 }); m.acender(12, 24, OUTONO); m.apagar(OUTONO); return m; };
    const m = novo(), antes = inteiras(m);
    expect(m.fogo.queimando()).toBe(0);
    expect(antes.length).toBeGreaterThan(0.4 * L * L);
    m.correr(100);
    const texto = m.queimada.texto(m.fogo);
    m.ir(640);
    m.correr(2000);
    m.ir(0);
    expect(queimaram(m, antes)).toBe(0);
    const n = new MundoDeTeste(s, [0, 0], m.faixa);
    n.queimada.ler(texto, n.fogo);
    n.queimada.entrar(n.fogo, null);
    n.correr(50);
    expect(queimaram(n, antes)).toBe(0);
    // Ao andar, a mata que entra também não: na hora em que o campo ao lado ardeu, ela estava verde.
    const a = novo();
    a.correr(100);
    a.ir(16);
    expect(a.tocadas(28)).toBe(0);
  });

  it.each(SEMENTES)('o fogo que a água apagou não volta a andar (semente %i)', (s) => {
    const m = new MundoDeTeste(s);
    m.acender(40, 24);
    // Chegou à borda? Então o que ardeu do lado de fora é outro fogo, e pode voltar: aqui ele não chega.
    m.correr(60);
    expect(m.tocadas(47)).toBe(0);
    const cheia = { largura: L, altura: L, umidade: new Float32Array(L * L).fill(1), agua: new Float32Array(L * L) } as never;
    for (let t = 0; t < 5; t += DT) { m.fogo.passo(DT, VERAO, cheia); m.queimada.passo(m.fogo, VERAO); }
    m.correr(200);
    expect(m.fogo.queimando()).toBe(0);
    const antes = inteiras(m);
    m.ir(640);
    m.correr(3000);
    m.ir(0);
    expect(queimaram(m, antes)).toBe(0);
  });

  const ALAGA = { largura: L, altura: L, umidade: new Float32Array(L * L).fill(1), agua: new Float32Array(L * L) } as never;
  const alagar = (m: MundoDeTeste, s: number): void => { for (let t = 0; t < s; t += DT) { m.fogo.passo(DT, VERAO, ALAGA); m.queimada.passo(m.fogo, VERAO); } expect(m.fogo.queimando()).toBe(0); };

  it.each(SEMENTES)('o fogo que a água apagou não volta a andar por ela dar uns passos (semente %i)', (s) => {
    const m = new MundoDeTeste(s);
    m.acender(29, 24);
    m.correr(60);
    // (até a última brasa no ar cair no molhado)
    alagar(m, 4);
    const antes = inteiras(m);
    m.ir(-16);
    m.correr(50);
    // Quem grava e abre noutro lugar também não o esquece.
    m.ir(640);
    const n = new MundoDeTeste(s, [640, 0]);
    n.queimada.ler(m.queimada.texto(m.fogo), n.fogo);
    n.queimada.entrar(n.fogo, null);
    n.ir(0);
    expect(queimaram(n, antes)).toBe(0);
    for (const x of [-48, -32, -48, 640, -48, -32, -16, 0]) { m.ir(x); m.correr(1); }
    expect(queimaram(m, antes)).toBe(0);
  });

  it.each(SEMENTES)('o que ela viu inteiro debaixo de chuva não aparece queimado na volta seca (semente %i)', (s) => {
    const m = new MundoDeTeste(s);
    m.acender(40, 24);
    m.correr(600);
    m.correr(30, CHUVA);
    expect(m.fogo.queimando()).toBe(0);
    // A faixa nova entra molhada: nada nela queimou.
    const antes = m.fogo, vista = m.grade([16, 0]);
    vista.copiarSobreposicaoDe(antes, 16, 0);
    m.queimada.sair(antes, vista);
    m.queimada.entrar(vista, antes, ALAGA);
    m.fogo = vista;
    expect(m.tocadas(48)).toBe(0);
    m.correr(50);
    m.ir(640);
    m.correr(200);
    m.ir(16);
    expect(m.tocadas(48)).toBe(0);
  });

  it('nem depois de muitas idas e voltas, nem de abrir o jogo muitas vezes', () => {
    const novo = (): MundoDeTeste => { const m = new MundoDeTeste(42, [0, 0], { bioma: 'floresta', de: 24, ate: 200 }); m.acender(12, 4, OUTONO); m.apagar(OUTONO); m.correr(100); return m; };
    const m = novo(), antes = inteiras(m);
    for (let k = 0; k < 90; k++) { m.ir(0, 16); m.correr(0.2); m.ir(0); m.correr(0.2); }
    expect(queimaram(m, antes)).toBe(0);
    let t = novo().queimada.texto(novo().fogo), n = m;
    for (let k = 0; k < 90; k++) { n = new MundoDeTeste(42, [0, 0], m.faixa); n.queimada.ler(t, n.fogo); n.queimada.entrar(n.fogo, null); n.correr(0.2); t = n.queimada.texto(n.fogo); }
    n.ir(640);
    n.ir(0);
    expect(queimaram(n, antes)).toBe(0);
  });

  it.each(SEMENTES)('o que se apagou na borda da janela fica apagado e como estava, na volta e ao abrir (semente %i)', (s) => {
    const m = new MundoDeTeste(s);
    m.acender(46, 24);
    m.correr(25);
    alagar(m, 1);
    // (a marca no chão se acerta no primeiro instante de rebrota)
    m.correr(2, { ...VERDE, dias: 1e-6 });
    const antes = m.foto(), n = new MundoDeTeste(s);
    expect(m.tocadas(47)).toBeGreaterThan(0);
    n.queimada.ler(m.queimada.texto(m.fogo), n.fogo);
    n.queimada.entrar(n.fogo, null);
    m.ir(-640);
    m.ir(0);
    for (const q of [m, n]) {
      expect(q.fogo.queimando()).toBe(0);
      perto(antes, q.foto(), 0.02);
      q.correr(400);
      expect(Object.keys(q.foto()).sort()).toEqual(Object.keys(antes).sort());
    }
  });

  it.each(SEMENTES)('o incêndio velho não apaga a queimada nova da mesma borda (semente %i)', (s) => {
    const m = new MundoDeTeste(s);
    m.acender(40, 24);
    m.correr(50);
    // Ela sai com ele aceso, e volta logo.
    m.ir(640);
    m.ir(0);
    m.correr(2000);
    m.correr(100, { ...VERDE, dias: (90 * DT) / 100 });
    expect(m.tocadas()).toBe(0);
    m.acender(46, 24, VERDE);
    m.correr(300, VERDE);
    const antes = m.foto();
    expect(m.tocadas(47)).toBeGreaterThan(0);
    for (const x of [16, 640, 0]) m.ir(x);
    perto(antes, Object.fromEntries(Object.entries(m.foto()).filter(([k]) => Number(k.split(',')[0]) < L)), 1e-6);
  });

  it('a borda chamuscada no limite da janela também não passa', () => {
    for (const s of SEMENTES) {
      const m = new MundoDeTeste(s), grade = m.grade.bind(m), pintar = (f: Fogo): Fogo => { for (let i = 0; i < L * L; i++) if (f.origem[0] + (i % L) === 47) f.verdor[i] = 0.6; return f; };
      m.grade = (o) => pintar(grade(o));
      pintar(m.fogo);
      m.acender(24, 24);
      m.correr(40);
      const texto = m.queimada.texto(m.fogo);
      // Ela volta com a borda ainda ardendo, ou já apagada.
      for (const fora of [120, 160, 200, 240, 3000]) {
        const n = new MundoDeTeste(s);
        n.grade = m.grade;
        n.fogo = m.grade([640, 0]);
        n.queimada.ler(texto, n.fogo);
        n.correr(fora);
        n.ir(0);
        if (fora === 3000) expect(n.tocadas(47, 47)).toBeGreaterThan(5);
        // (sem deixar correr à vista: ali a brasa pula a faixa, como deve)
        n.ir(16);
        n.ir(640);
        n.correr(200);
        n.ir(16);
        expect(n.tocadas(48), `${fora} s`).toBe(0);
      }
    }
  });

  it('nem depois de ela correr o mundo: do fogo de que já não se sabe o que ela viu, nada mais anda', () => {
    const m = new MundoDeTeste(42);
    m.acender(44, 24);
    m.correr(80);
    alagar(m, 4);
    const antes = inteiras(m);
    // O bloco revisto passa para o fim da fila: o teto esquece primeiro o que ela não vê há mais tempo.
    for (const x of [64, 0, 128]) { m.ir(x); m.correr(1); }
    const horas = Object.values((JSON.parse(m.queimada.texto(m.fogo)) as { visto: Record<string, number> }).visto);
    expect(horas.length).toBeGreaterThan(20);
    expect(horas).toEqual([...horas].sort((a, b) => a - b));
    for (let k = 1; k <= 240; k++) m.ir(64 * k, 640);
    expect(Object.keys((JSON.parse(m.queimada.texto(m.fogo)) as { visto: object }).visto).length).toBeLessThanOrEqual(2048);
    m.ir(0);
    expect(queimaram(m, antes)).toBe(0);
  });

  it('o que ela deixou ardendo debaixo de chuva não anda no sol de depois', () => {
    const m = new MundoDeTeste(7);
    m.acender(24, 24);
    m.correr(120);
    m.correr(0.4, CHUVA);
    const antes = inteiras(m);
    expect(m.fogo.queimando()).toBeGreaterThan(20);
    m.ir(640);
    m.correr(600);
    m.ir(0);
    expect(queimaram(m, antes)).toBe(0);
  });

  it('a célula que voltou já nos restos é cinza, e não mato inteiro, e continua cinza se ela sai logo', () => {
    const m = new MundoDeTeste(7), i = 24 * L + 24;
    m.fogo.relogio = 100;
    m.fogo.reacender(i, 100 - m.fogo.duracao(i), true);
    expect([m.fogo.calor[i], m.fogo.queimado[i], m.fogo.resta.capim[i]]).toEqual([0, 1, 0]);
    m.queimada.passo(m.fogo, VERAO);
    m.ir(640);
    m.ir(0);
    expect([m.fogo.queimado[i], m.fogo.resta.capim[i]]).toEqual([1, 0]);
  });

  it('a grade que volta sabe quando cada célula ardeu: o fogo da borda segue por qualquer lado, e o aceso não recomeça', () => {
    const m = new MundoDeTeste(99), n = new MundoDeTeste(99), q = new MundoDeTeste(99);
    m.acender(40, 24);
    n.acender(36, 4);
    q.acender(24, 24);
    m.correr(600);
    // Longe das colunas que saem na primeira troca: a grade é a única que sabe.
    n.correr(120);
    alagar(n, 4);
    expect(n.tocadas(0, 18)).toBe(0);
    q.correr(120);
    m.ir(640);
    m.ir(0);
    m.ir(16);
    expect(m.tocadas(48, 63)).toBeGreaterThan(100);
    n.ir(16, 0);
    n.ir(16, -16);
    expect(Object.keys(n.foto()).filter((k) => Number(k.split(',')[1]) < 0).length).toBeGreaterThan(30);
    const antes = q.fogo.acesaEm.slice(), ardem = [...q.fogo.quentes()].filter((i) => q.fogo.calor[i] > 0);
    q.ir(640);
    q.correr(1);
    q.ir(0);
    expect(ardem.filter((i) => Math.abs(q.fogo.acesaEm[i] - antes[i]) > 1e-6)).toEqual([]);
  });

  it('o que ela deixou ardendo queima o vizinho que ela via, mas só depois de ela sair', () => {
    for (const s of SEMENTES) {
      const m = new MundoDeTeste(s);
      m.acender(24, 24);
      m.correr(120);
      const antes = inteiras(m), saiu = m.fogo.relogio;
      m.ir(640);
      m.ir(0);
      expect(queimaram(m, antes)).toBe(0);
      m.ir(640);
      m.correr(150);
      m.ir(0);
      expect(queimaram(m, antes)).toBeGreaterThan(50);
      for (const k of antes) { const [x, y] = k.split(',').map(Number), em = m.fogo.acesaEm[y * L + x]; if (em >= 0) expect(em).toBeGreaterThanOrEqual(saiu - 1e-6); }
    }
  });

  it('a chuva de muito tempo atrás continua tendo parado o fogo', () => {
    const m = new MundoDeTeste(42);
    m.acender(24, 24);
    m.correr(120);
    m.ir(640);
    m.correr(30);
    m.correr(2, CHUVA);
    const uma = m.queimada.texto(m.fogo);
    for (let k = 0; k < 80; k++) { m.correr(1, VERAO, 0.5); m.correr(1, CHUVA, 0.5); }
    const volta = (texto: string): number => { const n = new MundoDeTeste(42, [640, 0]); n.queimada.ler(texto, n.fogo); n.ir(0); return n.tocadas(); };
    expect(volta(m.queimada.texto(m.fogo))).toBe(volta(uma));
    m.ir(0);
    expect(m.tocadas()).toBe(volta(uma));
  });

  it('a célula que a chuva parou no meio não vira cinza', () => {
    const m = new MundoDeTeste(7);
    m.acender(24, 24);
    m.correr(120);
    m.ir(640);
    m.correr(30);
    m.correr(0.5, { ...CHUVA, crescimento: 0 });
    m.ir(0);
    const { resta, queimado } = m.fogo;
    expect([...queimado.keys()].filter((i) => queimado[i] > 0 && resta.arbusto[i] > 0.01).length).toBeGreaterThan(3);
  });

  it('a borda do verde chamusca também longe dela, e não passa', () => {
    const verde = (m: MundoDeTeste): void => { for (let i = 0; i < L * L; i++) { const x = m.fogo.origem[0] + (i % L); if (x >= 32 && x <= 36) m.fogo.verdor[i] = 0.6; } };
    for (const s of SEMENTES) {
      const m = new MundoDeTeste(s), grade = m.grade.bind(m);
      m.grade = (o) => { const f = m.fogo; m.fogo = grade(o); verde(m); const g = m.fogo; m.fogo = f; return g; };
      verde(m);
      m.acender(24, 24);
      m.correr(80);
      m.ir(640);
      m.correr(3000);
      m.ir(0);
      expect(m.tocadas(0, 31)).toBeGreaterThan(0.95 * 32 * L);
      expect(m.tocadas(32, 32)).toBeGreaterThan(5);
      expect(m.tocadas(32, 32)).toBeLessThan(0.8 * L);
      expect(m.tocadas(33)).toBe(0);
    }
  });

  it('a água de agora segura a frente que chega dela', () => {
    const m = new MundoDeTeste(42), agua = { largura: L, altura: L, umidade: new Float32Array(L * L), agua: new Float32Array(L * L) };
    for (let i = 0; i < L * L; i++) if (i % L >= 32 && i % L <= 35) agua.umidade[i] = 1;
    m.acender(24, 24);
    m.correr(50);
    const antes = m.fogo, longe = m.grade([640, 0]), volta = m.grade([0, 0]);
    m.queimada.sair(antes, longe);
    m.queimada.entrar(longe, antes);
    m.fogo = longe;
    m.correr(3000);
    m.queimada.sair(longe, volta);
    m.queimada.entrar(volta, longe, agua as never);
    m.fogo = volta;
    expect(m.tocadas(0, 31)).toBeGreaterThan(0.9 * 32 * L);
    expect(m.tocadas(32)).toBe(0);
  });

  it('o mato que entra dias depois de queimar rebrotou tanto quanto o vizinho que ela viu', () => {
    const m = new MundoDeTeste(7);
    m.acender(40, 24);
    m.correr(2000);
    m.correr(200, { ...VERAO, dias: (5 * DT) / 200 });
    m.ir(16);
    const f = m.fogo, visto = 24 * L + 31, novo = 24 * L + 33;
    expect(f.queimado[novo]).toBeGreaterThan(0);
    expect(Math.abs(f.resta.arbusto[visto] / f.carga.arbusto[visto] - f.resta.arbusto[novo] / f.carga.arbusto[novo])).toBeLessThan(0.06);
  });
});

describe('no save', () => {
  const abrir = (texto: string, s: number, ox = 0): MundoDeTeste => { const m = new MundoDeTeste(s, [ox, 0]); m.queimada.ler(texto, m.fogo); m.queimada.entrar(m.fogo, null); return m; };

  it('sem fogo não há o que gravar', () => {
    const m = new MundoDeTeste(1);
    m.correr(50);
    expect(m.queimada.texto(m.fogo)).toBe('');
  });

  it.each(SEMENTES)('a queimada volta igual ao abrir de novo, a da janela e a de longe, e gravar não a muda (semente %i)', (s) => {
    const m = apagado(s), antes = m.foto();
    const texto = m.queimada.texto(m.fogo);
    expect(m.foto()).toEqual(antes);
    perto(antes, abrir(texto, s).foto(), 1 / 100);
    m.ir(640);
    const longe = abrir(m.queimada.texto(m.fogo), s, 640);
    longe.ir(0);
    perto(antes, longe.foto(), 1 / 100);
    // Gravar e abrir muitas vezes não a gasta.
    let t = texto;
    for (let k = 0; k < 5; k++) { const n = abrir(t, s); t = n.queimada.texto(n.fogo); }
    expect(t).toBe(texto);
  });

  it('o incêndio aceso continua aceso ao abrir, nas mesmas células', () => {
    const m = new MundoDeTeste(42);
    m.acender(24, 24);
    m.correr(200);
    const n = abrir(m.queimada.texto(m.fogo), 42), arde = (q: MundoDeTeste): string[] => Object.entries(q.foto()).filter(([, v]) => v[4]).map(([k]) => k).sort();
    expect(arde(n).length).toBeGreaterThan(0.8 * arde(m).length);
    expect(arde(n).filter((k) => !arde(m).includes(k)).length).toBeLessThan(0.2 * arde(m).length);
    const antes = n.tocadas();
    n.correr(150);
    expect(n.tocadas()).toBeGreaterThan(antes + 50);
  });

  it('texto estragado não trava o jogo', () => {
    const m = apagado(7), bom = m.queimada.texto(m.fogo);
    for (const t of ['{', '[]', 'null', '7', bom.slice(0, 80), bom.replace(/"relogio":[^,]*/, '"relogio":"x"'), bom.replace(/blocos":\{"[^"]*":"..../, 'blocos":{"0,0":"@@@@')]) {
      const n = abrir(t, 7);
      n.correr(1);
      expect(n.fogo.resta.capim.every(Number.isFinite)).toBe(true);
    }
  });

  it('o peso tem teto: o pior caso cabe folgado nos ~5 milhões de letras do aparelho, e os mais antigos saem primeiro', () => {
    const { blocos, pontas } = fogoJson.longe, m = new MundoDeTeste(1), r = new Rng(3);
    // Cada célula queimada de um jeito: nada se resume.
    for (let w = 0; w < Math.ceil(blocos / 9) + 6; w++) {
      const f = m.grade([w * L, 0]);
      for (let i = 0; i < L * L; i++) { f.restaurar(i, r.next() * 0.98, r.next() * 0.98, r.next()); f.ardeu(i, w, w + 5, 0); }
      m.queimada.sair(f, null);
    }
    m.fogo = m.grade([-4800, 0]);
    const texto = m.queimada.texto(m.fogo), d = JSON.parse(texto) as { blocos: Record<string, string>; pontas: unknown[] };
    expect([Object.keys(d.blocos).length, d.pontas.length]).toEqual([blocos, pontas]);
    expect(Object.keys(d.blocos)).not.toContain('0,0');
    expect(texto.length).toBeLessThan(1_200_000);
    // O que não mudou não se escreve de novo, e o tempo dele vai junto: dias depois, o texto dos blocos de longe é o mesmo.
    m.correr(1, { ...VERDE, dias: 1 });
    const depois = JSON.parse(m.queimada.texto(m.fogo)) as typeof d;
    expect(Object.keys(depois.blocos).filter((k) => String(depois.blocos[k]) === String(d.blocos[k])).length).toBeGreaterThan(0.9 * blocos);
    m.correr(20, { ...VERDE, dias: 1 });
    for (let k = 0; k < 60; k++) m.queimada.sair(m.fogo, null);
    expect(m.queimada.texto(m.fogo)).not.toContain('A');
  });
});
