# Wangan V4 map changes

Original project-generated maps and model geometry. No external new assets. Existing Poly Haven CC0 Asphalt 01 textures (albedo/normal/roughness) retain their attribution. Other building envelope, store room, glass, sign, ship/train, paver and metal textures/materials are authored in project source; no new copied imagery. Sakura mesh updated by separate vegetation work.

- Three facade panel styles with seams, small aggregate and drainage streaks; setback ground-level shop volumes with three types of lit store, actual shelf/counter/merchandise, glass and shutter mats, framed windows, AC grille detail and roof parapets/antennae.
- Japanese pedestrian signage and realistic sidewalk service cabinets, access covers, granite kerbs, drain slats, static bicycles, rounded and wheeled service cars outside route.
- Wangan crossing railway with truss gusset/bolt metalwork, service conduits, HVAC, carriage doors and seat silhouettes, pantograph. Port containers with ISO corner castings and locking rods, dock bollards.
- Less uniform wet asphalt, wheel wear and paint chipped by texture, local dimmer reflections with lower intensity; downward shielded street fixtures, lower port and railway floodlight intensity. Cabin/physics/route untouched.

Route sample count 400, half-width 8.5 m, unchanged 1311.978683577849 m and spawn (0,0,-80). All six core curve, sample, spawn, nearest and drive-constrain functions match original V3 archive source. Geometry inspection: zero nonfinite transforms/positions. Sampled actual fence, parapet and curb beam centerlines at <=0.28 m intervals: 18,310; 6,007; 1,233 points respectively. Zero encroachment; minimum estimated geometry clearance from playable half-width: 0.417 m fence; 0.434 m parapet; 1.373 m new side kerb. Wangan complete-lap all four active cars test passed.

Screenshots are actual WebGL control camera views, not promotional reference imagery. Software SwiftShader rasterizer, not hardware GPU FPS benchmark.
