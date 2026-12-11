import json, struct, os, sys, math

def load_json_chunk(path):
    with open(path,'rb') as f: d=f.read()
    if d[:4]!=b'glTF': return None
    off=12
    while off < len(d)-8:
        ln,ty = struct.unpack_from('<II', d, off); off+=8
        if ty==0x4E4F534A:
            return json.loads(d[off:off+ln].decode('utf-8',errors='replace'))
        off+=ln
    return None

def mat_mul(a,b):
    r=[0.0]*16
    for i in range(4):
        for j in range(4):
            r[i*4+j]=sum(a[i*4+k]*b[k*4+j] for k in range(4))
    return r

def trs_to_mat(n):
    if 'matrix' in n:
        m=n['matrix']  # column-major in glTF
        return [m[0],m[4],m[8],m[12], m[1],m[5],m[9],m[13], m[2],m[6],m[10],m[14], m[3],m[7],m[11],m[15]]
    t=n.get('translation',[0,0,0]); r=n.get('rotation',[0,0,0,1]); s=n.get('scale',[1,1,1])
    x,y,z,w=r
    rot=[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),0,
         2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),0,
         2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y),0,
         0,0,0,1]
    sc=[s[0],0,0,0, 0,s[1],0,0, 0,0,s[2],0, 0,0,0,1]
    m=mat_mul(rot,sc)
    m[3]=t[0]; m[7]=t[1]; m[11]=t[2]
    return m

def xform(m,p):
    return [m[0]*p[0]+m[1]*p[1]+m[2]*p[2]+m[3],
            m[4]*p[0]+m[5]*p[1]+m[6]*p[2]+m[7],
            m[8]*p[0]+m[9]*p[1]+m[10]*p[2]+m[11]]

def world_bbox(path):
    js=load_json_chunk(path)
    if not js: return None
    acc=js.get('accessors',[]); meshes=js.get('meshes',[]); nodes=js.get('nodes',[])
    mn=[9e18]*3; mx=[-9e18]*3
    found=[False]
    def walk(idx, parent):
        n=nodes[idx]
        m=mat_mul(parent, trs_to_mat(n))
        if 'mesh' in n and n['mesh'] < len(meshes):
            for pr in meshes[n['mesh']].get('primitives',[]):
                ai=pr.get('attributes',{}).get('POSITION')
                if ai is None or ai>=len(acc): continue
                a=acc[ai]
                if 'min' not in a or 'max' not in a: continue
                lo,hi=a['min'],a['max']
                for cx in (lo[0],hi[0]):
                    for cy in (lo[1],hi[1]):
                        for cz in (lo[2],hi[2]):
                            w=xform(m,[cx,cy,cz])
                            for k in range(3):
                                mn[k]=min(mn[k],w[k]); mx[k]=max(mx[k],w[k])
                            found[0]=True
        for c in n.get('children',[]): walk(c,m)
    ident=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]
    scenes=js.get('scenes',[])
    roots=scenes[js.get('scene',0)].get('nodes',[]) if scenes else range(len(nodes))
    for r in roots: walk(r, ident)
    if not found[0]: return None
    return [mx[k]-mn[k] for k in range(3)]
