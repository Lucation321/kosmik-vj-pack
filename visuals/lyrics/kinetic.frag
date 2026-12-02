// Lyrics: Kinetic. The Text parameter as moving type.
// Inputs: 0 = glyph atlas (tools/make_lyrics_font.swift), 1 = the text, laid out by Kosmik.cpp:
//   32 x 8 texels, row 0-3 = current lines (top first), row 4-7 = the previous text; R = Latin-1 code (0 = end),
//   G = word number in the text.
// uExtra.w = seconds since the text changed. Empty text = black (transparent).
// Scenes: 0 Stack (words pop in), 1 Outline (neon tubes), 2 Wave (letters ride a wave), 3 Wall (the line repeated).
// Organic = wave and tilt, Hue = colour, Glitch = the Neon post stage, beat = the type jumps a little.
#define AGE uExtra.w
#define SCENE (int(uExtra.x + 0.5) % 4)
const float EM = 34.0, PEN = 8.0, BASE = 44.0, CAP = 24.5;

vec3 hueRot(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
int code(int row, int i) { return i < 0 || i > 31 ? 0 : int(texelFetch(sTD2DInputs[1], ivec2(i, row), 0).r * 255.0 + 0.5); }
float word(int row, int i) { return texelFetch(sTD2DInputs[1], ivec2(i, row), 0).g * 255.0; }
ivec2 cellOf(int c) { return ivec2((c % 16) * 64, (c / 16 - 2) * 64); }  // from the top
float adv(int c) {
    if (c < 32) return 0.0;
    ivec2 o = cellOf(c);
    return texelFetch(sTD2DInputs[0], ivec2(o.x + 32, 895 - (o.y + 32)), 0).g * 255.0;
}
// signed distance in font px (> 0 inside); p = position in the glyph, x from the pen, y up from the baseline
float glyph(int c, vec2 p) {
    vec2 q = vec2(p.x + PEN, BASE - p.y);  // px in the cell, y down
    if (c < 33 || q.x < 0.5 || q.y < 0.5 || q.x > 63.5 || q.y > 63.5) return -8.0;
    vec2 t = vec2(cellOf(c)) + q;
    return (textureLod(sTD2DInputs[0], vec2(t.x / 1024.0, 1.0 - t.y / 896.0), 0.0).r - 0.5) * 16.0;
}
float lineWidth(int row) {
    float w = 0.0;
    for (int i = 0; i < 32; i++) { int c = code(row, i); if (c == 0) break; w += adv(c); }
    return w;
}
// Distance to one line; p in font px, x from the line's left edge, y up from the baseline. age < 0: no word pop.
float lineSDF(int row, vec2 p, float age, float wave, out float shade) {
    float x = 0.0, best = -8.0;
    shade = 1.0;
    for (int i = 0; i < 32; i++) {
        int c = code(row, i);
        if (c == 0) break;
        float a = adv(c);
        if (p.x > x - 10.0 && p.x < x + a + 10.0) {
            vec2 q = p - vec2(x, 0.0);
            q.y -= wave * sin(uTime.x * 4.0 + (x + a * 0.5) * 0.035);
            float s = 1.0;
            if (age >= 0.0) {
                float k = clamp((age - word(row, i) * 0.06) / 0.22, 0.0, 1.0);
                float e = 1.0 - pow(1.0 - k, 3.0);
                s = k <= 0.0 ? 0.0 : 0.4 + 0.6 * e + 0.25 * sin(e * 3.1416) * (1.0 - e);
            }
            if (s > 0.0) {
                vec2 mid = vec2(a * 0.5, CAP * 0.5);
                float d = glyph(c, (q - mid) / s + mid) * s;
                if (d > best) { best = d; shade = word(row, i); }
            }
        }
        x += a;
    }
    return best;
}
void main() {
    float asp = uTime.y, beat = uAudio.w;
    int n = 0;
    float widest = 1.0;
    for (int r = 0; r < 4; r++) if (code(r, 0) != 0) { n++; widest = max(widest, lineWidth(r)); }
    vec2 uv = (i_uv - 0.5) * vec2(asp, 1.0);
    int sc = SCENE;
    vec3 col = vec3(0.0);
    vec3 magenta = hueRot(vec3(1.0, 0.18, 0.62), uCtl.w * 6.2832), cyan = hueRot(vec3(0.15, 0.85, 1.0), uCtl.w * 6.2832);
    // current text, then the previous one while it fades out
    for (int pass = 0; pass < 2; pass++) {
        int base = pass * 4, m = n;
        float W = widest, age = AGE, fade = 1.0;
        if (pass == 1) {
            if (AGE > 0.35) break;
            fade = 1.0 - AGE / 0.35;
            m = 0; W = 1.0; age = -1.0;
            for (int r = 0; r < 4; r++) if (code(4 + r, 0) != 0) { m++; W = max(W, lineWidth(4 + r)); }
        } else if (sc == 2 || sc == 3) { fade = smoothstep(0.0, 0.3, AGE); age = -1.0; }
        if (m == 0) continue;
        vec2 p = uv;
        if (pass == 1) p.y -= AGE * 0.35;                        // the old line drifts up and out
        if (sc == 0 || sc == 1) { float t = (uCtl.z - 0.3) * 0.25 * sin(uTime.x * 0.7); p = mat2(cos(t), -sin(t), sin(t), cos(t)) * p; }
        p /= 1.0 + 0.05 * beat;
        float LH = 48.0;                                          // line height in font px
        float rows = float(m);
        float scale = min(0.88 * asp / W, 0.80 / (rows * LH));    // screen units per font px
        scale = min(scale, 0.0062);
        if (sc == 3) {                                            // wall: the whole block repeated, rows slide against each other
            scale = min(scale, 0.0026);
            float bw = W + 60.0, y = p.y / scale + 4000.0 * LH;
            float row = floor(y / LH);
            float dirn = mod(row, 2.0) < 0.5 ? 1.0 : -1.0;
            int li = int(mod(4000.0 - row, rows));
            float w = lineWidth(base + li);
            float x = mod(p.x / scale + dirn * uTime.x * 90.0 + bw * 0.5, bw) - (bw - w) * 0.5;
            float sh, d = lineSDF(base + li, vec2(x, mod(y, LH) - 12.0), -1.0, 0.0, sh);
            float px = 1.0 / (scale * uTDOutputInfo.res.w);
            float near = exp(-abs(p.y) * 3.0);
            col += mix(magenta, cyan, mod(row, 2.0)) * smoothstep(-px, px, d) * (0.25 + 0.75 * near) * fade;
            continue;
        }
        float px = 0.75 / (scale * uTDOutputInfo.res.w);
        float yTop = (rows * LH) * 0.5 - (LH - CAP) * 0.5 - CAP;  // baseline of the first line
        for (int r = 0; r < 4; r++) {
            if (code(base + r, 0) == 0) continue;
            float by = yTop - float(r) * LH;
            vec2 q = vec2(p.x / scale + lineWidth(base + r) * 0.5, p.y / scale - by);
            if (q.y < -22.0 || q.y > 46.0) continue;
            float sh, wave = sc == 2 ? 2.0 + 8.0 * uCtl.z : 0.0;
            float d = lineSDF(base + r, q, age, wave, sh);
            float fill = smoothstep(-px, px, d);
            float glow = exp(-max(-d, 0.0) * 0.45) * smoothstep(-8.0, -5.0, d);
            vec3 tint = mix(magenta, cyan, float(int(sh + 0.5) % 2));
            if (sc == 0) col += (vec3(1.0) * fill + tint * glow * (1.0 - fill) * (0.35 + 0.4 * beat)) * fade;
            else if (sc == 1) {
                float tube = smoothstep(1.3 + px, 1.3 - px, abs(d - 0.6));
                col += (mix(tint, vec3(1.0), 0.35) * tube + tint * (glow * 0.55 + fill * 0.08) * (0.7 + 0.5 * beat) * (1.0 - tube)) * fade;
            } else {
                vec3 g = mix(magenta, cyan, 0.5 + 0.5 * sin(q.x * 0.012 - uTime.x * 3.0));
                col += (mix(g, vec3(1.0), 0.25) * fill + g * glow * (1.0 - fill) * 0.35) * fade;
            }
        }
    }
    col *= uCtl.x;
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
