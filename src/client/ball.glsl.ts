/** A leather cricket ball lit like a product photograph. One sphere, one pass: cheap enough for a phone. */
export const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
export const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform mat3 turn;

float hash(vec3 p){p=fract(p*.3183099+vec3(.1,.2,.3));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}

// Six rows of stitches along the seam. Each stitch is a small slanted capsule of thread.
float stitches(vec3 p){
  float lat=asin(clamp(p.y,-1.,1.)),lon=atan(p.z,p.x),a=abs(lat),s=lat<0.?-1.:1.;
  float row=a<.066?.044:(a<.112?.088:.134);
  float d=(a-row)/.0145;
  float t=fract(lon*13.05+row*40.+s*d*.12)-.5;
  return smoothstep(1.,.5,length(max(abs(vec2(d,t*3.6))-vec2(0.,.75),0.)));
}
float quarter(vec3 p){float d=p.y>0.?p.x:p.z;return exp(-d*d*26000.)*smoothstep(.2,.24,abs(p.y));}
float height(vec3 p){
  float lat=asin(clamp(p.y,-1.,1.));
  float grain=noise(p*46.)*.55+noise(p*105.)*.3;
  float wear=noise(p*7.);
  float h=grain*.0021*(.5+wear)+smoothstep(.185,.15,abs(lat))*.012;
  h-=exp(-lat*lat*9000.)*.012;
  h-=quarter(p)*.006;
  return h+stitches(p)*.0125;
}
// Light from a soft box: how much of it the reflection sees, blurred by roughness.
float box(vec3 r,vec3 dir,vec3 up,vec2 half_,float soft){
  vec3 u=normalize(cross(up,dir)),v=cross(dir,u);float k=dot(r,dir);if(k<=0.)return 0.;
  vec2 q=abs(vec2(dot(r,u),dot(r,v))/k)-half_;
  return smoothstep(soft,-soft,q.x)*smoothstep(soft,-soft,q.y);
}
void main(){
  vec2 q=(gl_FragCoord.xy*2.-size)/min(size.x,size.y)*1.02;
  float rr=dot(q,q);
  float px=2.04/min(size.x,size.y);
  float alpha=smoothstep(1.+px,1.-px,sqrt(rr));
  if(alpha<=0.){gl_FragColor=vec4(0.);return;}
  vec3 n=vec3(q,sqrt(max(0.,1.-rr)));
  vec3 p=turn*normalize(n);
  float e=.0035,h=height(p);
  vec3 g=vec3(height(normalize(p+vec3(e,0,0)))-h,height(normalize(p+vec3(0,e,0)))-h,height(normalize(p+vec3(0,0,e)))-h)/e;
  g-=p*dot(p,g);
  vec3 b=normalize(n-(g*turn)*1.15*smoothstep(0.,.35,n.z));

  float st=smoothstep(.18,.6,stitches(p)),lat=asin(clamp(p.y,-1.,1.));
  float wear=noise(p*5.)*.6+noise(p*13.)*.4,scuff=smoothstep(.6,.95,noise(p*vec3(60.,14.,38.)+3.))*smoothstep(.45,.8,noise(p*4.+9.));
  vec3 leather=mix(vec3(.13,.0035,.008),vec3(.27,.009,.015),wear);
  leather=mix(leather,vec3(.42,.12,.10),scuff*.3);
  leather*=1.-.6*quarter(p);
  leather*=1.-.55*smoothstep(.17,.03,abs(lat))*(1.-st);
  vec3 base=mix(leather,vec3(.80,.735,.60),st);

  vec3 view=vec3(0.,0.,1.),r=reflect(-view,b);
  vec3 key=normalize(vec3(-.55,.72,.55)),fill=normalize(vec3(.9,.1,.35)),up=vec3(0.,1.,0.);
  float d=max(0.,dot(b,key)*.82+.18),f=max(0.,dot(b,fill));
  float sky=.5+.5*b.y;
  vec3 c=base*(d*1.75+f*.28+sky*.26);
  float rough=mix(.24,.55,max(st,scuff*.7));
  float fres=.045+.6*pow(1.-max(0.,b.z),4.5);
  float polish=(1.-st*.85);
  float s=box(r,key,up,vec2(.42,.30),rough)*2.1+box(r,normalize(vec3(.95,.25,-.05)),up,vec2(.22,.9),rough)*1.5+box(r,vec3(0.,1.,.02),vec3(0,0,1),vec2(1.,.5),.5)*.5;
  c+=s*fres*polish*vec3(1.,.97,.94)*1.75;
  c+=pow(max(0.,dot(r,key)),70.)*.10*polish;
  c*=mix(.34,1.,smoothstep(-1.05,.05,n.y));           // the floor takes light away from below
  c+=base*vec3(1.,.55,.5)*.10*smoothstep(-.4,-1.,n.y); // and gives a little warmth back
  c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
  c=pow(clamp(c,0.,1.),vec3(1./2.2));
  gl_FragColor=vec4(c*alpha,alpha);
}`;
