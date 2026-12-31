import json,os
import numpy as np
from PIL import Image, ImageFilter
from concurrent.futures import ProcessPoolExecutor
OUT='/root/agentworld/web/public/people'
def rd(p): return Image.open(p)
def varsity(im):
    a=np.asarray(im.convert('RGB')).astype(np.float32)/255; H,W=a.shape[:2]; y,x=np.mgrid[0:H,0:W]; x=x/W*640; y=y/H*640
    lum=a@np.array([.3,.59,.11]); sat=a.max(-1)-a.min(-1); blur=np.asarray(Image.fromarray((lum*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(26))).astype(np.float32)/255
    det=np.clip(1+(lum-blur)*4.2,.55,1.6)[...,None]; rng=np.random.default_rng(1)
    dark=(sat<.13)&(lum<.42)
    slv=(((x<192)|(x>450))&(y>272)&(y<476)); cuff=(((x<200)|(x>440))&(y>=476)&(y<533)); mid=(x>=186)&(x<=456)&(y<520)
    wool=rng.normal(0,1,(H,W)); wool=np.asarray(Image.fromarray(np.clip(wool*40+128,0,255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.8))).astype(np.float32)/128
    out=a.copy()
    cream=np.array([.82,.79,.72])*(.93+.07*det)*np.clip(.86+.5*(lum-blur+.03)[...,None]*3,.6,1.12)
    blue=np.array([.05,.125,.36])*det*(.86+.14*wool[...,None])
    out[slv&~(sat>.3)]=np.clip(cream,0,1)[slv&~(sat>.3)]
    body=mid&dark; out[body]=np.clip(blue,0,1)[body]
    # ribbed cuffs and hem: blue with two cream stripes
    v=(y-476)/57; rib=(.9+.1*np.sin(x*3.2))[...,None]; stripe=((v>.32)&(v<.46))|((v>.62)&(v<.76)); cf=np.where(stripe[...,None],np.array([.84,.81,.75]),np.array([.045,.11,.33]))*rib; out[cuff&(sat<.3)]=cf[cuff&(sat<.3)]
    tee=(sat>.28)&(x>190)&(x<460)&(y<560)|((sat>.28)&(x>180)&(x<462)&(y<110)); g=np.clip(lum/ .36,.6,1.15)[...,None]*np.array([.86,.86,.85]); out[tee]=np.clip(g,0,1)[tee]
    print_=(x>288)&(x<344)&(y>300)&(y<402)&(sat>.12); out[print_]=np.array([.84,.84,.83])*np.clip(.75+lum[...,None]*.5,.7,1.05)[print_]
    trou=((x<182)|(x>458))&(y<272); den=np.array([.105,.135,.215])*np.clip(1+(lum-blur)*5,.5,1.8)[...,None]*(.85+.15*wool[...,None]); out[trou]=np.clip(den,0,1)[trou]
    shoe=(y>545)&(((x>135)&(x<248))|((x>392)&(x<508)))&(sat>.2); out[shoe]=(np.array([.12,.2,.55])*(lum[...,None]/.3))[shoe].clip(0,1)
    skin=(y>530)&((x<140)|(x>502))&(sat>.12); out[skin]=(a*np.array([.74,.63,.57]))[skin]
    return Image.fromarray((out*255).astype(np.uint8))
def job(k):
    b=rd(f'raw/{k}_body_color.tga').convert('RGB'); h=rd(f'raw/{k}_head_color.tga').convert('RGB'); 
    if k=='m-ayertey':
        b=varsity(b); a=np.asarray(h).astype(np.float32)/255; y=np.mgrid[0:a.shape[0],0:a.shape[1]][0]/a.shape[0]
        sat=(a.max(-1)-a.min(-1)); m=np.clip((.76-y)/.02,0,1)[...,None]; a=a*(1-m)+a*np.array([.80,.69,.62])*m; h=Image.fromarray((a.clip(0,1)*255).astype(np.uint8))
    s=0
    def sv(im,n,size,q): 
        nonlocal s; p=f'{OUT}/{k}-{n}.webp'; im.resize((size,size),Image.LANCZOS).save(p,quality=q,method=5); s+=os.path.getsize(p)
    sv(b,'body',1024,80); sv(h,'head',1024,80)
    sv(rd(f'raw/{k}_body_normal.tga').convert('RGB'),'bodyn',512,82); sv(rd(f'raw/{k}_head_normal.tga').convert('RGB'),'headn',512,82)
    p=f'raw/{k}_opacity_color.tga'
    if os.path.exists(p):
        o=rd(p); 
        # bleed colour under the transparent parts, so hair edges do not pick up a dark fringe
        a=np.asarray(o.convert('RGBA')).astype(np.float32); al=a[...,3:]/255; blurc=np.asarray(Image.fromarray((a[...,:3]*al).astype(np.uint8)).filter(ImageFilter.GaussianBlur(12))).astype(np.float32); ba=np.asarray(Image.fromarray((al[...,0]*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(12))).astype(np.float32)[...,None]/255; fill=blurc/np.maximum(ba,.02); a[...,:3]=np.where(al>.15,a[...,:3],np.clip(fill,0,255)); o=Image.fromarray(a.astype(np.uint8),'RGBA')
        q=f'{OUT}/{k}-hair.webp'; o.resize((1024,1024),Image.LANCZOS).save(q,quality=80,alpha_quality=90,method=5,exact=True); s+=os.path.getsize(q)
    return k,s//1024
if __name__=='__main__':
    with ProcessPoolExecutor(2) as ex:
        import sys; r=list(ex.map(job,sys.argv[1:] or json.load(open('cast.json')))); print(r,sum(x[1] for x in r)//1024,'MB')
