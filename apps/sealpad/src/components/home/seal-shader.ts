export const VERTEX = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

/**
 * A rocket with a wax seal on its side, gold coins around it and smoke below, marched
 * through distance fields. The rocket is about 2.9 units tall and points up at rest.
 */
export const FRAGMENT = `
precision highp float;
uniform vec2 size,at,turn;uniform float time,view,ground,emblem,lift;uniform vec3 wax;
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
// The rocket's own space: lifted, leaning, turned about its length
vec3 local(vec3 p){p.y-=.22+lift+.05*sin(time*1.1);p.xy=rot(ground>.5?.16:-.62)*p.xy;p.yz=rot(turn.y)*p.yz;p.xz=rot(turn.x)*p.xz;return p;}
vec3 onSeal(vec3 q){q-=vec3(0.,.06,.625);q.yz=rot(-.03)*q.yz;return q/.36;}
float seal(vec3 q){
  vec3 p=onSeal(q);float a=atan(p.y,p.x),l=length(p.xy);
  if(length(p)>1.7)return (length(p)-1.5)*.36;
  float d=disc(l,p.z,1.15+.05*sin(a*3.+.6)+.04*sin(a*5.+2.)+.02*sin(a*9.+1.),.17,.16);
  d=smin(d,length(vec2(l-.98,p.z-.13))-.125,.12);
  d=smax(d,-disc(l,p.z-.27,.86,.16,.05),.05);
  return smin(d,max(mark(p.xy),abs(p.z-.11)-.08)-.02,.05)*.36;
}
float body(vec3 q){
  float l=length(q.xz),d=length(vec2(l+1.42,q.y))-2.04;
  d=smax(d,-(q.y+.98),.06);
  // Grooves under the nose and above the engine
  return d+.014*smoothstep(.03,0.,abs(q.y-.74))+.014*smoothstep(.03,0.,abs(q.y+.66));
}
float fins(vec3 q){
  float a=atan(q.z,q.x),s=6.2831/3.,c=floor((a-.5236)/s+.5)*s+.5236;
  q.xz=rot(c)*q.xz;vec2 p=q.xy;
  // Swept back, with a straight outer edge
  float d=max(max(dot(p-vec2(.5,-.28),normalize(vec2(1.05,.72))),p.x-1.02),dot(p-vec2(.5,-1.0),normalize(vec2(-.52,-1.))));
  d=smax(d,-p.x+.2,.02);
  vec2 w=vec2(d+.07,abs(q.z)-.015);return (min(max(w.x,w.y),0.)+length(max(w,0.))-.06)*.9;
}
float engine(vec3 q){float l=length(q.xz);return max(l-(.24-.28*(q.y+1.)),abs(q.y+1.06)-.13)*.9-.015;}
float flame(vec3 q){
  float y=-1.2-q.y,n=.5+.5*sin(time*19.)*sin(time*13.7),len=1.0+.14*n+lift*.7,k=clamp(y/len,0.,1.);
  float w=.27*sqrt(max(k+.1,0.))*(1.-k)*2.1+.02*sin(y*16.+time*26.)*k;
  return (length(vec2(length(q.xz),max(max(-y,y-len),0.)))-w)*.55;
}
vec3 money(float i){return vec3((mod(i,2.)*2.-1.)*(1.22+.26*fract(i*.618)),-.95+2.2*fract(i*.381+.3)+.09*sin(time*.7+i*2.),.5*sin(i*4.));}
float coins(vec3 p,out vec3 q){
  float d=abs(p.x)-2.;if(d>.3)return d;d=9.;
  for(int k=0;k<5;k++){
    float i=float(k),r=.15+.10*fract(i*.73+.2);vec3 c=p-money(i);
    c.xz=rot(time*.5+i*1.9)*c.xz;c.yz=rot(.5+.4*sin(time*.4+i))*c.yz;
    float e=disc(length(c.xy),c.z,r,r*.2,.012);e=smax(e,-disc(length(c.xy),abs(c.z)-r*.24,r*.78,r*.10,.01),.01);
    if(e<d){d=e;q=c/r;}
  }
  return d;
}
float smoke(vec3 p){
  if(p.y>-1.3)return p.y+1.6;
  float d=9.;
  for(int k=0;k<11;k++){
    float i=float(k),x=(i-5.)*.46;
    vec3 c=vec3(x+.14*sin(i*3.),-2.62-.11*x*x+.16*sin(i*2.3)+.07*sin(time*.9+i*1.7),.55*sin(i*4.1));
    d=smin(d,length(p-c)-(.50+.20*fract(i*.618)+.03*sin(time*1.3+i)),.13);
  }
  return d;
}
vec2 near(vec2 a,vec2 b){return a.x<b.x?a:b;}
vec2 map(vec3 p){
  vec3 q=local(p),c;
  vec2 r=vec2(length(q-vec3(0.,-.4,0.))-2.3,0.);
  if(r.x<.3){r=near(vec2(body(q),1.),vec2(fins(q),2.));r=near(r,vec2(seal(q),3.));r=near(r,vec2(engine(q),4.));r=near(r,vec2(flame(q),5.));}
  r=near(r,vec2(coins(p,c),6.));
  if(ground>.5)r=near(r,vec2(smoke(p),7.));
  return r;
}
vec3 normal(vec3 p){vec2 e=vec2(.0015,-.0015);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
// A dark studio with a window, a blue side light and a thin strip
vec3 env(vec3 d){
  vec3 c=mix(vec3(.01,.02,.07),vec3(.05,.13,.42),smoothstep(-.6,.9,d.y));
  c+=vec3(3.2,2.9,2.6)*smoothstep(.72,.9,dot(d,normalize(vec3(-.5,.75,.5))));
  c+=vec3(.5,1.2,2.4)*smoothstep(.6,.95,dot(d,normalize(vec3(.95,.1,.1))));
  return c+vec3(1.5,1.1,.7)*smoothstep(.06,0.,abs(d.y-.12))*smoothstep(-.2,.4,d.z);
}
void main(){
  vec2 st=gl_FragCoord.xy/size,uv=(st-vec2(at.x,1.-at.y))*vec2(size.x/size.y,1.),g=uv*view;
  vec3 hot=wax*1.5+vec3(.45,.20,.03)*max(wax.r,.3);
  vec3 bg=mix(vec3(.022,.075,.40),vec3(.002,.004,.020),smoothstep(-.05,.9,st.y));
  bg+=mix(wax,vec3(.10,.22,.75),.55)*exp(-length(g*vec2(.75,.6))*1.1)*.55;
  // Stars, fewer towards the ground
  for(int k=0;k<2;k++){
    float i=float(k);vec2 s=gl_FragCoord.xy/size.y*(13.+12.*i),id=floor(s),c=fract(s)-.5;
    float n=hash(id+i*17.);c+=.7*vec2(n-.5,fract(n*37.)-.5);
    bg+=vec3(.8,.9,1.)*step(.80,n)*smoothstep(.055,0.,length(c))*smoothstep(.15,.8,st.y)*(.55+.45*sin(time*1.5+n*60.));
  }
  vec3 ro=vec3(g,9.),rd=vec3(0.,0.,-1.);mat2 C=rot(-.16);ro.yz=C*ro.yz;rd.yz=C*rd.yz;
  vec3 L=normalize(vec3(-.55,.75,.65)),col=bg;
  float t=5.;vec2 h;
  for(int i=0;i<100;i++){h=map(ro+rd*t);if(h.x<.0015||t>14.)break;t+=h.x*.9;}
  // Where the flame meets the smoke
  vec3 fire=vec3(-.25,-1.75,.2);
  if(t<14.){
    vec3 p=ro+rd*t,n=normal(p),q=local(p);
    float s=.06+.07*hash(gl_FragCoord.xy),sh=1.;
    for(int i=0;i<16;i++){float d=map(p+L*s).x;sh=min(sh,6.*d/s);s+=clamp(d*.8,.03,.25);}sh=smoothstep(0.,.8,sh);
    float ao=clamp(.35+map(p+n*.12).x/.12*.65,0.,1.),d=max(dot(n,L),0.);
    vec3 r=reflect(rd,n);float fr=pow(1.-abs(dot(n,rd)),4.),spec=pow(max(dot(r,L),0.),60.);
    vec3 sky=vec3(.16,.26,.62),paint;float tick;
    if(h.y<4.5){
      paint=h.y<1.5?(q.y>.74?wax:vec3(.80,.82,.86)):h.y<3.5?wax:vec3(.05,.055,.08);
      if(h.y>1.5&&h.y<2.5)paint*=.92;
      if(h.y>2.5&&h.y<3.5){vec3 w=onSeal(q);tick=smoothstep(.02,-.01,mark(w.xy))*step(.1,w.z);w*=7.;n=normalize(n+.05*(vec3(noise(w.xy),noise(w.yx+9.),.5)-.5));paint=mix(wax*.9,vec3(.9,.88,.84),tick);}
      col=paint*(1.55*d*sh+sky*(.45+.35*n.y)*ao+.10*ao)+env(r)*(.045+.55*fr)*ao*mix(.5,1.,sh)+spec*.7*sh;
      // Light from the engine
      col+=paint*hot*1.3*smoothstep(-.2,-1.25,q.y)*(.35+.65*max(-n.y,0.));
    }else if(h.y<5.5){
      float core=pow(abs(dot(n,rd)),1.4)*smoothstep(-2.3,-1.25,q.y);
      col=mix(hot*1.5,vec3(1.9,1.55,.85)+wax*.3,core);
    }else if(h.y<6.5){
      vec3 e=env(r);e=mix(e,vec3(dot(e,vec3(.4,.4,.2))),.85)+.12;
      col=e*mix(vec3(1.,.50,.10),vec3(1.,.85,.6),fr)*ao+vec3(.95,.48,.07)*d*sh*.75+vec3(.20,.09,.01)*ao;
    }else{
      float near0=exp(-length((p-fire)*vec3(.8,1.,.8))*1.15);
      col=vec3(.46,.52,.72)*(.95*d*mix(.35,1.,sh)+sky*(.75+.5*n.y)*ao+.04);
      col+=hot*near0*(1.1+.9*max(dot(n,normalize(fire-p)),0.))*1.5;
      col=mix(col,bg,max(smoothstep(-2.45,-3.15,p.y),smoothstep(1.5,3.,abs(p.x))*.75));
    }
  }
  col+=(hash(gl_FragCoord.xy)-.5)*.004;
  gl_FragColor=vec4(pow(max(col/(1.+col*.25),0.),vec3(.4545)),1.);
}`;
