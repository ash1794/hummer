#ifndef HUMMER_FITTED_CLOTH
#define HUMMER_FITTED_CLOTH
// Bandana coordinates are attached to the unskinned neck. The folded edge
// and the compressed guard hairs agree even when the chin tucks into the bib.
float2 Kerchief(float3 p)
{
    float along = dot(p.yz - float2(-1.,7.6),float2(.725,.689));
    float height = dot(p.yz - float2(-1.,7.6),float2(-.689,.725));
    float bib = saturate(-along*1.15)*saturate(1.-abs(p.x+.09)*.69);
    float turn = .058*sin(2.2*p.x + 1.1*along) + .023*p.x;
    float upper = .345 + turn;
    float lower = -.23 - .76*bib + turn;
    return float2(upper-height,height-lower);
}
#endif
