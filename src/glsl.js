// 共享 GLSL 片段与材质补丁工具
export const GLSL_NOISE = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1.0,0.0)), u.x),
             mix(hash12(i+vec2(0.0,1.0)), hash12(i+vec2(1.0,1.0)), u.x), u.y);
}
float hash13(vec3 p3){ p3 = fract(p3*0.1031); p3 += dot(p3, p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p);
  vec3 u = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash13(i), hash13(i+vec3(1.0,0.0,0.0)), u.x),
                 mix(hash13(i+vec3(0.0,1.0,0.0)), hash13(i+vec3(1.0,1.0,0.0)), u.x), u.y),
             mix(mix(hash13(i+vec3(0.0,0.0,1.0)), hash13(i+vec3(1.0,0.0,1.0)), u.x),
                 mix(hash13(i+vec3(0.0,1.0,1.0)), hash13(i+vec3(1.0,1.0,1.0)), u.x), u.y), u.z);
}
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
// 细胞噪声：返回 (F1, F2, 单元随机值)
vec3 worley(vec2 p){
  vec2 i = floor(p), f = fract(p);
  float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = hash22(i + g);
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = i + g; } else if (d < d2) { d2 = d; }
  }
  return vec3(sqrt(d1), sqrt(d2), hash12(id));
}
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
`;

// 给内置材质打补丁（保留 three 的光照 / 阴影 / 雾）
export function patch(mat, o) {
  mat.onBeforeCompile = (sh) => {
    if (o.uniforms) Object.assign(sh.uniforms, o.uniforms);
    let vs = sh.vertexShader, fs = sh.fragmentShader;
    if (o.vpars) vs = vs.replace('#include <common>', '#include <common>\n' + o.vpars);
    if (o.vnormal) vs = vs.replace('#include <beginnormal_vertex>', o.vnormal);
    if (o.vbegin) vs = vs.replace('#include <begin_vertex>', o.vbegin);
    if (o.fpars) fs = fs.replace('#include <common>', '#include <common>\n' + o.fpars);
    if (o.fmap) fs = fs.replace('#include <map_fragment>', '#include <map_fragment>\n' + o.fmap);
    if (o.fcolor) fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\n' + o.fcolor);
    if (o.fnormal) fs = fs.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + o.fnormal);
    if (o.femis) fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + o.femis);
    sh.vertexShader = vs; sh.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => o.key;
  return mat;
}
