// Pumpkins: translated from the TouchDesigner rig (hw_pumpkins.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Halloween / Pumpkins: raymarched jack-o'-lanterns lit from inside by a flickering candle.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 1, 1)
// Input 0 = constellation logo (white art on transparent), carved into the lantern in scene 2.
// Ribbed pumpkin = squashed sphere whose radius dips into 8 grooves (abs(cos(4 * angle))); the face is a 2D shape
// (triangle distance + two parabolas for the grin) looked up on the front of the hit point: inside it the candle shows,
// a thin band along its edge is the cut flesh, around it warm light spills onto the skin. A halo comes from the ray's
// closest approach to the pumpkin. At rest the flame breathes slowly and the camera hangs still; LOW turns the camera
// and quickens the flicker, MID is how hard the candle burns (glow, spill, haze) and in the patch how many pumpkins
// there are. Bass swells the flame, beats flare it.
// Scenes: 0 one big grinning lantern, 1 a pumpkin patch in fog under the moon, 2 a lantern with the constellation logo carved.

float h11(float x) { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n11(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h11(i), h11(i + 1.0), f); }
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
    return s;
}
vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

float sdTri(vec2 p, vec2 p0, vec2 p1, vec2 p2) {
    vec2 e0 = p1 - p0, e1 = p2 - p1, e2 = p0 - p2;
    vec2 v0 = p - p0, v1 = p - p1, v2 = p - p2;
    vec2 q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
    vec2 q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
    vec2 q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
    float s = sign(e0.x * e2.y - e0.y * e2.x);
    vec2 d = min(min(vec2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)),
                     vec2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))),
                     vec2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x)));
    return -sqrt(d.x) * sign(d.y);
}

float SCENE, T, DENS;
const float GROUND = -0.72;

// --------------------------------------------------------------- faces (q = front view, pumpkin radius 1)
float faceGrin(vec2 q) {
    vec2 m = vec2(abs(q.x), q.y);
    float eye = sdTri(m, vec2(0.13, 0.08), vec2(0.47, 0.12), vec2(0.30, 0.40));
    float nose = sdTri(q, vec2(-0.08, -0.11), vec2(0.08, -0.11), vec2(0.0, 0.05));
    float yl = -0.62 + 0.55 * q.x * q.x;
    float yu = -0.30 + 0.30 * q.x * q.x;
    float mouth = max(max(yl - q.y, q.y - yu), abs(q.x) - 0.58);
    float t1 = max(abs(m.x - 0.22) - 0.05, abs(q.y - (yu - 0.03)) - 0.05);
    float t2 = max(abs(q.x) - 0.055, abs(q.y - (yl + 0.03)) - 0.05);
    mouth = max(mouth, -min(t1, t2));
    return min(min(eye, nose), mouth);
}
float faceScary(vec2 q) {
    vec2 m = vec2(abs(q.x), q.y);
    float eye = sdTri(m, vec2(0.11, 0.15), vec2(0.52, 0.33), vec2(0.42, 0.03));
    float nose = sdTri(q, vec2(-0.07, -0.02), vec2(0.07, -0.02), vec2(0.0, -0.17));
    float tw = abs(fract(q.x * 3.2 + 0.5) - 0.5) * 2.0;
    float yu = -0.27 + 0.25 * q.x * q.x - 0.13 * tw;
    float yl = -0.58 + 0.35 * q.x * q.x + 0.11 * (1.0 - tw);
    float mouth = max(max(yl - q.y, q.y - yu), abs(q.x) - 0.6);
    return min(min(eye, nose), mouth);
}
// signed distance to the carving (< 0 = cut through), inner = 0 at the cut edge .. 1 deep inside
float carve(vec3 lp, float id, out float inner) {
    inner = 0.0;
    if (lp.z < 0.05) return 1.0;
    vec2 q = lp.xy;
    float d;
    if (SCENE > 1.5) {
        vec2 luv = vec2(q.x, q.y + 0.06) / 1.15 + 0.5;
        float a = 0.0;
        if (all(greaterThan(luv, vec2(0.0))) && all(lessThan(luv, vec2(1.0))))
        {   vec4 tx = texture(sTD2DInputs[0], luv);    // carve the sticker's white parts, the lines stay as skin
            a = tx.a * smoothstep(0.35, 0.6, dot(tx.rgb, vec3(0.3333)) / max(tx.a, 1e-3)); }
        inner = smoothstep(0.5, 1.0, a);
        return (0.5 - a) * 0.05;
    }
    d = h11(id * 3.1) < 0.5 ? faceGrin(q) : faceScary(q);
    inner = smoothstep(0.0, -0.12, d);
    return d;
}

// --------------------------------------------------------------- pumpkin geometry
vec2 pumpkin(vec3 p) {
    float a = atan(p.z, p.x);
    float rib = abs(cos(a * 4.0));
    float r = 1.0 - 0.075 * (1.0 - sqrt(rib));
    float d = (length(p * vec3(1.0, 1.3, 1.0)) - r) / 1.3;
    d += 0.16 * exp(-9.0 * dot(p.xz, p.xz)) * smoothstep(0.25, 0.75, p.y);
    vec3 s = p - vec3(0.0, 0.6, 0.0);
    s.x -= 0.9 * s.y * s.y;
    float st = max(length(s.xz) - 0.085 + 0.12 * max(s.y, 0.0), abs(s.y - 0.12) - 0.17);
    return st < d ? vec2(st, 1.0) : vec2(d, 0.0);
}

// patch layout: two rows, one pumpkin per cell when the cell's hash is under the density
vec4 cellOf(float row, float k) {
    float off = row * 1.2, z = -row * 3.4;
    float h = h11(k * 13.1 + row * 71.3);
    float vis = step(h11(k * 7.7 + row * 19.1), DENS);
    float s = 0.62 + 0.42 * h;
    return vec4(k * 2.4 + off + (h11(k + row * 5.0) - 0.5) * 0.6, z, s, vis);
}
float yawOf(float id) { return (h11(id * 5.3) - 0.5) * 1.1; }

// x = distance, y = material (0 skin, 1 stem, 2 ground), z = pumpkin id, w = closest pumpkin distance
vec4 map(vec3 p) {
    if (SCENE < 0.5 || SCENE > 1.5) {
        vec2 r = pumpkin(p);
        return vec4(r, 0.0, r.x);
    }
    vec4 best = vec4(p.y - GROUND, 2.0, -1.0, 1e5);
    for (int row = 0; row < 2; row++) {
        float off = float(row) * 1.2;
        float k0 = floor((p.x - off) / 2.4 + 0.5);
        for (int j = -1; j <= 1; j++) {
            float k = k0 + float(j);
            vec4 c = cellOf(float(row), k);
            if (c.w < 0.5) continue;
            float id = k * 2.0 + float(row);
            vec3 lp = p - vec3(c.x, GROUND + 0.77 * c.z, c.y);
            lp.xz = rot(yawOf(id)) * lp.xz;
            vec2 r = pumpkin(lp / c.z);
            r.x *= c.z;
            best.w = min(best.w, r.x);
            if (r.x < best.x) best.xyz = vec3(r.x, r.y, id);
        }
    }
    return best;
}
vec3 localOf(vec3 p, float id) {
    if (SCENE < 0.5 || SCENE > 1.5) return p;
    float row = mod(id, 2.0), k = (id - row) / 2.0;
    vec4 c = cellOf(row, k);
    vec3 lp = p - vec3(c.x, GROUND + 0.77 * c.z, c.y);
    lp.xz = rot(yawOf(id)) * lp.xz;
    return lp / c.z;
}
vec3 normalAt(vec3 p) {
    const vec2 e = vec2(0.0015, -0.0015);
    return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}

// --------------------------------------------------------------- sky
vec3 sky(vec3 rd, float burn) {
    float up = clamp(rd.y * 1.6 + 0.35, 0.0, 1.0);
    vec3 c = mix(vec3(0.10, 0.04, 0.14), vec3(0.015, 0.008, 0.03), up);
    vec3 md = normalize(vec3(-0.35, 0.24, -1.0));
    float mu = dot(rd, md);
    vec2 mp = (rd.xy - md.xy * mu) * 40.0;
    float disc = smoothstep(0.99935, 0.99945, mu);
    float crater = 0.75 + 0.25 * fbm(mp * 1.3 + 4.0);
    c += vec3(1.0, 0.95, 0.8) * disc * crater * 0.9;
    c += vec3(0.6, 0.62, 0.8) * (pow(max(mu, 0.0), 900.0) * 0.4 + pow(max(mu, 0.0), 60.0) * 0.08);
    vec2 cp = rd.xy / max(rd.z * -1.0 + 0.4, 0.2) * 1.6 + vec2(T * 0.12, 0.0);
    float cl = smoothstep(0.45, 0.85, fbm(cp));
    c = mix(c, vec3(0.05, 0.03, 0.07) + vec3(0.25, 0.25, 0.35) * pow(max(mu, 0.0), 30.0) * 0.6, cl * 0.85);
    return c;
}

void main() {
    SCENE = mod(uExtra.x, 3.0);
    T = uTime.x;
    float org = uCtl.z;
    DENS = 0.35 + 0.65 * org;
    float burn = 0.45 + 0.9 * org;
    float fl = 0.72 + 0.18 * n11(T * 22.0) + 0.1 * n11(T * 61.0 + 4.0);
    fl = fl * (1.0 + 0.35 * uAudio.x) + 0.9 * uAudio.w;

    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    vec3 ro, ta;
    if (SCENE > 0.5 && SCENE < 1.5) {
        ro = vec3(T * 1.4, 0.55, 5.6);
        ta = vec3(T * 1.4 + 0.9, 0.3, -1.0);
    } else {
        float yaw = 0.38 * sin(T * 0.6);
        ro = vec3(3.7 * sin(yaw), 0.2 + 0.08 * sin(T * 0.7), 3.7 * cos(yaw));
        ta = vec3(0.0, -0.02, 0.0);
    }
    vec3 ww = normalize(ta - ro), uu = normalize(cross(ww, vec3(0, 1, 0))), vv = cross(uu, ww);
    vec3 rd = normalize(p.x * uu + p.y * vv + 1.55 * ww);

    float t = 0.05, minD = 1e5;
    vec4 h = vec4(0.0);
    bool hit = false;
    for (int i = 0; i < 110; i++) {
        vec3 q = ro + rd * t;
        h = map(q);
        minD = min(minD, h.w);
        if (h.x < 0.0008 * t) { hit = true; break; }
        t += h.x * 0.8;
        if (t > 40.0) break;
    }

    vec3 col = sky(rd, burn);
    float cover = 0.0;
    vec3 candle = vec3(1.0, 0.6, 0.16);
    vec3 L = normalize(vec3(-0.5, 0.65, 0.45));
    if (hit) {
        vec3 pos = ro + rd * t;
        vec3 n = normalAt(pos);
        if (h.y > 1.5) {
            // ground: dark soil and grass, lit by the moon and by the lanterns standing nearby
            float g = fbm(pos.xz * 3.0);
            vec3 soil = mix(vec3(0.035, 0.025, 0.02), vec3(0.05, 0.06, 0.025), g);
            float warm = 0.0;
            for (int row = 0; row < 2; row++) {
                float off = float(row) * 1.2;
                float k0 = floor((pos.x - off) / 2.4 + 0.5);
                for (int j = -1; j <= 1; j++) {
                    vec4 c = cellOf(float(row), k0 + float(j));
                    vec2 dv = pos.xz - c.xy;
                    warm += c.w * c.z * exp(-dot(dv, dv) * 0.9);
                }
            }
            col = soil * (0.35 + 0.4 * max(dot(n, L), 0.0)) + candle * warm * fl * burn * 0.22;
            cover = 1.0;
        } else {
            vec3 lp = localOf(pos, h.z);
            float a = atan(lp.z, lp.x);
            float rib = sqrt(abs(cos(a * 4.0)));
            float inner;
            float fd = h.y > 0.5 ? 1.0 : carve(lp, h.z, inner);
            float dif = max(dot(n, L), 0.0);
            float spec = pow(max(dot(reflect(rd, n), L), 0.0), 28.0);
            if (h.y > 0.5) {
                col = vec3(0.16, 0.2, 0.06) * (0.25 + 0.75 * dif) + vec3(0.05, 0.05, 0.03);
            } else if (fd < 0.0) {
                vec3 hot = mix(vec3(1.0, 0.32, 0.04) * 0.9, vec3(1.0, 0.86, 0.45) * 1.7, inner);
                float edge = smoothstep(-0.028, -0.004, fd) * (SCENE > 1.5 ? 0.0 : 1.0);
                col = mix(hot * fl * burn, vec3(0.95, 0.78, 0.42) * (0.35 + 0.55 * fl), edge);
            } else {
                vec3 skin = mix(vec3(0.42, 0.14, 0.02), vec3(0.95, 0.42, 0.06), rib);
                vec3 moon = vec3(0.5, 0.55, 0.85) * 0.55;
                float spill = exp(-max(fd, 0.0) * (SCENE > 1.5 ? 30.0 : 9.0)) * smoothstep(0.0, 0.25, lp.z);
                col = skin * (vec3(0.07, 0.04, 0.09) + moon * dif) + skin * candle * spill * fl * burn * 0.9 + vec3(0.6, 0.6, 0.8) * spec * 0.18;
            }
            cover = 1.0;
        }
        float fogK = SCENE > 0.5 && SCENE < 1.5 ? 0.045 + 0.05 * org : 0.02;
        col = mix(col, vec3(0.10, 0.045, 0.14), 1.0 - exp(-t * fogK));
    }
    // candle haze around the lanterns
    col += candle * exp(-max(minD, 0.0) * 9.0) * fl * burn * (hit ? 0.04 : 0.16);
    // ground fog drifting through the patch / along the bottom of the close-ups
    float fogy = vUV.t;
    float wisp = fbm(vec2(p.x * 2.2 + T * 0.35, fogy * 5.0 - T * 0.12));
    float band = smoothstep(0.42, 0.0, fogy) * (0.25 + 0.55 * org);
    col += vec3(0.32, 0.3, 0.42) * wisp * wisp * band * 0.55;

    col = hueShift(col, uCtl.w * 6.28318);
    col *= uCtl.x;
    fragColor = (vec4(max(col, 0.0), cover * uCtl.x));
}
