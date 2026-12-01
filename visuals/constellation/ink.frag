// Ink: translated from the TouchDesigner rig (cn_ink.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Constellation theme: shared header, put in front of every cn_<clip>.frag by tools/cn_build.py.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// Input 0 is always the logo data texture assets/constellation/maps.png (16 bit, mipmapped):
//   r = ink lines, g = die-cut sticker outline, b = draw order along the strokes (main strokes 0..0.78,
//   small stars and sparkles 0.8..1, 0 off the ink), a = soft height (a dome over the sticker).
// Logo space: luv 0..1 over the square file, y up. The two big stars sit around (0.42, 0.48) and (0.67, 0.44).

#define PI 3.14159265
#define TAU 6.2831853
const vec2 PIVOT = vec2(0.53, 0.47);      // between the two stars

float h11(float x) { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec2 h22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return s;
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
vec3 pal(float h) { return 0.5 + 0.5 * cos(TAU * (h + vec3(0.0, 0.33, 0.67))); }
// the container's colours: pink, yellow, cyan, lilac
vec3 cpal(float i) {
    float k = mod(floor(i), 4.0);
    return k < 0.5 ? vec3(1.0, 0.36, 0.68) : k < 1.5 ? vec3(1.0, 0.86, 0.18) : k < 2.5 ? vec3(0.32, 0.86, 0.96) : vec3(0.74, 0.62, 1.0);
}
const vec3 NAVY = vec3(0.14, 0.15, 0.23);

// screen point, y in -0.5..0.5, x scaled by the aspect
vec2 P() { return (i_uv - 0.5) * vec2(uTime.y, 1.0); }
float sceneNo() { return mod(floor(uExtra.x + 0.5), 3.0); }

vec4 M(vec2 luv) {
    if (any(lessThan(luv, vec2(0.0))) || any(greaterThan(luv, vec2(1.0)))) return vec4(0.0);
    return texture(sTD2DInputs[0], luv);
}
vec4 Mb(vec2 luv, float lod) {               // blurred maps (mip level), for glows
    if (any(lessThan(luv, vec2(-0.2))) || any(greaterThan(luv, vec2(1.2)))) return vec4(0.0);
    return textureLod(sTD2DInputs[0], luv, lod);
}
// draw order around a pixel next to the ink (b is 0 off the ink, so b / r = mean order of the nearby ink)
float orderNear(vec4 mb) { return mb.b / max(mb.r, 1e-3); }

// Constellation / Ink: the logo draws itself, stroke by stroke, then wipes itself away and starts again.
// Scene 0 light pen: white glowing lines with a hot pen tip, the small stars pop in and twinkle.
// Scene 1 neon: the strokes are neon tubes in the container colours that flicker on one by one, buzz, go out.
// Scene 2 sticker: a white die-cut sticker grows from the middle while the navy lines are drawn on it.
// LOW = drawing speed (0 = frozen), MID = hand-drawn line boil + glow, TEMPO: a light pulse runs along the strokes
// on every beat, bass swells the logo, highs make the stars twinkle.

void main() {
    vec2 p = P();
    float t = uTime.x, sc = sceneNo();
    float low = uAudio.x, high = uAudio.z, beat = uAudio.w;
    float org = uCtl.z, hue = uCtl.w * TAU;

    float S = 0.44 * (1.0 + 0.035 * low);
    // line boil: the drawing is redrawn ~12 times per phase unit with a small wobble (hand-drawn animation look)
    float fr = floor(t * 12.0);
    vec2 jit = h22(vec2(fr, 3.1)) * 40.0;
    vec2 q = p + (vec2(vnoise(p * 7.0 + jit), vnoise(p * 7.0 + 31.0 + jit)) - 0.5) * 0.016 * smoothstep(0.1, 1.0, org);
    vec2 luv = q / (2.0 * S) + 0.5;
    vec4 m = M(luv);
    float ink = m.r, ord = m.b;
    vec4 mb = Mb(luv, 4.5);
    float ordb = orderNear(mb);

    // cycle: draw 0..0.42, hold, wipe 0.8..1
    float u = fract(t * 0.28 + 0.3);
    float T = clamp(u / 0.42, 0.0, 1.06);
    float E = clamp((u - 0.8) / 0.18, 0.0, 1.06);
    float vis = smoothstep(T + 0.004, T - 0.012, ord) * smoothstep(E - 0.03, E - 0.012, ord);
    float visb = smoothstep(T + 0.03, T - 0.04, ordb) * smoothstep(E - 0.06, E - 0.01, ordb);
    float drawing = step(u, 0.43);
    float pulse = exp(-abs(ord - (1.0 - beat)) * 22.0) * smoothstep(0.08, 0.3, beat);
    float sparkle = step(0.79, ord) * (0.55 + 0.45 * sin(t * 9.0 + ord * 300.0 + high * 6.0));

    vec3 col = vec3(0.0);
    float a = 0.0;

    if (sc < 0.5) {
        vec3 lineC = hueShift(vec3(0.82, 0.9, 1.0), hue);
        vec3 haloC = hueShift(vec3(0.45, 0.35, 1.0), hue);
        float tip = exp(-abs(ord - T) * 70.0) * drawing;
        float tipb = mb.r * exp(-abs(ordb - T) * 18.0) * drawing;
        float lv = ink * vis;
        col = lineC * lv * (0.85 + 0.6 * pulse + 0.5 * sparkle);
        col += vec3(1.0, 0.75, 0.95) * ink * tip * 1.5;
        col += haloC * mb.r * visb * (0.35 + 0.6 * org + 0.5 * pulse) * 1.4;
        col += vec3(1.0, 0.6, 0.9) * tipb * 1.8;
        a = lv;
    } else if (sc < 1.5) {
        // neon: strokes split into 10 tubes by their draw order; each lights at its own moment with a flicker
        float seg = floor(min(ord, 0.999) * 10.0);
        float segb = floor(min(ordb, 0.999) * 10.0);
        float un = fract(t * 0.2 + 0.15);
        float on = 0.0, onb = 0.0;
        for (int k = 0; k < 2; k++) {
            float s = k == 0 ? seg : segb;
            float ts = 0.04 + 0.5 * h11(s * 3.7);
            float flick = step(0.45, h21(vec2(s, floor(t * 30.0))));
            float o = step(ts + 0.04, un) + step(ts, un) * step(un, ts + 0.04) * flick;
            o *= 1.0 - step(0.94, un) * step(0.5, h21(vec2(s, floor(t * 40.0))));       // flicker out at the end
            o *= 0.85 + 0.15 * h21(vec2(s, floor(t * 50.0))) * org;                       // buzz
            if (k == 0) on = o; else onb = o;
        }
        vec3 cc = hueShift(cpal(seg + 0.0), hue);
        vec3 cb = hueShift(cpal(segb + 0.0), hue);
        float core = ink * on;
        col = mix(cc, vec3(1.0), 0.55) * core * (1.0 + 0.8 * pulse);
        col += cb * mb.r * onb * (0.6 + 0.8 * org + 0.6 * beat) * 1.3;
        col += cb * Mb(luv, 6.5).r * onb * 0.6;
        a = core;
    } else {
        // sticker: the white die-cut grows out from the middle, the lines are drawn on top
        float r = length((luv - PIVOT) * vec2(1.0, 1.0));
        float grow = smoothstep(r * 1.1 - 0.02, r * 1.1 + 0.02, T * 0.9) * smoothstep(E * 1.3 - 0.05, E * 1.3, r);
        float st = m.g * grow;
        vec3 paper = hueShift(vec3(1.0, 0.97, 0.99), hue) * (0.94 + 0.06 * fbm(luv * 40.0));
        float lv = ink * vis;
        vec3 inkC = mix(NAVY, hueShift(vec3(1.0, 0.3, 0.7), hue), pulse * 0.9);
        inkC = mix(hueShift(vec3(0.85, 0.88, 1.0), hue), inkC, smoothstep(0.2, 0.7, st));   // light lines off the sticker
        col = paper * st;
        col = mix(col, inkC, lv);
        col += vec3(1.0, 0.8, 0.9) * sparkle * step(0.79, ord) * lv * 0.6;
        a = max(st, lv);
    }
    col *= uCtl.x;
    fragColor = (vec4(col, a));
}
