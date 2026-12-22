import sys,glob,numpy as np,cv2,os
D,O=sys.argv[1],sys.argv[2];os.makedirs(O,exist_ok=True)
r=lambda f:cv2.imread(f,cv2.IMREAD_UNCHANGED)
W=lambda n,im,q:cv2.imwrite(f'{O}/{n}.webp',im,[cv2.IMWRITE_WEBP_QUALITY,q])
G=.62**(1/2.2)                       # the light pass was made with a 62% white glaze
def split(a,b): return np.clip((b.astype('float32')-a.astype('float32'))/G,0,255).astype('uint8')
def slot(im,x,y,w,h):                # hide the gap left by the stand-in tile
  m=np.zeros(im.shape[:2],'uint8');m[int(y):int(y+h),int(x):int(x+w)]=255;return cv2.inpaint(im,m,5,cv2.INPAINT_TELEA)
if 'plates' in sys.argv:
  a,b=r(D+'/full/plate-a.png')[...,:3],r(D+'/full/plate-b.png')[...,:3];W('plate',a,84);W('calm',split(a,b),84)
  f=r(D+'/full/finish.png')[...,:3];H,Wd=f.shape[:2];f=slot(f,.369*Wd,.873*H,.262*Wd,.024*H);W('finish',f,84)
  t=r(D+'/full/tongs.png');W('tongs',t,88)
if 'frames' in sys.argv:
  n=46;cols=6;A=[];B=[]
  for i in range(n):
    j=i
    while not os.path.exists(f'{D}/fr/f{j:02d}-b.png'): j-=1
    a,b=r(f'{D}/fr/f{j:02d}-a.png')[...,:3],r(f'{D}/fr/f{j:02d}-b.png')[...,:3];h,w=a.shape[:2]
    # The gap left by the stand-in tile is the only near-black part of the white-glaze picture.
    m=(b.max(2)<70).astype('uint8');m[:int(h*.3)]=0;m[int(h*.8):]=0
    if m.sum()>40:
      m=cv2.dilate(m*255,np.ones((9,9),'uint8'));a=cv2.inpaint(a,m,5,cv2.INPAINT_TELEA);b=cv2.inpaint(b,m,5,cv2.INPAINT_TELEA)
    A.append(a);B.append(split(a,b))
  rows=-(-n//cols);h,w=A[0].shape[:2];print('frame',w,h)
  for nme,L,q in(('shine',A,80),('body',B,72)):
    s=np.zeros((rows*h,cols*w,3),'uint8')
    for i,im in enumerate(L):s[i//cols*h:i//cols*h+h,i%cols*w:i%cols*w+w]=im
    W(nme,s,q)
