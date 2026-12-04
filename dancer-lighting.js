(function(root){
  const vertexSource=`
    precision mediump float;
    attribute vec3 position;
    attribute vec3 normal;
    attribute vec3 color;
    attribute vec2 material;
    uniform vec2 camera;
    varying vec3 point;
    varying vec3 surface;
    varying vec3 pigment;
    varying vec2 finish;
    void main() {
      point = position;
      surface = normal;
      pigment = color;
      finish = material;
      float elevation = position.y * camera.y - position.z * camera.x;
      float depth = dot(position, vec3(0.0, camera.x, camera.y));
      gl_Position = vec4(position.x / 2.08, (elevation - 0.60) / 1.86, -depth / 4.0, 1.0);
    }`;

  const fragmentSource=`
    precision mediump float;
    uniform vec2 camera;
    varying vec3 point;
    varying vec3 surface;
    varying vec3 pigment;
    varying vec2 finish;
    void main() {
      vec3 n = normalize(surface);
      vec3 view = vec3(0.0, camera.x, camera.y);
      vec3 key = normalize(vec3(-0.54, 0.78, 0.58));
      vec3 back = normalize(vec3(0.62, 0.40, -0.68));
      float lit = max(0.0, dot(n, key));
      float bounce = max(0.0, dot(n, vec3(0.4, 0.10, 0.9)));
      float edge = pow(1.0 - max(0.0, dot(n, view)), 2.1) * max(0.0, dot(n, back));
      float spec = pow(max(0.0, dot(n, normalize(key + view))), finish.x);
      float cloth = step(0.42, finish.y) * (1.0 - step(0.77, finish.y));
      float folds = sin(point.y * 86.0 + sin(point.x * 33.0 + point.z * 22.0)) * cloth;
      vec3 tone = pigment * (0.57 + lit * 0.46 + bounce * 0.11 + folds * 0.014);
      tone += vec3(1.0, 0.88, 0.73) * spec * finish.y * 0.38;
      tone += vec3(0.58, 0.70, 0.90) * edge * (0.09 + finish.y * 0.12);
      gl_FragColor = vec4(tone, 1.0);
    }`;

  function create(){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=512;
    const gl=canvas.getContext('webgl',{
      alpha:true,antialias:true,depth:true,premultipliedAlpha:true,
      powerPreference:'high-performance'
    });
    if(!gl)return null;
    const program=gl.createProgram();
    for(const [type,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))return null;
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
    gl.useProgram(program);
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for(const [name,size,offset] of [['position',3,0],['normal',3,3],['color',3,6],['material',2,9]]){
      const index=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index,size,gl.FLOAT,false,44,offset*4);
    }
    const camera=gl.getUniformLocation(program,'camera');
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.clearColor(0,0,0,0);
    return {
      available:()=>!gl.isContextLost(),
      draw(ctx,origin,scale,pitch,rise,quality,vertices){
        const resolution=quality?512:192;
        gl.viewport(0,0,resolution,resolution);
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.uniform2f(camera,pitch,rise);
        gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLES,0,vertices.length/11);
        ctx.drawImage(canvas,0,512-resolution,resolution,resolution,
          origin[0]-2.08*scale,origin[1]-2.46*scale,4.16*scale,3.72*scale);
      }
    };
  }

  root.WaltzDancerLighting={create};
})(globalThis);
