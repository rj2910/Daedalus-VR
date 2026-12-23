import bpy, sys, os
fbx, webdir, animdir, out = sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=fbx)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
KEEP = ('Basis', 'AA_VI_', 'AK_03_', 'AK_09_', 'AK_10_', 'AK_25_', 'AK_44_', 'AK_45_', 'AK_27_')
for o in meshes:
    if o.data.shape_keys:
        for kb in list(o.data.shape_keys.key_blocks):
            if not kb.name.startswith(KEEP): o.shape_key_remove(kb)
        print('keys', o.name, [k.name for k in o.data.shape_keys.key_blocks])
for m in bpy.data.materials:
    if not m.use_nodes: continue
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != 'TEX_IMAGE' or not n.image: continue
        base = os.path.splitext(os.path.basename(n.image.filepath.replace('\\', '/')))[0]
        cand = [os.path.join(webdir, base + e) for e in ('.jpg', '.png')]
        cand = [c for c in cand if os.path.exists(c)]
        if cand:
            img = bpy.data.images.load(cand[0]); n.image = img
            if 'normal' in base: img.colorspace_settings.name = 'Non-Color'
        else: nt.nodes.remove(n)
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf:
        for s, v in (('Metallic', 0.0), ('Roughness', 0.62)):
            if s in bsdf.inputs and not bsdf.inputs[s].is_linked: bsdf.inputs[s].default_value = v
        if 'Specular IOR Level' in bsdf.inputs and not bsdf.inputs['Specular IOR Level'].is_linked: bsdf.inputs['Specular IOR Level'].default_value = 0.35
        alpha_linked = bsdf.inputs['Alpha'].is_linked
        if 'opacity' in m.name.lower() or alpha_linked:
            col = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image and 'opacity' in n.image.name.lower()), None)
            if col and not alpha_linked: nt.links.new(col.outputs['Alpha'], bsdf.inputs['Alpha'])
            m.blend_method = 'CLIP' if hasattr(m, 'blend_method') else None
            try: m.surface_render_method = 'DITHERED'
            except Exception: pass
            m.alpha_threshold = 0.45 if hasattr(m, 'alpha_threshold') else None
    print('mat', m.name, [n.image.name for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image], bsdf.inputs['Alpha'].is_linked if bsdf else None)
arm.animation_data_create()
scn = bpy.context.scene
for f in sorted(os.listdir(animdir)):
    if not f.endswith('.fbx'): continue
    name = f[:-4]
    before_o, before_a = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=os.path.join(animdir, f))
    new_o = [o for o in bpy.data.objects if o not in before_o]
    src = next((o for o in new_o if o.type == 'ARMATURE' and o.animation_data and o.animation_data.action), None)
    if not src: print('no action', f); continue
    sact = src.animation_data.action
    f0, f1 = int(sact.frame_range[0]), int(sact.frame_range[1])
    # retarget: every avatar bone copies its twin's world transform, then bake
    n = 0
    for pb in arm.pose.bones:
        if pb.name in src.pose.bones:
            c = pb.constraints.new('COPY_TRANSFORMS'); c.target = src; c.subtarget = pb.name; n += 1
    bpy.ops.object.mode_set(mode='OBJECT') if bpy.context.object and bpy.context.object.mode != 'OBJECT' else None
    for o in bpy.context.view_layer.objects: o.select_set(False)
    arm.select_set(True); bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='SELECT')
    arm.animation_data.action = None
    bpy.ops.nla.bake(frame_start=f0, frame_end=f1, step=1, only_selected=True, visual_keying=True, clear_constraints=True, use_current_action=False, bake_types={'POSE'})
    bpy.ops.object.mode_set(mode='OBJECT')
    act = arm.animation_data.action; act.name = name
    arm.animation_data.action = None
    tr = arm.animation_data.nla_tracks.new(); tr.name = name
    st = tr.strips.new(name, f0, act)
    if hasattr(st, 'action_slot') and len(getattr(act, 'slots', [])):
        try: st.action_slot = act.slots[0]
        except Exception as e: print('slot', e)
    tr.mute = False
    for o in new_o: bpy.data.objects.remove(o, do_unlink=True)
    for a2 in [a2 for a2 in bpy.data.actions if a2 not in before_a and a2 is not act]: bpy.data.actions.remove(a2)
    print('anim', name, f0, f1, 'bones', n)
arm.animation_data.action = None
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS',
    export_morph=True, export_morph_normal=False, export_skins=True, export_yup=True, export_force_sampling=True,
    export_optimize_animation_size=True, export_image_format='AUTO')
print('OUT', os.path.getsize(out))
