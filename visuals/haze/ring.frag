// Ring: translated from the TouchDesigner rig (hz_ring.frag) by tools/td2ffgl.py.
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

// Haze / Ring: a thick ring of light grows from the middle until it leaves the screen, then the next one starts.
// In haze it becomes a widening cone of light. LOW = speed, MID = ring thickness.
// Scenes: 0 circle growing, 1 circle shrinking into the middle, 2 square frame growing.
void main() {
    vec2 q = (i_uv - 0.5) * vec2(hzAsp(), 1.0);
    float sc = hzScene();
    float r = sc > 1.5 ? max(abs(q.x), abs(q.y)) : length(q);
    float f = fract(uTime.x * 0.9);
    float R = (sc > 0.5 && sc < 1.5 ? 1.0 - f : f) * 1.12;
    float w = mix(0.006, 0.12, uCtl.z);
    hzOut(hzBand(r - R, w));
}
