// Micro: translated from the TouchDesigner rig (lq_micro.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Liquid / Micro: scanning-electron-microscope view. Greyscale, grainy, bright edges (secondary electrons escape
// more from slopes and rims), dark crevices, the slow drift of a stage under the beam.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, rate, 0, 0)
// At rest a still micrograph. LOW drifts the stage / focus, MID is density and detail (more pores, spikes, cells),
// beats run a bright scan bar down the picture like an SEM refresh, highs add grain.
// FILTER turns it into a false-colour micrograph (colour by height).
// Scenes: 0 diatoms (centric, porous silica discs), 1 cell tissue, 2 spiky pollen grains.

float gScene, gT, gOrg;

vec3 tint(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
vec2 h22(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453);
}
float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}

float diatom(vec2 q, vec2 seed) {
    float R = 0.075 + 0.07 * seed.x;
    float r = length(q);
    if (r > R) return 0.0;
    float th = atan(q.y, q.x);
    float dome = sqrt(1.0 - (r / R) * (r / R)) * 0.35 + 0.08;
    float rim = smoothstep(R * 0.86, R * 0.93, r) * smoothstep(R, R * 0.96, r) * 0.15;
    // radial rows of pores (areolae)
    float ribs = floor(18.0 + 14.0 * gOrg + 8.0 * seed.y);
    float rs = R / (6.0 + 6.0 * gOrg);
    float ring = floor(r / rs);
    vec2 pc = vec2(fract(r / rs) - 0.5, fract(th / 6.28318 * ribs) - 0.5);
    pc.y *= max(r, 0.02) * 6.28318 / ribs / rs;
    float pore = smoothstep(0.32, 0.22, length(pc)) * step(0.5, ring) * step(r, R * 0.86);
    float centre = smoothstep(R * 0.12, 0.0, r) * 0.1;
    return dome + rim - pore * 0.07 + centre;
}

float heightAt(vec2 x) {
    if (gScene < 0.5) {
        vec2 c = floor(x / 0.42);
        vec2 s = h22(c);
        float kind = h21(c + 5.3);
        vec2 q = x - (c + 0.5 + (s - 0.5) * 0.2) * 0.42;
        float a = s.x * 6.28 + gT * 0.05 * (s.y - 0.5);
        q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
        if (kind < 0.35) q *= vec2(0.62, 1.7);                     // pennate (boat-shaped) diatom
        float h = kind < 0.82 ? diatom(q, s) : 0.0;
        return h + vnoise(x * 40.0) * 0.012;                        // gritty substrate
    } else if (gScene < 1.5) {
        float sc = 7.0 + 5.0 * gOrg;
        vec2 p = x * sc, ip = floor(p);
        float f1 = 8.0, f2 = 8.0;
        for (int j = -1; j <= 1; j++)
        for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = h22(ip + g);
            o = 0.5 + 0.38 * sin(gT * 0.2 + 6.28 * o);
            float d = length(g + o - fract(p));
            if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
        }
        float edge = f2 - f1;
        float cellH = sqrt(clamp(edge * 2.2, 0.0, 1.0)) * 0.22;
        float bumps = vnoise(p * 6.0) * (0.02 + 0.04 * gOrg);         // microvilli texture
        return cellH + bumps;
    }
    vec2 c = floor(x / 0.42);
    vec2 s = h22(c + 11.0);
    vec2 q = x - (c + 0.5 + (s - 0.5) * 0.25) * 0.42;
    float R = 0.12 + 0.05 * s.x;
    float r = length(q);
    float sph = sqrt(max(R * R - r * r, 0.0));
    if (sph <= 0.0) return vnoise(x * 30.0) * 0.01;
    // spikes on a lattice in "unprojected" sphere coordinates
    vec2 sp = q / (sph + R * 0.35) * (2.2 + 1.6 * gOrg);
    sp += s * 3.0;
    vec2 g = fract(sp * vec2(1.0, 0.866) + vec2(0.5 * mod(floor(sp.y * 0.866), 2.0), 0.0)) - 0.5;
    float spike = pow(max(0.0, 1.0 - length(g) / 0.33), 3.0) * (0.03 + 0.03 * gOrg);
    return sph * 1.6 + spike * smoothstep(0.0, R * 0.3, sph);
}

void main() {
    gScene = mod(uExtra.x, 3.0);
    gT = uTime.x;
    gOrg = uCtl.z;
    float hue = uCtl.w;
    vec2 res = uTDOutputInfo.res.zw;
    vec2 x = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    float zoom = 1.1 - 0.08 * sin(gT * 0.07);
    x = x * zoom + vec2(gT * 0.035, gT * 0.021) + vec2(3.7, 1.3);

    float e = 1.0 / res.y;
    float h = heightAt(x);
    float hx = heightAt(x + vec2(e, 0.0));
    float hy = heightAt(x + vec2(0.0, e));
    vec3 n = normalize(vec3(-(hx - h) / e, -(hy - h) / e, 3.0));
    // SEM contrast: tilt (edge) effect + detector-side shadowing + depth (crevices darker)
    float tilt = 1.0 - n.z;
    float se = 0.16 + 1.25 * pow(tilt, 0.75);
    se *= 0.75 + 0.35 * clamp(dot(n, normalize(vec3(-0.5, 0.6, 0.6))), 0.0, 1.0);
    se *= 0.55 + 0.9 * clamp(h * 3.0, 0.0, 1.0);
    // focus breathing: far-from-focal-plane areas get soft and dim
    float focus = 0.5 + 0.5 * sin(gT * 0.11);
    se *= 1.0 - 0.25 * smoothstep(0.04, 0.3, abs(h - focus * 0.3));

    // grain + scan lines + beam refresh bar on beats
    float fr = floor(gT * 24.0);
    float grain = h21(i_uv * res + fr * 1.7) - 0.5;
    se += grain * (0.09 + 0.12 * uAudio.z);
    se *= 0.96 + 0.04 * sin(vUV.t * res.y * 3.14159);
    float bar = fract(-uTime.x * 0.25 - uTime.w * 0.37);
    se += uAudio.w * 0.5 * smoothstep(0.03, 0.0, abs(vUV.t - bar));
    se = clamp(se * 0.85, 0.0, 1.0);

    vec3 col = vec3(se);
    float ta2 = clamp(hue * 4.0, 0.0, 1.0);
    vec3 fc = tint(hue + h * 1.5) * 1.5;                             // false-colour SEM: colour by height
    col = mix(col, col * fc, ta2 * 0.85);
    col *= (0.95 + 0.2 * uAudio.x) * uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
