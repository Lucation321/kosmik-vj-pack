// Trails: translated from the TouchDesigner rig (cy_trails.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Cyber / Trails: long-exposure highway, red tail lights leaving, white headlights coming, sodium lamps.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// At rest a still long-exposure photo. LOW sends the traffic along the lanes (the gaps travel) and swings the
// road's curve, MID is the traffic: denser streaks, more lanes lit, more bloom. Beats flash the streaks.
// Scenes: 0 night highway (red / white, sodium lamps), 1 synth (magenta / cyan), 2 interchange seen from above.

vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
float h11(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

const vec3 MAG = vec3(1.0, 0.1, 0.65);
const vec3 CYA = vec3(0.05, 0.85, 1.0);
const vec3 ORA = vec3(1.0, 0.48, 0.08);
const vec3 RED = vec3(1.0, 0.07, 0.04);
const vec3 HEAD = vec3(0.85, 0.92, 1.0);

// gaps travel along a streak: s in units along the lane
float traffic(float s, float seed, float dens) {
    float f = fract(s * 0.07 + seed);
    float len = 0.55 + 0.4 * dens;
    return smoothstep(0.0, 0.04, f) * (1.0 - smoothstep(len - 0.08, len, f)) * (0.6 + 0.4 * h11(floor(s * 0.07 + seed)));
}

vec3 highway(vec2 p, float t, float org, bool synth) {
    float hz = 0.1;
    float sy = p.y - hz;
    vec3 tailC = synth ? MAG : RED, headC = synth ? CYA : HEAD;
    vec3 glowC = synth ? mix(MAG, CYA, 0.5) * 0.5 : ORA * 0.6;
    vec3 col = mix(glowC * 0.6, vec3(0.005, 0.0, 0.02), smoothstep(0.0, 0.35, sy));
    // distant skyline
    float b = floor(p.x * 30.0);
    float sk = hz + 0.015 + 0.06 * pow(h11(b + 3.0), 3.0);
    if (sy > 0.0 && p.y < sk) col = vec3(0.01, 0.005, 0.02) + glowC * 0.15 * step(0.85, h21(floor(p * vec2(300.0, 200.0))));
    if (sy >= 0.0) return col;

    float dy = -sy;
    float z = 2.4 / dy;
    float curve = 0.8 * sin(t * 0.25) + 0.5;
    float x = p.x * z - curve * 0.002 * z * z;
    float fwx = fwidth(x);
    float fade = exp(-z * 0.03);
    col = vec3(0.012, 0.008, 0.02) * (1.0 + 2.0 * exp(-dy * 20.0));
    for (int i = 0; i < 6; i++) {
        float fi = float(i);
        float lane = -2.5 + fi;
        bool away = lane > 0.0;
        float lit = step(h11(fi * 3.1 + 0.5), 0.45 + 0.6 * org) + (i == 1 || i == 4 ? 1.0 : 0.0);
        if (lit < 0.5) continue;
        float lx = lane * 1.1 + 0.15 * sin(z * 0.08 + fi);
        float d = abs(x - lx);
        float core = 1.0 - smoothstep(0.06, 0.06 + fwx * 1.5, d);
        float bloom = exp(-d / (0.15 + 0.3 * org + fwx)) * 0.35;
        float s = away ? z - t * 6.0 : z + t * 6.0;
        float on = traffic(s, h11(fi), org);
        col += (away ? tailC : headC) * (core + bloom) * on * fade * (0.8 + 0.6 * uAudio.w);
    }
    // lane markings and road edges
    float dash = step(0.55, fract(z * 0.12)) * (1.0 - smoothstep(0.04, 0.04 + fwx * 1.5, abs(x)));
    col += vec3(0.6, 0.55, 0.4) * dash * fade * 0.25;
    col += glowC * 0.6 * (1.0 - smoothstep(0.02, 0.02 + fwx * 1.5, abs(abs(x) - 3.4))) * fade;
    col += glowC * 0.5 * exp(-dy * 30.0);
    col += (synth ? MAG : RED) * 0.05 * exp(-dy * 4.0);
    return col;
}

vec3 lamps(vec2 p, float t, bool synth) {
    float hz = 0.1;
    vec3 c = vec3(0.0);
    float curve = 0.8 * sin(t * 0.25) + 0.5;
    for (int k = 0; k < 9; k++) {
        float z = 6.0 + float(k) * 7.0;
        for (int sd = 0; sd < 2; sd++) {
            float X = sd == 0 ? -4.2 : 4.2;
            vec2 q = vec2((X + curve * 0.002 * z * z) / z, hz + 2.6 / z);
            float d = length((p - q) * vec2(1.0, 1.6));
            float sz = 0.12 / z;
            c += (synth ? CYA : vec3(1.0, 0.6, 0.2)) * (exp(-d / sz * 1.5) * 2.0 + exp(-d / sz * 0.2) * 0.15) * exp(-z * 0.02);
            // pole
            float pl = (1.0 - smoothstep(0.0, 0.003 / (0.3 + z * 0.05) + 0.0008, abs(p.x - q.x))) * step(p.y, q.y) * step(hz - 2.4 / z, p.y);
            c += vec3(0.05, 0.04, 0.06) * pl;
        }
    }
    return c;
}

vec3 interchange(vec2 p, float t, float org) {
    vec3 col = vec3(0.01, 0.008, 0.02);
    // ring road
    float r = length(p - vec2(0.15, 0.02));
    float ring = abs(r - 0.22);
    float ang = atan(p.y - 0.02, p.x - 0.15);
    float onR = smoothstep(0.3, 0.6, fract(ang / 6.28318 * 5.0 - t * 0.3));
    col += mix(RED, HEAD, step(0.0, p.y - 0.02)) * (1.0 - smoothstep(0.003, 0.006, ring)) * onR;
    col += ORA * exp(-ring * 60.0) * 0.12;
    // curved roads (sinusoids), traffic moving along x
    for (int i = 0; i < 7; i++) {
        float fi = float(i);
        if (fi > 3.0 + org * 4.0) break;
        float a = 0.08 + 0.1 * h11(fi), f = 2.0 + 2.0 * h11(fi + 4.0), ph = 6.28 * h11(fi + 9.0);
        float off = -0.38 + fi * 0.12;
        float y = off + a * sin(p.x * f + ph);
        float dydx = a * f * cos(p.x * f + ph);
        float d = abs(p.y - y) / sqrt(1.0 + dydx * dydx);
        float dir = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
        float on = traffic(p.x * 30.0 - dir * t * 15.0, h11(fi * 2.0), org);
        vec3 c = mod(fi, 3.0) < 1.0 ? RED : (mod(fi, 3.0) < 2.0 ? HEAD : CYA);
        col += c * ((1.0 - smoothstep(0.002, 0.005, d)) + exp(-d * 120.0) * 0.25) * (0.3 + 0.7 * on) * (0.8 + 0.5 * uAudio.w);
    }
    // city blocks between roads
    vec2 g = floor(p * vec2(60.0, 60.0));
    col += vec3(1.0, 0.75, 0.4) * step(0.97, h21(g)) * 0.15;
    return col;
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, org = uCtl.z;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    vec3 col;
    if (scene < 1.5) {
        bool synth = scene > 0.5;
        col = highway(p, t, org, synth) + lamps(p, t, synth);
    } else {
        col = interchange(p, t, org);
    }
    col *= 1.0 + 0.4 * uAudio.x;
    col *= 0.92 + 0.2 * uAudio.z;
    col = hueShift(col, uCtl.w * 6.28318);
    col *= uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
