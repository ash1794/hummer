"""Vertex colours and UV sets from the original Hummer turnaround.

The art provides coat pigment. Eyes, mouth, nose, whiskers, expression,
anatomy, normals and lighting are separate from the coat in all poses.
Coordinates are in the drawing's pixel space until the last step.
"""
from skin import *
_image = None
def atlas():
    global _image
    if _image is None:
        image=bpy.data.images.load(str(base/'markings.png'),check_existing=True)
        assert image.size[:]==(1536,1024)
        buf=np.empty(1536*1024*4,dtype='f4')
        image.pixels.foreach_get(buf)
        s=buf.reshape(1024,1536,4)[::-1,:,:3]
        _image=np.where(s<.04045,s/12.92,((s+.055)/1.055)**2.4)
    return _image
def uv_pixel(x,y,w):
    return np.stack([x/1536.,1-y/1024.,clip(w)],axis=-1)
def pick(field):
    image=atlas()
    x,y=np.clip(field[:,0]*1536,0,1534),np.clip((1-field[:,1])*1024,0,1022)
    i=x.astype(int)
    j=y.astype(int)
    fx=(x-i)[:,None]
    fy=(y-j)[:,None]
    return ((1-fx)*image[j,i]+fx*image[j,i+1])*(1-fy)+((1-fx)*image[j+1,i]+fx*image[j+1,i+1])*fy
def local(pos,bone=2):
    m=np.linalg.inv(np.asarray(rig['bones'][bone]['world']).reshape(4,4).T)
    return np.einsum('ij,kj->ik',pos,m[:3,:3])+m[:3,3]
def facial(local_vertex):
    x,y,z=local_vertex.T
    s=np.sign(x)
    ax=np.abs(x)
    # Fit the crown, inner eye corner, bridge and whisker roots separately.
    # Keep UVs continuous around the side of the head as it turns.
    u=896+491*x+5*smooth(.033,-.159,y)+s*13*smooth(.165,.29,ax)
    v=737.5-498*(y-.021)-7*smooth(.147,.241,y)
    # The painted eyes and nose must NEVER turn up on the skin under a blink.
    # Route the texture around each moving feature, inward up to its rim.
    dx=(u-np.where(s>0,951.8,840.4))*s
    dy=v-737.5+.205*dx
    r=np.hypot(dx/28.4,dy/22.)
    safe=np.maximum(0,1.105-r)
    u+=s*dx*safe
    v+=np.sign(dy)*(safe*25.)-safe*dx*.22
    nose=np.exp(-((u-901)/29)**6)
    v-=25*nose*smooth(782,802,v)*smooth(837,822,v)
    # Switch to the side and crown pigmentation on rear-facing surfaces.
    weight=.891*smooth(-.032,.045,z)*smooth(-.228,-.14,y)
    weight*=1-.79*smooth(.061,.026,ax)*smooth(-.079,-.115,y)
    brow=np.exp(-((x+.104)/.068)**4-((y-.078)/.062)**4)*smooth(.021,.066,y)
    weight*=1-.86*brow
    weight*=.68+.32*smooth(.94,1.26,r)
    weight*=1-.73*smooth(794,835,v)*smooth(52,113,np.abs(u-899))
    return uv_pixel(u,v,weight)
def ear(pos):
    x,y,z=local(pos).T
    u=896+522*x+np.sign(x)*5*smooth(.14,.39,y)
    v=737-498*(y-.021)
    return uv_pixel(u,v,smooth(.124,.205,y)*smooth(-.063,.022,z)*smooth(538,566,v)*.76)
def body(pos):
    x,y,z=pos.T
    # Long directional marks follow the ribcage. A second anchor provides
    # the longer locks at the front and sides of the ruff.
    u=343-293*z
    v=486-279*y
    rib=np.minimum(1,smooth(-.862,-.72,z)*smooth(.625,.406,z)*smooth(.341,.507,y)*smooth(1.08,.962,y))
    u=np.maximum(211,np.minimum(518,u))
    v=np.minimum(315,np.maximum(203,v))
    bib=smooth(.50,.645,z)*smooth(.37,.673,y)*smooth(1.157,1.006,y)
    return np.where((bib>0)[:,None],uv_pixel(898+566*x,np.clip(873+282*(1.01-y),864,949),.55*bib),
                    uv_pixel(u,v,.45*rib))
def saddle(p,old,coords=None):
    """The left shoulder lobe hangs farther forward. Two points trail
    along the spine, with clean white fur above the tail and behind the head.
    Each lock samples this field once, so the tips keep their dye in motion."""
    x,y,z=p.T
    area=(z>-.51)&(z<.377)&(y>.589)&(y<1.178)
    x,y,z=x[area],y[area],z[area]
    # Unwrap the oval cross-section of the ribs, +x is Hummer's left.
    a=np.arctan2(x,.72*(y-.764))
    s=z+.007*np.sin(21*a+32*z)+.005*np.cos(33*a-16*z)
    r=a+.04*np.sin(44*z+3*a)+.016*np.cos(65*z-6*a)
    def lobe(mid,axis,width,span):
        return np.abs((r-mid)/width)**2.42+((s-axis)/span)**2
    patch=np.minimum.reduce([
        lobe(.731,.096+.024*np.sin(a),.853,.108),
        lobe(-.849,.058-.008*np.sin(a),.714,.076),
        lobe(.088,.038,.650,.103),
        lobe(.025,-.163,.852,.186),
        lobe(.474,-.259,.274,.135),
        lobe(-.210,-.267,.352,.119)])
    mask=smooth(1.32,.63,patch)
    bars=np.sin(46*z+3.8*np.abs(a)+.49*np.sin(7*a+9*z)+.29*np.cos(16*a-47*z))
    ticking=np.sin(117*x+71*y+37*z)*np.cos(49*z-67*x)
    shade=clip(.50+.54*bars+.19*ticking)*(1.+.19*np.abs(a))
    tabby=np.array([.026,.023,.020])+shade[:,None]*np.array([.211,.168,.128])
    white=np.array([.846,.815,.772])*(.985+.018*ticking[:,None])
    dye=white+(tabby-white)*mask[:,None]
    # Replace the old shoulder spot only within the dorsal coat.
    old_spot=smooth(-.148,.027,z)*smooth(.377,.279,z)*smooth(.816,.954,y)
    strength=np.maximum(old_spot,smooth(1.77,1.21,patch))
    if coords is not None:coords[area,2]*=1-.92*mask*strength
    out=old.copy()
    out[area]+=(dye-old[area])*strength[:,None]
    return out
def temple(point,old,uv=None):
    """Continue the eye stripe into the warm ear roots. All markings are
    defined in the head's bind frame, including the lock pigment."""
    region=(point[:,1]>1.105)&(point[:,2]>.336)&(point[:,2]<.881)
    x,y,z=local(point[region]).T
    ax=np.abs(x)
    side=smooth(.135,.182,ax)
    # The frontal UV fades out near the temple. Preserve the eyes and blaze.
    amount=np.maximum(side*smooth(.225,.181,z),smooth(.092,-.021,z))
    amount*=smooth(-.124,-.052,y)*smooth(-.416,-.272,z)
    # The lower rim hooks back from the outer corner of the eye.
    sweep=smooth(.193,.067,z)
    rim=.039-.075*sweep+.041*smooth(.108,-.014,z)+.003*np.sin(39*x+57*z)
    mantle=smooth(rim-.030,rim-.002,y)*smooth(-.066,.033,z)*side
    edge=.027+side*(.094*np.exp(-((z+.045)/.082)**2)-.007)
    edge+=.012*np.sin(32*x+5*z)+.007*np.sin(51*z+46*x)
    cap=smooth(edge-.017,edge+.026,y)
    # Softer sandy roots around the ear give way to dark broken crown bars.
    ripple=.016*np.sin(24*z+9*y)+.005*np.cos(61*z+8*x)
    grain=np.cos(118*y-63*z+27*x)*np.sin(99*x+23*y-71*z)
    bars=.5+.5*np.cos(89*(ax+ripple)+.88*np.sin(20*z+28*ax))
    golden=.5+.25*np.sin(147*(y-rim)+1.34*np.sin(49*z+31*x))+.25*grain
    sand=np.array([.172,.088,.038])+golden[:,None]*np.array([.308,.247,.157])
    brown=np.array([.037,.024,.016])+bars[:,None]*np.array([.196,.133,.079])
    crown=smooth(.039,.182,y)*smooth(.112,-.069,z)
    tabby=sand+(brown-sand)*crown[:,None]
    stroke=np.exp(-((y-rim)/(.009+.007*sweep+.0015*np.cos(83*z+5*x)))**2)
    stroke*=smooth(-.021,.047,z)*smooth(.226,.186,z)*side
    tabby+=(np.array([.048,.024,.015])-tabby)*stroke[:,None]
    # A narrow straw-coloured streak catches light above the lower rim.
    straw=np.exp(-((y-rim-.024-.005*np.sin(27*z))/.008)**2)
    tabby+=np.array([.078,.056,.03])*(straw*side*smooth(-.036,.057,z))[:,None]
    white=np.array([.866,.825,.758])*(.975+.025*grain[:,None])
    dye=white+(tabby-white)*np.maximum(mantle,cap)[:,None]
    if uv is not None:
        # Preserve the boundary of the existing UV islands when baking.
        uv[region,2]*=1.-.96*amount*smooth(.04,.164,uv[region,2])
    out=old.copy()
    out[region]+=(dye-old[region])*amount[:,None]
    return out
def paint(data,region):
    point=data['p']
    coords=facial(local(point)) if region=='head' else ear(point) if region=='ear' else body(point)
    if region=='whole':
        mask=smooth(.68,.81,data['s'].ravel())
        front=facial(local(point))
        a=mask>.5
        coords[a]=front[a]
        coords[:,2]*=smooth(.18,.77,np.abs(mask-.5)*2)
    ink=pick(coords)
    # The paper is warmer than a white guard hair under neutral light.
    ink*=np.array([1.,1.044,1.075])
    old=data['c']
    power=coords[:,2:3]
    data['c']=clip(old*(1-power)+ink*power)
    if region=='whole':
        data['c']=saddle(point,data['c'],coords)
        data['c']=temple(point,data['c'],coords)
    data['uvcoat']=coords
    return data
