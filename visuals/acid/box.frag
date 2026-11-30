// Box: translated from the TouchDesigner rig (ac_box.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Acid / Box: raymarched fractals (Mandelbox by Tom Lowe, endless Menger sponge) with orbit-trap acid colours.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, rate, 0, 0)
// At rest a still view into the fractal. LOW flies the camera, MID changes the fractal's scale / fold (the structure
// morphs), the bass glows the edges. Scenes: 0 Mandelbox (negative scale), 1 Menger corridors, 2 Mandelbox (positive scale).

vec3 pal(float t, vec3 a, vec3 b, vec3 c, vec3 d) { return a + b * cos(6.28318 * (c * t + d)); }

float gScene;
float gOrg;
vec4 gTrap;

float deMandelbox(vec3 p) {
    float scale = gScene > 1.5 ? 2.3 + 0.5 * gOrg : -2.0 - 0.6 * gOrg;
    vec4 z = vec4(p, 1.0);
    vec4 c = z;
    gTrap = vec4(1e9);
    for (int i = 0; i < 10; i++) {
        z.xyz = clamp(z.xyz, -1.0, 1.0) * 2.0 - z.xyz;             // box fold
        float r2 = dot(z.xyz, z.xyz);
        z *= clamp(max(0.25 / r2, 0.25), 0.0, 1.0) * 4.0;          // sphere fold (min r 0.5, fixed r 1)
        z.xyz = z.xyz * scale + c.xyz;
        z.w = z.w * abs(scale) + 1.0;
        gTrap = min(gTrap, vec4(abs(z.xyz), r2));
    }
    return (length(z.xyz) - abs(scale - 1.0)) / abs(z.w) - pow(abs(scale), -9.0);
}

float deMenger(vec3 p) {
    p = mod(p + 1.0, 2.0) - 1.0;                               // endless lattice of sponges
    float d = length(max(abs(p) - 1.0, 0.0));
    float s = 1.0;
    gTrap = vec4(1e9);
    float k = 3.0 + gOrg * 0.6;
    for (int i = 0; i < 4; i++) {
        vec3 a = mod(p * s, 2.0) - 1.0;
        s *= k;
        vec3 r = abs(1.0 - k * abs(a));
        float da = max(r.x, r.y), db = max(r.y, r.z), dc = max(r.z, r.x);
        float c = (min(da, min(db, dc)) - 1.0) / s;
        d = max(d, c);
        gTrap = min(gTrap, vec4(abs(a), dot(a, a)));
    }
    return d;
}

float de(vec3 p) {
    if (gScene > 0.5 && gScene < 1.5) return deMenger(p);
    return deMandelbox(p);
}

void main() {
    gScene = mod(uExtra.x, 3.0);
    gOrg = uCtl.z;
    float t = uTime.x, hue = uCtl.w + gScene * 0.31;
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);

    vec3 ro, ta;
    if (gScene < 0.5) {
        ro = vec3(sin(t * 0.2), 0.35 + 0.25 * sin(t * 0.13), cos(t * 0.2)) * 6.2;
        ta = vec3(0.0);
    } else if (gScene < 1.5) {
        ro = vec3(0.1 * sin(t * 0.3), 0.08, t * 0.25 + 0.05);   // fly through the sponge corridors
        ta = ro + vec3(0.25 * sin(t * 0.17), 0.1 * sin(t * 0.11), 1.0);
    } else {
        ro = vec3(sin(t * 0.15), 0.45, cos(t * 0.15)) * 9.0;
        ta = vec3(0.0, 0.0, 0.0);
    }
    vec3 fw = normalize(ta - ro);
    vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
    vec3 up = cross(fw, rt);
    vec3 rd = normalize(uv.x * rt + uv.y * up + 1.4 * fw);

    float d = 0.0, h = 1.0;
    int steps = 0;
    for (int i = 0; i < 96; i++) {
        h = de(ro + rd * d);
        if (h < 0.0012 * d || d > 24.0) break;
        d += h * 0.9;
        steps = i;
    }
    vec3 col = vec3(0.0);
    if (d < 24.0) {
        vec3 p = ro + rd * d;
        vec4 tr = gTrap;
        vec2 e = vec2(0.002 * d, 0.0);
        vec3 n = normalize(vec3(de(p + e.xyy) - de(p - e.xyy), de(p + e.yxy) - de(p - e.yxy), de(p + e.yyx) - de(p - e.yyx)));
        float ao = 1.0 - float(steps) / 96.0;
        float dif = clamp(dot(n, normalize(vec3(0.6, 0.8, -0.4))), 0.0, 1.0);
        vec3 base = pal(tr.w * 0.6 + tr.x * 0.4 + hue, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.0, 0.33, 0.67) + vec3(0.6, 0.2, 0.0));
        float rim = pow(1.0 - clamp(dot(n, -rd), 0.0, 1.0), 2.0);
        col = base * (0.45 + 1.2 * dif) * sqrt(ao) + base.zxy * rim * 0.8;
        col += pal(tr.y + hue + 0.5, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.3, 0.2, 0.2)) * pow(1.0 - ao, 3.0) * (0.4 + 1.2 * uAudio.x);
        col *= exp(-0.05 * d) * 1.5;
    }
    col *= 0.9 + 0.25 * uAudio.z;
    col *= uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
