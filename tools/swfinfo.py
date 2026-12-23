import sys,struct,zlib,collections
T={0:'End',1:'ShowFrame',2:'DefineShape',4:'PlaceObject',5:'RemoveObject',6:'DefineBits',7:'DefineButton',8:'JPEGTables',9:'SetBackgroundColor',10:'DefineFont',11:'DefineText',12:'DoAction',14:'DefineSound',15:'StartSound',17:'DefButtonSound',18:'SoundStreamHead',19:'SoundStreamBlock',20:'BitsLossless',21:'BitsJPEG2',22:'DefineShape2',24:'Protect',26:'PlaceObject2',28:'RemoveObject2',32:'DefineShape3',33:'DefineText2',34:'DefineButton2',35:'BitsJPEG3',36:'BitsLossless2',37:'DefineEditText',39:'DefineSprite',43:'FrameLabel',45:'SoundStreamHead2',46:'DefineMorphShape',48:'DefineFont2',56:'Export',59:'DoInitAction'}
def load(p):
    d=open(p,'rb').read()
    if d[:3]==b'CWS': d=d[:8]+zlib.decompress(d[8:])
    nb=d[8]>>3; bits=int.from_bytes(d[8:8+17],'big'); n=17*8; v=[]
    for i in range(4):
        x=(bits>>(n-5-nb*(i+1)))&((1<<nb)-1); v.append(x-(1<<nb) if x>>(nb-1) else x)
    p=8+(5+4*nb+7)//8; return d,v,d[p+1]+d[p]/256,struct.unpack_from('<H',d,p+2)[0],p+4
def tags(d,p,end):
    while p<end:
        h=struct.unpack_from('<H',d,p)[0];p+=2;c,l=h>>6,h&63
        if l==63:l=struct.unpack_from('<I',d,p)[0];p+=4
        yield c,p,l;p+=l
        if c==0:return
if __name__=='__main__':
    for f in sys.argv[1:]:
        d,r,fps,fr,p=load(f);c=collections.Counter();lab=[];clip=0;act=[]
        def walk(p,e,depth):
            global clip
            n=1
            for t,q,l in tags(d,p,e):
                c[T.get(t,t)]+=1
                if t==1:n+=1
                if t==39: walk(q+4,q+l,depth+1)
                if t==43: lab.append((depth,n,d[q:q+l-1].decode('latin1')))
                if t==12: act.append((depth,n,d[q:q+l][:24].hex()))
                if t==26 and d[q]&64: clip+=1
        walk(p,len(d),0)
        print(f.split('/')[-1],'v%d'%d[3],[x/20 for x in r],'fps',fps,'frames',fr,dict(c),'clip',clip,'LAB',lab[:12],'ACT',act[:5])
