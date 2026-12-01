// Mercury: translated from the TouchDesigner rig (lq_mercury.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Liquid / Mercury: chrome metaballs. Droplets of liquid metal merge and split (smooth-min SDF) and mirror a studio HDRI.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, rate, 0, 0)
//   input 0 = studio HDRI (equirectangular)
// At rest the droplets hang still. LOW moves them (they meet, merge, tear apart), MID is the viscosity: how far the
// metal bridges between drops (separate beads -> one wobbling mass), bass swells the drops.
// Scenes: 0 beads on a mercury pool, 1 zero-g blobs, 2 drops falling into the pool.
#define ENV_TILT 0.75

float gScene, gT, gK, gSwell;

vec3 env(vec3 d, float lod) {
    float ct = cos(ENV_TILT), st = sin(ENV_TILT);
    d.yz = vec2(ct * d.y - st * d.z, st * d.y + ct * d.z);    // tilt the studio so reflections of "up" catch the lit walls
    vec2 uv = vec2(atan(d.z, d.x) / 6.28318 + 0.5, 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159);
    vec3 e = textureLod(sTD2DInputs[0], uv, lod).rgb;   // HDRI stored as x / (1 + x) (tools/make_hdri_png.py)
    return e / max(1.0 - e, vec3(0.004));
}
vec3 tint(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
vec3 irid(float x) { return 0.5 + 0.5 * cos(6.28318 * (x * vec3(1.0, 1.18, 1.37) + vec3(0.0, 0.12, 0.25))); }
float h11(float n) { return fract(sin(n * 127.1) * 43758.5453); }

float smin(float a, float b, float k) {
    float h = max(k - abs(a - b), 0.0) / k;
    return min(a, b) - h * h * k * 0.25;
}

vec4 ball(int i) {
    float fi = float(i), t = gT;
    float r = (0.16 + 0.12 * h11(fi + 3.0)) * gSwell;
    if (gScene < 0.5) {
        vec2 c = vec2(sin(t * (0.23 + 0.03 * fi) + fi * 1.9) * 1.3, cos(t * (0.19 + 0.02 * fi) + fi * 2.7) * 0.8 + 0.6);
        return vec4(c.x, r * 0.75, c.y, r);
    } else if (gScene < 1.5) {
        vec3 c = vec3(sin(t * (0.27 + 0.04 * fi) + fi * 2.3), sin(t * (0.21 + 0.03 * fi) + fi * 1.1) * 0.6, cos(t * (0.17 + 0.05 * fi) + fi * 0.7) * 0.7);
        return vec4(c, r * 1.25);
    }
    float ph = fract(t * 0.18 + h11(fi) );                       // falling drops
    vec2 c = vec2((h11(fi + 7.0) - 0.5) * 2.2, (h11(fi + 9.0) - 0.5) * 1.2 + 0.6);
    return vec4(c.x, 1.9 - ph * ph * 2.3, c.y, r * 0.8);
}

float map(vec3 p) {
    float d = 1e3;
    for (int i = 0; i < 7; i++) {
        vec4 b = ball(i);
        d = smin(d, length(p - b.xyz) - b.w, gK);
    }
    if (gScene < 0.5 || gScene > 1.5) d = smin(d, p.y + 0.02 * sin(p.x * 3.0 + gT * 0.3) * sin(p.z * 2.0), gK * 0.8);
    return d;
}

void main() {
    gScene = mod(uExtra.x, 3.0);
    gT = uTime.x;
    float org = uCtl.z, hue = uCtl.w;
    gK = 0.05 + 0.55 * org * org + 0.15 * org;
    gSwell = 1.0 + 0.35 * uAudio.x + 0.12 * uAudio.w;
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);

    vec3 ro = gScene > 0.5 && gScene < 1.5 ? vec3(0.0, 0.3, -3.0) : vec3(0.0, 1.1, -2.4);
    vec3 ta = gScene > 0.5 && gScene < 1.5 ? vec3(0.0) : vec3(0.0, 0.15, 0.6);
    vec3 fw = normalize(ta - ro), rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw)), up = cross(fw, rt);
    vec3 rd = normalize(uv.x * rt + uv.y * up + 1.6 * fw);

    float d = 0.0;
    bool hit = false;
    vec3 p;
    for (int i = 0; i < 80; i++) {
        p = ro + rd * d;
        float h = map(p);
        if (h < 0.001) { hit = true; break; }
        d += h * 0.9;
        if (d > 9.0) break;
    }
    vec3 col = vec3(0.0);
    if (hit) {
        vec2 e = vec2(0.0015, 0.0);
        vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx)));
        vec3 r = reflect(rd, n);
        float c = clamp(dot(n, -rd), 0.0, 1.0);
        float fres = 0.75 + 0.25 * pow(1.0 - c, 5.0);                  // metal: high reflectance everywhere
        col = env(r, 0.5) * fres * vec3(0.96, 0.97, 1.0);
        // cheap contact darkening where the metal folds into itself
        float occ = clamp(map(p + n * 0.12) / 0.12, 0.0, 1.0);
        col *= 0.35 + 0.65 * occ;
        col += irid(c * 1.5 + gT * 0.04) * pow(1.0 - c, 3.0) * (0.05 + 0.4 * hue);
        col *= exp(-0.14 * max(d - 2.0, 0.0));
    }
    col = col / (1.0 + col * 0.5);
    float ta2 = clamp(hue * 4.0, 0.0, 1.0);
    col = mix(col, col * tint(hue) * 1.7, ta2 * 0.8);
    col *= (0.92 + 0.25 * uAudio.z) * uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
