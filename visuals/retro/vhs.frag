// VHS: translated from the TouchDesigner rig (rg_vhs.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Retro: VHS. A worn video tape on a curved CRT, with VCR on-screen text (PLAY, SP, timecode).
// Inputs: 0 font (glyphs + strings), 1 the constellation logo, no input 2 (TD: own footage; scene 1 shows procedural hills here).
// Scenes: 0 colour-bar test card with the logo in the circle, 1 "[logo] HOME VIDEO" (procedural hills here),
//         2 blue "VIDEO 1" screen with the logo.
// At rest: a still frame with soft chroma bleed. LOW = tape runs (timecode, footage, noise), MID = tape damage
// (jitter, tracking band, dropouts, colour bleed), TEMPO: bass wobbles the vertical hold, beats kick the tracking.
#define RG_FONT 0
#define RG_LOGO 1
// Retro theme: shared helpers, prepended to every rg_*.frag when it is pushed into its GLSL TOP.
// The clip defines RG_FONT / RG_CAT / RG_LOGO ... (input indices) before this file when it uses them.
// RG_FONT = rg_lib/font: the glyph atlas (top 256 rows) with the strings texture under it (80 rows).
//   uAudio = low, mid, high, beat (already scaled by Audiogain)
//   uCtl   = intensity * active, Speed, Organic, Hue
//   uTime  = phase (rate = Speed^2 * 1.2, 0 = frozen), aspect, Glitch, beatcount
//   uExtra = Scene, rate, Audiogain, 0
// Screen space: sp = pixel position with y DOWN (0,0 = top left of the 1280x720 canvas), like an old GUI.

#define PH    uTime.x
#define SPEED uCtl.y
#define ORG   uCtl.z
#define HUE   uCtl.w
#define SCENE (int(uExtra.x + 0.5) % 3)      // the mapper counts scenes up without limit: 3 per clip
// beatcount wrapped before any hashing (it grows all night)
#define BEATN mod(floor(uTime.w), 61.0)

float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33);
                   return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }

vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
vec3 rgb(float r, float g, float b) { return vec3(r, g, b) / 255.0; }

// TD rendered at 1280x720; here any render size is mapped onto that canvas
vec2 screenPx() { vec2 f = gl_FragCoord.xy * vec2(1280.0, 720.0) / uTDOutputInfo.res.zw; return vec2(f.x, 720.0 - f.y); }
float inRect(vec2 p, vec4 r) { return step(r.x, p.x) * step(r.y, p.y) * step(p.x, r.x + r.z - 0.001) * step(p.y, r.y + r.w - 0.001); }

#ifdef RG_FONT
// glyph atlas: 16 x 8 cells of 32 px, ASCII code = row * 16 + column, 8x8 font pixels of 4 px
int fontH() { return textureSize(sTD2DInputs[RG_FONT], 0).y; }
float glyph(int code, ivec2 g) {
    if (code < 33 || code > 126 || g.x < 0 || g.y < 0 || g.x > 7 || g.y > 7) return 0.0;
    ivec2 t = ivec2((code % 16) * 32 + g.x * 4 + 2, fontH() - 1 - ((code / 16) * 32 + g.y * 4 + 2));
    return step(0.5, texelFetch(sTD2DInputs[RG_FONT], t, 0).r);
}
// code 1 = the constellation logo as a one-character icon (the white parts of the sticker, the lines stay open
// when it is big enough). Needs RG_LOGO (and mipmapped inputs, so a small icon stays clean); 0 without it.
// q = position in font pixels (0..8, y down), as a float so a big icon is not blocky.
float glyphF(int code, vec2 q) {
    if (code == 1) {
#ifdef RG_LOGO
        if (q.x < 0.0 || q.y < 0.0 || q.x >= 8.0 || q.y >= 8.0) return 0.0;
        vec4 l = texture(sTD2DInputs[RG_LOGO], vec2(q.x / 8.0, 1.0 - q.y / 8.0));
        return step(0.5, l.a) * step(0.5, dot(l.rgb, vec3(0.3333)) / max(l.a, 1e-3));
#else
        return 0.0;
#endif
    }
    return glyph(code, ivec2(q));
}
// one character at top-left o, font pixel size s
float charAt(vec2 p, vec2 o, float s, int code) {
    vec2 q = (p - o) / s;
    if (q.x < 0.0 || q.y < 0.0 || q.x >= 8.0 || q.y >= 8.0) return 0.0;
    return glyphF(code, q);
}

// strings (tools/make_retro_assets.py), one text per row under the glyphs, column 63 = length
int strChar(int row, int col) { return int(texelFetch(sTD2DInputs[RG_FONT], ivec2(col, fontH() - 257 - row), 0).r * 255.0 + 0.5); }
int strLen(int row) { return strChar(row, 63); }
// text row `row` at top-left o, font pixel size s (a character is 8s wide), at most n characters
float textN(vec2 p, vec2 o, float s, int row, int n) {
    vec2 q = (p - o) / s;
    if (q.y < 0.0 || q.y >= 8.0 || q.x < 0.0) return 0.0;
    int ci = int(q.x / 8.0);
    if (ci >= min(strLen(row), n)) return 0.0;
    return glyphF(strChar(row, ci), vec2(mod(q.x, 8.0), q.y));
}
float text(vec2 p, vec2 o, float s, int row) { return textN(p, o, s, row, 64); }
float textW(int row, float s) { return float(strLen(row)) * 8.0 * s; }
// a number with `digits` digits (leading zeros)
float number(vec2 p, vec2 o, float s, float v, int digits) {
    vec2 q = (p - o) / s;
    if (q.y < 0.0 || q.y >= 8.0 || q.x < 0.0 || q.x >= 8.0 * float(digits)) return 0.0;
    int ci = int(q.x / 8.0);
    float d = mod(floor(v / pow(10.0, float(digits - 1 - ci))), 10.0);
    return glyph(48 + int(d), ivec2(mod(q.x, 8.0), q.y));
}
#endif

// ---- the original "rolling hills" desktop (procedural, no photo) ----
vec3 desktopSky(vec2 p, float t) {
    vec2 uv = p / vec2(1280.0, 720.0);
    vec3 c = mix(rgb(40, 100, 220), rgb(150, 200, 250), smoothstep(0.0, 0.65, uv.y));
    float cl = fbm(vec2(uv.x * 3.0 + t * 0.02, uv.y * 7.0));
    cl = smoothstep(0.55, 0.85, cl) * (1.0 - smoothstep(0.25, 0.55, uv.y));
    c = mix(c, vec3(1.0), cl * 0.85);
    // far hill, near hill
    float far = 0.58 + 0.05 * sin(uv.x * 4.1 + 1.3) + 0.03 * sin(uv.x * 9.0);
    float near = 0.66 + 0.10 * sin(uv.x * 2.3 - 0.4) + 0.025 * sin(uv.x * 7.7 + 2.0);
    if (uv.y > far) {
        float d = uv.y - far;
        c = mix(rgb(120, 190, 70), rgb(70, 140, 40), smoothstep(0.0, 0.2, d));
    }
    if (uv.y > near) {
        float d = uv.y - near;
        vec3 g = mix(rgb(110, 200, 60), rgb(40, 120, 20), smoothstep(0.0, 0.3, d));
        g *= 0.92 + 0.12 * vnoise(p * vec2(0.08, 0.5));
        c = g;
    }
    return c;
}

// bevelled grey 3D panel (raised = 1, sunken = -1): returns colour, or `base` outside
vec3 bevel(vec2 p, vec4 r, float raised, vec3 face, vec3 base) {
    if (inRect(p, r) < 0.5) return base;
    vec2 a = p - r.xy, b = r.xy + r.zw - p;
    float lt = min(a.x, a.y), rb = min(b.x, b.y);
    vec3 hi = vec3(1.0), lo = face * 0.45, dk = vec3(0.05);
    if (raised < 0.0) { vec3 t = hi; hi = dk; dk = t; lo = face * 0.8; }
    if (rb < 1.0) return dk;
    if (lt < 1.0) return hi;
    if (rb < 2.0) return lo;
    return face;
}

// pixel arrow cursor (11x19, drawn for this rig), tip at o; returns 0 outside, 1 = black outline, 2 = white fill
const int CUR_O[19] = int[19](1,3,5,9,17,33,65,129,257,513,1985,73,149,147,289,288,576,576,384);
const int CUR_F[19] = int[19](0,0,2,6,14,30,62,126,254,510,62,54,98,96,192,192,384,384,0);
float cursorPx(vec2 p, vec2 o, float s) {
    ivec2 q = ivec2(floor((p - o) / s));
    if (q.x < 0 || q.y < 0 || q.y > 18 || q.x > 11) return 0.0;
    if (((CUR_O[q.y] >> q.x) & 1) == 1) return 1.0;
    if (((CUR_F[q.y] >> q.x) & 1) == 1) return 2.0;
    return 0.0;
}


vec3 testCard(vec2 uv) {                          // uv: 0..1, y down
    vec2 p = uv * vec2(1280.0, 720.0);
    vec3 c;
    if (uv.y < 0.62) {
        int i = int(uv.x * 8.0);
        const vec3 B[8] = vec3[8](vec3(0.75), vec3(0.75, 0.75, 0.0), vec3(0.0, 0.75, 0.75), vec3(0.0, 0.75, 0.0),
                                  vec3(0.75, 0.0, 0.75), vec3(0.75, 0.0, 0.0), vec3(0.0, 0.0, 0.75), vec3(0.05));
        c = B[i];
    } else if (uv.y < 0.72) {
        c = vec3(floor(uv.x * 10.0) / 9.0);
    } else {
        c = vec3(0.08);
        if (uv.x > 0.15 && uv.x < 0.3) c = vec3(0.9);
        if (uv.x > 0.55 && uv.x < 0.62) c = vec3(0.0, 0.1, 0.35);
        if (uv.x > 0.7 && uv.x < 0.78) c = vec3(0.25, 0.0, 0.3);
    }
    // the circle and the name box
    float r = length((p - vec2(640.0, 330.0)));
    if (abs(r - 230.0) < 3.0) c = vec3(1.0);
    // the logo in the circle (white sticker, black lines)
    vec2 lq = (p - vec2(640.0, 330.0)) / 400.0 + 0.5;
    if (r < 226.0 && lq.x > 0.0 && lq.x < 1.0 && lq.y > 0.0 && lq.y < 1.0) {
        vec4 l = texture(sTD2DInputs[RG_LOGO], vec2(lq.x, 1.0 - lq.y));
        float lum = dot(l.rgb, vec3(0.3333)) / max(l.a, 1e-3);
        if (l.a > 0.5) c = vec3(step(0.5, lum));
    }
    return c;
}

vec3 source(vec2 uv, int scene) {                 // uv y down
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec3(0.0);
    if (scene == 0) return testCard(uv);
    if (scene == 1) {
        // own footage in TD; here a procedural "home video" of the rolling hills (no personal footage in the repo)
        vec3 c = desktopSky(uv * vec2(1280.0, 720.0) + vec2(sin(PH * 0.37) * 6.0, cos(PH * 0.29) * 4.0), PH * 6.0);
        return pow(c, vec3(0.9)) * 1.05;
    }
    vec3 c = mix(rgb(10, 30, 170), rgb(20, 50, 200), uv.y);
    vec2 q = (uv - vec2(0.5, 0.48)) * vec2(1280.0 / 720.0, 1.0) / 0.55 + 0.5;
    q += vec2(sin(PH * 0.9), cos(PH * 0.7)) * 0.04;
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
        vec4 l = texture(sTD2DInputs[RG_LOGO], vec2(q.x, 1.0 - q.y));
        c = mix(c, vec3(1.0), l.a * dot(l.rgb, vec3(0.4)) * 1.4);
    }
    return c;
}

vec3 yiq(vec3 c) { return mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312) * c; }
vec3 rgbFromYiq(vec3 y) { return mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703) * y; }

float osd(vec2 p, int scene, float tc) {          // white VCR text, returns 0 / 1 (2 = outline)
    float t = 0.0;
    t = max(t, text(p, vec2(70.0, 50.0), 5.0, 57));
    vec2 q = p - vec2(250.0, 50.0);               // play triangle
    if (q.x > 0.0 && q.x < 34.0 && abs(q.y - 20.0) < 20.0 - q.x * 0.58) t = 1.0;
    t = max(t, text(p, vec2(1110.0, 50.0), 5.0, 61));
    // timecode H:MM:SS
    float s = floor(tc);
    float hh = floor(s / 3600.0), mm = mod(floor(s / 60.0), 60.0), ss = mod(s, 60.0);
    vec2 o = vec2(70.0, 630.0);
    t = max(t, number(p, o, 5.0, hh, 1));
    t = max(t, charAt(p, o + vec2(40.0, 0.0), 5.0, 58));
    t = max(t, number(p, o + vec2(80.0, 0.0), 5.0, mm, 2));
    t = max(t, charAt(p, o + vec2(160.0, 0.0), 5.0, 58));
    t = max(t, number(p, o + vec2(200.0, 0.0), 5.0, ss, 2));
    if (scene == 1) t = max(t, text(p, vec2(70.0, 120.0), 4.0, 64));
    if (scene == 2) { t = max(t, text(p, vec2(70.0, 120.0), 5.0, 63)); t = max(t, text(p, vec2(990.0, 630.0), 5.0, 62)); }
    return t;
}

void main() {
    int scene = SCENE;
    vec2 uv0 = vec2(vUV.x, 1.0 - vUV.y);          // y down
    float dmg = ORG;
    float low = uAudio.x, beat = uAudio.w;
    // CRT curvature
    vec2 cc = uv0 * 2.0 - 1.0;
    cc *= 1.0 + 0.045 * dot(cc, cc) * vec2(0.7, 1.0);
    vec2 uv = cc * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { fragColor = (vec4(0.0)); return; }

    float frame = floor(PH * 30.0);
    // vertical hold wobble on the bass
    uv.y = fract(uv.y + low * 0.01 * sin(PH * 3.0 + uv.x));
    float line = floor(uv.y * 480.0);
    // per-line jitter
    float jit = (h21(vec2(line, frame)) - 0.5) * (0.6 + dmg * 6.0) / 1280.0;
    // tracking band (rolls with LOW, grows with MID and beats)
    float bandY = fract(PH * 0.11 + 0.3);
    float band = smoothstep(0.06, 0.0, abs(uv.y - bandY)) * (smoothstep(0.25, 1.0, dmg) + beat * 0.8);
    jit += band * (h21(vec2(line, frame + 5.0)) - 0.3) * 0.05;
    // head switching noise at the bottom
    float head = smoothstep(0.965, 0.985, uv.y);
    jit += head * (0.02 + 0.02 * h21(vec2(line, frame)));
    uv.x += jit;

    // luma (narrow blur) and chroma (wide blur, shifted right)
    float px = 1.0 / 1280.0;
    float Y = 0.0; vec2 IQ = vec2(0.0);
    for (int i = -1; i <= 1; i++) Y += yiq(source(uv + vec2(float(i) * 1.5 * px, 0.0), scene)).x / 3.0;
    float cw = 3.0 + dmg * 6.0;
    for (int i = -2; i <= 2; i++) IQ += yiq(source(uv + vec2((float(i) * cw - 2.0 - dmg * 8.0) * px, 0.0), scene)).yz / 5.0;
    IQ *= 1.15 - 0.3 * band;
    vec3 c = rgbFromYiq(vec3(Y, IQ));

    // tape noise, dropouts, band snow
    float n = h21(floor(uv0 * vec2(640.0, 480.0)) + frame * 1.3);
    c += (n - 0.5) * (0.04 + 0.12 * dmg);
    float drop = step(1.0 - 0.012 * dmg * dmg, h21(vec2(line, frame * 0.7))) * step(h21(vec2(floor(uv.x * 12.0), line + frame)), 0.5);
    c = mix(c, vec3(0.95), drop);
    c = mix(c, vec3(n), band * 0.6 * step(0.6, h21(vec2(floor(uv.x * 200.0), line))));
    c = mix(c, vec3(n * 0.7), head * 0.6);

    // on-screen text, drawn on top of the tape picture (still slightly jittered)
    vec2 sp = uv * vec2(1280.0, 720.0);
    float tc = PH * 5.0 + 13.0 * 60.0 + 37.0;
    float o = osd(sp, scene, tc);
    float sh = osd(sp - vec2(4.0, 4.0), scene, tc);
    if (sh > 0.5 && o < 0.5) c *= 0.2;
    if (o > 0.5) c = vec3(0.95, 1.0, 0.95);
    if (dmg > 0.55) {
        if (text(sp, vec2(480.0, 330.0), 5.0, 60) > 0.5 && fract(PH * 2.0) < 0.6) c = vec3(1.0);
    }

    // scanlines, vignette, slight glow
    c *= 0.9 + 0.1 * sin(uv0.y * 720.0 * 3.1416);
    c *= 1.0 - 0.35 * dot(cc, cc) * 0.5;
    c = hueShift(c, HUE * 6.2832);
    c = clamp(c, 0.0, 1.0) * uCtl.x;
    fragColor = (vec4(c, 1.0));
}
