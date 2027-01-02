export const VERTEX = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

/** A wax seal, a volcano of wax and the drops it throws, marched through distance fields. The seal is about 2.4 units wide. */
export const FRAGMENT = `
precision highp float;
uniform vec2 size,at,turn;uniform float time,view,volcano,emblem;uniform vec3 wax;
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
// How far the wax has run down the mountain at this angle, as a soft edge
float poured(vec3 p){
  float a=atan(p.z,p.x),d=-1.2-p.y;
  float run=.55+.42*sin(a*3.+3.4)+.55*sin(a*7.+1.9)+.45*sin(a*11.+4.4)+.2*sin(a*17.);
  return smoothstep(-.02,.16,max(run,.16)*1.25-d);
}
float mountain(vec3 p){
  float d=max(-1.2-p.y,0.),a=atan(p.z,p.x),l=length(p.xz);
  float ridge=(.018+.075*d)*(.6*sin(a*7.+.5+d*.4)+.35*sin(a*13.+2.-d*.9)+.22*sin(a*24.+d*2.));
  float r=.74+.30*d+.27*d*d+ridge+.03*noise(vec2(a*9.,p.y*7.))*d+.085*poured(p);
  float q=(l-r)*(.86-.2*min(d,1.6));
  q=smax(q,p.y+1.2,.12);
  return smax(q,-(length((p-vec3(0.,-1.12,0.))*vec3(1.,2.6,1.))-.60)*.45,.07);
}
// Drops of wax thrown up from the crater
vec3 drop(float i){
  float up=fract(time*.045+i*.381);
  return vec3((mod(i,2.)*2.-1.)*(1.12+.5*fract(i*.618))*(.55+.45*sqrt(up)),-1.5+3.1*up,.45*sin(i*4.));
}
float drops(vec3 p){float d=9.;for(int k=0;k<7;k++){float i=float(k),up=fract(time*.045+i*.381);d=min(d,length(p-drop(i))-(.045+.075*fract(i*.73+.1))*smoothstep(0.,.1,up)*smoothstep(1.,.85,up));}return d;}
vec2 near(vec2 a,vec2 b){return a.x<b.x?a:b;}
vec2 map(vec3 p){vec2 r=near(vec2(seal(p),1.),vec2(drops(p),3.));if(volcano>.5)r=near(r,vec2(mountain(p),2.));return r;}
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
  vec3 bg=mix(vec3(.016,.055,.27),vec3(.002,.004,.018),smoothstep(-.05,.75,st.y));
  bg*=.85+.35*noise(vec2(uv.x*2.+time*.03,uv.y*3.));
  // Light from the crater on the smoke above it, and sparks
  vec3 hot=wax*1.6+vec3(.42,.20,.03)*max(wax.r,.3);
  vec2 g=uv*view;vec2 m=g+.35*vec2(noise(g*1.7-vec2(0.,time*.3)),noise(g*1.7+7.));float smoke=0.,amp=.5;
  for(int k=0;k<4;k++){smoke+=amp*noise(m*1.1-vec2(0.,time*.22));m=rot(.65)*m*1.9+3.;amp*=.52;}
  bg+=hot*exp(-length(g*vec2(.8,.55)-vec2(0.,.1))*1.15)*(.22+1.15*smoke*smoke);
  for(int k=0;k<2;k++){
    float i=float(k);vec2 q=vec2(g.x+.12*sin(g.y*2.+time+i),g.y-time*(.35+.2*i))*(2.6+1.5*i),id=floor(q),c=fract(q)-.5;
    float n=hash(id+i*9.);c+=.35*vec2(n-.5,fract(n*23.)-.5);
    bg+=(hot*2.+.25)*step(.72,n)*smoothstep(.05,0.,length(c))*exp(-abs(g.x)*.75)*smoothstep(-1.8,-.9,g.y)*(.5+.5*sin(time*3.+n*40.));
  }
  vec3 ro=vec3(uv*view,9.),rd=vec3(0.,0.,-1.);mat2 C=rot(-.24);ro.yz=C*ro.yz;rd.yz=C*rd.yz;
  vec3 L=normalize(vec3(-.5,.8,.6)),col=bg;
  float t=2.;vec2 h;
  for(int i=0;i<120;i++){h=map(ro+rd*t);if(h.x<.0015||t>16.)break;t+=h.x*.8;}
  if(t<16.){
    vec3 p=ro+rd*t,n=normal(p);float s=.03,sh=1.;
    for(int i=0;i<18;i++){float g=map(p+L*s).x;sh=min(sh,9.*g/s);s+=clamp(g,.03,.25);}sh=clamp(sh,0.,1.);
    float ao=clamp(.35+map(p+n*.12).x/.12*.65,0.,1.),d=max(dot(n,L),0.);
    if(h.y<1.5){vec3 q=local(p)*7.;n=normalize(n+.05*(vec3(noise(q.xy),noise(q.yx+9.),.5)-.5));}
    vec3 r=reflect(rd,n);float fr=pow(1.-abs(dot(n,rd)),4.),spec=pow(max(dot(r,L),0.),38.);
    if(h.y<1.5)col=wax*(1.9*d*sh+.28*ao)+wax*.3*pow(1.-d,2.)*ao+env(r)*(.05+.5*fr)*ao*mix(.4,1.,sh)+spec*.55*sh;
    else if(h.y<2.5){
      float depth=-1.2-p.y,w=poured(p),rim=length(p.xz);
      float pool=smoothstep(.66,.5,rim)*step(-1.42,p.y),heat=max(exp(-max(depth,0.)*1.7)*w,pool);
      // Rock: dark, with a cool sheen. Wax: as on the seal, brighter where it is hot.
      vec3 rn=normalize(n+.35*(vec3(noise(p.xy*14.),noise(p.zy*14.),noise(p.xz*14.))-.5)),rr=reflect(rd,rn);
      vec3 rock=vec3(.020,.022,.036)*(1.6*max(dot(rn,L),0.)*sh+.5*ao)+env(rr)*(.012+.30*fr)*ao+hot*.05*exp(-max(depth,0.)*.9);
      vec3 run=wax*(1.7*d*sh+.30*ao)+env(r)*(.05+.5*fr)*ao*mix(.4,1.,sh)+spec*.6*sh;
      run+=hot*heat*(.60+.5*noise(vec2(atan(p.z,p.x)*6.,p.y*5.+time*.5)))+vec3(1.,.55,.2)*max(wax.r,.3)*pool*.7;
      col=mix(rock,run,smoothstep(.25,.6,w));
      col=mix(col,bg,smoothstep(-2.5,-4.6,p.y)*.8);
    }else col=wax*(1.6*d+.5)+hot*.35+env(r)*(.06+.6*fr)+spec*.7;
    // The crater lights the seal from below
    if(volcano>.5&&h.y<1.5)col+=hot*exp(-(p.y+1.25)*2.3)*(.35+.5*max(-n.y,0.));
  }
  col+=(hash(gl_FragCoord.xy)-.5)*.004;
  gl_FragColor=vec4(pow(max(col/(1.+col*.25),0.),vec3(.4545)),1.);
}`;
