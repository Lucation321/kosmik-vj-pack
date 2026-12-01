// Shards: translated from the TouchDesigner rig (ug_shards.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Underground / Shards: shattered cells with hatched faces (after the "hex strands" pattern). Static at rest.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// LOW (speed) lets the cracks wander, MID (organic) hatches more cells, highs brighten the hatching,
// beats fill single shards. Scenes: 0 shards, 1 fine crackle, 2 large plates.

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 19.19)); }

vec2 seed(vec2 c, float t) {
    vec2 h = hash2(c);
    return 0.5 + 0.42 * sin(t * 0.4 + 6.2831 * h) * vec2(1.0, 0.8) + (h - 0.5) * 0.1;
}

// iq's voronoi with exact border distance. x = border distance, yz = offset to the seed, out id
vec3 voronoi(vec2 x, float t, out vec2 id) {
    vec2 n = floor(x), f = fract(x), mg = vec2(0.0), mr = vec2(0.0);
    float md = 8.0;
    for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(i, j);
        vec2 r = g + seed(n + g, t) - f;
        float d = dot(r, r);
        if (d < md) { md = d; mr = r; mg = g; }
    }
    md = 8.0;
    for (int j = -2; j <= 2; j++)
    for (int i = -2; i <= 2; i++) {
        vec2 g = mg + vec2(i, j);
        vec2 r = g + seed(n + g, t) - f;
        if (dot(mr - r, mr - r) > 0.00001) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
    }
    id = n + mg;
    return vec3(md, mr);
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    float rows = scene < 0.5 ? 7.0 : (scene < 1.5 ? 14.0 : 3.5);
    vec2 p = uv * rows;
    float px = rows / 720.0;
    float organic = uCtl.z, high = uAudio.z, beat = uAudio.w;

    vec2 id;
    vec3 vo = voronoi(p, uTime.x, id);
    float border = 1.0 - smoothstep(px * 0.6, px * 1.8, vo.x);

    // hatching: a tight stripe field in a random direction, fading out from one side of the cell
    float h = hash(id + 3.1);
    float hatched = step(h, 0.08 + 0.6 * organic * organic);
    float ang = hash(id + 9.7) * 3.14159;
    vec2 dir = vec2(cos(ang), sin(ang));
    float stripes = abs(fract(dot(p, dir) * 11.0) - 0.5);
    float hatch = (1.0 - smoothstep(0.12, 0.28, stripes)) * smoothstep(-0.2, 0.6, dot(-vo.yz, dir) + 0.3);
    hatch *= hatched * smoothstep(0.0, 0.06, vo.x) * (0.45 + 0.55 * high);

    float flash = step(hash(id + mod(floor(uTime.w), 61.0)), beat * 0.05) * 0.6;
    float v = max(border * 0.8, hatch * 0.7) + flash * smoothstep(0.0, 0.04, vo.x);
    v *= 0.35 + 0.65 * uCtl.x;
    fragColor = (vec4(vec3(clamp(v, 0.0, 1.0)), 1.0));
}
