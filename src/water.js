// 湖水：平面镜像反射（虚拟相机）+ 碎金高光 + 岸边泡沫 + 浅深渐变
import * as THREE from 'three';
import { GLSL_NOISE } from './glsl.js';
import { WORLD, WATER_Y } from './world.js';

export function createWater(world, shared) {
  const rt = new THREE.WebGLRenderTarget(8, 8, {
    type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
  });
  const vCam = new THREE.PerspectiveCamera();
  const texMat = new THREE.Matrix4();

  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      tReflect: { value: rt.texture }, tHeight: { value: world.tHeight },
      uTime: shared.uTime, uSun: shared.uSunDir, uSunCol: shared.uSunCol,
      uFogCol: shared.uFogCol, uFogDensity: shared.uFogDensity,
      uUvScale: { value: world.uvScale }, uUvOffset: { value: world.uvOffset },
      uTexMat: { value: texMat },
    },
    vertexShader: /* glsl */ `
      uniform mat4 uTexMat;
      varying vec3 vW; varying vec4 vRefl;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz; vRefl = uTexMat * w;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tReflect, tHeight;
      uniform float uTime, uFogDensity;
      uniform vec3 uSun, uSunCol, uFogCol;
      uniform float uUvScale, uUvOffset;      varying vec3 vW; varying vec4 vRefl;
      ${GLSL_NOISE}
      vec2 nlayer(vec2 p, float f, vec2 sp, float t){
        vec2 q = p*f + sp*t; float e = 0.4;
        float a = vnoise(q), b = vnoise(q+vec2(e,0.0)), c = vnoise(q+vec2(0.0,e));
        return vec2(b-a, c-a)/e;
      }
      void main(){
        vec2 p = vW.xz;
        float th = texture2D(tHeight, p*uUvScale + uUvOffset).r;
        float depth = max(-th, 0.0);
        vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
        float t = uTime;

        vec2 n2 = nlayer(p, 0.085, vec2(0.10,0.06), t)*0.55
                + nlayer(p, 0.22, vec2(-0.16,0.12), t)*0.30
                + nlayer(p, 0.58, vec2(0.22,-0.28), t)*0.16;
        float calm = 1.0/(1.0 + dist*0.006);
        vec3 N = normalize(vec3(-n2.x*0.11*calm, 1.0, -n2.y*0.11*calm));

        // 倒影
        vec2 ruv = vRefl.xy / max(vRefl.w, 1e-4);
        ruv += n2 * 0.011 * calm;
        vec3 refl = texture2D(tReflect, clamp(ruv, 0.002, 0.998)).rgb;

        float fres = 0.56 + 0.44*pow(1.0 - max(dot(V, N), 0.0), 2.5);
        vec3 body = mix(lin(vec3(0.34,0.78,0.72)), lin(vec3(0.08,0.38,0.56)), smoothstep(0.0, 7.0, depth));
        vec3 col = mix(body, refl, fres);

        // 阳光：宽泛光泽 + 碎金闪烁
        vec3 R = reflect(-V, N);
        float sd = max(dot(R, uSun), 0.0);
        float spec = pow(sd, 180.0)*1.3 + pow(sd, 16.0)*0.12;
        float sp = vnoise(p*6.3 + vec2(t*0.9, -t*0.7)) * vnoise(p*15.0 - vec2(t*1.2, t*0.8));
        float sparkle = smoothstep(0.44, 0.58, sp);
        vec2 sunXZ = normalize(uSun.xz);
        float toward = pow(max(dot(normalize(-V.xz), sunXZ), 0.0), 1.4);
        float glint = sparkle * (0.18 + 0.82*toward) * (0.35 + 0.65*fres) * (0.45 + 0.55*calm);
        col += uSunCol * spec + vec3(1.0,0.80,0.42) * glint * 1.05;

        // 泡沫
        float shore = 1.0 - smoothstep(0.0, 1.5, depth);
        float fn = vnoise(p*1.4 + vec2(t*0.25, t*0.18));
        float fn2 = vnoise(p*4.2 - vec2(t*0.4, t*0.3));
        float bands = 0.5 + 0.5*sin(depth*7.0 - t*1.3 + fn*5.0);
        float foam = shore * smoothstep(0.42, 0.78, fn*0.7 + bands*0.5);
        foam = max(foam, smoothstep(0.84, 1.0, shore) * (0.55 + 0.45*fn2));
        float fleck = smoothstep(0.84, 0.93, vnoise(p*0.85 + vec2(t*0.12, 0.0))*0.62 + fn2*0.42) * 0.22;
        col = mix(col, lin(vec3(0.96,0.985,1.0)), clamp(foam + fleck, 0.0, 1.0)*0.9);

        float ff = 1.0 - exp(-uFogDensity*uFogDensity*dist*dist);
        col = mix(col, uFogCol, ff);
        float alpha = smoothstep(0.0, 0.22, depth);
        gl_FragColor = vec4(col, alpha);
      }`,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(WORLD, WORLD, 1, 1).rotateX(-Math.PI / 2), mat);
  mesh.position.y = WATER_Y;
  mesh.renderOrder = 2;
  mesh.name = 'water';

  const camPos = new THREE.Vector3(), look = new THREE.Vector3(), target = new THREE.Vector3();
  const rot = new THREE.Matrix4(), plane = new THREE.Plane(), clip = new THREE.Vector4(), qv = new THREE.Vector4();
  const upN = new THREE.Vector3(0, 1, 0);

  function updateReflection(renderer, scene, camera, hideList, size, scale) {
    const k = scale || 0.6;
    rt.setSize(Math.max(8, Math.floor(size.x * k)), Math.max(8, Math.floor(size.y * k)));
    camPos.setFromMatrixPosition(camera.matrixWorld);
    if (camPos.y <= WATER_Y + 0.05) return;
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(camPos);
    target.set(look.x, 2 * WATER_Y - look.y, look.z);
    vCam.position.set(camPos.x, 2 * WATER_Y - camPos.y, camPos.z);
    vCam.up.set(0, 1, 0).applyMatrix4(rot).reflect(upN);
    vCam.lookAt(target);
    vCam.near = camera.near; vCam.far = camera.far;
    vCam.updateMatrixWorld();
    vCam.projectionMatrix.copy(camera.projectionMatrix);
    vCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);

    texMat.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    texMat.multiply(vCam.projectionMatrix);
    texMat.multiply(vCam.matrixWorldInverse);

    // 斜裁剪面：只保留水面以上的几何
    plane.set(upN, -WATER_Y);
    plane.applyMatrix4(vCam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const pm = vCam.projectionMatrix;
    qv.x = (Math.sign(clip.x) + pm.elements[8]) / pm.elements[0];
    qv.y = (Math.sign(clip.y) + pm.elements[9]) / pm.elements[5];
    qv.z = -1.0;
    qv.w = (1.0 + pm.elements[10]) / pm.elements[14];
    clip.multiplyScalar(2.0 / clip.dot(qv));
    pm.elements[2] = clip.x; pm.elements[6] = clip.y; pm.elements[10] = clip.z + 1.0 - 0.003; pm.elements[14] = clip.w;

    const vis = hideList.map((o) => o.visible);
    hideList.forEach((o) => (o.visible = false));
    mesh.visible = false;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, vCam);
    renderer.setRenderTarget(prev);
    mesh.visible = true;
    hideList.forEach((o, i) => (o.visible = vis[i]));
  }

  return { mesh, updateReflection, rt };
}
