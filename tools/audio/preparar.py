#!/usr/bin/env python3
"""
AU1 — prepara os sons do jogo a partir das fontes CC0 do OpenGameArt.

Baixa cada fonte (a URL e o trecho ficam aqui, para refazer igual), corta,
faz o laço sem emenda (cruzamento no fim), passa para mono, nivela e grava
Opus/OGG em `web/public/audio/`. Origem e licença de cada arquivo:
`web/public/audio/CREDITOS.md`.

Uso (precisa de ffmpeg com libopus e numpy):
    python3 -I tools/audio/preparar.py [pasta_de_cache]
"""
import os, subprocess, sys, urllib.request
import numpy as np

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SAIDA = os.path.join(RAIZ, 'web', 'public', 'audio')
CACHE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(RAIZ, '.cache-audio')
SR = 48000
B = 'https://opengameart.org/sites/default/files/'

# (fonte, URL, bytes a baixar — None = tudo; as gravações longas em WAV só até o trecho usado)
FONTES = {
    'fantozzi': (B + 'fallfantozi.ogg', None),
    'neve': (B + 'montageAudio-20120408%40150929.mp3', None),
    'folhas': (B + 'montageAudio-20120408%40143301.mp3', None),
    'respingo': (B + 'splash1_0.wav', None),
    'respingo2': (B + 'splash2_0.wav', None),
    'coelho': (B + 'RabbitEating.wav', None),
    'respiracao': (B + 'breathing%20tired.ogg', None),
    'cao': (B + 'montageAudio-20120706%40125721.mp3', None),
    'vento': (B + 'park_ambience_wind.wav', 12_000_000),
    'rio': (B + 'park_ambience_river.wav', 12_000_000),
    'chuva': (B + 'amb_rain_loop_1.ogg', None),
    'passaros': (B + 'birds-isaiah658.ogg', None),
    'grilos': (B + 'crickets-oneloop.mp3', None),
    'fogo': (B + 'fire-1.ogg', None),
}

# saída: (fonte, início s, duração s, laço: cruzamento s ou 0, kbps, alvo RMS dBFS)
SONS = {
    'passo_grama': ('fantozzi', 0.0, 2.1, 0, 24, -20),
    'passo_pedra': ('fantozzi', 2.1, 2.08, 0, 24, -20),
    'passo_neve': ('neve', 2.2, 4.0, 0, 24, -20),
    'passo_folhas': ('folhas', 2.6, 5.0, 0, 24, -22),
    'passo_agua': ('respingo', 0.55, 0.6, 0, 24, -20),
    'gole': ('respingo2', 0.0, 1.7, 0, 24, -22),
    'comer': ('coelho', 1.0, 4.0, 0, 24, -20),
    'respiracao': ('respiracao', 0.0, 3.0, 0.12, 24, -20),
    'ganido': ('cao', 30.28, 1.65, 0, 24, -18),
    'vento': ('vento', 6.0, 18.0, 1.5, 24, -22),
    'rio': ('rio', 20.0, 18.0, 1.5, 24, -22),
    'chuva': ('chuva', 10.0, 14.0, 1.5, 24, -22),
    'passaros': ('passaros', 2.0, 24.0, 2.0, 28, -24),
    'insetos': ('grilos', 0.0, 11.0, 0.8, 24, -24),
    'fogo': ('fogo', 0.0, 3.2, 0.3, 24, -22),
}


def baixar(nome):
    url, limite = FONTES[nome]
    os.makedirs(CACHE, exist_ok=True)
    caminho = os.path.join(CACHE, nome + os.path.splitext(url)[1].replace('%40', ''))
    if not os.path.exists(caminho):
        req = urllib.request.Request(url, headers={'User-Agent': 'galapago-audio/1'})
        if limite:
            req.add_header('Range', f'bytes=0-{limite - 1}')
        with urllib.request.urlopen(req, timeout=300) as r, open(caminho, 'wb') as f:
            f.write(r.read())
    return caminho


def ler(caminho):
    bruto = subprocess.run(['ffmpeg', '-v', 'error', '-i', caminho, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                           capture_output=True).stdout
    return np.frombuffer(bruto, np.float32).astype(np.float64)


def preparar(nome, fonte, ini, dur, cruz, kbps, alvo):
    x = ler(baixar(fonte))
    a, n, f = int(ini * SR), int(dur * SR), int(cruz * SR)
    trecho = x[a:a + n + f].copy()
    if len(trecho) < n + f:
        raise SystemExit(f'{nome}: fonte curta ({len(x) / SR:.1f} s)')
    y = trecho[:n].copy()
    if f:
        # Laço sem emenda: o início recebe o que vem depois do fim (potência igual).
        t = np.linspace(0, np.pi / 2, f)
        y[:f] = y[:f] * np.sin(t) + trecho[n:n + f] * np.cos(t)
    else:
        # Um golpe: entrada e saída curtas, sem clique.
        r = min(len(y) // 4, int(0.006 * SR))
        y[:r] *= np.linspace(0, 1, r)
        r = min(len(y) // 4, int(0.03 * SR))
        y[-r:] *= np.linspace(1, 0, r)
    y = y - y.mean()
    rms = np.sqrt(np.mean(y ** 2)) + 1e-12
    y *= 10 ** (alvo / 20) / rms
    pico = np.abs(y).max()
    if pico > 0.95:
        y *= 0.95 / pico
    destino = os.path.join(SAIDA, nome + '.ogg')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-',
                    '-c:a', 'libopus', '-b:a', f'{kbps}k', '-application', 'audio', '-map_metadata', '-1',
                    '-fflags', '+bitexact', '-flags:a', '+bitexact', destino],
                   input=y.astype(np.float32).tobytes(), check=True)
    return os.path.getsize(destino)


if __name__ == '__main__':
    os.makedirs(SAIDA, exist_ok=True)
    total = 0
    for nome, args in SONS.items():
        b = preparar(nome, *args)
        total += b
        print(f'{nome:14s} {b / 1024:6.1f} KB')
    print(f'{"total":14s} {total / 1024:6.1f} KB')
