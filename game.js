'use strict';
(()=>{
const $=id=>document.getElementById(id),canvas=$('world'),panel=$('panel');
// Coarse pointer = touch as the primary input (same signal the CSS already keys off for #perks/#inventory
// placement above the on-screen D-pad) -- desktop keyboard/mouse players get no D-pad and keyboard-only hints.
const touchUI=matchMedia('(pointer:coarse)').matches;
const KEY='tara-ryvok-v1',STOCK_TYPES=['shield','magnet','double','sneakers','jetpack','ride'],fresh=()=>({v:1,wallet:0,best:0,total:0,runs:0,skin:0,owned:[0],magnet:0,shield:0,bonus:0,sound:true,claims:[],stock:{},interstitial:{runsSinceAd:0,nextAt:randomInterstitialGap()}});
function validate(s){const d=fresh();if(!s||s.v!==1)throw Error('Неверный формат');for(const k of ['wallet','best','total','runs'])d[k]=Math.min(1e9,Math.max(0,Math.floor(Number(s[k])||0)));for(const k of ['magnet','shield','bonus'])d[k]=Math.min(3,Math.max(0,Math.floor(Number(s[k])||0)));d.owned=[0,...[1,2,3,4,5,6,7].filter(i=>Array.isArray(s.owned)&&s.owned.includes(i))];d.skin=d.owned.includes(s.skin)?s.skin:0;d.sound=s.sound!==false;d.claims=Array.isArray(s.claims)?s.claims.filter(n=>Number.isInteger(n)&&n>=0&&n<3):[];d.stock={};for(const k of STOCK_TYPES)d.stock[k]=Math.min(99,Math.max(0,Math.floor(Number(s.stock&&s.stock[k])||0)));const si=s.interstitial||{};d.interstitial={runsSinceAd:Math.min(999,Math.max(0,Math.floor(Number(si.runsSinceAd)||0))),nextAt:Math.min(5,Math.max(3,Math.floor(Number(si.nextAt))||randomInterstitialGap()))};return d}
let save=fresh(),storageOK=true;try{const raw=localStorage.getItem(KEY);if(raw)save=validate(JSON.parse(raw));}catch(e){storageOK=false}
function persist(){try{localStorage.setItem(KEY,JSON.stringify(save))}catch(e){storageOK=false;toast('Нет доступа к сохранению. Сделайте экспорт.')}}
let toastTimer;function toast(t){$('toast').textContent=t;$('toast').style.opacity=1;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.opacity=0,2200)}
// Original batched WebGL renderer with smooth mesh lighting and articulated models.
const gl=canvas.getContext('webgl',{alpha:false,antialias:true,stencil:true,powerPreference:'high-performance'});
if(!gl){panel.innerHTML='<div class="sheet"><h2>Нужен WebGL</h2><p>Откройте игру в браузере с поддержкой аппаратной 3D-графики.</p></div>';return}
// Environment renderer: per-vertex normals, packed colour, material id. One directional sun plus hemisphere ambient shared with the
// character shader, per-material procedural detail anchored to absolute world position, planar shadow pass onto the road.
const vs=`attribute vec3 a;attribute vec3 n;attribute float c;attribute float m;uniform float aspect;uniform mediump float shadowPass;uniform mediump float camY;varying vec3 vC;varying vec3 vN;varying vec3 vW;varying float vM;varying float vFog;
void main(){vec3 p=a;if(shadowPass>.5){vec3 L=normalize(vec3(-.42,.78,-.50));p=a-L*((a.y-.045)/L.y);}vW=p;vN=n;vM=m;float r=floor(c/65536.),g=floor((c-r*65536.)/256.),b=c-r*65536.-g*256.;vC=vec3(r,g,b)/255.;
vec3 v=p-vec3(0.,5.2+camY,-8.);float y=v.y*.951+v.z*.309;float z=-v.y*.309+v.z*.951;gl_Position=vec4(v.x*1.64/aspect,y*1.64,z*1.002-.2002,z);vFog=clamp((z-30.)/70.,0.,1.);}`;
const fs=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vC;varying vec3 vN;varying vec3 vW;varying float vM;varying float vFog;uniform float scroll;uniform mediump float shadowPass;uniform mediump float camY;uniform float day;uniform float dusk;uniform vec3 fog;
// Night: the street lamps (every 32 m on even segments, heads at x=±3.95, y=5.1) light the road, the props and the runners.
vec3 lamps(vec3 P,vec3 W,vec3 n){float k=floor((P.z-3.)/32.+.5);vec3 acc=vec3(0.);for(int i=-1;i<=1;i++){float lz=(k+float(i))*32.+3.-scroll;for(int s=-1;s<=1;s+=2){vec3 d=vec3(float(s)*3.95,5.1,lz)-W;float d2=dot(d,d);acc+=max(0.,dot(n,d*inversesqrt(d2)))*(4.4/(1.+d2*.06));}}return acc*vec3(1.,.80,.50);}
float hash(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}
float hash3(vec3 q){return fract(sin(dot(q,vec3(12.9898,78.233,37.719)))*43758.5453);}
void main(){
 if(shadowPass>.5){gl_FragColor=vec4(.02,.04,.07,.44*(.25+.75*day));return;}
 vec3 n=normalize(vN),L=normalize(vec3(-.42,.78,-.50)),eye=normalize(vec3(0.,5.2+camY,-8.)-vW),P=vec3(vW.x,vW.y,vW.z+scroll),col=vC;float m=vM;
 if(m>10.5&&m<11.5){gl_FragColor=vec4(col,1.);return;}
 float specAmt=0.,specPow=16.,wrap=0.;
 if(m<.5){col*=.96+.07*hash3(floor(P*40.));}
 else if(m<1.5){float g=hash(floor(P.xz*60.)),g2=hash(floor(P.xz*7.)+3.);col*=.84+.24*g+.10*g2;float wear=exp(-pow((abs(P.x)-1.55)/.30,2.))+exp(-pow(abs(P.x)/.30,2.))*.6;col*=1.-.07*wear;col*=1.-.08*step(.93,hash(floor(P.xz*vec2(.5,.15))));}
 else if(m<2.5){float seam=max(step(fract(P.z/3.25),.02),step(fract(P.y/2.8),.025));col*=1.-.30*seam;col*=.94+.10*hash(floor(P.xz*3.)+floor(P.y*1.5));col*=1.-.20*exp(-P.y*.6);col*=1.-.06*hash(floor(P.xz*9.))*smoothstep(3.,0.,P.y);}
 else if(m<3.5){vec3 R=reflect(-eye,n);col=mix(col,mix(vec3(.10,.12,.18),vec3(.62,.74,.86),day),.30+.35*clamp(R.y,0.,1.));specAmt=.9;specPow=60.;}
 else if(m<4.5){col*=.78+.38*hash3(floor(P*6.));wrap=.45;}
 else if(m<5.5){col*=.88+.18*hash(floor(vec2(P.z*35.,P.y*4.+P.x*4.)));col*=1.+.05*sin(P.y*60.+P.z*3.);specAmt=.06;specPow=10.;}
 else if(m<6.5){specAmt=.45;specPow=28.;col*=.98+.04*hash3(floor(P*30.));}
 else if(m<7.5){float j=max(step(fract(P.z/1.0),.03),step(fract(P.x/1.1),.03));col*=1.-.22*j;col*=.90+.16*hash(floor(P.xz*12.));}
 else if(m<8.5){col*=.82+.36*hash(floor(P.xz*22.));col=mix(col,vec3(.42,.36,.24),.4*step(.6,hash(floor(P.xz*1.3))));}
 else if(m<9.5){specAmt=.10;specPow=12.;col*=.95+.08*hash3(floor(P*40.));}
 else if(m<10.5){float row=floor(P.y/.085);float u=P.z/.24+mod(row,2.)*.5;float mortar=max(step(fract(P.y/.085),.14),step(fract(u),.10));col*=.85+.30*hash(vec2(floor(u),row));col=mix(col,vec3(.72,.68,.62),mortar*.8);}
 else if(m>12.5){vec3 R=reflect(-eye,n);col=mix(col,mix(vec3(.10,.12,.18),vec3(.62,.74,.86),day),.08+.10*clamp(R.y,0.,1.));specAmt=1.1;specPow=70.;wrap=.25;}
 else if(m>11.5){gl_FragColor=vec4(mix(col*(1.15+.6*(1.-day)),fog,vFog*.6),1.);return;}
 float ndl=dot(n,L),diff=max(0.,mix(ndl,ndl*.5+.5,wrap)),night=1.-day;
 // Day: warm sun and sky ambient; dusk: orange key and rosy ambient; night: cold blue moon, dark ambient, lamps take over.
 vec3 dayAmb=mix(vec3(.36,.32,.28),vec3(.62,.74,.86),n.y*.5+.5)*.95;dayAmb=mix(dayAmb,vec3(.46,.32,.26),dusk*.45);
 vec3 amb=mix(mix(vec3(.09,.11,.18),vec3(.15,.18,.28),n.y*.5+.5),dayAmb,day);
 vec3 sun=mix(vec3(1.08,1.0,.90),vec3(1.25,.60,.30),dusk)*day+vec3(.12,.15,.24)*night;
 vec3 color=col*(amb+sun*diff*1.12);
 color+=col*lamps(P,vW,n)*night;
 vec3 h=normalize(L+eye);color+=vec3(1.,.96,.88)*pow(max(0.,dot(n,h)),specPow)*specAmt*(.3+.7*day);
 color+=vec3(.55,.68,.80)*pow(1.-max(0.,dot(n,eye)),4.)*.10*specAmt;
 color=color*1.06/(1.+color*.08);
 float outA=(m>2.5&&m<3.5)?.62:1.;gl_FragColor=vec4(mix(color,fog,vFog),outA);}`;
function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
const program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vs));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fs));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('WebGL link');gl.useProgram(program);const buffer=gl.createBuffer();const ENV_STRIDE=32,envAttribs=[['a',3,0],['n',3,12],['c',1,24],['m',1,28]].map(([name,size,offset])=>({loc:gl.getAttribLocation(program,name),size,offset}));function bindEnv(){gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);for(const at of envAttribs){gl.enableVertexAttribArray(at.loc);gl.vertexAttribPointer(at.loc,at.size,gl.FLOAT,false,ENV_STRIDE,at.offset);}}bindEnv();const aspect=gl.getUniformLocation(program,'aspect'),uScroll=gl.getUniformLocation(program,'scroll'),uShadow=gl.getUniformLocation(program,'shadowPass'),uDay=gl.getUniformLocation(program,'day'),uDusk=gl.getUniformLocation(program,'dusk'),uFog=gl.getUniformLocation(program,'fog'),uCamY=gl.getUniformLocation(program,'camY');gl.enable(gl.DEPTH_TEST);
// Translucent iridescent energy dome for the shield: a separate blended pass with its own shader.
const domeProgram=gl.createProgram();gl.attachShader(domeProgram,shader(gl.VERTEX_SHADER,`attribute vec3 a;uniform vec3 center;uniform vec3 radii;uniform float aspect;uniform mediump float camY;varying vec3 vn;varying vec3 vw;void main(){vw=center+a*radii;vn=normalize(a/radii);vec3 p=vw-vec3(0.,5.2+camY,-8.);float y=p.y*.951+p.z*.309;float z=-p.y*.309+p.z*.951;gl_Position=vec4(p.x*1.64/aspect,y*1.64,z*1.002-.2002,z);}`));
gl.attachShader(domeProgram,shader(gl.FRAGMENT_SHADER,`precision mediump float;varying vec3 vn;varying vec3 vw;uniform float time;uniform mediump float camY;
void main(){vec3 n=normalize(vn),eye=normalize(vec3(0.,5.2+camY,-8.)-vw);float facing=abs(dot(n,eye)),rim=pow(1.-facing,2.4);
 float h=facing*3.2+time*1.5+n.y*2.4;vec3 iri=vec3(.5+.5*sin(h),.5+.5*sin(h+2.09),.5+.5*sin(h+4.19));vec3 base=mix(vec3(.40,.82,1.0),iri,.6);
 vec2 uv=vec2(atan(n.x,n.z)*1.9,n.y*3.2-time*.55);float cell=max(abs(fract(uv.x)-.5),abs(fract(uv.y)-.5));float lines=smoothstep(.40,.48,cell)*.45;
 float band=smoothstep(.06,.0,abs(fract(n.y*1.4-time*.7)-.5))*.6;
 float alpha=.09+.55*rim+lines*.35+band*.18;gl_FragColor=vec4(base*(.7+rim*1.1+lines*.8+band*.6),alpha);}`));
gl.linkProgram(domeProgram);if(!gl.getProgramParameter(domeProgram,gl.LINK_STATUS))throw Error('WebGL dome link');
const domeLoc=gl.getAttribLocation(domeProgram,'a'),domeU=Object.fromEntries(['center','radii','aspect','time','camY'].map(k=>[k,gl.getUniformLocation(domeProgram,k)]));
const domeMesh=(()=>{const pts=[],segs=22,rings=12,pt=(i,j)=>{const a=i/rings*Math.PI,b=j/segs*Math.PI*2;return [Math.sin(a)*Math.cos(b),Math.cos(a),Math.sin(a)*Math.sin(b)];};for(let i=0;i<rings;i++)for(let j=0;j<segs;j++){const q=[pt(i,j),pt(i+1,j),pt(i+1,j+1),pt(i,j+1)];for(const k of [0,1,2,0,2,3])pts.push(...q[k]);}return new Float32Array(pts);})();
const domeBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,domeBuffer);gl.bufferData(gl.ARRAY_BUFFER,domeMesh,gl.STATIC_DRAW);
function dome(cx,cy,cz,rx,ry,rz,aspectValue){gl.useProgram(domeProgram);gl.bindBuffer(gl.ARRAY_BUFFER,domeBuffer);gl.enableVertexAttribArray(domeLoc);gl.vertexAttribPointer(domeLoc,3,gl.FLOAT,false,12,0);gl.uniform3f(domeU.center,cx,cy,cz);gl.uniform3f(domeU.radii,rx,ry,rz);gl.uniform1f(domeU.aspect,aspectValue);gl.uniform1f(domeU.time,time);gl.uniform1f(domeU.camY,camLift);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.drawArrays(gl.TRIANGLES,0,domeMesh.length/3);gl.depthMask(true);gl.disable(gl.BLEND);gl.disableVertexAttribArray(domeLoc);}
const colors={road:[.20,.28,.31],walk:[.54,.58,.54],green:[.28,.54,.35],dark:[.10,.17,.22],wood:[.51,.28,.15],skin:[.81,.58,.39],glass:[.26,.65,.72],lime:[.76,.93,.29]};
let vertices=new Float32Array(3600000),vi=0,glassQueue=[];const faces=[[0,1,2,0,2,3,0,0,-1],[4,7,6,4,6,5,0,0,1],[0,4,5,0,5,1,0,-1,0],[3,2,6,3,6,7,0,1,0],[1,5,6,1,6,2,1,0,0],[0,3,7,0,7,4,-1,0,0]];// Material ids for the environment shader: 0 matte, 1 asphalt, 2 concrete panel, 3 glass, 4 foliage, 5 wood, 6 paint/metal, 7 pavement, 8 verge, 9 rubber, 10 brick, 11 sky, 12 emissive, 13 coloured glass.
let mat=0;const pack=c=>(Math.max(0,Math.min(255,c[0]*255))|0)*65536+(Math.max(0,Math.min(255,c[1]*255))|0)*256+(Math.max(0,Math.min(255,c[2]*255))|0);
function box(x,y,z,w,h,d,col,rot=0){const cs=Math.cos(rot),sn=Math.sin(rot),pts=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(p=>{const a=p[0]*w/2,b=p[2]*d/2;return[x+a*cs+b*sn,y+p[1]*h/2,z+b*cs-a*sn]}),pc=pack(col);for(const f of faces){const nx=f[6]*cs+f[8]*sn,ny=f[7],nz=f[8]*cs-f[6]*sn;for(let j=0;j<6;j++){const p=pts[f[j]];vertices[vi++]=p[0];vertices[vi++]=p[1];vertices[vi++]=p[2];vertices[vi++]=nx;vertices[vi++]=ny;vertices[vi++]=nz;vertices[vi++]=pc;vertices[vi++]=mat}}}
// Outfits are separate garment meshes (skins/boris-N.js) on Boris's shared head and hands; they load on demand.
const VER='2.2.0';const skins=[{name:'Дворовый классик',color:[.82,.80,.74],price:0,desc:'Рваная футболка, драные шорты, один ботинок с дыркой, второй просто грязный'},{name:'Король теплотрассы',color:[.34,.39,.23],price:7500,desc:'Стёганый ватник, вязаная шапка, рюкзак с одеялом и бутылкой'},{name:'Бомжставка',color:[.98,.78,.10],price:15000,desc:'Жёлтая куртка курьера, кепка и термокороб «Бомжставка» за спиной'},{name:'Abibas',color:[.09,.09,.11],price:25000,desc:'Чёрный спортивный костюм с четырьмя полосами, кепка и золотая цепь'},
{name:'Марафонец',color:[.86,.18,.16],req:'req4',reqDesc:'Пробежать 10 000 м за один забег',desc:'Кроссовки, шорты, футболка, повязка на лбу'},
{name:'Кибер-бегун',color:[.74,.10,.09],req:'req5',reqDesc:'Пробежать 100 000 м за один забег',desc:'Бронированный костюм, шлем с визором, светящееся ядро на груди'},
{name:'Деловой',color:[.08,.09,.14],req:'req6',reqDesc:'Собрать слово «СКИН» за один забег',desc:'Костюм, туфли, золотая цепь, тёмные очки'},
{name:'Понты дороже денег',color:[.82,.80,.74],req:'req7',reqDesc:'Собрать 10 золотых бутылок за один забег',desc:'Тот самый дворовый образ — с золотой цепью, часами и тёмными очками'}];
const skinLoads={},skinLoadCbs={};function loadSkin(i,cb){if(window.PIVNOY_SKINS&&window.PIVNOY_SKINS[i]){cb&&cb();return;}if(cb)(skinLoadCbs[i]=skinLoadCbs[i]||[]).push(cb);if(skinLoads[i])return;skinLoads[i]=true;const s=document.createElement('script');s.src=`skins/boris-${i}.js?v=${VER}`;s.onload=()=>{(skinLoadCbs[i]||[]).splice(0).forEach(f=>f())};s.onerror=()=>{skinLoads[i]=false;toast('Не удалось загрузить образ')};document.head.append(s);}
// Shop thumbnails: one shared offscreen renderer (not the live game canvas) draws each unlocked skin once and
// caches the PNG, instead of a live WebGL context per list row -- cheap, and safe on mobile's context limits.
let thumbRenderer=null,thumbCanvas=null,thumbGl=null;
function ensureThumbRenderer(){if(thumbRenderer)return thumbRenderer;thumbCanvas=document.createElement('canvas');thumbCanvas.width=168;thumbCanvas.height=216;thumbGl=thumbCanvas.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true});thumbGl.enable(thumbGl.DEPTH_TEST);thumbRenderer=new window.CharacterRenderer(thumbGl);return thumbRenderer;}
const skinThumbCache={};
// The character shader's camera is fixed (built for the street-level gameplay view, character small in frame),
// so a plain render leaves Boris a speck in a mostly-empty thumbnail. Oversizing the GL viewport and offsetting
// it crops in on his known on-screen position instead -- same trick as a CSS background-size/position zoom, just
// done pre-rasterization so the exported PNG itself is already framed tight, not just stretched by the browser.
function renderSkinThumb(i){
 if(skinThumbCache[i])return skinThumbCache[i];
 const r=ensureThumbRenderer(),w=thumbCanvas.width,h=thumbCanvas.height,zoom=3.8,cx=0,cy=-.243;
 const viewW=w*zoom,viewH=h*zoom,offsetX=w*(.5-(cx+1)*zoom/2),offsetY=h*(.5-(cy+1)*zoom/2);
 thumbGl.viewport(offsetX,offsetY,viewW,viewH);
 thumbGl.clearColor(0,0,0,0);thumbGl.clear(thumbGl.COLOR_BUFFER_BIT|thumbGl.DEPTH_BUFFER_BIT);
 r.add('boris',0,0,0,.35,skins[i].color,0,{skin:i,yaw:Math.PI,idle:true});
 r.draw(w/h,false);
 return skinThumbCache[i]=thumbCanvas.toDataURL('image/png');
}
// Premium (achievement) skins stay a dark silhouette until earned, so the design itself is part of the reward;
// regular skins preview immediately, loading their mesh on demand the first time the shop shows them.
function skinThumbHtml(i,s,locked){
 if(locked)return `<div class="skin-thumb locked"><svg viewBox="0 0 24 32"><circle cx="12" cy="7" r="6"/><path d="M2 31 Q2 15 12 15 Q22 15 22 31 Z"/></svg><span>?</span></div>`;
 if(window.PIVNOY_SKINS&&window.PIVNOY_SKINS[i])return `<img class="skin-thumb" src="${renderSkinThumb(i)}">`;
 loadSkin(i,()=>{if(mode==='shop'&&tab==='skins')shop()});
 return `<div class="skin-thumb" style="background:rgb(${s.color.map(c=>c*255).join(',')})"></div>`;
}
// Smooth, lit procedural meshes and articulated limbs. All geometry is original.
function vertex(p,n,c){vertices[vi++]=p[0];vertices[vi++]=p[1];vertices[vi++]=p[2];vertices[vi++]=n[0];vertices[vi++]=n[1];vertices[vi++]=n[2];vertices[vi++]=pack(c);vertices[vi++]=mat;}
const sphereMeshes=new Map(),litSphereMeshes=new Map();
function ellipsoid(x,y,z,rx,ry,rz,c,segs=12,rings=8){
 const key=segs+':'+rings;let mesh=sphereMeshes.get(key);
 if(!mesh){const points=[];const point=(i,j)=>{const a=i/rings*Math.PI,b=j/segs*Math.PI*2;return [Math.sin(a)*Math.cos(b),Math.cos(a),Math.sin(a)*Math.sin(b)];};for(let i=0;i<rings;i++)for(let j=0;j<segs;j++){const q=[point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1)];for(const k of [0,1,2,0,2,3])points.push(...q[k]);}mesh=new Float32Array(points);sphereMeshes.set(key,mesh);}
 const shapeKey=key+':'+rx+':'+ry+':'+rz;let shape=litSphereMeshes.get(shapeKey);
 if(!shape){shape=new Float32Array(mesh.length*2);for(let i=0,j=0;i<mesh.length;i+=3,j+=6){const nx=mesh[i]/rx,ny=mesh[i+1]/ry,nz=mesh[i+2]/rz,l=Math.hypot(nx,ny,nz);shape[j]=mesh[i]*rx;shape[j+1]=mesh[i+1]*ry;shape[j+2]=mesh[i+2]*rz;shape[j+3]=nx/l;shape[j+4]=ny/l;shape[j+5]=nz/l;}if(litSphereMeshes.size<500)litSphereMeshes.set(shapeKey,shape);}
 const pc=pack(c);for(let j=0;j<shape.length;j+=6){vertices[vi++]=x+shape[j];vertices[vi++]=y+shape[j+1];vertices[vi++]=z+shape[j+2];vertices[vi++]=shape[j+3];vertices[vi++]=shape[j+4];vertices[vi++]=shape[j+5];vertices[vi++]=pc;vertices[vi++]=mat;}
}
function limb(a,b,r1,r2,c,segments=8){const axis=b.map((v,i)=>v-a[i]),len=Math.hypot(...axis),n=axis.map(v=>v/len),u=Math.abs(n[1])>.95?[1,0,0]:[n[2],0,-n[0]],ul=Math.hypot(...u);for(let i=0;i<3;i++)u[i]/=ul;const v=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]];for(let i=0;i<segments;i++){const normals=[i,i+1].map(j=>u.map((k,t)=>k*Math.cos(j/segments*Math.PI*2)+v[t]*Math.sin(j/segments*Math.PI*2))),pts=[a.map((k,t)=>k+normals[0][t]*r1),b.map((k,t)=>k+normals[0][t]*r2),b.map((k,t)=>k+normals[1][t]*r2),a.map((k,t)=>k+normals[1][t]*r1)];for(const j of [0,1,2,0,2,3])vertex(pts[j],normals[j<2?0:1],c);}}
// Characters are sculpted mesh assets with a shared smooth skinning rig.
let actorRenderer=null;
function person(x,y,z,t,c,police=false,slide=false,pose={}){
 if(!actorRenderer)actorRenderer=new window.CharacterRenderer(gl);
 const kind=pose.rider?'rider':police?'police':'boris';
 actorRenderer.add(kind,x,y,z,t,c,Number(slide),pose);
}
function bottle(x,y,z,rot=0,s=1,gold=false){const g=gold?[.95,.78,.20]:[.13,.47,.21],gd=gold?[.85,.62,.10]:[.09,.36,.16];mat=gold?12:13;limb([x,y+.02*s,z],[x,y+.40*s,z],.09*s,.09*s,g,10);ellipsoid(x,y+.40*s,z,.09*s,.07*s,.09*s,g,10,4);limb([x,y+.44*s,z],[x,y+.60*s,z],.05*s,.034*s,gd,8);mat=6;limb([x,y+.60*s,z],[x,y+.655*s,z],.038*s,.038*s,[.80,.68,.30],8);ellipsoid(x,y+.655*s,z,.038*s,.006*s,.038*s,[.80,.68,.30],8,2);mat=0;limb([x,y+.13*s,z],[x,y+.31*s,z],.094*s,.094*s,gold?[.98,.90,.55]:[.92,.86,.66],10);limb([x,y+.20*s,z],[x,y+.24*s,z],.0955*s,.0955*s,gold?[.85,.60,.10]:[.72,.16,.14],10);mat=0;
 if(gold)for(let k=0;k<4;k++){const a=time*2+k*1.5708;mat=12;ellipsoid(x+Math.cos(a)*.16*s,y+.40*s+Math.sin(time*3+k)*.06,z+Math.sin(a)*.16*s,.018*s,.018*s,.018*s,[1,.95,.6],4,2);}mat=0;}
// Free-floating letter pickup (word СКИН), a small glowing voxel glyph built from the same 3x5 bitmap used for
// the courier box lettering in the Python character pipeline, spinning slowly so it reads from any approach angle.
function letterIcon(x,y,z,ch,t){const bits=LETTER_FONT[ch];mat=12;const spin=t*.6,cs=Math.cos(spin),sn=Math.sin(spin),cell=.11;
 for(let k=0;k<15;k++){if(bits[k]!=='1')continue;const col=k%3,row=(k/3|0),lx=(col-1)*cell,ly=(1-row)*cell;
  ellipsoid(x+lx*cs,y+ly,z+lx*sn,.052,.052,.052,[1,.86,.30],5,3);}
 mat=0;}
function boxX(x,y,z,w,h,d,col,rot=0){const cs=Math.cos(rot),sn=Math.sin(rot),pts=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(p=>{const b=p[1]*h/2,c=p[2]*d/2;return[x+p[0]*w/2,y+b*cs-c*sn,z+b*sn+c*cs]}),pc=pack(col);for(const f of faces){const nx=f[6],ny=f[7]*cs-f[8]*sn,nz=f[7]*sn+f[8]*cs;for(let j=0;j<6;j++){const p=pts[f[j]];vertices[vi++]=p[0];vertices[vi++]=p[1];vertices[vi++]=p[2];vertices[vi++]=nx;vertices[vi++]=ny;vertices[vi++]=nz;vertices[vi++]=pc;vertices[vi++]=mat}}}
// Road wheel: tyre, hub cap and three spokes that visibly turn with the vehicle.
function wheel(x,y,z,r,w,side,roll){mat=9;ellipsoid(x,y,z,w,r,r,[.07,.085,.09],10,6);mat=6;ellipsoid(x+side*w*.9,y,z,.02,r*.55,r*.55,[.51,.54,.55],8,5);for(let k=0;k<3;k++)boxX(x+side*(w+.012),y,z,.012,.035,r*1.05,[.32,.34,.36],roll+k*2.094);mat=0;}
// Traffic comes towards the runner (the cars face -z). Body, cabin, glass, bumpers, plates, mirrors, door seams, sills, aerial, lights.
function car(x,z,variant=0,roll=0){const c=[[.61,.18,.11],[.75,.68,.44],[.18,.34,.52],[.27,.38,.30]][variant%4],trim=[.50,.53,.52];mat=6;box(x,.58,z,1.65,.6,3,c);box(x,1.02,z+.13,1.43,.55,1.48,c);box(x,.895,z-.95,1.45,.018,.75,c.map(v=>v*1.12));box(x,1.30,z+.13,1.30,.02,1.30,c.map(v=>v*1.06));
 mat=6;box(x,.37,z-1.54,1.59,.12,.12,trim);box(x,.37,z+1.53,1.59,.12,.10,trim);mat=9;box(x,.61,z-1.53,.62,.22,.04,colors.dark);mat=6;box(x,.39,z-1.61,.41,.09,.015,[.91,.90,.80]);box(x,.42,z+1.59,.41,.09,.015,[.91,.90,.80]);box(x+.5,1.42,z+.55,.02,.22,.02,colors.dark);
 for(const side of [-1,1]){for(const dz of [-.95,1])wheel(x+side*.81,.31,z+dz,.31,.13,side,roll);for(const dz of [-.29,.43]){mat=6;box(x+side*.837,.72,z+dz,.026,.035,.18,[.72,.73,.69]);}mat=6;box(x+side*.86,1.0,z-.5,.25,.12,.18,c);box(x+side*.826,.55,z+.08,.02,.42,.02,c.map(v=>v*.6));box(x+side*.83,.30,z,.02,.06,2.4,c.map(v=>v*.7));mat=12;box(x+side*.56,.64,z-1.525,.38,.20,.035,[1,.89,.58]);box(x+side*.60,.65,z+1.52,.26,.17,.035,[.95,.18,.10]);}
 // Driver silhouette, seen through the now-transparent windshield rather than hidden behind an opaque one.
 // Driver silhouette, seen through the now-transparent windshield rather than hidden behind an opaque one.
 mat=4;ellipsoid(x+.35,1.16,z-.35,.13,.15,.08,[.20,.16,.13],6,4);mat=6;box(x+.35,.96,z-.35,.26,.11,.09,[.18,.20,.24]);mat=0;}
// Car's glass panes, drawn as their own translucent pass after all opaque geometry so the driver silhouette
// (and anything else behind the glass) actually shows through instead of being hidden by an opaque pane.
function carGlass(x,z){mat=3;box(x,1.12,z-.63,1.22,.33,.035,colors.glass);box(x,1.12,z+.89,1.22,.31,.04,colors.glass);for(const side of [-1,1])for(const dz of [-.29,.43])box(x+side*.728,1.1,z+dz,.025,.30,.58,colors.glass);mat=0;}
// Delivery van, the "second floor": cab roof 1.55 m, cargo roof 1.85 m, dual rear wheels, stripe livery.
function truckSurface(o,at){return at-o.z<-2.2?1.55:1.85;}
function truck(x,z,variant=0,roll=0){const c=[[.86,.86,.84],[.20,.36,.62],[.78,.56,.16],[.42,.58,.40]][variant%4],dark=colors.dark;mat=6;box(x,1.10,z+.75,2.05,1.50,5.9,c);box(x,1.86,z+.75,1.95,.03,5.8,c.map(v=>v*1.08));box(x,.95,z-3.0,1.95,1.20,1.55,c);box(x,.45,z,1.9,.25,7.5,dark);box(x,.33,z-3.78,1.95,.22,.14,[.50,.53,.52]);box(x,.42,z+3.72,1.95,.18,.10,[.50,.53,.52]);box(x,.68,z-3.79,.5,.12,.02,[.91,.90,.80]);box(x,1.05,z+3.71,.03,1.3,.02,dark);
 for(const s of [-1,1]){wheel(x+s*.92,.42,z-2.6,.42,.16,s,roll);wheel(x+s*.92,.42,z+1.9,.42,.16,s,roll);wheel(x+s*.70,.42,z+1.9,.42,.16,-s,roll);mat=6;box(x+s*1.03,.55,z-2.6,.02,.5,1.2,c.map(v=>v*.8));box(x+s*1.035,1.05,z+.75,.02,.22,5.4,variant%2?[.95,.85,.20]:[.80,.20,.15]);box(x+s*1.06,1.36,z-3.2,.06,.28,.18,dark);
  // Fender flares over each wheel, a step below the cab door and a side mirror.
  for(const wz of [-2.6,1.9])box(x+s*.94,.60,z+wz,.10,.16,.46,c.map(v=>v*.5));box(x+s*.98,.62,z-2.85,.06,.10,.55,dark);box(x+s*1.07,1.58,z-3.32,.16,.13,.05,dark);mat=6;
  mat=12;box(x+s*.62,.72,z-3.79,.36,.18,.03,[1,.89,.58]);box(x+s*.74,.75,z+3.78,.30,.22,.03,[.95,.18,.10]);}
 // Amber roof marker lights, a rear door seam with handles, and an exhaust stack.
 mat=12;for(let k=-1;k<=1;k++)box(x+k*.55,1.60,z-3.76,.10,.045,.035,[1,.72,.22]);
 mat=6;box(x,1.10,z+3.71,.02,1.45,.02,dark);for(const s of [-1,1])box(x+s*.10,1.10,z+3.70,.05,.07,.03,[.30,.30,.32]);
 limb([x+.92,.38,z+1.60],[x+.92,1.28,z+1.48],.038,.032,[.28,.29,.31],6);box(x+.92,1.30,z+1.46,.05,.05,.05,[.18,.18,.20]);
 // Corrugated cargo-box side ribs, roof vents, grille slats, turn signals, plates, mudflaps and a driver silhouette.
 mat=6;for(let rz=-1.9;rz<=3.5;rz+=.75)for(const s of [-1,1])box(x+s*1.028,1.10,z+rz,.012,1.42,.05,c.map(v=>v*.85));
 for(let rz=-3.1;rz<=4.0;rz+=1.05)box(x,1.885,z+rz,.28,.08,.10,c.map(v=>v*.92));
 for(let k=-2;k<=2;k++)box(x+k*.13,.36,z-3.84,.60,.016,.02,[.16,.17,.18]);
 mat=12;box(x-.40,.66,z-3.80,.09,.06,.02,[.98,.62,.16]);box(x+.40,.66,z-3.80,.09,.06,.02,[.98,.62,.16]);
 mat=0;box(x,.40,z-3.87,.28,.09,.015,[.20,.20,.22]);box(x,.44,z+3.87,.28,.09,.015,[.20,.20,.22]);
 mat=4;ellipsoid(x-.35,1.42,z-3.30,.12,.15,.07,[.22,.17,.14],6,4);mat=6;box(x-.35,1.22,z-3.30,.28,.12,.08,[.20,.22,.26]);
 mat=9;for(const s of [-1,1])box(x+s*.92,.14,z-3.05,.26,.28,.02,[.10,.11,.12]);
 mat=0;}
// Truck's glass panes (windshield, cab side windows, mirror glass) as their own translucent pass -- see carGlass.
function truckGlass(x,z){mat=3;box(x,1.30,z-3.55,1.75,.60,.06,colors.glass);for(const s of [-1,1]){box(x+s*.95,1.25,z-2.95,.05,.5,.9,colors.glass);box(x+s*1.17,1.57,z-3.38,.03,.19,.23,colors.glass);}mat=0;}
// Roadworks barrier: concrete feet, two posts, striped boards and a blinking lamp.
function barrier(x,z,variant=0,broken){mat=6;
 if(broken){
  // Feet stay put; one post leans on a cracked hinge, the other snapped clean off and lies in the road; the
  // boards follow -- one still hanging skew, one down flat -- and the lamp housing lies dark beside the wreck.
  box(x-.70,.12,z,.28,.24,.5,[.55,.56,.53]);box(x+.70,.12,z,.28,.24,.5,[.55,.56,.53]);
  box(x-.70,.42,z,.09,.68,.09,[.90,.39,.17],.58);
  boxX(x+.62,.075,z+.22,.09,.09,.72,[.90,.39,.17],1.0);
  box(x-.20,.52,z-.06,1.55,.32,.09,[.90,.39,.17],-.46);
  boxX(x+.30,.05,z+.34,.09,1.4,.30,[.90,.39,.17],1.52);
  for(let k=0;k<5;k++)box(x-.78+k*.33,.60,z-.10,.14,.30,.012,[.96,.90,.72],-.46);
  mat=12;box(x-.30,.14,z-.20,.14,.11,.14,[.32,.19,.12],.4);mat=0;
 } else {
  for(const s of [-1,1]){box(x+s*.70,.12,z,.28,.24,.5,[.55,.56,.53]);box(x+s*.70,.62,z,.09,.8,.09,[.90,.39,.17]);}box(x,.72,z,1.65,.34,.10,[.90,.39,.17]);box(x,1.02,z,1.65,.16,.09,[.90,.39,.17]);box(x,.38,z,1.65,.10,.08,[.90,.39,.17]);for(let k=0;k<5;k++)box(x-.66+k*.33,.72,z-.055,.14,.30,.012,[.96,.90,.72]);mat=12;box(x-.62,1.20,z,.14,.14,.14,Math.floor(time*2.2+variant)%2===0?[1,.62,.20]:[.55,.30,.12]);
  // Bolt caps at each post's foot, and a reflective strip low on the boards -- catches headlights at night.
  mat=9;for(const s of [-1,1])for(const by of [.05,.19])ellipsoid(x+s*.70,by,z+.255,.03,.03,.03,[.10,.11,.12],5,3);
  mat=7;box(x,.44,z-.052,1.45,.07,.006,[.92,.88,.30]);
  mat=0;
 }}
// The red crossbar you roll under: posts on plates, a beam with hazard stripes and a height sign.
function crossbar(x,z,broken){mat=6;
 if(broken){
  // Clotheslined it: one post sheared off at its base and lies across the road, the other stands but bent; the
  // beam has come down at an angle, hazard boards scattered, the height sign hanging off one corner.
  boxX(x-.8,.11,z+.35,.14,.14,1.15,[.40,.42,.40]);box(x-.55,.05,z-.15,.09,.09,.60,[.62,.24,.19],.20);
  box(x+.8,1.00,z,.14,2.0,.16,[.62,.24,.19],.28);box(x+.8,.06,z,.36,.12,.36,[.40,.42,.40]);
  box(x-.20,1.24,z-.08,1.75,.55,.26,[.78,.25,.15],-.24);
  for(let k=0;k<6;k++)box(x-.90+k*.3,1.20,z-.20,.15,.48,.02,k%2?[.97,.79,.51]:[.14,.14,.14],-.24);
  box(x+.62,.22,z+.55,1.15,.10,.02,[.95,.92,.85],1.15);
  mat=0;
 } else {
  for(const s of [-.8,.8]){box(x+s,1.3,z,.14,2.6,.16,[.62,.24,.19]);box(x+s,.06,z,.36,.12,.36,[.40,.42,.40]);}box(x,1.97,z,1.75,.65,.3,[.78,.25,.15]);for(let k=0;k<6;k++)box(x-.75+k*.3,1.97,z-.16,.15,.55,.02,k%2?[.97,.79,.51]:[.14,.14,.14]);box(x,1.64,z-.17,1.2,.12,.02,[.95,.92,.85]);
  // A round reflector on each post at eye height and a bolt plate under the beam.
  mat=12;for(const s of [-.8,.8])ellipsoid(x+s,.9,z+.09,.045,.045,.02,[.95,.20,.15],6,3);
  mat=9;box(x,1.66,z,1.6,.04,.05,[.20,.21,.22]);mat=0;
 }}
// Debris: crates, a tyre and a plank.
function debris(x,z,variant=0){const pal=[[.55,.36,.18],[.50,.42,.34],[.42,.34,.24]][variant%3],pal2=pal.map(v=>v*.87),pal3=pal.map(v=>v*1.12);mat=5;box(x-.45,.16,z-.05,.42,.32,.40,pal,.25);box(x+.32,.14,z+.20,.36,.28,.34,pal2,-.4);box(x-.1,.44,z,.30,.24,.28,pal3,.6);for(const k of [-1,1])box(x-.45+k*.15,.16,z-.26,.03,.30,.02,[.30,.20,.10],.25);mat=9;ellipsoid(x+.55,.12,z-.35,.30,.12,.30,[.08,.09,.10],10,4);mat=5;box(x+.1,.05,z+.45,1.3,.04,.18,[.62,.46,.26],.3);
 // Rubble chips scattered around the pile, position varied by variant so repeats don't look identical.
 mat=9;for(let k=0;k<3;k++){const rx=x+((variant*3+k*7)%9-4)*.11,rz=z+((variant*5+k*3)%7-3)*.11;ellipsoid(rx,.045,rz,.05+((variant+k)%3)*.015,.035,.05+((variant+k)%3)*.015,[.35,.35,.34],5,3);}
 mat=0;}
// Kick scooter: deck, stem (towards d: +1 for Boris facing +z, -1 for oncoming couriers), bar with grips, fenders, wheels, bell.
function scooterProp(x,y,z,d,deck,pole,roll=0){mat=6;box(x,y+.18,z,.22,.17,1.2,deck);box(x,y+.8,z+d*.47,.10,1.4,.1,pole);box(x,y+1.5,z+d*.47,.7,.08,.08,colors.dark);box(x,y+.30,z+d*.62,.20,.24,.06,pole);for(const zz of [-.5,.5]){wheel(x,y+.17,z+zz,.17,.10,1,roll);mat=6;box(x,y+.36,z+zz,.12,.03,.3,[.35,.37,.36]);}mat=9;box(x,y+.28,z,.29,.025,.8,[.47,.48,.44]);for(const side of [-1,1])box(x+side*.28,y+1.5,z+d*.47,.17,.11,.11,[.14,.16,.15]);mat=6;box(x+.30,y+1.52,z+d*.47,.06,.06,.06,[.80,.72,.30]);
 // Rear fender brake: the curved flap over the back wheel you step on to press it down onto the tyre.
 mat=6;boxX(x,y+.36,z-d*.58,.15,.30,.03,[.24,.25,.27],-d*.60);mat=0;}
// A knocked-down courier: the scooter lies on its side, the rider sprawls next to it.
function crashedScooter(x,z,o){const s=(o.hue||0)>3?-1:1,k=Math.min(1,o.crash/.5);mat=6;box(x+s*.12,.11,z,.17,.22,1.2,colors.dark);box(x-s*.7,.06,z-.47,1.4,.1,.1,[.84,.78,.3]);box(x-s*1.4,.06,z-.47,.08,.08,.7,colors.dark);mat=9;for(const zz of [-.5,.5])ellipsoid(x+s*.05,.10,z+zz,.17,.10,.17,[.07,.085,.09],8,4);mat=0;person(x-s*.6,0,z+.6,time*2,[.55,.24,.13],false,false,{rider:true,yaw:Math.PI+s*.5,fall:k,hue:o.hue||0});}
// Jetpack on Boris's back: two tanks, nozzles and flickering flames.
// pitch tilts the whole pack forward around its mount point (roughly the small of the back) so it follows the
// same near-horizontal, head-first lean the flying pose above uses -- unrotated, it used to stay bolt upright
// on his back no matter how far forward he'd pitched, looking bolted on rather than worn.
function jetProp(x,y,z,pitch=0){const cp=Math.cos(pitch),sp=Math.sin(pitch),py0=y+1.30;const P=(dx,dy,dz)=>[x+dx,py0+dy*cp-dz*sp,z+dy*sp+dz*cp];
for(const s of [-1,1]){mat=7;let p1=P(s*.17,-.35,-.30),p2=P(s*.17,.20,-.30);limb(p1,p2,.10,.10,[.62,.64,.66],10);ellipsoid(p2[0],p2[1],p2[2],.10,.06,.10,[.72,.74,.76],10,4);mat=6;let p3=P(s*.17,-.42,-.30),p4=P(s*.17,-.35,-.30);limb(p3,p4,.06,.09,[.25,.26,.28],8);
 // Checked the actual camera-space depth, not just the angle: at this steep a pitch, "further along the exhaust
 // direction" measures as *closer* to the camera, not farther (the nozzle direction is now pointed almost
 // straight at it, which is correct -- that's the thrust that pushes him away from the camera). So ageing smoke
 // sitting on the flame's own line will always end up nearer the eye than the flame, no matter how it's tuned
 // along that one axis -- it has to move off that line instead. Spreading each puff outward from its nozzle as
 // it ages (real exhaust disperses sideways, not just backward) keeps it out of the flame's own sightline.
 mat=9;for(let p=0;p<3;p++){const ph=(time*1.4+p/3+(s>0?.15:0))%1,psz=.045+ph*.10,p7=P(s*.17+s*ph*.22+Math.sin(time*3+p+s)*.03,-.95-ph*.70,-.30);ellipsoid(p7[0],p7[1],p7[2],psz,psz,psz,[.50+ph*.15,.50+ph*.15,.53+ph*.15],6,3);}
 mat=12;const f=.35+.25*Math.sin(time*40+s),fBase=P(s*.17,-.42,-.30),fLen=.30+f*.30,cLen=.16+f*.16;let p5=P(s*.17,-.42-fLen,-.30);limb(fBase,p5,.07,.01,[1,.72,.25],8);let p6=P(s*.17,-.42-cLen,-.30);limb(fBase,p6,.045,.008,[1,.95,.75],6);}
mat=7;{
 // box()'s own rot only spins it around world Y (yaw) -- fine for upright street props, but this plate has to
 // tilt with the tanks around it, which is a pitch (Y/Z) turn instead. So build its 8 corners through the same
 // P() used for everything else here rather than through box(), which would've kept the plate's faces flat to
 // world space no matter what pitch was passed in -- the exact way the flame stayed a vertical blob earlier.
 const w=.30,h=.36,d=.06,pc=pack([.35,.30,.22]),pts=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(cn=>P(cn[0]*w/2,-.05+cn[1]*h/2,-.19+cn[2]*d/2));
 for(const fc of faces){const nx=fc[6],ny=fc[7]*cp-fc[8]*sp,nz=fc[7]*sp+fc[8]*cp;for(let j=0;j<6;j++){const pt=pts[fc[j]];vertices[vi++]=pt[0];vertices[vi++]=pt[1];vertices[vi++]=pt[2];vertices[vi++]=nx;vertices[vi++]=ny;vertices[vi++]=nz;vertices[vi++]=pc;vertices[vi++]=mat}}
}mat=0;}
// New pick-up icons: a winged sneaker, a jetpack and a little scooter.
function sneakerIcon(x,y,z,a){mat=6;const P=spun(x,y,z,a),B=(dx,dy,dz,w,h,d,col)=>{const p=P(dx,dy,dz);box(p[0],p[1],p[2],w,h,d,col,a)};B(0,-.22,0,.34,.14,.78,[.96,.96,.94]);B(0,-.02,-.08,.30,.26,.52,[.92,.30,.20]);B(0,.10,.16,.26,.14,.30,[.92,.30,.20]);B(0,-.30,0,.36,.06,.82,[.20,.22,.24]);for(let k=0;k<3;k++)B(0,.02+k*.06,-.28+k*.06,.24,.02,.03,[.98,.98,.96]);mat=12;B(0,.14,-.05,.10,.10,.10,[1,.92,.40]);mat=0;}
function jetIcon(x,y,z,a){const P=spun(x,y,z,a);for(const s of [-1,1]){mat=7;limb(P(s*.16,-.20,0),P(s*.16,.28,0),.10,.10,[.62,.64,.66],10);mat=6;limb(P(s*.16,-.30,0),P(s*.16,-.20,0),.06,.10,[.25,.26,.28],8);mat=12;limb(P(s*.16,-.50,0),P(s*.16,-.30,0),.03,.06,[1,.72,.25],8);}mat=7;const p=P(0,.05,.10);box(p[0],p[1],p[2],.26,.30,.06,[.35,.30,.22],a);mat=0;}
function scooterIcon(x,y,z,a){const P=spun(x,y,z,a),B=(dx,dy,dz,w,h,d,col)=>{const p=P(dx,dy,dz);box(p[0],p[1],p[2],w,h,d,col,a)};mat=6;B(0,-.28,0,.12,.06,.62,[.16,.52,.36]);B(0,.02,.28,.05,.62,.05,[.84,.78,.3]);B(0,.34,.28,.40,.05,.05,colors.dark);mat=9;for(const dz of [-.28,.28]){const p=P(0,-.34,dz);ellipsoid(p[0],p[1],p[2],.05,.10,.10,[.08,.09,.10],8,4);}mat=0;}
function bench(x,z){mat=5;for(let i=0;i<4;i++){box(x,.60,z-.24+i*.16,1.65,.08,.12,colors.wood);box(x,.82+i*.13,z+.32,1.65,.09,.09,colors.wood);}mat=6;for(const side of [-1,1]){box(x+side*.64,.31,z,.07,.60,.43,colors.dark);box(x+side*.73,.8,z,.06,.36,.06,colors.dark);box(x+side*.73,.96,z,.07,.06,.63,colors.dark);}mat=0;}
// Pick-ups are recognisable objects, not cubes: a horseshoe magnet, a heater shield and a gold x2 coin, all spinning.
function spun(x,y,z,a){const c=Math.cos(a),s=Math.sin(a);return (dx,dy,dz)=>[x+dx*c+dz*s,y+dy,z-dx*s+dz*c];}
function magnetIcon(x,y,z,a){mat=6;const P=spun(x,y,z,a),red=[.82,.16,.12],tip=[.86,.88,.92];for(const side of [-1,1]){limb(P(side*.22,-.32,0),P(side*.22,.02,0),.075,.075,red,8);limb(P(side*.22,-.32,0),P(side*.22,-.19,0),.079,.079,tip,8);}let prev=P(-.22,.02,0);for(let i=1;i<=7;i++){const t=Math.PI*(1-i/7),q=P(Math.cos(t)*.22,.02+Math.sin(t)*.22,0);limb(prev,q,.075,.075,red,8);prev=q;}}
function shieldIcon(x,y,z,a){mat=6;const P=spun(x,y,z,a),B=(dx,dy,dz,w,h,d,col)=>{const p=P(dx,dy,dz);box(p[0],p[1],p[2],w,h,d,col,a)},steel=[.24,.50,.80],rim=[.10,.20,.38],gold=[.95,.78,.28];B(0,.12,-.005,.68,.36,.06,rim);B(0,-.12,-.005,.52,.22,.06,rim);B(0,-.27,-.005,.30,.16,.06,rim);B(0,.12,0,.62,.32,.09,steel);B(0,-.12,0,.46,.18,.09,steel);B(0,-.27,0,.24,.14,.09,steel);B(0,-.04,-.05,.08,.48,.02,gold);B(0,.10,-.05,.34,.08,.02,gold);}
const GLYPH_X=['1...1','.1.1.','..1..','.1.1.','1...1'],GLYPH_2=['11111','....1','....1','11111','1....','1....','11111'];
function coinIcon(x,y,z,a){mat=6;const P=spun(x,y,z,a),gold=[.96,.80,.30],edge=[.72,.55,.15],ink=[.32,.19,.05];limb(P(0,0,-.035),P(0,0,.035),.36,.36,edge,18);limb(P(0,0,-.036),P(0,0,-.035),0,.36,gold,18);limb(P(0,0,.035),P(0,0,.036),.36,0,gold,18);const cell=.052;for(const [glyph,ox] of [[GLYPH_X,-.30],[GLYPH_2,.03]]){const rows=glyph.length;glyph.forEach((row,r)=>{for(let c=0;c<row.length;c++)if(row[c]==='1'){const p=P(ox+c*cell,(rows/2-r-.5)*cell,-.046);box(p[0],p[1],p[2],cell,cell,.02,ink,a);}});}}
// Pigeons loiter on the asphalt in ones or flocks and scatter when the runner gets close.
function spawnPigeons(z){const n=Math.random()<.4?1:Math.random()<.65?2+rand(2):4+rand(4),birds=[];for(let i=0;i<n;i++)birds.push({x:(Math.random()-.5)*1.9,y:0,z:(Math.random()-.5)*1.9,vx:0,vy:0,vz:0,ph:Math.random()*6.28,face:Math.random()*6.28,tone:rand(4)});objects.push({type:'pigeons',lane:rand(3)-1,z,birds});}
function pigeons(o,dt){if(!o.fly&&o.z-distance<8.5+speed*.12){o.fly=true;sfx('flutter');for(const b of o.birds){const away=Math.sign(o.lane*2.15+b.x-px)||(Math.random()<.5?-1:1);b.vx=away*(1.2+Math.random()*2.2);b.vy=2.4+Math.random()*1.8;b.vz=1.5+Math.random()*2.5;b.face=Math.atan2(b.vx,b.vz);}}
 if(o.fly){for(const b of o.birds){b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;b.vy+=1.3*dt;b.vx*=1-.35*dt;}if(o.birds.every(b=>b.y>7))o.done=true;}}
function pigeon(x,y,z,face,flap,fly,ph,tone=0){const S=1.5,sx=Math.sin(face),cx=Math.cos(face),body=[[.46,.48,.55],[.30,.31,.36],[.72,.66,.60],[.52,.44,.40]][tone&3],dark=[[.28,.30,.38],[.18,.19,.24],[.60,.52,.46],[.36,.28,.26]][tone&3],neck=[.24,.50,.42],peck=fly?0:Math.max(0,Math.sin(time*5+ph))*.04*S;
 ellipsoid(x,y+.09*S,z,.095*S,.08*S,.115*S,body,8,5);ellipsoid(x+sx*.07*S,y+.135*S-peck*.5,z+cx*.07*S,.05*S,.042*S,.05*S,neck,6,4);ellipsoid(x+sx*.12*S,y+.165*S-peck,z+cx*.12*S,.046*S,.046*S,.046*S,dark,6,4);box(x+sx*.165*S,y+.16*S-peck,z+cx*.165*S,.02*S,.015*S,.035*S,[.85,.55,.25],face);
 mat=12;for(const s of [-1,1])ellipsoid(x+sx*.145*S+cx*s*.028*S,y+.175*S-peck,z+cx*.145*S-sx*s*.028*S,.011*S,.011*S,.011*S,[.08,.07,.06],4,3);mat=0;
 box(x-sx*.15*S,y+.10*S,z-cx*.15*S,.06*S,.02*S,.12*S,dark,face);
 for(const s of [-1,1]){const px_=cx*s,pz_=-sx*s,reach=(fly?.26:.09)*S,spread=(fly?.5+flap*.5:.15)*S,tipY=y+.10*S+(fly?flap*.20:-.03)*S;limb([x+px_*.06*S,y+.12*S,z+pz_*.06*S],[x+px_*reach,tipY,z+pz_*reach],.045*S,.012*S,[.38,.40,.47],4);if(fly)ellipsoid(x+px_*reach*.7,tipY+.01*S,z+pz_*reach*.7,.09*S,.012*S,spread*.16,dark,5,2,face);}
 if(!fly)for(const s of [-1,1])box(x+cx*s*.035*S,y+.02*S,z-sx*s*.035*S,.02*S,.04*S,.045*S,[.85,.45,.20],face);}
const CHASE_SECONDS=12,ROLL_DURATION=.76;let lastDistrict=0;
// One day per 2.4 km: morning start, sunset around 950 m, night until about 1.7 km, dawn, and round again. Districts change every 800 m.
const mixc=(a,b,k)=>[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k];const DISTRICTS=['спальный район','старый центр','промзона'];
function timeOfDay(){const p=((distance+320)/2400)%1,day=p<.40?1:p<.53?1-smooth((p-.40)/.13):p<.84?0:smooth((p-.84)/.12),dusk=1-Math.abs(2*day-1);return {day,dusk,fog:mixc(mixc([.09,.11,.18],[.68,.79,.87],day),[.82,.58,.44],dusk*.7)};}let boots=0,jet=0,ride=0,rideWheel=0,camLift=0,knockdown=0,crashHit=false;let shieldMax=0,magnetMax=0,doubleMax=0,bootsMax=0,jetMax=0,rideMax=0;
// Boris keeps accelerating: fast until 2.5 km, then more gently up to 46 m/s (90 km/h on the dial). The speedometer is a separate, human-looking scale:
// a jog of 5 km/h at the start, ~30 km/h at the old ceiling, and frankly silly numbers after that.
const paceAt=d=>d<2500?11+d*.006:Math.min(46,26+(d-2500)*.004),kmh=s=>Math.round(s<=11?s/11*5:s<=26?5+(s-11)*(25/15):30+(s-26)*3);let grounded=true,surfaceY=0,surfaceFloor=0,rollQueued=false;let slideBlend=0;let chase=0,stumble=0,animTime=0,lean=0,landing=0,catchTime=0,runT=0,gaitPhase=0,copGaitPhase=0;
// Catch cinematic: Boris trips and slides, the world brakes, Semyonych runs in, whistles and hauls him up before the result sheet.
let caughtT=0,copZ=-8,copArrive=1,catchDecel=12,whistled=false;const lerp=(a,b,k)=>a+(b-a)*k,smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
let copX0=.38,copYawFrom=0;
// Semyonych on the street. 'ambush': waits at the kerb ahead facing the runner and whistles as Boris passes; 'chase': runs behind,
// follows Boris's lane with a delay and meets the same obstacles — dodges most, trips over some and loses ground; 'giveup': stops,
// turns round and stands panting while the street carries him away. Ten metres behind and the chase is over.
const OBST=['car','truck','barrier','bar','scooter','debris'];
let cop={mode:'off',z:-12,x:.4,side:1,anim:0,yaw:0,t:0,trip:0,tripDur:1,kind:'',dodge:0,dodgeX:0,lean:0,whistle:0,whistled:false,turning:0,turnDur:1,yawFrom:0,startRel:0,speed0:0,winded:0};
let glance={t:0,dur:0,side:1,next:9};
const glanceAt=(dur,side,delay=0)=>{glance.t=-delay;glance.dur=dur;glance.side=side;};
const glanceLook=()=>glance.dur<=0||glance.t<0?0:smooth(Math.min(1,glance.t/.30))*smooth((glance.dur-glance.t)/.34)*glance.side;
function updateGlance(dt){glance.t+=dt;if(glance.dur>0&&glance.t>glance.dur)glance.dur=0;glance.next-=dt;
 if(glance.next<=0&&glance.dur<=0){const chased=cop.mode==='chase';glance.next=chased?2.4+Math.random()*1.3:8+Math.random()*6;if(grounded&&slide<=0&&stumble<=0)glanceAt(chased?.85:.7,chased?cop.side:(Math.random()<.5?-1:1));}}
function startChase(){cop.trip=0;cop.dodge=0;cop.whistle=0;cop.whistled=false;cop.winded=0;cop.lean=0;
 if((cop.mode==='giveup'||cop.mode==='chase')&&cop.z>-9){cop.startRel=cop.mode==='giveup'?lerp(cop.speed0,0,smooth((cop.t-.4)/.9))-speed:0;cop.yawFrom=cop.yaw;cop.turning=cop.turnDur=.5;cop.mode='chase';cop.t=0;return;}
 // Always from behind: he only ever catches up, never waits ahead.
 cop.side=Math.random()<.5?-1:1;cop.anim=0;cop.t=0;cop.turning=0;cop.mode='chase';cop.z=-7.5;cop.x=px+cop.side*.85;cop.yaw=0;glanceAt(1.2,cop.side,.4);}
function giveUp(cs=speed){cop.mode='giveup';cop.t=0;cop.speed0=Math.max(0,cs);chase=0;glanceAt(1.0,cop.side,.3);}
function copTrip(type){cop.trip=cop.tripDur=type==='bar'?1.3:1.15;cop.kind=type;sfx('trip');}
function updateCop(dt){if(cop.mode==='off')return;cop.t+=dt;cop.whistle=Math.max(0,cop.whistle-dt*2.2);
 if(cop.mode==='ambush'){cop.z-=speed*dt;if(cop.z<6.5&&!cop.whistled){cop.whistled=true;cop.whistle=1;sfx('whistle');glanceAt(1.1,cop.side,.15);}
  if(cop.z<-1.2){if(chase>0){cop.mode='chase';cop.t=0;cop.anim=0;cop.yawFrom=Math.PI;cop.turning=cop.turnDur=.6;cop.startRel=-speed;}else cop.mode='off';}return;}
 // Gives up: spins round while still backpedalling at pace for a moment (so the turn happens on screen), then brakes and doubles over.
 if(cop.mode==='giveup'){const k=smooth((cop.t-.4)/.9),cs=lerp(cop.speed0,0,k);cop.z+=(cs-speed)*dt;cop.anim+=dt*(cs*1.25+(cop.t>1.3?2:0));cop.yaw=Math.PI*smooth(cop.t/.4);cop.winded=smooth((cop.t-.5)/.6);if(cop.z<-12)cop.mode='off';return;}
 if(chase<=0){giveUp();return;}
 cop.trip=Math.max(0,cop.trip-dt);cop.dodge=Math.max(0,cop.dodge-dt);cop.winded=Math.max(0,cop.winded-dt*3);
 const age=cop.trip>0?cop.tripDur-cop.trip:0;
 let rel=cop.trip>0?(age<.6?-4:-1):cop.z<-5?3.4:cop.z<-3.5?2.6:cop.z<-2.6?1.5:0;if(ride>0)rel-=2.5;
 if(cop.turning>0){cop.turning=Math.max(0,cop.turning-dt);const k=smooth(1-cop.turning/cop.turnDur);cop.yaw=lerp(cop.yawFrom,0,k);rel=lerp(cop.startRel,rel,k);}else cop.yaw=0;
 cop.z+=rel*dt;if(cop.z>-2.5&&cop.trip<=0)cop.z=-2.5;const copSpd=Math.max(0,speed+rel);cop.anim+=dt*copSpd*1.25;const copStride=3+7.2*Math.min(1,copSpd/35);copGaitPhase=(copGaitPhase+copSpd*dt/copStride)%1;
 const tx=cop.dodge>0?cop.dodgeX:Math.max(-2.7,Math.min(2.7,px+cop.side*.85)),dx=tx-cop.x;cop.x+=dx*Math.min(1,dt*(cop.dodge>0?8:4.5));cop.lean+=(Math.max(-1,Math.min(1,dx*.5))-cop.lean)*Math.min(1,dt*8);
 if(cop.trip<=0&&cop.turning<=0&&cop.z>-4.5){const at=distance+cop.z,ahead=speed*.42+1.3;
  for(const o of objects){if(o.done||o.copSeen||!OBST.includes(o.type))continue;const d=o.z-(o.type==='truck'?3.8:0)-at;if(d>ahead||d<-.6||Math.abs(o.lane*2.15-cop.x)>1.15)continue;o.copSeen=true;
   const p=({debris:.30,barrier:.45,bar:.65,car:.25,truck:.30,scooter:.40})[o.type]+(cop.dodge>0?.25:0);
   const lanes=[o.lane-1,o.lane+1].filter(l=>Math.abs(l)<=1&&!objects.some(q=>q!==o&&!q.done&&OBST.includes(q.type)&&q.lane===l&&Math.abs(q.z-o.z)<2.6+(q.type==='truck'?3.8:0)));
   if(Math.random()<p||!lanes.length)copTrip(o.type);else{lanes.sort((a,b)=>Math.abs(a*2.15-px)-Math.abs(b*2.15-px));cop.dodge=.9;cop.dodgeX=lanes[0]*2.15+cop.side*.3;}
   break;}}
 if(cop.z<-9.5)giveUp(speed+rel);}
let mode='home',distance=0,speed=11,lane=0,px=0,jumpY=0,vy=0,slide=0,objects=[],nextRow=24,runBottles=0,shield=0,magnet=0,double=0,invincible=0,time=0,scenery=0,hitFlash=0,tab='upgrades',last=0,missionStart=0,runGold=0;
let runLetters=new Set(),pickupMode='bottles';
// 3x5 bitmap glyphs for the free-floating letter pickups (word СКИН) -- same font data as the courier box lettering
// in art-source/build_characters.py, ported here since these are drawn as free-standing env-renderer boxes, not
// painted onto a character mesh.
const LETTER_FONT={'С':'111100100100111','К':'101101110101101','И':'101101111111101','Н':'101101111101101'};
const LETTER_FONT_KEYS=Object.keys(LETTER_FONT);
// Single source of truth for an upgrade level's price -- shop() (display) and the buy handler (actual charge)
// must never compute this independently again: they drifted apart once already (display said 1200, the charge
// still took the old 60) and a player would see one price but pay another.
const upgradeCost=lv=>(lv+1)*1200;
const rand=n=>Math.floor(Math.random()*n);const PERKS=['magnet','magnet','shield','double','double','sneakers','jetpack','ride'];let lastPerk=-999;
// A row: one safe lane with bottles (now and then a perk, never two within 140 m), obstacles elsewhere. Sometimes a lane gets a convoy
// of vans instead — the "second floor": jump onto the roofs and run along them collecting bottles. Returns the extra length a convoy takes.
function generateRow(z){const safe=rand(3)-1;const difficulty=Math.min(1,distance/700);let extra=0;const convoy=distance>120&&Math.random()<.14?[-1,0,1].filter(l=>l!==safe)[rand(2)]:null;
 for(let l=-1;l<=1;l++){if(l===safe){for(let k=0;k<4;k++)objects.push({type:'bottle',lane:l,z:z+k*1.6});if(Math.random()<.11&&z-lastPerk>140){lastPerk=z;objects.push({type:PERKS[rand(PERKS.length)],lane:l,z:z+8});}}
  else if(l===convoy){const n=2+rand(2),variant=rand(4);for(let i=0;i<n;i++){const van={type:'truck',lane:l,z:z+3.9+i*8.6,variant:(variant+i)%4};objects.push(van);for(let k=0;k<4;k++)objects.push({type:'bottle',lane:l,z:van.z-2.4+k*1.6,y:1.85,follow:van,offset:-2.4+k*1.6});}extra=n*8.6;}
  else if(Math.random()<.65+difficulty*.3){const type=['car','barrier','bar','scooter','debris'][rand(5)],o={type,lane:l,z,variant:rand(4),hue:[0,1.05,2.1,3.15,4.2,5.25][rand(6)]};objects.push(o);if(type==='car')objects.push({type:'bottle',lane:l,z:z+.12,y:1.295,follow:o,offset:.12});}
  else{objects.push({type:'bottle',lane:l,z:z+2});}}
 if(Math.random()<.22)spawnPigeons(z+11+rand(5));
 // Rare achievement pickups, always in the safe lane so getting them is about spotting them, not risking a hit.
 if(pickupMode==='bottles'&&!save.owned.includes(7)&&Math.random()<.03)objects.push({type:'bottle',lane:safe,z:z+9,gold:true});
 if(pickupMode==='letters'&&!save.owned.includes(6)&&Math.random()<.025){const left=LETTER_FONT_KEYS.filter(c=>!runLetters.has(c));if(left.length)objects.push({type:'letter',lane:safe,z:z+9,ch:left[rand(left.length)]});}
 return extra;}
// Perks: what each pick-up does.
function perk(type){if(type==='shield'){shield=8+save.shield*2;shieldMax=shield;}if(type==='magnet'){magnet=7+save.magnet*3;magnetMax=magnet;}if(type==='double'){double=9;doubleMax=9;}if(type==='sneakers'){boots=9;bootsMax=9;}if(type==='jetpack')startJet();if(type==='ride'){ride=10;rideWheel=0;rideMax=10;}sfx('power');toast({shield:'Щит готов',magnet:'Магнит включён',double:'Бутылки ×2',sneakers:'Кроссовки: высокий прыжок',jetpack:'Ранец! Держись крепче',ride:'Самокат! Держи баланс'}[type]);}
// Bonuses bought in the shop and carried into the run in a "pocket" (save.stock), used on demand instead of
// waiting to find one on the street -- press E, or tap its chip in the inventory tray, to burn one charge.
const STOCK_ITEMS=[['shield','🛡️','Ватник про запас','Щит сразу, как будто подобрал на улице.',400],['magnet','🧲','Магнит про запас','Притягивает бутылки несколько секунд.',250],['double','×2','Талон на двойную сдачу','Бутылки по двойному тарифу 9 секунд.',200],['sneakers','👟','Запасные кроссовки','Высокий прыжок на 9 секунд.',300],['jetpack','🎒','Запасной ранец','Взлёт и дорожка бутылок в небе.',450],['ride','🛴','Прокатный самокат','Разгон на 10 секунд, держит один удар.',350]];
function useStock(type){if(mode!=='run'||!save.stock[type])return;save.stock[type]--;persist();perk(type);renderInventory();}
// Achievement skins: unlocked mid-run the instant the condition is actually met (not just checked at the end),
// so a run that ends badly right after still keeps the reward. Persisted immediately -- if the tab closes a
// second later, the unlock isn't lost.
// Achievement unlock: a bigger, louder moment than a plain toast -- the message gets a glow and a burst of
// confetti behind it, so a new skin actually feels earned instead of blending into routine pickup toasts.
let celebrateTimer;
function celebrate(msg){toast(msg);const t=$('toast');t.classList.add('celebrate');clearTimeout(celebrateTimer);celebrateTimer=setTimeout(()=>t.classList.remove('celebrate'),2200);
 const layer=document.createElement('div');layer.className='confetti';const colors=['#d5f65a','#ffd166','#ef476f','#06d6a0','#4cc9f0','#ffffff'];
 for(let k=0;k<28;k++){const p=document.createElement('i'),ang=Math.random()*360,dist=38+Math.random()*34,dur=.7+Math.random()*.6,delay=Math.random()*.15;p.style.cssText=`--a:${ang}deg;--d:${dist}vh;--t:${dur}s;--delay:${delay}s;background:${colors[k%colors.length]}`;layer.appendChild(p);}
 $('game').appendChild(layer);setTimeout(()=>layer.remove(),1600);}
function unlockSkin(i,msg){if(save.owned.includes(i))return;save.owned.push(i);persist();celebrate(msg);sfx('power');}
function renderInventory(){const owned=STOCK_ITEMS.filter(([k])=>save.stock[k]>0);$('inventory').innerHTML=owned.map(([k,ic])=>`<button class="inv-chip" data-use="${k}">${ic}<b>${save.stock[k]}</b></button>`).join('');}
// Jetpack: climb to 4.6 m and lay a trail of bottles up there that wanders between lanes.
function startJet(){jet=6.5;jetMax=6.5;grounded=false;vy=0;slide=0;rollQueued=false;let l=lane;for(let d=8;d<speed*6.5*1.25;d+=1.6){if(Math.random()<.08)l=Math.max(-1,Math.min(1,l+(Math.random()<.5?-1:1)));objects.push({type:'bottle',lane:l,z:distance+d,y:4.1});}}
function start(){scenery=0;grounded=true;surfaceY=0;rollQueued=false;slideBlend=0;chase=0;stumble=0;catchTime=0;animTime=0;landing=0;lean=0;boots=0;jet=0;ride=0;rideWheel=0;bootsMax=0;jetMax=0;rideMax=0;lastPerk=-999;lastDistrict=0;knockdown=0;cop.mode='off';cop.z=-12;glance.dur=0;glance.next=8+Math.random()*5;runT=mode==='over'?.5:0;audioStart();distance=0;speed=11;lane=0;px=0;jumpY=0;vy=0;slide=0;objects=[];nextRow=24;runBottles=0;runGold=0;runLetters=new Set();rewardedAdShownThisRun=false;{const needG=!save.owned.includes(7),needL=!save.owned.includes(6);pickupMode=needG&&needL?(Math.random()<.5?'bottles':'letters'):needL?'letters':'bottles';}shield=save.shield>0?4+save.shield*2:0;shieldMax=shield;magnet=0;magnetMax=0;double=0;doubleMax=0;invincible=0;missionStart=save.total;mode='run';rewardedContinueUsed=false;panel.innerHTML='';$('hud').hidden=false;$('controls').hidden=!touchUI;$('perks').hidden=false;$('inventory').hidden=false;renderInventory();$('footer').hidden=true;save.runs++;persist();toast(touchUI?'Свайпы влево/вправо · вверх — прыжок · вниз — перекат':'← → · вверх/пробел — прыжок · вниз — перекат');}
// Ad adapter: one spot for the whole game to ask for a rewarded or interstitial view through, so continueRun
// and the panel markup below never need to know which network is behind it. AdsGram only, for the Telegram
// Mini App build -- its script tag loads (index.html) only inside Telegram, after telegram-web-app.js is
// ready, so both controllers are initialised lazily here on first actual use rather than at page load, to not
// race that async script tag. Live mode: real views, real payout stats.
const ADSGRAM_REWARDED_ID='47370',ADSGRAM_INTERSTITIAL_ID='int-47955';let AdController=null,InterstitialController=null;
const Ads={
 async showRewarded(){if(!AdController){if(!window.Adsgram)throw Error('AdsGram SDK not loaded');AdController=window.Adsgram.init({blockId:ADSGRAM_REWARDED_ID});}await AdController.show();return true;},
 async showInterstitial(){if(!window.Adsgram)return false;try{if(!InterstitialController)InterstitialController=window.Adsgram.init({blockId:ADSGRAM_INTERSTITIAL_ID});await InterstitialController.show();return true;}catch(e){return false;}}
};
let rewardedContinueUsed=false,continuePending=false,rewardedAdShownThisRun=false;
// If the ad genuinely fails to load or the network/SDK errors out, don't block the continue on it or surface
// whatever raw technical message the ad SDK produced -- revive anyway, same as a real watched ad, just with a
// softer toast. Still capped to one continue per run either way (rewardedContinueUsed), so this can't be farmed.
async function tryRewardedContinue(){if(rewardedContinueUsed||continuePending||mode!=='over')return;continuePending=true;let ok=false;try{ok=await Ads.showRewarded();}catch(e){ok=false;}continuePending=false;if(mode!=='over')return;rewardedContinueUsed=true;if(ok)rewardedAdShownThisRun=true;continueRun(ok?undefined:'Похоже, рекламы сейчас нет — продолжаем так! 3 секунды защиты');}
// Interstitial: shown roughly every 3-5 fully-finished runs (not per finish() call, since one real run can hit
// finish() twice -- once into the revive offer, once for real -- see tryRewardedContinue/continueRun above),
// at the natural pause when the player actually leaves the final "caught" screen. Skipped for a run that just
// showed a real rewarded view, so a single death never stacks two ads back to back; the gap isn't reset in that
// case, so the postponed interstitial simply lands on the very next eligible run instead of resetting the count.
function randomInterstitialGap(){return 3+Math.floor(Math.random()*3);}
async function maybeShowInterstitial(){
 save.interstitial.runsSinceAd++;
 if(save.interstitial.runsSinceAd>=save.interstitial.nextAt&&!rewardedAdShownThisRun){
  save.interstitial.runsSinceAd=0;save.interstitial.nextAt=randomInterstitialGap();persist();
  try{await Ads.showInterstitial();}catch(e){}
 }else persist();
}
// Resume exactly where he was caught rather than starting over: keeps distance, bottles, district and upgrades,
// only clears the catch/chase state and the obstacles right around the revival point (so he doesn't just die
// again next frame in the same spot), and grants a few seconds of invincibility to get clear.
function continueRun(msg){mode='run';chase=0;stumble=0;knockdown=0;caughtT=0;catchTime=0;whistled=false;crashHit=false;cop.mode='off';cop.z=-12;jumpY=0;vy=0;grounded=true;surfaceY=0;slide=0;slideBlend=0;invincible=3;objects=objects.filter(o=>o.type==='bottle'||o.z<distance-5||o.z>distance+12);nextRow=Math.max(nextRow,distance+20);panel.innerHTML='';$('hud').hidden=false;$('controls').hidden=!touchUI;$('perks').hidden=false;$('inventory').hidden=false;renderInventory();$('footer').hidden=true;persist();toast(msg||'Второй шанс! 3 секунды защиты');}
function carSurface(o,at){const rel=at-o.z;return rel>=-.64&&rel<=.90?1.295:.905;}
function supportAt(x,at){let h=0,floor=0;for(const o of objects){if(o.done)continue;if(o.type==='car'&&Math.abs(x-o.lane*2.15)<.79&&Math.abs(at-o.z)<1.50){h=Math.max(h,carSurface(o,at));floor=Math.max(floor,.905);}if(o.type==='truck'&&Math.abs(x-o.lane*2.15)<.95&&Math.abs(at-o.z)<4.3){h=Math.max(h,truckSurface(o,at));floor=Math.max(floor,1.55);}}surfaceFloor=floor;return h;}
function damage(kind){if(mode!=='run'||invincible>0)return;hitFlash=.30;sfx('hit');if(ride>0){ride=0;invincible=1.5;sfx('trip');toast('Самокат — в хлам! Дальше пешком');return;}if(shield>0){shield=0;invincible=2+save.shield;toast('Ватник выдержал!');return;}if(kind==='fatal'||chase>0){startCatch(kind);return;}if(kind==='barrier'){chase=CHASE_SECONDS;stumble=.75;knockdown=.9;invincible=.9;startChase();sfx('trip');toast('Барьер сломан!');return;}chase=CHASE_SECONDS;stumble=.75;invincible=.65;startChase();toast('Семёныч рядом! Беги без ошибок');}
function startCatch(kind){mode='caught';caughtT=0;whistled=false;crashHit=kind==='fatal';if(kind==='fatal')speed=0;catchDecel=speed/.9;copZ=cop.mode==='off'?-8:Math.max(-8,Math.min(9,cop.z));copX0=cop.mode==='off'?px*.9+.38:cop.x;copYawFrom=cop.mode==='ambush'?Math.PI:cop.yaw;copArrive=Math.max(.75,Math.min(1.4,Math.abs(-1.05-copZ)/6));$('controls').hidden=true;persist();}
const vHalf=t=>t==='truck'?3.8:t==='car'?1.5:.65,laneOf=o=>Math.abs(o.lane*2.15-px)<(o.type==='truck'?1.0:.88);
// How far back a same-lane car/truck/scooter (o, own half-width oh) is allowed to close in on Boris during the
// catch cinematic: never past Boris's own frozen spot, AND never past the back of whichever other still-solid
// same-lane vehicle -- hit or not, car, truck or scooter -- is currently sitting closer to him than o is. Without
// the second half, a trailing vehicle stops clear of Boris but drives straight through whatever he actually hit.
const queueBound=(o,oh)=>{let b=distance+oh;for(const p of objects){if(p===o||p.done||p.crash||!['car','truck','scooter'].includes(p.type)||p.z>=o.z||!laneOf(p))continue;b=Math.max(b,p.z+vHalf(p.type)+oh);}return b;};
function caught(dt){caughtT+=dt;hitFlash=Math.max(0,hitFlash-dt);stumble=0;speed=Math.max(0,speed-dt*catchDecel);distance+=speed*dt;scenery+=speed*dt;
 if(jumpY>0){vy-=23*dt;jumpY=Math.max(0,jumpY+vy*dt);if(jumpY===0){vy=0;grounded=true;surfaceY=0;}}
 for(const o of objects){
  if(o.crash){o.crash+=dt;o.z-=dt*Math.max(0,3-o.crash*3);}
  else if(o.type==='scooter'){const sameLane=laneOf(o);o.z=sameLane?Math.max(queueBound(o,.65),o.z-dt*2):o.z-dt*2;}
  else if((o.type==='car'||o.type==='truck')&&!o.hit){
   // Boris is frozen here for the rest of the cinematic, but nothing else here knows that -- oncoming traffic
   // (another car, truck or scooter in the very lane he stopped in, still approaching, not the one he actually
   // hit) would otherwise just drive straight through his now-stationary body, or through whatever DID stop in
   // front of him, with no collision check running in this mode at all. queueBound clamps each of them to stop
   // behind Boris AND behind whichever other same-lane vehicle is currently closer to him than they are.
   const v=Math.max(1.2,speed*.13),sameLane=laneOf(o);
   o.z=sameLane?Math.max(queueBound(o,vHalf(o.type)),o.z-v*dt):o.z-v*dt;o.roll=(o.roll||0)-v*dt/.31;
  }
  if(o.follow&&!o.pull)o.z=o.follow.z+o.offset;
 }objects=objects.filter(o=>!o.done&&!o.pull&&o.z>distance-8-(o.type==='truck'?4:0));
 $('meters').textContent=Math.floor(distance)+' м';
 if(!whistled&&caughtT>=copArrive){whistled=true;sfx('whistle');}
 if(caughtT>=copArrive+1.7)finish();}
function action(a){if(mode!=='run')return;
 if(a==='left'||a==='right'){const next=lane+(a==='left'?-1:1);if(Math.abs(next)>1){damage('stumble');return;}const obstacle=objects.find(o=>!o.done&&['car','barrier','bar','scooter'].includes(o.type)&&o.lane===next&&Math.abs(o.z-distance)<(o.type==='car'?1.95:.8));if(obstacle&&!(obstacle.type==='car'&&jumpY>=carSurface(obstacle,distance)-.04)&&!(obstacle.type==='barrier'&&jumpY>.95)&&!(obstacle.type==='bar'&&slide>0&&jumpY<.15)){damage('stumble');return;}lane=next;}
 if(a==='jump'&&grounded){vy=boots>0?13.6:9.8;grounded=false;slide=0;slideBlend=0;rollQueued=false;sfx('jump');}
 if(a==='slide'){if(jet>0){jet=0;vy=-6;}else if(!grounded){vy=-13;rollQueued=true;}else if(slide<=0){slide=ROLL_DURATION;sfx('slide');}}}
// Semyonych never remembers what the charge is, so he invents one each time he catches up.
const CATCH_TITLES=['Ну что, добегался?','Гражданин, минутку!','Стоять, Гайкин!','Попался, голубчик','Так-так-так…'];
const CATCH_LINES=['Документы! Как это — нет? Тогда вы задержаны.','Гражданин Гайкин, вы обвиняетесь в незаконной сдаче стеклотары в особо крупном размере.','Наконец-то поймал! Зачем водку из магазина спёр?','Бег по проезжей части, прыжки по машинам, перекаты под перекладиной — это на три протокола.','Гражданин, минутку! Двадцать лет за вами бегаю — и вот.','Регистрация где? Теплотрасса — это не адрес, Борис.','Стой! Стрелять не буду — у меня только свисток.','Штраф за превышение скорости пешеходом. Тридцать километров в час пешком — это надо уметь.','Бутылки конфискуются как вещественное доказательство. Половина.','Пятнадцать суток. Или сдаёшь тару мне — по-соседски.'];
function finish(){const title=CATCH_TITLES[rand(CATCH_TITLES.length)],line=CATCH_LINES[rand(CATCH_LINES.length)];catchTime=0;chase=CHASE_SECONDS;mode='over';save.best=Math.max(save.best,Math.floor(distance));persist();$('controls').hidden=true;$('footer').hidden=false;const reviveBtn=!rewardedContinueUsed?`<button class="primary" data-do="revive">▶ Реклама — продолжить</button>`:`<button class="primary" data-do="start">Ещё забег →</button>`;const extraRow=!rewardedContinueUsed?`<button class="secondary" data-do="start">Новый забег</button>`:'';panel.innerHTML=`<div class="sheet caught"><div class="eyebrow">СЕМЁНЫЧ ДОГНАЛ</div><h2>${title}</h2><p>«${line}»<br>Бутылки уже в кармане. Ещё по одной?</p><div class="stats"><div><strong>${Math.floor(distance)} м</strong><small>ДИСТАНЦИЯ</small></div><div><strong class="lime">+${runBottles}</strong><small>БУТЫЛОК</small></div></div>${reviveBtn}<div class="row">${extraRow}<button class="secondary" data-do="shop">В приёмку</button><button class="secondary" data-do="home">Главная</button></div></div>`}
function pause(){if(mode==='run'){mode='pause';persist();panel.innerHTML='<div class="sheet"><div class="eyebrow">ПЕРЕКУР</div><h2>Улица подождёт</h2><p>Забег приостановлен.</p><button class="primary" data-do="resume">Продолжить →</button><div class="row"><button class="secondary" data-do="quit">Завершить забег</button></div></div>';}else if(mode==='pause')resume()}
function resume(){mode='run';panel.innerHTML='';audioStart()}
function home(){mode='home';$('hud').hidden=true;$('controls').hidden=true;$('perks').hidden=true;$('inventory').hidden=true;$('footer').hidden=false;panel.innerHTML=`<div class="eyebrow">БЕСКОНЕЧНЫЕ УЛИЦЫ. БОЛЬШИЕ ПЛАНЫ.</div><h1>ПИВНОЙ<br><em>РЫВОК</em></h1><p>Весь район — твоя полоса препятствий.<br>Собирай бутылки. Не попадайся Семёнычу.</p><div class="stats"><div><strong>${save.best} м</strong><small>ЛИЧНЫЙ РЕКОРД</small></div><div><strong class="lime">${save.wallet}</strong><small>В КАРМАНЕ</small></div></div><button class="primary" data-do="start">Погнали! →</button><div class="row"><button class="secondary" data-do="shop">Приёмка</button><button class="secondary" data-do="story">История</button><button class="secondary" data-do="settings">⋯</button></div><div class="hint">${touchUI?'Свайпы или кнопки внизу · вверх — прыжок, вниз — перекат':'← → или A/D · пробел / ↑ — прыжок · ↓ — перекат'}</div>`;if(!storageOK)toast('Сохранение недоступно — используйте экспорт')}
function shop(){mode='shop';$('hud').hidden=true;$('controls').hidden=true;$('perks').hidden=true;$('inventory').hidden=true;let items='';if(tab==='upgrades'){for(const [k,name,desc]of [['magnet','Магнит из мастерской','Магнит действует на 3 секунды дольше за уровень.'],['shield','Крепкий ватник','Щит на старте (6/8/10 с), подобранный щит держится дольше; +1 с защиты после удара за уровень.'],['bonus','Вместительная сумка','Каждая бутылка: шанс 15% / 30% / 45% на дополнительную.']]){const lv=save[k],cost=upgradeCost(lv);items+=`<div class="shop-item"><div class="info"><strong>${name} · ${lv}/3</strong><small>${desc}</small></div><button data-buy="${k}" ${lv===3||save.wallet<cost?'disabled':''}>${lv===3?'МАКС.':cost+' бут.'}</button></div>`}}else if(tab==='skins'){skins.forEach((s,i)=>{const owned=save.owned.includes(i);const locked=!owned&&s.req;items+=`<div class="shop-item">${skinThumbHtml(i,s,locked)}<div class="info"><strong>${s.name}</strong><small>${locked?'🔒 '+s.reqDesc:s.desc}</small></div><button data-skin="${i}" ${locked||save.skin===i||!owned&&save.wallet<s.price?'disabled':''}>${locked?'Закрыто':save.skin===i?'Надет':owned?'Надеть':s.price+' бут.'}</button></div>`})}else if(tab==='stock'){items+=`<p class="hint" style="margin:0 0 14px">Бонусы про запас: заберите с собой на улицу и включите сами, когда захотите (кнопка над стрелками или клавиша E).</p>`;STOCK_ITEMS.forEach(([k,ic,name,desc,price])=>{const n=save.stock[k]||0;items+=`<div class="shop-item"><div class="info"><strong>${ic} ${name} · есть: ${n}</strong><small>${desc}</small></div><button data-stockbuy="${k}" ${save.wallet<price?'disabled':''}>${price} бут.</button></div>`})}else{[['Первая сотня',save.total,100,40],['Дорога домой',save.best,1000,100],['Постоянный клиент',save.runs,10,70]].forEach(([n,v,goal,reward],i)=>{items+=`<div class="shop-item"><div class="info"><strong>${n}</strong><small>${Math.min(v,goal)} / ${goal} ${i===0?'бутылок':i===1?'метров':'забегов'}</small></div><button data-claim="${i}" ${v<goal||save.claims.includes(i)?'disabled':''}>${save.claims.includes(i)?'Получено':'+'+reward}</button></div>`})}panel.innerHTML=`<div class="sheet"><div class="eyebrow">ПРИЁМ СТЕКЛОТАРЫ</div><h2>Приёмка у Тамары</h2><p>В кармане <b class="lime">${save.wallet} бутылок</b></p><div class="tabs">${[['upgrades','Прокачка'],['stock','Бонусы'],['skins','Скины'],['missions','Задания']].map(([k,n])=>`<button data-tab="${k}" class="${tab===k?'active':''}">${n}</button>`).join('')}</div>${items}<button class="primary" data-do="start">На улицу →</button><div class="row"><button class="secondary" data-do="home">Назад</button></div></div>`}
function story(){mode='story';panel.innerHTML='<div class="sheet"><div class="eyebrow">ХРОНИКИ ЗАРЕЧЕНСКА · 01</div><h2>Борис и большое завтра</h2><p>Борис Гайкин когда-то чинил трамваи. Депо закрыли, общежитие продали — и он остался без дома. Теперь его адрес — теплотрасса у седьмого квартала, а мечта — своя маленькая мастерская.</p><p>Тамара из приёмки обещала придержать старый гараж. Плата простая: сдавай стеклотару, копи и не сдавайся. Борис объявил свой личный марафон.</p><p>Но участковый Семёныч увидел, как Борис перемахнул через ограду, и пустился следом. За что именно задерживать — он придумает по дороге.</p><p>Впереди панельные дворы, старый центр с витринами и промзона за сеткой-рабицей; день сменяется ночью, и фонари загораются один за другим. Мешают машины, фургоны, ремонтные барьеры и самокатчики. У каждого есть дела. У Бориса — большое завтра.</p><button class="primary" data-do="home">Понятно, погнали</button></div>'}
function settings(){mode='settings';const controlsHelp=touchUI?'Свайп влево/вправо или кнопки ← → внизу — сменить полосу<br>Свайп вверх или кнопка ↑ — перепрыгнуть барьер<br>Свайп вниз или кнопка ↓ — перекат под красной перекладиной<br>Значок над кнопками — включить купленный про запас бонус<br>Кнопка паузы вверху экрана — пауза.':'← → / A D — сменить полосу<br>↑ / W / пробел — перепрыгнуть барьер<br>↓ / S — перекат под красной перекладиной<br>E — включить купленный про запас бонус<br>Esc / P — пауза.';panel.innerHTML=`<div class="sheet"><h2>Как играть</h2><p>${controlsHelp} На машины можно запрыгивать, бежать по крыше и прыгать с неё. Самокатчиков обходите.</p><p>Лёгкая ошибка приближает Семёныча. Вторая, пока он рядом, — поимка. Двенадцать секунд чистого бега или пара его падений — отрыв: он тоже спотыкается о мусор и барьеры и влетает в перекладины. Удар в машину, фургон, самокатчика или перекладину завершает забег. Сверху на машины и фургоны можно запрыгивать и бежать по крышам — там тоже бутылки. Щит поглощает удар, но держится ограниченное время.</p><p>Бонусы: магнит, щит, удвоение, кроссовки (высокий прыжок), ранец (полёт над улицей с дорожкой бутылок; вниз — спуститься раньше) и самокат (разгон, принимает на себя один удар). На каждой группе препятствий остаётся свободная полоса.</p><p>Прогресс сохраняется в этом браузере. Для переноса в Telegram или на другое устройство экспортируйте сохранение, затем импортируйте файл там.</p><div class="row"><button class="secondary" data-do="export">Экспорт</button><button class="secondary" data-do="import">Импорт</button></div><p class="hint">iPhone: Safari → «Поделиться» → «На экран Домой». Звук включается после касания.</p><button class="primary" data-do="home">Назад</button></div>`}
panel.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||b.disabled)return;audioStart();const d=b.dataset;if(d.do){if(mode==='over'&&(d.do==='start'||d.do==='home'||d.do==='shop')){b.disabled=true;await maybeShowInterstitial();b.disabled=false;}({start,home,shop,story,settings,resume,quit:finish,revive:tryRewardedContinue,export:()=>{persist();const blob=new Blob([JSON.stringify(save,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='pivnoy-ryvok-progress.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)},import:()=>$('importFile').click()})[d.do]?.()}if(d.tab){tab=d.tab;shop()}if(d.buy){const k=d.buy,cost=upgradeCost(save[k]);if(save[k]<3&&save.wallet>=cost){save.wallet-=cost;save[k]++;persist();sfx('collect');shop()}}if(d.stockbuy){const k=d.stockbuy,price=STOCK_ITEMS.find(it=>it[0]===k)[4];if(save.wallet>=price){save.wallet-=price;save.stock[k]=(save.stock[k]||0)+1;persist();sfx('collect');shop()}}if(d.skin!==undefined){const i=Number(d.skin);if(!save.owned.includes(i)&&save.wallet>=skins[i].price){save.wallet-=skins[i].price;save.owned.push(i)}if(save.owned.includes(i)){save.skin=i;loadSkin(i);}persist();shop()}if(d.claim!==undefined){const i=Number(d.claim),goals=[save.total>=100,save.best>=1000,save.runs>=10];if(goals[i]&&!save.claims.includes(i)){save.wallet+=[40,100,70][i];save.claims.push(i);persist();shop()}}});
$('importFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>50000)throw Error();const next=validate(JSON.parse(await f.text()));if(confirm('Заменить текущий прогресс данными из файла?')){save=next;persist();home();toast('Прогресс восстановлен')}}catch(e){toast('Не удалось прочитать сохранение')}finally{$('importFile').value=''}};
$('pause').onclick=pause;document.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('pointerdown',e=>{e.preventDefault();audioStart();action(b.dataset.action)}));
window.addEventListener('keydown',e=>{const key=e.key.toLowerCase(),map={arrowleft:'left',a:'left',arrowright:'right',d:'right',arrowup:'jump',w:'jump',' ':'jump',arrowdown:'slide',s:'slide'};if(map[key]){e.preventDefault();if(!e.repeat)action(map[key])}if(key==='escape'||key==='p')pause();if(key==='e'&&!e.repeat){const first=STOCK_ITEMS.find(([k])=>save.stock[k]>0);if(first)useStock(first[0])}});
$('inventory').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;audioStart();useStock(b.dataset.use)});
let touch=null;canvas.addEventListener('pointerdown',e=>{touch={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);audioStart()});canvas.addEventListener('pointerup',e=>{if(!touch)return;const x=e.clientX-touch.x,y=e.clientY-touch.y;if(Math.max(Math.abs(x),Math.abs(y))>18)action(Math.abs(x)>Math.abs(y)?x>0?'right':'left':y>0?'slide':'jump');touch=null});canvas.addEventListener('pointercancel',()=>touch=null);document.addEventListener('visibilitychange',()=>{if(document.hidden){if(mode==='run')pause();if(ac)ac.suspend()}else if(ac&&save.sound)ac.resume()});window.addEventListener('pagehide',persist);
// Original composition “Seventh district”: 16-step bass, melody and synthesized percussion.
let ac=null,noteTime=0,step=0;const melody=[76,0,79,83,81,79,76,74,72,0,76,79,78,74,71,74,76,79,83,86,83,81,79,76,74,71,74,78,79,76,74,0],bass=[40,40,43,43,36,36,38,38];
function tone(freq,dur,type='triangle',vol=.04,at){if(!ac||!save.sound)return;const o=ac.createOscillator(),g=ac.createGain(),t=at??ac.currentTime;o.type=type;o.frequency.setValueAtTime(freq,t);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g);g.connect(ac.destination);o.start(t);o.stop(t+dur+.01)}
function audioStart(){if(!save.sound)return;try{if(!ac){ac=new(window.AudioContext||window.webkitAudioContext)();noteTime=ac.currentTime;step=0}if(ac.state==='suspended')ac.resume()}catch(e){}}
function music(){if(!ac||ac.state!=='running'||!save.sound)return;if(noteTime<ac.currentTime-.5)noteTime=ac.currentTime;while(noteTime<ac.currentTime+.12){const n=melody[step%32];if(n)tone(440*2**((n-69)/12),.17,'triangle',.022,noteTime);if(step%2===0)tone(440*2**((bass[Math.floor(step/4)%8]-69)/12),.23,'sine',.065,noteTime);if(step%4===0){tone(65,.12,'sine',.09,noteTime);tone(110,.035,'triangle',.025,noteTime)}if(step%2)tone(1700,.025,'square',.007,noteTime);step++;noteTime+=.155}}
function sfx(kind){if(kind==='collect'){tone(1000,.09,'sine',.06);tone(1500,.15,'sine',.035,ac?ac.currentTime+.06:undefined)}if(kind==='jump')tone(420,.14,'triangle',.04);if(kind==='slide')tone(150,.16,'sawtooth',.02);if(kind==='hit'){tone(75,.45,'sawtooth',.06);tone(92,.35,'square',.03)}if(kind==='trip'){tone(190,.07,'square',.028);tone(88,.26,'triangle',.045,ac?ac.currentTime+.06:undefined)}if(kind==='whistle'){tone(2300,.30,'square',.022);tone(2650,.34,'square',.018,ac?ac.currentTime+.17:undefined)}if(kind==='flutter'){for(let i=0;i<6;i++)tone(650+Math.random()*450,.045,'triangle',.013,ac?ac.currentTime+i*.055:undefined)}if(kind==='power'){tone(660,.25);tone(990,.3,'triangle',.04,ac?ac.currentTime+.1:undefined)}}
$('sound').onclick=()=>{save.sound=!save.sound;$('sound').classList.toggle('muted',!save.sound);if(save.sound)audioStart();else if(ac)ac.suspend();persist()};$('sound').classList.toggle('muted',!save.sound);
function update(dt){if(mode==='caught'){caught(dt);return;}if(mode!=='run')return;animTime+=dt*(11+Math.sqrt(Math.max(0,speed-11))*.8)*1.25;const strideDist=3+7.2*Math.min(1,Math.max(0,speed-11)/35);gaitPhase=(gaitPhase+speed*dt/strideDist)%1;chase=Math.max(0,chase-dt);stumble=Math.max(0,stumble-dt);knockdown=Math.max(0,knockdown-dt);landing=Math.max(0,landing-dt);const targetLean=(lane*2.15-px)*.55;lean+=(targetLean-lean)*Math.min(1,dt*10);runT+=dt;speed=paceAt(distance)*(stumble>0?.78:1)*smooth((runT-.30)/.75)*(ride>0?1.3:1);updateCop(dt);updateGlance(dt);distance+=speed*dt;scenery+=speed*dt;if(distance>=10000)unlockSkin(4,'Новый скин «Марафонец»! 10 000 м за забег');if(distance>=100000)unlockSkin(5,'Новый скин «Кибер-бегун»! 100 000 м за забег');px+=(lane*2.15-px)*Math.min(1,dt*15);const dn=Math.floor((distance+90)/800);if(dn!==lastDistrict)lastDistrict=dn;const oldY=jumpY;const support=supportAt(px,distance);surfaceY=support;
if(grounded&&Math.abs(support-jumpY)<=.5)jumpY=support;
else if(grounded&&Math.abs(jumpY-support)>.07)grounded=false;
if(jet>0){grounded=false;vy=0;jumpY+=(4.6-jumpY)*Math.min(1,dt*2.5);}
else if(!grounded||vy!==0){vy-=23*dt;jumpY+=vy*dt;if(vy<=0&&oldY>=surfaceFloor-.06&&jumpY<=support){jumpY=support;vy=0;grounded=true;landing=.18;if(rollQueued){rollQueued=false;slide=ROLL_DURATION;sfx('slide');}}}else jumpY=support;
if(jumpY<=0){jumpY=0;vy=0;grounded=true;}
slide=Math.max(0,slide-dt);slideBlend=slide>0?Math.min(1,(ROLL_DURATION-slide)/.085,slide/.085):0;magnet=Math.max(0,magnet-dt);double=Math.max(0,double-dt);shield=Math.max(0,shield-dt);boots=Math.max(0,boots-dt);jet=Math.max(0,jet-dt);ride=Math.max(0,ride-dt);rideWheel+=speed*dt/.17;invincible=Math.max(0,invincible-dt);const camTarget=jet>0?1.0+Math.max(0,(jumpY-1.4)*.9):0;camLift+=(camTarget-camLift)*Math.min(1,dt*3.2);hitFlash=Math.max(0,hitFlash-dt);
while(nextRow<distance+100){nextRow+=generateRow(nextRow)+Math.max(20,speed*1.35)+rand(5)}
const carV=speed*.13;
for(const o of objects){if(o.done)continue;if(o.type==='pigeons'){pigeons(o,dt);continue;}
 // Traffic drives towards the runner (slowly, wheels turning), scooters too; a knocked-down scooter slides to a stop. Roof bottles ride along.
 if(o.crash){o.crash+=dt;o.z-=dt*Math.max(0,3-o.crash*3);continue;}
 let own=0;if(o.type==='car'||o.type==='truck'){own=-carV;o.z-=carV*dt;o.roll=(o.roll||0)-carV*dt/.31;}else if(o.type==='scooter'){own=-2;o.z-=2*dt;o.roll=(o.roll||0)-2*dt/.17;}
 if(o.follow&&!o.pull)o.z=o.follow.z+o.offset;
 const z=o.z-distance,zPrev=z+(speed-own)*dt,dx=Math.abs(o.lane*2.15-px),collect=PERKS.includes(o.type);
 if(o.type==='bottle'){if(o.x===undefined){o.x=o.lane*2.15;o.h=(o.y||0)+.5;}
  if(!o.pull){if(magnet>0&&z<7&&z>-.6)o.pull=1;else if(z<1.3&&zPrev>-1.05&&dx<1.0&&Math.abs(jumpY-(o.y||0))<1.25)o.pull=2;}
  // The pull target (tz) recedes at the full game speed, which tops out at 46 m/s -- the old fixed factor
  // (up to 21.4/s for a magnet, 40/s for a close grab) only out-closes a receding target up to roughly that
  // same speed, so past it the bottle settles into a permanent trailing lag and is never actually collected
  // (this is exactly what a magnet pull at high speed looked like: a bottle stuck behind Boris forever).
  // Scaling the factor with the current speed guarantees the closing rate always outpaces the recession.
  if(o.pull){const ty=jumpY+1.0,tz=distance+.35,factor=Math.max(o.pull===1?6+Math.max(0,7-z)*2.2:40,speed*1.5+8),k=Math.min(1,dt*factor);o.x+=(px-o.x)*k;o.h+=(ty-o.h)*k;o.z+=(tz-o.z)*k;if(Math.hypot(o.x-px,o.h-ty,o.z-tz)<.45){o.done=true;const val=((double>0?2:1)+(Math.random()<save.bonus*.15?1:0))*(o.gold?5:1);runBottles+=val;save.wallet+=val;save.total++;persist();sfx('collect');if(o.gold){runGold++;toast('Золотая бутылка! '+runGold+'/10');if(runGold>=10)unlockSkin(7,'Новый скин «Понты дороже денег»! 10 золотых бутылок за забег');}}}continue;}
 if(collect){if(z<1.05&&zPrev>-1.05&&dx<1.0&&Math.abs(jumpY-(o.y||0))<1.25){o.done=true;perk(o.type);}}
 else if(o.type==='letter'){if(z<1.05&&zPrev>-1.05&&dx<1.0&&Math.abs(jumpY-1.6)<2.2){o.done=true;runLetters.add(o.ch);sfx('collect');toast('Буква «'+o.ch+'»! Собрано '+runLetters.size+'/4');if(runLetters.size>=4)unlockSkin(6,'Новый скин «Деловой»! Собрано слово «СКИН»');}}
 else if(!o.hit){const w=o.type==='truck'?3.8:o.type==='car'?1.5:.65;if(z<w&&zPrev>-w&&dx<(o.type==='truck'?1.0:.88)){
  // Cars and trucks are one object with TWO possible standing heights (hood/roof, cab/cargo) depending on where along
  // it you are. This check used to compare against the exact height for the runner's current spot -- but the landing
  // physics that resolves which of the two heights applies runs earlier in the SAME frame and can legitimately still
  // be mid-fall here (not yet caught), so a perfectly normal landing arc could read as "too low, must be a side hit"
  // for a frame or two and deal fatal damage before ever getting the chance to land. Checking against each object's
  // LOWEST tier instead can only be more forgiving, never wrong: reaching that height at all means being on it somewhere.
  const safe=(o.type==='car'&&jumpY>=.905-.06)||(o.type==='truck'&&jumpY>=1.55-.06)||(o.type==='barrier'&&jumpY>.95)||(o.type==='debris'&&jumpY>.30)||(o.type==='bar'&&(slide>0&&jumpY<.15||jumpY>2.35))||(o.type==='scooter'&&jumpY>1.95);
  if(!safe&&invincible<=0){
   // A fatal hit against a car or truck plays the face-down fall pose, which pitches Boris's whole upper body
   // forward and down as he collapses -- stopping him with just his own standing footprint at the object's front
   // face still lands his head and arms inside its body once that pose plays (measured directly against the
   // rendered mesh: at the bare w gap his torso is fully hidden under the bumper, clear only from about w+1.5).
   // Doesn't apply when a shield or scooter perk is about to absorb the hit -- the run just continues, no fall pose.
   const willFall=(o.type==='car'||o.type==='truck')&&ride<=0&&shield<=0,w2=w+(willFall?1.5:0);
   const back=distance-(o.z-w2);if(back>0){distance-=back;scenery-=back;}if(o.type==='scooter'){o.crash=1e-4;sfx('trip');}else o.hit=true;damage(o.type==='barrier'?'barrier':o.type==='debris'?'stumble':'fatal');if(mode==='over')break;}}}}
objects=objects.filter(o=>!o.done&&o.z>distance-8-(o.type==='truck'?4:0));save.best=Math.max(save.best,Math.floor(distance));if(Math.floor(distance/25)!==Math.floor((distance-speed*dt)/25))persist();$('meters').textContent=Math.floor(distance)+' м';$('bottles').textContent=runBottles;$('powers').textContent=(chase>0?'⚠ СЕМЁНЫЧ РЯДОМ · ':'')+kmh(speed)+' км/ч';renderPerks();}
// Active pickups as a row of icon chips with a draining bar each, instead of a text list -- the bar empties
// against the actual duration each was picked up with (the *Max companions), not a shared/guessed scale, so a
// freshly-grabbed shield and one about to expire both read at a glance. Reused for the catch-freeze frame too.
function renderPerks(){const P=[[shield,shieldMax,'🛡️'],[magnet,magnetMax,'🧲'],[double,doubleMax,'×2'],[boots,bootsMax,'👟'],[jet,jetMax,'🎒'],[ride,rideMax,'🛴']].filter(p=>p[0]>0);
 $('perks').innerHTML=P.map(([v,m,ic])=>{const pct=Math.max(0,Math.min(100,m>0?v/m*100:0));return `<div class="perk-chip${pct<25?' low':''}"><span class="perk-ic">${ic}</span><span class="perk-bar"><i style="width:${pct}%"></i></span></div>`;}).join('');}
const sceneryCache=new Map();
function scenerySegment(idx,z){let data=sceneryCache.get(idx);if(!data){const savedVertices=vertices,savedVi=vi;vertices=new Float32Array(240000);vi=0;const z=0;const district=districtOf(idx);
// Three districts of 800 m each cycle along the run: panel blocks, the old centre with shop fronts and neon, the industrial zone with
// hangars, pipes and fences. Lamps stay on even segments with heads at x=±3.95, y=5.3 — both shaders light the night from exactly there.
for(const s of [-1,1]){if(district===0){const height=7+(((idx*7+(s+1)*2)%5+5)%5)*1.6,palette=((Math.floor(idx/8)%3)+3)%3,col=[[.65,.58,.45],[.59,.63,.58],[.62,.46,.34]][palette];mat=palette===2?10:2;box(s*9,height/2,z,5,height,13,col);mat=0;box(s*9,height+.16,z,5.3,.3,13.3,colors.dark);for(let floor=1;floor<height-1;floor+=2)for(let bz=-4;bz<=4;bz+=3){const lit=(idx+Math.floor(floor))%3===0;mat=lit?12:3;box(s*6.47,floor+.3,z+bz,.05,.9,1.1,lit?[.87,.80,.43]:[.28,.43,.47]);}mat=0;if(idx%2===0){mat=6;box(s*4.9,2.7,z,.11,5.4,.11,colors.dark);box(s*4.4,5.4,z,1.1,.13,.14,colors.dark);mat=12;box(s*3.95,5.32,z,.5,.08,.4,[1,.89,.52]);mat=0;bench(s*4.8,z+4)}else{mat=5;box(s*5.1,1.2,z,.23,2.4,.23,colors.wood);mat=4;ellipsoid(s*5.1,3.15,z,.88,1.42,.88,colors.green,9,5);ellipsoid(s*5.1+.4,3.7,z,.65,.92,.7,[.35,.61,.36],8,5);ellipsoid(s*5.1-.35,2.9,z+.3,.6,.8,.6,[.24,.48,.30],8,5);mat=0}if(idx%3===0)box(s*6.35,2,z-3,.15,.75,3,[.27,.49,.50]);if(true){for(let f=1;f<height-1;f+=2)for(let zz=-4;zz<=4;zz+=3){box(s*6.42,f+.3,z+zz,.055,.95,.045,[.79,.79,.70]);box(s*6.42,f+.3,z+zz,.055,.045,1.12,[.79,.79,.70]);box(s*6.38,f-.20,z+zz,.20,.08,1.24,[.72,.72,.66]);if((idx+Math.floor(f)+zz)%4===0){box(s*6.13,f-.17,z+zz,.62,.11,1.65,[.46,.48,.46]);box(s*5.83,f+.14,z+zz,.07,.64,1.65,col);}}box(s*6.42,1,z-1.2,.09,1.95,.92,[.18,.24,.24]);box(s*6.12,2.1,z-1.2,.65,.10,1.4,colors.dark);box(s*8,height+.45,z,1,.55,1,[.48,.46,.40]);mat=7;for(let q=-5;q<8;q+=2)box(s*4.8,.166,z+q,2.1,.012,.025,[.39,.43,.41]);mat=0;box(s*3.8,.18,z+6,.32,.018,.75,colors.dark);for(let q=0;q<5;q++)box(s*3.8,.195,z+5.7+q*.14,.33,.012,.025,[.60,.60,.51]);if(idx%2===0){ellipsoid(s*5.3,.52,z+5,.25,.45,.25,[.21,.31,.28],8,4);box(s*5.3,.97,z+5,.55,.06,.55,colors.dark);}}}
 else if(district===1){const height=4.6+(((idx*5+(s+1)*3)%3+3)%3)*1.5,pal=(((idx+(s+1))%4)+4)%4,col=[[.80,.66,.46],[.74,.52,.48],[.60,.70,.62],[.78,.74,.60]][pal],trimc=col.map(v=>v*.82);mat=pal===1?10:2;box(s*9,height/2,z,5,height,13,col);mat=6;box(s*9,height+.12,z,5.4,.24,13.4,[.36,.30,.28]);box(s*6.45,height-.35,z,.10,.30,13.2,trimc);box(s*6.45,2.62,z,.12,.10,13.2,trimc);for(const bz of [-4.2,-1.4,1.4,4.2]){mat=3;box(s*6.47,1.35,z+bz,.05,1.7,2.0,[.24,.36,.42]);mat=6;box(s*6.35,2.45,z+bz,.28,.06,2.3,[[.72,.20,.18],[.16,.38,.30],[.20,.28,.52],[.72,.52,.16]][(((idx+Math.round(bz))%4)+4)%4]);box(s*6.2,2.32,z+bz,.02,.22,2.3,[.90,.88,.80]);box(s*6.48,.35,z+bz,.05,.7,2.0,trimc);}mat=12;box(s*6.3,2.85,z-2.8,.08,.28,1.5,idx%3===0?[1,.42,.30]:idx%3===1?[.45,.95,.85]:[1,.85,.35]);mat=0;for(let f=3.4;f<height-.8;f+=1.5)for(let bz=-4.5;bz<=4.5;bz+=1.8){const lit=(((idx+Math.floor(f)+Math.round(bz))%4)+4)%4===0;mat=lit?12:3;box(s*6.48,f,z+bz,.05,1.05,.75,lit?[.95,.86,.55]:[.24,.36,.42]);mat=6;box(s*6.44,f-.6,z+bz,.12,.05,.95,[.88,.86,.78]);for(const sh of [-1,1])box(s*6.46,f,z+bz+sh*.55,.04,1.05,.28,[.32,.26,.22]);}mat=0;box(s*8,height+.5,z+2,1.2,.75,1.2,[.48,.44,.40]);if(idx%2===0){mat=6;box(s*4.9,2.7,z,.10,5.4,.10,[.12,.12,.14]);box(s*4.4,5.4,z,1.1,.10,.10,[.12,.12,.14]);box(s*4.9,5.55,z,.22,.22,.22,[.12,.12,.14]);mat=12;box(s*3.95,5.32,z,.5,.08,.4,[1,.89,.52]);mat=0;bench(s*4.8,z+4);}else{mat=5;box(s*5.1,.9,z,.18,1.8,.18,colors.wood);mat=4;ellipsoid(s*5.1,2.3,z,.75,.85,.75,[.30,.50,.30],9,5);mat=6;box(s*5.0,.9,z+5.2,1.2,1.5,1.0,[.20,.34,.40]);box(s*5.0,1.72,z+5.2,1.35,.12,1.15,[.60,.20,.16]);mat=3;box(s*4.38,1.0,z+5.2,.04,.7,.8,colors.glass);mat=0;}mat=7;for(let q=-5;q<8;q+=2)box(s*4.8,.166,z+q,2.1,.012,.025,[.39,.43,.41]);mat=0;box(s*3.8,.18,z+6,.32,.018,.75,colors.dark);for(let q=0;q<5;q++)box(s*3.8,.195,z+5.7+q*.14,.33,.012,.025,[.60,.60,.51]);}
 else if(district===2){const height=5.2+(((idx*3+(s+1))%3+3)%3)*.8,pal=((((idx>>1)+(s+1))%3)+3)%3,col=[[.55,.57,.60],[.52,.40,.34],[.42,.50,.58]][pal];mat=6;box(s*9.2,height/2,z,5.4,height,13,col);box(s*9.2,height+.25,z,5.6,.5,13.3,col.map(v=>v*.7));for(let q=-6;q<=6;q+=.75)box(s*6.48,height/2,z+q,.06,height-.4,.12,col.map(v=>v*.9));box(s*6.5,1.4,z-2,.08,2.8,3.2,[.30,.32,.34]);for(let q=-3.4;q<=-.6;q+=.4)box(s*6.55,1.4,z+q,.03,2.6,.05,[.24,.26,.28]);for(let bz=-4.5;bz<=5;bz+=2.5){mat=3;box(s*6.5,height-1.3,z+bz,.05,.9,1.6,[.30,.36,.40]);}mat=6;limb([s*6.55,height-.4,z-6.5],[s*6.55,height-.4,z+6.5],.14,.14,[.46,.47,.48],8);limb([s*6.9,.6,z+3],[s*6.9,height+2.4,z+3],.38,.32,[.44,.36,.32],10);limb([s*6.9,height+2.4,z+3],[s*6.9,height+2.7,z+3],.42,.42,[.24,.22,.20],10);for(let q=-6.5;q<=6.5;q+=.35)box(s*3.9,1.1,z+q,.02,2.2,.02,[.36,.38,.36]);for(let q=-6.5;q<6.5;q+=2.6)box(s*3.9,1.1,z+q,.06,2.3,.06,[.30,.32,.30]);box(s*3.9,2.2,z,.02,.04,13,[.36,.38,.36]);mat=9;[[4.6,4.2,.9,0],[5.1,4.6,.9,1],[4.85,4.4,1.8,2]].forEach(([dx,dz,h,c])=>limb([s*dx,0,z+dz],[s*dx,h,z+dz],.32,.32,[[.30,.34,.38],[.62,.30,.16],[.24,.42,.30]][(((idx+c)%3)+3)%3],8));if(idx%2===0){mat=6;box(s*4.9,2.8,z,.12,5.6,.12,[.30,.32,.34]);box(s*4.4,5.45,z,1.1,.08,.08,[.30,.32,.34]);mat=12;box(s*3.95,5.32,z,.5,.08,.4,[1,.89,.52]);}mat=12;box(s*6.45,height-.6,z+5.5,.06,.18,.30,[.75,.85,1.0]);mat=0;mat=7;for(let q=-5;q<8;q+=2)box(s*4.8,.166,z+q,2.1,.012,.025,[.39,.43,.41]);mat=0;box(s*3.8,.18,z+6,.32,.018,.75,colors.dark);for(let q=0;q<5;q++)box(s*3.8,.195,z+5.7+q*.14,.33,.012,.025,[.60,.60,.51]);}
 else if(district===3){mat=4;const nb=2+((idx+(s+1))%3);for(let b=0;b<nb;b++){const bx=s*(4.6+((idx*3+b*5)%7)*.5),bz=z+((idx+b*3)%9-4)*1.4,bs=.28+((idx+b)%3)*.06;ellipsoid(bx,bs*.9,bz,bs,bs*.8,bs,[.30+((idx+b)%3)*.03,.50,.27],7,4);}for(let t=0;t<2;t++){const tx=s*(7.2+((idx*5+t*11)%4)*.6),tz=z+(t===0?-3.2:3.2)+((idx+t)%5-2)*.6,th=2.6+((idx*7+t*3)%4)*.7;mat=5;box(tx,th*.24,tz,.16,th*.48,.16,colors.wood);mat=4;const canc=[.26,.50,.28],canc2=[.33,.58,.32];ellipsoid(tx,th*.62,tz,.85+((idx+t)%3)*.12,th*.42,.85+((idx+t)%3)*.12,canc,8,5);ellipsoid(tx+.3,th*.78,tz+.2,.55,th*.30,.55,canc2,7,4);ellipsoid(tx-.3,th*.55,tz-.25,.5,th*.26,.5,canc,7,4);}mat=5;for(let q=-6;q<=6;q+=1.6)box(s*3.55,.42,z+q,.05,.42,.05,[.42,.30,.20]);box(s*3.55,.62,z,.045,.045,12.6,[.42,.30,.20]);if(idx%2===0){bench(s*4.9,z+2.6);}if((idx*3+(s+1)*7)%9<3){const fz=z+((idx+s)%5-2)*1.1;mat=4;ellipsoid(s*3.35,.13,fz,.32,.09,.16,[.28,.48,.26],6,3);mat=12;const fcCols=[[.92,.28,.42],[.95,.82,.22],[.80,.32,.85],[.95,.55,.20]];for(let k=0;k<4;k++)ellipsoid(s*3.35+(k-1.5)*.16,.19,fz+((k%2)-.5)*.10,.045,.045,.045,fcCols[(idx+k)%4],4,3);mat=0;}if(idx%2===0){mat=6;limb([s*4.6,0,z+2.0],[s*4.6,.42,z+2.0],.14,.16,[.24,.42,.30],8);mat=0;box(s*4.6,.46,z+2.0,.32,.04,.32,[.20,.36,.26]);}if(idx%6===0){mat=6;limb([s*6.4,.02,z],[s*6.4,.10,z],1.15,1.15,[.58,.58,.54],16);limb([s*6.4,.26,z],[s*6.4,.30,z],1.05,1.05,[.62,.62,.58],14);mat=3;ellipsoid(s*6.4,.30,z,.96,.025,.96,[.34,.62,.72],14,3);mat=0;for(let k=0;k<5;k++)ellipsoid(s*6.4,.38+k*.15,z,.12-k*.018,.09,.12-k*.018,[.82,.92,.96],6,4);for(let k=0;k<6;k++){const a=k/6*6.283;ellipsoid(s*6.4+Math.cos(a)*.55,.34,z+Math.sin(a)*.55,.06,.05,.06,[.85,.93,.97],5,3);}mat=6;limb([s*6.4,.05,z],[s*6.4,.30,z],.10,.10,[.55,.55,.52],8);}mat=7;for(let q=-6;q<8;q+=2)box(s*4.8,.166,z+q,2.1,.012,.025,[.42,.46,.40]);mat=0;}
 else{mat=6;for(let q=-6.5;q<=6.5;q+=1.3)box(s*4.2,.55,z+q,.05,1.1,.05,[.85,.85,.80]);box(s*4.2,1.05,z,.045,.045,13.2,[.85,.85,.80]);for(let q=-6;q<=6;q+=1.5){mat=12;const fc=[[.95,.20,.20],[.20,.55,.95],[.95,.85,.20],[.25,.85,.45]][Math.abs(Math.round((idx*3+q)))%4];box(s*4.2,1.20-Math.abs(Math.sin((q+6.5)/13*3.14159))*.10,z+q,.34,.20,.03,fc);}if(idx%16===0){mat=6;box(s*7.6,1.55,z,1.7,.06,1.5,[.35,.30,.26]);const awn=[[.90,.30,.25],[.30,.55,.85],[.95,.80,.20]][Math.floor(idx/16)%3];box(s*7.6,.85,z-.5,1.6,1.5,.06,awn.map(v=>v*.7));box(s*6.85,.85,z-.5,.06,1.5,1.5,awn.map(v=>v*.7));box(s*7.6,1.6,z+.35,1.75,.05,1.25,awn);for(let k=-2;k<=2;k++)box(s*7.6+k*.34,1.62,z+.35+((k+2)%2?.3:-.3),.30,.02,.55,k%2?awn:[.96,.95,.90],.15);mat=7;box(s*7.6,.52,z+.05,1.55,.10,1.1,[.60,.54,.44]);mat=0;}else if(idx%16===8){mat=6;const bc=[.20,.55,.55];box(s*7.3,.95,z,1.2,1.9,1.1,bc);box(s*7.3,1.98,z,1.35,.10,1.25,[.90,.85,.30]);mat=3;box(s*6.72,1.05,z,.05,.7,.7,colors.glass);mat=12;box(s*7.86,1.4,z,.30,.30,.03,[1,.92,.40]);mat=0;}for(let q=-5.5;q<=5.5;q+=2.75){mat=12;ellipsoid(s*4.2,1.55+Math.sin((q+5.5)*.9)*.25,z+q,.055,.055,.055,[1,.85,.35],5,3);}mat=0;if(idx%32===0){mat=6;const hub=6.2;limb([s*10.4,0,z-1.7],[s*10.9,hub,z],.14,.10,[.42,.44,.46],8);limb([s*10.4,0,z+1.7],[s*10.9,hub,z],.14,.10,[.42,.44,.46],8);limb([s*11.4,0,z-1.7],[s*10.9,hub,z],.14,.10,[.50,.52,.54],8);limb([s*11.4,0,z+1.7],[s*10.9,hub,z],.14,.10,[.50,.52,.54],8);ellipsoid(s*10.9,hub,z,.32,.32,.32,[.30,.32,.34],8,5);mat=0;}if(idx%32===16){mat=6;limb([s*10.6,0,z],[s*10.6,2.0,z],.10,.10,[.55,.30,.20],10);mat=12;box(s*10.6,2.15,z,1.7,.10,1.7,[.90,.25,.30]);for(let k=0;k<8;k++){const a=k/8*6.283;box(s*10.6+Math.cos(a)*.82,1.95,z+Math.sin(a)*.82,.10,.35,.03,[1,.85,.35],a);}mat=6;for(let k=0;k<8;k++){const a=k/8*6.283+.4;limb([s*10.6+Math.cos(a)*.15,1.2,z+Math.sin(a)*.15],[s*10.6+Math.cos(a)*.75,.55,z+Math.sin(a)*.75],.03,.03,[.70,.65,.30],4);}mat=0;}if(idx%16===0||idx%16===8){mat=12;const bcols=[[.95,.25,.30],[.30,.60,.95],[.95,.85,.25],[.35,.85,.45]];for(let k=0;k<3;k++)ellipsoid(s*7.0+(k-1)*.18,2.05+(k%2)*.08,z-.5,.11,.13,.11,bcols[(idx+k)%4],6,4);mat=0;}mat=7;for(let q=-5;q<8;q+=2)box(s*3.7,.166,z+q,1.7,.012,.025,[.44,.44,.40]);mat=0;}}
 data=vertices.slice(0,vi);vertices=savedVertices;vi=savedVi;sceneryCache.set(idx,data);}
 for(let i=0;i<data.length;i+=8){vertices[vi++]=data[i];vertices[vi++]=data[i+1];vertices[vi++]=data[i+2]+z;vertices[vi++]=data[i+3];vertices[vi++]=data[i+4];vertices[vi++]=data[i+5];vertices[vi++]=data[i+6];vertices[vi++]=data[i+7];}
}
function districtOf(idx){return ((Math.floor(idx/50)%5)+5)%5;}
function ferrisWheel(x,z,t){const hub=6.2,r=3.7,cab=8;mat=6;limb([x-.5,hub,z],[x+.5,hub,z],.10,.10,[.30,.32,.34],8);
 for(let k=0;k<cab;k++){const a=t*.35+k/cab*6.28319,rx=Math.cos(a)*r,ry=hub+Math.sin(a)*r;
  mat=6;const j=(k+1)%cab,b=t*.35+j/cab*6.28319;limb([x+rx,ry,z],[x+Math.cos(b)*r,hub+Math.sin(b)*r,z],.045,.045,[.55,.20,.20],6);
  limb([x,hub,z],[x+rx,ry,z],.035,.035,[.55,.55,.52],5);const cc=[[.90,.25,.25],[.25,.55,.90],[.95,.85,.25],[.30,.85,.50]][k%4];box(x+rx,ry-.20,z,.34,.34,.30,cc);box(x+rx,ry+.01,z,.36,.03,.32,[.25,.25,.28]);}
 mat=0;}
function scenerySlots(at){const base=Math.floor(at/16);return Array.from({length:11},(_,n)=>({id:base+n-2,z:(base+n-2)*16-at+3}));}
// Sky: vertical strips of a horizon-to-zenith gradient on a far unlit quad (material 11).
function sky(tod){mat=11;const D=[[.74,.82,.88],[.66,.77,.87],[.52,.68,.85],[.40,.58,.82],[.30,.47,.76]],K=[[.90,.62,.46],[.84,.52,.44],[.60,.38,.48],[.36,.27,.46],[.20,.19,.38]],N=[[.10,.12,.20],[.08,.10,.17],[.06,.08,.14],[.04,.06,.11],[.03,.04,.08]];const stops=[0,6,16,34,70].map((y,i)=>[y,mixc(mixc(N[i],D[i],tod.day),K[i],tod.dusk*.75)]);for(let i=0;i<stops.length-1;i++){const [y0,c0]=stops[i],[y1,c1]=stops[i+1],p0=pack(c0),p1=pack(c1);for(const [x,y,pc] of [[-120,y0,p0],[120,y0,p0],[120,y1,p1],[-120,y0,p0],[120,y1,p1],[-120,y1,p1]]){vertices[vi++]=x;vertices[vi++]=y-1;vertices[vi++]=96;vertices[vi++]=0;vertices[vi++]=0;vertices[vi++]=-1;vertices[vi++]=pc;vertices[vi++]=11;}}mat=0;}
function draw(){bindEnv();const dpr=Math.min(devicePixelRatio||1,1.7),w=Math.floor(canvas.clientWidth*dpr),h=Math.floor(canvas.clientHeight*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h)}gl.uniform1f(aspect,w/h);gl.uniform1f(uScroll,distance);gl.uniform1f(uShadow,0);const tod=timeOfDay();gl.uniform1f(uDay,tod.day);gl.uniform1f(uDusk,tod.dusk);gl.uniform3f(uFog,tod.fog[0],tod.fog[1],tod.fog[2]);gl.uniform1f(uCamY,camLift);gl.clearColor(tod.fog[0],tod.fog[1],tod.fog[2],1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);vi=0;glassQueue.length=0;sky(tod);mat=8;box(0,-.25,50,80,.3,135,[.31,.42,.34]);mat=1;box(0,-.07,52,7.2,.16,135,colors.road);mat=7;for(const side of [-1,1]){box(side*4.75,.02,52,2.25,.28,135,colors.walk);box(side*3.66,.13,52,.17,.22,135,[.79,.78,.64]);}mat=0;
const offset=scenery%8;for(let z=-6;z<110;z+=8){for(const x of [-1.075,1.075])box(x,.025,z-offset,.10,.025,3,[.83,.84,.66]);}
const slots=scenerySlots(scenery);for(const slot of slots){scenerySegment(slot.id,slot.z);if(districtOf(slot.id)===4&&slot.id%32===0)for(const fs of [-1,1])ferrisWheel(fs*10.9,slot.z,time);}for(const id of sceneryCache.keys())if(id<slots[0].id||id>slots[slots.length-1].id)sceneryCache.delete(id);
const propsStart=vi;if(mode==='run'||mode==='pause'||mode==='over'||mode==='caught'){for(const o of objects){const z=o.z-distance,x=o.lane*2.15;if(z<-5-(o.type==='truck'?4:0)||z>100||o.done)continue;if(o.type==='bottle'){const bx=o.x!==undefined?o.x:x,by=o.h!==undefined?o.h:(o.y||0)+.5,bz=o.pull?o.z-distance:z,sc=o.pull?Math.max(.2,Math.min(1,Math.hypot(bx-px,by-(jumpY+1.0),bz-.35)/.9)):1;bottle(bx,by+(o.pull?0:Math.sin(time*3+o.z)*.08),bz,time*(o.pull?10:1),sc,o.gold);}else if(o.type==='letter'){letterIcon(x,1.6+Math.sin(time*2+o.z)*.12,z,o.ch,time);}else if(o.type==='car'){car(x,z,o.variant,o.roll||0);glassQueue.push({t:'car',x,z});}else if(o.type==='truck'){truck(x,z,o.variant,o.roll||0);glassQueue.push({t:'truck',x,z});}else if(o.type==='debris')debris(x,z,o.variant);else if(o.type==='barrier')barrier(x,z,o.variant,o.hit);else if(o.type==='bar')crossbar(x,z,o.hit);else if(o.type==='scooter'){if(o.crash)crashedScooter(x,z,o);else{scooterProp(x,0,z,-1,colors.dark,[.84,.78,.3],o.roll||0);person(x,.25,z+.14,time*2+z*.37,[.55,.24,.13],false,false,{rider:true,yaw:Math.PI,hue:o.hue||0});}}else if(o.type==='pigeons'){for(const b of o.birds)pigeon(x+b.x,b.y,z+b.z,b.face,Math.sin(time*22+b.ph),o.fly,b.ph,b.tone);}else{const yy=1.1+Math.sin(time*4+o.z)*.12,rock=Math.sin(time*2.1+o.z)*.55;if(o.type==='shield')shieldIcon(x,yy,z,rock);else if(o.type==='magnet')magnetIcon(x,yy,z,time*1.9+o.z);else if(o.type==='sneakers')sneakerIcon(x,yy,z,rock);else if(o.type==='jetpack')jetIcon(x,yy,z,rock);else if(o.type==='ride')scooterIcon(x,yy,z,time*1.5+o.z);else coinIcon(x,yy,z,rock);mat=0;}}}
else{bottle(-2.15,.3,9,time);bottle(-2.15,.3,12,time);bottle(0,.3,17,time);car(2.15,22,0);glassQueue.push({t:'car',x:2.15,z:22});car(-2.15,49,2);glassQueue.push({t:'car',x:-2.15,z:49});pigeon(1.5,0,15.6,2.2,0,false,1,0);pigeon(2.4,0,16.5,3.1,0,false,2.5,2);pigeon(1.0,0,17.0,1.3,0,false,4.2,1);pigeon(2.7,0,15.1,.6,0,false,3.3,3);}const propsEnd=vi;
// Glass is drawn last, in its own contiguous vertex range, and re-blended over the already-opaque scene in draw()
// (see glassStart/glassEnd below) -- everything behind it, including the driver silhouettes above, needs to already
// be opaque-drawn and in the depth buffer before this pass runs, or there is nothing for the glass to show over.
const glassStart=vi;for(const g of glassQueue)(g.t==='car'?carGlass:truckGlass)(g.x,g.z);const glassEnd=vi;
const running=mode==='run',live=running||mode==='pause',onStreet=live||mode==='over'||mode==='caught',py=onStreet?jumpY:0,pX=onStreet?px:0;
// Squash on touchdown, stretch along the jump arc; the roll deformation takes over while sliding.
const stretch=!running?0:slide>0?0:!grounded?Math.max(-.06,Math.min(.10,vy*.009)):-(landing/.18)*.09;
const pace=Math.max(0,Math.min(1,(speed-11)/15));
// Catch cinematic phases: trip and fall (0.45 s), slide face down, then get hauled up onto the knees once Semyonych arrives.
const fall=mode==='caught'?smooth(caughtT/.45):mode==='over'?1:knockdown>0?(knockdown>.6?smooth((.9-knockdown)/.3):smooth(knockdown/.6)):0,rise=mode==='caught'?smooth((caughtT-copArrive-.15)/.6):mode==='over'?1:0;
const impact=(mode==='caught'&&crashHit)?Math.max(0,1-Math.abs(caughtT-.07)/.20):0;
// Boris faces the player in the menus, turns his back and accelerates on the first half-second of a run, and glances over a shoulder now and then.
const borisYaw=live?Math.PI*(1-smooth(runT/.5)):onStreet?0:Math.PI,look=live?glanceLook()*(1-slideBlend)*(1-Math.min(1,stumble/.75)):0;
if(!(invincible>0&&Math.floor(time*10)%2)){person(pX,py+(live&&ride>0?.26:0),0,live||mode==='caught'?animTime:time*2,skins[save.skin].color,false,live?Math.max(slideBlend,landing*.7):0,{skin:save.skin,yaw:borisYaw,look,ride:live&&ride>0?1:0,rideT:time,fly:live&&jet>0?1:0,boots:live&&boots>0?1:0,impact,roll:live&&slide>0?1-slide/ROLL_DURATION:0,air:grounded?0:Math.max(0,py-surfaceY),trip:live?stumble:0,lean:live?lean:0,vy:running?vy:0,stretch,speed:pace,gaitPhase,fall,rise,idle:!['run','pause','caught'].includes(mode),arrest:mode==='over'?1:0});}
if(live&&jet>0)jetProp(pX,py,0,1.48);if(live&&ride>0)scooterProp(pX,py,0,1,[.16,.52,.36],[.84,.78,.3],rideWheel);
if(live&&boots>0){mat=12;for(let k=0;k<5;k++){const a=time*6+k*1.26;ellipsoid(pX+Math.cos(a)*.32,py+.10+Math.abs(Math.sin(a*1.7))*.25,Math.sin(a)*.28,.04,.04,.04,[1,.92,.45],6,3);}mat=0;}
// Catch cinematic: Semyonych runs in from wherever he was (behind, or from the kerb ahead), steps up beside Boris and turns to face him.
if(mode==='over'||mode==='caught'){const arrived=mode==='over'||caughtT>=copArrive,k=mode==='over'?1:smooth(caughtT/copArrive),cz=lerp(copZ,-.30,k),cx=lerp(copX0,pX+.92,k),face=mode==='over'?1:smooth((caughtT-copArrive+.25)/.45),yawTo=copYawFrom>1.6?-1.05+2*Math.PI:-1.05;person(cx,0,cz,arrived?time*2:time*2.4,[.13,.27,.43],true,false,{speed:.6,yaw:lerp(copYawFrom,yawTo,face),idle:arrived,arrest:arrived?1:0});}
// On the street: waiting at the kerb, chasing (dodging, tripping, clotheslined) or stopped and panting.
else if(cop.mode!=='off'&&live){const age=cop.trip>0?cop.tripDur-cop.trip:0,tp=cop.trip>0?smooth(Math.min(1,age/.22))*smooth(cop.trip/.5):0,resting=cop.mode==='giveup'&&cop.t>1.3;
 person(cop.x,0,cop.z,cop.mode==='ambush'?time*2:cop.anim,[.13,.27,.43],true,false,{speed:pace,gaitPhase:copGaitPhase,yaw:cop.yaw,idle:cop.mode==='ambush'||resting,lean:cop.lean,trip:cop.kind==='bar'?0:tp,knock:cop.kind==='bar'?tp:0,winded:cop.winded,guard:cop.mode==='ambush'?1:0,whistle:cop.whistle});
 if(cop.trip>0&&age<.5)for(let k=0;k<4;k++)ellipsoid(cop.x+Math.sin(k*7+time*6)*.4,.05+k*.04,cop.z-.3-k*.15,.09,.05,.08,[.60,.53,.39],6,3);}
if(stumble>0)for(let k=0;k<5;k++)ellipsoid(pX+Math.sin(k*9+time*5)*.48,.05+k*.04,-.4-k*.17,.10,.055,.09,[.60,.53,.39],6,3);

canvas.style.filter=hitFlash>0?'sepia(.4) saturate(1.6)':'none';
if(vi>vertices.length)throw Error('Geometry buffer overflow');
bindEnv();gl.bufferData(gl.ARRAY_BUFFER,vertices.subarray(0,vi),gl.DYNAMIC_DRAW);
// The glass range sits in the MIDDLE of the buffer (queued after props, but dust/particle effects still append
// more opaque geometry after it) -- drawing straight through 0..vi in one call would paint it in with everything
// else before blending is even on, and depth-equal fragments in a later blended re-draw of the same triangles
// just lose the depth test and vanish. Split around it instead: opaque up to the glass, then opaque again past it.
gl.drawArrays(gl.TRIANGLES,0,glassStart/8);if(vi>glassEnd)gl.drawArrays(gl.TRIANGLES,glassEnd/8,(vi-glassEnd)/8);
// Planar shadows: props and characters projected onto the road along the sun; the stencil keeps every shadow pixel single-layered.
gl.enable(gl.STENCIL_TEST);gl.stencilFunc(gl.EQUAL,0,0xff);gl.stencilOp(gl.KEEP,gl.KEEP,gl.INCR);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
if(propsEnd>propsStart){gl.uniform1f(uShadow,1);gl.drawArrays(gl.TRIANGLES,propsStart/8,(propsEnd-propsStart)/8);gl.uniform1f(uShadow,0);}
gl.depthMask(true);gl.disable(gl.BLEND);gl.disable(gl.STENCIL_TEST);
// Windshields and side windows as their own translucent pass, drawn once (not part of the opaque pass above) so
// depth-testing against the already-opaque scene actually lets them blend instead of being skipped as equal-depth.
// This is what makes the driver silhouettes actually visible instead of sealed behind an opaque pane.
if(glassEnd>glassStart){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.drawArrays(gl.TRIANGLES,glassStart/8,(glassEnd-glassStart)/8);gl.depthMask(true);gl.disable(gl.BLEND);}
if(actorRenderer){actorRenderer.setLight(tod.day,tod.dusk,tod.fog,distance,camLift);actorRenderer.draw(w/h,true);}if(shield>0&&onStreet&&(shield>1.5||Math.floor(time*8)%2))dome(pX,py+1.0+(live&&ride>0?.26:0),0,.88,1.22,.88,w/h);}
function frame(ms){const dt=Math.min((ms-last)/1000||0,.035);last=ms;time+=dt;update(dt);draw();music();requestAnimationFrame(frame)}
loadSkin(save.skin);home();requestAnimationFrame(frame);
if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
// Telegram SDK is optional; offline and browser gameplay never depend on it.
const wireBack=tg=>{tg.BackButton.onClick(()=>{if(mode==='run')pause();else if(mode==='pause')resume();else home()});tg.BackButton.show();};if(window.__tg)wireBack(window.__tg);else if(location.hash.includes('tgWebAppData')||location.search.includes('tgWebApp'))window.__tgReady=wireBack;
})();
