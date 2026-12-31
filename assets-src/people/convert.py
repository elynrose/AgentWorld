"""Rocketbox avatars and clips -> compact web files. World space is converted to y-up, facing +z."""
import bpy, json, os, struct, sys
import numpy as np
from mathutils import Matrix, Quaternion
OUT='/root/agentworld/web/public/people'; os.makedirs(OUT,exist_ok=True)
C=Matrix(((1,0,0),(0,0,1),(0,-1,0)))
FACE=('Eye','MJaw','Lip','Tongue','Mouth','Masseter','Caninus','Cheek','Eyebrow','MNose')
def is_face(n): return any(k in n for k in FACE)
def load(p):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=p)
    return [o for o in bpy.data.objects if o.type=='ARMATURE'][0]
def rot(m): return (C@m.to_quaternion().to_matrix()).to_quaternion()
def pos(m): t=m.translation; return (t.x,t.z,-t.y)
a=load('raw/m-ayertey.fbx'); BONES=[b.name for b in a.data.bones if not is_face(b.name)]
PARENT=[BONES.index(a.data.bones[n].parent.name) if a.data.bones[n].parent and a.data.bones[n].parent.name in BONES else -1 for n in BONES]
print(len(BONES),PARENT)

def geometry(o,arm):
    me=o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); mw=o.matrix_world; nm=mw.to_3x3().inverted().transposed()
    me.calc_loop_triangles(); uvl=me.uv_layers[0].data; gi=[g.name for g in o.vertex_groups]
    V=np.array([mw@v.co for v in me.vertices]); N=np.array([(nm@Vector_(n.vector)).normalized() for n in me.corner_normals])
    W=np.zeros((len(me.vertices),4),np.float32); J=np.zeros((len(me.vertices),4),np.uint8)
    for v in me.vertices:
        acc={}
        for g in v.groups:
            n=gi[g.group]
            if is_face(n): n='Bip01 Head'
            if n not in BONES:
                b=arm.data.bones.get(n)
                while b and b.name not in BONES: b=b.parent
                n=b.name if b else 'Bip01 Pelvis'
            acc[n]=acc.get(n,0)+g.weight
        top=sorted(acc.items(),key=lambda t:-t[1])[:4]; s=sum(w for _,w in top) or 1
        for k,(n,w) in enumerate(top): J[v.index,k]=BONES.index(n); W[v.index,k]=w/s
    groups={}
    for t in me.loop_triangles: groups.setdefault(t.material_index,[]).append((list(t.vertices),list(t.loops)))
    names=[m.name.lower() for m in o.data.materials]; order=[]
    for part in('body','head','opacity'):
        ix=[i for i,n in enumerate(names) if n.endswith(part)]
        if ix and ix[0] in groups: order.append((part,groups[ix[0]]))
    keys={}; P=[];NN=[];U=[];JJ=[];WW=[];I=[];G=[]
    for part,tris in order:
        s=len(I)
        for vs,ls in tris:
            for v,l in zip(vs,ls):
                uv=uvl[l].uv; k=(v,round(uv.x,5),round(uv.y,5),*(np.round(N[l],2)),part)
                if k not in keys:
                    keys[k]=len(P); P.append((V[v][0],V[v][2],-V[v][1])); NN.append((N[l][0],N[l][2],-N[l][1])); U.append((uv.x,uv.y)); JJ.append(J[v]); WW.append(W[v])
                I.append(keys[k])
        G.append([part,s,len(I)-s])
    return dict(p=np.array(P,np.float32),n=np.clip(np.array(NN)*127,-127,127).round().astype(np.int8),u=np.array(U,np.float32),j=np.array(JJ,np.uint8),w=(np.array(WW)*255).round().astype(np.uint8),i=np.array(I,np.uint16 if len(P)<65536 else np.uint32),g=G)
from mathutils import Vector as Vector_
def write(path,head,arrays):
    h=dict(head); h['arrays']={}; blob=b''
    for k,x in arrays.items():
        blob+=b'\0'*((4-len(blob)%4)%4); h['arrays'][k]=[len(blob),int(x.size),x.dtype.name]; blob+=x.tobytes()
    j=json.dumps(h,separators=(',',':')).encode(); j+=b' '*((4-len(j)%4)%4)
    open(path,'wb').write(struct.pack('<I',len(j))+j+blob); return os.path.getsize(path)
def avatar(k):
    a=load(f'raw/{k}.fbx'); o=[x for x in bpy.data.objects if x.type=='MESH'][0]
    for m in list(o.modifiers):
        if m.type=='ARMATURE': o.modifiers.remove(m)
    hi=geometry(o,a); d=o.modifiers.new('d','DECIMATE'); d.ratio=.3; lo=geometry(o,a)
    R=[];P=[];L=[]
    for i,n in enumerate(BONES):
        m=a.matrix_world@a.data.bones[n].matrix_local; q=rot(m); R.append([q.x,q.y,q.z,q.w]); P.append(pos(m))
    P=np.array(P); 
    for i,p in enumerate(PARENT):
        if p<0: L.append(P[i]); continue
        q=Quaternion((R[p][3],*R[p][:3])).inverted(); L.append((q@Vector_(P[i]-P[p]))[:])
    arr={f'{t}_{kk}':g[kk] for t,g in(('hi',hi),('lo',lo)) for kk in('p','n','u','j','w','i')}
    arr['rest']=np.array(R,np.float32); arr['pos']=P.astype(np.float32); arr['off']=np.array(L,np.float32)
    s=write(f'{OUT}/{k}.bin',{'groups':{'hi':hi['g'],'lo':lo['g']},'height':float(hi['p'][:,1].max())},arr)
    print(k,len(hi['p']),len(hi['i'])//3,'lo',len(lo['i'])//3,s//1024,'KB',[g[0] for g in hi['g']],round(float(hi['p'][:,1].max()),2))
def clips():
    head={'bones':BONES,'parent':PARENT,'clips':{}}; arrs={}
    for f in sorted(os.listdir('anim')):
        name=f[:-4]; a=load(f'anim/{f}'); act=bpy.data.actions[0]; s=bpy.context.scene; r0,r1=act.frame_range; walk='walk' in name
        step=2 if walk else 3; n=int(r1-r0)
        frames=list(range(int(r0),int(r1),step)) if (r1-r0)<=330 else list(range(int(r0),int(r0)+330,step))
        Q=[];Pel=[]
        def sample(fr):
            s.frame_set(int(fr)); q=[];
            for b in BONES:
                m=a.matrix_world@a.pose.bones[b].matrix; x=rot(m); q.append([x.x,x.y,x.z,x.w])
            return q,pos(a.matrix_world@a.pose.bones['Bip01 Pelvis'].matrix)
        rest=pos(a.matrix_world@a.data.bones['Bip01 Pelvis'].matrix_local)
        for fr in frames: q,p=sample(fr); Q.append(q); Pel.append(p)
        Q=np.array(Q); Pel=np.array(Pel); speed=0
        if walk:
            _,p0=sample(r0); _,p1=sample(r1); T=(r1-r0)/30; speed=(p1[2]-p0[2])/T
            Pel[:,2]-=speed*np.arange(len(frames))*step/30; Pel[:,2]-=Pel[:,2].mean(); Pel[:,0]-=Pel[:,0].mean()
        else: Pel[:,0]-=Pel[0,0]; Pel[:,2]-=Pel[0,2] if 'sit' not in name else 0
        for i in range(1,len(Q)):
            f_=np.sign((Q[i]*Q[i-1]).sum(-1)); f_[f_==0]=1; Q[i]*=f_[:,None]
        if (r1-r0)>330:   # trimmed: ease the tail back into the first frame so the loop has no jump
            m=9
            for i in range(m):
                t=(i+1)/(m+1); t=t*t*(3-2*t); k=len(Q)-m+i; q0=Q[0]*np.sign((Q[0]*Q[k]).sum(-1))[:,None]; q=Q[k]*(1-t)+q0*t; Q[k]=q/np.linalg.norm(q,axis=-1,keepdims=True); Pel[k]=Pel[k]*(1-t)+Pel[0]*t
        Q/=np.linalg.norm(Q,axis=-1,keepdims=True)
        head['clips'][name]={'frames':len(Q),'fps':30/step,'speed':round(float(speed),3),'hip':round(float(rest[1]),3)}
        if walk: head['clips'][name]['fps']=len(Q)/((r1-r0)/30)
        arrs[name+'_q']=(Q*32767).round().astype(np.int16); arrs[name+'_p']=Pel.astype(np.float32); print(name,head['clips'][name])
    print(write(f'{OUT}/clips.bin',head,arrs)//1024,'KB clips')
if __name__=='__main__':
    if 'clips' in sys.argv: clips()
    if 'avatars' in sys.argv:
        for k in json.load(open('cast.json')): avatar(k)
