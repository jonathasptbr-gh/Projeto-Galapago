/**
 * Copiar um texto e baixar um arquivo, do jeito que o COPIAR REGISTRO e o
 * GRAVAR DADOS já faziam (agora também o COPIAR RESULTADO e o BAIXAR ARQUIVO
 * dos testes guiados, T1). A área de transferência pode recusar (página sem
 * foco, permissão, navegador velho): cai no `textarea` + `execCommand`.
 */

/** Copia; devolve se alguma das duas vias aceitou. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/** Baixa `texto` como o arquivo `nome`. */
export function baixarTexto(nome: string, texto: string, tipo = 'text/plain'): void {
  const blob = new Blob([texto], { type: `${tipo};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
