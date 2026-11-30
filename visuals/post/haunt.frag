// Haunt (hw_post): translated from the TouchDesigner rig (hw_post.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Halloween theme post stage: a clean picture at rest, a haunted videotape with HIGH (Glitch).
// Input 0 = colour content from the hw_* generator (alpha = coverage of solid things, 0 for pure light); it may be
// smaller than the output (raymarched clips render at 960x540) and is upscaled here.
//   uPost = (glitch, time, beat, 0)      uLook = (active, 0, opaque, 0)
// Turning HIGH up: the lines wobble and the frame jitters, a tracking band of noise rolls down the screen, colour
// bleeds sideways, the picture sickens towards a green tint with grain, rows tear on beats; near the top pixels grow
// into blocks and beats flash the content into negative (only the content: the black background stays black).
// Output alpha = max(coverage, brightest channel) so black is transparent in Resolume (1 when opaque).

float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
    vec2 res = uTDOutputInfo.res.zw;
    float g = uPost.x, t = uPost.y, beat = uPost.z;
    float frame = floor(t * 15.0);
    vec2 uv = i_uv;

    // frame jitter + line wobble
    uv.y += (h21(vec2(frame, 1.7)) - 0.5) * 0.012 * g * g;
    float row = floor(uv.y * res.y / 2.0);
    uv.x += sin(uv.y * 38.0 + t * 7.0) * 0.0018 * g + (h21(vec2(row, frame)) - 0.5) * 0.012 * g * g;

    // tracking band rolling down
    float by = fract(-t * 0.13);
    float band = smoothstep(0.05, 0.0, abs(uv.y - by)) * smoothstep(0.15, 0.55, g);
    uv.x += band * (h21(vec2(row, frame + 3.0)) - 0.5) * 0.08;

    // torn rows on beats
    float rowH = 3.0 + floor(16.0 * h21(vec2(frame, 9.1)));
    float r2 = floor(uv.y * res.y / rowH);
    float tear = step(1.0 - g * g * (0.15 + 0.6 * beat), h21(vec2(r2, frame)));
    uv.x += tear * (h21(vec2(r2, frame + 1.0)) - 0.5) * 0.12 * g;

    // blocks only near the top of the knob
    float ps = max(1.0, floor(1.0 + 11.0 * pow(g, 3.0)));
    uv = (floor(uv * res / ps) + 0.5) * ps / res;

    // colour bleed: red and blue drift apart and smear
    float ca = g * (0.002 + 0.004 * beat + 0.01 * band);
    vec4 s = texture(sTD2DInputs[0], uv);
    float rr = 0.0, bb = 0.0;
    for (int k = 0; k < 3; k++) {
        float o = ca * (1.0 + float(k) * 1.5 * g);
        rr += texture(sTD2DInputs[0], uv + vec2(o, 0.0)).r;
        bb += texture(sTD2DInputs[0], uv - vec2(o, 0.0)).b;
    }
    vec3 c = vec3(mix(s.r, rr / 3.0, smoothstep(0.0, 0.3, g)), s.g, mix(s.b, bb / 3.0, smoothstep(0.0, 0.3, g)));
    float cover = max(s.a, max(c.r, max(c.g, c.b)));

    // sickly tint + grain + noise in the band
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(c, vec3(0.55, 1.0, 0.45) * l * 1.1, smoothstep(0.3, 0.9, g) * 0.55);
    float grain = (h21(gl_FragCoord.xy + frame * 17.0) - 0.5) * 0.14 * g * smoothstep(0.02, 0.2, cover + band);
    c += grain;
    c += vec3(0.75) * band * step(0.6, h21(vec2(floor(gl_FragCoord.x / 3.0), row + frame))) * 0.35;

    // negative flash on beats, top of the knob only, content only
    float neg = smoothstep(0.8, 1.0, g) * step(0.6, beat);
    float solid = smoothstep(0.02, 0.12, cover);
    c = mix(c, (vec3(1.0) - c) * solid, neg);

    // vignette closes in with the glitch
    vec2 cc = i_uv - 0.5;
    c *= 1.0 - g * 0.9 * dot(cc, cc);

    float act = uLook.x;
    c = clamp(c * act, 0.0, 1.0);
    float a = uLook.z > 0.5 ? act : clamp(max(cover * act, max(c.r, max(c.g, c.b))), 0.0, 1.0);
    fragColor = (vec4(c, a));
}
