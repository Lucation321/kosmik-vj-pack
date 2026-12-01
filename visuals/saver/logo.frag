// Logo: translated from the TouchDesigner rig (sv_logo.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Saver / Logo: the constellation logo as a screensaver: a bouncing logo and the logo built from 3D voxels.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// Input 0 = the logo (assets/constellation/logo_white.png: white die-cut sticker with navy lines), mipmapped.
// Scene 0: the logo bounces off the screen edges and takes a new colour at every wall hit (triangle waves, so the
//   hit count is exact at any phase). MID adds logos (1 -> 4) and, past the middle, ghost trails. Bass pulses the size.
// Scene 1: the logo as a 64 x 64 voxel relief (raymarched; the lines stand out) in 80s chrome, turning slowly.
// Scene 2: the same voxels in rainbow colours, every column bobbing on a wave, the logo tumbling.
// At rest everything is almost still; LOW is the motion. Beats flash the logo / the chrome highlights.

float h11(float x) { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
vec3 pal(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
float tri(float x) { return abs(fract(x * 0.5) * 2.0 - 1.0) * 2.0 - 1.0; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// ---------- scene 0: bouncing logo ----------
vec4 logoAt(vec2 p, vec2 pos, float S, vec3 tint) {
    vec2 luv = (p - pos) / (2.0 * S) + 0.5;
    if (any(lessThan(luv, vec2(0.0))) || any(greaterThan(luv, vec2(1.0)))) return vec4(0.0);
    vec4 tx = texture(sTD2DInputs[0], luv);
    float sat = max(tx.r, max(tx.g, tx.b)) - min(tx.r, min(tx.g, tx.b));
    float lum = dot(tx.rgb, vec3(0.3333));
    vec3 c = mix(tint * lum, tx.rgb * 0.9, smoothstep(0.15, 0.45, sat));
    return vec4(c * tx.a, tx.a);
}

vec4 bouncing(vec2 p, float t, float org, float asp) {
    vec4 col = vec4(0.0);
    int n = int(clamp(1.0 + floor(max(org - 0.25, 0.0) * 6.0), 1.0, 4.0));
    int ghosts = int(clamp(floor((org - 0.55) * 30.0), 0.0, 12.0));
    float S = 0.16 * (1.0 + 0.06 * uAudio.x);
    vec2 box = vec2(asp * 0.5 - S, 0.5 - S);
    for (int i = 0; i < 4; i++) {
        if (i >= n) break;
        float fi = float(i);
        vec2 v = vec2(0.36, 0.29) * (1.0 + 0.25 * vec2(h11(fi * 3.1), h11(fi * 4.7)));
        vec2 o = vec2(h11(fi * 5.3), h11(fi * 6.9)) * 2.0 + vec2(0.37, 0.61);
        for (int j = 12; j >= 0; j--) {
            if (j > ghosts) continue;
            float tj = t - float(j) * 0.045;
            vec2 u = tj * v / box + o;
            vec2 pos = vec2(tri(u.x), tri(u.y)) * box;
            float hits = floor(u.x) + floor(u.y);
            vec3 tint = pal(h11(hits * 1.7 + fi * 5.3));
            tint = mix(tint, vec3(1.0), 0.45 * uAudio.w * float(j == 0));
            vec4 l = logoAt(p, pos, S, tint);
            float f = j == 0 ? 1.0 : 0.5 * (1.0 - float(j) / float(ghosts + 1));
            col = vec4(mix(col.rgb, l.rgb * f, l.a * (j == 0 ? 1.0 : f)), max(col.a, l.a * f));
        }
    }
    return col;
}

// ---------- scenes 1-2: the logo built from voxels ----------
// The logo texture (input 0, mipmapped) read at mip level 3 = a 64 x 64 grid: a cell inside the sticker outline is
// a voxel, a cell on the ink lines is a longer voxel that stands out towards the camera (raised lines).
const int VG = 64;
// Kosmik port: the embedded logo is 1024 px (TD resized it to 512), so the 64 x 64 grid is mip level 4 here.
#define LOGO_MIP 4
const float VH = 32.0;                  // half the grid
const float DZ = 0.7;
float SCN, T;

int cellKind(int cx, int cy) {
    if (cx < 0 || cx >= VG || cy < 0 || cy >= VG) return 0;
    vec4 tx = texelFetch(sTD2DInputs[0], ivec2(cx, cy), LOGO_MIP);
    if (tx.a < 0.5) return 0;
    float lum = dot(tx.rgb, vec3(0.3333)) / max(tx.a, 1e-3);
    return lum < 0.62 ? 2 : 1;
}
float bob(int cx) { return SCN > 1.5 ? 1.6 * sin(T * 3.0 + float(cx) * 0.22) : 0.0; }
float sdRBox(vec3 q, vec3 b, float r) { vec3 d = abs(q) - b + r; return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0) - r; }

float textSDF(vec3 p) {
    // p in voxel units, logo centred at the origin
    p += vec3(VH, VH, 0.0);
    float bb = sdRBox(p - vec3(VH, VH, 0.0), vec3(VH + 1.0, VH + 3.0, DZ * 2.0 + 0.4), 0.0);
    if (bb > 1.0) return bb;
    float d = 1.0;
    int cx0 = int(floor(p.x));
    for (int dx = -1; dx <= 1; dx++) {
        int cx = cx0 + dx;
        float b = bob(cx);
        int cy0 = int(floor(p.y - b));
        for (int dy = -1; dy <= 1; dy++) {
            int cy = cy0 + dy;
            int k = cellKind(cx, cy);
            if (k == 0) continue;
            float zc = k == 2 ? -DZ : 0.0;
            float hz = k == 2 ? DZ * 1.9 : DZ;
            vec3 q = p - vec3(float(cx) + 0.5, float(cy) + 0.5 + b, zc);
            d = min(d, sdRBox(q, vec3(0.5, 0.5, hz), 0.08));
        }
    }
    return d;
}

mat3 textRot(float t) {
    float ay = SCN < 1.5 ? 1.05 * sin(t * 0.55 + 0.5) : 0.35 * sin(t * 0.7);
    float ax = SCN < 1.5 ? 0.22 * sin(t * 0.37) : 0.25 + 0.45 * sin(t * 0.45);
    float az = SCN < 1.5 ? 0.0 : 0.12 * sin(t * 0.3);
    mat3 ry = mat3(cos(ay), 0.0, -sin(ay), 0.0, 1.0, 0.0, sin(ay), 0.0, cos(ay));
    mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cos(ax), sin(ax), 0.0, -sin(ax), cos(ax));
    mat3 rz = mat3(cos(az), sin(az), 0.0, -sin(az), cos(az), 0.0, 0.0, 0.0, 1.0);
    return rz * rx * ry;
}

vec3 env(vec3 r) {
    vec3 sky = mix(vec3(1.0, 0.62, 0.35), vec3(0.45, 0.6, 1.0), smoothstep(0.0, 0.35, r.y));
    sky = mix(sky, vec3(0.95, 0.97, 1.0), smoothstep(0.45, 0.9, r.y));
    vec3 gnd = mix(vec3(0.35, 0.2, 0.12), vec3(0.04, 0.03, 0.06), smoothstep(0.0, -0.3, r.y));
    vec3 c = r.y > 0.0 ? sky : gnd;
    return c + vec3(1.0, 0.92, 0.85) * smoothstep(0.035, 0.0, abs(r.y));
}

vec4 voxelText(vec2 p, float t) {
    mat3 R = textRot(t);
    mat3 Ri = transpose(R);
    float sc = 1.0 + 0.05 * uAudio.x;
    vec3 ro = vec3(0.0, 0.0, -96.0);
    vec3 rd = normalize(vec3(p, 1.6));
    // bounding sphere
    float b = dot(ro, rd), c = dot(ro, ro) - 47.0 * 47.0 * sc * sc;
    float h = b * b - c;
    if (h < 0.0) return vec4(0.0);
    float tt = max(-b - sqrt(h), 0.0), tmax = -b + sqrt(h);
    bool hit = false;
    vec3 pos;
    for (int i = 0; i < 140; i++) {
        pos = ro + rd * tt;
        float d = textSDF(Ri * pos / sc) * sc;
        if (d < 0.004 * tt * 0.05 + 0.002) { hit = true; break; }
        tt += d * 0.9;
        if (tt > tmax) break;
    }
    if (!hit) return vec4(0.0);
    const vec2 e = vec2(0.01, -0.01);
    vec3 n = normalize(e.xyy * textSDF(Ri * (pos + e.xyy) / sc) + e.yyx * textSDF(Ri * (pos + e.yyx) / sc) +
                       e.yxy * textSDF(Ri * (pos + e.yxy) / sc) + e.xxx * textSDF(Ri * (pos + e.xxx) / sc));
    vec3 L = normalize(vec3(-0.5, 0.7, -0.6));
    vec3 r = reflect(rd, n);
    float spe = pow(max(dot(r, L), 0.0), 40.0) * (1.0 + 2.0 * uAudio.w);
    float fre = pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
    vec3 col;
    if (SCN < 1.5) {
        col = env(vec3(r.x, r.y + 0.08, r.z)) * vec3(0.95, 0.97, 1.0) + vec3(spe);
        col *= 0.85 + 0.15 * fre;
    } else {
        vec3 tp = Ri * pos / sc + vec3(VH, VH, 0.0);
        vec3 base = pal(floor(tp.x) / float(VG) * 1.2 + t * 0.08);
        float dif = max(dot(n, L), 0.0);
        col = base * (0.18 + 0.82 * dif) + env(r) * 0.18 + vec3(spe);
    }
    return vec4(col, 1.0);
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    SCN = scene; T = uTime.x;
    float t = uTime.x, org = uCtl.z;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    vec4 col = scene < 0.5 ? bouncing(p, t, org, uTime.y) : voxelText(p, t);
    col.rgb *= 1.0 + 0.3 * uAudio.z;
    col.rgb = hueShift(col.rgb, uCtl.w * 6.28318);
    col.rgb = max(col.rgb, 0.0) * uCtl.x;
    fragColor = (vec4(col.rgb, col.a * uCtl.x));
}
