// Grid: translated from the TouchDesigner rig (grid.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Grid: geometric techno corridor. A new scene + palette every 8 beats.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase: integrated speed, aspect, glitch, beatcount)   uExtra = (scene, drive, 0, 0)

vec3 pal(float t) {
    return 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + t));
}

float line(float x, float w) {
    // distance-to-integer line with soft edge
    float d = abs(fract(x) - 0.5);
    return smoothstep(0.5 - w, 0.5, d + 0.0);
}

void main() {
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    float inten = uCtl.x, speed = uCtl.y, organic = uCtl.z, hue = uCtl.w;
    float low = uAudio.x, mid = uAudio.y, high = uAudio.z, beat = uAudio.w;
    float t = uTime.x;

    // scene steps on its own every 16 beats, and the conductor / a pad can push it further
    float scene = mod(uExtra.x + floor(uTime.w / 16.0), 3.0);
    float hueShift = hue;

    // organic softens line widths
    float w = mix(0.03, 0.18, organic);
    float v = 0.0;

    if (scene < 0.5) {
        // 0: perspective corridor, floor and ceiling grids
        float h = abs(uv.y) + 0.02;
        float z = 0.35 / h;
        float x = uv.x * z;
        float gx = line(x * 0.7 + 0.5, w);
        float gz = line(z * 0.7 - t * 2.0 - low * 0.8, w);
        v = max(gx, gz) * smoothstep(0.0, 0.5, h * 3.0) * (1.0 - smoothstep(6.0, 14.0, z));
        v *= 1.0 - smoothstep(0.0, 0.03, abs(uv.y) - 0.0) * 0.0;
    } else if (scene < 1.5) {
        // 1: concentric square tunnel
        float d = max(abs(uv.x), abs(uv.y)) + 0.01;
        float depth = 0.45 / d + t * 1.2 + low * 1.0;
        float rings = line(depth, w * 1.5);
        float diag = line((uv.x / d) * 0.0 + atan(uv.y, uv.x) * 3.0 / 3.14159, w);
        v = max(rings, diag * 0.7) * smoothstep(0.0, 0.2, d);
    } else {
        // 2: radar: spokes + rings, beat-driven sweep
        float r = length(uv);
        float a = atan(uv.y, uv.x) / 6.28318;
        float spokes = line(a * 16.0 + t * 0.15, w);
        float rings = line(r * 6.0 - t * 0.8 - low * 0.5, w * 1.5);
        float sweep = pow(max(0.0, 1.0 - fract(a - t * 0.2 - beat * 0.1) * 3.0), 3.0);
        v = max(max(spokes * 0.7, rings), sweep) * smoothstep(0.0, 0.1, r);
    }

    // white flash + hue pop on the beat, high band adds sparkle
    vec3 col = pal(v * 0.4 + hueShift + mid * 0.25 + uv.x * 0.1) * v;
    col += vec3(1.0) * v * beat * 0.5;
    col *= 0.25 + inten * (0.6 + 0.9 * low + 0.5 * high);
    col = clamp(col, 0.0, 1.0);

    float alpha = max(col.r, max(col.g, col.b));
    fragColor = (vec4(col, alpha));
}
