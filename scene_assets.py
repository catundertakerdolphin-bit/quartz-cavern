"""Shared particle constants for the renderer and the screen-space tracker."""
from pathlib import Path
import json
ROOT = Path(__file__).resolve().parent

def fireflies(root=ROOT):
    data = json.loads((Path(root) / 'fireflies.json').read_text())
    assert len(data) == 12 and [fly['id'] for fly in data] == list(range(12))
    return data

def firefly_glsl(root=ROOT):
    rows = [f"vec4({','.join(f'{v:.8f}' for v in [*fly['base'], fly['seed']])})" for fly in fireflies(root)]
    return 'const vec4 FLY[12]=vec4[12](\n '+',\n '.join(rows)+''');
int fireflyCount(){return uGameOn==1?clamp(uGameCount,0,64):12;}
float fireflySeed(int id){if(uGameOn==1)return uGameAppearance[id].y;return FLY[id].w;}
float fireflySize(int id){if(uGameOn==1)return max(.001,uGamePosition[id].w);return .017+.012*FLY[id].w;}
float fireflyAlpha(int id){return uGameOn==1?clamp(uGameAppearance[id].z,0.,1.):1.;}
float fireflyGeneration(int id){return uGameOn==1?uGameAppearance[id].w:0.;}
vec3 fireflyPosition(int id,float time){
 if(uGameOn==1)return uGamePosition[id].xyz;
 float i=float(id),phase=time*(.11+.055*FLY[id].w)+i*2.4;
 return FLY[id].xyz+vec3(sin(phase)*.48,sin(phase*.71+i)*.26,cos(phase*.83)*.38);
}
float fireflyPulse(int id,float time){
 if(uGameOn==1)return max(0.,uGameAppearance[id].x);
 float i=float(id),breath=.45+.55*pow(.5+.5*sin(time*.59+i*1.7),2.);
 // Subharmonics of acquisition: 6, 8, 9 and 12 ticks per gentle breath.
 // Small modulation avoids rapid full-brightness flashes at the capture rate.
 float divisor=mod(i,4.)<1.?6.:mod(i,4.)<2.?8.:mod(i,4.)<3.?9.:12.;
 float beat=uCaptureTime*uCaptureRate,phase=i*2.399963;
 float shimmer=.04*sin(6.2831853*beat/divisor+phase)+.02*sin(6.2831853*beat/12.+phase*.71);
 return breath*(1.+(uCaptureRate>0.?shimmer:0.));
}
'''
