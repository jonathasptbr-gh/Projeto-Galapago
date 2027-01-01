import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { elementoFalso, type ElementoFalso } from './apoio/navegador';

/** O script da tela de carga, tirado do `index.html` e rodado numa página de mentira. */
const HTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(HTML)![1];

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function pagina(o: { endereco?: string; sessao?: Map<string, string> | null } = {}) {
  const { endereco = 'https://jogo.test/?semente=42&x=16', sessao = new Map<string, string>() } = o;
  const ouvintes: Record<string, ((e: unknown) => void)[]> = {};
  const loading = elementoFalso(), texto = elementoFalso(), botoes = elementoFalso(), barra = { cheia: [] as number[], style: { setProperty: (_: string, v: number) => { barra.cheia.push(v); } } };
  Object.defineProperties(loading, { textContent: { get: () => texto.textContent }, filhos: { get: () => botoes.filhos } });
  const partes: Record<string, unknown> = { loading, cargaTexto: texto, cargaBotoes: botoes, cargaBarra: barra };
  const idas: string[] = [];
  const location = { href: endereco, replace: (u: URL) => { idas.push(String(u)); } };
  const janela = { addEventListener: (t: string, f: (e: unknown) => void) => { (ouvintes[t] ??= []).push(f); } } as Record<string, unknown>;
  const recusa = (): never => { throw new Error('sem sessão'); };
  runInNewContext(SCRIPT, {
    window: janela, location, URL, setTimeout, clearTimeout, String, Number, Infinity,
    history: { replaceState: (_: unknown, __: unknown, u: URL) => { location.href = String(u); } },
    document: { getElementById: (id: string) => partes[id] ?? null, createElement: () => elementoFalso(), addEventListener: () => undefined },
    sessionStorage: sessao ? { getItem: (k: string) => sessao.get(k) ?? null, setItem: (k: string, v: string) => sessao.set(k, v) } : { getItem: recusa, setItem: recusa },
  });
  const disparar = (t: string, e: Record<string, unknown> = {}): void => { for (const f of ouvintes[t] ?? []) f({ target: janela, ...e }); };
  return {
    loading, barra, idas, location, sessao, disparar,
    carga: janela.galapagoCarga as NonNullable<Window['galapagoCarga']>,
    botao: () => loading.filhos.at(-1) as ElementoFalso | undefined,
    naoBaixou: (tagName: string, rel?: string) => disparar('error', { target: { tagName, rel } }),
  };
}

describe('tela de carga', () => {
  it('fica no <head>, antes do código e do estilo do jogo', () => {
    expect(HTML.indexOf('galapagoCarga')).toBeLessThan(HTML.indexOf('rel="stylesheet"'));
    expect(HTML.indexOf('galapagoCarga')).toBeLessThan(HTML.indexOf('/src/main.ts'));
  });

  it('erro solto com o jogo aberto não tapa a tela: fica no registro', () => {
    const p = pagina();
    p.carga.chegou();
    p.loading.classList.add('off');
    p.disparar('error', { message: 'dedo a mais' });
    p.disparar('unhandledrejection', { reason: new Error('recusada') });
    expect(p.loading.classList.contains('off')).toBe(true);
    expect(p.loading.classList.contains('err')).toBe(false);
    expect([...p.carga.erros]).toEqual(['dedo a mais', 'recusada']);
    for (let i = 0; i < 20; i++) p.disparar('error', { message: `e${i}` });
    expect(p.carga.erros).toHaveLength(5);
  });

  it('erro durante a carga aparece, com saída', () => {
    const p = pagina();
    p.disparar('error', { message: 'quebrou' });
    expect(p.loading.classList.contains('err')).toBe(true);
    expect(p.loading.textContent).toContain('quebrou');
    p.botao()!.clicar();
    expect(p.idas).toEqual(['https://jogo.test/?semente=42&x=16&guardada=1']);
  });

  it('o código que não baixa avisa, tenta sozinho duas vezes e depois espera o jogador', () => {
    const sessao = new Map<string, string>();
    const idas: number[] = [];
    for (let visita = 0; visita < 4; visita++) {
      const p = pagina({ sessao });
      p.naoBaixou('SCRIPT');
      expect(p.loading.textContent).toContain('NÃO DEU PARA BAIXAR');
      expect(p.botao()).toBeDefined();
      vi.advanceTimersByTime(60_000);
      idas.push(p.idas.length);
    }
    expect(idas).toEqual([1, 1, 0, 0]);
  });

  it('sem sessionStorage (não há como contar) não entra em laço: só o botão', () => {
    const p = pagina({ sessao: null });
    p.naoBaixou('LINK', 'stylesheet');
    vi.advanceTimersByTime(60_000);
    expect(p.idas).toEqual([]);
    expect(p.botao()).toBeDefined();
  });

  it('o ícone que falta não atrapalha, e o código que chegou zera a conta', () => {
    const p = pagina({ sessao: new Map([['galapago-carga-tentativas', '2']]) });
    p.naoBaixou('LINK', 'icon');
    expect(p.loading.classList.contains('err')).toBe(false);
    p.carga.chegou();
    expect(p.sessao!.get('galapago-carga-tentativas')).toBe('0');
    p.naoBaixou('SCRIPT');
    expect(p.loading.classList.contains('err')).toBe(false);
  });

  it('a rede que volta reabre, só se foi ela que faltou', () => {
    const p = pagina();
    p.disparar('online');
    expect(p.idas).toEqual([]);
    p.carga.semRede();
    p.disparar('online');
    expect(p.idas).toHaveLength(1);
  });

  it('a mata que não veio inteira avisa e espera: tentar de novo, ou entrar assim e a rede que volta não interrompe', async () => {
    const p = pagina();
    let entrou = false;
    void p.carga.semMata().then(() => { entrou = true; });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(entrou).toBe(false);
    // Um erro solto na espera não tira a escolha.
    p.disparar('error', { message: 'solto' });
    expect(p.loading.textContent).toContain('MATA NÃO BAIXOU');
    const [denovo, assim] = p.loading.filhos as ElementoFalso[];
    denovo.clicar();
    expect(p.idas).toEqual(['https://jogo.test/?semente=42&x=16&guardada=1']);
    p.disparar('online');
    expect(p.idas).toHaveLength(2);
    assim.clicar();
    await vi.advanceTimersByTimeAsync(0);
    expect(entrou).toBe(true);
    expect(p.loading.classList.contains('err')).toBe(false);
    p.disparar('online');
    expect(p.idas).toHaveLength(2);
    // A demora depois da escolha volta a ser avisada.
    vi.advanceTimersByTime(20_000);
    expect(p.loading.textContent).toBe('ainda carregando…');
  });

  it('rede muda: depois de 20 s diz que ainda carrega e dá o botão; o jogo que abre desliga o aviso', () => {
    const p = pagina();
    vi.advanceTimersByTime(19_000);
    expect(p.botao()).toBeUndefined();
    vi.advanceTimersByTime(1_000);
    expect(p.loading.textContent).toBe('ainda carregando…');
    expect(p.loading.classList.contains('err')).toBe(false);
    const q = pagina();
    q.carga.chegou();
    vi.advanceTimersByTime(60_000);
    expect(q.botao()).toBeUndefined();
  });

  it('a barra conhece toda etapa que o boot anuncia e só anda para a frente, e a espera de um lugar não a usa', () => {
    const p = pagina(), MAIN = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    p.carga.chegou();
    const etapas = [...MAIN.matchAll(/(?:marcarBoot|galapagoCarga\?\.etapa)\('(\w+)'\)/g)].map((m) => m[1]);
    expect([...etapas].sort()).toEqual(['aquecerTroca', 'asset', 'cena', 'desenho', 'esperaMapa', 'esperaWorker', 'mapa', 'sim']);
    for (const e of ['asset', 'esperaMapa', 'mapa', 'sim', 'aquecerTroca', 'esperaWorker', 'cena', 'desenho']) p.carga.etapa(e);
    expect(p.barra.cheia[0]).toBeGreaterThan(0);
    expect(p.barra.cheia).toEqual([...p.barra.cheia].sort((a, b) => a - b));
    expect(p.barra.cheia.at(-1)).toBe(1);
    p.carga.indo('indo para lá…');
    expect(p.loading.classList.contains('indo')).toBe(true);
    expect(p.loading.textContent).toBe('indo para lá…');
  });

  it('o jogo que abre depois do aviso de demora, ou de um erro solto, não deixa o botão por cima dele', () => {
    for (const atrapalha of [(p: ReturnType<typeof pagina>) => void p, (p: ReturnType<typeof pagina>) => p.disparar('error', { message: 'solto' })]) {
      const p = pagina();
      p.carga.chegou();
      p.carga.esperar();
      vi.advanceTimersByTime(20_000);
      atrapalha(p);
      expect(p.botao()).toBeDefined();
      p.carga.etapa('desenho');
      expect(p.botao()).toBeUndefined();
      expect(p.loading.classList.contains('err')).toBe(false);
      vi.advanceTimersByTime(60_000);
      expect(p.botao()).toBeUndefined();
    }
    // Nem o estilo o deixa pegar toque com a tela fora.
    expect(HTML).not.toMatch(/pointer-events:\s*auto/);
  });

  it('o recado ao service worker sai do endereço, e o resto dele fica', () => {
    expect(pagina({ endereco: 'https://jogo.test/?semente=42&nova=1&x=16' }).location.href).toBe('https://jogo.test/?semente=42&x=16');
    expect(pagina({ endereco: 'https://jogo.test/?semente=42&guardada=1&x=16' }).location.href).toBe('https://jogo.test/?semente=42&x=16');
  });
});
