extends Node3D
## ÁGUA DO RIACHO DESENHADA (Fase B do pacote de água) — o desenho do campo de
## `sim/natureza.gd::agua_mapa`, ao lado da mata (`mapa.gd`), como filho do nó
## `Agua`. A regra é por célula (sim/agua.gd); aqui só se desenha:
##
## - `campo`: textura RGBA8 de LARGURA×ALTURA texels (1 por célula)
##   R = profundidade × 2 (0 = seca), G/B = fluxo x/z × 0,5 + 0,5 (0,5 = parado),
##   A = umidade do chão (o `natural.gdshader` do solo a lê para escurecer).
## - `campo_poca`: a MESMA grade, filtrada 3×3 e SEM o rio fixo — é o campo de
##   desenho da poça. O modelo de canos alterna célula a célula (a água bate e
##   volta); cru, ele desenharia um xadrez de círculos. O filtro faz UMA lâmina
##   contínua e a fita do rio cobre o canal (a poça acaba no banco, sem
##   z-fighting com a fita).
## - `ret`: (origem X, origem Z, 1/largura, 1/altura) em coordenadas de MUNDO;
##   o shader e o `_mat_solo` usam a MESMA. O nó entra com transform local
##   identidade sob o mapa (célula 0 no canto X0/Z0), então em jogo
##   `global_position + (X0, Z0)` cai na origem do campo.
## - Duas malhas, mesma textura:
##   `Riacho` — a FITA que segue `rio_x`/`largura_rio`, y = SUPERFICIE_RIO,
##              UV.x −1..1 (a borda orgânica sai daí);
##   `Pocas`  — UMA lâmina contínua sobre as células com água dinâmica
##              (`agua > 0`, o rio fixo fica de fora: a fita o cobre), y =
##              chão + 0,005, em quadras de 0,5 unidade só nas células molhadas
##              e nas vizinhas de 1 célula (a borda do campo filtrado). O shader
##              lê o campo no MUNDO, descarta onde está seco e sobe o vértice
##              `prof`: a borda é o limiar de profundidade, não um recorte por
##              célula. A malha é RECONSTRUÍDA em `atualizar()` quando `versao`
##              muda — seca, ela é vazia e o desenho não paga nada. É aqui que
##              a bola de água do tiro (Fase C) aparece.
## Malhas com normais para CIMA, cores brancas (o teste headless exige
## ARRAY_COLOR) e winding horário; sombra desligada (água não projeta).
##
## `atualizar()` reenvia a textura só quando `grade.versao` muda — o rio de nível
## fixo não gera atualização nenhuma enquanto ninguém deposita água.

const Natureza := preload("res://sim/natureza.gd")
const AGUA_SHADER := preload("res://jogo/mundo3d/natureza/agua.gdshader")

## R = profundidade × ESCALA_PROF no texel (o shader divide pelo mesmo número).
const ESCALA_PROF := 2.0
## G/B = fluxo × 0,5 + 0,5 no texel (0,5 = parado); o shader reescala por 1,5.
const ESCALA_FLUXO := 1.5
## profundidade (unidades) abaixo da qual a poça some (o shader recorta). O
## menor valor do campo filtrado é ~0,005 com a poça viva; abaixo disso é a
## película que a sim já apaga em `SECO` (0,002).
const LIMIAR := 0.005
## segmentos de largura da fita do riacho (a borda precisa de UV contínuo).
const SEGMENTOS := 6
## passo em z da fita (unidades): 62 / 0,5 = 124 quadras por segmento.
const PASSO_Z := 0.5
## folga da poça acima do chão da célula (a superfície sobe `prof` no shader).
const ALTURA_POCA := 0.005
## passo do patch contínuo das poças (unidades): 0,5 = 4 quadras por célula.
const PASSO_POCA := 0.5
## peso do filtro 3×3 do campo de desenho da poça ([1 2 1] × [1 2 1], /16).
const FILTRO_POCA := [[1.0, 2.0, 1.0], [2.0, 4.0, 2.0], [1.0, 2.0, 1.0]]

## Campo puro da sim (sim/agua.gd); o `main` o avança por `passo`.
var grade: RefCounted
## Textura RGBA8 do campo; pública para o `_mat_solo` (umidade) e os testes.
var textura: ImageTexture
## Textura do campo FILTRADO das poças (só água dinâmica).
var textura_poca: ImageTexture
## Material das POÇAS (campo inteiro): é o que o vento do mapa anima.
var material: ShaderMaterial
## Material da FITA do riacho (mesmo shader, `lamina = true`).
var material_rio: ShaderMaterial
## (origem X, origem Z, 1/largura, 1/altura) do campo em mundo.
var ret := Vector4.ZERO

var _imagem: Image
var _imagem_poca: Image
var _versao := -1
var _no_rio: MeshInstance3D
var _no_pocas: MeshInstance3D


## Monta a textura, os materiais e as duas malhas. `grade` é o campo de
## `Natureza.agua_mapa` (qualquer RefCounted com a API de sim/agua.gd).
func construir(grade_campo: RefCounted) -> void:
	grade = grade_campo
	if grade == null:
		return
	for filho in get_children():
		filho.free()
	_imagem = Image.create(int(grade.largura), int(grade.altura), false, Image.FORMAT_RGBA8)
	textura = ImageTexture.create_from_image(_imagem)
	_imagem_poca = Image.create(int(grade.largura), int(grade.altura), false, Image.FORMAT_RGBA8)
	textura_poca = ImageTexture.create_from_image(_imagem_poca)
	_versao = -1
	# a origem do campo em MUNDO: o mapa vive em Natureza.origem_3d() e a célula
	# (0,0) começa em X0/Z0 no espaço local dele. Fora da árvore (testes) a
	# transformação global não existe: vale a posição local (mesmo padrão do
	# `mapa.aplicar_vento`).
	var origem: Vector3 = global_position if is_inside_tree() else position
	ret = Vector4(
		origem.x + Natureza.X0,
		origem.z + Natureza.Z0,
		1.0 / float(grade.largura),
		1.0 / float(grade.altura))
	material = _novo_material(false)
	material_rio = _novo_material(true)
	_no_rio = _instancia("Riacho", _fita(), material_rio)
	_no_pocas = _instancia("Pocas", _pocas(), material)
	add_child(_no_rio)
	add_child(_no_pocas)
	atualizar()


## Reenvia a textura do campo SÓ quando ele mudou (grade.versao). Barato chamar
## todo quadro: sem depósito de água, o rio de nível fixo não muda `versao`.
func atualizar() -> void:
	if grade == null or textura == null:
		return
	if _versao == int(grade.versao):
		return
	_versao = int(grade.versao)
	var w: int = int(grade.largura)
	var h: int = int(grade.altura)
	for z in range(h):
		for x in range(w):
			var i: int = grade.indice(Vector2i(x, z))
			var f: Vector2 = grade.fluxo[i]
			_imagem.set_pixel(x, z, Color(
				clampf(float(grade.agua[i]) * ESCALA_PROF, 0.0, 1.0),
				clampf(0.5 + f.x * 0.5, 0.0, 1.0),
				clampf(0.5 + f.y * 0.5, 0.0, 1.0),
				clampf(float(grade.umidade[i]), 0.0, 1.0)))
	textura.update(_imagem)
	_filtrar_poca()
	textura_poca.update(_imagem_poca)
	_atualizar_pocas()


## Reconstrói a malha de poças com as células que TÊM água dinâmica (o rio fixo
## não entra). Sem água dinâmica a malha fica vazia: nenhum fragmento de poça é
## desenhado (o rio é a fita). Depósitos da Fase C aparecem aqui.
func _atualizar_pocas() -> void:
	if _no_pocas == null:
		return
	var malha := _pocas()
	_no_pocas.mesh = malha
	if malha.get_surface_count() > 0:
		malha.surface_set_material(0, material)


## Vento da mata (o mesmo pacote do `folha.gdshader`): ondula a fita e a poça de
## leve. O mapa entrega o pacote; aqui só se repassa aos dois materiais.
func aplicar_vento(direcao: Vector2, forca: float, tempo: float) -> void:
	for m in [material, material_rio]:
		if m == null:
			continue
		m.set_shader_parameter("vento_direcao", direcao)
		m.set_shader_parameter("vento_forca", forca)
		m.set_shader_parameter("vento_tempo", tempo)


## Preenche o campo de DESENHO da poça: profundidade e fluxo filtrados 3×3, com
## as células fixas do rio em zero (a fita as cobre). O [1 2 1]² mantém o pico
## da bola e apaga o xadrez de células do modelo de canos.
func _filtrar_poca() -> void:
	var w: int = int(grade.largura)
	var h: int = int(grade.altura)
	var prof := PackedFloat32Array()
	var vel := PackedVector2Array()
	prof.resize(w * h)
	vel.resize(w * h)
	for z in range(h):
		for x in range(w):
			var i: int = z * w + x
			if grade.rios.has(i):
				continue
			prof[i] = float(grade.agua[i])
			vel[i] = grade.fluxo[i]
	for z in range(h):
		for x in range(w):
			var soma := 0.0
			var f := Vector2.ZERO
			for dz in range(-1, 2):
				var zz: int = clampi(z + dz, 0, h - 1)
				for dx in range(-1, 2):
					var xx: int = clampi(x + dx, 0, w - 1)
					var peso: float = FILTRO_POCA[dz + 1][dx + 1] / 16.0
					var j: int = zz * w + xx
					soma += prof[j] * peso
					f += vel[j] * peso
			_imagem_poca.set_pixel(x, z, Color(
				clampf(soma * ESCALA_PROF, 0.0, 1.0),
				clampf(0.5 + f.x * 0.5, 0.0, 1.0),
				clampf(0.5 + f.y * 0.5, 0.0, 1.0),
				1.0))


func _novo_material(lamina: bool) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = AGUA_SHADER
	m.set_shader_parameter("campo", textura)
	m.set_shader_parameter("campo_poca", textura_poca)
	m.set_shader_parameter("campo_ret", ret)
	m.set_shader_parameter("lamina", lamina)
	m.set_shader_parameter("escala_prof", ESCALA_PROF)
	m.set_shader_parameter("escala_fluxo", ESCALA_FLUXO)
	m.set_shader_parameter("limiar", LIMIAR)
	return m


func _instancia(nome: String, malha: ArrayMesh, mat: ShaderMaterial) -> MeshInstance3D:
	var no := MeshInstance3D.new()
	no.name = nome
	no.mesh = malha
	if malha.get_surface_count() > 0:
		malha.surface_set_material(0, mat)
	# água não projeta sombra (e a fita fica no mesmo nível do leito)
	no.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return no


## FITA do riacho: 124 quadras × 6 segmentos seguindo `rio_x`/`largura_rio`.
## y = SUPERFICIE_RIO (a lâmina já é a superfície; o shader não a sobe).
func _fita() -> ArrayMesh:
	var m := _oficina()
	var z0 := Natureza.Z0
	var n := int(round(float(Natureza.ALTURA) / PASSO_Z))
	for i in range(n):
		var za := z0 + i * PASSO_Z
		var zb := za + PASSO_Z
		var xa := Natureza.rio_x(za)
		var xb := Natureza.rio_x(zb)
		var wa := Natureza.largura_rio(za)
		var wb := Natureza.largura_rio(zb)
		for j in range(SEGMENTOS):
			var ua := -1.0 + 2.0 * float(j) / SEGMENTOS
			var ub := -1.0 + 2.0 * float(j + 1) / SEGMENTOS
			var a := Vector3(xa + wa * ua, Natureza.SUPERFICIE_RIO, za)
			var b := Vector3(xa + wa * ub, Natureza.SUPERFICIE_RIO, za)
			var c := Vector3(xb + wb * ua, Natureza.SUPERFICIE_RIO, zb)
			var d := Vector3(xb + wb * ub, Natureza.SUPERFICIE_RIO, zb)
			var ta := Vector2(ua, float(i) / n)
			var tb := Vector2(ub, float(i) / n)
			var tc := Vector2(ua, float(i + 1) / n)
			var td := Vector2(ub, float(i + 1) / n)
			m.tri_uv(a, b, c, ta, tb, tc)
			m.tri_uv(b, d, c, tb, td, tc)
	return m.malha()


## POÇAS: UMA lâmina contínua sobre as células com água dinâmica. Cada célula
## molhada e as vizinhas de 1 célula (a folga da borda do campo filtrado) ganham
## quadras de PASSO_POCA; as células fixas do rio ficam de fora (a fita as cobre)
## e nenhuma quadra é emitida longe da água — o custo acompanha a poça, não o
## mapa. O shader lê o campo no MUNDO, sobe `prof` e descarta onde está seco: a
## borda é o limiar, não o recorte da malha. Sem água dinâmica a malha sai vazia.
func _pocas() -> ArrayMesh:
	var desenho := {}
	for cz in range(int(grade.altura)):
		for cx in range(int(grade.largura)):
			var i: int = grade.indice(Vector2i(cx, cz))
			if grade.rios.has(i) or float(grade.agua[i]) <= 0.0:
				continue
			# a célula molhada + as 8 vizinhas: é até onde o filtro linear do
			# campo espalha a borda antes do limiar.
			for dz in range(-1, 2):
				for dx in range(-1, 2):
					var c := Vector2i(cx + dx, cz + dz)
					if not grade.dentro(c):
						continue
					if grade.rios.has(grade.indice(c)):
						continue
					desenho[c] = true
	if desenho.is_empty():
		return _oficina().malha()
	var m := _oficina()
	var passos := maxi(1, int(round(1.0 / PASSO_POCA)))
	# ordem fixa (linha a linha): a malha é reproduzível entre reconstruções
	for cz in range(int(grade.altura)):
		for cx in range(int(grade.largura)):
			var c := Vector2i(cx, cz)
			if not desenho.has(c):
				continue
			var y: float = float(grade.chao[grade.indice(c)]) + ALTURA_POCA
			var x0 := Natureza.X0 + float(cx)
			var z0 := Natureza.Z0 + float(cz)
			for iz in range(passos):
				var za := z0 + iz * PASSO_POCA
				var zb := za + PASSO_POCA
				for ix in range(passos):
					var xa := x0 + ix * PASSO_POCA
					var xb := xa + PASSO_POCA
					var a := Vector3(xa, y, za)
					var b := Vector3(xb, y, za)
					var d := Vector3(xa, y, zb)
					var e := Vector3(xb, y, zb)
					m.tri_uv(a, b, d, Vector2.ZERO, Vector2.ZERO, Vector2.ZERO)
					m.tri_uv(b, e, d, Vector2.ZERO, Vector2.ZERO, Vector2.ZERO)
	return m.malha()


## Oficina de malha local: normais para CIMA, cor branca e UV; o winding já sai
## no sentido do Godot (frente horária) para a normal física de autoria.
func _oficina() -> RefCounted:
	return Oficina.new()


class Oficina:
	extends RefCounted
	var vertices := PackedVector3Array()
	var normais := PackedVector3Array()
	var cores := PackedColorArray()
	var uvs := PackedVector2Array()

	## Triângulo com normal para CIMA. `cross(b−a, c−a)·UP < 0` já é o winding
	## do Godot (frente horária); se vier ao contrário, troca b e c.
	func tri_uv(a: Vector3, b: Vector3, c: Vector3, ta: Vector2, tb: Vector2, tc: Vector2) -> void:
		if (b - a).cross(c - a).dot(Vector3.UP) > 0.0:
			var v := b
			b = c
			c = v
			var t := tb
			tb = tc
			tc = t
		for p in [a, b, c]:
			vertices.append(p)
			normais.append(Vector3.UP)
			cores.append(Color.WHITE)
		uvs.append_array(PackedVector2Array([ta, tb, tc]))

	func malha() -> ArrayMesh:
		if vertices.is_empty():
			return ArrayMesh.new()
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = vertices
		arrays[Mesh.ARRAY_NORMAL] = normais
		arrays[Mesh.ARRAY_COLOR] = cores
		arrays[Mesh.ARRAY_TEX_UV] = uvs
		var m := ArrayMesh.new()
		m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		return m
