#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec3 uCam;
uniform float uTime;
uniform float uCaptureRate,uCaptureTime;
uniform int uTier;
uniform int uProbe;
uniform vec2 uPickUV;
uniform int uGameOn,uGameCount;
uniform vec4 uGamePosition[64];
uniform vec4 uGameAppearance[64];
uniform int uPost;
uniform float uMoon,uRose,uDiffusion,uDispersion,uDust;
uniform float uRoughness,uClarity,uIOR,uWarmth,uLight,uCaustics,uWater,uMist,uFireflies,uExposure,uCrystalDetail;
out vec4 outColor;
const float POOL=-.46,TOP=5.3;
vec3 sun=vec3(-.29,.949,-.116);
float hash(vec3 p){p=fract(p*.3183099+vec3(.11,.17,.13))*17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float quartzNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float fBm(vec3 p){return .53*quartzNoise(p)+.26*quartzNoise(p*2.04+4.1)+.137*quartzNoise(p*4.12+1.4)+.073*quartzNoise(p*8.34+7.1);}
float ell(vec3 p,vec3 r){float a=length(p/r), b=length(p/(r*r));return a*(a-1.)/max(b,.001);}
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float stone(vec3 p){
 // Broad oblique fractures and broken overhangs, at several physical scales.
 vec3 warp=vec3(quartzNoise(p*.34),quartzNoise(p*.37+8.3),quartzNoise(p*.31-4.7))-.5;
 vec3 rock=p+warp*.82;
 float nr=quartzNoise(rock*.53), n=quartzNoise(rock*1.45);
 float ch=-ell(p-vec3(.14,1.58,-.06),vec3(10.9,4.34,10.55));
 ch+=(nr-.49)*2.75+(n-.48)*.98;
 float fracture=abs(quartzNoise(rock*vec3(.92,1.27,1.06)+3.6)-.47);
 ch+=(fracture-.17)*1.15+(quartzNoise(rock*3.77)-.5)*.27;
 vec3 oblique=vec3(dot(rock,vec3(.82,.38,.31)),dot(rock,vec3(-.31,.92,.28)),dot(rock,vec3(.12,-.36,.92)));
 float ledges=quartzNoise(oblique*vec3(.66,2.7,.81));
 ch+=(ledges-.48)*.50;

 float r=length(p.xz*vec2(.93,1.));
 float ht=-1.08+1.13*smoothstep(4.0,8.8,r)+.5*(nr-.47)+.37*(n-.49);
 float d=min(ch,(p.y-ht)*.9);
 if(length(p.xz)<3.6){
  // Fractured, planar host-rock blocks instead of a smoothly melted podium.
  vec3 v=p-vec3(.10,-.60,.02);v.xz=rot(.12)*v.xz;
  float island=max(abs(v.x)*.64+abs(v.z)*.55-1.35,abs(v.y)-.55);
  island=max(island,dot(v,normalize(vec3(.3,.9,.25)))-.52);
  island=max(island,dot(v,normalize(vec3(-.2,.85,-.45)))-.53);
  vec3 a=p-vec3(.97,-.45,.55);a.xz=rot(-.41)*a.xz;
  float crag=max(max(abs(a.x)-.79,abs(a.z)-.54),abs(a.y)-.38);
  crag=max(crag,dot(a,normalize(vec3(.3,.8,.4)))-.39);
  island=smin(island,crag,.07);
  a=p-vec3(-.96,-.46,-.10);a.xz=rot(.54)*a.xz;
  crag=max(max(abs(a.x)-.68,abs(a.z)-.44),abs(a.y)-.44);
  crag=max(crag,dot(a,normalize(vec3(-.2,.8,.5)))-.41);
  island=smin(island,crag,.06);
  island+=(quartzNoise(p*2.6)-.5)*.23+(quartzNoise(p*7.8)-.5)*.12+(quartzNoise(p*21.)-.5)*.022;
  d=min(d,island*.73);
 }
 if(p.y<2.6&&r>2.8){
  // Angular fallen blocks, uneven in height and clipped by different joint planes.
  vec2 cell=floor((p.xz+.32)/2.15), f=mod(p.xz+.32,2.15)-1.075;
  float a=hash(vec3(cell,2.)), b=hash(vec3(cell,7.));
  float ground=-1.08+1.13*smoothstep(4.0,8.8,r)+.5*(nr-.47)+.37*(n-.49);
  vec3 v=vec3(f.x-(a-.5)*.22,p.y-ground-.04,f.y-(b-.5)*.22);
  v.xz=rot(a*6.28)*v.xz;v.xy=rot((b-.5)*.55)*v.xy;
  float sz=.32+.67*a*a;
  vec3 extent=vec3(sz*.92,sz*(.38+.35*b),sz*.76);
  vec3 box=abs(v)-extent;
  float block=length(max(box,0.))+min(max(box.x,max(box.y,box.z)),0.)-.055;
  block=max(block,dot(v,normalize(vec3(.72,.62,.31)))-sz*.78);
  block=max(block,dot(v,normalize(vec3(-.51,.77,-.37)))-sz*.79);
  block=max(block,dot(v,normalize(vec3(.38,-.71,-.59)))-sz*.75);
  block+=(quartzNoise(p*3.5+cell.x)-.5)*.25+(quartzNoise(p*12.7)-.5)*.055;
  d=smin(d,block*.67,.10);
 }
 // The broad irregular ceiling opening is covered by the upper water sheet.
 float shaft=length((p.xz-vec2(-.5,-2.4))*vec2(.22,.17))-1.;
 shaft+=(quartzNoise(p*.92)-.5)*.22;
 d=max(d,-max(shaft,4.05-p.y));
 return d;
}
float traceRock(vec3 ro,vec3 rd,int budget,float end){
 float t=.018;
 for(int i=0;i<106;i++){if(i>=budget||t>end)break;float d=stone(ro+rd*t);
 if(d<.0027+.00052*t)return t;
 t+=clamp(d*.69,.006,1.10);}
 return end;
}
vec3 nRock(vec3 p){vec2 e=vec2(.013,0.);return normalize(vec3(stone(p+e.xyy)-stone(p-e.xyy),stone(p+e.yxy)-stone(p-e.yxy),stone(p+e.yyx)-stone(p-e.yyx)));}
float rockRelief(vec3 p){
 float grains=quartzNoise(p*18.)*.66+quartzNoise(p*47.+1.3)*.34;
 float facets=quartzNoise(p*6.8+2.9);
 return grains+facets*.55;
}
vec3 reflectBump(vec3 p,vec3 n){
 float e=.009,a=rockRelief(p);
 vec3 gradient=vec3(rockRelief(p+vec3(e,0,0))-a,rockRelief(p+vec3(0,e,0))-a,rockRelief(p+vec3(0,0,e))-a);
 gradient-=n*dot(gradient,n);
 return normalize(n-gradient*1.55);
}
// A height field: its gradient bends the incident rays and the same waves
// animate the visible water. The ray-map Jacobian estimates flux concentration.
vec3 waterField(vec2 p){
 vec2 k1=vec2(4.1,2.9), k2=vec2(-4.8,6.3), k3=vec2(10.7,-9.0);
 float a=dot(p,k1)-uTime*.68, b=dot(p,k2)+uTime*.83, c=dot(p,k3)-uTime*1.07;
 return uWater*vec3(.011*sin(a)+.007*sin(b)+.003*sin(c),
             .011*cos(a)*k1+.007*cos(b)*k2+.003*cos(c)*k3);
}
vec2 wave(vec2 p){return waterField(p).yz;}
mat2 waterHessian(vec2 p){
 vec2 a=vec2(4.1,2.9), b=vec2(-4.8,6.3), c=vec2(10.7,-9.0);
 return uWater*(-.011*sin(dot(p,a)-uTime*.68)*outerProduct(a,a)
        -.007*sin(dot(p,b)+uTime*.83)*outerProduct(b,b)
        -.003*sin(dot(p,c)-uTime*1.07)*outerProduct(c,c));
}
float caustic(vec3 p){
 // Paraxial water-to-air refraction under the flooded ceiling. Invert the
 // source-to-receiver map before measuring its Jacobian (finite source blur).
 float travel=clamp(TOP-p.y,.2,7.0)*.335;
 vec2 receiver=p.xz+sun.xz/sun.y*(TOP-p.y), s=receiver;
 for(int j=0;j<3;j++){
  if(j>uTier)break;
  vec2 error=s+travel*wave(s)-receiver;
  mat2 J=mat2(1.)+travel*waterHessian(s);
  float det=determinant(J);
  vec2 stepv=abs(det)>.16?inverse(J)*error:error*.45;
  s-=clamp(stepv,vec2(-.23),vec2(.23));
 }
 float jac=abs(determinant(mat2(1.)+travel*waterHessian(s)));
 return .4+uCaustics*(min(2.4,.40/max(.17,jac))-.4);
}
float beam(vec3 p){
 vec2 center=vec2(-1.1,-.65)+sun.xz/sun.y*(p.y-TOP);
 vec2 ripple=wave(p.xz+sun.xz/sun.y*(TOP-p.y));
 vec2 v=(p.xz-center+ripple*(TOP-p.y)*.55)*vec2(.86,1.);
 float width=1.45+.14*(TOP-p.y);
 return uLight*exp(-dot(v,v)/width);
}
vec3 warmTint(){
 vec3 daylight=mix(vec3(.90,.96,1.),vec3(1.,.77,.43),uWarmth);
 vec3 moonlight=vec3(.45,.69,1.04)+vec3(.14,.055,.015)*uWarmth;
 return mix(daylight,moonlight,uMoon);
}
vec3 mineralTint(vec3 daylight,float angle){
 float pink=uRose*(.18+.82*pow(.5+.5*sin(angle),3.));
 return mix(daylight,mix(vec3(.62,.85,1.17),vec3(2.65,.56,1.47),pink),uMoon);
}
float ceilingWindow(vec2 p){
 float r=length((p-vec2(-.5,-2.4))*vec2(.22,.17));
 r+=(quartzNoise(vec3(p*.85,4.7))-.5)*.38+(quartzNoise(vec3(p*2.2,1.7))-.5)*.13;
 return 1.-smoothstep(.63,1.08,r);
}
vec3 ceilingRadiance(vec3 direction,vec3 at){
 vec3 d=normalize(direction);
 if(d.y<=.015)return vec3(0.);
 float t=(TOP-at.y)/d.y;if(t<0.)return vec3(0.);
 vec2 point=at.xz+d.xz*t;
 vec2 slope=wave(point*.78)*1.5;
 vec3 N=normalize(vec3(slope.x,-1.,slope.y));
 vec3 transmitted=refract(d,N,1./1.333);
 float direct=pow(max(0.,dot(transmitted,sun)),13.);
 float fold=.5+.5*sin(point.x*3.1+point.y*1.7+uTime*.40+waterField(point).x*36.);
 float lace=pow(smoothstep(.41,.76,quartzNoise(vec3(point*2.7+fold,uTime*.13))),4.);
 float aperture=ceilingWindow(point);
 vec3 color=vec3(.035,.052,.055)+warmTint()*(.045+direct*3.2+lace*.36)*uLight;
 return color*aperture;
}
vec3 overheadLight(vec3 direction,vec3 at){return ceilingRadiance(direction,at);}
vec3 rockColor(vec3 p,vec3 n,vec3 rd){
 n=reflectBump(p,n);
 float grain=quartzNoise(p*29.)*.64+quartzNoise(p*73.)*.36;
 float mineralPatch=fBm(p*1.35+vec3(4.1,1.8,-2.4));
 float mineral=quartzNoise(p*3.7+mineralPatch*2.8);
 float damp=1.-smoothstep(.10,2.0,p.y-POOL);
 float wet=.18+.66*damp*(.5+.5*mineral);
 vec3 slate=mix(vec3(.017,.022,.023),vec3(.10,.105,.097),smoothstep(.20,.80,mineralPatch));
 vec3 ochre=mix(vec3(.037,.028,.018),vec3(.16,.123,.080),smoothstep(.18,.79,mineral));
 float iron=smoothstep(.38,.72,quartzNoise(p*.71+7.8));
 vec3 albedo=mix(slate,ochre,iron*.72);
 albedo=mix(albedo,albedo*vec3(.55,.57,.91)+vec3(.0015,.001,.003),uMoon);
 albedo*=.62+.70*grain;
 float crack=1.-smoothstep(.011,.065,abs(quartzNoise(p*4.3+vec3(p.y*.31,0.,0.))-.49));
 albedo*=1.-crack*.12;
 float vein=(1.-smoothstep(.009,.032,abs(quartzNoise(p*2.8+13.4)-.55)))*smoothstep(.47,.71,mineral);
 albedo+=vec3(.014,.014,.012)*vein;
 albedo*=(1.-wet*.23)*mix(1.,.68,smoothstep(1.,3.4,p.y));
 float L=max(0.,dot(sun,n)), facing=max(0.,dot(n,-rd));
 float fres=.025+.66*pow(1.-facing,5.);
 float sheen=pow(max(0.,dot(n,normalize(sun-rd))),mix(42.,170.,wet));
 float broad=pow(max(0.,dot(n,normalize(vec3(-.45,.72,-.33)-rd))),22.);
 float B=beam(p), diffuse=max(0.,dot(n,normalize(vec3(-.69,.47,.55))));
 float ao=clamp(.41+stone(p+n*.16)*1.6+stone(p+n*.50)*.48,.24,1.);
 vec3 light=warmTint()*B*(.52+1.75*L);
 vec3 base=albedo*(vec3(.24,.30,.32)+light+diffuse*.21)*ao;
 float caust=B>.025?caustic(p):.40;
 base+=warmTint()*B*L*max(0.,caust-.42)*.073*ao;
 base+=warmTint()*B*sheen*wet*.28*(.28+.72*grain);
 base+=warmTint()*B*L*wet*pow(smoothstep(.55,.88,grain),8.)*.11;
 base+=vec3(.15,.23,.24)*broad*wet*(.018+fres*.10);
 base+=vec3(.012,.041,.043)*fres*wet*(.4+.6*diffuse);
 return base;
}

__CRYSTAL_GLSL__

bool nearestQuartz(vec3 o,vec3 d,float range,out int who,out float start,out float exitT,out vec3 n,out vec3 nx){
 who=-1;start=range;exitT=range;n=vec3(0.);nx=vec3(0.);
 for(int i=0;i<NC;i++){
  if(i>=12+int(floor(uCrystalDetail*34.+.5)))break;
  if(i==12&&!quartzSlab(o,d,vec3(.08,.15,.27),vec3(2.35,.96,1.52)))break;
  float a,b;vec3 na,nb;
  if(quartz(i,o,d,a,b,na,nb)){
   float x=(a>.004?a:b);
   if(x>.004&&x<start){start=x;exitT=b;n=(a>.004?na:nb);nx=nb;who=i;}
  }
 }
 return who>=0;
}
vec3 farLight(vec3 d){
 float top=pow(max(0.,d.y),4.);
 float disc=pow(max(0.,dot(d,sun)),32.);
 vec3 daylight=mix(vec3(.005,.017,.023),vec3(.36,.30,.19),top)+vec3(2.2,1.75,.95)*disc;
 vec3 moonlight=mix(vec3(.007,.008,.022),vec3(.19,.27,.44),top)+vec3(1.02,1.47,2.35)*disc;
 return mix(daylight,moonlight,uMoon);
}
vec3 env(vec3 o,vec3 d,int budget){
 float td=traceRock(o,d,budget,19.);
 float wt=(POOL-o.y)/d.y;
 if(d.y<-.0001&&wt>.005&&wt<td){
  vec3 w=o+d*wt;float c=caustic(w-vec3(0.,.65,0.));
  vec3 bottom=w+vec3(d.x,-.55,d.z)*.65;
  vec3 floorColor=rockColor(bottom,vec3(0.,1.,0.),d);
  float fleck=quartzNoise(vec3(w.xz*27.,uTime*.25));
  return mix(vec3(.003,.025,.030),vec3(.004,.012,.030),uMoon)+floorColor*mix(vec3(.12,.40,.37),vec3(.16,.28,.54),uMoon)+mix(vec3(.009,.035,.030),vec3(.012,.022,.045),uMoon)*max(0.,c-.35)*(.25+.75*beam(w))*(.65+.35*fleck);
 }
 if(td>18.98)return farLight(d);
 vec3 p=o+d*td;
 return rockColor(p,nRock(p),d)*exp(-td*.018);
}
// The transmitted ray sees the same flooded ceiling, rock and shafts behind a
// crystal. Sampling the air beyond the exit facet preserves the depth of that view.
vec3 quartzSurroundings(vec3 o,vec3 d,int budget){
    float end=traceRock(o,d,budget,19.);
    float waterT=(POOL-o.y)/(abs(d.y)>.0001?d.y:.0001);
    float roofT=(TOP-o.y)/max(.0001,d.y);
    vec3 radiance;
    if(d.y>.02&&roofT>0.&&roofT<end&&ceilingWindow((o+d*roofT).xz)>.035){
        radiance=overheadLight(d,o);
        end=roofT;
    }else if(d.y<-.0001&&waterT>.001&&waterT<end){
        end=waterT;
        vec3 w=o+d*end;
        vec2 slope=wave(w.xz);
        vec3 mirrored=reflect(d,normalize(vec3(-slope.x*.48,1.,-slope.y*.48)));
        float crest=caustic(w-vec3(0.,.61,0.));
        float angle=pow(1.-clamp(-d.y,0.,1.),4.);
        radiance=mix(vec3(.003,.025,.027),vec3(.005,.012,.030),uMoon)+mix(vec3(.004,.024,.021),vec3(.012,.018,.039),uMoon)*max(0.,crest-.36);
        radiance+=overheadLight(mirrored,w)*(.018+.37*angle);
    }else if(end<18.99){
        vec3 hit=o+d*end;
        radiance=rockColor(hit,nRock(hit),d)*exp(-end*.018);
        // Wet stone seen from within the directly lit cluster catches refracted skylight.
        radiance*=1.+.49*beam(o);
    }else{
        // An exhausted rock march outside the ceiling window sees cave ambient.
        radiance=vec3(.010,.016,.018)*(1.+.29*max(0.,d.y));
    }
    // Midpoint samples on the far side of the crystal. The main camera's mist
    // integral stops at the first facet, so these intervals do not overlap it.
    float lengthAir=min(end,12.),shaft=0.;
    for(int k=0;k<3;k++){
        vec3 point=o+d*((float(k)+.5)*lengthAir/3.);
        shaft+=beam(point)*smoothstep(-.15,2.8,point.y);
    }
    return radiance+warmTint()*shaft*lengthAir*.025*uMist;
}

vec3 glassColor(int ix,vec3 p,vec3 rd,vec3 n,bool detailed){
    mat3 basis=quartzBasis(ix);
    vec3 local=(p-C[ix].xyz)*basis;
    vec2 size=quartzSpan(ix);
    float seed=float(ix)*2.751;
    float clarity=clamp(uClarity,0.,1.);
    float ior=clamp(uIOR,1.05,1.85);
    float f0=(ior-1.)/(ior+1.);f0*=f0;
    vec3 faceN=dot(n,rd)<0.?n:-n;
    float entryF=f0+(1.-f0)*pow(1.-clamp(dot(-rd,faceN),0.,1.),5.);
    vec3 entry=refract(rd,faceN,1./ior);
    vec3 dir=entry,origin=p+entry*.002,exitPoint=p,outDir=rd;
    vec3 internalReturn=vec3(0.);
    float path=0.,firstLength=0.,transmissionAtExit=1.;
    bool escaped=false;
    for(int bounce=0;bounce<4;bounce++){
        float a,b;vec3 inN,outN;
        if(!quartz(ix,origin,dir,a,b,inN,outN))break;
        vec3 at=origin+dir*b;
        if(bounce==0)firstLength=b;
        path+=b;
        vec3 transmitted=refract(dir,-outN,ior);
        vec3 reflected=reflect(dir,outN);
        if(dot(transmitted,transmitted)>.01){
            float c=dot(dir,outN);
            float exitF=f0+(1.-f0)*pow(1.-clamp(c,0.,1.),5.);
            // Follow the weak internally reflected branch to its own exit facet.
            // Only a view of the actual aperture can produce this warm rear reflection.
            if(detailed&&ix<8){
                float s,t;vec3 na,nb;
                if(quartz(ix,at+reflected*.002,reflected,s,t,na,nb)){
                    vec3 returned=refract(reflected,-nb,ior);
                    if(dot(returned,returned)>.01){
                        vec3 rear=at+reflected*(t+.002);
                        vec3 source=overheadLight(returned,rear);
                        vec3 amber=mineralTint(mix(vec3(1.),vec3(1.18,.74,.29),uWarmth),seed+dot(returned,sun)*8.);
                        internalReturn+=source*amber*exitF*1.75;
                    }
                }
            }
            // A shallow transmission lobe from etched patches on the exit facet.
            // It borrows the local water-aperture radiance, retaining detail underneath.
            vec3 outerLocal=(at-C[ix].xyz)*basis;
            float etch=quartzNoise(outerLocal*vec3(5.3,2.7,4.3)+seed);
            vec3 lifted=normalize(transmitted+sun*(.67+.18*etch));
            float sunFacing=clamp(.25+dot(outN,sun),0.,1.);
            float spread=(.023+.043*etch)*sunFacing*uRoughness*sqrt(1.-clarity);
            vec3 softSky=overheadLight(lifted,at);
            internalReturn+=softSky*mineralTint(mix(vec3(1.),vec3(1.10,.91,.63),uWarmth),seed+dot(outN,rd)*7.)*spread;
            // A thin spectral contribution from the aperture, confined to the
            // refracted lobe. This is a restrained artistic dispersion approximation.
            if(detailed&&uDispersion>.001){
                vec3 tangent=normalize(cross(outN,vec3(.23,.91,.34)));
                float shift=.006*uDispersion*(.25+.75*pow(1.-abs(dot(dir,outN)),2.));
                vec3 red=overheadLight(normalize(lifted+tangent*shift),at);
                vec3 blue=overheadLight(normalize(lifted-tangent*shift),at);
                internalReturn+=vec3(red.r,softSky.g,blue.b)*mineralTint(vec3(1.),seed+dot(rd,outN)*12.)*uDispersion*.045;
            }
            transmissionAtExit=1.-exitF;
            outDir=transmitted;exitPoint=at+outDir*.009;escaped=true;
            break;
        }
        dir=reflected;origin=at+dir*.002;
    }

    vec3 transmittedColor;
    if(escaped){
        float budgetScale=detailed&&uTier>0?1.:.65;
        transmittedColor=quartzSurroundings(exitPoint,outDir,int(57.*budgetScale));
        if(detailed&&uTier>0&&ix<8){
            int other;float nearT,farT;vec3 nearN,farN;
            if(nearestQuartz(exitPoint,outDir,2.15,other,nearT,farT,nearN,farN)&&
               other!=ix&&dot(outDir,nearN)<-.02&&traceRock(exitPoint,outDir,12,nearT)>=nearT){
                vec3 at=exitPoint+outDir*nearT,v=refract(outDir,nearN,1./ior);
                float a,b;vec3 na,nb;
                if(quartz(other,at+v*.003,v,a,b,na,nb)){
                    vec3 next=refract(v,-nb,ior);
                    if(dot(next,next)>.01){
                        vec3 behind=quartzSurroundings(at+v*(b+.003)+next*.008,next,30);
                        transmittedColor=mix(transmittedColor,behind,.89);
                    }
                }
            }
        }
    }else{
        transmittedColor=.46*farLight(dir);
    }
    vec3 extinction=mix(mix(vec3(.22,.16,.11),vec3(.030,.020,.016),clarity),mix(vec3(.16,.14,.11),vec3(.025,.023,.017),clarity),uMoon);
    vec3 color=(transmittedColor*transmissionAtExit+internalReturn)*exp(-path*extinction);

    // Torn, buried lamellae. Each catches the water aperture at its own
    // specular angle. Their normal, coverage and depth stay fixed in crystal space.
    vec3 rayL=entry*basis;
    float invR=1./max(.047,size.x);
    for(int j=0;j<3;j++){
        float jf=float(j);
        float phase=seed*.79+jf*2.07+.37;
        vec3 sheetN=normalize(vec3(cos(phase)*(.52+.21*jf),1.22,sin(phase)*.78));
        if(j==2)sheetN=normalize(vec3(.09+.41*sin(seed),.92,.91*cos(seed*.6)));
        vec3 center=vec3(0.,size.y*(.19+.233*jf+.08*sin(phase)),0.);
        float den=dot(rayL,sheetN);
        if(abs(den)<.042)continue;
        float t=dot(center-local,sheetN)/den;
        vec3 hit=local+rayL*t;
        t+=size.x*.12*(quartzNoise(hit*(2.1+.5*invR)+seed)-.5)/den;
        if(t<=.003||t>=firstLength)continue;
        hit=local+rayL*t;
        vec3 pattern=hit*(invR*1.23+2.)+seed+jf*4.73;
        float coarse=quartzNoise(pattern);
        float fine=quartzNoise(pattern*3.6+coarse*1.53);
        float field=.70*coarse+.30*fine;
        float island=smoothstep(.39,.76,field);
        float sheetEnds=smoothstep(.0,size.x*.32,min(t,firstLength-t));
        float edge=(1.-smoothstep(.009,.036,abs(field-.54)))*smoothstep(.41,.73,fine);
        vec3 at=p+entry*t;
        vec3 reflected=reflect(entry,normalize(basis*(sheetN+vec3(fine-.5,0.,coarse-.5)*.24)));
        vec3 hint=overheadLight(reflected,at);
        vec3 amber=mineralTint(mix(vec3(.98),vec3(1.26,.81,.39),uWarmth),phase+dot(reflected,sun)*11.);
        float coverage=(island*(j==2?.045:.063)+edge*.092)*(.45+.7*(1.-clarity))*sheetEnds;
        color=mix(color,color*.50+hint*amber,coverage);
        color+=mineralTint(vec3(.065,.059,.046),phase)*edge*beam(at)*(.27+.48*(1.-clarity))*mix(1.,.065,uMoon);
    }
    // Scattering is confined to dense mineral pockets at the rock attachment.
    // A clear region transmits its full, spatially varying background radiance.
    vec3 mid=local+rayL*firstLength*.55;
    float root=1.-smoothstep(.04,.43,mid.y/size.y);
    vec3 grain=mid*(invR+3.3)+vec3(1.3,seed,seed*.6);
    float density=smoothstep(.43,.73,.7*quartzNoise(grain)+.3*quartzNoise(grain*4.26));
    float cloud=root*density*(1.-clarity)*(1.-exp(-firstLength*2.7));
    color=mix(color,mix(vec3(.37,.32,.24),vec3(.24,.27,.39),uMoon)*(.16+.76*beam(p)),cloud*.87);

    vec3 reflected=reflect(rd,faceN);
    vec3 outer=detailed?quartzSurroundings(p+faceN*.008,reflected,uTier>0?29:21):farLight(reflected);
    vec3 sky=overheadLight(reflected,p);
    outer+=sky*mineralTint(mix(vec3(1.60),vec3(2.03,1.74,1.33),uWarmth),seed+dot(reflected,sun)*9.);
    color=mix(color,outer,entryF);
    float glint=pow(max(0.,dot(reflected,sun)),mix(151.,86.,uRoughness));
    color+=warmTint()*glint*beam(p)*(.43+.58*ior);
    if(detailed){
        float edge=quartzEdge(ix,p);
        float width=clamp(size.x*.012,.0007,.0045);
        float broken=smoothstep(.31,.77,quartzNoise(local*37.+seed));
        color+=warmTint()*broken*(1.-smoothstep(width*.12,width,edge))*(.013+.067*beam(p));
    }
    return color;
}

vec3 air(vec3 ro,vec3 rd,float end){
 float sum=0.;float dist=min(end,14.);
 for(int i=0;i<10;i++){
  vec3 p=ro+rd*((float(i)+.56)/10.*dist);
  sum+=beam(p)*(.62+.38*quartzNoise(p*.92-uTime*.07))*smoothstep(-.1,3.7,p.y);
 }
 return warmTint()*sum*dist*.007*uMist*mix(1.,.64,uMoon);
}
__FIREFLY_GLSL__

void main(){
 if(uProbe==1){
  int id=clamp(int(gl_FragCoord.x),0,63);
  if(id>=fireflyCount()||fireflyAlpha(id)<=.001){outColor=vec4(0.);return;}
  vec3 toFly=fireflyPosition(id,uTime)-uCam;
  float distanceToFly=length(toFly);
  vec3 ray=toFly/max(.001,distanceToFly);
  float rock=traceRock(uCam,ray,uTier>0?89:68,distanceToFly);
  int who;float start,exitT;vec3 normal,exitNormal;
  bool quartzHit=nearestQuartz(uCam,ray,rock,who,start,exitT,normal,exitNormal);
  float surface=quartzHit?start:rock;
  bool visible=distanceToFly>.1&&surface>=distanceToFly-.025&&uFireflies>.001;
  outColor=vec4(visible?1.:0.,fireflyPulse(id,uTime),0.,1.);
  return;
 }

 vec2 samplePixel=uProbe==2?uPickUV*uRes:gl_FragCoord.xy;
 vec2 uv=(samplePixel-uRes*.5)/uRes.y;
 vec3 ro=uCam, aim=vec3(.15,1.65,0.);
 vec3 front=normalize(aim-ro), right=normalize(cross(front,vec3(0,1,0))), up=cross(right,front);
 float focal=1.58/max(1.,1.11*uRes.y/uRes.x);
 vec3 rd=normalize(front*focal+uv.x*right+uv.y*up);
 float tr=traceRock(ro,rd,uTier>0?89:68,23.);
 float tq, endq;vec3 nq, nout;int iq;
 bool crystalHit=nearestQuartz(ro,rd,tr,iq,tq,endq,nq,nout);
 if(uProbe==2){
  // The pick ray uses exactly the same view and rock occlusion as the scene.
  outColor=vec4(crystalHit?float(iq+1)/255.:0.,0.,0.,1.);
  return;
 }
 float materialMask=crystalHit?1.:0.;
 float surface=crystalHit?tq:tr;
 bool onWater=false;
 vec3 p=ro+rd*surface;
 vec3 col=crystalHit?glassColor(iq,p,rd,nq,true):tr<22.99?rockColor(p,nRock(p),rd):farLight(rd);
 // View the animated water sheet itself, not just a painted shaft of fog.
 if(rd.y>.015){
  float topT=(TOP-ro.y)/rd.y;
  for(int j=0;j<2;j++){
   vec2 wp=(ro+rd*topT).xz;
   topT=(TOP+waterField(wp*.78).x*1.5-ro.y)/rd.y;
  }
  vec3 roof=ro+rd*topT;
  float mask=ceilingWindow(roof.xz);
  if(topT>0.&&topT<surface&&mask>.02){
   vec2 slope=wave(roof.xz*.78)*1.5;
   vec3 N=normalize(vec3(slope.x,-1.,slope.y));
   float fres=.0204+.9796*pow(1.-max(0.,dot(-rd,N)),5.);
   vec3 transmitted=ceilingRadiance(rd,ro);
   float billow=quartzNoise(vec3(roof.xz*1.1+wave(roof.xz)*2.,uTime*.095));
   float fine=quartzNoise(vec3(roof.xz*4.9+billow*3.,uTime*.15));
   float ribbons=pow(smoothstep(.45,.75,.65*billow+.35*fine),3.);
   vec3 roofReflection=mix(vec3(.008,.021,.026),vec3(.055,.078,.077),billow);
   vec3 watery=roofReflection+transmitted*(.06+.20*ribbons)*(1.-fres*.35);
   watery+=warmTint()*ribbons*.42*uLight;
   col=mix(col,watery,mask);
   materialMask=0.;
   surface=topT;
  }
 }
 float wt=(POOL-ro.y)/rd.y;
 if(rd.y<-.0001&&wt>.0&&wt<surface){
  onWater=true;
  vec3 w=ro+rd*wt;
  vec2 f=wave(w.xz);
  float rp=quartzNoise(vec3(w.xz*21.,uTime*.61))-.5;
  vec3 N=normalize(vec3(-f.x*.46+rp*.008,1.,-f.y*.46-rp*.008));
  vec3 rr=reflect(rd,N);vec3 base=w+vec3(0.,.021,0.);
  float rt=traceRock(base,rr,uTier>0?43:23,17.),a,b;vec3 rn,nn;int ri;
  bool rglass=nearestQuartz(base,rr,rt,ri,a,b,rn,nn);
  materialMask=rglass?.25:0.;
  vec3 mir=rglass?glassColor(ri,base+rr*a,rr,rn,false):rt<16.99?rockColor(base+rr*rt,nRock(base+rr*rt),rr):farLight(rr)*.38;
  vec3 btm=vec3(w.x,POOL-.51,w.z);
  float cl=caustic(btm), shiny=pow(max(0.,dot(rr,sun)),62.);
  float fre=.0204+.9796*pow(1.-clamp(dot(-rd,N),0.,1.),5.);
  vec3 water=mix(vec3(.003,.027,.031),vec3(.004,.011,.030),uMoon)+rockColor(btm,vec3(0,1,0),rd)*mix(vec3(.23,.66,.61),vec3(.21,.34,.63),uMoon);
  water+=mix(vec3(.015,.071,.058),vec3(.019,.037,.081),uMoon)*max(0.,cl-.32)*(.25+.75*beam(btm));
  float spark=pow(smoothstep(.56,.97,quartzNoise(vec3(w.xz*39.,uTime*.93))),3.)*pow(max(0.,dot(rr,normalize(vec3(.30,.66,-.38)))),5.);
  water+=vec3(.20,.30,.27)*spark*.30;
  col=mix(water,mir,fre)+mix(vec3(.78,.64,.35),vec3(.48,.67,1.02),uMoon)*shiny*beam(w)*.57;
  surface=wt;
 }
 col*=exp(-surface*.016);
 col+=air(ro,rd,surface);
 // Slow world-space fireflies. Rocks and crystals occlude the luminous points.
 for(int i=0;i<64;i++){
  if(i>=fireflyCount())break;
  float alpha=fireflyAlpha(i);
  if(alpha<=.001)continue;
  float id=float(i), seed=fireflySeed(i);
  vec3 pos=fireflyPosition(i,uTime);
  float at=dot(pos-ro,rd);
  vec3 delta=ro+rd*at-pos;
  float r2=dot(delta,delta),size=fireflySize(i);
  float pulse=fireflyPulse(i,uTime)*alpha;
  vec3 hue=mix(vec3(1.,.72,.23),vec3(.72,1.,.51),seed*.58);
  hue=mix(hue,mix(vec3(.44,.83,1.24),vec3(1.08,.59,1.04),uRose*smoothstep(.32,.96,seed)),uMoon);
  if(at>.1&&at<surface){
   float core=exp(-r2/(size*size));
   float halo=exp(-r2/(size*size*25.));
   col+=hue*(core*3.6+halo*.10)*pulse*uFireflies;
   float bloom=exp(-r2/(size*size*80.));
   col+=hue*bloom*uDiffusion*.055*pulse*uFireflies;
   materialMask=max(materialMask,core*.72*clamp(pulse*uFireflies,0.,1.));
   if(uDust>.001&&fireflyGeneration(i)<1.5&&r2<size*size*175.){
    // Tiny drifting satellites carry a small fraction of the parent glow.
    // Their seeds stay in world space and never become extra tracked targets.
    for(int j=0;j<4;j++){
     float jf=float(j),phase=id*2.71+jf*1.73+uTime*(.29+.07*jf);
     vec3 mote=pos+vec3(sin(phase),cos(phase*.87+id),sin(phase*.63+jf))*(.048+.021*jf);
     float mt=dot(mote-ro,rd),mr=length(ro+rd*mt-mote);
     float pin=exp(-mr*mr/(.002+.0005*jf)/(.002+.0005*jf));
     if(mt>.1&&mt<surface)col+=hue*pin*uDust*.85*pulse*uFireflies;
    }
    float powder=pow(quartzNoise((ro+rd*at)*175.+vec3(id,uTime*.38,seed)),7.);
    col+=hue*bloom*powder*uDust*.32*pulse*uFireflies;
   }
  }
  if(onWater){
   pos.y=2.*POOL-pos.y;
   at=dot(pos-ro,rd);delta=ro+rd*at-pos;
   delta.x+=wave(pos.xz).x*.35;
   float reflection=exp(-dot(delta,delta)/(.055*.055));
   if(at>surface)col+=hue*reflection*.12*pulse*uFireflies;
  }
 }
 col*=1.-.29*smoothstep(.13,.78,length(uv*vec2(1.02,1.26)));
 col=1.-exp(-max(col,vec3(0.))*uExposure);
 col=pow(col,vec3(.465));
 float gr=hash(vec3(gl_FragCoord.xy,3.8))-.5;
 outColor=vec4(col+gr*.007,uPost==1?materialMask:1.);
}
