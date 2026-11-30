// Dots: translated from the TouchDesigner rig (hz_dots.frag) by tools/td2ffgl.py.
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

// Haze / Dots: a few big dots of light. In haze every dot becomes a rod of light.
// LOW = speed, MID = how many dots (1 to 8).
// Scenes: 0 jump to new places on a grid at every step, 1 drift and bounce off the edges, 2 circle around the middle.
void main() {
    vec2 p = hzP();
    float sc = hzScene();
    float n = 1.0 + floor(uCtl.z * 7.0 + 0.5);
    float t = uTime.x;
    float rad = 0.07;
    float m = 0.0;
    for (int i = 0; i < 8; i++) {
        if (float(i) >= n) break;
        float fi = float(i);
        vec2 c;
        if (sc < 0.5) {
            float k = floor(t * 2.5);
            vec2 cell = floor(vec2(hzHash(vec2(k, fi)) * 7.0, hzHash(vec2(fi, k + 9.1)) * 4.0));
            c = (cell + 0.5) * vec2(hzAsp() / 7.0, 0.25);
        } else if (sc < 1.5) {
            vec2 v = vec2(0.31 + 0.2 * hzHash(vec2(fi, 1.0)), 0.23 + 0.17 * hzHash(vec2(fi, 2.0)));
            vec2 o = vec2(hzHash(vec2(fi, 3.0)), hzHash(vec2(fi, 4.0))) * 2.0;
            vec2 box = vec2(hzAsp(), 1.0) - 2.0 * rad;
            c = rad + vec2(hzPP(t * v.x * 2.0 / box.x + o.x) * box.x, hzPP(t * v.y * 2.0 / box.y + o.y) * box.y);
        } else {
            float a = t * 0.6 + fi / n * TAU;
            c = vec2(hzAsp() * 0.5, 0.5) + 0.32 * vec2(cos(a), sin(a));
        }
        m = max(m, 1.0 - smoothstep(rad - hzAA(), rad + hzAA(), length(p - c)));
    }
    hzOut(m);
}
