// Crowd, pass 0: the empty room, learned slowly (only used by Mask = Motion). 0 = camera, 1 = last frame of this pass.
void main() {
    float rate = uExtra.w < 0.5 ? 1.0 : 1.0 - exp(-0.15 * uMeters.w);
    fragColor = mix(texture(sTD2DInputs[1], i_uv), texture(sTD2DInputs[0], i_uv), rate);
}
