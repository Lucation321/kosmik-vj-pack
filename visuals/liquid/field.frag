// Field: translated from the TouchDesigner rig (lq_field.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Liquid / Field: iron filings on a sheet over magnets. Thousands of tiny steel needles line up along the field
// lines (faint traces of the lines themselves come from the 2D stream function sum q * atan2).
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, rate, 0, 0)
// At rest a still pattern. LOW moves / turns the magnets, MID is the field strength: weak = loose random filings,
// strong = tight chains along the lines and dense clusters at the poles. Bass shakes the sheet (filings jitter).
// Scenes: 0 bar magnet (dipole), 1 four alternating poles, 2 dipole + a wandering magnet.

vec3 gP[3];   // xy = pole position, z = charge
float gScene, gT;

vec3 tint(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
vec2 h22(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453);
}
float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec2 B(vec2 x) {
    vec2 b = vec2(0.0);
    for (int i = 0; i < 4; i++) {
        vec3 q = i < 3 ? gP[i] : vec3(0.0);
        if (i == 3) {
            if (gScene < 0.5 || gScene > 1.5) break;
            q = vec3(-gP[0].xy, -gP[0].z);   // fourth pole of the quadrupole: opposite corner of pole 0
        }
        vec2 d = x - q.xy;
        b += q.z * d / (dot(d, d) + 0.004);
    }
    return b;
}
float psi(vec2 x) {   // stream function: its contours are the field lines
    float s = 0.0;
    for (int i = 0; i < 4; i++) {
        vec3 q = i < 3 ? gP[i] : vec3(-gP[0].xy, -gP[0].z);
        if (i == 3 && (gScene < 0.5 || gScene > 1.5)) break;
        s += q.z * atan(x.y - q.y, x.x - q.x);
    }
    return s;
}

void main() {
    gScene = mod(uExtra.x, 3.0);
    gT = uTime.x;
    float org = uCtl.z, hue = uCtl.w;
    float a = gT * 0.12;
    mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
    if (gScene < 0.5) {
        gP[0] = vec3(R * vec2(0.42, 0.0), 1.0); gP[1] = vec3(R * vec2(-0.42, 0.0), -1.0); gP[2] = vec3(0.0);
    } else if (gScene < 1.5) {
        gP[0] = vec3(R * vec2(0.4, 0.3), 1.0); gP[1] = vec3(R * vec2(-0.4, 0.3), -1.0); gP[2] = vec3(R * vec2(0.4, -0.3), -1.0);
    } else {
        gP[0] = vec3(0.45, 0.0, 1.0); gP[1] = vec3(-0.45, 0.0, -1.0);
        gP[2] = vec3(sin(gT * 0.31) * 0.7, cos(gT * 0.23) * 0.32, 1.0);
    }

    vec2 res = uTDOutputInfo.res.zw;
    vec2 x = (i_uv - 0.5) * vec2(uTime.y, 1.0) * 1.15;
    float px = 1.15 / res.y;

    // faint field lines
    float lines = abs(fract(psi(x) * 18.0 / 6.28318) - 0.5);
    float lw = 0.06 + 0.04 * org;
    vec2 bx = B(x);
    float bm = length(bx);
    float lineI = smoothstep(lw, 0.0, lines) * smoothstep(0.3, 3.0, bm) * (0.14 + 0.2 * org);

    // filings: one candidate needle per cell, 3x3 neighbourhood
    float cs = 0.016;
    vec2 cell = floor(x / cs);
    float fil = 0.0;
    float shake = uAudio.x * 0.35 + uAudio.w * 0.25;
    float align = smoothstep(0.0, 1.0, org * 1.4 + 0.5);
    for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
        vec2 c = cell + vec2(float(i), float(j));
        vec2 rnd = h22(c);
        vec2 ctr = (c + 0.2 + 0.6 * rnd) * cs;
        float jit = h21(c + floor(gT * 8.0 + uTime.w) * 0.17);
        ctr += (h22(c + jit * 13.0) - 0.5) * cs * shake;
        vec2 b = B(ctr);
        float m = length(b);
        // density grows where the field is strong (filings pulled towards the poles)
        float dens = 0.28 + 0.6 * smoothstep(0.8, 6.0 + 6.0 * (1.0 - org), m);
        if (h21(c + 3.1) > dens) continue;
        float ang0 = rnd.x * 6.28318;
        vec2 rdir = vec2(cos(ang0), sin(ang0));
        vec2 dir = normalize(mix(rdir, b / max(m, 1e-4), align) + 1e-4);
        float len = cs * (0.55 + 0.6 * rnd.y) * (0.8 + 0.5 * align);
        vec2 dv = x - ctr;
        float t = clamp(dot(dv, dir), -len, len);
        float dd = length(dv - dir * t);
        float w = cs * 0.09;
        float cov = smoothstep(w + px, w - px * 0.5, dd);
        // metallic glint: brightness depends on needle angle vs the light and per-needle roughness
        float glint = 0.35 + 0.65 * pow(abs(dot(dir, normalize(vec2(0.6, 0.8)))), 6.0);
        float shade = (0.45 + 0.55 * h21(c + 7.7)) * (0.6 + 0.4 * glint) * (0.85 + 0.15 * (t / len));
        fil = max(fil, cov * shade);
    }

    // pole pieces: dull steel discs
    float poles = 0.0;
    int np = gScene < 0.5 ? 2 : 3;
    for (int i = 0; i < 3; i++) {
        if (i >= np) break;
        float r = length(x - gP[i].xy);
        poles = max(poles, smoothstep(0.035 + px, 0.035 - px, r) * 0.25 + smoothstep(px * 1.5, 0.0, abs(r - 0.04)) * 0.35);
    }
    if (gScene > 0.5 && gScene < 1.5) {
        float r = length(x + gP[0].xy);
        poles = max(poles, smoothstep(0.035 + px, 0.035 - px, r) * 0.25 + smoothstep(px * 1.5, 0.0, abs(r - 0.04)) * 0.35);
    }

    float v = max(max(fil, lineI), poles);
    vec3 col = vec3(v) * vec3(0.93, 0.95, 1.0);
    float ta2 = clamp(hue * 4.0, 0.0, 1.0);
    vec3 tc = tint(hue + 0.15 * smoothstep(0.5, 6.0, bm));
    col = mix(col, col * tc * 1.6, ta2 * 0.85);
    col *= (0.92 + 0.25 * uAudio.z) * uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
