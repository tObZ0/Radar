export const VERTEX = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

/** A wax seal, a stack of coins and glass beads, marched through distance fields. The seal is about 2.4 units wide. */
export const FRAGMENT = `
precision highp float;
uniform vec2 size,at,turn;uniform float time,view,stack,emblem;uniform vec3 wax;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.));}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
float disc(float l,float z,float r,float h,float e){vec2 d=abs(vec2(l,z))-vec2(r-e,h-e);return min(max(d.x,d.y),0.)+length(max(d,0.))-e;}
// What is pressed into the wax: a tick, a lattice or a hash tree
float mark(vec2 p){
  if(emblem<.5)return min(seg(p,vec2(-.34,0.),vec2(-.1,-.25)),seg(p,vec2(-.1,-.25),vec2(.36,.28)))-.075;
  if(emblem<1.5){vec2 q=p;q.x+=q.y*.3;vec2 g=clamp(floor(q/.27+.5),-1.,1.)*.27;return min(length(q-g)-.07,seg(q,vec2(-.27,-.27),vec2(0.,.27))-.03);}
  vec2 q=vec2(abs(p.x),p.y);float d=min(length(p-vec2(0.,.34))-.12,length(q-vec2(.25,.0))-.09);
  d=min(d,min(length(q-vec2(.39,-.32)),length(q-vec2(.12,-.32)))-.07);
  return min(d,min(seg(q,vec2(0.,.34),vec2(.25,0.)),min(seg(q,vec2(.25,0.),vec2(.39,-.32)),seg(q,vec2(.25,0.),vec2(.12,-.32))))-.028);
}
vec3 local(vec3 p){p.y-=.05*sin(time*1.1);p.xz=rot(turn.x)*p.xz;p.yz=rot(turn.y)*p.yz;p.xy=rot(.12)*p.xy;return p;}
float seal(vec3 p){
  p=local(p);float a=atan(p.y,p.x),l=length(p.xy);
  if(length(p)>1.6)return length(p)-1.4;
  float d=disc(l,p.z,1.17+.05*sin(a*3.+.6)+.045*sin(a*5.+2.)+.022*sin(a*9.+1.),.17,.16);
  d=smin(d,length(vec2(l-(.98+.02*sin(a*4.)),p.z-.13))-.125,.12);
  d=smax(d,-disc(l,p.z-.27,.86,.16,.05),.05);
  d=smin(d,max(abs(l-.72)-.018,abs(p.z-.11)-.03)-.012,.03);
  return smin(d,max(mark(p.xy),abs(p.z-.11)-.07)-.02,.05);
}
float coins(vec3 p){
  p.y+=1.52;float i=clamp(floor(-p.y/.3+.5),0.,9.);
  p.y+=i*.3;p.x-=.07*sin(i*2.4+.5);p.z-=.07*cos(i*3.1);
  float l=length(p.xz),a=atan(p.z,p.x)+i;
  float d=disc(l,p.y,1.5+.012*cos(a*110.)*smoothstep(.11,.05,abs(p.y)),.142,.035);
  return i<.5?smax(d,-disc(l,p.y-.2,1.3,.09,.03),.02):d;
}
vec3 bead(float i){return vec3((mod(i,2.)*2.-1.)*(1.42+.24*fract(i*.618)),-.75+1.75*fract(i*.381+.2)+.1*sin(time*.8+i*2.),.5*sin(i*4.));}
float beads(vec3 p){float d=9.;for(int k=0;k<6;k++){float i=float(k);d=min(d,length(p-bead(i))-(.07+.1*fract(i*.73+.1)));}return d;}
vec2 near(vec2 a,vec2 b){return a.x<b.x?a:b;}
vec2 map(vec3 p){vec2 r=near(vec2(seal(p),1.),vec2(beads(p),3.));if(stack>.5)r=near(r,vec2(coins(p),2.));return r;}
vec3 normal(vec3 p){vec2 e=vec2(.0015,-.0015);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
// A dark studio with a window, a blue side light and a thin strip
vec3 env(vec3 d){
  vec3 c=mix(vec3(.01,.02,.07),vec3(.05,.13,.42),smoothstep(-.6,.9,d.y));
  c+=vec3(3.2,2.9,2.6)*smoothstep(.72,.9,dot(d,normalize(vec3(-.5,.75,.5))));
  c+=vec3(.5,1.2,2.4)*smoothstep(.6,.95,dot(d,normalize(vec3(.95,.1,.1))));
  return c+vec3(1.5,1.1,.7)*smoothstep(.06,0.,abs(d.y-.12))*smoothstep(-.2,.4,d.z);
}
void main(){
  vec2 st=gl_FragCoord.xy/size,uv=(st-vec2(at.x,1.-at.y))*vec2(size.x/size.y,1.);
  vec3 bg=mix(vec3(.020,.085,.38),vec3(.002,.005,.022),smoothstep(.0,.95,st.y));
  bg*=.85+.35*noise(vec2(uv.x*2.+time*.03,uv.y*3.));
  bg+=mix(wax,vec3(.1,.2,.6),.35)*exp(-dot(uv,uv)*6.)*.30;
  vec3 ro=vec3(uv*view,5.),rd=vec3(0.,0.,-1.);mat2 C=rot(-.24);ro.yz=C*ro.yz;rd.yz=C*rd.yz;
  vec3 L=normalize(vec3(-.5,.8,.6)),col=bg;
  float t=1.5;vec2 h;
  for(int i=0;i<90;i++){h=map(ro+rd*t);if(h.x<.0015||t>9.)break;t+=h.x*.85;}
  if(t<9.){
    vec3 p=ro+rd*t,n=normal(p);float s=.03,sh=1.;
    for(int i=0;i<18;i++){float g=map(p+L*s).x;sh=min(sh,9.*g/s);s+=clamp(g,.03,.25);}sh=clamp(sh,0.,1.);
    float ao=clamp(.35+map(p+n*.12).x/.12*.65,0.,1.),d=max(dot(n,L),0.);
    if(h.y<1.5){vec3 q=local(p)*7.;n=normalize(n+.05*(vec3(noise(q.xy),noise(q.yx+9.),.5)-.5));}
    vec3 r=reflect(rd,n);float fr=pow(1.-abs(dot(n,rd)),4.),spec=pow(max(dot(r,L),0.),38.);
    if(h.y<1.5)col=wax*(1.9*d*sh+.28*ao)+wax*.3*pow(1.-d,2.)*ao+env(r)*(.05+.5*fr)*ao*mix(.4,1.,sh)+spec*.55*sh;
    else if(h.y<2.5){
      vec3 e=env(r);e=mix(e,vec3(dot(e,vec3(.4,.4,.2))),.85)+.10;
      col=e*mix(vec3(1.,.50,.10),vec3(1.,.85,.6),fr)*ao*mix(.45,1.,sh)+vec3(.55,.24,.035)*d*sh*.9+wax*.10*ao*smoothstep(-2.,-1.4,p.y);
      col=mix(col,bg,smoothstep(-1.7,-3.6,p.y)*.9);
    }else col=bg*.5+env(r)*(.12+.9*fr)+env(refract(rd,n,.75))*.35+wax*.08+spec*.9;
  }
  col+=(hash(gl_FragCoord.xy)-.5)*.004;
  gl_FragColor=vec4(pow(max(col/(1.+col*.25),0.),vec3(.4545)),1.);
}`;
