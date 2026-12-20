#include <stdio.h>
// Optional serial link test, NOT a trained RL model.
char line[48]; unsigned int n=0; bool overflow=false;
void setup(){ Serial.begin(115200); }
void loop(){
  while(Serial.available()){
    char c=(char)Serial.read();
    if(c=='\n'){
      if(!overflow){
        line[n]='\0'; int x,y,vx,vy,p; char extra;
        if(sscanf(line,"%d,%d,%d,%d,%d %c",&x,&y,&vx,&vy,&p,&extra)==5 &&
           x>=0&&x<=255&&y>=0&&y<=255&&vx>=0&&vx<=255&&vy>=0&&vy<=255&&p>=0&&p<=255){
          // Ball Y and paddle top Y have different scales.
          long ballY=(long)y*360;
          long paddleCenter=(long)p*290+35L*255;
          long error=ballY-paddleCenter;
          Serial.print(error<-7L*255?0:error>7L*255?2:1);
          Serial.print('\n');
        }
      }
      n=0;overflow=false;
    }else if(n<sizeof(line)-1 && !overflow){line[n++]=c;}else{overflow=true;}
  }
}
