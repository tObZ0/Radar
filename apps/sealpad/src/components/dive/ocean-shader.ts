export const VERTEX = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

/**
 * Sky, sea and seabed, placed by scroll position, with a swimming seal marched
 * through distance fields. Lengths are in screen heights; depth grows downwards.
 */
export const FRAGMENT = `
precision highp float;
uniform vec2 size;uniform float time,scroll,waterline,seabed,angle,roll,scale,fake;uniform vec2 at;
const vec3 CORAL=vec3(1.,.14,.075),FOAM=vec3(.92,.97,.94),FUR=vec3(.035,.06,.095);
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float ell(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/b;}
float cap(vec3 p,vec3 a,vec3 b,float ra,float rb){vec3 q=p-a,d=b-a;float h=clamp(dot(q,d)/dot(d,d),0.,1.);return length(q-d*h)-mix(ra,rb,h);}
vec3 coinSpace(vec3 p){p-=vec3(2.56,.2,0.);p.yz=rot(roll+.45*sin(time*.9))*p.yz;return p;}
float coin(vec3 p){p=coinSpace(p);vec2 d=abs(vec2(length(p.xy),p.z))-vec2(.47,.03);return min(max(d.x,d.y),0.)+length(max(d,0.))-.05;}
vec3 swim(vec3 p){float k=smoothstep(.9,-2.2,p.x);p.y-=sin(p.x*1.5+time*2.6)*.26*k;return p;}
float seal(vec3 p){
  p=swim(p);p.z=abs(p.z);
  float d=ell(p,vec3(1.3,.5,.54));
  d=smin(d,cap(p,vec3(.6,.03,0.),vec3(1.35,.12,0.),.43,.29),.3);
  d=smin(d,cap(p,vec3(-.8,0.,0.),vec3(-1.7,0.,0.),.33,.1),.35);
  vec3 q=p-vec3(-2.0,0.,.2);q.xz=rot(.5)*q.xz;d=smin(d,ell(q,vec3(.42,.055,.17)),.14);
  q=p-vec3(.3,-.3,.62);float f=.55+.25*sin(time*1.3);q.xy=rot(-.5)*q.xy;q.yz=rot(f)*q.yz;q.xz=rot(-.45)*q.xz;
  d=smin(d,ell(q,vec3(.2,.07,.46)),.16);
  d=smin(d,length(p-vec3(1.5,.15,0.))-.33,.2);
  d=smin(d,length(p-vec3(1.78,.12,.075))-.15,.12);
  return d;
}
bool fine=true;
vec2 near(vec2 a,vec2 b){return a.x<b.x?a:b;}
vec2 map(vec3 p){
  vec3 m=vec3(p.xy,abs(p.z));
  vec2 r=near(vec2(seal(p),1.),vec2(coin(p),3.));
  r=near(r,vec2(min(length(p-vec3(1.95,.18,0.))-.08,length(m-vec3(1.68,.29,.235))-.062),2.));
  if(fine)r=near(r,vec2(min(cap(m,vec3(1.85,.1,.17),vec3(2.15,-.06,.55),.008,.003),cap(m,vec3(1.84,.05,.17),vec3(2.02,-.2,.56),.008,.003)),4.));
  return r;
}
vec3 normal(vec3 p){vec2 e=vec2(.002,-.002);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.));}

// Colours are in linear light.
vec3 water(float d){
  vec3 c=mix(vec3(.07,.56,.50),vec3(.012,.24,.42),smoothstep(0.,1.1,d));
  c=mix(c,vec3(.012,.07,.30),smoothstep(.8,3.2,d));
  return mix(c,vec3(.006,.012,.065),smoothstep(3.,max(seabed-.6,3.5),d));
}
void main(){
  vec2 st=gl_FragCoord.xy/size;float asp=size.x/size.y;
  vec2 uv=vec2(st.x*asp,1.-st.y);      // x right, y down, one screen high
  float y=uv.y+scroll;
  float wave=sin(uv.x*5.+time*.8)*.007+sin(uv.x*11.-time*1.3)*.004;
  float d=y-waterline-wave;
  vec3 col;
  if(d<0.){
    col=mix(vec3(1.,.42,.25),vec3(1.,.80,.50),smoothstep(-.75,0.,d));
    vec2 s=vec2(uv.x-asp*.72,y-waterline+.14);
    col=mix(col,vec3(1.,.93,.62),smoothstep(.004,0.,length(s)-.3));
    float c=noise(vec2(uv.x*1.4+time*.015,y*9.))*noise(vec2(uv.x*3.-time*.01,y*16.));
    col=mix(col,vec3(1.,.93,.84),smoothstep(.34,.42,c)*.75);
  }else{
    col=water(d);
    // Light from above, fading with depth
    float lit=exp(-d*.75);
    float a=(uv.x-asp*.72)/(d+.9);
    float ray=noise(vec2(a*7.+time*.05,time*.12))*noise(vec2(a*17.-time*.07,3.));
    col+=vec3(.22,.50,.40)*ray*lit*.9;
    // Far swells just under the surface
    float b=noise(vec2(uv.x*3.+time*.1,d*26.-time*.3));
    col+=vec3(.35,.55,.45)*smoothstep(.6,.9,b)*exp(-d*9.)*.5;
    col=mix(col,FOAM,smoothstep(.006,.0,d)*.9);
    // Drifting specks, two layers at different speeds
    for(int i=0;i<2;i++){
      float k=float(i);vec2 g=vec2(uv.x,uv.y+scroll*(.55+k*.25)-time*(.012+k*.01))*(9.-k*3.5);
      vec2 id=floor(g),f=fract(g)-.5;float h=hash(id+k*7.);
      vec2 o=vec2(h-.5,fract(h*17.)-.5)*.7;o.x+=sin(time*.5+h*6.)*.05;
      col+=step(.55,h)*smoothstep(.035+k*.02,0.,length(f-o))*(.10+.14*k)*vec3(.6,.95,.9);
    }
    // Seabed
    float ground=seabed+.05*sin(uv.x*2.1+1.)+.02*sin(uv.x*5.3)-y;
    for(int i=0;i<9;i++){
      float k=float(i),x0=(fract(k*.618)*1.15-.05)*asp,hgt=.22+.3*fract(k*.37);
      float up=y-(seabed-hgt);float s=clamp((seabed-y)/hgt,0.,1.);
      float x=uv.x-x0-sin(s*3.5+time*.6+k)*.05*s;
      float leaf=.012*(1.-s)+.010*abs(sin(s*26.+k));
      if(up>0.)col=mix(col,vec3(.006,.10,.11)*(.6+.5*fract(k*.7)),smoothstep(.003,0.,abs(x)-leaf)*step(x0>asp*.45?0.:-.1,x0));
    }
    vec3 sand=mix(vec3(.13,.05,.065),vec3(.030,.014,.035),smoothstep(0.,-.5,ground))*(.85+.3*noise(vec2(uv.x*60.,y*60.)));
    float ripple=sin((y*60.)+sin(uv.x*9.)*2.)*.5+.5;
    sand*=.86+.18*ripple;
    col=mix(col,sand,smoothstep(.004,-.004,ground));
  }
  // The seal
  vec2 q=(uv-at)/scale;q.y=-q.y;
  if(length(q)<3.4){
    mat2 R=rot(-angle),Q=rot(-roll);
    vec3 ro=vec3(R*q,3.2),rd=vec3(0.,0.,-1.);
    // Turn about the long axis and a little towards the viewer
    ro.yz=Q*ro.yz;rd.yz=Q*rd.yz;mat2 T=rot(.38);ro.xz=T*ro.xz;rd.xz=T*rd.xz;
    vec3 l=normalize(vec3(.25,.9,.5));l.xy=R*l.xy;l.yz=Q*l.yz;l.xz=T*l.xz;
    vec3 up=vec3(R*vec2(0.,1.),0.);up.yz=Q*up.yz;up.xz=T*up.xz;
    float t=0.;vec2 h;
    for(int i=0;i<56;i++){h=map(ro+rd*t);if(h.x<.002||t>6.5)break;t+=h.x*.9;}
    if(t<6.5){
      vec3 p=ro+rd*t,n=normal(p);fine=false;
      float deep=clamp(d/max(seabed-waterline,1.),0.,1.),wet=step(0.,d);
      vec3 base=FUR;float gloss=.6;
      if(h.y<1.5){vec3 w=swim(p);base=mix(FUR,vec3(.20,.27,.30),smoothstep(.1,-.4,w.y));base*=1.-.4*smoothstep(.55,.72,noise(w.xz*5.+3.))*smoothstep(-.1,.3,w.y);}
      else if(h.y<2.5){base=vec3(.004);gloss=1.3;}
      else if(h.y<3.5){
        vec3 c=coinSpace(p);base=mix(CORAL*mix(.62,1.,deep),vec3(.10,.13,.10),fake);gloss=.4;
        vec2 f=vec2(dot(c.xy,R*vec2(1.,0.)),dot(c.xy,R*vec2(0.,1.)));
        float ring=smoothstep(.02,0.,abs(length(c.xy)-.38)-.016),tick=smoothstep(.02,0.,min(seg(f,vec2(-.2,0.),vec2(-.05,-.15)),seg(f,vec2(-.05,-.15),vec2(.21,.16)))-.042),cross=smoothstep(.02,0.,min(seg(f,vec2(-.16),vec2(.16)),seg(f,vec2(-.16,.16),vec2(.16,-.16)))-.042),mark=mix(tick,cross,fake);
        if(abs(c.z)>.06)base=mix(base,FOAM,max(ring,mark));
      }else{base=FOAM;gloss=0.;}
      float sh=1.,s=.06;for(int i=0;i<12;i++){float g=map(p+l*s).x;sh=min(sh,7.*g/s);s+=clamp(g,.06,.35);}sh=clamp(sh,0.,1.);
      vec3 sun=mix(vec3(2.1,1.75,1.35),vec3(.55,1.05,1.15),wet*smoothstep(0.,.5,deep)),sky=mix(vec3(.55,.42,.38),water(max(d,0.))*1.6+.07,wet);
      float cau=wet*exp(-max(d,0.)*.9)*noise(p.xz*4.+time*.5);
      vec3 c=base*(sun*max(dot(n,l),0.)*sh*(1.+cau)+sky*(.55+.45*dot(n,up)));
      // Glow from the coin, so that the seal reads in the dark
      float gl=exp(-length(p-vec3(2.56,.2,0.))*1.1)*deep;if(h.y<2.9)c+=CORAL*gl*.10;else if(h.y<3.5)c+=base*deep*.45;
      float fr=pow(1.-abs(dot(n,rd)),3.5);
      c+=(sky*1.3+.05)*fr*gloss*(.5+.5*dot(n,up));
      c+=pow(max(dot(reflect(rd,n),l),0.),50.)*gloss*sun*.45*sh;
      col=mix(c,water(max(d,0.)),wet*(.06+.20*smoothstep(.0,.2,d)*(1.-smoothstep(.2,1.,d))));
    }
  }
  col+=(hash(gl_FragCoord.xy+fract(time))-.5)*.004;
  gl_FragColor=vec4(pow(clamp(col,0.,1.),vec3(.4545)),1.);
}`;
