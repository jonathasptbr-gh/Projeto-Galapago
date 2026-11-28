// ÁGUA DE GRADE (Fase B do pacote de água) — a superfície desenhada a partir de
// sim/agua.gd (ensaio do P27, commit 64f0d2f, ampliado para as duas formas).
//
// O campo é uma textura RGBA8, 1 texel por célula da sim, lida com filtro
// LINEAR: R = profundidade × escala_prof (0 = seca), G/B = fluxo x/z
// (0,5 = parado) e A = umidade do chão (lida pelo natural.gdshader, não aqui).
//   campo_ret = (origem X, origem Z, 1/largura, 1/altura) em MUNDO:
//   uv = (XZ do mundo − ret.xy) × ret.zw.
//
// Duas formas, um shader só:
//   lamina = true  → a FITA do riacho (UV.x −1..1, 0 no meio, 1 na borda). A
//                    fita JÁ é a superfície (y = SUPERFICIE_RIO), então o
//                    vértice não sobe; a borda orgânica sai do UV com ruído.
//   lamina = false → as POÇAS: quadras de 1 unidade sobre as células de TERRA.
//                    Cada quadra guarda em UV o CENTRO da sua célula, lida no
//                    texel exato (sem emprestar água da vizinha: nada de
//                    quadriculado). O fragmento descarta as secas (prof <
//                    limiar) e recorta um contorno ORGÂNICO em volta do centro,
//                    cujo raio cresce com a profundidade; o vértice sobe `prof`.
//
// Cor por profundidade (raso → fundo), espuma na borda (do UV na fita, do raio
// na poça) e filetes correndo na direção do fluxo com TIME. O vento ondula de
// leve a superfície (vento_direcao/forca/tempo, entregues por
// jogo/mundo3d/natureza/mapa.gd). Opaco, sem transparência: a borda é recorte.
// Compila no Mobile e no Compatibility (sem tela, sem compute; OUTPUT_IS_SRGB
// como os outros shaders da pasta).
shader_type spatial;
render_mode cull_back;

uniform sampler2D campo : filter_linear, repeat_disable;
uniform vec4 campo_ret = vec4(0.0, 0.0, 1.0, 1.0);
// true = fita do riacho; false = poças do campo.
uniform bool lamina = false;
uniform float escala_prof = 2.0;
uniform float escala_fluxo = 1.5;
uniform float limiar = 0.012;
// vento da mata (mapa.aplicar_vento): direção em XZ, força 0..~1,5 e relógio.
uniform vec2 vento_direcao = vec2(1.0, 0.0);
uniform float vento_forca = 0.0;
uniform float vento_tempo = 0.0;
uniform vec3 raso : source_color = vec3(0.36, 0.76, 0.70);
uniform vec3 fundo : source_color = vec3(0.05, 0.42, 0.48);
uniform vec3 espuma : source_color = vec3(0.86, 0.97, 0.93);

varying float prof;
varying vec2 fluxo;
varying vec3 mundo;
varying vec2 centro;
varying float borda;

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float ruido(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

vec3 srgb_para_linear(vec3 c) {
	return mix(c / 12.92, pow((c + vec3(0.055)) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

void vertex() {
	mundo = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec2 uv_campo;
	if (lamina) {
		uv_campo = (mundo.xz - campo_ret.xy) * campo_ret.zw;
	} else {
		// UV da quadra = centro da célula (constante nos 4 vértices): o texel
		// exato da célula, sem média com as vizinhas secas.
		uv_campo = UV;
	}
	vec4 c = textureLod(campo, uv_campo, 0.0);
	prof = c.r / escala_prof;
	fluxo = (c.gb - 0.5) * 2.0 * escala_fluxo;
	borda = abs(UV.x);
	if (lamina) {
		// a fita já está na superfície: nada de subir `prof`; só a ondulação
		// leve do vento, que dá vida à lâmina sem mexer no leito.
		VERTEX.y += sin(dot(mundo.xz, vento_direcao) * 2.7 + vento_tempo * 2.1)
			* 0.005 * vento_forca;
		centro = mundo.xz;
	} else {
		centro = campo_ret.xy + UV / campo_ret.zw;
		VERTEX.y += prof
			+ sin(dot(mundo.xz, vento_direcao) * 3.1 + vento_tempo * 1.9)
			* 0.003 * vento_forca * smoothstep(limiar, 0.08, prof);
	}
}

void fragment() {
	float n = ruido(mundo.xz * 2.6) * 0.65 + ruido(mundo.xz * 7.0) * 0.35;
	float beira = 0.0;
	if (lamina) {
		// borda orgânica da fita: o ruído adianta/atrasa o recorte
		float org = 0.90 + (n - 0.5) * 0.22;
		if (borda > org) {
			discard;
		}
		beira = smoothstep(0.74, 0.98, borda + (n - 0.5) * 0.05);
	} else {
		if (prof < limiar) {
			discard;
		}
		float raio = clamp(prof * 2.6, 0.0, 0.86) * (0.90 + (n - 0.5) * 0.22);
		float d = length(mundo.xz - centro);
		if (d > raio) {
			discard;
		}
		beira = smoothstep(raio * 0.88, max(raio, 0.001), d);
	}
	// cor por profundidade: rasa clara, funda escura (o riacho é fundo)
	vec3 cor = mix(raso, fundo, smoothstep(0.02, 0.26, prof));
	cor *= 0.94 + 0.12 * (n - 0.5);
	// filetes: faixas finas correndo na direção do fluxo
	float vel = length(fluxo);
	if (vel > 0.01) {
		vec2 d = fluxo / vel;
		vec2 lado = vec2(-d.y, d.x);
		float faixa = fract(dot(mundo.xz, d) * 1.8 - TIME * 1.4 + ruido(mundo.xz * 1.7) * 1.2);
		float fio = step(0.88, faixa) * step(0.62, ruido(vec2(dot(mundo.xz, lado) * 5.0, 0.0)));
		cor = mix(cor, espuma, fio * smoothstep(0.02, 0.12, vel) * 0.42);
	}
	// espuma na beirada (onde a lâmina afina até sumir)
	cor = mix(cor, espuma, beira * 0.42);
	// brilho ondulado com o vento (a lâmina responde à brisa)
	float brilho = 0.5 + 0.5 * sin(dot(mundo.xz, vento_direcao) * 4.0 + vento_tempo * 2.4 + n * 6.283);
	cor *= 1.0 + 0.06 * (brilho - 0.5) * clamp(vento_forca, 0.0, 1.5);
	if (!OUTPUT_IS_SRGB) {
		cor = srgb_para_linear(cor);
	}
	ALBEDO = cor;
	ROUGHNESS = 0.22;
	SPECULAR = 0.5;
}
