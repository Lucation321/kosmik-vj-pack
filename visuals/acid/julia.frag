// Julia: translated from the TouchDesigner rig (ac_julia.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Acid / Julia: Julia set whose seed c travels slowly round the Mandelbrot boundary.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, rate, 0, 0)
// At rest a still Julia set. LOW moves c (the set melts and re-forms), MID pushes c closer to the boundary
// (more filigree) and adds iterations, mids wobble c a little. Scenes: 0 dendrite ring, 1 san marco, 2 rabbit.

vec3 pal(float t, vec3 a, vec3 b, vec3 c, vec3 d) { return a + b * cos(6.28318 * (c * t + d)); }

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, organic = uCtl.z, hue = uCtl.w;
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    float a = t * 0.4 + 2.2;
    vec2 c;
    float scale;
    if (scene < 0.5) {
        c = (0.7885 - 0.02 + 0.02 * organic) * vec2(cos(a), sin(a));
        scale = 2.1;
    } else if (scene < 1.5) {
        c = vec2(-0.75, 0.0) + vec2(0.06 * cos(a), 0.11 * sin(a * 0.7)) * (0.5 + organic);
        scale = 2.3;
    } else {
        c = vec2(-0.123, 0.745) + vec2(0.05 * cos(a), 0.04 * sin(a * 1.3)) * (0.5 + organic);
        scale = 1.9;
    }
    c += 0.012 * uAudio.y * vec2(sin(t * 3.0), cos(t * 2.0));
    float r = t * 0.05;
    vec2 z = mat2(cos(r), -sin(r), sin(r), cos(r)) * uv * scale * (1.0 - 0.04 * uAudio.x);

    int maxIt = 90 + int(140.0 * organic);
    float n = 0.0, trap = 1e9;
    bool esc = false;
    for (int i = 0; i < 240; i++) {
        if (i >= maxIt) break;
        z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
        trap = min(trap, abs(length(z) - 0.5));      // ring trap
        if (dot(z, z) > 256.0) { esc = true; break; }
        n += 1.0;
    }
    vec3 col;
    if (esc) {
        float sn = n - log2(log2(dot(z, z))) + 4.0;
        float f = sqrt(sn) * 0.22 + hue + t * 0.03;
        col = pal(f, vec3(0.5), vec3(0.5), vec3(1.0, 0.8, 0.6), vec3(0.85, 0.15, 0.55));
        col *= pow(smoothstep(1.0, 30.0, sn), 0.6) * 1.5;
    } else {
        // inside: dark violet with glowing ring-trap lines
        col = pal(trap * 2.0 + hue + 0.3, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.0, 0.33, 0.67)) * exp(-14.0 * trap) * 0.9;
    }
    col *= 0.85 + 0.3 * uAudio.z;
    col *= uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
