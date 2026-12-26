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
    data['uvcoat']=coords
    return data
