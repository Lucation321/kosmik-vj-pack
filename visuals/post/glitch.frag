// Glitch (Classic post stage): translated from the TouchDesigner rig (fx_glitch.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Glitch FX stage: horizontal block shifts + RGB split + scanlines.
// Input 0 = visual. uGlitch.x = amount (0 = clean passthrough), uGlitch.y = time, uGlitch.z = beat

float hash11(float n) { return fract(sin(n * 91.345) * 47453.5453); }

void main() {
    vec2 uv = i_uv;
    float amt = uGlitch.x;
    float t = floor(uGlitch.y * 12.0);          // glitch "frame" rate ~12 fps
    float beat = uGlitch.z;

    float block = floor(uv.y * 18.0);
    float n = hash11(block + t * 7.0);
    float on = step(1.0 - amt * (0.35 + 0.5 * beat), n);   // which rows are hit
    float shift = (hash11(block * 3.1 + t) - 0.5) * 0.25 * amt * on;
    vec2 suv = vec2(fract(uv.x + shift), uv.y);

    float split = (0.004 + 0.02 * on) * amt;
    vec4 cr = texture(sTD2DInputs[0], suv + vec2(split, 0.0));
    vec4 cg = texture(sTD2DInputs[0], suv);
    vec4 cb = texture(sTD2DInputs[0], suv - vec2(split, 0.0));
    vec4 c = vec4(cr.r, cg.g, cb.b, max(cr.a, max(cg.a, cb.a)));

    float scan = 1.0 - amt * 0.25 * step(0.5, fract(uv.y * 360.0));
    c.rgb *= scan;
    c.rgb = min(c.rgb, vec3(c.a));
    fragColor = (c);
}
