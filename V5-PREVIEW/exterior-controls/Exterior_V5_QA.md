# Exterior V5 verification

No external assets or changes to steering, wheel pivots, physics, collisions, cockpit camera, or side mirrors.

- AOYAMA, RX-7 and KAZE: actual donor window boundary edges welded and traced with rubber gaskets. Existing profiles, seals, windows and body dimensions preserved.
- AOYAMA and RX-7: registration assembly with recessed carrier, weathered reflective plate and two slotted fasteners; mounting sampled against nine points on original rear body surface, acceptance spread <=50 mm, skipped if safe mounting surface unavailable. Original KAZE and S15 plates preserved.
- AOYAMA: independently preserved imported exhaust meshes, dark fitted tip based on actual end cross-section (0.106 × 0.103 m), not a silver solid-disc appearance.
- KAZE: four lug seats / bolts, plain rotor face, model-specific tire identification. RX7: drilled rotor face and bronze wheels; AOYAMA: slotted rotor; all three have vented rotor edges, machined hat bolts, fixed caliper pads, bridge ribs, bleed tube, precise tire labels.
- S15 Moon and Night: four original wheel pivots retained; native tire sidewalls measure their own radii and width before placement of embossed identification. Moon retains original caliper. Night receives a fixed rearward caliper at all 4 original discs where it was absent. All enhancements follow existing wheel rotation/steering correctly.
- Existing prior structural and paint/lens materials retained. Existing licensed donor models and their recorded attribution untouched. New geometry, texture and text all locally generated. No new external models or audio.

## Test evidence

Actual Chromium/SwiftShader WebGL, fixed studio scene 1280×760, ACES, all four active cars and both S15 variants rendered front, rear, side and close wheel. Browser console exceptions/errors: 0. Output files verified-{aoyama,kaze,rx7,s15,s15-night}-{front,rear,side,wheel}.png, with measured bounding-box JSON alongside. No non-finite visual geometry bounding coordinates. Note initial baseline-* screenshots were taken after early wheel detailing, so only compare plate/gasket/exhaust changes with those, not all V4-to-V5 changes.

Render submissions (front studio camera, scene includes ground):
| Model | calls | triangles |
|---|---:|---:|
| AOYAMA |131|173105|
| KAZE |132|52092|
| RX-7 |276|137712|
| S15 Moon |101|209259|
| S15 Night |91|171266|

node --test tests/models.test.js: 8/8 pass, including S15 pivots/lights, both versions, independently rolling wheels and stationary brake calipers, source material preservation, active roster, driver and mirror tests.

Existing donor geometry limits the final silhouette/mesh accuracy; this is a detailed real-time visual overhaul, not a scan of a physical car. No claim of video-game production-level photorealism.
