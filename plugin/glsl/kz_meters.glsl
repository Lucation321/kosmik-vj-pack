// Debug overlay: raw bands + beat, our bands + beat, bpm, bar phase, fft seen (drawn with blending on top).
float kzBar(vec2 st, float x0, float v) {
    return step(x0, st.x) * step(st.x, x0 + 0.04) * step(st.y, 0.02 + 0.10 * clamp(v, 0.0, 1.0));
}
void main() {
    vec2 st = i_uv;
    float b = kzBar(st, 0.02, uMeters.x) + kzBar(st, 0.07, uMeters.y) + kzBar(st, 0.12, uMeters.z)
            + kzBar(st, 0.17, uMeters.w) + kzBar(st, 0.24, uAudio.x) + kzBar(st, 0.29, uAudio.y)
            + kzBar(st, 0.34, uAudio.z) + kzBar(st, 0.39, uAudio.w) + kzBar(st, 0.46, uHost.x)
            + kzBar(st, 0.51, uHost.y) + kzBar(st, 0.56, uHost.z);
    fragColor = b > 0.0 ? vec4(1.0) : vec4(0.0);
}
