"""Make the AI-made previews in photos/sim and previews.js.

    pip install numpy pillow opencv-python-headless
    python3 scripts/previews.py

1. Finds the line where glaze meets clay on each photo.
2. For each darker clay, measures how the glazes tested on both it and the white clay changed colour.
3. For each glaze not yet tested on that clay, applies the change seen in similar colours to its
   white-clay texture, on the shape of a real tile of that clay.

4. Makes a bare-clay version of every tile in photos/bare, for the dipping animation.

These are estimates, not chemistry. Run with --check to compare them with real tiles.
"""
import glob,json,os,re,sys
from concurrent.futures import ProcessPoolExecutor
import cv2,numpy as np
from PIL import Image
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/'
T=[json.loads(l.strip().rstrip(',')) for l in open(R+'data.js') if l.strip().startswith('{')]
by={t['tile']:t for t in T}
F={t['tile']:R+f"photos/thumb/{t['photo']}.webp" for t in T if t['photo']}
cv2.setNumThreads(1)

def edge(i):
  im=Image.open(F[i]).convert('RGBA').resize((320,400),Image.LANCZOS);a=np.asarray(im);A=a[...,3]>200
  lab=cv2.cvtColor(a[...,:3].copy(),cv2.COLOR_RGB2LAB).astype('float32');lab[...,0]*=.55
  lab=cv2.GaussianBlur(lab,(0,0),1.5)
  ys,xs=np.where(A);y0,y1=np.percentile(ys,.5),np.percentile(ys,99.5);x0,x1=np.percentile(xs,.5),np.percentile(xs,99.5);h=y1-y0
  def km(lo,hi,k):
    m=A.copy();m[:int(y0+h*lo)]=0;m[int(y0+h*hi):]=0;p=lab[m]
    _,_,c=cv2.kmeans(p,k,None,(3,30,.5),2,cv2.KMEANS_PP_CENTERS);return c
  cv2.setRNGSeed(1)
  C=km(.74,.97,3);G=km(.03,.36,4)
  d=lambda c:np.min(np.linalg.norm(lab[:,:,None]-c[None,None],axis=3),axis=2)
  s=np.clip(d(C)-d(G),-25,25);s[~A]=0
  yy=np.arange(400);t=(yy-y0)/h
  cols=np.linspace(x0+(x1-x0)*.08,x1-(x1-x0)*.08,24);cost=[]
  for x in cols:
    q=s[:,max(0,int(x)-4):int(x)+5].mean(1);cu=np.cumsum(q);v=cu-(cu[-1]-cu)   # glaze above, clay below
    v=v-((t-.55)/.13)**2*25;v[(t<.25)|(t>.85)]=-1e9;cost.append(v)
  # smooth path
  D=np.array(cost);n=len(D);R=12;best=D[0].copy();bk=[]
  for k in range(1,n):
    nb=np.full(400,-1e18);b=np.zeros(400,int)
    for o in range(-R,R+1):
      z=np.roll(best,o)-abs(o)*9
      m=z>nb;nb[m]=z[m];b[m]=(yy-o)[m]%400
    best=nb+D[k];bk.append(b)
  p=[int(best.argmax())]
  for b in bk[::-1]:p.append(int(b[p[-1]]))
  p=p[::-1]
  return i,[round(float(c/320),4) for c in(cols[0],cols[-1])],[round(v/400,4) for v in p],[round(float(v),4) for v in(x0/320,y0/400,x1/320,y1/400)]

with_hole=48  # tiles from here on are the shape with a hanging hole
def edges():
  with ProcessPoolExecutor(4) as pool:E={i:dict(x=x,y=y,box=b) for i,x,y,b in pool.map(edge,sorted(F))}
  E[26]['y']=[.52]*24  # clear glaze: the line cannot be seen
  for i,e in E.items():
    if i>=with_hole: m=float(np.median(sorted(e['y'])[:16]));e['y']=[float(np.clip(v,m-.015,m+.015)) for v in e['y']]
  return E
C=os.path.join(R,'scripts','.edges.json')
if __name__=='__main__': json.dump(edges(),open(C,'w'))
E={int(k):v for k,v in json.load(open(C)).items()}
W,H=720,900
def load(i):
  a=np.asarray(Image.open(R+f"photos/full/{by[i]['photo']}.webp").convert('RGBA').resize((W,H),Image.LANCZOS)).copy();return a
def lab(a): return cv2.cvtColor((a[...,:3]/255.).astype('float32'),cv2.COLOR_RGB2LAB)
def line(i): e=E[i];return np.interp(np.arange(W)/W,np.linspace(e['x'][0],e['x'][1],24),e['y'])*H
def mask(i,a): return (a[...,3]>235)&(np.arange(H)[:,None]<line(i)[None])
def meanlab(i):
  a=load(i);m=mask(i,a);b=E[i]['box'];yy=np.arange(H)[:,None]/H;bot=np.median(E[i]['y']);t=(yy-b[1])/(bot-b[1]);m=m&(t>.12)&(t<(.6 if i>=48 else .85))
  L=lab(a)[m];hi=np.percentile(L[:,0],95);return np.median(L[L[:,0]<hi],0)
CL=[t['clay'] for t in (by[1],by[48],by[69],by[90])];key=lambda s:s.lower()
MU={i:meanlab(i) for i in E if not by[i]['top']}
G={key(by[i]['bottom']):i for i in E if by[i]['clay']==CL[0] and not by[i]['top']}
P={c:[(G[key(by[i]['bottom'])],i) for i in E if by[i]['clay']==c and key(by[i]['bottom'] or '') in G] for c in CL[1:]}
def fit(c,skip=None):
  pr=[(a,b) for a,b in P[c] if a!=skip];X=np.array([MU[a] for a,b in pr]);Y=np.array([MU[b] for a,b in pr])
  def f(v):  # how glazes of a similar colour changed on this clay
    w=np.exp(-((X-v)**2).sum(1)/(2*16**2))+.04;return v+(w[:,None]*(Y-X)).sum(0)/w.sum()
  return f
DON={CL[1]:56,CL[2]:86,CL[3]:100}
def tex(i,w,h):
  a=load(i);b=E[i]['box'];y0=(b[1]+.035)*H;y1=(np.min(E[i]['y'])-.012)*H;ys=np.linspace(y0,y1,h);lo=[];hi=[]
  for y in ys:
    x=np.where(a[int(y),:,3]>240)[0];lo.append(x.min()+16);hi.append(x.max()-16)
  k=lambda v:np.interp(np.arange(h),np.arange(h)[::12],[np.median(v[max(0,q-20):q+21]) for q in range(0,h,12)])
  lo=k(lo);hi=k(hi);mx=lo[:,None]+(hi-lo)[:,None]*np.linspace(0,1,w)[None];my=np.repeat(ys[:,None],w,1)
  return cv2.remap(a[...,:3],mx.astype('float32'),my.astype('float32'),cv2.INTER_CUBIC)
rel={}
def relief(d):
  if d in rel:return rel[d]
  a=load(d);L=lab(a);m=mask(d,a);med=np.median(L[m],0);l=L[...,0].copy();l[a[...,3]<200]=med[0]
  l=cv2.GaussianBlur(l,(0,0),1.6);rel[d]=(a,m,(l-med[0]));return rel[d]
def sim(g,c,skip=None):
  d=DON[c];a,m,r=relief(d);b=E[d]['box'];ln=line(d);x0,x1,y0,y1=int(b[0]*W)-4,int(b[2]*W)+4,int(b[1]*H)-4,int(ln.max())+8
  t=tex(g,x1-x0,y1-y0);tl=lab(t);mu=MU[g];p=fit(c,skip)(mu)
  if g==26:
    cl=np.median(lab(a)[(a[...,3]>235)&(np.arange(H)[:,None]>ln[None]+40)],0);p=cl*[.72,1.1,1.1];tl[:]=mu
  tl=tl-mu+p
  rr=r[y0:y1,x0:x1];sc=np.clip(p[0]/45,.45,1.15);dark=np.minimum(rr,0)*.75*sc;lite=np.maximum(rr,0)*.8
  tl[...,0]=np.clip(tl[...,0]+dark+lite,1,99);chroma=np.clip(1+dark/60-np.maximum(rr-25,0)/60,.3,1)[...,None];tl[...,1:]*=chroma
  o=np.clip(cv2.cvtColor(tl.astype('float32'),cv2.COLOR_LAB2RGB),0,1)*255
  al=1/(1+np.exp((np.arange(H)[:,None]-ln[None])/2.2));al=al[y0:y1,x0:x1,None]
  out=a.astype('float32').copy();out[y0:y1,x0:x1,:3]=o*al+out[y0:y1,x0:x1,:3]*(1-al);return out.astype('uint8')

J=[(g,k,c) for k,c in enumerate(CL) if k for n,g in G.items() if not any(key(t['bottom'] or '')==n and t['clay']==c for t in T)]
def make(j):
  g,k,c=j;Image.fromarray(sim(g,c)).resize((640,800),Image.LANCZOS).save(R+f'photos/sim/ai-{g}-{k}.webp',quality=80,method=5);return f'{g}-{k}'
def bare(i):
  """The same tile before glazing: its own bare clay carried up over the glazed part, keeping the ridges."""
  a=load(i);b=E[i]['box'];ln=line(i);L=lab(a);yy,xx=np.mgrid[0:H,0:W].astype('float32');solid=(a[...,3]>235).astype('float32')
  low=int(ln.max())+24;end=int(b[3]*H)-22;c=(solid>0)&(yy>low)&(yy<end);med=np.median(L[c],0)
  # clay grain, without the broad light and shade of the foot
  soft=lambda v,s:cv2.GaussianBlur(np.where(solid>0,v,0).astype('float32'),(0,0),s)/np.maximum(cv2.GaussianBlur(solid,(0,0),s),.02)
  grain=np.stack([L[...,k]-soft(L[...,k],14) for k in range(3)],-1);span=max(end-low,20);k=np.mod(low-yy,2*span);sy=low+np.where(k>span,2*span-k,k)
  x0=(b[0]+b[2])/2*W;half=np.array([np.count_nonzero(r)/2 for r in solid]);half=np.maximum(half,20);sx=x0+(xx-x0)*np.clip((half[np.clip(sy[:,0].astype(int),0,H-1)]-14)/half,0,1.15)[:,None]
  g=cv2.remap(grain.astype('float32'),sx.astype('float32'),sy.astype('float32'),cv2.INTER_LINEAR)
  l=soft(L[...,0],3);form=np.clip(l-soft(L[...,0],26),-13,13)*.8
  o=np.empty_like(L);o[...,0]=med[0]+form+np.clip(g[...,0],-9,9);o[...,1:]=med[1:]+np.clip(g[...,1:],-5,5)
  o=np.clip(cv2.cvtColor(o.astype('float32'),cv2.COLOR_LAB2RGB),0,1)*255
  al=(1/(1+np.exp((yy-ln[None]-14)/5)))[...,None];r=a.astype('float32');r[...,:3]=o*al+r[...,:3]*(1-al)
  Image.fromarray(r.clip(0,255).astype('uint8')).resize((480,600),Image.LANCZOS).save(R+f'photos/bare/bare-{i}.webp',quality=76,method=5)
if __name__=='__main__':
  if '--check' in sys.argv:
    gap=lambda u,v:float(np.linalg.norm(u-v))
    for c in CL[1:]:
      z=np.array([(gap(fit(c,a)(MU[a]),MU[b]),gap(MU[a],MU[b])) for a,b in P[c]]).mean(0);print(c,'colour gap to the real tile: preview %.1f, white-clay colour %.1f'%tuple(z))
    sys.exit()
  os.makedirs(R+'photos/sim',exist_ok=True)
  for f in glob.glob(R+'photos/sim/ai-*.webp'):os.remove(f)
  with ProcessPoolExecutor(4) as pool:made=list(pool.map(make,J))
  os.makedirs(R+'photos/bare',exist_ok=True)
  with ProcessPoolExecutor(4) as pool:list(pool.map(bare,sorted(E)))
  q=lambda v:round(v,3)
  rows=',\n'.join('    %d: {%s"x":%s,"y":%s,"box":%s}'%(i,'"hole":1,' if i>=with_hole else '',*(json.dumps([q(v) for v in l],separators=(',',':')) for l in(e['x'],e['y'][::2]+e['y'][-1:],e['box']))) for i,e in E.items())
  open(R+'previews.js','w').write('/* Made by scripts/previews.py. Where the glaze ends on each photo (as fractions of the picture),\n   and the glaze and clay pairs that have an AI-made preview in photos/sim, as "<white clay tile>-<clay>". */\nwindow.PREVIEWS = {\n  clays: '+json.dumps(CL)+',\n  shapes: { 1: 56, 2: 86, 3: 100 },\n  made: '+json.dumps(made)+',\n  edges: {\n'+rows+'\n  },\n};\n')
  print(len(made),'previews')
