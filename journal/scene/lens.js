import { T } from './craft.js'

// Focus the desk without blurring the UI. The circle of confusion is a
// function of the view-space depth, so changing the viewpoint reveals real parallax.
export function lens(renderer, low) {
  if (!renderer.capabilities.isWebGL2 || !renderer.extensions.has('EXT_color_buffer_float'))
    return (scene, camera) => renderer.render(scene, camera)

  // Both paths stay in linear HDR. Keep buffers alive across gestures so a
  // camera move never resizes the canvas or recompiles the entire room.
  const target = (samples) =>
    new T.WebGLRenderTarget(1, 1, {
      type: T.HalfFloatType,
      depthTexture: new T.DepthTexture(1, 1),
      samples: Math.min(samples, renderer.capabilities.maxSamples),
    })
  const still = target(low ? 0 : 4)
  const motion = target(0)
  const pass = new T.Scene(),
    screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const uniforms = {
    colorMap: { value: null },
    depthMap: { value: null },
    moving: { value: false },
    reading: { value: 0 },
    resolution: { value: new T.Vector2() },
    focus: { value: 1.9 },
    aperture: { value: 1 },
    clip: { value: new T.Vector2() },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 vUv;
      void main(){ vUv=uv;gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: `
      uniform sampler2D colorMap,depthMap;
      uniform vec2 resolution,clip;
      uniform float focus,aperture,reading;
      uniform bool moving;
      varying vec2 vUv;
      float distanceAt(vec2 p){
        float d=texture2D(depthMap,p).x;
        return clip.x*clip.y/(clip.y-d*(clip.y-clip.x));
      }
      void main(){
        if(reading>=1.){
          gl_FragColor=texture2D(colorMap,vUv);
          #include <colorspace_fragment>
          return;
        }
        float depth=distanceAt(vUv);
        float blur=clamp(abs(1.-focus/depth)*aperture-.48,0.,5.25)*resolution.y/900.;
        vec3 rgb=texture2D(colorMap,vUv).rgb;
        if(moving && blur>.65){
          vec2 d=vec2(.65,-.65)*min(blur,2.4)/resolution;
          rgb=(rgb*2.+texture2D(colorMap,vUv+d).rgb+texture2D(colorMap,vUv-d).rgb
            +texture2D(colorMap,vUv+d*vec2(1.,-1.)).rgb+texture2D(colorMap,vUv-d*vec2(1.,-1.)).rgb)/6.;
        }else if(!moving && blur>.44){
          float weight=1.;
          vec2 axis=vec2(1.,0.);
          for(int j=1;j<=14;j++){
            axis=mat2(-.73737,.67549,-.67549,-.73737)*axis;
            vec2 at=vUv+axis*sqrt(float(j)/14.)*blur/resolution;
            float k=smoothstep(-.12,-.018,distanceAt(at)-depth);
            rgb+=texture2D(colorMap,at).rgb*k;
            weight+=k;
          }
          rgb/=weight;
        }
        vec2 delta=vUv-.5;
        vec3 source=rgb;
        rgb*=1.035-.38*dot(delta,delta);
        gl_FragColor=vec4(rgb,1.);
        #include <tonemapping_fragment>
        // Preserve the authored paper whites and photo colours in reading mode.
        gl_FragColor.rgb=mix(gl_FragColor.rgb,source,reading);
        #include <colorspace_fragment>
      }`,
  })
  pass.add(new T.Mesh(new T.PlaneGeometry(2, 2), material))
  const expose = (scene, cam, focus, opened, moving) => {
    const res = renderer.getDrawingBufferSize(uniforms.resolution.value)
    const target = moving ? motion : still
    const scale = moving ? Math.min(1, Math.sqrt((low ? 310000 : 575000) / (res.x * res.y))) : 1
    res.set(Math.max(1, Math.round(res.x * scale)), Math.max(1, Math.round(res.y * scale)))
    target.setSize(res.x, res.y)
    uniforms.colorMap.value = target.texture
    uniforms.depthMap.value = target.depthTexture
    uniforms.moving.value = moving
    uniforms.reading.value = T.MathUtils.smoothstep(opened, 0.85, 1)
    uniforms.clip.value.set(cam.near, cam.far)
    uniforms.focus.value = focus
    uniforms.aperture.value = T.MathUtils.clamp(9.4 / focus, 1.6, 5.5) * (1 - opened)
    renderer.setRenderTarget(target)
    renderer.render(scene, cam)
    renderer.setRenderTarget(null)
    renderer.render(pass, screen)
  }
  expose.warm = (scene, cam) => {
    // Match the linear output and light set of the actual pass. Warming the
    // default framebuffer here would compile a second set of ACES shaders.
    renderer.setRenderTarget(motion)
    try {
      renderer.compileAsync(scene, cam)
    } finally {
      renderer.setRenderTarget(null)
    }
  }
  return expose
}
