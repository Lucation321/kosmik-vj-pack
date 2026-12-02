// Tunnel: translated from the TouchDesigner rig (tunnel.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Tunnel: psychedelic kaleidoscope tunnel (1280x720, premultiplied alpha output)
// Uniforms (Vectors page of the GLSL TOP):
//   uAudio = (low, mid, high, beat)      uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase: integrated speed, aspect, glitch, beatcount)   uExtra = (scene, drive, 0, 0)

float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}

vec3 pal(float t) {
    return 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + t));
}

void main() {
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);

    float inten = uCtl.x;
    float speed = uCtl.y;
    float organic = uCtl.z;
    float hue = uCtl.w;
    float low = uAudio.x, mid = uAudio.y, high = uAudio.z, beat = uAudio.w;
    float t = uTime.x;                       // already speed-integrated, so speed changes never jump
    int sc = int(mod(uExtra.x, 4.0));

    // organic domain warp: 0 = rigid geometry, 1 = smoky wobble
    vec2 w = uv;
    for (int i = 0; i < 3; i++) {
        w += organic * 0.10 * vec2(sin(w.y * 2.7 + t * 1.3 + float(i)),
                                   cos(w.x * 2.3 - t * 1.1 + float(i) * 1.7));
    }

    // kaleidoscope fold (8 segments), mids rotate it
    float r = length(w);
    float a = atan(w.y, w.x) + t * 0.2 + mid * 0.1;
    float segs = sc == 0 ? 8.0 : (sc == 1 ? 6.0 : (sc == 2 ? 12.0 : 4.0));
    float sector = 6.28318 / segs;
    a = abs(mod(a, sector) - sector * 0.5);
    vec2 k = r * vec2(cos(a), sin(a));

    // tunnel depth: only the speed knob moves you forward, the music lights it up (a hint of bass so it breathes)
    float depth = 0.5 / (r + 0.06) + t * 1.5 + low * 0.15 + beat * 0.08;

    float ringF = sc == 3 ? 8.0 : (sc == 2 ? 18.0 : 14.0);
    float rings = sin(depth * ringF + k.x * 12.0);
    float rays = sin(k.y * 70.0 + t * 2.0 + vnoise(k * 9.0 + t) * 5.0 * organic);
    float cell = rings * rays;
    float sharp = smoothstep(0.0, 0.06, cell);
    float soft = smoothstep(-0.7, 0.9, cell);
    float pat = mix(sharp, soft, organic);
    float line = 0.012 / (abs(rings) * 0.25 + 0.03);

    float ringId = floor(depth * ringF / 6.28318);
    vec3 col = pal(ringId * 0.11 + a * 0.9 + hue + mid * 0.25) * pat * 1.15;
    col += pal(depth * 0.04 + hue + 0.5) * line * (0.15 + 0.6 * high);
    col *= smoothstep(0.0, 0.22, r);
    col *= 0.25 + inten * (0.55 + 0.9 * low + 0.6 * beat);
    col = clamp(col, 0.0, 1.0);

    // transparent where dark, color <= alpha keeps it a valid premultiplied pixel
    float alpha = max(col.r, max(col.g, col.b));
    fragColor = (vec4(col, alpha));
}
