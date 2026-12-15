import { Filter, GlProgram, GpuProgram, UniformGroup, defaultFilterVert } from 'pixi.js';

/**
 * 輕量對比自適應銳化（Contrast Adaptive Sharpening, CAS）片元著色器（GLSL ES 3.00）。
 * 採用 5-tap 十字鄰域採樣，僅對中低對比邊緣進行自適應細節強化：
 * - 平滑底色區域幾乎零增益（避免放大底圖噪點）
 * - 高對比硬邊自動衰減權重（避免過度銳化白邊／光暈）
 * - 自動處理預乘 Alpha，並透過 uInputClamp 防止採樣越界
 */
const CAS_FRAGMENT_GLSL = `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform highp vec4 uInputPixel;
uniform vec4 uInputClamp;
uniform float uSharpness;

vec3 unpremultiply(vec4 c) {
    return c.a > 0.0001 ? (c.rgb / c.a) : vec3(0.0);
}

void main() {
    vec4 centerSample = texture(uTexture, vTextureCoord);
    if (uSharpness <= 0.001) {
        finalColor = centerSample;
        return;
    }

    vec2 px = uInputPixel.zw * 1.15;
    vec2 uvB = clamp(vTextureCoord + vec2(0.0, -px.y), uInputClamp.xy, uInputClamp.zw);
    vec2 uvD = clamp(vTextureCoord + vec2(-px.x, 0.0), uInputClamp.xy, uInputClamp.zw);
    vec2 uvF = clamp(vTextureCoord + vec2(px.x, 0.0), uInputClamp.xy, uInputClamp.zw);
    vec2 uvH = clamp(vTextureCoord + vec2(0.0, px.y), uInputClamp.xy, uInputClamp.zw);

    vec3 e = unpremultiply(centerSample);
    vec3 b = unpremultiply(texture(uTexture, uvB));
    vec3 d = unpremultiply(texture(uTexture, uvD));
    vec3 f = unpremultiply(texture(uTexture, uvF));
    vec3 h = unpremultiply(texture(uTexture, uvH));

    // 計算 5-tap 局部最小與最大亮度範圍
    vec3 mnRGB = min(min(min(d, e), min(f, b)), h);
    vec3 mxRGB = max(max(max(d, e), max(f, b)), h);

    // 對比自適應衰減：低對比紋理適度強化，極高對比邊緣抑制振鈴
    vec3 rcpMx = 1.0 / max(mxRGB, vec3(0.0001));
    vec3 ampRGB = clamp(min(mnRGB, 2.0 - mxRGB) * rcpMx, 0.0, 1.0);
    ampRGB = sqrt(ampRGB);

    float peak = -0.165 * clamp(uSharpness, 0.0, 1.0);
    vec3 wRGB = ampRGB * peak;
    vec3 denom = max(vec3(0.18), 1.0 + 4.0 * wRGB);
    vec3 sharpened = clamp((e + (b + d + f + h) * wRGB) / denom, 0.0, 1.0);

    finalColor = vec4(sharpened * centerSample.a, centerSample.a);
}
`;

/**
 * 同步提供 WebGPU WGSL 版本，確保在 WebGPU 後端亦能無縫執行。
 */
const CAS_WGSL = `
struct GlobalFilterUniforms {
  uInputSize:vec4<f32>,
  uInputPixel:vec4<f32>,
  uInputClamp:vec4<f32>,
  uOutputFrame:vec4<f32>,
  uGlobalFrame:vec4<f32>,
  uOutputTexture:vec4<f32>,
};

struct CasUniforms {
  uSharpness:f32,
};

@group(0) @binding(0) var<uniform> gfu: GlobalFilterUniforms;
@group(0) @binding(1) var uTexture: texture_2d<f32>;
@group(0) @binding(2) var uSampler: sampler;

@group(1) @binding(0) var<uniform> casUniforms: CasUniforms;

struct VSOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

fn filterVertexPosition(aPosition: vec2<f32>) -> vec4<f32> {
  var position = aPosition * gfu.uOutputFrame.zw + gfu.uOutputFrame.xy;
  position.x = position.x * (2.0 / gfu.uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * gfu.uOutputTexture.z / gfu.uOutputTexture.y) - gfu.uOutputTexture.z;
  return vec4<f32>(position, 0.0, 1.0);
}

fn filterTextureCoord(aPosition: vec2<f32>) -> vec2<f32> {
  return aPosition * (gfu.uOutputFrame.zw * gfu.uInputSize.zw);
}

@vertex
fn mainVertex(@location(0) aPosition: vec2<f32>) -> VSOutput {
  return VSOutput(
    filterVertexPosition(aPosition),
    filterTextureCoord(aPosition),
  );
}

fn unpremultiply(c: vec4<f32>) -> vec3<f32> {
  if (c.a > 0.0001) {
    return c.rgb / c.a;
  }
  return vec3<f32>(0.0, 0.0, 0.0);
}

@fragment
fn mainFragment(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  let centerSample = textureSample(uTexture, uSampler, uv);
  let sharpness = clamp(casUniforms.uSharpness, 0.0, 1.0);
  if (sharpness <= 0.001) {
    return centerSample;
  }

  let px = gfu.uInputPixel.zw * 1.15;
  let uvB = clamp(uv + vec2<f32>(0.0, -px.y), gfu.uInputClamp.xy, gfu.uInputClamp.zw);
  let uvD = clamp(uv + vec2<f32>(-px.x, 0.0), gfu.uInputClamp.xy, gfu.uInputClamp.zw);
  let uvF = clamp(uv + vec2<f32>(px.x, 0.0), gfu.uInputClamp.xy, gfu.uInputClamp.zw);
  let uvH = clamp(uv + vec2<f32>(0.0, px.y), gfu.uInputClamp.xy, gfu.uInputClamp.zw);

  let e = unpremultiply(centerSample);
  let b = unpremultiply(textureSample(uTexture, uSampler, uvB));
  let d = unpremultiply(textureSample(uTexture, uSampler, uvD));
  let f = unpremultiply(textureSample(uTexture, uSampler, uvF));
  let h = unpremultiply(textureSample(uTexture, uSampler, uvH));

  let mnRGB = min(min(min(d, e), min(f, b)), h);
  let mxRGB = max(max(max(d, e), max(f, b)), h);

  let rcpMx = vec3<f32>(1.0) / max(mxRGB, vec3<f32>(0.0001));
  let ampRGB = sqrt(clamp(min(mnRGB, vec3<f32>(2.0) - mxRGB) * rcpMx, vec3<f32>(0.0), vec3<f32>(1.0)));

  let peak = -0.165 * sharpness;
  let wRGB = ampRGB * peak;
  let denom = max(vec3<f32>(0.18), vec3<f32>(1.0) + 4.0 * wRGB);
  let sharpened = clamp((e + (b + d + f + h) * wRGB) / denom, vec3<f32>(0.0), vec3<f32>(1.0));

  return vec4<f32>(sharpened * centerSample.a, centerSample.a);
}
`;

export class CasSharpenFilter extends Filter {
  constructor(sharpness = 0.52) {
    const glProgram = GlProgram.from({
      vertex: defaultFilterVert,
      fragment: CAS_FRAGMENT_GLSL,
      name: 'cas-sharpen-filter',
    });
    const gpuProgram = GpuProgram.from({
      vertex: {
        source: CAS_WGSL,
        entryPoint: 'mainVertex',
      },
      fragment: {
        source: CAS_WGSL,
        entryPoint: 'mainFragment',
      },
    });
    super({
      glProgram,
      gpuProgram,
      resolution: 'inherit',
      antialias: 'inherit',
      padding: 0,
      clipToViewport: true,
      resources: {
        casUniforms: new UniformGroup({
          uSharpness: { value: sharpness, type: 'f32' },
        }),
      },
    });
  }

  get sharpness(): number {
    return (this.resources.casUniforms as UniformGroup).uniforms.uSharpness as number;
  }

  set sharpness(value: number) {
    (this.resources.casUniforms as UniformGroup).uniforms.uSharpness = Math.max(
      0,
      Math.min(1, value),
    );
  }
}

export function createCasSharpenFilter(sharpness = 0.52): CasSharpenFilter | null {
  try {
    return new CasSharpenFilter(sharpness);
  } catch {
    return null;
  }
}
