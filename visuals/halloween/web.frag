// Web: translated from the TouchDesigner rig (hw_web.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Halloween / Web: moonlit spider webs with dew drops, and spiders; transparent background.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 1, 1)
// A web in polar coordinates: N spokes (distance r * |sin(angle to the nearest spoke)|) and a spiral capture thread
// whose rings run as straight chords between neighbouring spokes (radius scaled by cos(angle off the sector centre) /
// cos(half a sector)). Dew drops sit on the chords at hashed spots and sparkle with the highs. A spider = two
// ellipses + eight two-segment legs that step in turn.
// At rest the web hangs still and the spider waits; LOW is the wind, the spider's legs and the flight. MID is the
// amount: denser webs, more layers, more spiders. Beats drop the spider down its thread and flash the dew.
// Scenes: 0 a web in the corner with a spider on its thread, 1 flying through layer after layer of webs,
// 2 spiders crawling over the screen.

float h11(float x) { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 h22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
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

const float TAU = 6.28318;
float T, BEAT;

// x = thread, y = dew; q = local coords, R = radius, N = spokes, sp = ring spacing, px = pixel size in local units
vec2 web(vec2 q, float R, float N, float sp, float seed, float px) {
    float r = length(q);
    if (r > R * 1.02) return vec2(0.0);
    float an = atan(q.y, q.x) + 3.14159;
    float sec = TAU / N;
    float k = floor(an / sec + 0.5);
    float spoke = r * abs(sin(an - k * sec));
    float j = floor(an / sec);
    float dc = an - (j + 0.5) * sec;
    float reff = r * cos(dc) / cos(sec * 0.5);
    float r0 = R * 0.08;
    float u = (reff - r0) / sp - an / TAU + 0.12 * sin(j * 1.7 + seed);
    float ring = abs(fract(u + 0.5) - 0.5) * sp;
    float w = px * 0.9;
    float edge = smoothstep(R * 1.02, R * 0.92, r);
    float th = max(smoothstep(w * 2.0, w * 0.5, spoke) * 0.8, smoothstep(w * 2.0, w * 0.5, ring) * step(r0, reff)) * edge;
    th = max(th, smoothstep(r0 * 0.6, 0.0, abs(r - r0 * 0.5)) * 0.25);       // hub
    // dew drops on the chords
    float along = an * reff * 55.0 / R;
    float cell = floor(along);
    float has = step(0.9, h21(vec2(floor(u + 0.5) + seed, cell)));
    float dd = length(vec2((fract(along) - 0.5) * R / 55.0, ring));
    float dew = has * smoothstep(px * 4.5, px * 1.5, dd) * step(r0, reff) * edge;
    return vec2(th, dew);
}

// spider, local coords (body ~0.5 long); x = fill, y = rim light, z = eye glow
vec3 spider(vec2 p, float t, float px) {
    float ab = length((p - vec2(0.0, -0.17)) / vec2(0.2, 0.26)) - 1.0;
    float ce = length(p - vec2(0.0, 0.14)) - 0.12;
    float d = min(ab * 0.2, ce);
    for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float step_ = sin(t * 9.0 + fi * 1.6) * 0.06;
        vec2 hip = vec2(0.07, 0.17 - fi * 0.06);
        vec2 knee = vec2(0.4, 0.38 - fi * 0.2 + step_);
        vec2 foot = vec2(0.62, 0.05 - fi * 0.24 + step_ * 0.5);
        vec2 m = vec2(abs(p.x), p.y);
        d = min(d, sdSeg(m, hip, knee) - 0.022);
        d = min(d, sdSeg(m, knee, foot) - 0.016);
    }
    float fill = smoothstep(px, -px, d);
    float rim = smoothstep(0.0, -0.05, d) * smoothstep(-0.1, -0.02, d) * clamp(dot(normalize(p + 1e-4), vec2(-0.6, 0.8)), 0.0, 1.0);
    float eyes = smoothstep(0.03, 0.01, length(vec2(abs(p.x) - 0.04, p.y - 0.2)));
    return vec3(fill, rim, eyes);
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    T = uTime.x;
    BEAT = clamp(uAudio.w, 0.0, 1.0);
    float org = uCtl.z;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    float px = 1.0 / 720.0;
    vec3 silk = vec3(0.78, 0.82, 0.95);
    vec3 col = vec3(0.0);
    float alpha = 0.0;
    float sparkle = 0.6 + 0.8 * uAudio.z + 1.2 * BEAT;

    if (scene < 0.5) {
        // corner web, swaying in the wind; a spider hangs on its own thread from the top
        vec2 c = vec2(-0.5, 0.22);
        vec2 q = p - c;
        q += vec2(0.012, 0.006) * sin(T * 2.0 + length(q) * 4.0) * length(q);
        q = rot(0.2) * q;
        float N = 12.0 + floor(10.0 * org);
        vec2 w = web(q, 0.75, N, 0.045 - 0.018 * org, 1.0, px);
        // anchor threads to the screen edges
        float an1 = smoothstep(px * 2.0, px * 0.5, sdSeg(p, c + rot(-0.2) * vec2(0.75, 0.0) * vec2(1.0, 1.0), vec2(0.9, 0.5)));
        float an2 = smoothstep(px * 2.0, px * 0.5, sdSeg(p, c + vec2(0.0, -0.73), vec2(-0.3, -0.5)));
        col += silk * (w.x * 0.75 + max(an1, an2) * 0.5) + vec3(1.0) * w.y * sparkle;
        col += vec3(0.25, 0.28, 0.45) * exp(-length(q) * 3.0) * 0.12;
        // spider on its thread
        float sx = 0.32 + 0.03 * sin(T * 0.7);
        float sy = 0.12 + 0.06 * sin(T * 0.9) - 0.1 * BEAT;
        float thread = smoothstep(px * 1.6, px * 0.4, abs(p.x - sx)) * step(sy, p.y);
        col += silk * thread * 0.55;
        vec3 s = spider((p - vec2(sx, sy - 0.09)) / 0.19 * vec2(1.0, -1.0), T, px / 0.19);
        col = mix(col, vec3(0.2, 0.16, 0.26) + vec3(0.6, 0.65, 1.0) * s.y * 1.3, s.x);
        col += vec3(1.0, 0.1, 0.05) * s.z * (0.6 + BEAT);
        alpha = max(max(col.r, max(col.g, col.b)), s.x);
    } else if (scene < 1.5) {
        // flying through layers of webs
        float n = 3.0 + floor(4.0 * org);
        for (int i = 0; i < 7; i++) {
            float fi = float(i);
            if (fi >= n) break;
            float zf = fract(fi / n + T * 0.18);
            float cyc = floor(fi / n + T * 0.18);
            float s = 0.25 / (1.0 - zf * 0.92);
            float seed = fi * 7.0 + cyc * 13.0;
            vec2 c = (h22(vec2(seed, 1.0)) - 0.5) * vec2(0.5, 0.3);
            vec2 q = rot(h11(seed) * 6.28) * (p - c * (1.0 - zf)) / s;
            vec2 w = web(q, 1.0, 14.0 + floor(h11(seed + 2.0) * 8.0), 0.07, seed, px / s * 1.4);
            float fade = smoothstep(0.0, 0.25, zf) * smoothstep(1.0, 0.75, zf);
            col += (silk * w.x * 0.7 + vec3(1.0) * w.y * sparkle) * fade;
        }
        alpha = max(col.r, max(col.g, col.b));
    } else {
        // spiders crawling over the screen on a faint web
        vec2 w = web(p - vec2(0.05, 0.02), 0.62, 18.0, 0.05, 3.0, px);
        col += silk * w.x * 0.25 + vec3(1.0) * w.y * sparkle * 0.4;
        alpha = max(col.r, max(col.g, col.b));
        float n = 3.0 + floor(9.0 * org);
        for (int i = 0; i < 12; i++) {
            float fi = float(i);
            if (fi >= n) break;
            vec2 hh = h22(vec2(fi, 5.0));
            float ang = hh.x * 6.28318;
            vec2 dir = vec2(cos(ang), sin(ang));
            float trip = T * (0.05 + 0.05 * hh.y) + hh.y * 10.0;
            vec2 pos = (fract(hh + dir * trip * vec2(0.6, 1.0) + 0.5) - 0.5) * vec2(uTime.y + 0.3, 1.3);
            float sz = 0.08 + 0.06 * h11(fi * 3.3);
            vec2 q = rot(ang - 1.5708) * (p - pos) / sz;
            q.y = -q.y;
            vec3 s = spider(q, T * 3.0 + fi, px / sz);
            col = mix(col, vec3(0.2, 0.16, 0.26) + vec3(0.6, 0.65, 1.0) * s.y * 1.3, s.x);
            col += vec3(1.0, 0.1, 0.05) * s.z * (0.5 + BEAT);
            alpha = max(alpha, s.x);
        }
    }

    col = hueShift(col, uCtl.w * 6.28318) * uCtl.x;
    fragColor = (vec4(max(col, 0.0), clamp(alpha, 0.0, 1.0) * uCtl.x));
}
