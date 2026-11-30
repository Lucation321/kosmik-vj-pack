// Logo: the constellation logo sticker with a beat pulse (in TouchDesigner this was a TOP chain, TD_Logo).
// Input 0 = the logo texture (assets/logo/logo_white.png, straight alpha). Output is premultiplied.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)   uTime = (phase, aspect, glitch, beats)
// Calm at rest: the sticker as it is. Hue 0 = original colours, turning it tints the white base.
// Organic = a slow sway, Speed = how fast it sways, bass and beats pulse the size.

vec3 pal(float t) {
    return 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + t));
}

void main() {
    vec2 uv = (vUV.st - 0.5) * vec2(uTime.y, 1.0);
    float inten = uCtl.x, organic = uCtl.z, hue = uCtl.w;
    float low = uAudio.x, beat = uAudio.w;
    float t = uTime.x;

    float size = 0.78 * (1.0 + 0.07 * beat + 0.04 * low);
    float ang = organic * 0.12 * sin(t * 0.9);
    uv.y += organic * 0.015 * sin(t * 1.3);
    uv = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * uv;
    vec2 tuv = uv / size + 0.5;

    vec4 c = texture(sTD2DInputs[0], tuv);
    float inside = step(0.0, tuv.x) * step(tuv.x, 1.0) * step(0.0, tuv.y) * step(tuv.y, 1.0);
    c *= inside;

    // tint only the light parts (the white base), keep the navy lines
    float light = smoothstep(0.5, 0.9, dot(c.rgb, vec3(0.333)));
    vec3 tint = mix(vec3(1.0), pal(hue) * 1.1, smoothstep(0.0, 0.03, hue));
    vec3 col = c.rgb * mix(vec3(1.0), tint, light);
    col *= 0.3 + inten * (1.0 + 0.4 * beat);

    float a = c.a;
    col = clamp(col, 0.0, 1.0) * a;
    fragColor = vec4(col, a);
}
