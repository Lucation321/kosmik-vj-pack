// Graveyard: translated from the TouchDesigner rig (hw_graveyard.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Halloween / Graveyard: a moonlit graveyard in black silhouettes, opaque (meant as a backdrop layer).
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 1, 1)
// Layers back to front: sky, stars, moon with craters and halo, drifting clouds, a hill with a chapel, two dead trees
// (branches = a binary tree of segments decoded from the segment index, swaying in the wind), a row of tombstones and
// crosses, ground fog, an iron fence in the foreground, and bats / crows crossing the moon.
// At rest the clouds and bats hang almost still; LOW drives the wind, clouds, bats and rain. MID is the weather:
// thicker ground fog, more clouds, more bats. Bass lifts the moon's halo; beats are lightning (the sky flashes behind
// the silhouettes; in the storm a bolt strikes at a new place on every beat).
// Scenes: 0 full moon on a clear night, 1 thunderstorm with rain, 2 blood moon with crows.

float h11(float x) { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.02 + 17.3; a *= 0.5; }
    return s;
}
vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float sdSeg(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
float sdBox(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }

float T, AA;

// dead tree: 31 segments (depth 0-4); segment i's path bits pick left / right turns from the trunk
float tree(vec2 p, vec2 base, float h, float seed) {
    if (abs(p.x - base.x) > h * 1.7 || p.y < base.y - 0.01 || p.y > base.y + h * 3.0) return 1.0;
    float d = 1.0;
    for (int i = 0; i < 31; i++) {
        float fi = float(i + 1);
        int depth = int(floor(log2(fi) + 1e-4));
        float path = fi - exp2(float(depth));
        vec2 a = base;
        float ang = 0.0, len = h;
        vec2 b = a + vec2(0.0, len);
        for (int k = 0; k <= 4; k++) {
            if (k > depth) break;
            if (k > 0) {
                float bit = mod(floor(path / exp2(float(depth - k))), 2.0);
                float node = floor(path / exp2(float(depth - k + 1))) + exp2(float(k - 1));
                float spread = 0.35 + 0.45 * h11(node * 7.1 + seed);
                ang += (bit > 0.5 ? spread : -spread) + 0.03 * float(k) * sin(T * 1.7 + seed + float(k));
                len *= 0.62 + 0.15 * h11(node * 3.3 + seed + bit);
                a = b;
                b = a + vec2(sin(ang), cos(ang)) * len;
            }
        }
        float w = 0.02 * h * 4.0 * pow(0.58, float(depth));
        d = min(d, sdSeg(p, a, b) - w);
    }
    return d;
}

float chapel(vec2 p) {
    p -= vec2(-0.28, -0.07);
    float d = sdBox(p - vec2(0.0, 0.03), vec2(0.07, 0.035));
    vec2 q = p - vec2(0.0, 0.065);
    d = min(d, max(abs(q.x) * 0.9 + q.y - 0.045, -q.y));                 // roof
    d = min(d, sdBox(p - vec2(-0.07, 0.07), vec2(0.018, 0.075)));         // tower
    vec2 s = p - vec2(-0.07, 0.145);
    d = min(d, max(abs(s.x) * 3.2 + s.y - 0.07, -s.y));                   // spire
    d = min(d, sdBox(p - vec2(-0.07, 0.225), vec2(0.0025, 0.016)));
    d = min(d, sdBox(p - vec2(-0.07, 0.228), vec2(0.009, 0.0025)));       // cross
    return d;
}

float hillY(float x) { return -0.1 + 0.06 * fbm(vec2(x * 1.6 + 5.0, 0.0)) - 0.05 * smoothstep(0.0, 0.9, x); }

float tomb(vec2 p) {
    float cw = 0.11;
    float k = floor(p.x / cw);
    float h = h11(k * 4.7);
    float cx = (k + 0.5) * cw + (h11(k * 2.3) - 0.5) * 0.04;
    if (h < 0.25 || abs(cx + 0.33) < 0.13 || abs(cx + 0.62) < 0.05) return 1.0;
    vec2 q = vec2(p.x - cx, p.y - hillY(cx) + 0.012);
    q = rot((h11(k * 9.1) - 0.5) * 0.25) * q;
    float ht = 0.05 + 0.06 * h11(k * 1.9);
    float kind = h11(k * 5.5);
    if (kind < 0.5) {
        float d = sdBox(q - vec2(0.0, ht * 0.5), vec2(0.028, ht * 0.5));
        return min(d, length(q - vec2(0.0, ht)) - 0.028);
    } else if (kind < 0.8) {
        float d = sdBox(q - vec2(0.0, ht * 0.6), vec2(0.007, ht * 0.6));
        return min(d, sdBox(q - vec2(0.0, ht * 0.85), vec2(0.03, 0.007)));
    }
    float d = sdBox(q - vec2(0.0, ht * 0.65), vec2(0.016, ht * 0.65));
    return min(d, max(abs(q.x) * 1.4 + q.y - ht * 1.3 - 0.03, -q.y + ht * 1.2));
}

float fence(vec2 p) {
    if (p.y > -0.28) return 1.0;
    float sp = 0.045;
    vec2 q = vec2(mod(p.x + 0.02 * sin(p.x * 3.0), sp) - sp * 0.5, p.y);
    float d = sdBox(q - vec2(0.0, -0.4), vec2(0.0035, 0.095));
    vec2 tip = q - vec2(0.0, -0.3);
    d = min(d, max(abs(tip.x) * 2.2 + tip.y - 0.018, -tip.y - 0.004));
    d = min(d, sdBox(vec2(p.x, p.y + 0.35), vec2(2.0, 0.0035)));
    d = min(d, sdBox(vec2(p.x, p.y + 0.465), vec2(2.0, 0.0035)));
    return d;
}

// a bat (or a crow when crow > 0.5) at the origin, size ~1
float flyer(vec2 p, float flap, float crow) {
    float body = length(p * vec2(2.6, 1.4)) - 0.1;
    vec2 w = vec2(abs(p.x), p.y);
    w.y -= flap * w.x * 0.9;
    float d;
    if (crow > 0.5) {
        d = sdSeg(w, vec2(0.0), vec2(0.25, 0.08)) - 0.045 * (1.0 - w.x * 2.5);
        d = min(d, sdSeg(w, vec2(0.25, 0.08), vec2(0.5, -0.02)) - 0.02);
        d = min(d, max(sdBox(p - vec2(0.0, -0.13), vec2(0.04, 0.07)), -p.y - 0.2));
    } else {
        d = max(length((w - vec2(0.24, 0.03)) * vec2(1.0, 2.2)) - 0.24,
                -(length(vec2(mod(w.x, 0.12) - 0.06, w.y + 0.12)) - 0.075));
        d = min(d, length(vec2(w.x - 0.05, w.y - 0.11)) - 0.03);    // ears
    }
    return min(d, body);
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    T = uTime.x;
    float org = uCtl.z, beat = uAudio.w;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    AA = 1.5 / 720.0;

    // sky
    vec3 top, hor;
    if (scene < 0.5) { top = vec3(0.015, 0.012, 0.05); hor = vec3(0.17, 0.09, 0.24); }
    else if (scene < 1.5) { top = vec3(0.02, 0.025, 0.035); hor = vec3(0.11, 0.12, 0.15); }
    else { top = vec3(0.04, 0.0, 0.01); hor = vec3(0.32, 0.05, 0.05); }
    vec3 col = mix(hor, top, smoothstep(-0.15, 0.5, p.y));

    if (scene < 0.5 || scene > 1.5) {
        vec2 sg = floor(p * 90.0);
        float st = step(0.985, h21(sg)) * (0.5 + 0.5 * sin(T * 6.0 + h21(sg + 3.0) * 30.0));
        col += vec3(0.8, 0.8, 1.0) * st * smoothstep(-0.05, 0.3, p.y) * 0.6 * smoothstep(0.08, 0.0, length(fract(p * 90.0) - 0.5) - 0.02);
    }

    // moon
    vec2 mc = vec2(0.42, 0.2);
    float mr = scene > 1.5 ? 0.15 : 0.12;
    float md = length(p - mc);
    vec3 mcol = scene > 1.5 ? vec3(1.0, 0.32, 0.18) : vec3(1.0, 0.96, 0.85);
    float crater = 0.8 + 0.2 * fbm((p - mc) * 18.0 + 2.0);
    float disc = smoothstep(mr + AA, mr - AA, md);
    float moonVis = scene > 0.5 && scene < 1.5 ? 0.45 : 1.0;
    col = mix(col, mcol * crater, disc * moonVis);
    col += mcol * (exp(-max(md - mr, 0.0) * 9.0) * 0.35 + exp(-max(md - mr, 0.0) * 2.5) * 0.12) * moonVis * (0.8 + 0.6 * uAudio.x);

    // clouds
    float cloudAmt = scene > 0.5 && scene < 1.5 ? 0.55 + 0.35 * org : 0.25 + 0.35 * org;
    vec2 cp = p * vec2(1.4, 4.0) + vec2(T * 0.25, 0.0);
    float cl = smoothstep(1.0 - cloudAmt, 1.05 - cloudAmt * 0.5, fbm(cp)) * smoothstep(-0.12, 0.1, p.y);
    vec3 ccol = mix(top * 0.8, hor * 0.7, 0.5) + mcol * exp(-md * 5.0) * 0.25 * moonVis;
    col = mix(col, ccol, cl * 0.85);

    // lightning: the sky flashes on beats, in the storm a bolt strikes
    float flash = beat * (scene > 0.5 && scene < 1.5 ? 1.0 : 0.3);
    col += vec3(0.55, 0.6, 0.8) * flash * smoothstep(-0.3, 0.4, p.y) * 0.7;
    if (scene > 0.5 && scene < 1.5 && beat > 0.15) {
        float bc = uTime.w;
        float bx = (h11(bc * 3.7) - 0.5) * 1.4;
        vec2 a = vec2(bx, 0.55);
        float bd = 1.0;
        for (int i = 0; i < 9; i++) {
            vec2 b = a + vec2((h11(bc * 11.0 + float(i)) - 0.5) * 0.12, -0.075);
            bd = min(bd, sdSeg(p, a, b));
            a = b;
        }
        col += vec3(0.8, 0.85, 1.0) * (smoothstep(0.004, 0.0, bd) + exp(-bd * 60.0) * 0.4) * beat;
    }

    // far hill with the chapel
    float hill = hillY(p.x);
    float sil = smoothstep(AA, -AA, p.y - hill);
    sil = max(sil, smoothstep(AA, -AA, chapel(p)));
    vec3 dark = vec3(0.012, 0.008, 0.02);
    col = mix(col, mix(dark, hor * 0.35, 0.25), sil);

    // dead trees
    float tr = min(tree(p, vec2(-0.62, hillY(-0.62) - 0.01), 0.2, 1.0), tree(p, vec2(0.72, hillY(0.72) - 0.01), 0.14, 7.0));
    col = mix(col, dark, smoothstep(AA, -AA, tr));

    // tombstones
    col = mix(col, dark, smoothstep(AA, -AA, tomb(p)));

    // ground fog drifting between the stones
    float fogAmt = 0.25 + 0.75 * org;
    float f1 = fbm(vec2(p.x * 3.0 - T * 0.4, p.y * 9.0));
    float f2 = fbm(vec2(p.x * 5.0 + T * 0.25, p.y * 14.0 + 3.0));
    float fogBand = smoothstep(hill + 0.03, hill - 0.12, p.y) * smoothstep(-0.56, -0.3, p.y);
    vec3 fogCol = mix(hor * 1.2, mcol * 0.5, 0.3) + vec3(0.5, 0.55, 0.7) * flash * 0.3;
    col = mix(col, fogCol, clamp(fogBand * (f1 * f2 * 2.2) * fogAmt, 0.0, 0.8));

    // iron fence in front
    col = mix(col, vec3(0.006), smoothstep(AA, -AA, fence(p)));

    // bats / crows crossing the moon
    float n = 3.0 + floor(9.0 * org);
    for (int i = 0; i < 12; i++) {
        float fi = float(i);
        if (fi >= n) break;
        float h = h11(fi * 17.3 + 2.0);
        float sp = 0.06 + 0.05 * h11(fi * 3.1);
        float x = fract(h + T * sp) * 2.4 - 1.2;
        float y = 0.05 + 0.32 * h11(fi * 5.7) + 0.02 * sin(T * 4.0 + fi);
        float s = 0.045 + 0.035 * h11(fi * 9.9);
        float flap = sin(T * 28.0 * (0.8 + 0.4 * h) + fi * 2.0);
        float bd = flyer((p - vec2(x, y)) / s, flap, scene > 1.5 ? 1.0 : 0.0) * s;
        col = mix(col, vec3(0.005), smoothstep(AA, -AA, bd));
    }

    // rain in the storm
    if (scene > 0.5 && scene < 1.5) {
        vec2 rp = vec2(p.x * 160.0 + p.y * 18.0, p.y * 6.0 + T * 9.0);
        float r = step(0.93, h11(floor(rp.x))) * smoothstep(0.35, 0.0, abs(fract(rp.y + h11(floor(rp.x)) * 7.0) - 0.5));
        col += vec3(0.5, 0.55, 0.65) * r * (0.12 + 0.2 * org);
    }

    col = hueShift(col, uCtl.w * 6.28318);
    col *= uCtl.x;
    fragColor = (vec4(max(col, 0.0), 1.0));
}
