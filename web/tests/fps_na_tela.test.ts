import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FpsNaTela } from '../src/fps_na_tela';

/** Visor e botão de mentira: conta as escritas do texto e guarda o que foi gravado. */
function montar(guardado: string | null) {
  const visor = { hidden: true, escritas: [] as string[], set textContent(t: string) { this.escritas.push(t); }, get textContent() { return this.escritas.at(-1) ?? ''; } };
  let clique = (): void => {};
  const botao = { textContent: '', on: false, classList: { toggle: (_: string, v: boolean) => (botao.on = v) }, addEventListener: (_: string, f: () => void) => { clique = f; } };
  const gravado: string[] = [];
  const opcao = new FpsNaTela(visor as never, botao as never, guardado, (v) => gravado.push(v));
  return { visor, botao, gravado, opcao, clicar: () => clique() };
}

describe('FPS NA TELA', () => {
  it('desligado por padrão: nada aparece nem se escreve', () => {
    for (const guardado of [null, '0']) {
      const t = montar(guardado);
      t.opcao.medir(60);
      t.opcao.medir(41);
      expect([t.botao.textContent, t.botao.on, t.visor.hidden, t.visor.escritas]).toEqual(['FPS NA TELA: OFF', false, true, []]);
    }
  });

  it('liga com o último número, desliga, e grava cada escolha', () => {
    const t = montar(null);
    t.opcao.medir(58.6);
    t.clicar();
    expect([t.botao.textContent, t.botao.on, t.visor.hidden, t.visor.textContent]).toEqual(['FPS NA TELA: ON', true, false, '59 FPS']);
    t.clicar();
    t.opcao.medir(30);
    expect([t.botao.textContent, t.visor.hidden, t.visor.escritas]).toEqual(['FPS NA TELA: OFF', true, ['59 FPS']]);
    expect(t.gravado).toEqual(['1', '0']);
  });

  it('volta ligado do guardado, só aparece com a primeira medida e só escreve quando o número muda', () => {
    const t = montar('1');
    expect([t.botao.textContent, t.visor.hidden]).toEqual(['FPS NA TELA: ON', true]);
    for (const v of [60, 59.8, 60.2, 59, 59]) t.opcao.medir(v);
    expect([t.visor.hidden, t.visor.escritas]).toEqual([false, ['60 FPS', '59 FPS']]);
    expect(t.gravado).toEqual([]);
  });

  it('o index.html nasce com o padrão: botão OFF em IMAGEM E DESEMPENHO e o número escondido', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(html.slice(html.indexOf('id="grupoImagem"'), html.indexOf('id="grupoSom"'))).toContain('<button id="fpsNaTela">FPS NA TELA: OFF</button>');
    expect(html).toContain('<div id="fpsTela" aria-hidden="true" hidden></div>');
  });
});
