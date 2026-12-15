const canvas = document.querySelector('#field');
const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
const activity = document.querySelector('#activity');
if (!gl) {
  activity.textContent = 'WebGL is unavailable in this browser.';
  throw Error('WebGL unavailable');
}
const vertex = `
attribute vec3 sphere, torus, attractor;
attribute vec3 style;
uniform vec3 weights;
uniform float time, aspect, scale, energy, failure;
varying vec3 tint;
varying float opacity;
void main(){
  float id=style.x, trail=style.y, kind=style.z;
  float t=time-trail*.24;
  vec3 p=sphere*weights.x+torus*weights.y+attractor*weights.z;
  p *= 1.+(.035+.075*energy)*sin(id*29.+t*1.4+length(p));
  p += .08*energy*vec3(sin(id*20.+t),sin(id*31.-t),cos(id*39.+t));
  float a=t*.25, b=.36+.13*sin(t*.21);
  p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz;
  p.yz=mat2(cos(b),-sin(b),sin(b),cos(b))*p.yz;
  float perspective=5.1/(5.1-p.z);
  vec2 xy=p.xy*perspective*.69*min(1.,aspect*.86);
  gl_Position=vec4(xy.x/aspect+max(0.,min(.12,(aspect-.9)*.15)),xy.y+.01,0.,1.);
  float bright=clamp(.5+p.z*.28,.16,1.);
  vec3 cold=mix(vec3(.19,.43,1.),vec3(.52,1.,.85),sin(id*11.+t*.23)*.5+.5);
  tint=mix(cold,vec3(1.,.48,.30),failure*.62);
  opacity=(.23+bright*.70)*(1.-trail*.70)*(kind>.5?.78:1.);
  gl_PointSize=scale*(kind>.5 ? 2.2 : 3.+5.*pow(fract(id*131.17),6.))*(.8+perspective*.3);
}`;
const fragment = `
precision mediump float;
varying vec3 tint;
varying float opacity;
void main(){
  float r=length(gl_PointCoord-.5)*2.;
  float core=exp(-r*r*12.);
  float halo=exp(-r*r*3.6)*(1.-smoothstep(.7,1.,r));
  gl_FragColor=vec4(mix(tint,vec3(.92,1.,1.),core*.66),opacity*(core*.92+halo*.51));
}`;
function shader(type, code) {
  const object = gl.createShader(type);
  gl.shaderSource(object, code); gl.compileShader(object);
  if (!gl.getShaderParameter(object, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(object));
  return object;
}
const pipeline = gl.createProgram();
gl.attachShader(pipeline, shader(gl.VERTEX_SHADER, vertex));
gl.attachShader(pipeline, shader(gl.FRAGMENT_SHADER, fragment));
gl.linkProgram(pipeline);
if (!gl.getProgramParameter(pipeline, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pipeline));
gl.useProgram(pipeline);
const uniforms = Object.fromEntries(['weights','time','aspect','scale','energy','failure'].map(name => [name, gl.getUniformLocation(pipeline,name)]));
gl.enable(gl.BLEND);
gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

const points = [];
const count = 2800;
const tau = Math.PI * 2;
const golden = Math.PI * (3 - Math.sqrt(5));
let x=.1,y=0,z=0;
function lorenz() {
  const dx=10*(y-x), dy=x*(28-z)-y, dz=x*y-8*z/3;
  x+=dx*.004; y+=dy*.004; z+=dz*.004;
  return [x*.065,(z-25)*.066,y*.046];
}
for(let i=0;i<500;i++) lorenz();
for(let i=0;i<count;i++){
  const id = i/count;
  const height = 1-2*(i+.5)/count;
  const radius = Math.sqrt(1-height*height);
  const a = i*golden;
  const b = tau*((i*.754877666)%1);
  const sphere = [radius*Math.cos(a),height,radius*Math.sin(a)].map(v=>v*(.90+.17*Math.sin(i*53.17)**2));
  const torus = [(1+.35*Math.cos(b))*Math.cos(a), .35*Math.sin(b), (1+.35*Math.cos(b))*Math.sin(a)];
  const attractor = lorenz();
  points.push(...sphere,...torus,...attractor,id,0,0);
  if(i%4===0) points.push(...sphere,...torus,...attractor,id,.8,0);
}
for(let ring=0;ring<5;ring++){
  for(let i=0;i<230;i++){
    const a=tau*i/230;
    const axial=(ring-2)*.11;
    const r=1.18+ring*.12;
    const p=[r*Math.cos(a),axial+.36*Math.sin(a+ring*.8),r*Math.sin(a)];
    const q=[r*Math.cos(a),axial+.055*Math.sin(a*6),r*Math.sin(a)];
    points.push(...p,...q,...p,(ring*230+i)/1150,0,1);
  }
}
const geometry=gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, geometry);
gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(points),gl.STATIC_DRAW);
['sphere','torus','attractor','style'].forEach((name,index)=>{
  const location=gl.getAttribLocation(pipeline,name);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location,3,gl.FLOAT,false,48,index*12);
});
const measurements = { draws: 0, motionSeconds: 0, shapes: [1,0,0], intervals: [], submit: [], gpu: [], state: 'idle', events: 0 };
let gpuTimer, query, nextReport = 0;
if(new URLSearchParams(location.search).has('measure')) {
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  measurements.renderer = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  window.fieldMeasurements = measurements;
  gpuTimer = gl.getExtension('EXT_disjoint_timer_query');
}
const weights=[1,0,0], velocity=[0,0,0];
const shapeButtons=[...document.querySelectorAll('[data-shape]')];
const ecoToggle=document.querySelector('#eco'), pauseToggle=document.querySelector('#pause');
let auto=true, shape=0, energy=0, failure=0, eco=false, paused=false, clock=0, lastFrame=0, nextShape=7, until=0, frame=null;
let recording, activeSince = -10, pendingCompletion = false;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
function resize(){
  const ratio=Math.min(1, (eco?650:1050)/canvas.clientWidth, (eco?380:660)/canvas.clientHeight);
  canvas.width=Math.max(1,Math.round(canvas.clientWidth*ratio));
  canvas.height=Math.max(1,Math.round(canvas.clientHeight*ratio));
  gl.viewport(0,0,canvas.width,canvas.height);
  gl.uniform1f(uniforms.aspect,canvas.width/canvas.height);
  gl.uniform1f(uniforms.scale,Math.max(.68,canvas.height/620));
}
function select(value){
  if(value==='auto'){auto=true;nextShape=clock+5;}
  else {auto=false;shape=Number(value);}
  for(const button of shapeButtons) button.setAttribute('aria-pressed', String(button.dataset.shape===value));
}
for(const button of shapeButtons) button.onclick=()=>select(button.dataset.shape);
ecoToggle.onclick=()=>{eco=!eco;ecoToggle.setAttribute('aria-pressed',String(eco));resize();if(paused) draw();};
function animationMode(value) {
  paused=value; pauseToggle.setAttribute('aria-pressed',String(paused)); pauseToggle.textContent=paused?'Resume':'Pause';
  syncClock();
}
pauseToggle.onclick=()=>animationMode(!paused);
function draw() {
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform3fv(uniforms.weights,weights);
  gl.uniform1f(uniforms.time,clock);
  gl.uniform1f(uniforms.energy,energy);
  gl.uniform1f(uniforms.failure,failure);
  gl.drawArrays(gl.POINTS,0,points.length/12);
}
function recordFrame() {
  if (!recording) return;
  const { surface, context, background } = recording;
  context.fillStyle=background; context.fillRect(0,0,surface.width,surface.height);
  context.drawImage(canvas,0,0,surface.width,surface.height);
  context.font='13px Consolas'; context.fillStyle='#a1fce4';
  context.fillText('INDRO / FIELD',22,27);
  context.fillText(activity.textContent,22,surface.height-24);
}
const recordButton=document.querySelector('#record');
if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) recordButton.hidden=true;
recordButton.onclick=()=>{
  if(recording){recording.media.stop();return;}
  const surface=document.createElement('canvas'); surface.width=960; surface.height=540;
  const context=surface.getContext('2d');
  const background=context.createRadialGradient(570,245,0,570,245,510);
  background.addColorStop(0,'#12303a'); background.addColorStop(.45,'#0b1624'); background.addColorStop(1,'#060910');
  const mediaStream=surface.captureStream(24);
  const media=new MediaRecorder(mediaStream,{videoBitsPerSecond:2000000});
  const chunks=[];
  media.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
  media.onstop=()=>{
    mediaStream.getTracks().forEach(track=>track.stop()); recording=null; recordButton.textContent='Record';
    const url=URL.createObjectURL(new Blob(chunks,{type:media.mimeType}));
    const link=document.createElement('a'); link.href=url; link.download='indro-field.webm'; link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  recording={surface,context,background,media};
  recordButton.textContent='Save'; media.start(); recordFrame();
};
function animate(timestamp){
  frame=requestAnimationFrame(animate);
  const elapsed=timestamp-lastFrame;
  if(lastFrame && elapsed<1000/(eco?20:30)-2) return;
  const start=performance.now(), dt=lastFrame?Math.min(elapsed/1000,.05):0;
  lastFrame=timestamp; clock+=dt;
  if(pendingCompletion && clock-activeSince>=1.0){pendingCompletion=false; react('complete');}
  if(clock>=until && measurements.state!=='idle'){measurements.state='idle';activity.textContent='Ambient orbit';}
  if(auto && clock>=nextShape){shape=(shape+1)%3;nextShape=clock+7;}
  for(let i=0;i<3;i++){
    velocity[i]=(velocity[i]+((i===shape?1:0)-weights[i])*12*dt)*Math.exp(-4.5*dt);
    weights[i]+=velocity[i]*dt;
  }
  energy*=Math.exp(-dt*1.1); failure*=Math.exp(-dt*.65);
  if(query && gpuTimer.getQueryObjectEXT(query,gpuTimer.QUERY_RESULT_AVAILABLE_EXT)){
    if(!gl.getParameter(gpuTimer.GPU_DISJOINT_EXT)){
      measurements.gpu.push(gpuTimer.getQueryObjectEXT(query,gpuTimer.QUERY_RESULT_EXT)/1e6);
      if(measurements.gpu.length>120) measurements.gpu.shift();
    }
    gpuTimer.deleteQueryEXT(query); query=null;
  }
  const timeGpu=gpuTimer && !query && measurements.draws%10===0;
  if(timeGpu){query=gpuTimer.createQueryEXT();gpuTimer.beginQueryEXT(gpuTimer.TIME_ELAPSED_EXT,query);}
  draw();
  if(timeGpu) gpuTimer.endQueryEXT(gpuTimer.TIME_ELAPSED_EXT);
  recordFrame();
  measurements.draws++; measurements.motionSeconds=clock; measurements.shapes=weights.slice();
  if(window.fieldMeasurements){
    if(elapsed>0 && dt>0 && elapsed<500) measurements.intervals.push(elapsed);
    measurements.submit.push(performance.now()-start);
    if(measurements.intervals.length>360) measurements.intervals.shift();
    if(measurements.submit.length>360) measurements.submit.shift();
    if(clock>=nextReport){
      nextReport=clock+1;
      const median=values=>values.length?[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]:null;
      canvas.dataset.measurements=JSON.stringify({ frames:measurements.draws, events:measurements.events,
        renderer:measurements.renderer, width:canvas.width, height:canvas.height, intervalMs:median(measurements.intervals),
        submitMs:median(measurements.submit), gpuMs:median(measurements.gpu), weights });
    }
  }
}
function syncClock(){
  if(frame!==null) cancelAnimationFrame(frame);
  frame=null; lastFrame=0;
  if(!paused && !document.hidden) frame=requestAnimationFrame(animate);
}
const source=document.querySelector('#source');
const stream=new EventSource('/events');
stream.onopen=()=>{source.classList.add('live');source.lastElementChild.textContent='Listening';};
stream.onerror=()=>{source.classList.remove('live');source.lastElementChild.textContent='Ambient';};
const moods={
  compile:[1,.85,0,'Compiling · toroidal fold'],
  execute:[2,.92,0,'Execution · attractor'],
  complete:[0,.66,0,'Complete · settling'],
  fail:[2,1,1,'Failure · release'],
};
function react(phase){
  const [target,pulse,warm,label]=moods[phase];
  if(auto){shape=target; nextShape=clock+7;}
  energy=Math.max(energy,pulse);
  failure=Math.max(failure,warm);
  until=clock+4;
  activity.textContent=label;
  measurements.state=phase;
}
stream.onmessage=({data})=>{
  const {phase}=JSON.parse(data);
  if(!Object.hasOwn(moods,phase)) return;
  measurements.events++;
  if(phase==='compile' || phase==='execute'){activeSince=clock;pendingCompletion=false;}
  if(phase==='complete' && clock-activeSince<1.0){pendingCompletion=true;return;}
  pendingCompletion=false; react(phase);
};
document.addEventListener('visibilitychange',syncClock);
window.addEventListener('resize',()=>{resize();draw();});
reducedMotion.addEventListener('change', event=>animationMode(event.matches));
resize();draw();animationMode(reducedMotion.matches);
