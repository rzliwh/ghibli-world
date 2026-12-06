// 后期处理：油画/水彩笔触（Kuwahara）+ 柔光泛光 + 色彩分级
import * as THREE from 'three';
import { GLSL_NOISE } from './glsl.js';

export function createPost(renderer) {
  const floatOK = renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
  const type = floatOK ? THREE.HalfFloatType : THREE.UnsignedByteType;

  const rtScene = new THREE.WebGLRenderTarget(8, 8, { type, samples: 4, depthBuffer: true });
  const rtA = new THREE.WebGLRenderTarget(8, 8, { type, depthBuffer: false });
  const rtB = new THREE.WebGLRenderTarget(8, 8, { type, depthBuffer: false });

  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);

  const vs = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

  const brightMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { tScene: { value: rtScene.texture } },
    vertexShader: vs,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tScene, vUv).rgb;
        float l = max(c.r, max(c.g, c.b));
        gl_FragColor = vec4(c * smoothstep(0.82, 1.7, l), 1.0);
      }`,
  });

  const blurMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
    vertexShader: vs,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
        c += (texture2D(tSrc, vUv + uDir*1.3846).rgb + texture2D(tSrc, vUv - uDir*1.3846).rgb) * 0.316216;
        c += (texture2D(tSrc, vUv + uDir*3.2308).rgb + texture2D(tSrc, vUv - uDir*3.2308).rgb) * 0.070270;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });

  const finalMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: {
      tScene: { value: rtScene.texture }, tBloom: { value: rtA.texture },
      uTexel: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() },
      uPaint: { value: 1.0 }, uBloom: { value: 0.42 }, uExposure: { value: 1.1 }, uSat: { value: 1.2 },
    },
    vertexShader: vs,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene, tBloom;
      uniform vec2 uTexel, uRes;
      uniform float uPaint, uBloom, uExposure, uSat;
      varying vec2 vUv;
      ${GLSL_NOISE}
      vec3 S(vec2 uv){ return texture2D(tScene, uv).rgb; }
      void main(){
        vec2 uv = vUv;
        float pr = uPaint * uRes.y / 1080.0 * 2.3;
        // 笔触抖动：让边缘有轻微的手绘波动
        vec2 w = vec2(vnoise(uv*uRes*0.011), vnoise(uv*uRes*0.011 + 31.7)) - 0.5;
        uv += w * uTexel * 2.2 * uPaint;

        vec3 m0 = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), m3 = vec3(0.0);
        vec3 s0 = vec3(0.0), s1 = vec3(0.0), s2 = vec3(0.0), s3 = vec3(0.0);
        for (int i = 0; i < 2; i++) {
          for (int j = 0; j < 2; j++) {
            vec2 o = vec2(float(i), float(j)) * pr * uTexel;
            vec3 c;
            c = S(uv + o);                 m0 += c; s0 += c*c;
            c = S(uv + vec2(-o.x, o.y));   m1 += c; s1 += c*c;
            c = S(uv + vec2(-o.x, -o.y));  m2 += c; s2 += c*c;
            c = S(uv + vec2(o.x, -o.y));   m3 += c; s3 += c*c;
          }
        }
        m0 *= 0.25; m1 *= 0.25; m2 *= 0.25; m3 *= 0.25;
        vec3 v0 = abs(s0*0.25 - m0*m0), v1 = abs(s1*0.25 - m1*m1), v2 = abs(s2*0.25 - m2*m2), v3 = abs(s3*0.25 - m3*m3);
        float f0 = v0.r + v0.g + v0.b, f1 = v1.r + v1.g + v1.b, f2 = v2.r + v2.g + v2.b, f3 = v3.r + v3.g + v3.b;
        vec3 col = m0; float mv = f0;
        if (f1 < mv) { col = m1; mv = f1; }
        if (f2 < mv) { col = m2; mv = f2; }
        if (f3 < mv) { col = m3; mv = f3; }
        // 轻微柔化，保留一点体积模糊感
        vec3 soft = (m0 + m1 + m2 + m3) * 0.25;
        col = mix(col, soft, 0.22 * uPaint);

        col += texture2D(tBloom, vUv).rgb * uBloom;
        col *= uExposure;
        vec3 hi = max(col - 0.72, 0.0);
        col = min(col, 0.72) + 0.28*(1.0 - exp(-hi/0.28*0.95));
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(l), col, uSat);
        col *= vec3(1.02, 1.0, 0.965);
        col = pow(max(col, 0.0), vec3(1.0/2.2));
        float vg = length(vUv - 0.5);
        col *= 1.0 - 0.16*pow(vg*1.3, 2.6);
        col += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });

  function setSamples(n) {
    if (rtScene.samples !== n) { rtScene.samples = n; rtScene.dispose(); }
  }

  function setSize(w, h) {
    rtScene.setSize(w, h);
    const bw = Math.max(4, Math.floor(w / 4)), bh = Math.max(4, Math.floor(h / 4));
    rtA.setSize(bw, bh); rtB.setSize(bw, bh);
    finalMat.uniforms.uTexel.value.set(1 / w, 1 / h);
    finalMat.uniforms.uRes.value.set(w, h);
    blurMat.uniforms.uDir.value.set(1 / bw, 1 / bh);
  }

  function render(scene3d, camera) {
    renderer.setRenderTarget(rtScene);
    renderer.render(scene3d, camera);

    quad.material = brightMat;
    renderer.setRenderTarget(rtA);
    renderer.render(scene, cam);

    quad.material = blurMat;
    blurMat.uniforms.tSrc.value = rtA.texture;
    blurMat.uniforms.uDir.value.set(1.6 / rtA.width, 0);
    renderer.setRenderTarget(rtB);
    renderer.render(scene, cam);

    blurMat.uniforms.tSrc.value = rtB.texture;
    blurMat.uniforms.uDir.value.set(0, 1.6 / rtA.height);
    renderer.setRenderTarget(rtA);
    renderer.render(scene, cam);

    quad.material = finalMat;
    renderer.setRenderTarget(null);
    renderer.render(scene, cam);
  }

  return { setSize, setSamples, render, finalMat, rtScene };
}
