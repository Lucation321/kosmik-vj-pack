// Shown instead of a visual whose shader failed to compile (the error is in Arena's log).
void main() {
    vec2 p = i_uv * resolution;
    float stripe = step(0.5, fract((p.x + p.y) / 60.0));
    float frame = step(min(min(p.x, p.y), min(resolution.x - p.x, resolution.y - p.y)), 12.0);
    vec3 c = mix(vec3(0.6, 0.0, 0.6), vec3(0.08), stripe);
    fragColor = vec4(max(c, vec3(frame)), 1.0);
}
