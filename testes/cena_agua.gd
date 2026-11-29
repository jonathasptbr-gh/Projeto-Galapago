extends Node3D
## CENA LEVE DE PROVA DA ÁGUA — fora do jogo normal; só para a captura e o
## oráculo olharem de perto. Monta o MESMO desenho do mapa
## (`Natureza.agua_mapa` + `AguaRio`) num palco mínimo (sem a mata densa), com
## um chão de banco e um sol, e deposita água como a bola do tiro faria.
##
##   xvfb-run -a -s "-screen 0 360x640x24" godot --path . \
##     --rendering-method gl_compatibility --rendering-driver opengl3 \
##     --resolution 360x640 --write-movie ~/tmp/agua/q.png --fixed-fps 10 \
##     --quit-after 12 --scene res://testes/cena_agua.tscn -- --agua-cena=rio
##
## Modos (`--agua-cena=`):
##   rio       — olho sobre o canal; o VENTO vai de LESTE, atravessado de
##               propósito, para provar que a ondulação, os filetes e a espuma
##               seguem a CORRENTEZA e não o vento;
##   poca      — depósito de 0,35 numa célula de terra, visto de perto;
##   poca_topo — o mesmo depósito visto de cima (a borda contínua da lâmina);
##   poca_depois — o mesmo, com 9 s de simulação ADIANTADOS: a lâmina já secou
##                 e sobra o CHÃO ÚMIDO (o alpha do campo no natural.gdshader).
##
## Nada aqui muda a jogabilidade: é uma cena de teste como as de `testes/`.

const Natureza := preload("res://sim/natureza.gd")
const AguaRio := preload("res://jogo/mundo3d/natureza/agua_rio.gd")
const Natural := preload("res://jogo/mundo3d/natureza/natural.gdshader")

## z do centro do quadro do rio (espaço local do mapa).
const Z_RIO := -4.0
## célula de terra onde a poça é depositada (x, z locais).
const POCA_EM := Vector2(-3.5, 2.0)
## volume/raio do depósito: os mesmos do tiro sem carga (dados/acoes.json).
const VOLUME := 0.35
const RAIO := 0.9

var agua: RefCounted
var no_agua: Node3D
var camera: Camera3D
var _modo := "rio"
var _tempo := 0.0


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--agua-cena="):
			_modo = a.trim_prefix("--agua-cena=")
	_luz()
	agua = Natureza.agua_mapa({})
	no_agua = AguaRio.new()
	no_agua.name = "Agua"
	no_agua.position = Natureza.origem_3d()
	add_child(no_agua)
	no_agua.construir(agua)
	if _modo == "rio":
		_bancos()
		_camera_rio()
	else:
		_chao_molhado()
		_depositar()
		if _modo == "poca_depois":
			# adianta a sim: a lâmina seca e fica só o chão molhado
			for i in range(540):
				agua.passo(1.0 / 60.0)
			no_agua.atualizar()
		_camera_poca()
	no_agua.aplicar_vento(Vector2(1.0, 0.0), 0.8, 0.0)


func _process(delta: float) -> void:
	_tempo += delta
	if agua != null:
		agua.passo(delta)
		no_agua.atualizar()
		no_agua.aplicar_vento(Vector2(1.0, 0.0), 0.8, _tempo)


# --- palco -------------------------------------------------------------------

func _luz() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color("#9fd3e6")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("#b8dcc8")
	env.ambient_light_energy = 0.55
	env.ambient_light_sky_contribution = 0.0
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	env.tonemap_exposure = 1.0
	var mundo := WorldEnvironment.new()
	mundo.environment = env
	add_child(mundo)
	var sol := DirectionalLight3D.new()
	sol.rotation_degrees = Vector3(-50.0, -32.0, 0.0)
	sol.light_color = Color("#fff0cf")
	sol.light_energy = 1.25
	add_child(sol)


func _camera_rio() -> void:
	var alvo := Vector3(Natureza.origem_3d().x + Natureza.rio_x(Z_RIO),
		Natureza.origem_3d().y + Natureza.SUPERFICIE_RIO,
		Natureza.origem_3d().z + Z_RIO)
	camera = Camera3D.new()
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.size = 5.5
	add_child(camera)
	camera.look_at_from_position(alvo + Vector3(0.3, 6.0, 2.6), alvo, Vector3.UP)
	camera.current = true


func _camera_poca() -> void:
	var alvo := Vector3(Natureza.origem_3d().x + POCA_EM.x, Natureza.origem_3d().y,
		Natureza.origem_3d().z + POCA_EM.y)
	camera = Camera3D.new()
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	add_child(camera)
	if _modo == "poca_topo" or _modo == "poca_depois":
		camera.size = 7.5
		camera.look_at_from_position(alvo + Vector3(0.01, 8.0, 0.02), alvo, Vector3.UP)
	else:
		camera.size = 9.0
		camera.look_at_from_position(alvo + Vector3(2.2, 6.5, 4.0), alvo, Vector3.UP)
	camera.current = true


## Chão do pote da poça: o natural.gdshader com a umidade do campo (é o que o
## mapa usa); plano grande o bastante para a poça e o chão ao redor.
func _chao_molhado() -> void:
	var pincel := Pincel.new()
	pincel.cor = Color("#5d7a45")
	var cx := Natureza.origem_3d().x + POCA_EM.x
	var cz := Natureza.origem_3d().z + POCA_EM.y
	var y := Natureza.origem_3d().y
	var a := Vector3(cx - 9.0, y, cz - 9.0)
	var b := Vector3(cx + 9.0, y, cz - 9.0)
	var c := Vector3(cx - 9.0, y, cz + 9.0)
	var d := Vector3(cx + 9.0, y, cz + 9.0)
	pincel.tri(a, b, c, Vector3.UP)
	pincel.tri(b, d, c, Vector3.UP)
	var no := MeshInstance3D.new()
	no.mesh = pincel.malha()
	var mat := ShaderMaterial.new()
	mat.shader = Natural
	mat.set_shader_parameter("usar_umidade", true)
	mat.set_shader_parameter("campo_agua", no_agua.textura)
	mat.set_shader_parameter("campo_ret", no_agua.ret)
	no.material_override = mat
	add_child(no)


## Bancos, leito e paredes do canal no trecho filmado (o palco do rio). Segue
## `rio_x`/`largura_rio` como a fita; o leito fica `FUNDO_RIO` abaixo.
func _bancos() -> void:
	var passo := 0.5
	var y_banco := Natureza.origem_3d().y
	var y_leito := y_banco + Natureza.FUNDO_RIO
	var pincel_banco := Pincel.new()
	var pincel_leito := Pincel.new()
	var ox := Natureza.origem_3d().x
	var oz := Natureza.origem_3d().z
	var z := Z_RIO - 5.0
	while z < Z_RIO + 5.0:
		var za := z
		var zb := z + passo
		var xla := Natureza.rio_x(za) - Natureza.largura_rio(za)
		var xlb := Natureza.rio_x(zb) - Natureza.largura_rio(zb)
		var xra := Natureza.rio_x(za) + Natureza.largura_rio(za)
		var xrb := Natureza.rio_x(zb) + Natureza.largura_rio(zb)
		for lado in [-1.0, 1.0]:
			var x_far: float = lado * 9.0
			var beira_a := Vector3(ox + (xla if lado < 0.0 else xra), y_banco, oz + za)
			var beira_b := Vector3(ox + (xlb if lado < 0.0 else xrb), y_banco, oz + zb)
			var fora_a := Vector3(ox + x_far, y_banco, oz + za)
			var fora_b := Vector3(ox + x_far, y_banco, oz + zb)
			pincel_banco.tri(fora_a, fora_b, beira_a, Vector3.UP)
			pincel_banco.tri(fora_b, beira_b, beira_a, Vector3.UP)
			# PAREDE do canal (do banco até o leito), normal para o canal
			var normal := Vector3(-lado, 0.0, 0.0)
			var baixo_a := Vector3(beira_a.x, y_leito, oz + za)
			var baixo_b := Vector3(beira_b.x, y_leito, oz + zb)
			pincel_banco.tri(beira_a, beira_b, baixo_a, normal)
			pincel_banco.tri(beira_b, baixo_b, baixo_a, normal)
		# LEITO entre as margens
		pincel_leito.tri(Vector3(ox + xla, y_leito, oz + za), Vector3(ox + xra, y_leito, oz + za),
			Vector3(ox + xlb, y_leito, oz + zb), Vector3.UP)
		pincel_leito.tri(Vector3(ox + xra, y_leito, oz + za), Vector3(ox + xrb, y_leito, oz + zb),
			Vector3(ox + xlb, y_leito, oz + zb), Vector3.UP)
		z += passo
	_add_malha(pincel_banco, Color("#4d6b39"))
	_add_malha(pincel_leito, Color("#4a3b2a"))


func _add_malha(pincel: Pincel, cor: Color) -> void:
	var no := MeshInstance3D.new()
	no.mesh = pincel.malha()
	var mat := StandardMaterial3D.new()
	mat.albedo_color = cor
	mat.roughness = 0.95
	no.material_override = mat
	add_child(no)


func _depositar() -> void:
	var celula := Natureza.celula_local(POCA_EM.x, POCA_EM.y)
	agua.adicionar_agua(celula, VOLUME, RAIO)
	no_agua.atualizar()
## Construtor de triângulos com normal de autoria; corrige o winding para o
## sentido do Godot (frente horária), como a Oficina do `agua_rio.gd`.
class Pincel:
	extends RefCounted
	var vertices := PackedVector3Array()
	var normais := PackedVector3Array()
	var cores := PackedColorArray()
	var cor := Color.WHITE

	func tri(a: Vector3, b: Vector3, c: Vector3, normal: Vector3) -> void:
		if (b - a).cross(c - a).dot(normal) > 0.0:
			var t := b
			b = c
			c = t
		for p in [a, b, c]:
			vertices.append(p)
			normais.append(normal)
			cores.append(cor)

	func malha() -> ArrayMesh:
		if vertices.is_empty():
			return ArrayMesh.new()
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = vertices
		arrays[Mesh.ARRAY_NORMAL] = normais
		arrays[Mesh.ARRAY_COLOR] = cores
		var m := ArrayMesh.new()
		m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		return m
