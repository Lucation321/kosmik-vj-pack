// Beams: translated from the TouchDesigner rig (cy_beams.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Cyber / Beams: searchlights sweeping through haze above a dark megacity, flying cars ("spinners") crossing.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// At rest the beams stand still in the haze. LOW sweeps them and flies the spinners, MID thickens the haze and
// adds beams (2 -> 6), beats flash the beams, the bass widens them.
// Scenes: 0 cold searchlights (blue haze), 1 orange dust, 2 magenta night with many spinners.

vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
float h11(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
    float f = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { f += a * noise(p); p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03; a *= 0.5; }
    return f / 0.9375;
}

const vec3 MAG = vec3(1.0, 0.1, 0.65);
const vec3 CYA = vec3(0.05, 0.85, 1.0);
const vec3 ORA = vec3(1.0, 0.48, 0.08);

float skyline(float x, float seed, float scale, float base, float amp) {
    float b = floor(x * scale);
    float h = h11(b + seed);
    return base + amp * (0.3 + 0.7 * h * h) + (h > 0.85 ? amp * 0.6 : 0.0);
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, org = uCtl.z;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);

    vec3 haze, beamCol;
    if (scene < 0.5)      { haze = vec3(0.03, 0.08, 0.14); beamCol = vec3(0.75, 0.9, 1.0); }
    else if (scene < 1.5) { haze = vec3(0.22, 0.09, 0.02); beamCol = vec3(1.0, 0.75, 0.45); }
    else                  { haze = vec3(0.1, 0.02, 0.12);  beamCol = mix(MAG, CYA, 0.35) + 0.2; }

    float hz = fbm(p * vec2(2.0, 3.0) + vec2(t * 0.15, t * 0.05));
    float dens = 0.45 + 0.9 * org;
    vec3 col = haze * (0.5 + 0.9 * hz * dens) * (1.0 - 0.6 * smoothstep(-0.3, 0.5, p.y));

    // searchlights from the rooftops
    float nb = 2.0 + floor(org * 4.0 + 0.5);
    for (int i = 0; i < 6; i++) {
        float fi = float(i);
        if (fi >= nb) break;
        float hx = h11(fi * 3.7 + 1.0);
        vec2 o = vec2((hx * 2.0 - 1.0) * 0.8, -0.38 + 0.1 * h11(fi * 5.1));
        float a = 1.5708 + (hx - 0.5) * 0.9 + 0.45 * sin(t * (0.5 + 0.2 * fi) + fi * 2.1);
        vec2 dir = vec2(cos(a), sin(a));
        vec2 v = p - o;
        float along = dot(v, dir);
        float perp = abs(dot(v, vec2(-dir.y, dir.x)));
        float wdt = 0.006 + along * (0.07 + 0.03 * uAudio.x);
        float beam = exp(-pow(perp / wdt, 2.0)) * smoothstep(0.0, 0.04, along) * exp(-along * 0.7);
        col += beamCol * beam * (0.25 + 0.75 * hz * dens) * (0.55 + 0.9 * uAudio.w);
        col += beamCol * exp(-length(v) * 70.0) * 0.6;   // lamp head
    }

    // spinners: lights crossing the sky with a short trail, red/blue blink
    float ns = scene > 1.5 ? 7.0 : 3.0;
    for (int k = 0; k < 7; k++) {
        float fk = float(k);
        if (fk >= ns) break;
        float hk = h11(fk * 7.3 + 2.0);
        float dirk = hk > 0.5 ? 1.0 : -1.0;
        float x = (fract(t * (0.04 + 0.05 * hk) * dirk + hk) * 2.0 - 1.0) * 1.1;
        float y = 0.0 + 0.35 * h11(fk * 3.1) + 0.02 * sin(t * 2.0 + fk);
        vec2 d = p - vec2(x, y);
        float trail = exp(-abs(d.y) * 900.0) * exp(-max(-d.x * dirk, 0.0) * 25.0) * step(0.0, -d.x * dirk) * 0.5;
        float blink = step(0.5, fract(t * 1.5 + hk * 3.0));
        vec3 lc = mix(vec3(1.0, 0.15, 0.1), vec3(0.2, 0.4, 1.0), blink);
        col += vec3(1.0, 0.95, 0.85) * exp(-length(d) * 300.0) * 1.5 + lc * exp(-length(d - vec2(0.006 * dirk, 0.0)) * 500.0) * 1.5;
        col += beamCol * trail;
    }

    // city silhouettes in two layers + a stepped megatower
    float s1 = skyline(p.x + 3.0, 7.0, 9.0, -0.33, 0.18);
    float s2 = skyline(p.x, 3.0, 16.0, -0.42, 0.14);
    float mt = abs(p.x - 0.42);
    float tower = -0.5 + 0.75 * (1.0 - smoothstep(0.0, 0.22, floor(mt * 40.0) / 40.0 * 1.0)) ;
    float aw = fwidth(p.y) * 1.5;
    float m1 = smoothstep(aw, -aw, p.y - max(s1, mt < 0.2 ? tower : -1.0));
    float m2 = smoothstep(aw, -aw, p.y - s2);
    vec3 far = haze * 0.35 * (0.6 + 0.6 * dens);
    float wl1 = step(0.93, h21(floor(p * vec2(160.0, 120.0)))) * (0.4 + 0.6 * uAudio.y);
    col = mix(col, far + (scene < 1.5 ? vec3(1.0, 0.75, 0.4) : MAG) * wl1 * 0.35, m1);
    float wl2 = step(0.9, h21(floor(p * vec2(220.0, 160.0)) + 5.0));
    col = mix(col, vec3(0.005, 0.005, 0.015) + vec3(1.0, 0.8, 0.5) * wl2 * 0.5, m2);

    col *= 0.92 + 0.2 * uAudio.z;
    col = hueShift(col, uCtl.w * 6.28318);
    col *= uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
