// Mandel: translated from the TouchDesigner rig (ac_mandel.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Acid / Mandel: Mandelbrot zoom with smooth iteration colouring (after Inigo Quilez, "smooth iteration count").
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, rate, 0, 0)
// At rest a still close-up of the set. LOW breathes the zoom in and out and cycles the palette, MID adds iterations
// and an orbit-trap filigree, FILTER rotates the palette, the bass pushes the zoom a touch.
// Scenes: 0 seahorse valley, 1 elephant valley, 2 double spiral.

vec3 pal(float t, vec3 a, vec3 b, vec3 c, vec3 d) { return a + b * cos(6.28318 * (c * t + d)); }

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, organic = uCtl.z, hue = uCtl.w;
    vec2 target = scene < 0.5 ? vec2(-0.743643, 0.131825) : (scene < 1.5 ? vec2(0.285, 0.0108) : vec2(-0.761574, -0.084759));
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);

    // zoom breathes between a wide and a deep view (float precision allows ~1e-4)
    float breathe = 0.5 - 0.5 * cos(t * 0.35 + 1.9);   // phase 0 starts mid-zoom
    float zoom = 1.6 * exp(-7.5 * breathe) * (1.0 - 0.06 * uAudio.x);
    float a = t * 0.11;
    uv = mat2(cos(a), -sin(a), sin(a), cos(a)) * uv;
    vec2 c = target + uv * zoom;

    int maxIt = 110 + int(170.0 * organic);
    vec2 z = vec2(0.0);
    float n = 0.0, trap = 1e9;
    bool esc = false;
    for (int i = 0; i < 300; i++) {
        if (i >= maxIt) break;
        z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
        trap = min(trap, abs(z.x * z.y));            // cross-shaped orbit trap
        float m = dot(z, z);
        if (m > 65536.0) { esc = true; break; }
        n += 1.0;
    }
    vec3 col = vec3(0.0);
    if (esc) {
        float sn = n - log2(log2(dot(z, z))) + 4.0;
        float f = sqrt(sn) * 0.32 + t * 0.06 + hue;
        col = pal(f, vec3(0.5), vec3(0.5), vec3(1.0, 1.0, 1.0), vec3(0.0, 0.10, 0.20) + vec3(0.78, 0.55, 0.3));
        // MID: orbit-trap filigree in a second acid colour
        float tr = exp(-12.0 * sqrt(trap / zoom * 0.02));
        col = mix(col, pal(f + 0.5, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.3, 0.2, 0.2)), organic * tr * 0.8);
        col *= smoothstep(4.0, 22.0, sn);             // fade the outer bands into black
        col *= 0.85 + 0.35 * uAudio.z;
    }
    col *= uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
