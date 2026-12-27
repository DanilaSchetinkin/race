shader_type spatial;
render_mode cull_disabled;
uniform float half_width = 6.2;
uniform bool parking = false;
float hash(vec2 p) { return fract(sin(dot(p,vec2(23.17,71.62)))*43758.5453); }
void fragment() {
    vec2 metres = vec2((UV.x-.5)*half_width*2.0,UV.y);
    float grain = hash(floor(metres*45.0));
    vec3 asphalt = mix(vec3(.045,.054,.064),vec3(.078,.088,.10),grain);
    float edge = 1.0-smoothstep(.04,.085,abs(abs(metres.x)-(half_width-.40)));
    float centre = 1.0-smoothstep(.045,.07,abs(metres.x));
    float dash = step(.47,fract(metres.y*.22));
    vec3 marks = mix(vec3(.89,.64,.22),vec3(.72,.76,.78),float(parking));
    ALBEDO = mix(asphalt,vec3(.65,.69,.71),edge*.75);
    ALBEDO = mix(ALBEDO,marks,centre*mix(1.0,dash,float(parking))*.83);
    ROUGHNESS = mix(.39,.66,grain);
    METALLIC = .015;
}
