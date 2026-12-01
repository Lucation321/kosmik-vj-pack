// Pipes: translated from the TouchDesigner rig (sv_pipes.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Saver / Pipes: pipes growing through a 3D lattice, an original take on the old screensaver archetype.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// Every pipe is a seeded random walk on a 9x9x9 lattice, intersected analytically (ray / capsule, ray / sphere).
// At rest the pipes are almost still (a new segment every few seconds); LOW grows them faster, MID adds pipes
// (3 -> 8). When the box is full it fades out and a new set starts. Bass swells the pipes, beats light the tips.
// Scenes: 0 glossy coloured pipes with ball joints, 1 neon glass tubes with a glow, 2 chrome pipes, orbiting camera.

#define MAXP 8
#define MAXL 52
const float B = 4.0;

float h11(float x) { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
vec3 pal(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }

float capsule(vec3 ro, vec3 rd, vec3 pa, vec3 pb, float r) {
    vec3 ba = pb - pa, oa = ro - pa;
    float baba = dot(ba, ba), bard = dot(ba, rd), baoa = dot(ba, oa), rdoa = dot(rd, oa), oaoa = dot(oa, oa);
    float a = baba - bard * bard, b = baba * rdoa - baoa * bard, c = baba * oaoa - baoa * baoa - r * r * baba;
    float h = b * b - a * c;
    if (h >= 0.0) {
        float t = (-b - sqrt(h)) / a;
        float y = baoa + t * bard;
        if (y > 0.0 && y < baba) return t;
        vec3 oc = (y <= 0.0) ? oa : ro - pb;
        b = dot(rd, oc); c = dot(oc, oc) - r * r; h = b * b - c;
        if (h > 0.0) return -b - sqrt(h);
    }
    return -1.0;
}
float sphere(vec3 ro, vec3 rd, vec3 c, float r) {
    vec3 oc = ro - c;
    float b = dot(oc, rd), h = b * b - dot(oc, oc) + r * r;
    return h < 0.0 ? -1.0 : -b - sqrt(h);
}
// closest distance between the ray and a segment (for the neon glow)
float segRay(vec3 ro, vec3 rd, vec3 a, vec3 b) {
    vec3 ba = b - a, w = a - ro;
    float bb = dot(ba, ba), br = dot(ba, rd), d = dot(ba, w), e = dot(rd, w);
    float den = max(bb - br * br, 1e-4);
    float s = clamp((br * e - d) / den, 0.0, 1.0);
    vec3 q = a + ba * s;
    float t = max(dot(q - ro, rd), 0.0);
    return length(ro + rd * t - q);
}
vec3 axisDir(int a, float s) { return a == 0 ? vec3(s, 0.0, 0.0) : (a == 1 ? vec3(0.0, s, 0.0) : vec3(0.0, 0.0, s)); }

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, org = uCtl.z;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);

    // timeline: grow, hold, fade out, new seed
    const float GROW = 6.0;                                   // segments per phase unit
    float cyc = (float(MAXL) - 8.0) / GROW + 1.5;
    float lp = mod(t, cyc);
    float seed = mod(floor(t / cyc), 89.0);
    float grown = min(8.0 + lp * GROW, float(MAXL) - 0.001);
    float fade = smoothstep(0.0, 0.2, lp) * smoothstep(cyc, cyc - 0.5, lp);
    int gi = int(floor(grown));
    float gf = fract(grown);

    // camera
    float ang = 0.7 + seed * 0.9 + (scene > 1.5 ? t * 0.35 : t * 0.04);
    vec3 ro = vec3(sin(ang) * 12.5, 2.5 + 1.5 * sin(t * 0.05 + seed), cos(ang) * 12.5);
    vec3 ww = normalize(-ro), uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0))), vv = cross(uu, ww);
    vec3 rd = normalize(p.x * uu + p.y * vv + 1.55 * ww);

    float rad = 0.19 * (1.0 + 0.25 * uAudio.x);
    int np = int(3.0 + floor(org * 5.99));
    float tBest = 1e9, idBest = -1.0, tip = 0.0;
    vec3 nBest = vec3(0.0), glow = vec3(0.0);
    for (int k = 0; k < MAXP; k++) {
        if (k >= np) break;
        float fk = float(k) + seed * 13.0;
        vec3 pos = floor(vec3(h11(fk * 1.3), h11(fk * 2.7), h11(fk * 4.1)) * (2.0 * B + 0.999)) - B;
        int ax = int(h11(fk * 5.9) * 2.999);
        float sg = h11(fk * 7.3) < 0.5 ? -1.0 : 1.0;
        vec3 pc = scene < 0.5 ? pal(float(k) * 0.19 + seed * 0.37) : (scene < 1.5 ? pal(0.5 + float(k) * 0.13 + seed * 0.21) : vec3(1.0));
        for (int s = 0; s < MAXL; s++) {
            if (s > gi) break;
            float fs = float(s);
            bool turned = false;
            if (s > 0 && h11(fk * 31.7 + fs * 1.618) < 0.33) {
                ax = (ax + 1 + int(h11(fk * 17.1 + fs * 2.3) * 1.999)) % 3;
                sg = h11(fk * 23.9 + fs * 3.1) < 0.5 ? -1.0 : 1.0;
                turned = true;
            }
            vec3 d = axisDir(ax, sg);
            if (abs(dot(pos + d, d)) > B + 0.5) { d = -d; sg = -sg; }
            float len = (s == gi) ? gf : 1.0;
            vec3 nxt = pos + d * len;
            if (len > 0.02) {
                float th = capsule(ro, rd, pos, nxt, rad);
                if (th > 0.0 && th < tBest) {
                    vec3 hp = ro + rd * th, ba = nxt - pos;
                    float hh = clamp(dot(hp - pos, ba) / dot(ba, ba), 0.0, 1.0);
                    tBest = th; nBest = normalize(hp - pos - ba * hh); idBest = float(k);
                    tip = (s == gi) ? hh : 0.0;
                }
                if (scene > 0.5 && scene < 1.5) {
                    float dr = segRay(ro, rd, pos, nxt);
                    glow += pc * exp(-dr * 9.0) * 0.022;
                }
            }
            if (turned && scene < 0.5) {
                float th = sphere(ro, rd, pos, rad * 1.45);
                if (th > 0.0 && th < tBest) { tBest = th; nBest = normalize(ro + rd * th - pos); idBest = float(k); tip = 0.0; }
            }
            pos += d;
        }
    }

    vec3 col = vec3(0.0);
    float alpha = 0.0;
    vec3 L = normalize(vec3(0.6, 0.8, 0.45));
    if (idBest >= 0.0) {
        vec3 n = nBest;
        vec3 base = scene < 0.5 ? pal(idBest * 0.19 + seed * 0.37) : (scene < 1.5 ? pal(0.5 + idBest * 0.13 + seed * 0.21) : vec3(1.0));
        float dif = max(dot(n, L), 0.0);
        float spe = pow(max(dot(n, normalize(L - rd)), 0.0), 48.0);
        float fre = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
        if (scene < 0.5) {
            col = base * (0.16 + 0.95 * dif + 0.25 * max(dot(n, normalize(vec3(-0.7, 0.1, -0.3))), 0.0)) + vec3(spe * 0.9);
            alpha = 1.0;
        } else if (scene < 1.5) {
            col = base * (0.1 + 1.7 * fre) + base * spe * 0.6 + vec3(spe * 0.4);
            alpha = 0.3 + 0.7 * fre;
        } else {
            vec3 r = reflect(rd, n);
            vec3 env = mix(vec3(0.03, 0.03, 0.05), vec3(0.75, 0.82, 0.95), smoothstep(-0.05, 0.45, r.y));
            env = mix(env, vec3(0.35, 0.28, 0.22), smoothstep(0.0, -0.3, r.y));
            env += vec3(0.08);
            env += vec3(1.0) * pow(max(dot(r, L), 0.0), 60.0) + 0.35 * smoothstep(0.02, 0.0, abs(r.y));
            col = env * mix(vec3(1.0), pal(0.6 + seed * 0.1), 0.25);
            alpha = 1.0;
        }
        col += base * smoothstep(0.6, 1.0, tip) * (0.4 + 2.0 * uAudio.w);
        col *= exp(-max(tBest - 9.0, 0.0) * 0.07);
    }
    col += glow * (1.0 + 0.8 * uAudio.x);
    col *= 1.0 + 0.35 * uAudio.z;
    col = hueShift(col, uCtl.w * 6.28318);
    col = max(col, 0.0) * fade * uCtl.x;
    fragColor = (vec4(col, alpha * fade * uCtl.x));
}
