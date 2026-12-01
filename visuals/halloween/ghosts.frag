// Ghosts: translated from the TouchDesigner rig (hw_ghosts.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Halloween / Ghosts: see-through sheet ghosts drifting through fog, transparent background.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 1, 1)
// A ghost = a head circle smooth-joined to a body that widens downwards and ends in a wavy hem; the lower part sways
// like cloth, two dark eye holes and a mouth that opens on beats, little arms that fly up ("boo!") with the beat.
// It is drawn as a pale glow: brighter at the head, fading towards the hem, with a soft halo outside the edge.
// At rest the ghosts hang in the air and only breathe; LOW makes them drift, sway and swirl. MID is the amount:
// more ghosts and thicker fog. Highs brighten the halos, beats make every ghost go "boo".
// Scenes: 0 dark forest (trunks against the fog), 1 haunted corridor (ghosts come at you from the far end),
// 2 a swirl of small ghosts circling the centre.

float h11(float x) { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 9.1; a *= 0.5; }
    return s;
}
vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float sdSeg(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

float T, BEAT, AA;

// one ghost, local coords (height ~1.1, head centre at y = 0.2); returns colour (premultiplied) + alpha
vec4 ghost(vec2 p, float seed, float px) {
    float t = T * (0.8 + 0.4 * h11(seed));
    float sway = (0.2 - p.y) * 0.09 * sin(p.y * 4.0 - t * 5.0 + seed * 6.0);
    vec2 q = vec2(p.x + sway, p.y);
    float head = length(q - vec2(0.0, 0.2)) - 0.3;
    float w = 0.3 + 0.13 * clamp(0.2 - q.y, 0.0, 1.0);
    float hem = -0.58 + 0.055 * sin(q.x * 19.0 + t * 7.0 + seed * 3.0);
    float body = max(abs(q.x) - w, max(q.y - 0.2, hem - q.y));
    float d = smin(head, body, 0.08);
    float up = 0.06 + 0.16 * BEAT;
    vec2 m = vec2(abs(q.x), q.y);
    float arm = sdSeg(m, vec2(0.28, -0.02), vec2(0.47, up + 0.04 * sin(t * 4.0 + seed))) - 0.055;
    d = smin(d, arm, 0.06);
    float edge = px * 1.5;
    float fill = smoothstep(edge, -edge, d);
    // eyes and mouth
    float eye = length((m - vec2(0.11, 0.25)) / vec2(0.055, 0.085)) - 1.0;
    float mouth = length((q - vec2(0.0, 0.07)) / vec2(0.055, 0.035 + 0.06 * BEAT)) - 1.0;
    float hole = smoothstep(0.08, -0.08, min(eye, mouth));
    float a = fill * mix(0.85, 0.3, smoothstep(0.2, -0.55, q.y)) * (1.0 - 0.85 * hole);
    vec3 c = mix(vec3(0.62, 0.85, 1.0), vec3(1.0), smoothstep(-0.2, 0.35, q.y)) * a;
    float halo = exp(-max(d, 0.0) * 9.0) * (0.25 + 0.35 * uAudio.z + 0.4 * BEAT) * (1.0 - fill);
    c += vec3(0.45, 0.75, 1.0) * halo * 0.5;
    return vec4(c, max(a, halo * 0.5));
}
void over(inout vec4 dst, vec4 src) { dst.rgb = dst.rgb * (1.0 - src.a) + src.rgb; dst.a = dst.a + src.a * (1.0 - dst.a); }

void main() {
    float scene = mod(uExtra.x, 3.0);
    T = uTime.x;
    BEAT = clamp(uAudio.w, 0.0, 1.0);
    float org = uCtl.z;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    AA = 1.0 / 720.0;
    vec4 col = vec4(0.0);
    float fogAmt = 0.2 + 0.6 * org;

    if (scene < 0.5) {
        // forest: fog with trunks cut out of it
        float f = fbm(vec2(p.x * 2.0 + T * 0.2, p.y * 3.0 - T * 0.05));
        float fog = f * f * fogAmt * smoothstep(0.5, -0.4, p.y);
        float trunks = 0.0;
        for (int k = 0; k < 3; k++) {
            float fk = float(k);
            float sc = 3.0 + 2.5 * fk;
            float cx = floor(p.x * sc + fk * 3.3);
            float x = fract(p.x * sc + fk * 3.3) - 0.5 - (h11(cx + fk * 9.0) - 0.5) * 0.5;
            float wdt = 0.08 + 0.06 * h11(cx * 2.0 + fk);
            trunks = max(trunks, step(0.45, h11(cx * 7.0 + fk)) * smoothstep(wdt + 0.02, wdt, abs(x + 0.03 * sin(p.y * 6.0 + cx))) * (1.0 - 0.3 * fk));
        }
        vec3 fc = vec3(0.35, 0.4, 0.55) * fog * (1.0 - trunks);
        col = vec4(fc, max(fc.r, max(fc.g, fc.b)));
        float n = 2.0 + floor(5.0 * org);
        for (int i = 0; i < 7; i++) {
            float fi = float(i);
            if (fi >= n) break;
            float h = h11(fi * 13.7 + 1.0);
            float z = 0.45 + 0.55 * fi / max(n - 1.0, 1.0);
            float s = 0.16 + 0.24 * z;
            float dir = h > 0.5 ? 1.0 : -1.0;
            float x = (fract(h * 7.0 + T * 0.05 * dir * (0.6 + z)) - 0.5) * 2.6;
            float y = -0.05 + (h11(fi * 5.1) - 0.5) * 0.25 + 0.04 * sin(T * 2.0 + fi * 1.7);
            vec2 lp = (p - vec2(x, y)) / s;
            lp.x *= dir;
            vec4 g = ghost(lp, fi, AA / s);
            g *= 0.45 + 0.55 * z;
            over(col, g);
        }
    } else if (scene < 1.5) {
        // corridor: door frames and floor lines in perspective, a flickering bulb, ghosts coming towards the viewer
        float flick = 0.75 + 0.25 * step(0.25, vnoise(vec2(T * 14.0, 0.0)));
        vec3 lc = vec3(0.5, 0.8, 0.55) * flick;
        float lines = 0.0;
        for (int k = 0; k < 7; k++) {
            float dz = 1.0 + float(k) * 0.9 - fract(T * 0.35) * 0.9;
            vec2 fr = vec2(0.85, 0.5) / dz;
            vec2 d = abs(p) - fr;
            float rect = abs(max(d.x, d.y));
            lines += smoothstep(0.004, 0.0, rect) * (1.0 - smoothstep(1.0, 6.5, dz)) * smoothstep(0.9, 1.4, dz);
        }
        // the four corridor edges
        vec2 a = abs(p);
        float diag = abs(a.y - a.x * 0.5 / 0.85);
        lines += smoothstep(0.003, 0.0, diag) * smoothstep(0.02, 0.2, a.x) * 0.7;
        vec2 bulb = p - vec2(0.0, 0.33);
        vec3 bg = lc * lines * 0.6 + lc * exp(-length(bulb) * 9.0) * 0.5 * flick;
        float f = fbm(p * 3.0 + vec2(0.0, T * 0.3));
        bg += vec3(0.2, 0.28, 0.24) * f * f * fogAmt * 0.6;
        col = vec4(bg, max(bg.r, max(bg.g, bg.b)));
        float n = 2.0 + floor(4.0 * org);
        // far ones first: sort by how far along each ghost is
        for (int j = 0; j < 6; j++) {
            float fj = float(j);
            if (fj >= n) break;
            float zf = fract(fj / n + T * 0.12);
            float s = 0.07 / (1.0 - zf * 0.88);
            float x = (h11(fj * 3.3 + floor(fj / n + T * 0.12)) - 0.5) * 0.9 * s / 0.35;
            vec2 lp = (p - vec2(x, -0.02 + 0.03 * sin(T * 2.0 + fj))) / s;
            vec4 g = ghost(lp, fj, AA / s);
            g *= smoothstep(0.0, 0.15, zf) * smoothstep(1.0, 0.8, zf);
            over(col, g);
        }
    } else {
        // swirl: a vortex of fog and many small ghosts circling the centre
        float r = length(p), an = atan(p.y, p.x);
        float v = fbm(vec2(an * 2.0 + r * 6.0 - T * 1.2, r * 4.0));
        vec3 bg = vec3(0.3, 0.35, 0.6) * v * v * fogAmt * smoothstep(0.6, 0.05, r);
        col = vec4(bg, max(bg.r, max(bg.g, bg.b)));
        float n = 6.0 + floor(12.0 * org);
        for (int i = 0; i < 18; i++) {
            float fi = float(i);
            if (fi >= n) break;
            float h = h11(fi * 7.9);
            float rr = 0.1 + 0.36 * fract(h * 3.0 - T * 0.04);
            float aa = h * 6.28318 + T * (0.9 / (0.3 + rr));
            vec2 c = vec2(cos(aa), sin(aa)) * rr * vec2(1.25, 0.9);
            float s = 0.05 + 0.09 * rr;
            vec4 g = ghost((p - c) / s, fi, AA / s);
            g *= smoothstep(0.08, 0.16, rr);
            over(col, g);
        }
    }

    vec3 c = hueShift(col.rgb, uCtl.w * 6.28318) * uCtl.x;
    fragColor = (vec4(max(c, 0.0), clamp(col.a, 0.0, 1.0) * uCtl.x));
}
