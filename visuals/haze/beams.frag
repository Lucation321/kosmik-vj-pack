// Beams: translated from the TouchDesigner rig (hz_beams.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Haze theme: very simple, bold shapes of light for a hazy room, where a busy picture turns to mush on the screen
// but a bright shape on black turns the haze between projector and screen into solid light (a dot = a rod,
// a line = a sheet, a ring = a cone). Prepended to every hz_<clip>.frag by tools/hz_build.py.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// Shared knob feel: LOW = speed, MID = the one "amount" of the clip, FILTER = colour (0 = white), HIGH = strobe (post).

const float TAU = 6.28318531;

// FILTER (Hue): 0 = pure white, turning it up runs through full-brightness colours and back to white at 1
vec3 hzTint() {
    float h = fract(uCtl.w);
    vec3 c = 0.5 + 0.5 * cos(TAU * (h + vec3(0.0, 0.33, 0.67)));
    c /= max(max(c.r, max(c.g, c.b)), 1e-3);
    float w = smoothstep(0.0, 0.06, h) * smoothstep(1.0, 0.94, h);
    return mix(vec3(1.0), c, w);
}
float hzScene() { return mod(floor(uExtra.x + 0.5), 3.0); }
float hzAsp() { return uTime.y; }
// p in screen units: x 0..aspect (left to right), y 0..1 (bottom to top)
vec2 hzP() { return vec2(vUV.s * uTime.y, vUV.t); }
float hzAA() { return 1.5 / 720.0; }
// 1 inside an axis-aligned box (centre c, half size h), soft by one pixel
float hzBox(vec2 p, vec2 c, vec2 h) {
    vec2 d = abs(p - c) - h;
    return 1.0 - smoothstep(-hzAA(), hzAA(), max(d.x, d.y));
}
// 1 on a band of half width w around distance d = 0
float hzBand(float d, float w) { return 1.0 - smoothstep(w - hzAA(), w + hzAA(), abs(d)); }
float hzPP(float x) { return 1.0 - abs(mod(x, 2.0) - 1.0); }                  // 0 -> 1 -> 0, period 2
float hzHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void hzOut(float m) {
    m = clamp(m, 0.0, 1.0);
    fragColor = (vec4(hzTint() * m * uCtl.x, m));
}

// Haze / Beams: thin lines of light. In haze every line becomes a sheet of light.
// LOW = speed, MID = how many lines (2 to 12).
// Scenes: 0 spokes from the middle turning slowly, 1 a fan from the bottom edge swinging left and right,
//         2 parallel vertical lines drifting across.
void main() {
    vec2 p = hzP();
    float sc = hzScene();
    float n = 2.0 + floor(uCtl.z * 10.0 + 0.5);
    float t = uTime.x;
    float w = 0.0065;                          // half width: thick enough to survive a blurry screen
    float m = 0.0;
    if (sc < 0.5) {
        vec2 q = p - vec2(hzAsp() * 0.5, 0.5);
        float a = atan(q.y, q.x) / TAU + t * 0.25;
        float d = abs(fract(a * n) - 0.5) / n * TAU * length(q);   // distance to the nearest spoke
        m = hzBand(d - 0.0, w) * smoothstep(0.0, 0.03, length(q));
    } else if (sc < 1.5) {
        vec2 o = vec2(hzAsp() * 0.5, -0.05);
        float swing = sin(t * 1.6) * 0.45;
        for (int i = 0; i < 12; i++) {
            if (float(i) >= n) break;
            float a = 1.5708 + swing + (float(i) / max(n - 1.0, 1.0) - 0.5) * 1.6;
            vec2 dir = vec2(cos(a), sin(a));
            vec2 v = p - o;
            float along = dot(v, dir);
            float d = abs(dot(v, vec2(-dir.y, dir.x)));
            m = max(m, hzBand(d, w) * step(0.0, along));
        }
    } else {
        float d = abs(fract(p.x / hzAsp() * n - t * 0.6) - 0.5) / n * hzAsp();
        m = hzBand(d, w);
    }
    hzOut(m);
}
