// Ferro: translated from the TouchDesigner rig (lq_ferro.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Liquid / Ferro: raymarched ferrofluid. Glossy black fluid over hidden magnets; where the field passes the
// critical strength (Rosensweig instability) the surface breaks into a hexagonal lattice of spikes.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, rate, 0, 0)
//   input 0 = studio HDRI (equirectangular) for the reflections
// At rest the magnets barely move and a few low spikes stand still. LOW moves the magnets under the fluid, MID is the
// field strength (spike height + how far the spike field spreads), bass pulls the magnets (spikes jump).
// Scenes: 0 pool at grazing angle, 1 ferrofluid drop on a magnet (spiky hedgehog), 2 overhead pool with 4 magnets.
#define ENV_TILT 0.90

float gScene, gT, gField;
vec2 gMag[4];

vec3 env(vec3 d, float lod) {
    float ct = cos(ENV_TILT), st = sin(ENV_TILT);
    d.yz = vec2(ct * d.y - st * d.z, st * d.y + ct * d.z);    // tilt the studio so reflections of "up" catch the lit walls
    vec2 uv = vec2(atan(d.z, d.x) / 6.28318 + 0.5, 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159);
    vec3 e = textureLod(sTD2DInputs[0], uv, lod).rgb;   // HDRI stored as x / (1 + x) (tools/make_hdri_png.py)
    return e / max(1.0 - e, vec3(0.004));
}
vec3 tint(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
vec3 irid(float x) { return 0.5 + 0.5 * cos(6.28318 * (x * vec3(1.0, 1.18, 1.37) + vec3(0.0, 0.12, 0.25))); }

// distance to the nearest point of a triangular (hexagonal) lattice with spacing 1
float hexPt(vec2 p) {
    const vec2 s = vec2(1.0, 1.7320508);
    vec2 a = mod(p, s) - s * 0.5;
    vec2 b = mod(p - s * 0.5, s) - s * 0.5;
    return min(length(a), length(b));
}

float field(vec2 xz) {
    float f = 0.0;
    int n = gScene > 1.5 ? 4 : 3;
    for (int i = 0; i < 4; i++) {
        if (i >= n) break;
        vec2 d = xz - gMag[i];
        f += 0.207 / pow(dot(d, d) + 0.35, 1.5);   // 1.0 right above a magnet
    }
    return f;
}

float height(vec2 xz) {
    float f = field(xz) * gField;
    float L = gScene > 1.5 ? 0.17 : 0.2;                          // lattice spacing
    float spikes = smoothstep(0.55, 1.4, f);                      // only above the critical field
    float s = max(0.0, 1.0 - hexPt(xz / L) / 0.55);
    return 0.13 * min(f, 1.6) + spikes * (0.06 + 0.32 * spikes) * s * s * (3.0 - 2.0 * s) * s;
}

// ferrofluid drop: squashed sphere with spikes on a cube-projected grid
float sdDrop(vec3 p) {
    float a = gT * 0.12;
    p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
    vec3 q = p * vec3(1.0, 1.35, 1.0);
    float r = length(q);
    vec3 d = q / r;
    vec3 ad = abs(d);
    vec2 uv = ad.x > ad.y && ad.x > ad.z ? d.yz / ad.x : (ad.y > ad.z ? d.xz / ad.y : d.xy / ad.z);
    float N = 3.5;
    vec2 g = fract(uv * N + 0.5) - 0.5;
    float s = max(0.0, 1.0 - length(g) / 0.5);
    float up = 0.55 + 0.45 * smoothstep(-0.6, 0.9, d.y);       // taller towards the magnet's pole
    float spike = smoothstep(0.35, 1.2, gField * up) * 0.75 * pow(s, 2.6);
    return (r - 0.72 - spike) * 0.42;
}

void main() {
    gScene = mod(uExtra.x, 3.0);
    gT = uTime.x;
    float org = uCtl.z, hue = uCtl.w;
    gField = (0.55 + 1.35 * org) * (1.0 + 0.9 * uAudio.x + 0.35 * uAudio.w);
    for (int i = 0; i < 4; i++) {
        float fi = float(i);
        gMag[i] = vec2(sin(gT * (0.21 + 0.05 * fi) + fi * 2.1) * 1.1, cos(gT * (0.17 + 0.04 * fi) + fi * 1.3) * 0.7 + 0.5);
    }
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);

    vec3 ro, ta;
    if (gScene < 0.5) { ro = vec3(0.0, 0.85, -2.2); ta = vec3(0.0, 0.05, 0.6); }
    else if (gScene < 1.5) { ro = vec3(0.0, 0.7, -2.6); ta = vec3(0.0, 0.05, 0.0); }
    else { ro = vec3(0.0, 2.6, -0.9); ta = vec3(0.0, 0.0, 0.45); }
    vec3 fw = normalize(ta - ro), rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw)), up = cross(fw, rt);
    vec3 rd = normalize(uv.x * rt + uv.y * up + 1.6 * fw);

    vec3 col = vec3(0.0);
    float d = 0.0;
    bool hit = false;
    vec3 p, n;
    if (gScene > 0.5 && gScene < 1.5) {
        for (int i = 0; i < 90; i++) {
            p = ro + rd * d;
            float h = sdDrop(p);
            if (h < 0.0008) { hit = true; break; }
            d += h;
            if (d > 6.0) break;
        }
        if (hit) {
            vec2 e = vec2(0.0015, 0.0);
            n = normalize(vec3(sdDrop(p + e.xyy) - sdDrop(p - e.xyy), sdDrop(p + e.yxy) - sdDrop(p - e.yxy), sdDrop(p + e.yyx) - sdDrop(p - e.yyx)));
        }
    } else {
        // heightfield march: under-step, then refine
        float prev = 0.0;
        for (int i = 0; i < 110; i++) {
            p = ro + rd * d;
            float h = p.y - height(p.xz);
            if (h < 0.002 * d) { hit = true; break; }
            prev = d;
            d += max(0.004, h * 0.32);
            if (d > 9.0) break;
        }
        if (hit) {
            float a = prev, b = d;
            for (int i = 0; i < 5; i++) {
                float m = 0.5 * (a + b);
                vec3 q = ro + rd * m;
                if (q.y - height(q.xz) < 0.0) b = m; else a = m;
            }
            d = b; p = ro + rd * d;
            vec2 e = vec2(0.002, 0.0);
            float h0 = height(p.xz);
            n = normalize(vec3(h0 - height(p.xz + e.xy), e.x, h0 - height(p.xz + e.yx)));
        }
    }
    if (hit) {
        vec3 r = reflect(rd, n);
        float fres = pow(1.0 - clamp(dot(n, -rd), 0.0, 1.0), 4.0);
        vec3 refl = env(r, 1.0) * 0.9;
        col = refl * (0.16 + 0.84 * fres);                            // glossy black: mirror only at grazing angles
        col += vec3(1.0) * pow(clamp(dot(r, normalize(vec3(-0.4, 0.8, -0.3))), 0.0, 1.0), 60.0) * 1.2;
        col += irid(fres * 2.0 + p.y * 3.0 + gT * 0.05) * fres * (0.06 + 0.5 * hue);
        col *= exp(-0.16 * max(d - 1.5, 0.0));
    }
    col *= 1.7;
    col = col / (1.0 + col * 0.6);
    // FILTER: 0 = neutral black chrome, turning it up lets a colour into the reflections
    float ta2 = clamp(hue * 4.0, 0.0, 1.0);
    col = mix(col, col * tint(hue) * 1.7, ta2 * 0.8);
    col *= (0.92 + 0.25 * uAudio.z) * uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
