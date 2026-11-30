// Warp: translated from the TouchDesigner rig (ac_warp.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Acid / Warp: domain-warped fBm (after Inigo Quilez, "warp"): f(p + 4 q(p + 4 r(p))) with acid palettes.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, rate, 0, 0)
// At rest a still marbled lava. LOW lets it flow, MID is the warp amount (smooth to churning), mids add warp,
// the bass lifts the bright veins. Scenes: 0 acid lava, 1 op-art contour bands (moire), 2 oil slick.

vec3 pal(float t, vec3 a, vec3 b, vec3 c, vec3 d) { return a + b * cos(6.28318 * (c * t + d)); }

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
const mat2 M = mat2(0.8, 0.6, -0.6, 0.8);
float fbm(vec2 p) {
    float f = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { f += a * noise(p); p = M * p * 2.02; a *= 0.5; }
    return f / 0.96875;
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, organic = uCtl.z, hue = uCtl.w;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0) * (scene > 1.5 ? 2.2 : 3.0);
    float warp = 0.6 + 4.5 * organic + 1.5 * uAudio.y;

    vec2 q = vec2(fbm(p + vec2(0.0, 0.0) + 0.30 * t), fbm(p + vec2(5.2, 1.3) - 0.24 * t));
    vec2 r = vec2(fbm(p + warp * q + vec2(1.7, 9.2) + 0.15 * t), fbm(p + warp * q + vec2(8.3, 2.8) - 0.12 * t));
    float f = fbm(p + warp * r);

    vec3 col;
    if (scene < 0.5) {
        col = pal(f * 1.2 + length(q) * 0.6 + hue, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.33, 0.0, 0.67) + vec3(0.0, 0.2, 0.1));
        col = mix(col, vec3(0.9, 1.0, 0.1), smoothstep(0.55, 1.0, r.x) * 0.6);
        col *= smoothstep(0.3, 0.8, f) * 1.3 * (1.0 + 0.4 * uAudio.x * r.y);
    } else if (scene < 1.5) {
        float bands = sin(f * 60.0 + length(r) * 8.0);
        float b = smoothstep(-0.15, 0.15, bands);
        col = mix(vec3(0.02), pal(f + hue, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.0, 0.33, 0.67)), b);
        col *= 0.6 + 0.6 * f + 0.3 * uAudio.x;
    } else {
        float th = f * 3.0 + q.x * 2.0;
        col = pal(th + hue, vec3(0.5), vec3(0.5), vec3(1.0, 1.0, 1.0), vec3(0.0, 0.1, 0.2));
        col *= pow(smoothstep(0.2, 0.9, f), 1.5) * 1.5 * (1.0 + 0.5 * uAudio.x * q.y);
    }
    col *= 0.9 + 0.25 * uAudio.z;
    col *= uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
