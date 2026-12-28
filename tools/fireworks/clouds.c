// clouds out.raw W H seed : a broken deck of night cloud, ray marched. Five float planes: cover, moon, light from below left / centre / right.
// Same view as the scene: x -1.2..1.2, y 0..0.80 above the horizon, focal length 1.
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <pthread.h>
#define T 128
static float NP[T][T][T],NW[T][T][T];
static unsigned h3(int x,int y,int z,int s){unsigned h=x*374761393u+y*668265263u+z*2147483647u*3u+s*974711u+z*1103515245u;h=(h^(h>>13))*1274126177u;h^=h>>16;h*=2654435761u;return h^(h>>15);}
static float r01(unsigned h){return (h>>8)/16777216.f;}
static float fade(float t){return t*t*t*(t*(t*6-15)+10);}
static float gr(int x,int y,int z,int s,float a,float b,float c){unsigned h=h3(x,y,z,s);float u=r01(h)*2-1,p=r01(h*1664525u+1013904223u)*6.2831853f,q=sqrtf(1-u*u);return q*cosf(p)*a+q*sinf(p)*b+u*c;}
static float perlin(float x,float y,float z,int per,int s){int i=floorf(x),j=floorf(y),k=floorf(z);float a=x-i,b=y-j,c=z-k,u=fade(a),v=fade(b),w=fade(c),r=0;for(int e=0;e<8;e++){int di=e&1,dj=e>>1&1,dk=e>>2;r+=gr(((i+di)%per+per)%per,((j+dj)%per+per)%per,((k+dk)%per+per)%per,s,a-di,b-dj,c-dk)*(di?u:1-u)*(dj?v:1-v)*(dk?w:1-w);}return r;}
static float worley(float x,float y,float z,int per,int s){int i=floorf(x),j=floorf(y),k=floorf(z);float m=9;for(int c=-1;c<2;c++)for(int b=-1;b<2;b++)for(int a=-1;a<2;a++){unsigned h=h3(((i+a)%per+per)%per,((j+b)%per+per)%per,((k+c)%per+per)%per,s);float dx=i+a+r01(h)-x,dy=j+b+r01(h*1664525u+1u)-y,dz=k+c+r01(h*22695477u+7u)-z,d=dx*dx+dy*dy+dz*dz;if(d<m)m=d;}return 1-sqrtf(m);}
static float tex(float (*N)[T][T],float x,float y,float z){x=x*T;y=y*T;z=z*T;float fi=floorf(x),fj=floorf(y),fk=floorf(z);int i=(int)fi&(T-1),j=(int)fj&(T-1),k=(int)fk&(T-1),i1=(i+1)&(T-1),j1=(j+1)&(T-1),k1=(k+1)&(T-1);float a=x-fi,b=y-fj,c=z-fk;
 #define L(p,q,t) ((p)+((q)-(p))*(t))
 return L(L(L(N[k][j][i],N[k][j][i1],a),L(N[k][j1][i],N[k][j1][i1],a),b),L(L(N[k1][j][i],N[k1][j][i1],a),L(N[k1][j1][i],N[k1][j1][i1],a),b),c);}
static float sat(float x){return x<0?0:x>1?1:x;}
static float ss(float a,float b,float x){x=sat((x-a)/(b-a));return x*x*(3-2*x);}
#define Z0 850.f
#define Z1 1900.f
static float OX,OY;
static float dens(float x,float y,float z,int fine){
 if(z<Z0-80||z>Z1)return 0;x+=OX;y+=OY;
 float wx=tex(NP,x/5200,y/5200,.3f)*500,wy=tex(NP,x/5200,y/5200,.8f)*500;
 float cov=.5f+.95f*tex(NP,(x+wx)/9500,(y+wy)/7000,.11f)+.45f*tex(NP,(x+wx)/3100,(y+wy)/2300,.57f);
 float t=(z-Z0)/(Z1-Z0),top=.25f+.75f*sat(cov*1.3f-.35f);
 float prof=ss(-.06f,.10f,t)*(1-ss(top*.55f,top,t));
 float b=.58f*tex(NW,(x+wx*.3f)/1500,(y+wy*.3f)/1500,z/1500)+.30f*tex(NW,x/620,y/620,z/620)+.35f*tex(NP,x/900,y/900,z/700);
 float d=cov*.95f+b*.62f-.54f;d=d*prof-.16f*(1-prof);
 if(d<=-.12f||!fine)return sat(d*3.2f);
 float e=.55f*tex(NW,x/260+.3f,y/260,z/260)+.32f*tex(NP,x/170,y/170,z/150)+.22f*tex(NP,x/71,y/71,z/71)+.14f*tex(NP,x/33,y/33,z/33);
 d-=(.34f-e*.62f)*.42f*(1-sat(d*1.1f));return sat(d*3.2f);}
static int W,H;static float*O;static int row;static pthread_mutex_t mu=PTHREAD_MUTEX_INITIALIZER;
static float hgp(float c,float g){float q=1+g*g-2*g*c;return (1-g*g)/(q*sqrtf(q));}
static void*work(void*_){for(;;){pthread_mutex_lock(&mu);int j=row++;pthread_mutex_unlock(&mu);if(j>=H)return 0;
 for(int i=0;i<W;i++){float px=-1.2f+2.4f*(i+.5f)/W,py=.80f*(1-(j+.5f)/H);py=py<.012f?.012f:py;float l=sqrtf(px*px+1+py*py),dx=px/l,dy=1/l,dz=py/l;
  float t0=(Z0-80)/dz,t1=Z1/dz;if(t1-t0>9000)t1=t0+9000;enum{N=150};float st=(t1-t0)/N,Tr=1,a[4]={0};float jit=r01(h3(i,j,3,9));
  float mx=-.45f,my=.62f,mz=.643f;
  for(int s=0;s<N&&Tr>.01f;s++){float t=t0+(s+jit)*st,x=dx*t,y=dy*t,z=dz*t,d=dens(x,y,z,1);if(d<=.002f)continue;float sig=d*.0075f,ab=1-expf(-sig*st);
   float lod=0,q=25;for(int k=0;k<5;k++){lod+=dens(x+mx*q,y+my*q,z+mz*q,k<2)*(k<4?45*(k+1)*.7f:300);q+=45*(k+1);}
   float c=dx*mx+dy*my+dz*mz,ph=.7f*hgp(c,.45f)*.6f+.4f;a[0]+=Tr*ab*(expf(-lod*.0075f)*.75f+.30f*expf(-lod*.0018f))*ph;
   for(int m=0;m<3;m++){float lx=(m-1)*2600.f-x*(m==1?.35f:0),ly=-.30f*y-300,lz=-900;float n=sqrtf(lx*lx+ly*ly+lz*lz);lx/=n;ly/=n;lz/=n;lod=0;q=20;for(int k=0;k<4;k++){lod+=dens(x+lx*q,y+ly*q,z+lz*q,k<2)*(35*(k+1));q+=35*(k+1);}
    a[1+m]+=Tr*ab*(expf(-lod*.0085f)*.85f+.25f*expf(-lod*.0020f));}
   Tr*=1-ab;}
  float far=ss(.012f,.10f,py);O[j*W+i]=(1-Tr)*far;for(int m=0;m<4;m++)O[(size_t)(m+1)*W*H+j*W+i]=a[m]*far;}}}
int main(int c,char**v){W=atoi(v[2]);H=atoi(v[3]);int sd=atoi(v[4]);OX=sd*1733.f;OY=sd*911.f;
 for(int k=0;k<T;k++)for(int j=0;j<T;j++)for(int i=0;i<T;i++){float x=i/(float)T,y=j/(float)T,z=k/(float)T,p=0,a=1;for(int o=0;o<4;o++){int f=4<<o;p+=a*perlin(x*f,y*f,z*f,f,o+1);a*=.5f;}NP[k][j][i]=p*.95f;
  NW[k][j][i]=.62f*worley(x*4,y*4,z*4,4,20)+.26f*worley(x*8,y*8,z*8,8,21)+.12f*worley(x*16,y*16,z*16,16,22)-.35f;}
 O=calloc((size_t)W*H*5,4);pthread_t t[4];for(int i=0;i<4;i++)pthread_create(t+i,0,work,0);for(int i=0;i<4;i++)pthread_join(t[i],0);FILE*f=fopen(v[1],"wb");fwrite(O,4,(size_t)W*H*5,f);fclose(f);}
