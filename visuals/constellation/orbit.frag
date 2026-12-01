// Orbit: translated from the TouchDesigner rig (cn_orbit.frag) by tools/td2ffgl.py.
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

// Constellation / Orbit: the swooshes swing around the two stars.
// Scene 0 twist: the stars stay put while the swooshes wind up and unwind around them (a twist that grows with the
//   distance from the stars), with coloured motion echoes. Beats kick the twist.
// Scene 1 spin: the whole logo turns a quarter on every beat (slowly on its own at rest), the red / green / blue
//   copies lag behind and split apart on the turn.
// Scene 2 kaleido: the logo folded into a turning mandala; MID = 4 to 10 segments.
// LOW = motion (0 = frozen), MID = how far it winds / how much echo, TEMPO: bass swells, beats kick, highs glint.

float twistAmt(float tt, float org, float beat) {
    return 1.25 * sin(tt * 0.9) * (0.35 + org) + 0.7 * beat * beat;
}

vec2 twistUV(vec2 luv, float k) {
    vec2 d = luv - PIVOT;
    float r = length(d);
    return PIVOT + rot(k * smoothstep(0.07, 0.48, r)) * d;
}

void main() {
    vec2 p = P();
    float t = uTime.x, sc = sceneNo();
    float low = uAudio.x, high = uAudio.z, beat = uAudio.w;
    float org = uCtl.z, hue = uCtl.w * TAU;
    vec3 col = vec3(0.0);
    float a = 0.0;

    if (sc < 0.5) {
        float S = 0.44 * (1.0 + 0.04 * low);
        vec2 luv = p / (2.0 * S) + 0.5;
        // echoes first (behind), then the logo itself
        int n = int(2.0 + floor(org * 6.0));
        for (int i = 7; i >= 1; i--) {
            if (i > n) continue;
            float fi = float(i);
            float k = twistAmt(t - fi * 0.06, org, beat * (1.0 - fi * 0.1));
            vec4 m = M(twistUV(luv, k));
            float w = (1.0 - fi / float(n + 1)) * 0.55;
            col = max(col, hueShift(cpal(fi), hue) * m.r * w);
        }
        float k0 = twistAmt(t, org, beat);
        vec2 tu = twistUV(luv, k0);
        vec4 m = M(tu);
        vec4 mb = Mb(tu, 4.5);
        float spark = step(0.79, m.b) * (0.6 + 0.8 * high);
        vec3 lineC = hueShift(vec3(0.92, 0.95, 1.0), hue);
        col = mix(col, lineC * (1.0 + spark), m.r);
        col += hueShift(vec3(0.55, 0.4, 1.0), hue) * mb.r * (0.3 + 0.5 * beat);
        a = m.r;
    } else if (sc < 1.5) {
        float S = 0.43 * (1.0 + 0.05 * low + 0.04 * beat);
        float n = uTime.w;
        float base = (n - pow(beat, 1.5)) * (PI * 0.5) * -1.0 + t * 0.35;
        float lag = (0.05 + 0.25 * org) * (0.25 + beat);
        vec3 rgb = vec3(0.0);
        for (int c = 0; c < 3; c++) {
            float ang = base + lag * float(c - 1);
            vec2 luv = rot(ang) * p / (2.0 * S) + 0.5;
            luv = PIVOT + (luv - 0.5);                   // turn around the stars, not the file centre
            float ink = M(luv).r;
            if (c == 0) rgb.r = ink; else if (c == 1) rgb.g = ink; else rgb.b = ink;
        }
        vec2 luv0 = PIVOT + (rot(base) * p / (2.0 * S));
        vec4 mb = Mb(luv0, 4.0);
        col = hueShift(rgb, hue) + hueShift(vec3(0.4, 0.3, 0.9), hue) * mb.r * (0.25 + 0.5 * beat);
        a = max(rgb.r, max(rgb.g, rgb.b));
    } else {
        float segs = floor(4.0 + org * 6.0);
        float r = length(p) * (1.0 - 0.08 * low);
        float an = atan(p.y, p.x) + t * 0.25;
        float w = TAU / segs;
        an = mod(an, w);
        an = abs(an - w * 0.5);
        vec2 q = r * vec2(cos(an), sin(an));
        vec2 luv = PIVOT + rot(-t * 0.15) * (q - vec2(0.05, 0.0)) * 1.15 + vec2(-0.12, 0.02);
        vec4 m = M(luv);
        vec4 mb = Mb(luv, 4.0);
        vec3 c = hueShift(pal(r * 1.4 - t * 0.2 + 0.55), hue);
        c = mix(c, vec3(1.0), 0.35 + 0.4 * beat);
        col = c * m.r + c * mb.r * 0.35 * (0.5 + beat);
        col *= smoothstep(0.62, 0.45, r) + 0.0;
        a = m.r * smoothstep(0.62, 0.45, r);
    }
    col *= uCtl.x;
    fragColor = (vec4(col, a));
}
