// Maze: translated from the TouchDesigner rig (sv_maze.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Saver / Maze: walking through a 3D maze, ray-cast like the very first 3D games (one ray per screen column).
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// Kosmik port: one pass. castColumn() casts the ray for this pixel's screen column through the cell grid and returns
// (distance, wall u, side, cell hash), which the TD rig wrote into a 1280x1 `cols` pass; main() draws from it.
// The maze grows around a seeded route of 40 nodes (corridors two cells apart), plus seeded side niches. The camera
// walks the route, stops and turns on the spot at corners; after the route it fades and a new maze begins.
// At rest it hardly moves (one corridor every half minute); LOW is the walking speed, MID opens more side niches.
// Bass breathes the light, beats flash the neon / stripes.
// Scenes: 0 brick walls, grey tiles, panel ceiling; 1 black maze with neon outlines and a floor grid;
// 2 pink-to-cyan striped walls, chequered floor, open night sky.

#define RN 40
const float PL = 0.9;          // half-width of the view plane (horizontal field of view)

float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
ivec2 dvec(int d) { return d == 0 ? ivec2(1, 0) : (d == 1 ? ivec2(0, 1) : (d == 2 ? ivec2(-1, 0) : ivec2(0, -1))); }

ivec2 N[RN];
int DIR[RN];

void makeRoute(float seed) {
    ivec2 pos = ivec2(0);
    int d = 0;
    for (int i = 0; i < RN; i++) {
        float r = h21(vec2(float(i) * 1.37, seed * 3.1 + 0.5));
        if (i > 0) d = r < 0.45 ? d : (r < 0.725 ? (d + 1) % 4 : (d + 3) % 4);
        N[i] = pos;
        DIR[i] = d;
        pos += 2 * dvec(d);
    }
}

bool isOpen(ivec2 c, float seed, float org) {
    for (int i = 0; i < RN - 1; i++) {
        if (c == N[i] || 2 * c == N[i] + N[i + 1]) return true;
    }
    int odd = (c.x & 1) + (c.y & 1);
    float h = h21(vec2(c) * 0.731 + seed * 7.7);
    if (odd == 2) return false;
    if (odd == 1) return h < 0.12 + 0.35 * org;
    return h < 0.55;
}

// camera position (cell units) and heading for the current phase; also the fade and the seed
void camera(float t, out vec2 P, out float ang, out float fade, out float seed) {
    float s = t * 0.9;
    const float C = float(RN - 6);
    float ls = mod(s, C);
    seed = mod(floor(s / C), 97.0);
    makeRoute(seed);
    int i = int(floor(ls));
    float f = fract(ls);
    int dPrev = i > 0 ? DIR[i - 1] : DIR[0];
    int dCur = DIR[i];
    float a0 = float(dPrev) * 1.5708, a1 = float(dCur) * 1.5708;
    float da = a1 - a0;
    da = da > 3.1416 ? da - 6.28318 : (da < -3.1416 ? da + 6.28318 : da);
    float turn = dPrev == dCur ? 0.0 : 0.35;
    float ft = turn > 0.0 ? smoothstep(0.0, turn, f) : 1.0;
    float fm = clamp((f - turn) / (1.0 - turn), 0.0, 1.0);
    ang = a0 + da * ft;
    P = vec2(N[i]) + 0.5 + vec2(N[i + 1] - N[i]) * fm;
    fade = smoothstep(0.0, 0.3, ls) * smoothstep(C, C - 0.4, ls);
}

vec4 castColumn(float s) {
    vec2 P; float ang, fade, seed;
    camera(uTime.x, P, ang, fade, seed);
    float org = uCtl.z;
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 plane = vec2(dir.y, -dir.x) * PL;
    float camX = s * 2.0 - 1.0;
    vec2 rd = dir + plane * camX;
    rd = vec2(abs(rd.x) < 1e-5 ? 1e-5 : rd.x, abs(rd.y) < 1e-5 ? 1e-5 : rd.y);
    ivec2 m = ivec2(floor(P));
    vec2 dd = abs(1.0 / rd);
    ivec2 st = ivec2(rd.x < 0.0 ? -1 : 1, rd.y < 0.0 ? -1 : 1);
    vec2 sd = vec2(rd.x < 0.0 ? (P.x - float(m.x)) * dd.x : (float(m.x) + 1.0 - P.x) * dd.x,
                   rd.y < 0.0 ? (P.y - float(m.y)) * dd.y : (float(m.y) + 1.0 - P.y) * dd.y);
    int side = 0;
    bool hit = false;
    for (int k = 0; k < 40; k++) {
        if (sd.x < sd.y) { sd.x += dd.x; m.x += st.x; side = 0; }
        else { sd.y += dd.y; m.y += st.y; side = 1; }
        if (!isOpen(m, seed, org)) { hit = true; break; }
    }
    float perp = hit ? (side == 0 ? sd.x - dd.x : sd.y - dd.y) : 60.0;
    float wx = side == 0 ? P.y + perp * rd.y : P.x + perp * rd.x;
    return vec4(perp, fract(wx), float(side), h21(vec2(m) * 1.31 + seed));
}

vec3 bricks(vec2 uv, float hsh) {
    float rows = 6.0;
    float r = floor(uv.y * rows);
    float x = uv.x * 2.0 + mod(r, 2.0) * 0.5;
    vec2 b = vec2(fract(x), fract(uv.y * rows));
    float id = h21(vec2(floor(x), r) + hsh * 13.0);
    float mortar = smoothstep(0.0, 0.04, b.x) * smoothstep(1.0, 0.96, b.x) * smoothstep(0.0, 0.07, b.y) * smoothstep(1.0, 0.93, b.y);
    vec3 brick = mix(vec3(0.45, 0.16, 0.1), vec3(0.62, 0.28, 0.16), id) * (0.85 + 0.15 * h21(floor(uv * 40.0)));
    return mix(vec3(0.5, 0.48, 0.44), brick, mortar);
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x;
    vec2 P; float ang, fade, seed;
    camera(t, P, ang, fade, seed);
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 plane = vec2(dir.y, -dir.x) * PL;
    float camX = vUV.s * 2.0 - 1.0;
    vec2 rd = dir + plane * camX;
    vec4 cd = castColumn((floor(vUV.s * 1280.0) + 0.5) / 1280.0);   // 1280 columns like the TD rig
    float perp = cd.x, u = cd.y, side = cd.z, hsh = cd.w;
    float tv = PL / uTime.y;                                  // half vertical tangent
    float y = (vUV.t - 0.5) * 2.0 * tv;
    float light = 1.0 + 0.25 * uAudio.x;
    float beat = uAudio.w;
    vec3 col;
    float dist;
    if (abs(y) * perp < 0.5) {
        // wall
        float v = 0.5 + y * perp;
        dist = perp;
        vec2 wuv = vec2(u, v);
        if (scene < 0.5) {
            col = bricks(wuv, hsh) * (side > 0.5 ? 0.72 : 1.0);
        } else if (scene < 1.5) {
            float fw = max(fwidth(v), 0.002);
            float fu = 0.5 * fw * perp / max(PL, 0.1) + 0.004;
            float e = max(smoothstep(3.0 * fw, 0.0, min(v, 1.0 - v)), smoothstep(2.5 * fu, 0.0, min(u, 1.0 - u)) * 0.8);
            vec2 gg = abs(fract(wuv * 4.0) - 0.5);
            float grid = max(smoothstep(0.5 - 6.0 * fu, 0.5, gg.x), smoothstep(0.5 - 6.0 * fw, 0.5, gg.y));
            vec3 nc = mix(vec3(1.0, 0.15, 0.7), vec3(0.2, 0.9, 1.0), step(0.5, side));
            col = vec3(0.01, 0.0, 0.02) + nc * e * (1.0 + 1.5 * beat) + nc * grid * 0.18 + nc * 0.04 * (1.0 - v);
        } else {
            vec3 g = mix(vec3(1.0, 0.35, 0.65), vec3(0.25, 0.85, 1.0), v);
            float stripes = step(0.5, fract(v * 9.0 - t * 0.5 * step(0.5, beat)));
            col = g * mix(0.75, 1.0, stripes * smoothstep(0.75, 0.2, v)) * (side > 0.5 ? 0.8 : 1.0);
            col *= 1.0 + 0.5 * beat;
        }
    } else if (y < 0.0) {
        // floor
        float rowD = 0.5 / -y;
        dist = rowD;
        vec2 fp = P + rd * rowD;
        if (scene < 0.5) {
            vec2 g = fract(fp * 2.0);
            float tile = smoothstep(0.0, 0.04, g.x) * smoothstep(0.0, 0.04, g.y);
            col = mix(vec3(0.08), vec3(0.22, 0.23, 0.26) * (0.9 + 0.2 * h21(floor(fp * 2.0))), tile);
        } else if (scene < 1.5) {
            vec2 g = abs(fract(fp * 2.0) - 0.5);
            vec2 fw = fwidth(fp * 2.0);
            float l = max(smoothstep(0.5 - fw.x * 1.5, 0.5, g.x), smoothstep(0.5 - fw.y * 1.5, 0.5, g.y));
            col = vec3(0.2, 0.9, 1.0) * l * 0.7;
        } else {
            vec2 c = floor(fp * 2.0);
            col = vec3(mod(c.x + c.y, 2.0) < 1.0 ? 0.9 : 0.05);
        }
    } else {
        // ceiling / sky
        float rowD = 0.5 / y;
        dist = rowD;
        vec2 fp = P + rd * rowD;
        if (scene < 0.5) {
            vec2 g = fract(fp);
            float pnl = smoothstep(0.0, 0.03, g.x) * smoothstep(0.0, 0.03, g.y);
            col = mix(vec3(0.12), vec3(0.32, 0.31, 0.3), pnl);
            col += vec3(1.0, 0.9, 0.7) * smoothstep(0.2, 0.0, length(g - 0.5)) * 0.4 * light;
        } else if (scene < 1.5) {
            col = vec3(0.02, 0.0, 0.04);
        } else {
            float sy = clamp(y / tv, 0.0, 1.0);
            col = mix(vec3(0.45, 0.12, 0.45), vec3(0.03, 0.02, 0.12), sqrt(sy));
            vec2 sc = floor(vec2(atan(rd.y, rd.x) * 60.0 + ang * 60.0, sy * 80.0));
            col += vec3(1.0) * step(0.985, h21(sc)) * sy;
            dist = 2.0;
        }
    }
    float fogk = scene > 0.5 && scene < 1.5 ? 0.09 : 0.14;
    col *= exp(-dist * fogk) * light;
    col = hueShift(col, uCtl.w * 6.28318);
    col = max(col, 0.0) * fade * uCtl.x;
    fragColor = (vec4(col, uCtl.x));
}
