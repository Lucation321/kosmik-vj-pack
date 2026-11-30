// Kosmik shader main: glitch stage + debug meters around the visual's kosmikVisual(st).
float kzBar(vec2 st, float x0, float v) {
    return step(x0, st.x) * step(st.x, x0 + 0.04) * step(st.y, 0.02 + 0.10 * clamp(v, 0.0, 1.0));
}

void main() {
    vec2 st = i_uv;
    float g = uTime.z;
    if (g > 0.001) {
        float row = floor(st.y * 48.0);
        float n = fract(sin(row * 91.7 + floor(uTime.x * 12.0) * 13.1) * 43758.5453);
        if (n < g * 0.6) st.x += (n - 0.3) * 0.25 * g;
    }
    vec4 c = kosmikVisual(st);
    if (g > 0.001) {
        float s = 0.012 * g;
        c.r = kosmikVisual(st + vec2(s, 0.0)).r;
        c.b = kosmikVisual(st - vec2(s, 0.0)).b;
        c.a = max(c.a, max(c.r, c.b));
    }
    if (uHost.w > 0.5) {
        float b = kzBar(st, 0.02, uMeters.x) + kzBar(st, 0.07, uMeters.y) + kzBar(st, 0.12, uMeters.z)
                + kzBar(st, 0.17, uMeters.w) + kzBar(st, 0.24, uAudio.x) + kzBar(st, 0.29, uAudio.y)
                + kzBar(st, 0.34, uAudio.z) + kzBar(st, 0.39, uAudio.w) + kzBar(st, 0.46, uHost.x)
                + kzBar(st, 0.51, uHost.y) + kzBar(st, 0.56, uHost.z);
        if (b > 0.0) c = vec4(1.0);
    }
    fragColor = c;
}
