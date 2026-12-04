#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uRes;
uniform int uStage;
uniform vec2 uDirection;
uniform float uDiffusion;
uniform float uDispersion;
uniform float uMoon;
uniform float uTime;
out vec4 outColor;

vec3 linearRGB(vec3 rgb) { return pow(max(rgb, vec3(0.0)), vec3(2.2)); }
float brightness(vec3 rgb) { return max(rgb.r, max(rgb.g, rgb.b)); }
// Preserve dim halo energy in the portable RGBA8 ping-pong textures.
vec3 packBloom(vec3 rgb) { return sqrt(max(rgb, vec3(0.0))); }
vec3 unpackBloom(vec3 rgb) { return rgb * rgb; }
vec3 brightPart(vec3 rgb) {
    const float threshold = .54, knee = .17;
    float peak = brightness(rgb);
    float soft = clamp(peak - threshold + knee, 0.0, 2.0 * knee);
    soft = soft * soft / (4.0 * knee);
    return rgb * max(peak - threshold, soft) / max(peak, .0001);
}

// A 4x4 box keeps even a one-pixel firefly in the quarter-resolution image.
// Alpha supplies crystal/reflection membership. Small unmasked bright points
// are admitted by local contrast; broad bright rock does not acquire a haze.
vec3 extractBright(vec2 uv) {
    vec2 texel = 1.0 / uRes;
    vec3 marked = vec3(0.0), unmarked = vec3(0.0);
    float peakMax = 0.0, peakMean = 0.0;
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
        vec2 offset = (vec2(float(x), float(y)) - 1.5) * texel;
        vec4 source = texture(uScene, uv + offset);
        vec3 rgb = linearRGB(source.rgb), bright = brightPart(rgb);
        float mask = clamp(source.a, 0.0, 1.0), peak = brightness(rgb);
        marked += bright * mask;
        unmarked += bright * (1.0 - mask);
        peakMax = max(peakMax, peak); peakMean += peak;
    }
    float point = smoothstep(.08, .30, peakMax - peakMean / 16.0);
    return (marked + unmarked * point) / 16.0;
}

vec3 blurBright(vec2 uv) {
    vec3 sum = vec3(0.0); float total = 0.0;
    const float sigma = 1.55;
    float radius = mix(.65, 1.45, clamp(uDiffusion, 0.0, 1.0));
    for (int i = -4; i <= 4; i++) {
        float x = float(i), weight = exp(-.5 * x * x / (sigma * sigma));
        sum += unpackBloom(texture(uScene, uv + uDirection * x * radius).rgb) * weight;
        total += weight;
    }
    return sum / total;
}

vec3 composite(vec2 uv) {
    vec2 texel = 1.0 / uRes;
    vec4 source = texture(uScene, uv);
    vec3 base = linearRGB(source.rgb);
    float angle = .48 + .24 * uMoon + .04 * sin(uTime * .025);
    vec2 direction = vec2(cos(angle), sin(angle));
    vec3 left = linearRGB(texture(uScene, uv - direction * texel).rgb);
    vec3 right = linearRGB(texture(uScene, uv + direction * texel).rgb);
    float peak = brightness(base);
    float edge = smoothstep(.025, .32, length(right - left));
    float isolatedPoint = smoothstep(.12, .38, peak - .5 * (brightness(left) + brightness(right))) * smoothstep(.60, .92, peak);
    float mask = clamp(max(source.a, isolatedPoint), 0.0, 1.0);
    float whiteCore = smoothstep(.76, .96, min(source.rgb.r, min(source.rgb.g, source.rgb.b)));
    float fringeWeight = mask * edge * smoothstep(.12, .68, peak) * (1.0 - whiteCore) * .65;
    vec2 offset = direction * texel * (1.4 * clamp(uDispersion, 0.0, 1.0));
    vec3 fringe = vec3(texture(uScene, uv + offset).r, source.g, texture(uScene, uv - offset).b);
    base = mix(base, linearRGB(fringe), fringeWeight);

    vec3 bloom = unpackBloom(texture(uBloom, uv).rgb);
    vec3 tint = mix(vec3(1.0, .985, .95), vec3(.96, .99, 1.025), clamp(uMoon, 0.0, 1.0));
    vec3 halo = clamp(bloom * tint * (.85 * clamp(uDiffusion, 0.0, 1.0)), vec3(0.0), vec3(.65));
    // Local additive light with highlight protection; zero extracted light
    // leaves every background pixel unchanged, including the black level.
    vec3 color = base + max(vec3(1.0) - base, vec3(0.0)) * halo;
    return pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));
}

void main() {
    vec2 size = uStage == 2 ? uRes : ceil(uRes * .25);
    vec2 uv = gl_FragCoord.xy / max(size, vec2(1.0));
    vec3 rgb;
    if (uStage == 0) rgb = packBloom(extractBright(uv));
    else if (uStage == 1) rgb = packBloom(blurBright(uv));
    else rgb = composite(uv);
    outColor = vec4(rgb, 1.0);
}
