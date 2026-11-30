// Blocks: translated from the TouchDesigner rig (hz_blocks.frag) by tools/td2ffgl.py.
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

// Haze / Blocks: the screen split into big blocks that light up one after another.
// LOW = speed of the chase, MID = softness: 0 hard cuts, 1 slow crossfades from block to block.
// Scenes: 0 left half / right half, 1 four quarters going round clockwise, 2 five columns chasing left to right.
void main() {
    vec2 uv = i_uv;
    float sc = hzScene();
    float n = sc < 0.5 ? 2.0 : (sc < 1.5 ? 4.0 : 5.0);
    float b;                                                // which block this pixel is in, in chase order
    if (sc < 1.5 && sc > 0.5) {
        float qx = step(0.5, uv.x), top = step(0.5, uv.y);
        b = top > 0.5 ? qx : 3.0 - qx;                      // TL 0, TR 1, BR 2, BL 3
    } else {
        b = min(floor(uv.x * n), n - 1.0);
    }
    float k = uTime.x * 2.5;
    float cur = mod(floor(k), n), nxt = mod(cur + 1.0, n);
    float soft = clamp(uCtl.z, 0.0, 1.0);
    float x = smoothstep(1.0 - soft, 1.0, fract(k));        // 0 -> 1 crossfade at the end of each step
    float m = (b == cur ? 1.0 - x : 0.0) + (b == nxt ? x : 0.0);
    // thin black gaps so the blocks read as blocks
    vec2 g = sc > 0.5 && sc < 1.5 ? abs(uv - 0.5) : vec2(abs(fract(uv.x * n + 0.5) - 0.5) / n, 1.0);
    float gap = 0.006;
    m *= smoothstep(gap, gap + 0.002, g.x * hzAsp()) * smoothstep(gap, gap + 0.002, g.y);
    hzOut(m);
}
