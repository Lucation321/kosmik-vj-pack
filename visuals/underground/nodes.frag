// Nodes: translated from the TouchDesigner rig (ug_nodes.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Underground / Nodes: a node network (after the "node garden" pattern). Static at rest.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// LOW (speed) lets the nodes drift, MID (organic) wires more of them together,
// highs make the nodes swell, every beat lights a new random set of links. Scenes: 0 garden, 1 dense, 2 sparse + big nodes.

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

vec2 node(vec2 c, float t) {
    vec2 h = vec2(hash(c), hash(c + 17.3));
    return c + 0.5 + (h - 0.5) * 0.85 + 0.22 * vec2(sin(t * 0.7 + h.x * 6.28), cos(t * 0.55 + h.y * 6.28));
}

float seg(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    float rows = scene < 0.5 ? 11.0 : (scene < 1.5 ? 18.0 : 7.0);
    vec2 p = uv * rows;
    float px = rows / 720.0;
    float t = uTime.x, organic = uCtl.z;
    float high = uAudio.z, beat = uAudio.w;
    float link = 0.35 + 0.55 * organic;                // share of neighbour pairs that are wired
    float nodeR = (scene > 1.5 ? 0.13 : 0.085) * (1.0 + high * 0.6);

    vec2 cell = floor(p);
    float lines = 0.0, lit = 0.0, dots = 0.0;
    const vec2 OFS[4] = vec2[4](vec2(1.0, 0.0), vec2(0.0, 1.0), vec2(1.0, 1.0), vec2(1.0, -1.0));
    for (int j = -2; j <= 1; j++)
    for (int i = -2; i <= 1; i++) {
        vec2 c = cell + vec2(i, j);
        vec2 a = node(c, t);
        if (i >= -1 && j >= -1) dots = max(dots, 1.0 - smoothstep(nodeR - px, nodeR + px, length(p - a)));
        for (int k = 0; k < 4; k++) {
            vec2 c2 = c + OFS[k];
            float hk = hash(c * 1.31 + c2 * 0.77);
            if (hk > link) continue;
            float d = seg(p, a, node(c2, t));
            float on = 1.0 - smoothstep(px * 0.5, px * 1.6, d);
            lines = max(lines, on);
            lit = max(lit, on * step(hash(c + c2 + mod(floor(uTime.w), 61.0)), beat * 0.25));
        }
    }
    float v = max(lines * 0.55 + lit * 0.45, dots * 0.9);
    v *= 0.35 + 0.65 * uCtl.x;
    fragColor = (vec4(vec3(clamp(v, 0.0, 1.0)), 1.0));
}
