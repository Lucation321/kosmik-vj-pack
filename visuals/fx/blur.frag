// Crowd, passes 2 and 3: wide blur of the mask, across then up (uLook.xy = direction). 0 = mask or the first blur.
void main() {
    vec2 d = uLook.xy * 0.0075 * vec2(1.0 / uTime.y, 1.0);
    float s = 0.0, w = 0.0;
    for (int i = -8; i <= 8; ++i) {
        float k = exp(-float(i * i) / 24.0);
        s += k * texture(sTD2DInputs[0], i_uv + d * float(i)).r;
        w += k;
    }
    fragColor = vec4(s / w, 0.0, 0.0, 1.0);
}
