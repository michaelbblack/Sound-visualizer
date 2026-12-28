// terrain <in.raw|-> <out.raw> N drops seed : droplet hydraulic erosion plus talus slip on an N x N float32 heightfield, heights in cells.
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
static int N; static float *H,*S,*F;
static unsigned long long rs; static float rf(){rs^=rs<<13;rs^=rs>>7;rs^=rs<<17;return (rs>>40)/(float)(1<<24);}
static float hg(float x,float y,float*gx,float*gy){int i=x,j=y;float u=x-i,v=y-j;float*h=H+j*N+i;float a=h[0],b=h[1],c=h[N],d=h[N+1];
 *gx=(b-a)*(1-v)+(d-c)*v;*gy=(c-a)*(1-u)+(d-b)*u;return a*(1-u)*(1-v)+b*u*(1-v)+c*(1-u)*v+d*u*v;}
int main(int c,char**v){N=atoi(v[3]);long D=atol(v[4]);rs=atoi(v[5])*7919ULL+88172645463325252ULL;size_t n=(size_t)N*N;H=malloc(n*4);F=calloc(n,4);
 FILE*f=fopen(v[1],"rb");if(!f||fread(H,4,n,f)!=n)return 1;fclose(f);
 enum{R=3};float w[(2*R+1)*(2*R+1)],ws=0;for(int j=-R;j<=R;j++)for(int i=-R;i<=R;i++){float q=fmaxf(0,R-sqrtf(i*i+j*j));w[(j+R)*(2*R+1)+i+R]=q;ws+=q;}
 for(long k=0;k<D;k++){float x=R+1+rf()*(N-2*R-3),y=R+1+rf()*(N-2*R-3),dx=0,dy=0,sp=1,wa=1,se=0;
  for(int s=0;s<90;s++){int i=x,j=y;float u=x-i,vv=y-j,gx,gy,h=hg(x,y,&gx,&gy);dx=dx*.06f-gx*.94f;dy=dy*.06f-gy*.94f;float l=sqrtf(dx*dx+dy*dy);if(l<1e-6f)break;dx/=l;dy/=l;x+=dx;y+=dy;
   if(x<R+1||y<R+1||x>N-R-3||y>N-R-3)break;float g1,g2,nh=hg(x,y,&g1,&g2),dh=nh-h,cap=fmaxf(-dh*sp*wa*5.f,.01f);F[j*N+i]+=wa;
   if(se>cap||dh>0){float a=dh>0?fminf(dh,se):(se-cap)*.3f;se-=a;float*q=H+j*N+i;q[0]+=a*(1-u)*(1-vv);q[1]+=a*u*(1-vv);q[N]+=a*(1-u)*vv;q[N+1]+=a*u*vv;}
   else{float a=fminf((cap-se)*.3f,-dh);for(int b=-R;b<=R;b++)for(int e=-R;e<=R;e++)H[(j+b)*N+i+e]-=a*w[(b+R)*(2*R+1)+e+R]/ws;se+=a;}
   sp=sqrtf(fmaxf(0,sp*sp-dh*4));wa*=.985f;}}
 f=fopen(v[2],"wb");fwrite(H,4,n,f);fwrite(F,4,n,f);fclose(f);return 0;}
