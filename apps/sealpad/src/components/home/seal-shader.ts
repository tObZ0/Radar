export const VERTEX = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

/** A seal on a pad, balancing a coin. Drawn by marching rays through distance fields. */
export const FRAGMENT = `
precision highp float;
uniform vec2 size;uniform float time;uniform vec2 look;uniform vec2 centre;uniform float zoom;
const vec3 SUN=vec3(1.,.565,.022),INK=vec3(.010,.022,.045),CORAL=vec3(1.,.105,.06),SEA=vec3(.003,.115,.125),SNOW=vec3(.93,.95,.96);
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float ell(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/b;}
float cap(vec3 p,vec3 a,vec3 b,float ra,float rb){vec3 q=p-a,d=b-a;float h=clamp(dot(q,d)/dot(d,d),0.,1.);return length(q-d*h)-mix(ra,rb,h);}
float cyl(vec3 p,float r,float h,float e){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r-e,h-e);return min(max(d.x,d.y),0.)+length(max(d,0.))-e;}
float sway;
bool whiskers=true;
// The neck leans with the coin; the tail stays put.
vec3 bend(vec3 p){float k=smoothstep(-.5,1.3,p.y)*sway;p.xy=rot(k)*p.xy;return p;}
vec3 coinSpace(vec3 p){p-=vec3(.93,1.81,0.);p.xz=rot(time*.9)*p.xz;return p;}
float coin(vec3 p){p=coinSpace(p);return cyl(p.xzy,.56,.085,.05);}
float seal(vec3 p){
  p.z=abs(p.z);
  float d=ell(p-vec3(-.2,-.42,0.),vec3(.98,.56,.62));
  d=smin(d,cap(p,vec3(.3,-.3,0.),vec3(.52,.52,0.),.53,.36),.35);
  d=smin(d,cap(p,vec3(-.8,-.55,0.),vec3(-1.45,-.42,0.),.32,.13),.35);
  vec3 q=p-vec3(-1.68,-.3,.17);q.xy=rot(-.45)*q.xy;q.xz=rot(.45)*q.xz;
  d=smin(d,ell(q,vec3(.36,.07,.17)),.14);
  q=p-vec3(.34,-.74,.66);q.xz=rot(-.5)*q.xz;q.yz=rot(-.35)*q.yz;
  d=smin(d,ell(q,vec3(.24,.08,.42)),.16);
  d=smin(d,length(p-vec3(.6,.8,0.))-.37,.22);
  d=smin(d,length(p-vec3(.83,1.0,.085))-.155,.12);
  return d;
}
vec2 near(vec2 a,vec2 b){return a.x<b.x?a:b;}
// x: distance, y: material
vec2 map(vec3 p){
  vec3 q=bend(p),m=vec3(q.xy,abs(q.z));
  vec2 r=vec2(seal(q),1.);
  r=near(r,vec2(length(q-vec3(.93,1.17,0.))-.085,2.));
  r=near(r,vec2(length(m-vec3(.72,.93,.3))-.062,2.));
  if(whiskers){
    float w=min(cap(m,vec3(.93,1.0,.16),vec3(1.5,.98,.4),.009,.004),cap(m,vec3(.93,.95,.16),vec3(1.44,.8,.4),.009,.004));
    r=near(r,vec2(w,4.));
  }
  r=near(r,vec2(coin(q),3.));
  r=near(r,vec2(cyl(p-vec3(-.25,-1.28,0.),1.72,.36,.07),5.));
  r=near(r,vec2(p.y+1.64,6.));
  return r;
}
vec3 normal(vec3 p){vec2 e=vec2(.0015,-.0015);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
float shadow(vec3 o,vec3 d){float r=1.,t=.04;for(int i=0;i<22;i++){float h=map(o+d*t).x;r=min(r,9.*h/t);t+=clamp(h,.04,.35);if(r<.01||t>5.)break;}return clamp(r,0.,1.);}
float tick(vec2 p){
  vec2 a=vec2(-.24,.0),b=vec2(-.06,-.18),c=vec2(.26,.19);
  vec2 q=p-a,d=b-a;float x=length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.));
  q=p-b;d=c-b;return min(x,length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.)));
}
vec3 studio(vec3 d){
  vec3 c=mix(SUN*.55,vec3(1.,.93,.8),smoothstep(-.3,.9,d.y));
  c+=3.2*smoothstep(.86,.95,dot(d,normalize(vec3(-.5,.75,.6))));
  c+=1.5*smoothstep(.9,.96,dot(d,normalize(vec3(.9,.25,.5))));
  return c;
}
void main(){
  vec2 uv=(gl_FragCoord.xy/size-centre)*vec2(size.x/size.y,1.)*zoom;
  uv.x=-uv.x; // mirrored, so that the seal faces the words
  sway=sin(time*.9)*.05;
  float yaw=.62+look.x*.35,pitch=.16-look.y*.12;
  vec3 f=vec3(sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch)),ro=vec3(-.1,.36,0.)+f*9.;
  vec3 s=normalize(cross(vec3(0.,1.,0.),f)),u=cross(f,s),rd=normalize(uv.x*s+uv.y*u-3.3*f);
  float t=5.5;vec2 h=vec2(1.);
  for(int i=0;i<80;i++){h=map(ro+rd*t);if(h.x<.0015*t*.3||t>16.)break;t+=h.x*.92;}
  vec3 bg=SUN,col=bg;
  if(t<16.){
    vec3 p=ro+rd*t,n=normal(p),l=normalize(vec3(.35,.95,.55));
    whiskers=false;
    float sh=shadow(p+n*.02,l);
    if(h.y>5.5){col=bg*mix(.5,1.,mix(1.,sh,exp(-.05*dot(p.xz,p.xz))));}
    else{
      vec3 base=INK;float gloss=.5;
      if(h.y<1.5){vec3 q=bend(p);base=mix(INK*.8,vec3(.055,.105,.14),smoothstep(.15,-.55,q.y-q.x*.55+.25)*smoothstep(-.9,.5,q.x));}
      else if(h.y<2.5){base=vec3(.004);gloss=1.;}
      else if(h.y<3.5){
        vec3 c=coinSpace(bend(p));float r=length(c.xy);base=CORAL;gloss=.3;
        vec2 face=vec2(-c.x*sign(c.z),c.y);
        float ring=smoothstep(.02,.0,abs(r-.45)-.018),mark=smoothstep(.02,.0,tick(face)-.05);
        if(abs(c.z)>.07)base=mix(base,SNOW,max(ring,mark));
      }
      else if(h.y<4.5){base=SNOW;gloss=0.;}
      else{vec3 c=p-vec3(-.25,-1.28,0.);float a=atan(c.z,c.x);
        base=SEA;gloss=.25;
        if(c.y<.3)base=mix(SEA,SNOW,smoothstep(-.06,.06,sin(a*9.)));
        else base=mix(SEA,SNOW,smoothstep(.02,.0,abs(length(c.xz)-1.45)-.03));}
      float dif=max(dot(n,l),0.)*sh,sky=.5+.5*n.y;
      float ao=clamp(map(p+n*.18).x/.18,0.,1.)*.6+.4;
      float fr=pow(1.-max(dot(n,-rd),0.),4.);
      vec3 rf=studio(reflect(rd,n));
      col=base*(dif*2.1+sky*.5*ao+.06);
      col+=rf*(.035+fr*.55)*gloss*ao*mix(.5,1.,sh);
      col+=pow(max(dot(reflect(rd,n),l),0.),70.)*gloss*1.4*sh;
    }
    col=mix(col,bg,smoothstep(11.,15.5,t));
  }
  col=col/(1.+max(col-1.,0.)*.6);
  gl_FragColor=vec4(pow(clamp(col,0.,1.),vec3(.4545)),1.);
}`;
