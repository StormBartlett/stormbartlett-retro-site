/**
 * The bots' faces: one simple shape of rainbow glass each, with two leaning eyes. They blink, look at the
 * pointer, and hop when they have news. One small WebGL canvas draws them all and is copied onto each.
 */
const FRAG = `#version 300 es
precision highp float;out vec4 o;uniform float S,T,H,B;uniform int K;uniform vec2 L;
float rad(float a){if(K==0){return .60+.045*cos(a*8.);}                       // scalloped
if(K==1){float t=a-1.5708;float c=cos(t);return .56+.20*pow(max(c,0.),7.)+.02*c;}   // drop
if(K==2){float c=abs(cos(a)),s=abs(sin(a));return .60/pow(pow(c,4.4)+pow(s,4.4),1./4.4);}  // soft cube
float c=abs(cos(a)),s=abs(sin(a));return 1./pow(pow(c/.74,2.7)+pow(s/.52,2.7),1./2.7);}   // pebble
float sd(vec2 p){float a=atan(p.y,p.x),r=rad(a),e=.01,k=(rad(a+e)-rad(a-e))/(2.*e)/r;return (length(p)-r)/sqrt(1.+k*k);}
vec3 rb(float t){vec3 c=.56+.44*cos(6.2832*(t+vec3(0,.33,.67)));return mix(vec3(dot(c,vec3(.3,.55,.15))),c,.82)*.92+.10;}
float n(vec2 p){return sin(p.x*2.1+T*.5)*cos(p.y*2.7-T*.4)+.5*sin(p.x*4.3-p.y*3.1+T*.7);}
float pill(vec2 p,vec2 c,float h){p-=c;p=mat2(.978,-.208,.208,.978)*p;p.y-=clamp(p.y,-h,h);return length(p);}
void main(){vec2 p=(gl_FragCoord.xy/S*2.-1.)*.90;p.y+=.02;float w=1.+.012*sin(T*1.6+H*9.);p*=vec2(w,2.-w);
float d=sd(p),px=1.7/S;if(d>.13){o=vec4(0);return;}
vec2 e=vec2(.004,0);vec2 N2=normalize(vec2(sd(p+e.xy)-sd(p-e.xy),sd(p+e.yx)-sd(p-e.yx))+1e-6);
float x=clamp(-d/.30,0.,1.),u=1.-x,h=sqrt(max(1.-u*u,0.)),sl=min(u/max(h,.05),6.);vec3 N=normalize(vec3(N2*sl,1.));
float f=pow(1.-N.z,1.4);
// thin film: the colour runs round the rim and flows slowly through the body
float film=H+.24*N2.x*u+.20*N2.y*u+.07*n(p*1.3)+.30*p.y+.14*p.x;
vec3 c=rb(film);c=mix(c,c*c*1.15,.35);
vec3 body=c*(.50+.26*(1.-x))+.08*rb(film+.3);
body+=rb(film+.40)*.50*exp(-pow((x-.30)/.16,2.))*(.35+.65*max(dot(N2,vec2(.5,-.86)),0.));      // light gathered on the far side
body+=mix(c,rb(film+.18),.6)*f*.62;
vec3 V=normalize(vec3(-.45,.75,.62));float sp=pow(max(dot(N,normalize(V+vec3(0,0,1))),0.),70.);body+=sp*1.15;
body+=vec3(1)*.20*smoothstep(.34,.0,length((p-vec2(-.16,.36))/vec2(1.,.42)));
float rim=exp(-pow((d+px*1.4)/max(.010,px*1.1),2.));body+=mix(vec3(1),c,.35)*rim*(.35+.75*pow(max(dot(N2,normalize(vec2(-.5,.86))),0.),2.)+.45*pow(max(-dot(N2,normalize(vec2(-.5,.86))),0.),2.));
vec2 q=p-L*.075-vec2(0,.02);float hh=.115*B+.001,r=.058,ey=min(pill(q,vec2(-.15,.02),hh),pill(q,vec2(.15,.02),hh));
float sh=smoothstep(.13,.0,ey-r);body*=1.-.30*sh;
body=mix(body,vec3(1.),smoothstep(px,-px,ey-r));
float a=smoothstep(px,-px,d);vec3 glow=c*.34*exp(-max(d,0.)*26.);
o=vec4(body*a+glow*(1.-a),max(a*.97,(1.-a)*.30*exp(-max(d,0.)*26.)));}`;
const VERT = "#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0,1);}";
/** Slow enough to cost nothing, fast enough for a blink. */
const FRAME_MS = 1000 / 30, BLINK_MS = 150, HOP_MS = 420, STILL = 3;

type Face = { canvas: HTMLCanvasElement; shape: number; hue: number; seed: number; x: number; y: number; hop: number };
type Painter = { gl: WebGL2RenderingContext; canvas: HTMLCanvasElement; at: (name: string) => WebGLUniformLocation | null };
const faces = new Set<Face>();
let painter: Painter | null | undefined, frame = 0, last = 0, pointer: { x: number; y: number } | null = null;

function makePainter(): Painter | null {
  const canvas = document.createElement("canvas"), gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const shader = gl.createShader(type)!; gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader); }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const places = new Map<string, WebGLUniformLocation | null>();
  // A lost context takes the faces with it for a moment; the next one that is asked for builds a new one.
  canvas.addEventListener("webglcontextlost", () => { painter = undefined; });
  return { gl, canvas, at: name => { if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name)); return places.get(name)!; } };
}
const calm = () => document.documentElement.dataset.reduceEffects === "true" || matchMedia("(prefers-reduced-motion: reduce)").matches;

function paint(face: Face, now: number, still: boolean) {
  const { gl, canvas, at } = painter!, size = face.canvas.width, t = now / 1000;
  if (canvas.width < size) canvas.width = canvas.height = size;
  let x = .5 * Math.sin(t * .5 + face.seed * 2), y = .3 * Math.sin(t * .37 + face.seed);
  if (pointer) {
    const box = face.canvas.getBoundingClientRect(), dx = pointer.x - box.x - box.width / 2, dy = pointer.y - box.y - box.height / 2, far = Math.hypot(dx, dy) || 1, k = Math.min(1, far / 120);
    x = dx / far * k; y = -dy / far * k;
  }
  if (still) x = y = 0;
  face.x += (x - face.x) * .22; face.y += (y - face.y) * .22;
  const since = (now + face.seed * 1700) % (4200 + face.seed * 600), blink = still || since > BLINK_MS ? 1 : Math.abs(since / BLINK_MS * 2 - 1);
  gl.viewport(0, 0, size, size); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform1f(at("S"), size); gl.uniform1f(at("T"), still ? STILL : t); gl.uniform1f(at("H"), face.hue); gl.uniform1f(at("B"), blink); gl.uniform1i(at("K"), face.shape); gl.uniform2f(at("L"), face.x, face.y);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const context = face.canvas.getContext("2d")!;
  context.clearRect(0, 0, size, size); context.drawImage(canvas, 0, canvas.height - size, size, size, 0, 0, size, size);
  const hop = Math.min(1, (now - face.hop) / HOP_MS);
  face.canvas.style.transform = hop < 1 && !still ? `translateY(${(-9 * Math.sin(Math.PI * hop)).toFixed(2)}%)` : "";
}
function draw(now: number) {
  frame = 0;
  if (!faces.size || document.hidden) return;
  const still = calm();
  if (now - last >= FRAME_MS - 2 || still) {
    last = now;
    if (painter === undefined) painter = makePainter();
    for (const face of faces) if (painter) paint(face, now, still); else face.canvas.dataset.plain = "";
  }
  if (!still && painter !== null) wake();
}
const wake = () => { frame ||= requestAnimationFrame(draw); };
const look = (event: PointerEvent) => { pointer = event.pointerType === "touch" ? null : { x: event.clientX, y: event.clientY }; };

/** Draws a face onto `canvas` until it is released. `hop()` is its small jump of joy. */
export function showFace(canvas: HTMLCanvasElement, shape: number, hue: number) {
  const face: Face = { canvas, shape, hue, seed: shape + 1, x: 0, y: 0, hop: -Infinity };
  canvas.width = canvas.height = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio || 1)) || 1;
  if (!faces.size) { window.addEventListener("pointermove", look, { passive: true }); document.addEventListener("visibilitychange", wake); }
  faces.add(face); wake();
  return {
    hop() { face.hop = performance.now(); wake(); },
    release() { faces.delete(face); if (!faces.size) { window.removeEventListener("pointermove", look); document.removeEventListener("visibilitychange", wake); cancelAnimationFrame(frame); frame = 0; } },
  };
}
