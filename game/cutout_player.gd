## Plays a maincharacter cutout export live: builds the character from its part PNGs and animates the parts from the exported keyframes.
## Not yet run in Godot: try it with an exported character and report anything off.
##
## Usage:
##   var p := CutoutPlayer.new(); add_child(p)
##   p.load_export("res://data/cutouts/ranger")     # the folder with cutout_export.json and parts/
##   p.play("walk", "e")                            # animation name, direction (e se s sw w nw n ne)
##   p.set_aim(angle)                               # optional: aim the weapon arm (radians); uses the rig numbers in the export
class_name CutoutPlayer
extends Node2D

var pixel_scale := 1.0  # game units per picture pixel, from the export
var data := {}
var folder := ""
var _view := ""
var _mirror := false
var _anim := {}
var _anim_name := ""
var _dir := ""
var _t := 0.0
var _nodes := {}       # part name -> Node2D (rotates about the part's pivot)
var _rest := {}        # part name -> Vector2 (offset from its parent's pivot)
var _lengths := {}     # part name -> Vector2 (its box size in the picture)
var _feet := Vector2.ZERO
var _hand = null       # Vector2 or null

func load_export(dir: String) -> bool:
	folder = dir
	var f := FileAccess.open(dir.path_join("cutout_export.json"), FileAccess.READ)
	if f == null:
		push_error("cutout: cannot open cutout_export.json in %s" % dir)
		return false
	data = JSON.parse_string(f.get_as_text())
	return data is Dictionary

func play(anim: String, dir: String) -> void:
	if anim == _anim_name and dir == _dir:
		return  # safe to call every frame: a running animation is not restarted
	_anim_name = anim
	_dir = dir
	var d: Dictionary = data["dirs"][dir]
	if d["view"] != _view:
		_build(d["view"])
	_mirror = d["mirror"]
	scale = Vector2(-pixel_scale if _mirror else pixel_scale, pixel_scale)
	_anim = data["animations"][anim][dir]
	_t = 0.0

## Aim the weapon arm: the hand goes where the rig puts it for this angle (radians, 0 = right). Not used during attack_melee, which animates the arm itself.
func set_aim(angle: float) -> void:
	var rig: Dictionary = data["rig"]
	_hand = Vector2(rig["shoulder"][0], rig["shoulder"][1]) + Vector2(cos(angle), sin(angle)) * float(rig["arm"])

## Where the weapon hand goes, relative to the feet in game units, or null to leave the arm to the animation.
func set_aim_hand(hand) -> void:
	_hand = hand

func _build(view: String) -> void:
	for c in get_children():
		c.queue_free()
	_nodes.clear()
	_rest.clear()
	_lengths.clear()
	_view = view
	pixel_scale = float(data["views"][view].get("pixel_scale", 1.0))
	var parts: Array = data["views"][view]["parts"]
	var by := {}
	var bottom := 0.0
	for p in parts:
		by[p["name"]] = p
		bottom = max(bottom, p["rect"]["y"] + p["rect"]["h"])
		_lengths[p["name"]] = Vector2(p["rect"]["w"], p["rect"]["h"])
	_feet = Vector2(by["torso"]["pivot"][0], bottom)  # the feet point is the origin of this node
	var done := {}
	var order: Array = []
	while order.size() < parts.size():
		var progressed := false
		for p in parts:
			if not done.has(p["name"]) and (p["parent"] == null or done.has(p["parent"])):
				order.append(p)
				done[p["name"]] = true
				progressed = true
		if not progressed:
			push_error("cutout: parts have a parent cycle")
			return
	for p in order:
		var pivot := Vector2(p["pivot"][0], p["pivot"][1])
		var parent_pivot := _feet
		var host: Node = self
		if p["parent"] != null:
			var pp: Dictionary = by[p["parent"]]
			parent_pivot = Vector2(pp["pivot"][0], pp["pivot"][1])
			host = _nodes[p["parent"]]
		var n := Node2D.new()
		n.name = p["name"]
		n.z_index = int(p["z"])
		_rest[p["name"]] = pivot - parent_pivot
		n.position = _rest[p["name"]]
		var s := Sprite2D.new()
		s.centered = false
		s.texture = _load_texture(folder.path_join("parts/%s_%s.png" % [view, p["name"]]))
		s.position = Vector2(p["rect"]["x"], p["rect"]["y"]) - pivot
		n.add_child(s)
		host.add_child(n)
		_nodes[p["name"]] = n

func _load_texture(path: String) -> Texture2D:
	if ResourceLoader.exists(path):
		return load(path) as Texture2D  # works in exported games, where only the imported texture is packed
	var img := Image.load_from_file(path)  # a loose file (for example in user://)
	return ImageTexture.create_from_image(img) if img != null else null

func _process(delta: float) -> void:
	if _anim.is_empty() or _nodes.is_empty():
		return
	_t += delta
	var dur: float = _anim["duration"]
	_t = fmod(_t, dur) if _anim["loop"] else min(_t, dur)
	for tr in _anim["tracks"]:
		var n: Node2D = _nodes.get(tr["part"])
		if n == null:
			continue
		var k := _sample(tr["keys"], _t)
		n.rotation = k[0]
		n.position = _rest[tr["part"]] + k[1]
	if _hand != null and _anim_name != "attack_melee":
		_reach(_hand)

func _sample(keys: Array, t: float) -> Array:
	var i := 1
	while i < keys.size() - 1 and keys[i]["t"] < t:
		i += 1
	var a: Dictionary = keys[i - 1]
	var b: Dictionary = keys[i]
	var span: float = b["t"] - a["t"]
	var f: float = 0.0 if span <= 0.0 else clamp((t - a["t"]) / span, 0.0, 1.0)
	var pa := Vector2(a["pos"][0], a["pos"][1])
	var pb := Vector2(b["pos"][0], b["pos"][1])
	return [lerp(float(a["rot"]), float(b["rot"]), f), pa.lerp(pb, f)]

## Two-bone reach: turns the weapon arm so its end meets the hand point. The art hangs down at rotation 0.
func _reach(hand: Vector2) -> void:
	var up: Node2D = _nodes.get("arm_weapon_up")
	var lo: Node2D = _nodes.get("arm_weapon_lo")
	if up == null or lo == null:
		return
	var l1: float = _lengths["arm_weapon_up"].y
	var l2: float = _lengths["arm_weapon_lo"].y
	# everything below is in this node's picture space (feet = origin, no mirroring or scale)
	var target := Vector2(-hand.x if _mirror else hand.x, hand.y) / pixel_scale
	var shoulder := to_local(up.global_position)
	var to := target - shoulder
	var d: float = clamp(to.length(), abs(l1 - l2) + 0.01, l1 + l2 - 0.01)
	var a := acos(clamp((l1 * l1 + d * d - l2 * l2) / (2.0 * l1 * d), -1.0, 1.0))
	var inner := acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2.0 * l1 * l2), -1.0, 1.0))
	var parent_rot := (get_global_transform().affine_inverse() * (up.get_parent() as Node2D).get_global_transform()).get_rotation()
	up.rotation = to.angle() + a - PI / 2.0 - parent_rot  # elbow bends downwards
	lo.rotation = -(PI - inner)
