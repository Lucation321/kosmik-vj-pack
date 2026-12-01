// ASCII: translated from the TouchDesigner rig (rg_ascii.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Retro: ASCII. Text-mode screens.
// Inputs: 0 font (glyphs + strings), 1 the constellation logo (sticker).
// Scenes: 0 the logo and an audio plasma drawn in ASCII characters on a green phosphor screen,
//         1 a DOS-style boot screen that types itself, with an ASCII level meter,
//         2 a teletext page (P100 [logo] TXT, the logo in the blue band) with mosaic-block level bars.
// At rest: a still screen. LOW = plasma flow / typing speed / clock and bars, MID = more characters / more
// output / more graphics on the page, TEMPO: bass and beats drive the meters and flash rows.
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


const int RAMP[10] = int[10](32, 46, 58, 45, 61, 43, 42, 35, 37, 64);   // " .:-=+*#%@"

float level(float x) {                            // a fake spectrum from the three bands, x 0..1
    float b = mix(mix(uAudio.x, uAudio.y, smoothstep(0.0, 0.5, x)), uAudio.z, smoothstep(0.5, 1.0, x));
    return clamp(b * (0.7 + 0.6 * vnoise(vec2(x * 12.0, PH * 4.0))) + uAudio.w * 0.15, 0.0, 1.0);
}

vec3 asciiArt(vec2 p) {
    float cs = 16.0;
    vec2 cell = floor(p / cs);
    vec2 cc = (cell + 0.5) * cs;
    vec2 uv = cc / vec2(1280.0, 720.0);
    // logo brightness, averaged over the cell (the logo is mostly fine lines)
    float lg = 0.0;
    for (int j = 0; j < 16; j++) {
        vec2 sp = cell * cs + (vec2(j % 4, j / 4) + 0.5) * cs / 4.0;
        vec2 lq = (sp - vec2(640.0, 360.0)) / 340.0 * 0.5 + 0.5;
        if (lq.x > 0.0 && lq.x < 1.0 && lq.y > 0.0 && lq.y < 1.0) {
            vec4 l = texture(sTD2DInputs[RG_LOGO], vec2(lq.x, 1.0 - lq.y));
            float lum = dot(l.rgb, vec3(0.3333)) / max(l.a, 1e-3);
            lg += l.a * (0.22 + 0.78 * smoothstep(0.6, 0.3, lum)) / 16.0;    // the lines bright, the sticker dim
        }
    }
    lg = smoothstep(0.0, 0.35, lg);
    // plasma
    float t = PH;
    vec2 pp = uv * vec2(6.0, 3.4);
    float pl = sin(pp.x + t) + sin(pp.y * 1.3 - t * 0.7) + sin(length(pp - vec2(3.0, 1.7)) * 2.5 - t * 1.3 - uAudio.x * 3.0);
    pl = pl / 6.0 + 0.5;
    float v = max(lg * 0.95, pl * (0.08 + 1.1 * ORG * ORG));
    v += uAudio.w * 0.25 * step(0.5, h21(vec2(cell.y, BEATN)));
    int k = int(clamp(v, 0.0, 0.999) * 10.0);
    float g = charAt(p, cell * cs, 2.0, RAMP[k]);
    vec3 phos = rgb(60, 255, 110);
    return phos * g * (0.35 + 0.65 * v) + phos * 0.03 * v;
}

vec3 dosScreen(vec2 p) {
    const int LINES[12] = int[12](44, 45, 46, 35, 36, 37, 38, 39, 40, 41, 42, 43);
    float s = 3.0, lh = 34.0;
    vec2 o = vec2(40.0, 40.0);
    float typed = PH * 25.0 + 120.0;                 // characters typed so far (starts part way)
    float total = 0.0;
    for (int i = 0; i < 12; i++) total += float(strLen(LINES[i])) + 6.0;
    typed = mod(typed, total + 40.0);
    vec3 c = vec3(0.0);
    vec3 grey = rgb(200, 200, 200);
    float before = 0.0;
    int row = int(floor((p.y - o.y) / lh));
    vec2 cursor = vec2(-100.0);
    for (int i = 0; i < 12; i++) {
        float n = float(strLen(LINES[i]));
        float vis = clamp(typed - before, 0.0, n);
        if (vis > 0.0 && vis < n + 0.5) cursor = o + vec2(vis * 8.0 * s, float(i) * lh);
        if (i == row && vis > 0.0) {
            float t = textN(p, o + vec2(0.0, float(i) * lh), s, LINES[i], int(vis));
            vec3 col = LINES[i] == 41 ? rgb(255, 80, 80) : (LINES[i] == 44 ? rgb(255, 255, 255) : grey);
            c = col * t;
        }
        before += n + 6.0;
    }
    // blinking block cursor
    if (fract(PH * 1.5) < 0.5 || SPEED < 0.02) {
        vec2 d = p - cursor;
        if (d.x >= 0.0 && d.x < 8.0 * s && d.y >= 18.0 && d.y < 24.0) c = grey;
    }
    // ASCII level meter at the bottom: L M H
    for (int b = 0; b < 3; b++) {
        float y0 = 470.0 + float(b) * 40.0;
        if (p.y < y0 || p.y >= y0 + 24.0) continue;
        float lv = b == 0 ? uAudio.x : (b == 1 ? uAudio.y : uAudio.z);
        lv = clamp(lv * 0.9 + 0.05, 0.0, 1.0);
        float col = floor((p.x - 40.0) / 24.0);
        int code = col == 0.0 ? (b == 0 ? 76 : b == 1 ? 77 : 72) : col == 1.0 ? 91 : col == 32.0 ? 93 : (col > 1.0 && col < 32.0 ? ((col - 2.0) / 30.0 < lv ? 35 : 46) : 32);
        float g = charAt(p, vec2(40.0 + col * 24.0, y0), 3.0, code);
        vec3 mc = (col - 2.0) / 30.0 > 0.8 ? rgb(255, 80, 80) : (col - 2.0) / 30.0 > 0.55 ? rgb(255, 220, 60) : rgb(80, 255, 120);
        c = max(c, g * (col < 2.0 || col == 32.0 ? grey : mc));
    }
    // more output with MID: a hex dump on the right
    float hx = floor(ORG * ORG * 22.0);
    if (p.x > 900.0 && p.y < 450.0 && hx > 0.0) {
        vec2 hc = floor((p - vec2(900.0, 40.0)) / vec2(18.0, 20.0));
        if (hc.y >= 0.0 && hc.y < hx && hc.x < 20.0 && mod(hc.x, 3.0) < 2.0) {
            float d = floor(h21(hc + floor(PH * 6.0) * vec2(0.0, 1.0) + 5.0) * 16.0);
            int code = d < 10.0 ? 48 + int(d) : 55 + int(d);
            c = max(c, rgb(90, 160, 255) * charAt(p, vec2(900.0, 40.0) + hc * vec2(18.0, 20.0), 2.0, code));
        }
    }
    return c;
}

vec3 teletext(vec2 p) {
    // 40 x 25 cells of 32 x 28.8 px
    vec2 cs = vec2(32.0, 28.8);
    vec2 cell = floor(p / cs);
    vec2 f = (p - cell * cs) / cs;                   // 0..1 inside the cell
    int col = int(cell.x), row = int(cell.y);
    vec3 c = vec3(0.0);
    const vec3 TT[8] = vec3[8](vec3(0), vec3(1, 0, 0), vec3(0, 1, 0), vec3(1, 1, 0), vec3(0, 0, 1), vec3(1, 0, 1), vec3(0, 1, 1), vec3(1));
    // a teletext glyph: 8x8 font pixels stretched over the cell, optional double height
    #define TTCHAR(rowIdx, startCol, line, fg, dh) { int ci = col - (startCol); if (ci >= 0 && ci < strLen(line)) { float yy = dh ? (float(row - (rowIdx)) + f.y) * 0.5 : f.y; if (glyphF(strChar(line, ci), vec2(f.x * 8.0, yy * 8.0)) > 0.5) c = fg; } }
    if (row == 0) {
        TTCHAR(0, 1, 47, TT[7], false);
        // clock HH:MM:SS from the phase, yellow, right side
        float s = floor(PH * 2.0) + 23.0 * 3600.0 + 59.0 * 60.0;
        float hh = mod(floor(s / 3600.0), 24.0), mm = mod(floor(s / 60.0), 60.0), ss = mod(s, 60.0);
        int k = col - 31;
        if (k >= 0 && k < 8) {
            int code = k == 2 || k == 5 ? 58 : 48 + int(mod(floor((k < 2 ? hh : k < 5 ? mm : ss) / (k == 0 || k == 3 || k == 6 ? 10.0 : 1.0)), 10.0));
            if (glyph(code, ivec2(f.x * 8.0, f.y * 8.0)) > 0.5) c = TT[3];
        }
    } else if (row >= 1 && row <= 4) {
        c = TT[4];                                    // blue band with the logo: yellow sticker, black lines
        vec2 lq = (p - vec2(640.0, 86.4)) / 108.0 + 0.5;
        if (lq.x > 0.0 && lq.x < 1.0 && lq.y > 0.0 && lq.y < 1.0) {
            vec4 l = texture(sTD2DInputs[RG_LOGO], vec2(lq.x, 1.0 - lq.y));
            float lum = dot(l.rgb, vec3(0.3333)) / max(l.a, 1e-3);
            if (l.a > 0.5) c = lum > 0.5 ? TT[3] : TT[0];
        }
    } else if (row >= 5 && row <= 6) {
        if (row == 5) { TTCHAR(5, 2, 48, TT[6], false); }
        if (row == 6) { TTCHAR(6, 2, 49, TT[7], false); }
    } else if (row == 8) { TTCHAR(8, 2, 50, TT[2], false); }
    else if (row == 9) { TTCHAR(9, 2, 51, TT[7], false); }
    else if (row == 10) { TTCHAR(10, 2, 52, TT[5], false); }
    else if (row == 11) { TTCHAR(11, 2, 53, TT[3], false); }
    else if (row >= 13 && row <= 22) {
        // mosaic level bars: 2 x 3 sub-blocks per cell, MID adds more bars
        int nb = 6 + int(ORG * 32.0);
        if (col >= 1 && col < 1 + nb && col < 39) {
            float x = float(col - 1) / 38.0;
            float lv = level(x) * (0.25 + 0.75 * ORG) + 0.08 + 0.3 * ORG * vnoise(vec2(x * 9.0, 3.0));
            float sub = float(22 - row) * 3.0 + (2.0 - floor(f.y * 3.0));   // sub-row from the bottom
            float hgt = floor(lv * 30.0);
            if (sub < hgt && fract(f.x * 2.0) > 0.12 && fract(f.y * 3.0) > 0.1)
                c = sub > 22.0 ? TT[1] : sub > 14.0 ? TT[3] : TT[2];
        }
    } else if (row == 24) {
        int b = col / 10;
        vec3 bg = b == 0 ? TT[1] : b == 1 ? TT[2] : b == 2 ? TT[3] : TT[6];
        int lines[4] = int[4](54, 55, 66, 68);
        c = vec3(0.0);
        TTCHAR(24, b * 10 + 1, lines[b], bg, false);
    }
    return c;
}

void main() {
    vec2 p = screenPx();
    int scene = SCENE;
    vec3 c = scene == 0 ? asciiArt(p) : scene == 1 ? dosScreen(p) : teletext(p);
    // faint phosphor scanlines
    c *= 0.88 + 0.12 * step(0.5, fract(p.y / 3.0));
    c = hueShift(c, HUE * 6.2832);
    c = clamp(c, 0.0, 1.0) * uCtl.x;
    fragColor = (vec4(c, 1.0));
}
