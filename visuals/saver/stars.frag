// Stars: translated from the TouchDesigner rig (sv_stars.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Saver / Stars: flying through space, three ways.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// At rest the stars hang almost still and drift towards you very slowly; LOW is the flight speed (stars stretch
// into streaks), MID the density. Bass swells the stars, highs make them sparkle, beats flash.
// Scenes: 0 starfield (white / blue stars in 18 depth layers), 1 warp tunnel (coloured streaks + centre glow),
// 2 fireworks over a dark horizon (rockets rise, burst into 40 sparks each, sparks fall and fade).

float h11(float x) { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 h22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
vec3 pal(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
float segD(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
    return length(pa - ba * h);
}

vec3 starfield(vec2 p, float t, float org, float streak) {
    vec3 col = vec3(0.0);
    const int N = 18;
    const float D = 8.0, G = 1.4;
    float dens = 0.25 + 0.7 * org;
    for (int i = 0; i < N; i++) {
        float fi = float(i);
        float u = fi / float(N) - t * 0.3;
        float d = fract(u);                                   // 1 = far, 0 = at the camera
        float gen = floor(u);
        float z = 0.03 + d * D;
        vec2 w = p * z * G;
        vec2 c0 = floor(w);
        float fadeIn = smoothstep(1.0, 0.75, d) * smoothstep(0.0, 0.03, d);
        for (int j = 0; j < 9; j++) {
            vec2 c = c0 + vec2(float(j % 3) - 1.0, float(j / 3) - 1.0);
            vec2 hh = h22(c + vec2(fi * 17.3, gen * 7.1));
            if (h21(c + vec2(gen * 3.3, fi)) > dens) continue;
            vec2 ws = (c + hh) / G;
            vec2 s0 = ws / z, s1 = ws / (z * (1.0 + streak));
            float dd = segD(p, s0, s1);
            float sz = (0.0012 + 0.005 / (z + 0.5)) * (1.0 + 0.6 * uAudio.x);
            float tw = 0.75 + 0.25 * sin(hh.x * 40.0 + t * 6.0) + uAudio.z * 0.5 * hh.y;
            vec3 sc = mix(vec3(1.0), mix(vec3(0.6, 0.75, 1.0), vec3(1.0, 0.85, 0.65), hh.x), 0.5);
            float core = smoothstep(sz, sz * 0.3, dd);
            float halo = exp(-dd / (sz * 2.5)) * 0.25;
            col += sc * (core + halo) * fadeIn * tw * (0.5 + 0.5 * (1.0 - d));
        }
    }
    return col;
}

vec3 warp(vec2 p, float t, float org, float streak) {
    float r = length(p), a = atan(p.y, p.x);
    vec3 col = vec3(0.0);
    for (int k = 0; k < 4; k++) {
        float fk = float(k);
        float n = 70.0 + 50.0 * fk;
        float sa = a / 6.28318 * n + fk * 0.37;
        float sec = floor(sa);
        float fa = fract(sa) - 0.5;
        float h = h21(vec2(sec, fk));
        if (h21(vec2(fk, sec * 1.7)) > 0.3 + 0.65 * org) continue;
        float z = fract(h * 7.3 - t * (0.4 + 0.3 * h));       // 1 far -> 0 near
        float zz = 0.06 + z * 3.0;
        float r0 = 0.07 / zz;
        float r1 = 0.07 / max(zz - streak * (0.6 + 0.8 * h), 0.03);
        float m = smoothstep(r0 - 0.004, r0 + 0.004, r) * smoothstep(r1 + 0.01, r1 - 0.01, r);
        float w = (0.0006 + 0.0025 * (1.0 - z)) * (1.0 + 0.8 * uAudio.x);
        float dx = abs(fa) / n * 6.28318 * r;
        float line = smoothstep(w, w * 0.2, dx);
        vec3 c = mix(vec3(0.55, 0.7, 1.0), pal(0.55 + 0.3 * h), 0.6);
        c = mix(c, vec3(1.0), smoothstep(0.4, 0.0, z) * 0.6);
        float br = smoothstep(r1, r0, r) * 0.6 + 0.4;
        col += c * line * m * br * smoothstep(1.0, 0.8, z) * (0.7 + 0.5 * uAudio.z);
    }
    col += vec3(0.6, 0.75, 1.0) * exp(-r * 10.0) * (0.35 + 0.2 * uAudio.x);
    col += vec3(0.25, 0.2, 0.6) * smoothstep(0.9, 0.1, r) * 0.08 * (0.5 + org);
    return col;
}

vec3 fireworks(vec2 p, float t, float org, float aspect) {
    vec3 col = vec3(0.0);
    int nr = int(3.0 + floor(org * 7.0));
    const float P = 3.0;
    const int M = 40;
    for (int k = 0; k < 10; k++) {
        if (k >= nr) break;
        float fk = float(k);
        float tt = t * 0.9 + fk / float(nr) * P + 0.3 * h11(fk * 9.1);
        float cyc = floor(tt / P), lt = mod(tt, P);
        float sd = fk * 17.0 + mod(cyc, 61.0) * 3.1;
        vec2 bp = vec2((h11(sd) - 0.5) * aspect * 0.75, 0.05 + 0.3 * h11(sd + 1.3));
        vec2 lp = vec2(bp.x + (h11(sd + 2.1) - 0.5) * 0.2, -0.55);
        vec3 c1 = pal(h11(sd + 3.7));
        vec3 c2 = h11(sd + 4.4) < 0.4 ? pal(h11(sd + 5.2)) : c1;
        c1 = mix(c1, vec3(1.0), 0.2); c2 = mix(c2, vec3(1.0), 0.2);
        const float LA = 0.6;
        if (lt < LA) {
            float f = lt / LA;
            float e = 1.0 - (1.0 - f) * (1.0 - f);
            vec2 hp = mix(lp, bp, e);
            vec2 tp = mix(lp, bp, max(e - 0.12, 0.0));
            float d = segD(p, tp, hp);
            col += vec3(1.0, 0.8, 0.5) * (smoothstep(0.003, 0.0, d) * 0.5 + exp(-length(p - hp) * 120.0));
        } else {
            float tau = lt - LA;
            float life = exp(-tau * 1.3);
            for (int i = 0; i < M; i++) {
                float fi = float(i);
                float an = (fi + 0.5 * h11(sd + fi)) / float(M) * 6.28318;
                float v = 0.2 + 0.09 * h11(sd * 1.7 + fi * 3.3);
                vec2 dir = vec2(cos(an), sin(an));
                float e0 = 1.0 - exp(-2.6 * tau), e1 = 1.0 - exp(-2.6 * max(tau - 0.18, 0.0));
                vec2 sp = bp + dir * v * e0 + vec2(0.0, -0.05) * tau * tau;
                vec2 st = bp + dir * v * e1 + vec2(0.0, -0.05) * max(tau - 0.18, 0.0) * max(tau - 0.18, 0.0);
                float d = segD(p, st, sp);
                float fl = 0.7 + 0.3 * sin(fi * 7.0 + tau * 40.0);
                vec3 c = mod(fi, 2.0) < 1.0 ? c1 : c2;
                col += c * (smoothstep(0.0035, 0.0, d) * 0.7 + exp(-length(p - sp) * 200.0) * 0.9) * life * fl;
            }
            col += mix(c1, vec3(1.0), 0.5) * exp(-length(p - bp) * 12.0) * exp(-tau * 6.0) * 0.6;
        }
    }
    // horizon glow
    col += vec3(0.08, 0.05, 0.12) * smoothstep(-0.2, -0.5, p.y);
    return col;
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, org = uCtl.z;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    float rate = uCtl.y * uCtl.y;
    vec3 col;
    if (scene < 0.5) col = starfield(p, t, org, 0.0005 + 0.45 * rate * rate);
    else if (scene < 1.5) col = warp(p, t, org, 0.15 + 1.6 * rate);
    else col = fireworks(p, t, org, uTime.y);
    col *= 1.0 + 0.5 * uAudio.w;
    col = hueShift(col, uCtl.w * 6.28318);
    col = max(col, 0.0) * uCtl.x;
    fragColor = (vec4(col, 0.0));
}
