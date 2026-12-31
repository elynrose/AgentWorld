"""Generates the tiling surface textures. Everything here is original, so there is nothing to license."""
import os
import numpy as np
from PIL import Image
from scipy import ndimage as nd
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','web','public','tex'); rng=np.random.default_rng(7)
def fbm(n,octs,persist=.5,ax=(1,1),seed=0):
    """Tiling fractal noise from filtered white noise in frequency space."""
    r=np.random.default_rng(seed); f=np.fft.fftfreq(n)*n; fx,fy=np.meshgrid(f*ax[0],f*ax[1]); k=np.sqrt(fx**2+fy**2); amp=np.zeros((n,n))
    for o in range(*octs): c=2.0**o; amp+=persist**(o-octs[0])*np.exp(-((k-c)/(c*.45))**2)/np.sqrt(c)
    x=np.fft.ifft2(np.fft.fft2(r.normal(size=(n,n)))*amp).real; return (x-x.mean())/x.std()
def blur(a,s): return nd.gaussian_filter(a,s,mode='wrap')
def normal(h,s):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*s; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*s; n=np.stack([-dx,dy,np.ones_like(h)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True); return n*.5+.5
def save(a,name,q=84,size=None):
    im=Image.fromarray((np.clip(a,0,1)*255).round().astype(np.uint8)); 
    if size: im=im.resize((size,size),Image.LANCZOS)
    im.save(f'{OUT}/{name}.webp',quality=q,method=6)
def worley(n,cells,seed):
    r=np.random.default_rng(seed); g=np.zeros((n,n),bool); p=(r.random((cells,2))*n).astype(int); idx=np.zeros((n,n),int); g[p[:,0],p[:,1]]=True; idx[p[:,0],p[:,1]]=np.arange(cells)
    t=np.tile(~g,(3,3)); d,(iy,ix)=nd.distance_transform_edt(t,return_indices=True); s=slice(n,2*n); return d[s,s],np.tile(idx,(3,3))[iy[s,s],ix[s,s]]

def stone(n=2048,slabs=4):
    """Honed terrazzo in 1.2 m slabs: 4 x 4 slabs across a 4.8 m tile."""
    base=np.ones((n,n,3))*np.array([.80,.775,.735]); d,c=worley(n,26000,1); r=np.random.default_rng(3); tone=r.random(26000); size=r.random(26000)*4.2
    chip=np.clip((size[c]-d)*1.2,0,1)*(tone[c]>.3); pal=np.array([[.93,.91,.87],[.62,.57,.51],[.45,.42,.39],[.72,.60,.47],[.86,.83,.79]])[(tone[c]*997%5).astype(int)]
    a=base*(1+.022*fbm(n,(2,7),.6,seed=4)[...,None]); a=a*(1-chip[...,None]*.62)+pal*chip[...,None]*.62; fine=r.normal(0,1,(n,n)); a*=1+.018*blur(fine,.7)[...,None]*2
    s=n//slabs; y,x=np.mgrid[0:n,0:n]; v=r.normal(0,1,(slabs,slabs)); tint=r.normal(0,1,(slabs,slabs,3))*.0028; a*=(1+.018*v)[y//s,x//s][...,None]+tint[y//s,x//s]
    e=np.minimum(np.minimum(x%s,s-1-x%s),np.minimum(y%s,s-1-y%s)); joint=np.clip(1-(e-1.1)/1.4,0,1); a=a*(1-joint[...,None])+np.array([.44,.42,.39])*joint[...,None]
    rough=.20+.05*fbm(n,(2,6),.55,seed=8)+.05*chip+.5*joint+.012*fine; h=-1.2*joint+.02*chip; save(a,'stone',84); save(rough,'stone-r',80,1024); save(normal(blur(h,.8),1.5),'stone-n',86,1024)
def carpet(n=1024):
    """Looped contract carpet, neutral so the theme colour can tint it. 1.5 m tile."""
    d,c=worley(n,34000,11); r=np.random.default_rng(12); lv=r.random(34000); loop=np.clip(1-d/3.6,0,1); a=.66+.13*loop*(.6+.8*lv[c])-.09*(1-loop); fleck=r.random(34000); a=np.where(fleck[c]>.9,a*1.3,a); a=np.where(fleck[c]<.14,a*.66,a)
    a*=1+.012*fbm(n,(2,5),.6,seed=13); col=np.stack([a,a*.995,a*.985],-1); save(col*1.05,'carpet',80); save(normal(blur(loop*(.6+.8*lv[c]),.9),2.6),'carpet-n',84)
def wood(name,tones,n=2048,planks=8,seed=20):
    """Wide boards with grain, 2.4 m tile."""
    r=np.random.default_rng(seed); out=np.zeros((n,n,3)); H=np.zeros((n,n)); ro=np.zeros((n,n)); ph=n//planks; grain=fbm(n,(3,10),.72,(1,.035),seed+1).T; fine=fbm(n,(6,10),.8,(1,.012),seed+2).T; wav=fbm(n,(0,4),.5,(.7,.18),seed+3).T
    grain,fine,wav=grain.T,fine.T,wav.T
    for i in range(planks):
        off=int(r.integers(n)); cut=[int(r.integers(n)) for _ in range(1)]; ys=slice(i*ph,(i+1)*ph); seg=np.zeros(n,int); seg[cut[0]:]=1
        for k in range(2):
            m=seg==k; sh=int(r.integers(n)); yy=(np.arange(ph)+int(r.integers(n)))%n; g=np.roll(grain,sh,1)[yy]; f=np.roll(fine,sh,1)[yy]; w=np.roll(wav,sh,1)[yy]
            rings=np.sin((np.linspace(0,9,ph)[:,None]+w*1.5)*2.4)*.5+.5; t=np.clip(.45+.17*g+.12*f+.22*(rings-.5),0,1)[...,None]; col=np.array(tones[0])*(1-t)+np.array(tones[1])*t; col*=1+r.normal(0,.05); col[...,2]*=1+r.normal(0,.03)
            out[ys][:,m]=col[:,m]; H[ys][:,m]=(-.25*np.clip(f-1,0,3))[:,m]; ro[ys][:,m]=(.46+.05*g)[:,m]
        for x0 in cut: out[ys,(x0-1)%n]=out[ys,(x0-1)%n]*.35; H[ys,(x0-1)%n]=-2
        out[i*ph:i*ph+2]*=.38; H[i*ph:i*ph+2]=-2
    save(out,name,82,1024); save(normal(blur(H,.7),1.2),name+'-n',84,1024); save(ro,name+'-r',76,512)
def panel(n=1024):
    """Painted, lightly textured wall. 2 m tile."""
    h=fbm(n,(5,9),.7,seed=31); a=.93+.012*fbm(n,(0,5),.55,seed=32)+.008*h; save(np.stack([a,a*.995,a*.985],-1),'wall',84); save(normal(h*.35,1.0),'wall-n',84,512)
def concrete(n=1024):
    a=.62+.045*fbm(n,(0,7),.62,seed=41)+.02*rng.normal(0,1,(n,n)); p,c=worley(n,900,42); a-=.18*np.clip(1-p/2.4,0,1)*(np.random.default_rng(43).random(900)[c]>.6); save(np.stack([a,a*.985,a*.96],-1),'concrete',82); save(np.clip(.8+.06*fbm(n,(2,7),.6,seed=44),0,1),'concrete-r',76,512)
def grass(n=1024):
    a=np.zeros((n,n)); r=np.random.default_rng(51); g=fbm(n,(4,10),.85,(1,.25),seed=52)*.5+fbm(n,(4,10),.85,(.25,1),seed=53)*.5; b=fbm(n,(0,5),.6,seed=54); t=np.clip(.5+.2*g+.12*b,0,1)[...,None]; c=np.array([.12,.20,.07])*(1-t)+np.array([.42,.52,.22])*t; save(c,'grass',80); save(normal(g*.5,1.6),'grass-n',80,512)
def water(n=512):
    h=fbm(n,(1,6),.5,seed=61); save(normal(blur(h,1.2),3.2),'water-n',90)
def bark():pass
os.makedirs(OUT,exist_ok=True)
stone(); carpet(); wood('oak',([.50,.36,.23],[.80,.64,.46])); wood('walnut',([.21,.145,.10],[.43,.32,.235]),seed=70); panel(); concrete(); grass(); water()
print({f:os.path.getsize(f'{OUT}/{f}')//1024 for f in sorted(os.listdir(OUT))})
