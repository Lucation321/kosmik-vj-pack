// Crystal: translated from the TouchDesigner rig (lq_crystal.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Liquid / Crystal: reaction-diffusion (Gray-Scott, see lq_rd.frag) shaded as liquid metal. The V concentration is
// the height of a chrome film; troughs are black glossy fluid. Reflections from the studio HDRI.
//   input 0 = RD state (g = V), input 1 = studio HDRI
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, rate, 0, 0)
// At rest the pattern creeps almost invisibly. LOW = growth speed, MID = feed/kill drift (pattern morphs,
// and the relief gets deeper), beats drop new seeds. Scenes: 0 coral maze, 1 dividing cells, 2 worms / fingerprint.

vec3 env(vec3 d, float lod) {
    vec2 uv = vec2(atan(d.z, d.x) / 6.28318 + 0.5, 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159);
    vec3 e = textureLod(sTD2DInputs[1], uv, lod).rgb;   // HDRI stored as x / (1 + x) (tools/make_hdri_png.py)
    return e / max(1.0 - e, vec3(0.004));
}
vec3 tint(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
vec3 irid(float x) { return 0.5 + 0.5 * cos(6.28318 * (x * vec3(1.0, 1.18, 1.37) + vec3(0.0, 0.12, 0.25))); }

float H(vec2 uv) {
    float v = texture(sTD2DInputs[0], uv).g;
    return smoothstep(0.08, 0.38, v);
}

void main() {
    float org = uCtl.z, hue = uCtl.w, t = uTime.x;
    vec2 uv = i_uv;
    vec2 px = 1.0 / uTD2DInfos[0].res.zw;
    float h = H(uv);
    float hx = H(uv + vec2(px.x, 0.0)) - H(uv - vec2(px.x, 0.0));
    float hy = H(uv + vec2(0.0, px.y)) - H(uv - vec2(0.0, px.y));
    float depth = 1.2 + 2.0 * org + 0.8 * uAudio.x;
    vec3 n = normalize(vec3(-hx * depth, -hy * depth, 1.0));
    // view: looking down on a tilted plate; the env is spun slowly so highlights glide over the relief
    vec3 rd = normalize(vec3((uv - 0.5) * vec2(uTime.y, 1.0) * 0.6, -1.0));
    vec3 r = reflect(rd, n);
    float a = t * 0.08 + 0.6;
    vec3 rw = vec3(r.x * cos(a) - r.z * sin(a), r.y, r.x * sin(a) + r.z * cos(a));
    rw = vec3(rw.x, -rw.z, rw.y);                                   // plate faces the camera: z -> up
    vec3 e = env(rw, 0.5);
    float metal = smoothstep(0.15, 0.6, h);
    float slope = 1.0 - n.z;
    vec3 col = mix(e * 0.08, e * vec3(0.95, 0.96, 1.0), metal);
    col += irid(h * 1.5 + slope * 3.0 + t * 0.03) * slope * (0.15 + 0.6 * hue) * metal;
    col *= 0.6 + 0.4 * metal + 0.3 * slope;
    col = col / (1.0 + col * 0.5);
    float ta2 = clamp(hue * 4.0, 0.0, 1.0);
    col = mix(col, col * tint(hue) * 1.7, ta2 * 0.8);
    col *= (0.92 + 0.25 * uAudio.z) * uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
