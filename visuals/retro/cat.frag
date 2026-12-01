// Cat: translated from the TouchDesigner rig (rg_cat.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Retro: CAT. An original 16x16 pixel cat (tools/make_retro_assets.py) that dances to the beat.
// Inputs: 0 font (glyphs + strings), 1 cat sprite sheet (8 frames).
// Scenes: 0 one big cat on a disco floor (MID adds backup dancers), 1 a grid of cats (MID = how many),
//         2 cats in pop-up windows on the retro desktop (opaque; MID = more windows).
// At rest every cat stands in its idle pose. Beats (TEMPO) make the cats strike a pose on every beat,
// LOW makes them dance continuously and bounce, HIGH glitches.
#define RG_FONT 0
#define RG_CAT 1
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


vec3 furCol(int pal, int idx) {
    // idx: 1 outline, 2 fur, 3 white, 4 pink, 5 shine, 6 stripe
    vec3 fur = pal == 0 ? rgb(240, 150, 50) : pal == 1 ? rgb(150, 152, 170) : pal == 2 ? rgb(55, 55, 70)
             : pal == 3 ? rgb(245, 245, 240) : rgb(250, 205, 170);
    if (idx == 1) return pal == 2 ? rgb(150, 150, 190) : rgb(20, 15, 30);
    if (idx == 2) return fur;
    if (idx == 3) return pal == 3 ? rgb(255, 225, 225) : rgb(250, 250, 250);
    if (idx == 4) return rgb(255, 140, 170);
    if (idx == 5) return vec3(1.0);
    return fur * 0.72;
}

// sprite at top-left o, sprite pixel size s; rgb + alpha
vec4 cat(vec2 p, vec2 o, float s, int frame, int pal, bool flip) {
    vec2 q = (p - o) / s;
    if (q.x < 0.0 || q.y < 0.0 || q.x >= 16.0 || q.y >= 16.0) return vec4(0.0);
    ivec2 g = ivec2(q);
    if (flip) g.x = 15 - g.x;
    float r = texelFetch(sTD2DInputs[RG_CAT], ivec2(frame * 16 + g.x, 15 - g.y), 0).r;
    int idx = int(r * 255.0 / 40.0 + 0.5);
    if (idx == 0) return vec4(0.0);
    return vec4(furCol(pal, idx), 1.0);
}

// which frame a cat shows. off = per-cat offset so a crowd does a wave
int pose(float off) {
    const int SEQ[6] = int[6](2, 3, 4, 5, 6, 7);
    float beat = uAudio.w;
    float danceSpeed = smoothstep(0.2, 0.45, SPEED);
    if (beat > 0.12) return SEQ[int(mod(BEATN + off, 6.0))];
    if (danceSpeed > 0.0) {
        float k = PH * 2.0 + off * 0.5;
        if (fract(k) < danceSpeed) return SEQ[int(mod(floor(k) + off, 6.0))];
    }
    if (SPEED > 0.05 && fract(PH * 0.35 + off * 0.37) < 0.04) return 1;   // blink
    return 0;
}
float bounce(float off) {
    return uAudio.w * 1.0 + abs(sin((PH * 2.0 + off * 0.5) * 3.1416)) * smoothstep(0.2, 0.6, SPEED) + uAudio.x * 0.3;
}

vec3 discoFloor(vec2 p, float horizon, float lit) {
    float d = p.y - horizon;
    float z = 220.0 / d;
    vec2 t = vec2((p.x - 640.0) * z / 220.0 * 2.2, z * 2.0 - PH * 0.5 * smoothstep(0.1, 0.6, SPEED));
    vec2 cell = floor(t);
    float on = h21(cell + vec2(BEATN * 3.0, 0.0));
    vec3 col = 0.5 + 0.5 * cos(6.2832 * (on + vec3(0.0, 0.33, 0.67)));
    float edge = min(min(fract(t.x), 1.0 - fract(t.x)), min(fract(t.y), 1.0 - fract(t.y)));
    vec3 c = col * (0.12 + lit * 0.8 * step(0.5, on)) * smoothstep(0.0, 0.06, edge);
    return c * smoothstep(0.0, 60.0, d);
}

void main() {
    vec2 p = screenPx();
    int scene = SCENE;
    vec3 c = vec3(0.0);

    if (scene == 0) {
        // ---- one big cat on a disco floor
        vec2 uv = p / vec2(1280.0, 720.0);
        c = mix(rgb(30, 8, 50), rgb(5, 2, 12), uv.y);
        // pixel stars
        vec2 sc = floor(p / 6.0);
        float st = h21(sc);
        if (st > 0.995 && p.y < 470.0) c += vec3(0.6 + 0.4 * sin(PH * 3.0 + st * 100.0)) * 0.8;
        // spotlight
        float spot = smoothstep(260.0, 0.0, length((p - vec2(640.0, 380.0)) * vec2(1.0, 1.3)));
        c += rgb(80, 40, 120) * spot * (0.5 + 0.5 * uAudio.x);
        if (p.y > 470.0) c = discoFloor(p, 430.0, ORG * ORG);
        float s = 22.0;
        // shadow
        if (length((p - vec2(640.0, 640.0)) * vec2(1.0, 4.0)) < 150.0) c *= 0.4;
        int B = int(floor(ORG * ORG * 7.0));
        // backup dancers behind (drawn first)
        for (int i = 1; i <= 6; i++) {
            if (i > B) break;
            float side = mod(float(i), 2.0) < 0.5 ? 1.0 : -1.0;
            float rank = floor(float(i + 1) / 2.0);
            float bs = 10.0 - rank;
            vec2 o = vec2(640.0 + side * (260.0 + rank * 150.0) - 8.0 * bs, 600.0 - 16.0 * bs - rank * 25.0);
            o.y -= bounce(float(i)) * bs * 2.0;
            vec4 k = cat(p, o, bs, pose(float(i)), i % 5, side < 0.0);
            if (k.a > 0.5) c = k.rgb * 0.85;
        }
        vec2 o = vec2(640.0 - 8.0 * s, 640.0 - 16.0 * s - bounce(0.0) * s * 1.5);
        vec4 k = cat(p, o, s, pose(0.0), 0, false);
        if (k.a > 0.5) c = k.rgb;
    } else if (scene == 1) {
        // ---- a grid of cats
        float cols = 1.0 + floor(ORG * 11.0);
        float cell = 1280.0 / cols;
        float rows = max(1.0, floor(720.0 / cell));
        float y0 = (720.0 - rows * cell) * 0.5;
        vec2 q = vec2(p.x, p.y - y0);
        vec2 id = floor(q / cell);
        if (q.y >= 0.0 && id.y < rows) {
            vec2 f = q - id * cell;
            float chk = mod(id.x + id.y, 2.0);
            c = chk > 0.5 ? rgb(25, 10, 40) : rgb(10, 20, 45);
            float s = floor(cell * 0.85 / 16.0);
            float off = id.x + id.y * 2.0;
            vec2 o = vec2((cell - 16.0 * s) * 0.5, cell - 16.0 * s - cell * 0.05) - vec2(0.0, bounce(off) * s);
            vec4 k = cat(f, o, s, pose(off), int(mod(id.x * 3.0 + id.y * 2.0, 5.0)), mod(id.x, 2.0) > 0.5);
            if (k.a > 0.5) c = k.rgb;
        }
    } else {
        // ---- cats in pop-up windows on the desktop
        c = desktopSky(p, PH);
        if (p.y > 684.0) c = mix(rgb(60, 120, 235), rgb(30, 70, 190), smoothstep(684.0, 720.0, p.y));
        int N = 1 + int(floor(ORG * ORG * 12.0));
        for (int i = 0; i < 13; i++) {            // front (i = 0) to back, first hit wins
            if (i >= N) break;
            float fi = float(i);
            vec2 o = i == 0 ? vec2(490.0, 150.0)
                            : vec2(40.0 + h11(fi * 1.7) * 960.0, 20.0 + h11(fi * 2.9) * 380.0);
            o += vec2(sin(PH * 0.7 + fi), cos(PH * 0.9 + fi * 2.0)) * 40.0 * smoothstep(0.1, 0.7, SPEED);
            float w = 300.0, h = 300.0;
            vec4 r = vec4(o, w, h);
            if (inRect(p, r) < 0.5) {
                if (inRect(p, r + vec4(6, 6, 0, 0)) > 0.5) { c *= 0.5; }
                continue;
            }
            vec3 face = rgb(212, 208, 200);
            vec3 wc = bevel(p, r, 1.0, face, face);
            vec4 tb = vec4(o + vec2(4.0, 4.0), w - 8.0, 26.0);
            if (inRect(p, tb) > 0.5) {
                wc = i == 0 ? mix(rgb(10, 36, 125), rgb(95, 155, 235), (p.x - tb.x) / tb.z) : rgb(140, 140, 140);
                if (text(p, tb.xy + vec2(8.0, 5.0), 2.0, 66) > 0.5) wc = vec3(1.0);
            }
            vec4 inner = vec4(o + vec2(10.0, 36.0), w - 20.0, h - 46.0);
            wc = bevel(p, inner, -1.0, vec3(1.0), wc);
            if (inRect(p, inner + vec4(2, 2, -4, -4)) > 0.5) {
                wc = discoFloor(p - o + vec2(490.0, 330.0), 380.0, 0.6);
                if (p.y - o.y < 220.0) wc = rgb(20, 10, 40);
                float s = 14.0;
                vec2 co = o + vec2(w * 0.5 - 8.0 * s, h - 20.0 - 16.0 * s - bounce(fi) * s);
                vec4 k = cat(p, co, s, pose(fi * 1.3), i % 5, mod(fi, 2.0) > 0.5);
                if (k.a > 0.5) wc = k.rgb;
            }
            c = wc;
            break;
        }
    }

    c = hueShift(c, HUE * 6.2832);
    c *= uCtl.x;
    fragColor = (vec4(clamp(c, 0.0, 1.0), 1.0));
}
