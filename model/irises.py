"""Local iris pigments behind the convex cornea for the studio renderer."""
from skin import *
def eyes():
    data=original('iris')
    # Uniformly split each triangular patch for a sharply delineated pupil.
    p,j,f=data['p'],data['j'][:,0],data['f']
    for _ in range(2):
        nf=len(p)
        pairs=np.stack([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]],axis=0)
        new,ids=np.unique(np.sort(pairs.reshape(-1,2),axis=1),axis=0,return_inverse=True)
        p=np.concatenate([p,p[new].mean(axis=1)])
        j=np.concatenate([j,j[new[:,0]]])
        a,b,c=f.T
        ab,bc,ca=nf+ids.reshape(3,-1)
        f=np.vstack([np.stack(a,axis=-1) for a in [(a,ab,ca),(ab,b,bc),(ca,bc,c),(ab,bc,ca)]])
    local=np.zeros_like(p)
    for k in np.unique(j):
        m=np.array(rig['bones'][k]['world']).reshape(4,4).T
        q=np.linalg.inv(m)
        sel=j==k
        local[sel]=np.einsum('ij,kj->ik',p[sel],q[:3,:3])+q[:3,3]
    x,y,z=local.T
    u=x+.0035*np.sign(p[:,0])
    v=y+.003
    r=np.hypot(u/.049,v/.049)
    theta=np.arctan2(v,u)
    pupil=np.hypot(u/.0175,v/.029)
    strokes=.36*np.cos(34*theta+4*r)+.25*np.sin(78*theta-6*r)+.19*np.sin(113*theta+5*r)+.18*np.cos(53*theta+19*r)
    green=np.array([.295,.377,.131])
    gold=np.array([.424,.303,.088])
    inner=(1-smooth(.4,.73,r))[:,None]
    colour=(inner*gold+(1-inner)*green)*(.96+strokes*.48-r*.16)[:,None]
    colour*=(1-.59*smooth(.002,.031,v))[:,None]
    colour*=(1-.85*smooth(.795,1.,r))[:,None]
    colour*=1-.6*np.exp(-((pupil-1.052)/.064)**2)[:,None]
    rim=smooth(.94,1.05,pupil)[:,None]
    colour=colour*rim+np.array([.003,.005,.006])*(1-rim)
    gloss=np.exp(-((u+.012)/.0045)**2-((v-.009)/.0042)**2)
    colour+=gloss[:,None]*.83
    n=norm(np.column_stack([.24*np.sign(p[:,0])+x*13,y*19,np.ones_like(x)]))
    return dict(p=p,j=j,c=colour,f=f,n=n)
