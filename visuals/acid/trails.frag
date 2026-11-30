// Trails: translated from the TouchDesigner rig (ac_trails.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Acid / Trails: feedback tunnel. A seed shape is drawn over the previous frame, which is zoomed, turned,
// warped and hue-shifted a little every frame. Input 0 = Feedback TOP (previous frame of this shader).
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, rate, 0, 0)
// The per-frame transform scales with the phase rate (uExtra.y), so at Speed 0 the picture is completely still and
// at the default Speed it barely creeps. MID = trail length + swirl warp. Beats kick the seed brighter.
// Scenes: 0 moire rings, 1 lissajous knot, 2 star polygon.

vec3 pal(float t, vec3 a, vec3 b, vec3 c, vec3 d) { return a + b * cos(6.28318 * (c * t + d)); }

vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}

float seg(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, organic = uCtl.z, hue = uCtl.w;
    float rate = uExtra.y;                     // phase units per second
    float stp = rate / 60.0 * 40.0;           // per-frame transform amount
    float asp = uTime.y;
    vec2 uv = (i_uv - 0.5) * vec2(asp, 1.0);

    // feedback transform: zoom in, rotate, swirl
    float r = length(uv);
    float rot = stp * 0.035 + stp * organic * 0.08 * sin(r * 6.0 - t);
    vec2 q = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * uv;
    q *= 1.0 - stp * 0.012 * (1.0 + 0.5 * uAudio.x);
    q += stp * organic * 0.004 * vec2(sin(q.y * 9.0 + t), cos(q.x * 9.0 - t));
    vec2 fuv = q / vec2(asp, 1.0) + 0.5;
    vec3 prev = texture(sTD2DInputs[0], fuv).rgb;
    prev = hueShift(prev, stp * 0.05);
    float decay = mix(0.90, 0.985, organic);
    decay = mix(1.0, decay, clamp(stp * 4.0, 0.0, 1.0));   // frozen = nothing fades
    prev *= decay;

    // seed
    float d;
    if (scene < 0.5) {
        vec2 o = 0.08 * vec2(sin(t * 0.7), cos(t * 0.5));
        float a = sin(length(uv - o) * 70.0), b = sin(length(uv + o) * 70.0);
        d = smoothstep(0.92, 1.0, a * b) * smoothstep(0.45, 0.2, r);
        d = max(d, 1.0 - smoothstep(0.004, 0.008, abs(r - 0.33)));
    } else if (scene < 1.5) {
        d = 0.0;
        for (int i = 0; i < 48; i++) {
            float s = float(i) / 48.0 * 6.28318;
            vec2 a = 0.32 * vec2(sin(3.0 * s + t), sin(2.0 * s));
            float s2 = s + 6.28318 / 48.0;
            vec2 b = 0.32 * vec2(sin(3.0 * s2 + t), sin(2.0 * s2));
            d = max(d, 1.0 - smoothstep(0.002, 0.006, seg(uv, a, b)));
        }
    } else {
        d = 0.0;
        float n = 5.0;
        for (int i = 0; i < 5; i++) {
            float a0 = float(i) * 2.0 * 6.28318 / n + t * 0.3;
            float a1 = float(i + 1) * 2.0 * 6.28318 / n + t * 0.3;
            d = max(d, 1.0 - smoothstep(0.003, 0.007, seg(uv, 0.3 * vec2(cos(a0), sin(a0)), 0.3 * vec2(cos(a1), sin(a1)))));
        }
    }
    vec3 seedCol = pal(t * 0.1 + hue + r, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.0, 0.33, 0.67)) * (0.8 + 0.6 * uAudio.w);
    vec3 col = max(prev, seedCol * d * uCtl.x);
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
