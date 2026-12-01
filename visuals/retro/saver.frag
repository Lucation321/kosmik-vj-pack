// Saver: translated from the TouchDesigner rig (rg_saver.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Retro: SAVER. Old screensavers, rebuilt from scratch.
// Inputs: 0 font (glyphs + strings), 1 constellation logo.
// Scenes: 0 growing 3D pipes (ray-traced capsules on a grid, ball joints), 1 starfield, 2 bouncing constellation logo
//         that changes colour every time it hits a wall.
// At rest: a frozen frame (pipes half grown, stars as dots, the logo parked). LOW = growth / flight / bounce
// speed, MID = more pipes / stars / logos, TEMPO: bass pushes, beats flash.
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


// ---- pipes
float capsuleHit(vec3 ro, vec3 rd, vec3 a, vec3 b, float r) {
    vec3 ba = b - a, oa = ro - a;
    float baba = dot(ba, ba), bard = dot(ba, rd), baoa = dot(ba, oa), rdoa = dot(rd, oa), oaoa = dot(oa, oa);
    float qa = baba - bard * bard, qb = baba * rdoa - baoa * bard, qc = baba * oaoa - baoa * baoa - r * r * baba;
    float h = qb * qb - qa * qc;
    if (h < 0.0) return -1.0;
    float t = (-qb - sqrt(h)) / qa;
    float y = baoa + t * bard;
    if (y > 0.0 && y < baba) return t;
    vec3 oc = y <= 0.0 ? oa : ro - b;              // rounded ends
    float sb = dot(rd, oc), sc = dot(oc, oc) - r * r, sh = sb * sb - sc;
    return sh > 0.0 ? -sb - sqrt(sh) : -1.0;
}
float sphereHit(vec3 ro, vec3 rd, vec3 c, float r) {
    vec3 oc = ro - c; float b = dot(oc, rd), q = dot(oc, oc) - r * r, h = b * b - q;
    return h < 0.0 ? -1.0 : -b - sqrt(h);
}
vec3 axisDir(int k) { return k == 0 ? vec3(1, 0, 0) : k == 1 ? vec3(-1, 0, 0) : k == 2 ? vec3(0, 1, 0) : k == 3 ? vec3(0, -1, 0) : k == 4 ? vec3(0, 0, 1) : vec3(0, 0, -1); }

vec3 pipes(vec2 sp) {
    const int L = 22;                              // segments per pipe
    const float B = 5.0;                           // grid half size
    int P = 1 + int(floor(ORG * ORG * 8.0));
    float grow = PH * 4.0 + 16.0 + uAudio.x * 0.3;     // starts half grown
    float cyc = float(L) + 6.0;
    float seed = floor(grow / cyc);
    float g = mod(grow, cyc);
    float ang = PH * 0.15;
    vec3 ro = vec3(sin(ang) * 12.5, 3.0, cos(ang) * 12.5);
    vec3 fw = normalize(-ro), rt = normalize(cross(fw, vec3(0, 1, 0))), up = cross(rt, fw);
    vec2 q = (sp - vec2(640.0, 360.0)) / 360.0 * vec2(1.0, -1.0);
    vec3 rd = normalize(fw * 1.8 + rt * q.x + up * q.y);
    float best = 1e9; vec3 nrm = vec3(0); vec3 col = vec3(0);
    for (int p = 0; p < 9; p++) {
        if (p >= P) break;
        float fp = float(p);
        vec3 pos = floor(vec3(h11(seed * 7.1 + fp * 1.3), h11(seed * 3.7 + fp * 2.9), h11(seed * 5.3 + fp * 4.1)) * (2.0 * B + 1.0)) - B;
        vec3 pc = 0.55 + 0.45 * cos(6.2832 * (h11(seed + fp * 0.37) + vec3(0.0, 0.33, 0.67)));
        float gp = g - fp * 0.7;                    // pipes start one after another
        int last = -1;
        for (int k = 0; k < L; k++) {
            if (float(k) > gp) break;
            float hk = h11(seed * 13.0 + fp * 31.0 + float(k) * 1.618);
            int ax = int(hk * 6.0);
            if (last >= 0 && ax / 2 == last / 2) ax = (ax + 2) % 6;     // turn, never go straight back
            vec3 d = axisDir(ax);
            float len = 1.0 + floor(h11(hk * 91.0) * 4.0);
            vec3 e = clamp(pos + d * len, -B, B);
            if (all(equal(e, pos))) { d = -d; e = clamp(pos + d * len, -B, B); }
            float f = clamp(gp - float(k), 0.0, 1.0);
            vec3 ee = mix(pos, e, f);
            float t = capsuleHit(ro, rd, pos, ee + d * 0.001, 0.24);
            if (t > 0.0 && t < best) {
                best = t; vec3 hp = ro + rd * t; vec3 ba = ee - pos;
                float hh = clamp(dot(hp - pos, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
                nrm = normalize(hp - pos - ba * hh); col = pc;
            }
            float ts = sphereHit(ro, rd, pos, 0.34);
            if (k > 0 && ts > 0.0 && ts < best) { best = ts; nrm = normalize(ro + rd * ts - pos); col = pc; }
            pos = e; last = ax;
        }
    }
    if (best > 1e8) return vec3(0.0);
    vec3 l = normalize(vec3(0.6, 0.8, 0.4));
    float dif = max(dot(nrm, l), 0.0);
    float spec = pow(max(dot(reflect(rd, nrm), l), 0.0), 40.0);
    return col * (0.15 + 0.85 * dif) + vec3(spec) * 0.8 + col * uAudio.w * 0.3;
}

// ---- starfield
vec3 stars(vec2 sp) {
    vec2 q = (sp - vec2(640.0, 360.0)) / 360.0;
    vec3 c = vec3(0.0);
    float density = 0.05 + 0.45 * ORG * ORG + 0.04 * ORG;
    float fly = PH * 0.35 + uAudio.x * 0.02;
    float streak = smoothstep(0.3, 1.2, SPEED) * 0.08 + uAudio.w * 0.03;
    for (int i = 0; i < 24; i++) {
        float fi = float(i);
        float z = fract(fi / 24.0 - fly);           // 1 = far, 0 = at the camera
        float zz = mix(0.05, 1.0, z);
        for (int s = 0; s < 3; s++) {              // a short streak toward the centre when flying fast
            vec2 pq = q * zz * (1.0 + float(s) * streak) * 9.0 + fi * 7.31;
            vec2 cell = floor(pq);
            vec2 h = h22(cell + fi * 13.0);
            if (h.x > density) continue;
            vec2 sc = cell + 0.2 + 0.6 * h22(cell * 1.7 + fi);
            float d = length(pq - sc);
            float b = smoothstep(0.05 + 0.04 * (1.0 - z), 0.0, d) * smoothstep(1.0, 0.5, z) * smoothstep(0.0, 0.08, z) * 1.6;
            c += vec3(b) * mix(vec3(1.0), 0.6 + 0.4 * cos(6.2832 * (h.y + vec3(0, 0.33, 0.67))), 0.3) * (1.0 - float(s) * 0.3);
        }
    }
    return c * (1.0 + uAudio.w * 0.6);
}

// ---- bouncing logo
float tri(float x) { return abs(fract(x * 0.5) * 2.0 - 1.0); }         // 0..1..0, period 2
vec3 bouncer(vec2 sp) {
    vec3 c = vec3(0.0);
    int N = 1 + int(floor(ORG * ORG * 10.0));
    const vec3 COL[7] = vec3[7](vec3(1.0, 0.2, 0.3), vec3(0.2, 1.0, 0.4), vec3(0.3, 0.5, 1.0), vec3(1.0, 0.9, 0.2),
                                vec3(1.0, 0.3, 1.0), vec3(0.2, 1.0, 1.0), vec3(1.0, 0.55, 0.1));
    for (int i = 0; i < 11; i++) {
        if (i >= N) break;
        float fi = float(i);
        float size = i == 0 ? 280.0 : 150.0;
        vec2 v = vec2(0.21 + 0.1 * h11(fi * 3.1), 0.29 + 0.1 * h11(fi * 5.7)) * (i == 0 ? 1.0 : 1.3);
        vec2 ph = vec2(h11(fi * 1.9), h11(fi * 2.7)) * 2.0 + v * PH * 1.6 + vec2(0.37, 0.61);
        vec2 room = vec2(1280.0, 720.0) - size;
        vec2 o = vec2(tri(ph.x), tri(ph.y)) * room;
        float hits = floor(ph.x) + floor(ph.y);
        vec3 col = COL[int(mod(hits + fi * 3.0, 7.0))];
        // corner hit: both axes near a wall at the same time
        vec2 edge = min(fract(ph * 0.5) * 2.0, 1.0 - fract(ph * 0.5)) ;
        float corner = step(max(abs(tri(ph.x) - 0.5), abs(tri(ph.y) - 0.5)), 0.5) * smoothstep(0.03, 0.0, max(min(tri(ph.x), 1.0 - tri(ph.x)), min(tri(ph.y), 1.0 - tri(ph.y))));
        vec2 uv = (sp - o) / size;
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
        vec4 l = texture(sTD2DInputs[RG_LOGO], vec2(uv.x, 1.0 - uv.y));
        float m = l.a * smoothstep(0.3, 0.6, dot(l.rgb, vec3(0.3333)) / max(l.a, 1e-3));   // lines stay dark
        c = mix(c, col * (1.0 + uAudio.w * 0.5) + corner, m);
    }
    return c;
}

void main() {
    vec2 sp = screenPx();
    int scene = SCENE;
    vec3 c = scene == 0 ? pipes(sp) : scene == 1 ? stars(sp) : bouncer(sp);
    c = hueShift(c, HUE * 6.2832);
    c = clamp(c, 0.0, 1.0) * uCtl.x;
    fragColor = (vec4(c, 1.0));
}
