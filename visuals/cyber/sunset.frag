// Sunset: translated from the TouchDesigner rig (cy_sunset.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Cyber / Sunset: synthwave sun over a neon perspective grid, low-poly wireframe mountains on both sides.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// At rest a still postcard. LOW drives the grid towards the sun and rolls the sun's stripes, MID raises the
// mountains, densifies the grid and thickens the horizon haze, the bass pulses grid and sun glow.
// Scenes: 0 sunset, 1 midnight (stars, violet sun, cyan grid), 2 outrun road.

vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
float h11(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h11(i), h11(i + 1.0), f); }
float ridge(float x, float rough) {
    float h = 0.0, a = 0.55, f = 1.3;
    for (int i = 0; i < 5; i++) { float n = 1.0 - abs(noise1(x * f) * 2.0 - 1.0); h += a * n * n; f *= 2.1; a *= 0.32 + 0.3 * rough; }
    return h;
}
float aline(float d, float w) { float fw = fwidth(d) + 1e-5; return 1.0 - smoothstep(w, w + fw * 1.5, abs(d)); }

const vec3 MAG = vec3(1.0, 0.1, 0.65);
const vec3 CYA = vec3(0.05, 0.85, 1.0);
const vec3 ORA = vec3(1.0, 0.48, 0.08);
const vec3 PUR = vec3(0.2, 0.03, 0.35);

void main() {
    float scene = mod(uExtra.x, 3.0);
    bool night = scene > 0.5 && scene < 1.5, road = scene > 1.5;
    float t = uTime.x, org = uCtl.z;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    float hz = -0.07;
    float sy = p.y - hz;

    // sky
    vec3 skyHz = night ? PUR * 1.3 : mix(MAG, ORA, 0.3) * 0.6;
    vec3 col = mix(skyHz, vec3(0.015, 0.0, 0.05), smoothstep(0.0, 0.42, sy));
    if (night || road) {
        vec2 sp = floor(p * 230.0);
        float s = h21(sp);
        col += vec3(0.8, 0.85, 1.0) * step(0.9965, s) * smoothstep(0.03, 0.3, sy) * (0.55 + 0.45 * sin(t * 4.0 + s * 60.0));
    }

    // sun with stripes on its lower half
    vec2 sc = vec2(0.0, hz + (night ? 0.12 : 0.17));
    float sr = 0.26 + 0.015 * uAudio.x;
    float d = length(p - sc);
    float sv = clamp((p.y - (sc.y - sr)) / (2.0 * sr), 0.0, 1.0);
    vec3 sunCol = night ? mix(MAG, vec3(0.55, 0.25, 1.0), sv) : mix(MAG, vec3(1.0, 0.86, 0.22), sv);
    float sp = (sc.y - p.y) / sr;
    float sw = clamp(sp, 0.0, 1.0) * 0.6;
    float sf = fract(sp * 6.0 + t * 0.5);
    float st = sp < 0.05 ? 1.0 : smoothstep(sw - 0.03, sw + 0.03, sf);
    float sunMask = (1.0 - smoothstep(sr - 0.003, sr + 0.003, d)) * st * step(0.0, sy);
    col = mix(col, sunCol * 1.15, sunMask);
    col += sunCol * 0.3 * exp(-max(d - sr, 0.0) * 7.0) * (0.6 + 0.6 * org + 0.6 * uAudio.x) * step(0.0, sy);

    // low-poly wireframe mountains (valley in the middle for the sun)
    float dx = 0.05;
    float xm = p.x * 1.4 + 11.0 + (road ? 4.0 : 0.0);
    float cx = floor(xm / dx), fr = fract(xm / dx);
    float x0 = (cx * dx - 11.0 - (road ? 4.0 : 0.0)) / 1.4, x1 = x0 + dx / 1.4;
    float mh = 0.05 + 0.26 * (0.35 + 0.65 * org);
    float h0 = ridge(cx * dx * 3.0, org) * smoothstep(0.12, 0.8, abs(x0));
    float h1 = ridge((cx + 1.0) * dx * 3.0, org) * smoothstep(0.12, 0.8, abs(x1));
    float top = hz + mh * mix(h0, h1, fr);
    vec3 mCol = night ? MAG : CYA;
    if (sy > 0.0 && p.y < top) {
        float v = sy / max(top - hz, 1e-4);
        float wire = 1.0 - smoothstep(0.0, fwidth(xm / dx) * 1.5, min(fr, 1.0 - fr));
        wire = max(wire, aline(fract(v * 3.0 + 0.5) - 0.5, 0.02));
        wire = max(wire, aline(fract(fr - v + 0.5) - 0.5, 0.025));
        col = mix(PUR * 0.18, mCol * (0.25 + 0.75 * v), wire * 0.8) + mCol * 0.05;
    }
    col += mCol * aline(p.y - top, 0.0012) * step(0.0, sy) * step(0.002, top - hz) * (1.2 + uAudio.y);

    // perspective grid floor
    if (sy < 0.0) {
        float dy = -sy;
        float z = 0.1 / dy;
        float xw = p.x * z;
        float zz = z + t * 3.0;
        float dens = 1.6 + 1.6 * org;
        vec2 g = vec2(xw, zz) * dens;
        vec2 fw = fwidth(g) + 1e-5;
        vec2 gd = abs(fract(g - 0.5) - 0.5) / fw;
        float ln = 1.0 - min(min(gd.x, gd.y) / 1.2, 1.0);
        float glow = exp(-min(gd.x, gd.y) * 0.18) * 0.35;
        float fade = exp(-z * 0.12);
        vec3 gCol = night ? CYA : MAG;
        col = PUR * 0.12 * (1.0 - fade);
        if (road) {
            float onRoad = 1.0 - smoothstep(0.3, 0.3 + fw.x / dens, abs(xw));
            ln *= 1.0 - onRoad;
            glow *= 1.0 - onRoad;
            col = mix(col, vec3(0.01, 0.0, 0.03), onRoad);
            float edge = 1.0 - smoothstep(0.006, 0.006 + 1.5 * fwidth(xw), abs(abs(xw) - 0.3));
            float dash = step(0.5, fract(zz * 0.6)) * (1.0 - smoothstep(0.008, 0.008 + 1.5 * fwidth(xw), abs(xw)));
            col += CYA * edge * (0.4 + 0.8 * fade) + vec3(1.0, 0.85, 0.4) * dash * fade;
        }
        col += gCol * (ln + glow) * (0.25 + 0.9 * fade) * (1.0 + 0.7 * uAudio.x + 0.5 * uAudio.w);
        col += mix(MAG, ORA, night ? 0.0 : 0.4) * 0.5 * exp(-dy * 28.0) * (0.4 + 0.9 * org);
        col += sunCol * 0.2 * exp(-abs(p.x) * 7.0) * exp(-dy * 7.0);
    }
    // horizon line
    col += mix(MAG, ORA, 0.5) * aline(sy, 0.0008) * 0.8;

    col *= 0.92 + 0.2 * uAudio.z;
    col = hueShift(col, uCtl.w * 6.28318);
    col *= uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
