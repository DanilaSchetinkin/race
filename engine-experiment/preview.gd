extends Node3D
## Visual renderer experiment only. Motion is a scripted camera tour, not driving physics.
var routes: Array = []
var road_root: Node3D
var car: Node3D
var camera: Camera3D
var label: Label
var track: Dictionary
var track_index: int = 1
var cursor: float = 0.0
var paused: bool = false
var verifier: bool = false

func v(raw: Array) -> Vector3:
	return Vector3(float(raw[0]),float(raw[1]),float(raw[2]))

func _ready() -> void:
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://routes.json"))
	if not parsed is Dictionary or not parsed.has("routes"):
		push_error("Missing browser route export.")
		get_tree().quit(2)
		return
	routes = parsed.routes
	verifier = "--verify" in OS.get_cmdline_user_args()
	add_environment()
	camera = Camera3D.new()
	camera.fov = 58.0
	camera.far = 600.0
	add_child(camera)
	camera.current = true
	var overlay := CanvasLayer.new()
	add_child(overlay)
	label = Label.new()
	label.position = Vector2(18,18)
	label.add_theme_font_size_override("font_size",18)
	label.add_theme_color_override("font_color",Color(0.84,0.96,0.91))
	label.add_theme_color_override("font_outline_color",Color(0.01,0.02,0.04))
	label.add_theme_constant_override("outline_size",5)
	overlay.add_child(label)
	if verifier:
		for i in range(routes.size()):
			if not build_route(i):
				get_tree().quit(3)
				return
			print("ENGINE_ROUTE_OK ",track.id," points=",track.points.size()," width=",track.half," length=",track.length," car=",is_instance_valid(car))
		print("ENGINE_LAB_OK exported route geometry and original GLB loaded in Godot")
		get_tree().quit()
		return
	build_route(track_index)

func add_environment() -> void:
	var world := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.025,0.043,0.079)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.42,0.52,0.75)
	env.ambient_light_energy = 0.45
	env.fog_enabled = true
	env.fog_light_color = Color(0.14,0.21,0.34)
	env.fog_density = 0.007
	world.environment = env
	add_child(world)
	var moon := DirectionalLight3D.new()
	moon.rotation_degrees = Vector3(-48,-24,-8)
	moon.light_color = Color(0.69,0.80,1.0)
	moon.light_energy = 0.85
	moon.shadow_enabled = true
	add_child(moon)

func build_route(i: int) -> bool:
	track_index = i
	if is_instance_valid(road_root):
		remove_child(road_root)
		road_root.queue_free()
	road_root = Node3D.new()
	add_child(road_root)
	track = routes[i]
	var pts: Array = track.points
	if pts.size() < 4:
		push_error("Empty route")
		return false
	var half: float = float(track.half)
	var mesh := SurfaceTool.new()
	mesh.begin(Mesh.PRIMITIVE_TRIANGLES)
	for k in range(pts.size()):
		var p: Dictionary = pts[k]
		var q: Dictionary = pts[(k+1)%pts.size()]
		var a: Vector3 = v(p.p)
		var b: Vector3 = v(q.p)
		var na: Vector3 = v(p.n)
		var nb: Vector3 = v(q.n)
		var s1: float = float(p.s)
		var s2: float = float(q.s) if k < pts.size()-1 else float(track.length)
		var l := a-na*half
		var r := a+na*half
		var l2 := b-nb*half
		var r2 := b+nb*half
		var normal := (b-a).cross(na).normalized()
		if normal.y < 0:
			normal = -normal
		add_vert(mesh,l,Vector2(0,s1),normal)
		add_vert(mesh,r,Vector2(1,s1),normal)
		add_vert(mesh,l2,Vector2(0,s2),normal)
		add_vert(mesh,l2,Vector2(0,s2),normal)
		add_vert(mesh,r,Vector2(1,s1),normal)
		add_vert(mesh,r2,Vector2(1,s2),normal)
	var road := MeshInstance3D.new()
	road.mesh = mesh.commit()
	var mat := ShaderMaterial.new()
	mat.shader = preload("res://road.gdshader")
	mat.set_shader_parameter("half_width",half)
	mat.set_shader_parameter("parking",track.id=="parking")
	road.material_override = mat
	road_root.add_child(road)
	add_reference_posts(pts,half)
	var min_y := 0.0
	var min_x := 0.0
	var max_x := 0.0
	var min_z := 0.0
	var max_z := 0.0
	for p in pts:
		var pos := v(p.p)
		min_y=minf(min_y,pos.y)
		min_x=minf(min_x,pos.x);max_x=maxf(max_x,pos.x)
		min_z=minf(min_z,pos.z);max_z=maxf(max_z,pos.z)
	var ground := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(max_x-min_x+120,max_z-min_z+120)
	ground.mesh = plane
	ground.position = Vector3((min_x+max_x)*.5,min_y-.45,(min_z+max_z)*.5)
	var ground_mat := StandardMaterial3D.new()
	ground_mat.albedo_color = Color(0.04,0.065,0.077)
	ground_mat.roughness = 0.96
	ground.material_override = ground_mat
	road_root.add_child(ground)
	var model_path := "res://assets/s15-moon.glb"
	var car_resource := load(model_path) as PackedScene
	if car_resource == null:
		push_error("Import the S15 GLB before running the lab.")
		return false
	car = car_resource.instantiate() as Node3D
	road_root.add_child(car)
	cursor=0.0
	var spawn := Vector3(float(track.spawn.x),float(track.spawn.y),float(track.spawn.z))
	var nearest: float = INF
	for k in range(pts.size()):
		var error: float = v(pts[k].p).distance_squared_to(spawn)
		if error < nearest:
			nearest=error;cursor=float(k)
	update_view()
	return road.mesh.get_surface_count()==1

func add_vert(st: SurfaceTool,pos: Vector3,uv: Vector2,normal: Vector3) -> void:
	st.set_normal(normal)
	st.set_uv(uv)
	st.add_vertex(pos)

func add_reference_posts(pts: Array,half: float) -> void:
	# Lab-only simple markers; not the authored roadside hardware or collider set.
	var box := BoxMesh.new()
	box.size=Vector3(.09,.58,.09)
	var mat := StandardMaterial3D.new()
	mat.albedo_color=Color(.52,.57,.60)
	mat.metallic=.55
	mat.roughness=.45
	box.material=mat
	var multi:=MultiMesh.new()
	multi.mesh=box
	multi.transform_format=MultiMesh.TRANSFORM_3D
	multi.instance_count=2*ceili(pts.size()/5.0)
	var j:=0
	for k in range(0,pts.size(),5):
		var p: Dictionary=pts[k]
		for side in [-1,1]:
			var loc: Vector3=v(p.p)+v(p.n)*(half+.25)*float(side)+Vector3.UP*.29
			multi.set_instance_transform(j,Transform3D(Basis.IDENTITY,loc))
			j+=1
	var posts:=MultiMeshInstance3D.new()
	posts.multimesh=multi
	road_root.add_child(posts)
	for k in range(0,pts.size(),15):
		var p: Dictionary=pts[k]
		var light:=OmniLight3D.new()
		light.position=v(p.p)+v(p.n)*(half+.8)+Vector3.UP*4.5
		light.light_color=Color(1.0,.76,.46)
		light.light_energy=2.3
		light.omni_range=22
		light.shadow_enabled=false
		road_root.add_child(light)

func update_view() -> void:
	var pts: Array=track.points
	var a:=int(floor(cursor))%pts.size()
	var b:=(a+1)%pts.size()
	var fraction:=fmod(cursor,1.0)
	var pos:=v(pts[a].p).lerp(v(pts[b].p),fraction)
	var tangent:=v(pts[a].t).lerp(v(pts[b].t),fraction).normalized()
	car.position=pos+Vector3.UP*.025
	car.rotation.y=atan2(tangent.x,tangent.z)
	camera.position=pos-tangent*8.6+Vector3.UP*3.1
	camera.look_at(pos+tangent*8.0+Vector3.UP*.9,Vector3.UP)
	label.text="DRIFT KING / V6 ENGINE LAB  •  "+str(track.id).to_upper()+"\n"+str(pts.size())+" original points | "+str(round(float(track.length)))+" m | Godot visual experiment\n1 Parking    2 Touge    3 Wangan    SPACE Pause    ESC Exit\nScripted camera tour, not driving physics / authored scene."

func _process(delta: float) -> void:
	if verifier or paused or not is_instance_valid(car):
		return
	var pts: Array=track.points
	var i:=int(floor(cursor))%pts.size()
	var j:=(i+1)%pts.size()
	var metres:=maxf(.5,v(pts[i].p).distance_to(v(pts[j].p)))
	cursor=fmod(cursor+delta*8.0/metres,pts.size())
	update_view()

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		match event.physical_keycode:
			KEY_1: build_route(0)
			KEY_2: build_route(1)
			KEY_3: build_route(2)
			KEY_SPACE: paused=not paused
			KEY_ESCAPE: get_tree().quit()
