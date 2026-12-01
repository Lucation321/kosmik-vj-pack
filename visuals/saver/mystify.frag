// Mystify: translated from the TouchDesigner rig (sv_mystify.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Saver / Mystify: bouncing shapes that leave long colour trails, an original take on the old archetype.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// Every corner bounces off the screen edges on its own (triangle waves, so it is exact at any phase). The trail is
// the same shape drawn at earlier moments, fading and shifting colour along the way. At rest the shapes barely
// creep; LOW is the bounce speed, MID the trail length (6 -> 40 copies). Bass thickens the lines, beats flash
// the newest copy, highs sparkle.
// Scenes: 0 two quadrilaterals, 1 two bezier ribbons, 2 one line mirrored four ways (a kaleidoscope of lines).

float h11(float x) { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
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
float tri(float x) { return abs(fract(x * 0.5) * 2.0 - 1.0) * 2.0 - 1.0; }   // -1..1, period 2

// corner i of shape s at phase t, inside the screen box
vec2 corner(float s, float i, float t, vec2 box) {
    float id = s * 7.0 + i;
    vec2 v = vec2(0.35 + 0.35 * h11(id * 1.1), 0.45 + 0.4 * h11(id * 2.3)) * (h11(id * 3.7) < 0.5 ? 1.0 : 0.8);
    vec2 o = vec2(h11(id * 4.9), h11(id * 6.1)) * 2.0;
    return vec2(tri(t * v.x / box.x + o.x) * box.x, tri(t * v.y / box.y + o.y) * box.y);
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, org = uCtl.z;
    float asp = uTime.y;
    vec2 p = (i_uv - 0.5) * vec2(asp, 1.0);
    vec2 box = vec2(asp * 0.5 - 0.02, 0.48);
    float w = 0.0016 * (1.0 + 1.2 * uAudio.x);
    vec3 col = vec3(0.0);

    if (scene < 0.5) {
        int nc = int(6.0 + floor(org * 34.0));
        const float DT = 0.07;
        for (int s = 0; s < 2; s++) {
            float fs = float(s);
            for (int j = 0; j < 40; j++) {
                if (j >= nc) break;
                float fj = float(j);
                float tj = t - fj * DT;
                vec2 a = corner(fs, 0.0, tj, box), b = corner(fs, 1.0, tj, box);
                vec2 c = corner(fs, 2.0, tj, box), d = corner(fs, 3.0, tj, box);
                float dd = min(min(segD(p, a, b), segD(p, b, c)), min(segD(p, c, d), segD(p, d, a)));
                float fade = 1.0 - fj / float(nc);
                vec3 cc = pal(fs * 0.5 + tj * 0.05 + 0.1);
                float fl = j == 0 ? 1.0 + 1.5 * uAudio.w : 1.0;
                col = max(col, cc * smoothstep(w * 1.5, w * 0.3, dd) * fade * fade * fl);
            }
        }
    } else if (scene < 1.5) {
        int nc = int(4.0 + floor(org * 20.0));
        const float DT = 0.09;
        for (int s = 0; s < 2; s++) {
            float fs = float(s) + 3.0;
            for (int j = 0; j < 24; j++) {
                if (j >= nc) break;
                float fj = float(j);
                float tj = t - fj * DT;
                vec2 a = corner(fs, 0.0, tj, box), b = corner(fs, 1.0, tj, box);
                vec2 c = corner(fs, 2.0, tj, box), d = corner(fs, 3.0, tj, box);
                float dd = 1e9;
                vec2 prev = a;
                for (int k = 1; k <= 12; k++) {
                    float u = float(k) / 12.0, v = 1.0 - u;
                    vec2 q = v * v * v * a + 3.0 * v * v * u * b + 3.0 * v * u * u * c + u * u * u * d;
                    dd = min(dd, segD(p, prev, q));
                    prev = q;
                }
                float fade = 1.0 - fj / float(nc);
                vec3 cc = pal(fs * 0.31 + tj * 0.05 + fj * 0.012);
                float fl = j == 0 ? 1.0 + 1.5 * uAudio.w : 1.0;
                col = max(col, cc * smoothstep(w * 1.6, w * 0.3, dd) * fade * fl);
                col += cc * exp(-dd * 220.0) * 0.03 * fade;
            }
        }
    } else {
        int nc = int(10.0 + floor(org * 50.0));
        const float DT = 0.035;
        vec2 q = abs(p);
        for (int j = 0; j < 60; j++) {
            if (j >= nc) break;
            float fj = float(j);
            float tj = t - fj * DT;
            vec2 a = abs(corner(9.0, 0.0, tj, box)), b = abs(corner(9.0, 1.0, tj, box));
            float dd = segD(q, a, b);
            float fade = 1.0 - fj / float(nc);
            vec3 cc = pal(tj * 0.07 + fj * 0.01 + 0.6);
            float fl = j == 0 ? 1.0 + 1.5 * uAudio.w : 1.0;
            col = max(col, cc * smoothstep(w * 1.5, w * 0.3, dd) * fade * fl);
        }
    }
    col *= 1.0 + 0.4 * uAudio.z;
    col = hueShift(col, uCtl.w * 6.28318);
    col = max(col, 0.0) * uCtl.x;
    fragColor = (vec4(col, 0.0));
}
