/*!
AMD FidelityFX Super Resolution 1 (MIT)
GPUOpen-Effects/FidelityFX-FSR @ a21ffb8f6c13233ba336352bdff293894c706575
WebGL 2 adaptation of ffx-fsr/ffx_fsr1.h and the FP32 approximations in ffx-fsr/ffx_a.h.

Copyright (c) 2021 Advanced Micro Devices, Inc. All rights reserved.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.  IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

MIT LICENSE
===========
Copyright (c) 2014 Michal Drobot (for concepts used in "FLOAT APPROXIMATIONS").
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:
The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.  IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
*/

// THREE.ShaderMaterial supplies the WebGL 2 version and fragment output.
// Both passes operate on display-encoded RGB in ordinary UNORM textures.
const common=`
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D image;
varying vec2 st;
`

export const easuFragment=common+`
// Equal viewport and texture extents, no input subrectangle.
uniform vec2 inputSize;
uniform vec2 outputSize;

// AMD's FP32 reciprocal approximation shapes the kernel. Replacing it with
// division changes the strength and radius of the negative lobe.
float fsrRcp(float x){
  return uintBitsToFloat(0x7ef07ebbu-floatBitsToUint(x));
}
float fsrLuma(vec3 c){
  return .5*c.b+(.5*c.r+c.g);
}
void fsrEdge(inout vec2 dir,inout float edge,float w,
             float top,float left,float center,float right,float bottom){
  vec2 lo=vec2(left,top),hi=vec2(right,bottom);
  vec2 delta=hi-lo;
  vec2 span=max(abs(hi-center),abs(center-lo));
  dir+=delta*w;
  vec2 strength=min(vec2(1.),abs(delta)*vec2(fsrRcp(span.x),fsrRcp(span.y)));
  edge+=strength.x*strength.x*w;
  edge+=strength.y*strength.y*w;
}
void fsrTap(inout vec4 sum,vec2 offset,vec2 dir,vec2 axis,float lobe,float bound,vec3 rgb){
  vec2 v=vec2(dot(offset,dir),dot(offset,vec2(-dir.y,dir.x)))*axis;
  float d2=min(dot(v,v),bound);
  float base=.4*d2-1.;
  float windowWeight=lobe*d2-1.;
  float w=(1.5625*(base*base)-.5625)*(windowWeight*windowWeight);
  sum+=vec4(rgb,1.)*w;
}

void main(){
  vec2 ip=floor(st*outputSize);
  vec2 scale=inputSize*(1./outputSize);
  vec2 source=ip*scale+(.5*scale-.5);
  ivec2 base=ivec2(floor(source));
  vec2 p=fract(source);

  // GLSL ES 3.00 lacks textureGather. Fetch exactly the twelve used texels.
  // Clamp integer coordinates explicitly, including for 1-pixel extents.
  //       b c
  //     e f g h
  //     i j k l
  //       n o
  ivec4 offsets=ivec4(-1,0,1,2);
  ivec4 x=clamp(base.x+offsets,0,int(inputSize.x)-1);
  ivec4 y=clamp(base.y+offsets,0,int(inputSize.y)-1);
  vec3 b=texelFetch(image,ivec2(x.y,y.x),0).rgb;
  vec3 c=texelFetch(image,ivec2(x.z,y.x),0).rgb;
  vec3 e=texelFetch(image,ivec2(x.x,y.y),0).rgb;
  vec4 f=texelFetch(image,ivec2(x.y,y.y),0);
  vec4 g=texelFetch(image,ivec2(x.z,y.y),0);
  vec3 h=texelFetch(image,ivec2(x.w,y.y),0).rgb;
  vec3 i=texelFetch(image,ivec2(x.x,y.z),0).rgb;
  vec4 j=texelFetch(image,ivec2(x.y,y.z),0);
  vec4 k=texelFetch(image,ivec2(x.z,y.z),0);
  vec3 l=texelFetch(image,ivec2(x.w,y.z),0).rgb;
  vec3 n=texelFetch(image,ivec2(x.y,y.w),0).rgb;
  vec3 o=texelFetch(image,ivec2(x.z,y.w),0).rgb;

  float fl=fsrLuma(f.rgb),gl=fsrLuma(g.rgb),jl=fsrLuma(j.rgb),kl=fsrLuma(k.rgb);
  vec2 dir=vec2(0.);
  float edge=0.;
  vec2 q=1.-p;
  fsrEdge(dir,edge,q.x*q.y,fsrLuma(b),fsrLuma(e),fl,gl,jl);
  fsrEdge(dir,edge,p.x*q.y,fsrLuma(c),fl,gl,fsrLuma(h),kl);
  fsrEdge(dir,edge,q.x*p.y,fl,fsrLuma(i),jl,kl,fsrLuma(n));
  fsrEdge(dir,edge,p.x*p.y,gl,jl,kl,fsrLuma(l),fsrLuma(o));

  float d2=dot(dir,dir);
  if(d2<1./32768.)dir.x=1.;
  else dir*=uintBitsToFloat(0x5f347d74u-(floatBitsToUint(d2)>>1u));
  edge*=.5;
  edge*=edge;
  float stretch=dot(dir,dir)*fsrRcp(max(abs(dir.x),abs(dir.y)));
  vec2 axis=vec2(1.+(stretch-1.)*edge,1.-.5*edge);
  float lobe=.5-.29*edge;
  float bound=fsrRcp(lobe);

  vec4 sum=vec4(0.);
  fsrTap(sum,vec2( 0,-1)-p,dir,axis,lobe,bound,b);
  fsrTap(sum,vec2( 1,-1)-p,dir,axis,lobe,bound,c);
  fsrTap(sum,vec2(-1, 1)-p,dir,axis,lobe,bound,i);
  fsrTap(sum,vec2( 0, 1)-p,dir,axis,lobe,bound,j.rgb);
  fsrTap(sum,vec2( 0, 0)-p,dir,axis,lobe,bound,f.rgb);
  fsrTap(sum,vec2(-1, 0)-p,dir,axis,lobe,bound,e);
  fsrTap(sum,vec2( 1, 1)-p,dir,axis,lobe,bound,k.rgb);
  fsrTap(sum,vec2( 2, 1)-p,dir,axis,lobe,bound,l);
  fsrTap(sum,vec2( 2, 0)-p,dir,axis,lobe,bound,h);
  fsrTap(sum,vec2( 1, 0)-p,dir,axis,lobe,bound,g.rgb);
  fsrTap(sum,vec2( 1, 2)-p,dir,axis,lobe,bound,o);
  fsrTap(sum,vec2( 0, 2)-p,dir,axis,lobe,bound,n);

  vec3 lo=min(min(f.rgb,g.rgb),min(j.rgb,k.rgb));
  vec3 hi=max(max(f.rgb,g.rgb),max(j.rgb,k.rgb));
  // FSR1 EASU reconstructs RGB only. Filter coverage separately.
  float alpha=mix(mix(f.a,g.a,p.x),mix(j.a,k.a,p.x),p.y);
  gl_FragColor=vec4(clamp(sum.rgb*(1./sum.w),lo,hi),alpha);
}
`

// Expose the kernel separately so a final film grain pass can be fused
// without resampling another full-resolution intermediate texture.
export const rcasKernel=common+`
uniform float sharpness;
vec4 fsrRcas(){
  ivec2 size=textureSize(image,0);
  ivec2 last=size-1;
  ivec2 p=clamp(ivec2(st*vec2(size)),ivec2(0),last);
  vec3 b=texelFetch(image,ivec2(p.x,max(0,p.y-1)),0).rgb;
  vec3 d=texelFetch(image,ivec2(max(0,p.x-1),p.y),0).rgb;
  vec4 e=texelFetch(image,p,0);
  vec3 f=texelFetch(image,ivec2(min(last.x,p.x+1),p.y),0).rgb;
  vec3 h=texelFetch(image,ivec2(p.x,min(last.y,p.y+1)),0).rgb;

  vec3 lo=min(min(b,d),min(f,h)),hi=max(max(b,d),max(f,h));
  // With an all-black or all-white ring one side gives 0/0 in the
  // original formula. That side cannot constrain the sharpening lobe.
  vec3 dark=min(lo,e.rgb)/max(4.*hi,vec3(1e-8));
  vec3 light=(1.-max(hi,e.rgb))/max(4.-4.*lo,vec3(1e-8));
  dark=mix(dark,vec3(.25),equal(hi,vec3(0.)));
  light=mix(light,vec3(.25),equal(lo,vec3(1.)));
  vec3 limit=min(dark,light);
  float lobe=-min(.1875,min(limit.r,min(limit.g,limit.b)))*exp2(-max(0.,sharpness));

  // APrxMedRcpF1, one refinement of the FP32 estimate.
  float divisor=4.*lobe+1.;
  float rcp=uintBitsToFloat(0x7ef19fffu-floatBitsToUint(divisor));
  rcp*=2.-rcp*divisor;
  vec3 rgb=(lobe*b+lobe*d+lobe*h+lobe*f+e.rgb)*rcp;
  return vec4(clamp(rgb,0.,1.),e.a);
}
`
export const rcasFragment=rcasKernel+`
void main(){gl_FragColor=fsrRcas();}
`
