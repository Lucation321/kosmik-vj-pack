// Snake: translated from the TouchDesigner rig (hz_snake.frag) by tools/td2ffgl.py.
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

// Haze / Snake: a white square (about 1/5 of the screen wide) travels a 5 x 3 grid like a snake: left to right
// along the top row, down, right to left, down, left to right, then the same way back.
// LOW = speed (about one cell a second at the default), MID = trail: fading copies of where it just was.
// Scenes: 0 glide, 1 jump from cell to cell (hard cuts), 2 two squares (the second runs the path the other way).
const float COLS = 5.0, ROWS = 3.0, N = 15.0;

vec2 cellCenter(float i) {                       // i = 0 .. N-1 along the snake path
    float r = floor(i / COLS);
    float c = mod(i, COLS);
    if (mod(r, 2.0) > 0.5) c = COLS - 1.0 - c;
    return vec2((c + 0.5) * hzAsp() / COLS, 1.0 - (r + 0.5) / ROWS);
}
vec2 pathPos(float s, bool jump) {               // s in cells, ping-pong over the path
    float L = N - 1.0;
    float u = mod(s, 2.0 * L);
    if (u > L) u = 2.0 * L - u;
    if (jump) u = floor(u + 0.5);
    float i = min(floor(u), L - 1.0);
    return mix(cellCenter(i), cellCenter(i + 1.0), u - i);
}

void main() {
    vec2 p = hzP();
    float sc = hzScene();
    bool jump = sc > 0.5 && sc < 1.5;
    float s = uTime.x * 3.3;
    vec2 h = vec2(0.155);                        // half size: a square about as tall as a row
    int trail = int(floor(uCtl.z * 12.0 + 0.5));
    float gap = jump ? 1.0 : 0.3;                // trail spacing in cells
    float m = 0.0;
    for (int k = 0; k <= 12; k++) {
        if (k > trail) break;
        float fk = float(k);
        float fade = 1.0 - fk / float(trail + 1);
        fade *= fade;
        m = max(m, hzBox(p, pathPos(s - fk * gap, jump), h) * fade);
        if (sc > 1.5)
            m = max(m, hzBox(p, pathPos(s + (N - 1.0) - fk * gap, false), h) * fade);
    }
    hzOut(m);
}
