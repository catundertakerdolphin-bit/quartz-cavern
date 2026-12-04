// Root and prism inradius, followed by the world axis and length of each specimen.
const int NC = 46;
const vec4 C[NC] = vec4[NC](
    vec4(-0.2500, -0.0300, -0.2000, 0.4010),
    vec4(0.5400, 0.0150, 0.0800, 0.3990),
    vec4(0.2500, -0.0350, -0.6300, 0.3120),
    vec4(-0.8300, -0.2000, 0.4200, 0.2010),
    vec4(-0.3100, -0.0600, 0.7000, 0.1680),
    vec4(0.8000, -0.1800, 0.5700, 0.1320),
    vec4(1.2300, -0.2700, -0.1400, 0.1370),
    vec4(-1.3200, -0.3200, 0.3500, 0.1160),
    vec4(-4.0700, -0.6200, -2.1200, 0.1870),
    vec4(3.8300, -0.6500, -1.9200, 0.1290),
    vec4(4.7900, -0.5500, 1.9800, 0.0930),
    vec4(-4.4500, -0.7500, 0.9800, 0.0840),
    vec4(-0.2984, -0.0317, 0.5629, 0.0985),
    vec4(-0.0180, -0.0852, 0.8263, 0.1566),
    vec4(1.2134, -0.2069, 0.7247, 0.1362),
    vec4(-1.3734, -0.3299, 0.4096, 0.0815),
    vec4(1.2978, -0.2924, 0.3465, 0.0670),
    vec4(-0.0530, 0.0131, -0.1648, 0.1144),
    vec4(-1.1484, -0.1570, -0.1914, 0.1624),
    vec4(-0.4941, 0.0498, 0.7701, 0.0967),
    vec4(0.2628, -0.0413, 0.8122, 0.1143),
    vec4(0.9538, -0.0822, 0.5729, 0.0616),
    vec4(-1.3522, -0.2445, 0.3716, 0.0731),
    vec4(1.4521, -0.3573, 0.2693, 0.0732),
    vec4(0.1197, -0.0868, -0.3724, 0.1433),
    vec4(-1.1664, -0.0611, -0.1522, 0.0684),
    vec4(-0.4757, -0.0009, 0.5121, 0.0340),
    vec4(0.3695, -0.1314, 0.7889, 0.0570),
    vec4(0.8972, -0.1343, 0.6266, 0.0415),
    vec4(-1.5576, -0.2867, 0.2125, 0.0695),
    vec4(1.3427, -0.3321, 0.2595, 0.1260),
    vec4(-0.0869, -0.0592, -0.2021, 0.0680),
    vec4(-0.7932, -0.1900, -0.1703, 0.0664),
    vec4(-0.6883, -0.0593, 0.8125, 0.1004),
    vec4(0.3695, -0.0285, 0.8585, 0.0371),
    vec4(1.2761, -0.2151, 0.7810, 0.0598),
    vec4(-1.5451, -0.2204, 0.3391, 0.1084),
    vec4(1.5183, -0.2758, 0.1404, 0.1169),
    vec4(-0.1176, -0.0072, -0.3661, 0.0670),
    vec4(-0.8889, -0.1315, -0.0879, 0.0513),
    vec4(-0.5833, 0.0351, 0.7580, 0.0819),
    vec4(0.1228, 0.0135, 0.8197, 0.1005),
    vec4(1.2348, -0.0830, 0.6189, 0.1392),
    vec4(-1.4489, -0.2035, 0.4178, 0.0573),
    vec4(1.4541, -0.2480, 0.1538, 0.0984),
    vec4(-0.0888, -0.0744, -0.4010, 0.0980)
);
const vec4 AX[NC] = vec4[NC](
    vec4(-0.0450, 1.0000, 0.0100, 2.9900),
    vec4(0.8300, 0.9800, -0.0800, 2.6200),
    vec4(0.0850, 1.0000, -0.2300, 2.4900),
    vec4(-0.5400, 1.0000, 0.1700, 1.2900),
    vec4(-0.1800, 1.0000, 0.2900, 0.9300),
    vec4(0.1050, 1.0000, 0.3300, 0.7100),
    vec4(0.5500, 1.0000, -0.0400, 0.8500),
    vec4(-0.6800, 1.0000, 0.1800, 0.7400),
    vec4(-0.2600, 1.0000, 0.1400, 1.1600),
    vec4(0.1400, 1.0000, -0.4600, 0.7500),
    vec4(0.2900, 1.0000, 0.1200, 0.5900),
    vec4(-0.1800, 1.0000, 0.2900, 0.5300),
    vec4(-0.8152, 1.0000, 0.4805, 0.4852),
    vec4(0.2174, 1.0000, 0.3834, 0.6808),
    vec4(0.5859, 1.0000, 0.1392, 0.6758),
    vec4(-0.5681, 1.0000, -0.3229, 0.7244),
    vec4(0.3169, 1.0000, 0.2461, 0.3602),
    vec4(-0.4046, 1.0000, -0.7462, 0.6778),
    vec4(-0.3356, 1.0000, -0.2311, 0.7942),
    vec4(-0.6048, 1.0000, 0.2276, 0.6311),
    vec4(-0.0403, 1.0000, 0.8810, 0.6086),
    vec4(0.0991, 1.0000, 0.1382, 0.2549),
    vec4(-0.3385, 1.0000, 0.2404, 0.4841),
    vec4(0.1657, 1.0000, -0.0647, 0.4292),
    vec4(0.6290, 1.0000, -0.6333, 0.6469),
    vec4(-0.4701, 1.0000, 0.0269, 0.3551),
    vec4(-0.5841, 1.0000, 0.2804, 0.2710),
    vec4(0.5290, 1.0000, 0.5048, 0.5028),
    vec4(0.1550, 1.0000, 0.1071, 0.3034),
    vec4(-0.6709, 1.0000, 0.2247, 0.2986),
    vec4(0.5603, 1.0000, 0.2077, 0.5383),
    vec4(0.2393, 1.0000, -0.5641, 0.2673),
    vec4(-1.0272, 1.0000, 0.0055, 0.3380),
    vec4(-0.0147, 1.0000, 0.2995, 0.5504),
    vec4(0.2700, 1.0000, 0.8845, 0.3207),
    vec4(0.1509, 1.0000, -0.0055, 0.4191),
    vec4(-0.1428, 1.0000, 0.1428, 0.6176),
    vec4(0.2182, 1.0000, 0.0480, 0.4918),
    vec4(-0.4226, 1.0000, -0.7059, 0.4412),
    vec4(-0.5305, 1.0000, -0.4786, 0.3384),
    vec4(-0.3494, 1.0000, 0.5159, 0.5087),
    vec4(0.0840, 1.0000, 0.4994, 0.5835),
    vec4(0.6401, 1.0000, 0.1329, 0.6352),
    vec4(-0.7871, 1.0000, 0.0080, 0.4134),
    vec4(0.7173, 1.0000, -0.5495, 0.6149),
    vec4(-0.0390, 1.0000, -0.2257, 0.5455)
);

// The six major sides keep their crystallographic directions. Unequal face development,
// a small taper and displaced r/z terminations give each specimen a distinct profile.
const vec2 Q_HEX[6] = vec2[6](
    vec2(1.,0.), vec2(.5,.8660254), vec2(-.5,.8660254),
    vec2(-1.,0.), vec2(-.5,-.8660254), vec2(.5,-.8660254)
);
const vec4 Q_VARIATIONS[11] = vec4[11](
    vec4(-.105,.016,-.083,.18), vec4(.072,-.019,.114,-.23),
    vec4(.108,-.011,.173,.08), vec4(-.083,.012,-.138,-.16),
    vec4(.044,.021,.098,.17), vec4(.094,-.009,-.126,.24),
    vec4(-.117,-.012,.191,-.17), vec4(.078,.010,-.063,-.14),
    vec4(-.063,.024,-.172,.12), vec4(.032,.008,.119,.22),
    vec4(-.087,-.023,.081,-.09)
);

vec2 quartzSpan(int ix){return vec2(C[ix].w, AX[ix].w);}

mat3 quartzBasis(int ix){
    vec3 y=normalize(AX[ix].xyz);
    vec3 x=normalize(cross(y,vec3(0.,0.,1.))), z=cross(x,y);
    float angle=.21+float(ix)*1.37;
    float s=sin(angle), c=cos(angle);
    return mat3(c*x+s*z,y,c*z-s*x);
}

// Side equations use a dimensionless horizontal normal. Normalize only the two
// planes that actually win the intersection, not all of the candidate planes.
vec4 quartzSide(int ix,int facet,float radius){
    vec4 v=Q_VARIATIONS[(ix*7+facet*3)%11];
    vec2 w=Q_HEX[facet];
    float amount=.24+.76*uRoughness;
    w+=vec2(-w.y,w.x)*v.y*amount;
    return vec4(w.x,v.y*.71*amount,w.y,radius*(1.+v.x*amount));
}

vec4 quartzCrown(int ix,int facet,float radius,float height){
    vec4 v=Q_VARIATIONS[(ix*5+facet*7)%11];
    vec2 w=Q_HEX[facet];
    float amount=.24+.76*uRoughness;
    w+=vec2(-w.y,w.x)*v.w*.27*amount;
    float slope=(facet%2==0?1.26:1.03)*(1.+v.w*.75*amount);
    float tip=(facet%2==0?-.016:.16)+v.z*1.45*amount;
    return vec4(w.x*slope,1.,w.y*slope,height+radius*tip);
}

// A second narrow plane truncates one prism edge; a differently inclined plane
// breaks a small corner on one crown. Both are part of the solid for refracted rays.
vec4 quartzBevel(int ix,float radius){
    int j=(ix*5+1)%6;
    vec2 bisector=normalize(Q_HEX[j]+Q_HEX[(j+1)%6]);
    return vec4(bisector.x,-.003,bisector.y,radius*(1.14-.095*uRoughness));
}
vec4 quartzChip(int ix,float radius,float height){
    // A naturally fractured, steeper face at the crown of the leaning specimen.
    if(ix==1)return vec4(2.52,1.,2.72,height+radius*(1.43-.24*uRoughness));
    int j=(ix*5+3)%6;
    vec2 bisector=normalize(Q_HEX[j]+Q_HEX[(j+1)%6]);
    return vec4(bisector.x*.81,1.,bisector.y*.81,height-radius*(.025+.18*uRoughness));
}

bool quartzPlane(vec3 o,vec3 d,vec4 plane,inout float ta,inout float tb,inout vec3 na,inout vec3 nb){
    float gap=plane.w-dot(plane.xyz,o), travel=dot(plane.xyz,d);
    if(abs(travel)<.000001)return gap>=0.;
    float t=gap/travel;
    if(travel<0.){
        if(t>ta){ta=t;na=plane.xyz;}
    }else if(t<tb){tb=t;nb=plane.xyz;}
    return ta<=tb;
}

bool quartzSlab(vec3 o,vec3 d,vec3 center,vec3 halfSize){
    vec3 safeD=mix(vec3(.000001),d,greaterThan(abs(d),vec3(.000001)));
    vec3 a=(center-halfSize-o)/safeD,b=(center+halfSize-o)/safeD;
    vec3 nearT=min(a,b),farT=max(a,b);
    return min(min(farT.x,farT.y),farT.z)>=max(0.,max(max(nearT.x,nearT.y),nearT.z));
}

bool quartz(int ix,vec3 o,vec3 d,out float ta,out float tb,out vec3 na,out vec3 nb){
    ta=-1000.;tb=1000.;na=vec3(0.);nb=vec3(0.);
    if(ix>=12){
        if(float(ix-12)>=floor(uCrystalDetail*34.+.5))return false;
        if(!quartzSlab(o,d,vec3(.08,.15,.27),vec3(2.35,.96,1.52)))return false;
    }
    float r=C[ix].w,h=AX[ix].w;
    vec3 axis=normalize(AX[ix].xyz);
    vec3 delta=o-C[ix].xyz-axis*(h*.50);
    float proj=dot(delta,d);
    float extent=h*.51+r*.28+.047;
    float radialBound=1.42*r+.026*h;
    float boundSq=extent*extent+radialBound*radialBound;
    if(dot(delta,delta)-min(0.,proj)*min(0.,proj)>boundSq)return false;
    mat3 basis=quartzBasis(ix);
    vec3 q=(o-C[ix].xyz)*basis, v=d*basis;
    if(!quartzSlab(q,v,vec3(0.,h*.5,0.),vec3(radialBound,extent,radialBound)))return false;
    if(!quartzPlane(q,v,vec4(0.,-1.,0.,.045),ta,tb,na,nb))return false;
    for(int j=0;j<6;j++){
        if(!quartzPlane(q,v,quartzSide(ix,j,r),ta,tb,na,nb))return false;
        if(!quartzPlane(q,v,quartzCrown(ix,j,r,h),ta,tb,na,nb))return false;
    }
    if(!quartzPlane(q,v,quartzBevel(ix,r),ta,tb,na,nb))return false;
    if(!quartzPlane(q,v,quartzChip(ix,r,h),ta,tb,na,nb))return false;
    na=normalize(basis*na);nb=normalize(basis*nb);
    return tb>.001;
}

void quartzEdgeDistance(vec4 plane,vec3 p,inout vec2 closest){
    float dist=abs(plane.w-dot(p,plane.xyz))*inversesqrt(dot(plane.xyz,plane.xyz));
    if(dist<closest.x)closest=vec2(dist,closest.x);
    else closest.y=min(closest.y,dist);
}
float quartzEdge(int ix,vec3 p){
    vec3 local=(p-C[ix].xyz)*quartzBasis(ix);
    float r=C[ix].w,h=AX[ix].w;
    vec2 closest=vec2(100.);
    for(int j=0;j<6;j++){
        quartzEdgeDistance(quartzSide(ix,j,r),local,closest);
        quartzEdgeDistance(quartzCrown(ix,j,r,h),local,closest);
    }
    quartzEdgeDistance(quartzBevel(ix,r),local,closest);
    quartzEdgeDistance(quartzChip(ix,r,h),local,closest);
    quartzEdgeDistance(vec4(0.,-1.,0.,.045),local,closest);
    return closest.y;
}
