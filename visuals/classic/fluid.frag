// Fluid: translated from the TouchDesigner rig (fluid.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Fluid: domain-warped ink / smoke with glowing filaments (premultiplied alpha output)
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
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

float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 5; i++) {
        v += a * vnoise(p);
        p = m * p;
        a *= 0.5;
    }
    return v;
}

vec3 pal(float t) {
    return 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + t));
}

void main() {
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    float inten = uCtl.x, speed = uCtl.y, organic = uCtl.z, hue = uCtl.w;
    float low = uAudio.x, mid = uAudio.y, high = uAudio.z, beat = uAudio.w;
    float t = uTime.x;
    float sc = mod(uExtra.x, 4.0);

    vec2 p = uv * (1.4 + 0.45 * sc);         // each scene is a different scale / warp strength
    float warp = 3.0 + sc;
    vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3) - t));
    vec2 r = vec2(fbm(p + warp * q + vec2(1.7, 9.2) + t * 1.5 + low * 0.7),
                  fbm(p + warp * q + vec2(8.3, 2.8) - t * 1.2));
    float f = fbm(p + warp * r + mid * 0.4);

    float d = length(uv);
    f += beat * 0.12 * exp(-d * 3.0);

    // organic = soft smoke, not organic = thin hard filaments
    float ridge = 1.0 - abs(2.0 * f - 1.0);
    ridge = pow(clamp(ridge, 0.0, 1.0), mix(8.0, 2.5, organic));

    vec3 body = pal(f * 1.2 + hue + r.x * 0.5 + mid * 0.3) * (0.10 + f * f * 1.5 * mix(0.5, 1.0, organic));
    vec3 fil = pal(ridge * 0.6 + hue + 0.45) * ridge * (0.5 + high * 1.2);
    vec3 col = body + fil;

    col *= inten * (0.55 + 0.8 * low + 0.5 * beat);
    col *= smoothstep(1.25, 0.15, d);
    col = clamp(col, 0.0, 1.0);

    float alpha = max(col.r, max(col.g, col.b));
    fragColor = (vec4(col, alpha));
}
