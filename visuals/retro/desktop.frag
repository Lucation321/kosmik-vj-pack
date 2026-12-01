// Desktop: translated from the TouchDesigner rig (rg_desktop.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Retro: DESKTOP. An original early-2000s style desktop (procedural rolling hills under a blue sky) with
// bevelled pop-up windows and a pixel cursor. Opaque. Inputs: 0 font (glyphs + strings), 1 constellation logo.
// Scenes: 0 error cascade, 1 installer, 2 window trail (a dragged window smearing across the screen).
// At rest: one pop-up, the cursor parked on its button. LOW = cursor / clouds / drag motion, MID = more windows
// (cascade length, more installers, trail length), TEMPO: bass shakes the front window, beats click the button;
// above 0.5 every beat also spawns a new pop-up.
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


const vec3 FACE = vec3(212.0, 208.0, 200.0) / 255.0;

vec3 iconPx(vec2 p, vec2 o, int kind, inout float hit) {
    vec2 q = p - o;
    if (q.x < 0.0 || q.y < 0.0 || q.x >= 32.0 || q.y >= 32.0) return vec3(0.0);
    q = floor(q / 2.0) * 2.0 + 1.0;
    vec2 c = q - 16.0;
    if (kind == 0) {                               // red stop sign with a white X
        float r = length(c);
        if (r < 15.0) {
            hit = 1.0; vec3 col = r > 13.0 ? rgb(90, 0, 0) : rgb(205, 25, 20);
            if (min(abs(c.x - c.y), abs(c.x + c.y)) < 3.0 && abs(c.x) < 8.0) col = vec3(1.0);
            return col;
        }
    } else if (kind == 1) {                        // yellow warning triangle
        float half_ = (q.y - 2.0) * 0.55;
        if (q.y >= 2.0 && q.y <= 30.0 && abs(c.x) <= half_) {
            hit = 1.0; vec3 col = rgb(250, 210, 0);
            if (abs(c.x) > half_ - 2.5 || q.y > 28.0) col = rgb(70, 50, 0);
            if (abs(c.x) < 2.0 && ((q.y > 10.0 && q.y < 22.0) || (q.y > 24.0 && q.y < 28.0))) col = vec3(0.0);
            return col;
        }
    } else {                                       // blue question bubble
        float r = length(c);
        if (r < 15.0) {
            hit = 1.0; vec3 col = r > 13.0 ? rgb(0, 20, 90) : rgb(40, 90, 225);
            if (charAt(p, o + vec2(8.0, 8.0), 2.0, 63) > 0.5) col = vec3(1.0);
            return col;
        }
    }
    return vec3(0.0);
}

vec3 button(vec2 p, vec4 r, int label, float pressed, float isDefault, vec3 c) {
    if (inRect(p, r) < 0.5) return c;
    if (isDefault > 0.5) {
        if (inRect(p, r + vec4(1, 1, -2, -2)) < 0.5) return vec3(0.0);
        r += vec4(1, 1, -2, -2);
    }
    c = bevel(p, r, pressed > 0.5 ? -1.0 : 1.0, FACE, c);
    vec2 lo = r.xy + vec2((r.z - textW(label, 2.0)) * 0.5, 7.0) + pressed;
    if (text(p, lo, 2.0, label) > 0.5) c = vec3(0.0);
    return c;
}

// a pop-up window at top-left o; returns rgb + inside flag
vec4 popup(vec2 p, vec2 o, int msg, int title, int b1, int b2, int icon, float act, float pressed) {
    float w = max(420.0, textW(msg, 2.0) + 110.0), h = 150.0;
    vec4 r = vec4(o, w, h);
    if (inRect(p, r) < 0.5) {                      // drop shadow
        if (inRect(p, r + vec4(6, 6, 0, 0)) > 0.5) return vec4(0.0, 0.0, 0.0, 0.5);
        return vec4(0.0);
    }
    vec3 c = bevel(p, r, 1.0, FACE, FACE);
    vec4 tb = vec4(o + vec2(4.0, 4.0), w - 8.0, 26.0);
    if (inRect(p, tb) > 0.5) {
        float t = (p.x - tb.x) / tb.z;
        c = act > 0.5 ? mix(rgb(10, 36, 125), rgb(95, 155, 235), t) : mix(rgb(118, 118, 118), rgb(192, 192, 192), t);
        if (text(p, tb.xy + vec2(8.0, 5.0), 2.0, title) > 0.5) c = vec3(1.0);
        vec4 cb = vec4(tb.x + tb.z - 26.0, tb.y + 4.0, 22.0, 18.0);
        c = bevel(p, cb, 1.0, FACE, c);
        if (charAt(p, cb.xy + vec2(3.0, 1.0), 2.0, 120) > 0.5) c = vec3(0.0);
        return vec4(c, 1.0);
    }
    float ih = 0.0;
    vec3 ic = iconPx(p, o + vec2(22.0, 52.0), icon, ih);
    if (ih > 0.5) c = ic;
    if (text(p, o + vec2(76.0, 60.0), 2.0, msg) > 0.5) c = vec3(0.0);
    float bw = 120.0, by = o.y + h - 46.0, bx = o.x + w * 0.5 - bw - 8.0;
    c = button(p, vec4(bx, by, bw, 32.0), b1, 0.0, 0.0, c);
    c = button(p, vec4(bx + bw + 16.0, by, bw, 32.0), b2, pressed, 1.0, c);
    return vec4(c, 1.0);
}

void pickTexts(float s, out int msg, out int title, out int b1, out int b2, out int icon) {
    msg = int(h11(s * 1.73 + 0.3) * 16.0);
    title = 16 + int(h11(s * 2.31 + 0.7) * 6.0);
    icon = int(h11(s * 3.17 + 0.1) * 3.0);
    b1 = (int[4](22, 24, 26, 27))[int(h11(s * 4.7) * 4.0)];
    b2 = (int[4](23, 25, 28, 29))[int(h11(s * 5.3) * 4.0)];
    if (msg == 1) { b1 = 24; b2 = 23; icon = 2; }       // Are you sure you want to dance? [Yes] [YES]
    if (msg == 0) { title = 16; icon = 0; }
}

vec3 folderIcon(vec2 p, vec2 o, inout float hit) {
    vec2 q = floor((p - o) / 3.0);
    if (q.x < 0.0 || q.y < 0.0 || q.x > 15.0 || q.y > 13.0) return vec3(0.0);
    if (q.y < 2.0 && q.x > 6.0) return vec3(0.0);
    hit = 1.0;
    if (q.y < 2.0 || q.x == 0.0 || q.x == 15.0 || q.y == 13.0) return rgb(150, 110, 10);
    return q.y < 4.0 ? rgb(255, 230, 120) : rgb(245, 200, 60);
}
vec3 noteIcon(vec2 p, vec2 o, inout float hit) {
    vec2 q = p - o;
    if (q.x < 0.0 || q.y < 0.0 || q.x > 48.0 || q.y > 48.0) return vec3(0.0);
    q = floor(q / 3.0) * 3.0;
    bool on = length((q - vec2(14, 38)) * vec2(1.0, 1.4)) < 9.0 || (q.x >= 20.0 && q.x < 24.0 && q.y > 6.0 && q.y < 38.0)
           || (q.y >= 6.0 && q.y < 12.0 && q.x >= 20.0 && q.x < 38.0 && q.y < 6.0 + (q.x - 20.0) * 0.5 + 6.0);
    if (!on) return vec3(0.0);
    hit = 1.0;
    return rgb(30, 30, 160);
}

vec3 desktop(vec2 p, float t, int nTasks, float beat) {
    vec3 c = desktopSky(p, t);
    // icons (left column) with white labels and a dark shadow
    for (int i = 0; i < 3; i++) {
        vec2 o = vec2(70.0, 30.0 + float(i) * 110.0);
        float hit = 0.0; vec3 ic;
        if (i == 0) {
            vec2 q = (p - o) / 48.0;
            if (q.x >= 0.0 && q.y >= 0.0 && q.x < 1.0 && q.y < 1.0) {
                vec4 l = texture(sTD2DInputs[RG_LOGO], vec2(q.x, 1.0 - q.y));
                if (l.a > 0.4) { hit = 1.0; ic = mix(rgb(20, 20, 60), vec3(1.0), dot(l.rgb, vec3(0.33))); }
            }
        } else if (i == 1) ic = folderIcon(p, o, hit);
        else ic = noteIcon(p, o, hit);
        if (hit > 0.5) c = ic;
        int lab = i == 0 ? 16 : (i == 1 ? 55 : 56);
        vec2 lo = o + vec2(24.0 - textW(lab, 1.5) * 0.5, 56.0);
        if (text(p, lo + 1.5, 1.5, lab) > 0.5) c = vec3(0.0);
        if (text(p, lo, 1.5, lab) > 0.5) c = vec3(1.0);
    }
    // taskbar
    if (p.y > 684.0) {
        c = mix(rgb(60, 120, 235), rgb(30, 70, 190), smoothstep(684.0, 720.0, p.y));
        if (p.y < 686.0) c = rgb(120, 170, 250);
        vec4 sb = vec4(0.0, 686.0, 140.0, 34.0);
        if (inRect(p, sb) > 0.5) {
            vec2 d = p - vec2(min(p.x, 122.0), 703.0);
            c = length(d * vec2(0.6, 1.0)) < 17.0 || p.x < 122.0 ? mix(rgb(70, 170, 70), rgb(30, 120, 30), smoothstep(686.0, 720.0, p.y)) : c;
            if (text(p, vec2(26.0, 695.0), 2.0, 30) > 0.5) c = vec3(1.0);
        }
        for (int i = 0; i < 6; i++) {
            if (i >= nTasks) break;
            vec4 r = vec4(160.0 + float(i) * 150.0, 690.0, 144.0, 26.0);
            if (inRect(p, r) > 0.5) {
                c = i == nTasks - 1 ? rgb(25, 60, 160) : rgb(70, 130, 235);
                if (textN(p, r.xy + vec2(8.0, 7.0), 1.5, 16, 10) > 0.5) c = vec3(1.0);
            }
        }
        vec4 tray = vec4(1130.0, 686.0, 150.0, 34.0);
        if (inRect(p, tray) > 0.5) {
            c = rgb(20, 120, 220);
            if (text(p, vec2(1180.0, 695.0), 2.0, 31) > 0.5) c = vec3(1.0);
            // speaker icon that pulses on the beat
            vec2 q = p - vec2(1150.0, 703.0);
            if (abs(q.y) < 4.0 + abs(q.x) * 0.8 && q.x > -6.0 && q.x < 4.0) c = vec3(1.0);
            if (beat > 0.2 && abs(length(q) - 10.0) < 1.5 && q.x > 4.0) c = vec3(1.0);
        }
    }
    return c;
}

void main() {
    vec2 p = screenPx();
    float t = PH;
    float low = uAudio.x, beat = uAudio.w, gain = uExtra.z;
    float mv = smoothstep(0.0, 0.6, SPEED);          // how far things wander with LOW
    int scene = SCENE;
    vec3 c;
    vec2 cur = vec2(0.0);                              // cursor tip
    float press = step(0.35, beat);

    if (scene == 0) {
        // ---- error cascade
        int N = 1 + int(floor(pow(ORG, 3.0) * 36.0));
        float total = floor(t * 1.5) + (gain > 0.5 ? BEATN : 0.0);
        c = desktop(p, t, min(N, 6), beat);
        vec2 frontPos = vec2(0.0);
        vec2 center = vec2(330.0, 240.0);
        vec2 shift = vec2(0.0);
        // cascade positions are fixed per spawn number, so old windows stay where they are
        for (int k = 0; k < 41; k++) {                 // front to back, first hit wins
            if (k >= N) break;
            float s = total - float(k);
            vec2 o = vec2(40.0, 30.0) + mod(s, 14.0) * vec2(30.0, 24.0) + vec2(mod(floor(s / 14.0) * 173.0, 380.0), 0.0);
            if (k == 0) { shift = (center - o) * (1.0 - smoothstep(1.0, 10.0, float(N))); frontPos = o + shift; }
            o += shift;
            if (k == 0) o += vec2(sin(t * 7.0), cos(t * 5.0)) * 8.0 * mv + vec2(h11(BEATN) - 0.5, h11(BEATN + 9.0) - 0.5) * 10.0 * low;
            int msg, title, b1, b2, icon; pickTexts(s, msg, title, b1, b2, icon);
            vec4 w = popup(p, o, msg, title, b1, b2, icon, k == 0 ? 1.0 : 0.0, k == 0 ? press : 0.0);
            if (w.a > 0.99) { c = w.rgb; break; }
            if (w.a > 0.0) c *= 1.0 - w.a;
        }
        int msg, title, b1, b2, icon; pickTexts(total, msg, title, b1, b2, icon);
        float w0 = max(420.0, textW(msg, 2.0) + 110.0);
        cur = frontPos + vec2(w0 * 0.5 + 8.0 + 90.0, 150.0 - 22.0);
    } else if (scene == 1) {
        // ---- installer: a big wizard, more installers behind with MID
        c = desktop(p, t, 1, beat);
        int N = int(floor(ORG * ORG * 8.0));
        for (int k = 0; k <= 8; k++) {
            if (k > N) break;
            vec2 o = vec2(310.0, 170.0) + float(k) * vec2(-40.0, -30.0) + vec2(mod(float(k) * 97.0, 60.0), 0.0);
            vec4 r = vec4(o, 660.0, 300.0);
            if (inRect(p, r) < 0.5) continue;
            float prog = fract(t * 0.07 + float(k) * 0.37 + (gain > 0.05 ? BEATN * 0.013 : 0.0));
            vec3 w = bevel(p, r, 1.0, FACE, FACE);
            vec4 tb = vec4(o + vec2(4.0, 4.0), 652.0, 26.0);
            if (inRect(p, tb) > 0.5) {
                w = k == 0 ? mix(rgb(10, 36, 125), rgb(95, 155, 235), (p.x - tb.x) / tb.z) : rgb(150, 150, 150);
                if (text(p, tb.xy + vec2(8.0, 5.0), 2.0, 20) > 0.5) w = vec3(1.0);
            }
            if (text(p, o + vec2(30.0, 50.0), 2.0, 32) > 0.5) w = vec3(0.0);
            // two folders, a sheet of paper flying between them
            float hit = 0.0; vec3 fi = folderIcon(p, o + vec2(40.0, 90.0), hit);
            fi = hit > 0.5 ? fi : folderIcon(p, o + vec2(570.0, 90.0), hit);
            if (hit > 0.5) w = fi;
            float f = fract(t * 0.9 + float(k) * 0.3);
            vec2 sp = mix(o + vec2(95.0, 112.0), o + vec2(560.0, 112.0), f) - vec2(0.0, sin(f * 3.1416) * 28.0);
            vec2 pq = p - sp;
            if (abs(pq.x) < 10.0 && abs(pq.y) < 13.0) w = abs(pq.x) > 8.0 || abs(pq.y) > 11.0 ? vec3(0.2) : (mod(floor(pq.y + 13.0), 5.0) < 1.0 && abs(pq.x) < 6.0 ? rgb(120, 120, 120) : vec3(1.0));
            // segmented progress bar
            vec4 pb = vec4(o.x + 30.0, o.y + 170.0, 600.0, 30.0);
            w = bevel(p, pb, -1.0, vec3(1.0), w);
            if (inRect(p, pb + vec4(4, 4, -8, -8)) > 0.5) {
                float x = p.x - pb.x - 4.0;
                if (x < prog * 592.0 && mod(x, 16.0) < 13.0) w = rgb(10, 36, 160);
            }
            if (text(p, o + vec2(30.0, 220.0), 2.0, 33) > 0.5) w = vec3(0.0);
            if (text(p, o + vec2(30.0, 250.0), 2.0, 34) > 0.5) w = vec3(0.0);
            if (number(p, o + vec2(560.0, 220.0), 2.0, floor(prog * 100.0), 2) > 0.5 || charAt(p, o + vec2(592.0, 220.0), 2.0, 37) > 0.5) w = vec3(0.0);
            c = w;
            break;
        }
        cur = vec2(870.0, 400.0);
    } else {
        // ---- window trail: one window dragged along a curve leaves copies behind
        c = desktop(p, t, 1, beat);
        int M = 1 + int(floor(pow(ORG, 3.0) * 90.0));
        int msg = 0, title = 16, b1 = 26, b2 = 25, icon = 0;
        for (int k = 0; k < 91; k++) {
            if (k >= M) break;
            float tk = t * 0.6 - float(k) * 0.035;
            vec2 o = vec2(400.0, 250.0) + vec2(sin(tk * 1.3) * 380.0, sin(tk * 1.9 + 1.0) * 200.0) * (0.25 + 0.75 * mv);
            if (k == 0) cur = o + vec2(200.0, 16.0);
            vec4 w = popup(p, o, msg, title, b1, b2, icon, k == 0 ? 1.0 : 0.0, 0.0);
            if (w.a > 0.99) { c = w.rgb; break; }
        }
    }

    // cursor: parked at rest, wanders with LOW, clicks on beats
    if (scene != 2) cur += vec2(vnoise(vec2(t * 0.8, 1.0)) - 0.5, vnoise(vec2(t * 0.8, 7.0)) - 0.5) * 500.0 * mv;
    float cp = cursorPx(p, cur + press * 1.0, 2.0);
    if (cp > 1.5) c = vec3(1.0); else if (cp > 0.5) c = vec3(0.0);

    c = hueShift(c, HUE * 6.2832);
    c *= uCtl.x;
    fragColor = (vec4(clamp(c, 0.0, 1.0), 1.0));
}
