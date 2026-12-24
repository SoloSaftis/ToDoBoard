// The agents' office, drawn as pixels: the room, the view, what the season brings and what the robots wear.
// workshop.js says who is there, which day it is and when to draw. Nothing here keeps time or reads the board.
(() => {
'use strict';
const ink='#211d36',colours=[
 ['#ff8756','#ffda94','#bd443b'],['#49debf','#c5ffdc','#138687'],['#a983ff','#ecd2ff','#6744b6'],
 ['#76b8ff','#dbefff','#355dba'],['#ffcb4c','#fff5bb','#c16a29'],['#f789a6','#fff1f6','#b04168']
];
let ctx, L; // the canvas being drawn on, and how the room is laid out
  function rect(g,x,y,w,h,c) {
    g.fillStyle=c;
    g.fillRect(x,y,w,h);
  }
  function head(g,x,y,p,t) {
    const [body,shine,shade]=colours[p.i];
    const r=(a,b,w,h,c)=>rect(g,x+a,y+b,w,h,c);
    r(-1,-13,2,6,ink);
    r(-2,-15,4,4,ink);r(-1,-14,2,2,shine);
    r(-13,-3,26,7,ink);r(-12,-2,24,5,shade);
    r(-9,-9,18,18,ink);r(-11,-7,22,14,ink);
    r(-8,-8,16,16,body);r(-10,-6,20,12,body);
    r(-8,-8,15,1,shine);r(-9,-7,3,1,shine);
    r(-8,6,16,2,shade);r(-7,6,14,1,body);
    r(-7,-5,14,11,ink);r(-8,-4,16,9,ink);
    r(-6,-4,12,1,'#393653');
    for (const a of [-4,3]) {
      const blink=p.mode==='quiet';
      r(a,blink?1:-2,2,blink?1:5,shine);
      r(a-1,3,3,1,shade);
    }
    r(-1,2,2,1,shine);
  }
  function person(p) {
    const x=Math.round(p.x), y=Math.round(p.y), t=0;
    const [body,shine,shade]=colours[p.i];
    const r=(a,b,w,h,c)=>rect(ctx,x+a,y+b,w,h,c);
    
    if (p.mode==='quiet') r(-10,13,21,2,'#71394a');
    for (const side of [-1,1]) {
      const a=side*4-2;
      r(a,6,5,8,ink);r(a+1,10,3,3,body);
    }
    r(-8,-4,16,14,ink);r(-7,-3,14,11,shade);r(-6,-2,12,8,body);
    r(-3,1,6,4,ink);r(-2,2,3,2,shine);
    head(ctx,x,y-11,p,t);
    for (const side of [-1,1]) {
      const wave=side===-1 && p.mode==='waiting';
      const hand=wave?-16:side*10;
      const height=wave?-14:p.mode==='working'?3:4;
      if (wave) { r(-16,-2,8,3,ink);r(-17,-12,3,12,ink); }
      else r(hand-1,-2,3,8,ink);
      r(hand-3,height-3,7,7,ink);r(hand-2,height-2,5,5,body);
      r(hand-2,height-2,4,1,shine);
      if (wave) r(hand-2,height-5,2,4,shine);
    }
    if (p.mode==='idle') {
      r(7,0,8,7,ink);r(8,1,6,5,'#fff7d9');r(9,1,4,2,'#9c4a37');
      r(11,-4,1,3,'#fffad5');
    }
  }
  function deskAt(p,on) {
    const r=(a,b,w,h,c)=>rect(ctx,p.desk+a,b,w,h,c);
    for (const a of [-20,30]) {r(a,95,6,15,ink);r(a+1,96,3,12,'#94484a')}
    r(-21,95,57,9,ink);r(-19,96,53,6,'#884043');r(-18,98,51,1,'#bb6150');
    r(-23,90,61,7,ink);r(-22,91,59,4,'#bf6442');r(-22,91,59,2,'#ffbe6b');
    r(-11,88,23,3,ink);r(-10,89,20,1,'#988999');
    r(20,82,5,8,ink);r(16,89,14,2,ink);r(11,66,24,20,ink);
    r(12,67,22,18,'#56506a');r(13,68,20,15,'#15263b');if(on) r(31,84,2,1,'#7bffcd');
    if (on) for(let k=0;k<5;k++) {
      
      r(15+k%2*2,70+k*2,4+(k*4%10),1,['#78e3d5','#ffd479','#f294c2'][k%3]);
    }
    r(-20,82,8,8,ink);r(-19,83,6,6,'#ffdfaa');r(-19,83,6,2,'#8e4552');
    r(-22,84,3,4,'#ffdfaa');
  }
function sleepingCat(){
    const cat=(x,y,w,h,c)=>rect(ctx,418+x,113+y,w,h,c);
    cat(-9,4,22,2,'#702d42');cat(-8,-3,15,8,ink);cat(-6,-5,11,10,ink);
    cat(-7,-2,14,6,'#ed843b');cat(-5,-4,9,6,'#ffa243');
    for(let x=-4;x<=0;x+=3) cat(x,-4,1,4,'#c55b3c');
    cat(2,-5,10,9,ink);cat(2,-7,2,3,ink);cat(10,-7,2,3,ink);cat(3,-4,8,7,'#ffb352');
    cat(4,0,2,1,ink);cat(8,0,2,1,ink);cat(6,2,2,1,'#fff0b8');
    cat(-12,1,8,3,'#ffb352');cat(-13,0,2,3,'#ffebc1');
}
const portraits=colours.map((_,i)=>{
 const c=document.createElement('canvas');c.width=c.height=30;
 const g=c.getContext('2d');if(!g)return '';
 head(g,15,18,{i},0);return c.toDataURL();
});

// The view is drawn through the panes of the windows, in canvas pixels.
const px=(x,y,w,h,c)=>rect(ctx,x,y,w,h,c);
function disc(x,y,r,c){
 for(let dy=-r;dy<=r;dy++){
  const a=Math.floor(Math.sqrt((r+.2)**2-dy*dy));
  px(x-a,y+dy,2*a+1,1,c);
 }
}
function glow(x,y,r,colour){
 for(let size=r;size>1;size-=3)disc(x,y,size,colour);
}
function star(x,y,r){
 glow(x,y,r+3,'#ffc34030');
 px(x-1,y-1,3,3,'#ffb040');
 px(x-r,y,r*2+1,1,'#ffe374');px(x,y-r,1,r*2+1,'#ffe374');
 px(x-1,y-1,3,3,'#fff8ab');px(x,y,1,1,'white');
}
function burst(x,y,r,c){
 glow(x,y,r,'#de72c41c');
 for(let i=0;i<14;i++){
  const a=i*Math.PI/7;
  for(let j=3;j<=r+(i%3)-2;j++){
   if(j===r-3||j===5)continue;
   px(x+Math.round(Math.sin(a)*j),y+Math.round(Math.cos(a)*j)+Math.floor(j*j/50),1,1,j===3?'#fff6c5':c);
  }
 }
 px(x-1,y,3,1,'#fff3ba');px(x,y-1,1,3,'#fff3ba');
}
// Zenith, middle sky, horizon, lit ridge, shadow, distant trees, water, cloud
const skyColours={
 night:['#151638','#303677','#93639d','#8479ad','#3d4882','#202e5d','#49538b','#62639b'],
 dawn:['#6565ad','#dc91ad','#ffde9f','#ffc2a3','#8b74a1','#505681','#aa839f','#ffccb6'],
 morning:['#80b9ef','#c5e9f5','#ffeabd','#cfdfeb','#89afd2','#557ba2','#86c6df','#fff7de'],
 midday:['#63b3ea','#a5def6','#ffefcf','#afcfea','#7197c7','#436d9b','#64b2d4','#fffced'],
 afternoon:['#74b5e4','#ffdeb4','#ffb473','#f3c294','#9786ab','#59638f','#92b7c5','#fff4c5'],
 dusk:['#544482','#e67885','#ffbf61','#f19383','#795378','#423d6d','#a75f7a','#ffb080']
};
function landscape(s,i,w){
 const {season,phase,night,low,feast,xmas}=s;
 const winter=season==='Winter',summer=season==='Summer',spring=season==='Spring',fall=season==='Autumn';
 const [top,mid,horizon,lit,shade,pines,water,cloud]=skyColours[phase];
 for(let y=0;y<39;y+=2){
  px(0,y,w,2,y<16?top:mid);
  ctx.globalAlpha=y<16?y/16:Math.min(1,(y-16)/13);
  px(0,y,w,2,y<16?mid:horizon);ctx.globalAlpha=1;
 }
 const noise=n=>Math.abs(Math.floor(Math.sin(i*62+n*37)*10000));
 if(night){
  for(let n=1;n<15;n++){
   const x=noise(n)%w,y=noise(n+24)%20;
   px(x,y,1,1,n%3?'#b3bcf3':'#fffad1');
   if(n%9===0){px(x-1,y,3,1,'#daeafa');px(x,y-1,1,3,'#daeafa')}
  }
  if(i===1){
   glow(25,7,10,'#c0faff14');
   for(let y=-5;y<=5;y++)for(let x=-5;x<=5;x++)
    if(x*x+y*y<=27&&(x-3)**2+(y+2)**2>20)px(26+x,6+y,1,1,'#fff8c0');
  }
  if(feast==='New Year'){
   if(i!==1)burst(25,i%2?6:17,11,['#ff9b91','#fff495','#85f8ed','#ffc473','#ff9bd7'][i%5]);
   if(i%2||i===0)burst(i===1?42:7,7,6,i%2?'#fda7ff':'#ffe780');
  }
 }else{
  if(i===(phase==='afternoon'||phase==='dusk'?2:1)){
   const y=low?19:phase==='midday'?5:16;
   glow(26,y,16,'#fff7a92b');disc(26,y,5,'#ffdf79');disc(26,y,4,'#ffffdc');
  }
  for(let n=0;n<3;n++){
   const x=(n*20+7*i)%59-9,y=4+(noise(n+1)%14);
   px(x,y,15,1,cloud);px(x+4,y-2,7,2,cloud);px(x+6,y-3,3,1,cloud);px(x+17,y,3,1,cloud);
  }
 }
 // Broken peaks, a still inlet and a near wooded shore
 for(let x=0;x<w;x++){
  const a=x+i*47,b=Math.abs(a%36-18),h=17+Math.floor(b*.62+Math.sin(a*.63)*1.4+Math.sin(a*.122)*3);
  px(x,h,1,31-h,b<8&&a%36<18?lit:shade);
  if(winter||b<6)px(x,h,1,winter?3+noise(x)%4:1+noise(x)%2,low?lit:'#fffaf0');
  const bank=Math.round(28+Math.sin(a*.16)*2)-noise(x)%3;
  px(x,bank,1,32-bank,pines);
 }
 px(0,31,w,8,water);
 for(let n=0;n<16;n++)px(noise(n)%w,31+n%7,1+n%5,1,n%2?lit:horizon);
 const green=low?'#162849':spring?'#328663':summer?'#197668':fall?'#a64739':winter?'#47639a':'#295578';
 for(let x=-1;x<=w;x+=3){
  const h=Math.floor(3+Math.cos((x+i*8)*.11)*3)+noise(x)%4;
  px(x,39-h,3,h,green);px(x+1,37-h,1,2,green);
  if(winter)px(x,39-h,2,1,low?'#a1a7de':'#eefaff');
  if(fall||spring||summer){
   const c=low?'#364067':fall?(x%2?'#ffac43':'#ed6930'):spring?'#9fda52':'#53b95c';
   disc(x,39-h,fall?3:2,c);
   if(fall&&x%2===1)px(x,36-h,2,3,low?'#a85940':'#ffce58');
   if(spring)px(x,37-h,2,2,x%2?'#ffb2cd':'#fff5df');
  }
 }
 if(night)for(let n=1;n<=8;n++)px(noise(n)%w,29+noise(n+4)%2,1,1,'#ffce73');
 if(summer&&!low){
  // Triangular sails on the inlet
  if(i===1||i===4){
   for(let j=0;j<8;j++)px(23-Math.floor(j*.65),24+j,1+Math.floor(j*.65),1,'#fffde2');
   px(18,32,9,1,'#ab412f');px(20,33,5,1,'#973337');
  }
  for(const x of [7,37]){px(x,7,2,1,pines);px(x+2,8,1,1,pines);px(x+3,7,2,1,pines)}
 }
 if(winter){
  for(let n=1;n<18;n++)px(noise(n)%w,noise(60+n)%38,1,n%7?1:2,night?'#dae5ff':'#fff');
  for(let x=0;x<w;x++){
   const h=noise(x)%3+(x<4||x>w-5?3:0);
   px(x,36-h,1,3+h,low?'#96b8e7':'#c7ecff');px(x,36-h,1,1,'#fff');
   px(x,0,1,noise(x)%4,'#d7f7ffb0');
  }
  for(const x of [0,w-1]){
   px(x,0,1,39,'#d7f7ffad');
   for(let k=0;k<8;k++){
    const a=x?x-k:k;
    px(a,24+k,1,2,'#daf6ffad');
    if(k%3===0){px(a,20+k,1,5,'#daf6ffad');px(a,27+k,1,4,'#daf6ffad')}
   }
  }
 }
 if(fall){
  px(0,0,w,39,'#344a7933');
  const left=i%2===0;
  for(let j=0;j<13;j++){
   const a=left?j:w-1-j;
   px(a,3+Math.floor(j*.45),1,2,low?'#301f45':'#804043');
   if(j%3===0)leaf(a-2,2+j%5+(j>7?3:0),low?['#b44339','#bc6935'][j%2]:['#ffc34a','#ed6826'][j%2]);
  }
  for(let n=0;n<12;n++){
   const x=noise(n)%w,y=noise(30+n)%37;
   px(x,y,1,3+n%4,'#c7e6ffb0');px(x-1,y+4,1,2,'#edfaff');
  }
 }
 if(feast==='Christmas'){
  const x=i%2?7:w-7;
  px(x,0,1,18,'#af6740');
  glow(x,19,8,'#ffbf3927');
  sprite(x-5,14,['     y','     Y','    yYy','yyyyYYYyyyy',' yYYYYYYYy','  yYYWYYy','   YYYYY','  yYYyYYy','  YYy yYY',' y       y']);
 }
}
function windowsAt(s){
 L.windows.forEach(([l,b,c,r],i)=>{
  ctx.save();ctx.beginPath();
  for(const [x,end] of [[l,b],[b+3,c],[c+3,r]]){ctx.rect(x,17,end-x,11);ctx.rect(x,30,end-x,26)}
  ctx.clip();ctx.translate(l,17);landscape(s,i,r-l);ctx.restore();
 });
}
// Small workshop objects share the robot outlines and the timber highlights.
const dyes={k:ink,b:'#71374a',r:'#c82842',R:'#ff5153',p:'#ff91ab',w:'#fff4d7',W:'#ffffff',y:'#ffca43',Y:'#fff98a',o:'#ef802e',O:'#bd482c',g:'#16584f',G:'#3b985b',l:'#97d353',t:'#53dcca',a:'#287989',s:'#aeeaff',B:'#344884',v:'#8b5cbe'};
function sprite(x,y,rows){
 rows.forEach((row,j)=>[...row].forEach((c,i)=>{if(dyes[c])px(x+i,y+j,1,1,dyes[c])}));
}
function cap(x){
 sprite(x-11,54,[
 '      kkkkkkkkk','    kkRRRRRrrrRkk','   kRRRRRRrrrrrrRk','  kRRRRRrrrrrrkkrrk',
 ' kRRRRrrrrrrrrrkkrrk',' kRRRrrrrrrrrrrrkwwwk',' kRRrrrrrrrrrrrrkWWWk','kkkkkkkkkkkkkkkkkwwk',
 'kWWWWWWWWWWWWWWWWkk','kwwwwwwwwwwwwwwwwk',' kkkkkkkkkkkkkkkk']);
}
function garland(w){
 for(let x=3;x<w-4;x++){
  const y=3+Math.round(5*Math.abs(Math.sin((x-12)*Math.PI/50)));
  px(x,y-1,1,5,ink);px(x,y,1,3,'#146056');
  if(x%3===0){px(x,y-1,3,2,'#348b61');px(x+1,y-2,1,1,'#78b656')}
  if(x%10===0){
   glow(x,y+3,4,'#ffb33625');
   px(x,y+2,2,2,x%30?'#ffda5b':'#fb4942');px(x,y+2,1,1,'#fffbc7');
  }
 }
}
function fir(x){
 px(x-7,85,14,11,ink);px(x-6,87,12,8,'#ae3d39');px(x-9,86,18,3,'#e05836');
 for(let j=0;j<4;j++){
  const y=40+j*10,r=8+3*j;
  for(let k=0;k<=18;k++){
   const a=Math.floor((k+2)*r/20);
   px(x-a-1,y+k,3+2*a,3,ink);
   px(x-a,y+k,1+2*a,2,k>15?'#0d4944':'#116451');
   px(x-a,y+k,1+a,1,'#21895a');
   if(k%4===0)px(x-a,y+k,2,2,'#67b456');
  }
 }
 for(let j=0;j<4;j++){
  const y=40+j*10,r=7+3*j;
  for(let a=-r+2;a<r;a++){
   const h=y+15-Math.round(a*a*.025);
   px(x+a,h,1,1,'#e89b42');
   if(a%5===0){glow(x+a,h,4,'#ffbd4521');px(x+a,h,2,2,'#fff08a')}
  }
  for(const a of [-4-j,3+j]){
   disc(x+a,y+10,2,ink);disc(x+a,y+10,1,(j+(a<0))%2?'#fe444b':'#48e6e4');
   px(x+a,y+9,1,1,'#fff9dc');
  }
 }
 star(x,39,6);
 sprite(x+6,90,['  y  y','  oyyo','rrrryrrrr','RRRRyRRRR','rrrRyrrrr','rrrRyrrrr','rrrryrrrr']);
}
function sprig(x,y,dir,h,buds=false){
 for(let i=0;i<h;i++){
  const a=x+Math.round(i*dir*.35),b=y-i;
  px(a,b,1,2,buds?'#95593c':'#345234');
  if(i%5===3){
   const d=i%2?1:-1;
   if(!buds){
    px(a+3*d-2,b-3,5,4,'#1e7345');px(a+4*d-1,b-4,3,2,'#74b534');
   }
   px(a+d,b-1,1,2,'#5c7232');px(a+2*d-1,b-3,3,3,buds?'#d4b7a2':'#56a444');
   px(a+2*d-1,b-3,2,2,buds?'#fff4cf':'#b6df5b');
  }
 }
}
function bouquet(x,y,easter=false){
 if(easter){sprig(x,y-11,-1,34,true);sprig(x,y-10,1,35,true)}
 for(const [a,h,c] of [[-10,28,'R'],[0,35,'p'],[9,27,'R'],[-4,23,'p'],[6,32,'o']]){
  const top=y-h;
  for(let k=0;k<h-10;k++)px(x+Math.round(a*(1-k/(h-9))),top+k,2,2,'#69ab48');
  if(easter)sprite(x+a-3,top-3,[' yy yy',' YyyyY','yyoooyy','YyoYoyY',' yyyYy',' yy yy']);
  else{
   sprite(x+a-3,top-5,[' k k k','krrprrk','krwprrk','krprrrk','krrrrrk',' krRrk','  kkk '].map(row=>row.replaceAll('r',c)));
  }
 }
 sprite(x-9,y-14,['   kkkkkkkkkkk','    kWssssttk','     kWsstak','     kWsstakkkk','    kWWssttaskk','   kWWsssttta k','   kWsssstttakk','   kWsssstttak','   kWssttttaak','   kWWwwwwwwwk','   kWtttttaaak','    kttttaaak','     kaaaaak','     kkkkkkk']);
}
function lemonade(x,y){
 sprite(x-12,y-24,['            ggg','           GGllg','         yyyGg','        yYwYyy','        ywYwYy','  wwwwwwyyyyyww','   s    yyyyyw','    s     G w','    s    G  wwww','   swYyyyyyys  w','   wYwwyyyoyw  w','  sWYwyyYyyoyw w','  wWyoyYYyyoyww','  wWyyyyyyyoow','  wWyYyyyyyoow','  wWYYyyyyyoow','  wWyyyyyyooyw','  swyyyyyooows','   swwwwwwwws','    aaaaaaaa']);
 sprite(x+5,y-16,['      rr','     r','    r','wwwwwww','wyYyoyw','wyyoyyw','wYyyyys','syyoyys','swwwwws']);
 disc(x-11,y-7,4,'#d88922');disc(x-11,y-8,3,'#ffdb39');px(x-13,y-10,3,1,'#fff698');px(x-10,y-13,4,2,'#76c448');
}
function leaf(x,y,c){
 px(x+2,y,1,6,'#73303b');px(x+1,y+1,3,4,c);px(x,y+2,5,2,c);px(x+1,y+2,2,1,'#ffcd58');
}
function pumpkin(x,y){
 sprite(x-10,y-17,[
 '          ggg','         glg','        Gllg','    kkkkkggkkkkk','  kkoyoyoooooyookk',
 ' koyooyyooooyyoOook',' koyoooyooooyooOook','koyoookkooookkooOoOk','koyoooWkooooWkooOoOk',
 'koyoooyoooooyoooOoOk','koyoyoooooyooooyoOOk',' kooookooooookooOOk',' koOoookkkkkkooOOOk',
 '  kOOoooooooooOOOk','   kOOOOOOOOOOOOk','     kkkkkkkkkk']);
}
function egg(x,y,c){
 sprite(x-4,y-11,['   kkk','  ktttk',' ktWtttk',' ktWtttk','ktttttttk','kwwtttwwk','kttwwwttk',' ktttttk',' ktttttk','  kkkkk'].map(row=>row.replaceAll('t',c)));
}
function chick(x,y){
 sprite(x-7,y-14,['      yy','     yyy','    kkkkk','   kYYyyyk','   kYyyykk','   kyyyyyooo','yk kyyyyyko','kykyyyyyyk',' kyYyyoyyk',' kyYYooyyk','  kooooyk','   kkkkk','    o  o','    oo oo']);
}
function ribbon(x,y){
 sprite(x-7,y,['  rr       rr',' rwwr     rwwr','rwBBwr   rwBBwr','rwBBBwrBrwBBBwr','rwBBwwrrrwwBBwr',' rwwrrrwrrrwwr','  rrrwwBwwrrr','    rwBwrwBr','   rwBwr rwBwr','   rwBwr rwBwr','  rwBwr   rwBwr',' rwBwrr   rrwBwr',' rrwrr     rrwrr',' rr           rr']);
}
// A little table in front of the bookcase, clear of the leftmost desk.
function stand(x){
 px(x-14,94,28,7,ink);px(x-12,96,24,4,'#924039');
 px(x-16,90,32,6,ink);px(x-15,91,30,3,'#dc7844');px(x-15,91,30,1,'#ffd880');
}
function furnishings(s,full,w){
 const {season,feast,xmas,low}=s,{pots,lamps,shift}=L;
 for(const x of lamps){
  if(low||season==='Autumn'){
   glow(x,26,19,'#ff8c241a');px(x-6,25,12,2,'#ffc969');px(x-3,26,6,3,'#ffdf89');px(x-2,26,4,2,'#fff7c8');
  }else{
   px(x-6,25,12,2,'#b37656');px(x-3,26,6,2,'#d69a66');px(x-1,28,2,1,'#b76d56');
  }
 }
 if(season==='Summer'&&!low){
  for(const x of L.sun){
   for(let j=0;j<53;j++){
    const a=x-Math.floor(j*.68);
    px(a,82+j,13,1,'#ffe88642');px(a+16,82+j,21,1,'#ffe88642');px(a+40,82+j,11,1,'#ffe88642');
   }
  }
 }
 if(feast==='Christmas'){garland(w);fir(18)}
 else if(feast==='New Year')gala(s,full,w);
 else if((['Spring','Summer'].includes(season)&&!feast)||feast==='Easter')stand(18);
 if(season==='Winter'&&!full){
  ctx.save();ctx.translate(shift,0);
  px(495,110,19,1,'#752f52');px(512,108,7,1,'#fb7693');px(510,109,3,1,'#fb7693');
  disc(506,105,5,ink);disc(506,105,4,'#bb3058');
  sprite(502,101,['   pp','  p rp',' p rr p','p rr  pp',' rr  pp','rr  pp','r  pp','  pp']);
  ctx.restore();
 }
 if(season==='Spring'){
  for(const [i,x] of pots.entries()){
   for(let k=-1;k<=1;k++){
    const y=64+((i+2*k+4)%3)*3;
    disc(x+k*6,y,2,k?'#ff91ab':'#fff4d7');px(x+k*6,y,1,1,'#ffca43');
   }
  }
  if(!feast)bouquet(18,91);
  if(!feast)for(const x of L.tall){sprig(x,64,-1,20);sprig(x,66,1,15);disc(x-6,44,3,'#eb648c');disc(x-5,43,2,'#ffacc8');disc(x+5,50,3,'#fff1cf');disc(x+5,50,1,'#ffb03c')}
 }
 if(season==='Summer'){
  if(!feast)lemonade(19,94);
  else if(xmas)lemonade(113,90);
  if(!feast||xmas)for(const x of L.tall){
   sprig(x,66,1,15);
   disc(x+5,49,6,'#cf6720');disc(x+5,48,5,'#ffce36');
   disc(x+5,48,3,'#89343c');px(x+4,46,2,1,'#d97926');
  }
 }
 if(season==='Autumn'){
  if(!feast){
   stand(18);
   px(15,67,5,22,ink);px(17,67,2,20,'#ffbc65');px(11,87,13,3,ink);
   glow(17,66,18,'#ff8d1d20');
   for(let j=0;j<13;j++){
    const r=7+Math.floor(j/3);
    px(17-r,56+j,2*r+1,2,ink);px(18-r,56+j,2*r-1,1,'#ed7932');
    px(20-r,56+j,r-2,1,'#ffd767');
   }
   px(7,68,21,1,'#ffeb88');px(13,70,9,2,'#fff6a3');
  }
  for(const [i,x] of pots.entries()){
   for(let j=0;j<5;j++)leaf(x-9+j*4,60+(j*7+i*3)%10,['#de5123','#fba52c','#b6332c'][j%3]);
   leaf(x-4,92+i%2*4,'#e78721');
  }
  if(!feast||feast==='Halloween')for(const x of L.tall){
   sprig(x,68,1,26,true);sprig(x,68,-1,20,true);
   for(let j=0;j<7;j++)leaf(x-10+(j*5)%16,41+(j*13)%19,j%2?'#e95228':'#ffb331');
  }
 }
 if(feast==='Easter'){
  bouquet(19,90,true);
  chick(17,107);egg(6,106,'p');egg(31,102,'t');
  for(const [i,x] of pots.entries()){
   if(i%2===0){chick(x-3,92);egg(x+9,93,'v')}
   else {sprig(x,65,-1,21,true);egg(x-4,89,'p');egg(x+4,90,'t')}
  }
 }
 if(feast==='Halloween'){
  pumpkin(12,106);pumpkin(27,100);
  for(const x of pots.filter((_,i)=>i%2===0)){glow(x,83,14,'#ff9c1c15');pumpkin(x,90)}
  if(!full)pumpkin(469+shift,112);
 }
 if(feast==='17 May'){
  for(let x=38;x<w-30;x+=98){
   if(!full&&x>340+shift)break;
   for(let j=0;j<54;j++)px(x+j,2+Math.round(Math.sin(j/17)*4),1,1,'#eccc9f');
   for(const j of [4,22,40])sprite(x+j,j===22?6:4,[
    'rrwBwrrrrrr','rrwBwrrrrrr','wwwwwwwwwww','BBBBBBBBBBB','wwwwwwwwwww','rrwBwrrrrrr','rrwBwrrrrrr']);
  }
  for(const x of [17,...pots]){
   sprig(x,69,-1,29);sprig(x,67,1,23);sprig(x,61,0,24);ribbon(x,57);
  }
 }
}

// What the robots wear and what stands around them. Everything follows the season and the feast by itself.
const swap=(rows,map)=>rows.map(row=>[...row].map(c=>map[c]||c).join(''));
const wear=[['r','O'],['t','a'],['v','B'],['R','r'],['l','G'],['p','v']]; // light and dark cloth, one pair for each robot
function hat(kind,x,i){
 const [C,D]=wear[i],m={C,D},put=(y,rows)=>sprite(x-11,y,swap(rows,m));
 if(kind==='knit')put(54,['          kkk','         kWWwk','         kWwwk','      kkkkkkkkkk','    kkCCCCCCCDDDkk','   kCCCWCCCWCCCWDDk','   kCWCWCWCWCWCWDWk','  kkkkkkkkkkkkkkkkkk','  kWwWwWwWwWwWwWwWwk','  kwwwwwwwwwwwwwwwwk','   kkkkkkkkkkkkkkkk']);
 if(kind==='straw')put(56,['       kkkkkkkk','      kYYYYyyyok','     kYYyYyyyyook','     kYyyyyYyyook','     kCCCCCCCCDDk','  kkkkkkkkkkkkkkkkkk',' kYYYYyyYyyyyYyyyoook',' kkooooooooooooooookk','   kkkkkkkkkkkkkkkk']);
 if(kind==='cap')put(57,['      kkkkkkkkk','    kkCCCCCCDDDkk','   kCCWWCCCCDDDDDk','   kCCWWCCCCDDDDDk','   kCCCCCCCCDDDDDk','   kkkkkkkkkkkkkkkkkkkk','   kDDDDDDDDDDDDDDDDDDk','    kkkkkkkkkkkkkkkkkkk']);
 if(kind==='shades')put(61,['  kkkkkkkkkkkkkkkkkk','  kasskkkkkkkkassakk','  kaaaakkk kkkaaaakk','   kkkkkk    kkkkkk']);
 if(kind==='rain')put(55,['       kkkkkkkk','      kYYyyyyook','     kYYyyyyyyook','    kYYyyyyyyyyook','    kYyyyyyyyyyook','   kyyyyyyyyyyyyook','  kkkkkkkkkkkkkkkkkk','kkYyyyyyyyyyyyyyyyyokk','koooooooooooooooooooook',' kkkkkkkkkkkkkkkkkkkkk']);
 if(kind==='tweed')put(58,['      kkkkkkkkkk','   kkkOowOowOowOkkk','  kOowOOowOOowOOowOk','  kowOOowOOowOOowOOkk','  kkkkkkkkkkkkkkkkkkkk','    kOOOOOOOOOOOOOOOOk','     kkkkkkkkkkkkkkkk']);
 if(kind==='flowers'){
  px(x-10,63,20,2,'#2f7a48');
  [['p',-9],['W',-4],['y',1],['p',6]].forEach(([c,a],n)=>sprite(x+a-1,60+n%2,swap([' cc ','ccyc','cycc',' cc '],{c,y:c==='y'?'o':'y'})));
 }
 if(kind==='ears')put(47,['     kkk     kkk','    kWWWk   kWWWk','    kWpWk   kWpWk','    kWpWk   kWpWk','    kWpWk   kWpWk','    kWpWk   kWpWk','    kWpWk   kWpWk','    kWpWk   kWpWk','    kWpWk   kWpWk','     kWWWk kWWWk','     kWWWk kWWWk','   kkkkkkkkkkkkkkk','  kpppppppppppppppk','  kkkkkkkkkkkkkkkkk']);
 if(kind==='witch')put(45,['              kk','            kkvk','           kvvk','          kvvvk','         kvvvvk','         kvvvvBk','        kvvvvvBk','        kvvvvvBBk','       kvvvvvvBBk','       kooYYYYook','       kooYooYook','       kooYYYYook','  kkkkkkkkkkkkkkkkkkk',' kvvvvvvvvvvvvvvvBBBBk','kvvvvvvvvvvvvvvvvBBBBBk','kkkkkkkkkkkkkkkkkkkkkkk']);
 if(kind==='tophat')put(47,['      kkkkkkkkkkk','      kLNNNNNNNNk','      kLNNNNNNNNk','      kLNNNNNNNNk','      kLNNNNNNNNk','      kLNNNNNNNNk','      kLNNNNNNNNk','      kLNNNNNNNNk','      kCCCCCCCDDk','      kCCCCCCCDDk','  kkkkkkkkkkkkkkkkkkk','  kLLNNNNNNNNNNNNNNNk','  kkkkkkkkkkkkkkkkkkk']);
 if(kind==='party')put(46,['          YY','         YyyY','          yy','         kkkk','         kCCk','        kCWWCk','        kWWCCk','       kWCCCCWk','       kCCCCWWk','      kCCCWWCCCk','      kCCWWCCCCk','     kCWWCCCCWWCk','     kWWCCCCWWCCk','    kWCCCCWWCCCCWk','    kCCCWWCCCCWWCk','   kkkkkkkkkkkkkkkk','   kYyYyYyYyYyYyYyk','    kkkkkkkkkkkkkk']);
}
Object.assign(dyes,{N:'#4b4a82',L:'#a3a2d8'}); // evening cloth
function clothes(kind,x,i,working){
 const [c,d]=wear[i].map(k=>dyes[k]),hand=working?85:86;
 if(kind==='scarf'){
  px(x-10,80,20,5,ink);px(x-9,81,18,3,c);for(let a=-8;a<9;a+=5)px(x+a,81,2,3,'#fff4d7');
  px(x-8,84,6,7,ink);px(x-7,84,4,5,c);px(x-7,86,4,1,'#fff4d7');px(x-7,89,1,1,c);px(x-5,89,1,1,c);
  px(x-12,hand,5,5,c);px(x-12,hand,4,1,'#fff4d7');px(x+8,hand,3,5,c); // mittens
 }
 if(kind==='jumper'){
  px(x-7,83,14,7,'#b3283d');for(let a=-7;a<7;a+=4){px(x+a,84,2,1,'#fff4d7');px(x+a+1,85,2,1,'#fff4d7')}
  px(x-7,87,14,1,'#3b985b');px(x-7,82,14,1,'#fff4d7');
 }
 if(kind==='beach'){
  px(x-7,83,14,7,d);px(x-7,83,14,1,c);
  for(const [a,b,k] of [[-6,84,'#ffca43'],[-2,86,'#ff91ab'],[3,84,'#fff4d7'],[-5,88,'#fff4d7'],[2,88,'#ffca43']]){px(x+a,b,2,2,k);px(x+a+2,b+1,1,1,'#97d353')}
  px(x-1,83,2,3,'#fff4d7');
 }
 if(kind==='lei')for(let a=-8;a<9;a+=3){const y=82+Math.round(4-a*a/18);disc(x+a,y,1,['#ff5153','#ffca43','#ff91ab','#fff4d7'][Math.abs(a)%4])}
 if(kind==='mac'){
  px(x-8,82,16,8,ink);px(x-7,83,14,7,'#ffca43');px(x-7,83,3,7,'#fff98a');px(x,83,1,7,'#ef802e');px(x+2,85,1,1,ink);px(x+2,88,1,1,ink);
  px(x-12,hand,5,2,'#ffca43');
 }
 if(kind==='bow'){sprite(x-5,82,swap(['CC     CC','CCC k CCC','CCCkCkCCC','CCC k CCC','CC     CC'],{C:wear[i][0]}))}
 if(kind==='suit'){
  const [cloth,lapel,tie]=[['#3a3966','#8483bd','#ff5153'],['#8a2a50','#d0587f','#ffca43'],['#245a86','#5fa3cc','#ffca43']][i%3];
  px(x-11,81,22,9,ink);px(x-10,82,20,8,cloth);px(x-10,82,20,1,lapel); // shoulders and sleeves
  for(let k=0;k<7;k++){const a=Math.max(0,3-Math.floor(k/2));px(x-a-2,83+k,2*a+5,1,lapel);px(x-a,83+k,2*a+1,1,'#fff')}
  for(const [a,w,h] of [[-4,3,4],[2,3,4],[-1,3,2]])px(x+a,a===-1?83:82,w,h,tie);px(x,83,1,2,ink);
  px(x+6,85,3,1,'#fff');px(x+7,84,1,1,'#fff');
  for(const a of [-13,9]){px(x+a,hand-1,5,5,ink);px(x+a+1,hand,3,3,colours[i][0]);px(x+a+1,hand-1,3,1,'#fff')} // hands and cuffs
 }
 if(kind==='apron'){px(x-6,83,12,7,'#3b985b');px(x-6,83,12,1,'#97d353');px(x-3,86,6,3,'#16584f');px(x-2,85,1,3,'#ffca43');px(x+1,84,1,4,'#fff4d7')}
 if(kind==='cape'){px(x-10,81,20,2,ink);px(x-9,82,18,2,'#8b5cbe');px(x-9,84,3,6,'#8b5cbe');px(x+6,84,3,6,'#8b5cbe');disc(x,83,1,'#ffca43')}
 if(kind==='rosette'){sprite(x-7,82,['rwB','rwB',' rwB','  rB']);sprite(x-6,81,[' rrr','rwwwr','rwBwr','rwwwr',' rrr'])}
}
const looks={
 Winter:[['knit','scarf'],['knit','jumper']],Spring:[['flowers','bow'],['straw','apron'],['cap','bow']],
 Summer:[['straw','beach'],['shades','beach'],['cap','lei']],Autumn:[['rain','mac'],['tweed','scarf']],
 Christmas:[['','scarf'],['','jumper']],'New Year':[['tophat','suit'],['party','suit'],['tophat','suit']],Easter:[['ears','bow'],['flowers','apron']],Halloween:[['witch','cape']],'17 May':[['straw','rosette'],['flowers','rosette']]
};
function dress(s,x,i,working,j){
 const set=looks[s.feast]||looks[s.season];if(!set)return;
 const [on,body]=set[j%set.length];
 clothes(body,x,i,working);
 if(s.feast==='Christmas')cap(x);else hat(on,x,i);
}
// Things that turn or twinkle, only while the mouse is over the room.
let lively=[];
function fan(x,y,turn=0){
 disc(x,y,8,ink);disc(x,y,7,'#d9f3f5');disc(x,y,6,'#7fb9c9');
 for(let k=0;k<3;k++)for(let r=1;r<6;r++)for(const w of [0,.35]){
  const a=turn+k*Math.PI*2/3+w+r*.09;px(x+Math.round(Math.cos(a)*r),y+Math.round(Math.sin(a)*r),1,1,r>3?'#eafcff':'#2a6f86');
 }
 for(const [a,b] of [[-5,-5],[5,-5],[-5,5],[5,5]])px(x+a,y+b,1,1,'#fff');
 px(x-1,y-1,3,3,'#ff5153');px(x-1,y-1,1,1,'#ffd9c9');
}
// On the desk, where the plain mug stands, and on top of the screen. Never over a face or a screen.
function onDesk(s,x,j){
 const {season,feast}=s,l=x-21,mug=(c,d)=>{px(l,81,10,9,ink);px(l+1,82,8,7,c);px(l+1,82,8,2,d);px(l-2,84,3,4,ink)},steam=()=>{for(const a of [2,6]){px(l+a,77,1,2,'#ffffffa0');px(l+a+1,74,1,3,'#ffffff80')}};
 const top=(rows)=>sprite(x+17,66-rows.length,rows);
 if(!season)return;
 if(feast==='17 May'){px(l+3,70,1,13,'#eccc9f');sprite(l+4,70,['rrwBwrrrr','rrwBwrrrr','wwwwwwwww','BBBBBBBBB','wwwwwwwww','rrwBwrrrr','rrwBwrrrr']);if(j%2)top(['   ppp','  pwppp','  ppppp','  kykyk','   yyy','    y']);return}
 if(feast==='New Year'){sprite(l,76,['kYYYYk','kyWyyk','kyyWyk',' kyyk','  ks','  ks','  ks','  ks','  ks','  ks','  ks','  ks',' ssss','ssssss']);top(j%2?[' R  t  y','y R t p ',' t yR p ','kkkkkkkk']:['  YYYYY',' YkkkkkY',' YkWkkkY',' YkWWWkY',' YkkkkkY','  YYYYY']);return}
 if(feast==='Halloween'){px(l-1,83,13,7,ink);px(l,84,11,5,'#8b5cbe');for(const [a,c] of [[1,'#ef802e'],[4,'#97d353'],[7,'#ff91ab']])px(l+a,81,3,3,c);top(j%2?['  WWWW',' WWWWWW',' WkWWkW',' WWWWWW',' WWkkWW',' WWWWWW',' W WW W']:['k      k','kk kk kk','kkkkkkkk','kkYkkYkk',' kkkkkk','  k  k']);return}
 if(feast==='Easter'){px(l-1,81,12,9,ink);px(l,82,10,7,'#a5673f');disc(l+4,84,4,ink);disc(l+4,84,3,'#ef802e');px(l+3,82,1,1,'#fff98a');px(l+5,80,3,1,'#3b985b');top(j%2?['   yy','  yyyy','  ykyyo','yyyyyy',' yyyyy']:['   kk','  kppk',' kpWppk',' kWWWWk',' kppppk','  kkkk']);return}
 if(season==='Winter'){mug(j%2?'#c82842':'#287989','#71374a');px(l+2,80,3,2,'#fff');px(l+6,80,2,2,'#ffd9e2');steam();top(feast?['    y','   GGG','   lGG','  GGRGG','  GyGGG',' GGGGRGG','    O']:j%2?['  kkkk','  kkkk',' kkkkkk','  WkWk','  WWoo','  WWWW',' RRRRR',' WWWWWW',' WWkWWW','  WWWW']:['   s','   s   ','  sWs','s sWs s',' sWWWs','s sWs s','  sWs']);return}
 if(season==='Spring'){mug('#97d353','#16584f');px(l+4,75,1,7,'#3b985b');sprite(l+2,71,[' ppp','ppypp',' ppp']);top(j%2?['   ss','  sssk','  sssyy','aasss','  sws','   y']:['pp   pp','ppp ppp',' ppkpp','  pkp',' pp pp']);return}
 if(season==='Summer'){
  px(x-22,80,3,10,ink);px(x-21,80,1,9,'#d9f3f5');px(x-26,88,11,3,ink);px(x-25,88,9,1,'#d9f3f5');fan(x-21,76,j);lively.push(n=>fan(x-21,76,n*.7+j));
  top(j%3===0?['   yyy','  yyyyy','  ykyyoo','y yyyy','yyyyyyy',' yyyyy']:j%3===1?['  pppp',' ppWppp',' pppppp',' kykyyk','  kyyk','   yy']:['  G  G','G G G G','GGlGGlG','  GlG G','  GlGGG','  GlG','  OOO']);return}
 if(season==='Autumn'){mug('#ef802e','#bd482c');steam();top(j%2?['   kk','  OOOOO',' OOOOOOO','  ooooo','  ooyoo','   ooo','    o']:['   RRR','  RRWRR',' RWRRRRR','   www','   www','   www'])}
}
// Along the window sills
function onSill(s,x,j){
 const {season,feast,xmas}=s;if(!season)return;
 if(feast==='New Year'){ // sparklers in a gold pot
  px(x+9,53,7,4,'#ef802e');px(x+9,53,7,1,'#fff98a');
  for(const [a,h] of [[-6,6],[0,10],[6,7]]){for(let k=0;k<h;k++)px(x+12+Math.round(a*k/h),53-k,1,1,'#d9d9ee');const X=x+12+a,Y=52-h;glow(X,Y,5,'#ffe37426');for(const [q,w] of [[-3,0],[3,0],[0,-3],[0,3],[-2,-2],[2,2],[2,-2],[-2,2]])px(X+q,Y+w,1,1,'#fff98a');px(X-1,Y-1,3,3,'#fff')}
  return}
 if(xmas){ // a candle arch, as in many Norwegian windows
  for(let k=0;k<7;k++){const a=x+k*4,y=54-[0,3,5,6,5,3,0][k];px(a,y,2,57-y,'#fff4d7');px(a,y-2,2,2,'#ffca43');px(a,y-3,1,1,'#fff98a');glow(a,y-2,4,'#ffbd4526')}
  px(x-1,56,28,2,'#bd482c');return}
 if(feast==='Easter'){for(const [a,c] of [[0,'p'],[9,'t'],[18,'y']])sprite(x+a,51,swap(['  cc',' cWcc',' cccc','wcwcwc','cwcwcw',' cccc'],{c}));return}
 if(feast==='Halloween'){for(const a of [1,14]){glow(x+a+3,53,7,'#ff9c1c22');sprite(x+a,49,['    g','  oogo',' oooooo',' okookoo',' ooyyooo',' okkkkoo','  ooooo'])}return}
 if(season==='Winter')for(const a of [2,9,16]){const h=a===9?7:5;px(x+a,57-h,3,h,'#fff4d7');px(x+a+1,55-h,1,2,'#ffca43');glow(x+a+1,55-h,5,'#ffbd4526')}
 if(season==='Spring')for(let k=0;k<4;k++){const a=x+k*7;px(a,53,5,4,'#bd482c');px(a,53,5,1,'#ef802e');px(a+2,49-k%2,1,4,'#3b985b');px(a,49-k%2,2,1,'#97d353');px(a+3,48,2,1,'#97d353');if(k%2)disc(a+2,47,1,'#ffca43')}
 if(season==='Summer'){sprite(x,50,['  pwp',' pwpwp','pwpwpwp','pwpwpwp',' wwwww']);sprite(x+10,49,['   o','  ooo','ooooooo',' ooooo',' oo oo']);sprite(x+19,47,['  ppp',' ppppp',' ppppp',' yyyyy','  yoy','   y'])}
 if(season==='Autumn'){for(const a of [0,8]){sprite(x+a,50,['  g',' RRRR','RWRRRr','RRRRRr',' RRrr'])}sprite(x+17,48,[' wwww','kkkkkk','sOOOOs','sOwwOs','sOOOOs','ssssss'])}
}
function bunting(w,colours,full){for(let x=2;x<w-6;x++){const y=3+Math.round(5*Math.abs(Math.sin((x-12)*Math.PI/50)));px(x,y,1,1,'#eccc9f');if(x%12===2)for(let k=0;k<7;k++)px(x+Math.floor(k/2),y+1+k,8-2*Math.floor(k/2),1,colours[Math.floor(x/12)%colours.length])}}
function balloons(x,list){list.forEach((c,k)=>{const a=x+[-7,0,7][k],y=[52,45,53][k];for(let j=0;j<34;j++)px(Math.round(a+(x-a)*j/34),y+6+j,1,1,'#eccc9f');disc(a,y,6,ink);disc(a,y,5,dyes[c]);px(a-3,y-3,2,2,'#ffffffc0')})}
// Bigger things in the gaps between the desks, and by the sofa. Behind the robots and the desks.
function around(s,full,w){
 const {season,feast,xmas}=s,{shift}=L;if(!season)return;
 const gaps=[126,224,322],floor=[116,214,312];let sofa=!full; // gaps: leaning beside a plant. floor: in front of it
 for(let j=0;j<L.desks;j++)onSill(s,(full&&j||j?141+98*(j-1):40)+22,j);
 const skis=x=>{for(const [a,c] of [[0,'#ff5153'],[5,'#ff5153']]){px(x+a-1,46,4,48,ink);px(x+a,47,2,46,c);px(x+a,60,2,3,'#fff4d7');px(x+a,44,2,3,c)}px(x+10,54,1,40,'#eccc9f');px(x+8,89,5,1,ink)};
 const boots=(x,c)=>{for(const a of [0,8]){px(x+a,99,6,9,ink);px(x+a+1,100,4,7,c);px(x+a+4,105,5,4,ink);px(x+a+4,106,4,2,c);px(x+a+1,100,4,1,'#ffffffa0')}};
 const gift=(x,y,a,b)=>{px(x,y,14,12,ink);px(x+1,y+1,12,10,a);px(x+6,y+1,2,10,b);px(x+1,y+5,12,2,b);px(x+3,y-2,3,2,b);px(x+8,y-2,3,2,b)};
 const things=()=>{
 if(feast==='Christmas'){gift(floor[0]-7,99,'#287989','#fff98a');gift(floor[1]-7,100,'#8b5cbe','#ff91ab');gift(floor[2]-7,99,'#c82842','#fff4d7');if(sofa)gift(462+shift,104,'#3b985b','#ff5153')}
 else if(feast==='New Year'){balloons(gaps[0]+2,['y','W','k']);balloons(gaps[2]-2,['W','y','L']);sprite(floor[1]-8,92,['      kk','      ky','     kGGk','     kGGk','    kGlGGk','    kGYYGk','   kGGYYGGk','  kssWsssWsk',' kkkkkkkkkkkk',' kWssssssaak','kkWssssssaakk','k WssssssaA k','  kWssssaak','  kkkkkkkkk']);for(let n=0;n<60;n++)px((n*83)%w,98+(n*37)%34,2,1,['#ffca43','#fff','#fff98a','#b9b8dd'][n%4])}
 else if(feast==='Easter'){bunting(w,['#ffca43','#fff98a','#97d353']);skis(gaps[1]-2);sprite(floor[0]-8,99,['    kkkkkkk','   k       k','   k       k',' p k t y p k v','kptkttyypptkvvk','kOoOoOoOoOoOoOk','koOoOoOoOoOoOok',' kOoOoOoOoOoOk','  kkkkkkkkkkk'])}
 else if(feast==='Halloween'){bunting(w,['#ef802e','#211d36','#8b5cbe']);
  px(gaps[1]+4,44,2,44,'#bb6150');sprite(gaps[1]-1,86,['   kkkkkk','  kyoyoyk','  yoyoyoy',' yoyoyoyoy',' oyoyoyoyo','oyoyoyoyoyo']);
  for(let r=6;r<30;r+=6)for(let a=0;a<=r;a++)px(w-1-a,Math.round(Math.sqrt(r*r-a*a)),1,1,'#ffffff70');for(let a=0;a<28;a++){px(w-1-a,a,1,1,'#ffffff70');px(w-1-a,Math.floor(a/3),1,1,'#ffffff50')}
  for(const [x,y] of [[118,34],[216,26],[318,36]])sprite(x-6,y,['kk         kk','kkkk k k kkkk',' kkkkkkkkkkk','  kkkYkYkkk','    kkkkk','     k k'])}
 else if(feast==='17 May'){balloons(gaps[0]+2,['R','W','B']);balloons(gaps[2]-2,['B','R','W'])}
 else if(season==='Winter'){skis(gaps[0]);boots(floor[1]-7,'#bd482c');sprite(floor[2]-9,98,['                kk','kkkkkkkkkkkkkkkk k','kRRRRRRRRRRRRRRk k','kkkkkkkkkkkkkkkkkk','  k   k    k  k','kkkkkkkkkkkkkkkkkk',' oooooooooooooooo']);for(let x=0;x<w;x+=26)px(x+6,0,1,5+x%5,'#d7f7ff90')}
 else if(season==='Spring'){bunting(w,['#ff91ab','#97d353','#fff4d7','#aeeaff']);sprite(floor[0]-8,99,['     kkkkk','    k     k','   kkkkkkkkk   kk','   kttttttak  kak','kk kttttttak kak','kaakttttttakkak','kkakttttttakak','  kkttttttakk','   kttttttak','   kkkkkkkkk']);boots(floor[1]-7,'#3b985b');for(const [x,y,c] of [[118,28,'p'],[216,36,'y'],[322,24,'s']])sprite(x,y,swap(['cc   cc','ccc ccc',' cckcc','  ckc',' cc cc'],{c}))}
 else if(season==='Summer'){bunting(w,['#ff5153','#ffca43','#53dcca','#fff4d7']);
  const b=gaps[0]+1;for(let k=0;k<52;k++){const r=Math.round(5*Math.sin((k+3)/55*Math.PI))+1;px(b-r-1,43+k,2*r+3,1,ink);px(b-r,43+k,2*r+1,1,k%17>13?'#fff4d7':'#53dcca');px(b,43+k,1,1,'#fff4d7')}
  const beach=(x,y)=>{disc(x,y,8,ink);disc(x,y,7,'#fff4d7');for(let dy=-6;dy<=6;dy++){const q=Math.floor(Math.sqrt(49-dy*dy));px(x-q,y+dy,Math.max(1,Math.floor(q*.55)),1,'#ff5153');px(x+Math.floor(q*.2),y+dy,Math.max(1,Math.floor(q*.5)),1,'#53a0e8')}px(x-1,y-7,3,2,'#ffca43')};beach(floor[1],104);
  sprite(floor[2]-7,104,['kkkkkk   kkkkkk','kttRtk   kttRtk','kRtRtk   kRtRtk','kttttk   kttttk','kkkkkk   kkkkkk']);
  if(sofa){ctx.save();ctx.translate(shift,0);px(452,110,42,14,ink);px(453,111,40,12,'#53a0e8');px(455,113,36,8,'#aeeaff');px(453,111,40,2,'#fff4d7');for(let a=0;a<38;a+=8)px(454+a,111,4,2,'#ff5153');sprite(466,106,['   yyy','  ykyyoo','  yyyy','yyyyyyy',' yyyyy']);ctx.restore()}}
 else if(season==='Autumn'){for(let x=3;x<w-6;x+=9)leaf(x,2+Math.round(5*Math.abs(Math.sin((x-12)*Math.PI/50))),['#de5123','#fba52c','#b6332c','#ffca43'][(x/9|0)%4]);
  boots(floor[0]-7,'#ffca43');const u=gaps[1]+3;px(u,46,2,8,ink);for(let k=0;k<40;k++){const r=Math.round(4*(1-Math.abs(k-13)/30));px(u-Math.max(0,r)-1,54+k,2*Math.max(0,r)+4,1,ink);px(u-Math.max(0,r),54+k,2*Math.max(0,r)+2,1,k%8<4?'#c82842':'#ff5153')}
  sprite(floor[2]-8,99,['     kkkkkkk','    k       k','   kRRkRRkRRk','  kRWRRWRRWRRk','kkkkkkkkkkkkkkkk','koOoOoOoOoOoOook',' kOoOoOoOoOoOok',' koOoOoOoOoOook','  kkkkkkkkkkkk']);
  if(sofa)for(let n=0;n<26;n++)leaf(446+shift+(n*17)%40,112+(n*7)%12-Math.round(6*Math.sin(((n*17)%40)/40*Math.PI)),['#de5123','#fba52c','#b6332c'][n%3])}
 };things();
 // More desks: the same things once more in the gaps further on, as far as there are desks.
 sofa=false;for(let from=390,k=1;from+20<98*L.desks+4;from+=294,k++){ctx.save();ctx.beginPath();ctx.rect(from,17,Math.min(294,98*L.desks+4-from),121);ctx.clip();ctx.translate(294*k,0);things();ctx.restore()}
}
// New Year's Eve: gold instead of green, a champagne tower where the tree stood, a mirror ball and the new year in balloons.
const digits=['111101101101111','010110010010111','111001111100111','111001011001111','101101111001001','111100111001111','111100111101111','111001010010010','111101111101111','111101111001111'];
function mirror(x,turn=0){
 px(x,0,1,18,'#b9b8dd');disc(x,26,9,ink);
 for(let dy=-8;dy<=8;dy++){const q=Math.floor(Math.sqrt(68-dy*dy));for(let a=-q;a<=q;a++)px(x+a,26+dy,1,1,dy%3===0||(a+30)%3===0?'#777fae':['#dfe6ff','#aab6e6','#fff','#ffe99a','#c9b3ff'][(Math.floor((a+30)/3)*2+Math.floor((dy+9)/3)*3+turn)%5])}
}
function gala(s,full,w){
 const half=Math.floor(L.desks/2)-2,X=246+98*half+(half>0); // the year hangs in the middle, a ball from every other lamp
 for(let x=2;x<w-3;x++){if(x>X-5&&x<X+40)continue;const y=2+Math.round(5*Math.abs(Math.sin((x-12)*Math.PI/50)));px(x,y,1,2,x%4<2?'#ffca43':'#fff98a');if(x%10===0){px(x-1,y+2,3,3,x%20?'#fff':'#ffca43');px(x,y+5,1,1,'#fff98a')}}
 for(const x of row(214,196,98*L.desks-100)){
  for(const [a,b,c] of [[-19,38,'#fff98a'],[-13,48,'#c9b3ff'],[16,42,'#dfe6ff'],[20,30,'#ffd0de'],[-20,20,'#dfe6ff'],[11,54,'#fff98a']])px(x+a,b,2,2,c);
  mirror(x);lively.push(n=>mirror(x,Math.floor(n/3)));
 }
 const year=s.newYear;
 [...String(year)].forEach((n,k)=>{
  const cells=[...digits[n]].map((on,c)=>on==='1'&&[X+k*10+c%3*2,1+Math.floor(c/3)*2+k%2]).filter(Boolean);
  for(const [a,b] of cells)px(a-1,b-1,4,4,ink);for(const [a,b] of cells){px(a,b,2,2,'#ffca43');px(a,b,1,1,'#fff98a')}
 });
 // The tower: fifteen glasses on a white cloth.
 px(0,89,38,17,ink);px(1,90,36,15,'#fff4d7');px(1,90,36,2,'#fff');for(let a=3;a<36;a+=6)px(a,93,2,12,'#dccfc6');px(1,103,36,2,'#ffca43');
 glow(18,70,22,'#ffe37414');
 for(let row=0;row<5;row++)for(let k=0;k<5-row;k++)sprite(18-(5-row)*7/2+k*7+.5|0,82-row*8,['kkkkkkk','kYYWYyk','kyyyyyk',' kyyyk','  ksk','  ksk',' ksssk',' kkkkk']);
 star(18,45,4);
}
// The cat joins in. Its head is ten wide at 420, its forehead at 108 (drawn moved, see paint).
function catWears(s){
 if(!s.season)return;const on=(x,rows)=>sprite(x,109-rows.length,rows);
 if(s.feast==='Christmas')on(418,['     kkkk','   kkRRRkk','  kRRRRrrkWk','  kRRRrrrkWk',' kWWWWWWWWk']);
 else if(s.feast==='New Year'){on(419,['  kkkkkkk','  kLNNNNk','  kLNNNNk','  kyyyyyk',' kkkkkkkkk']);sprite(422,115,['kk  kk','kkRRkk','kk  kk'])}
 else if(s.feast==='Halloween')on(419,['      kk','     kvk','    kvvk','   kvvvk','   kooYk','kkkkkkkkkkk']);
 else if(s.feast==='Easter')on(420,[' kk   kk','kWpk kpWk','kWpk kpWk','kWpk kpWk',' kWk kWk']);
 else if(s.season==='Summer')sprite(419,110,['kkkkkkkkkkkk',' kaskk kaskk','  kk    kk']);
 else if(['Winter','Autumn'].includes(s.season)){px(419,115,12,3,'#ff5153');for(const a of [421,425,429])px(a,115,1,3,'#fff4d7')}
 else on(419,['  pp yy ww','  pppyywww']);
}

// The room itself, small rectangles like everything else here, so that it fits any width. The wall ends at 84; below it is
// floor. Windows, plants, lamps and desks stand where the layout says.
const wood=['#c07a45','#b8713f','#c98450','#b06a3c'],some=(n)=>Math.abs(Math.floor(Math.sin(n*12.9898)*43758.5));
function wall(w){
 px(0,0,w,84,'#48507c');px(0,0,w,6,'#2f345a');px(0,6,w,1,'#6f78a8');px(0,7,w,1,'#353b66');
 for(let x=0;x<w;x+=14){px(x,8,1,52,'#3d446e');px(x+1,8,1,52,'#535c8b')}
 for(let n=0;n<w/9;n++)px(some(n)%w,10+some(n+70)%48,1,2,'#3f4670');
 px(0,60,w,2,'#e0a061');px(0,62,w,1,ink);px(0,63,w,17,'#7d4a4d');
 for(let x=3;x<w;x+=20){px(x,65,16,12,'#663a45');px(x,65,16,1,'#50303d');px(x,65,1,12,'#50303d');px(x+1,76,15,1,'#a4675a')}
 px(0,80,w,3,'#a4675a');px(0,80,w,1,'#c98a68');px(0,83,w,1,ink);
}
function floor(w,h){
 px(0,84,w,h-84,wood[0]);
 for(let y=84,r=0;y<h;y+=9,r++){
  for(let x=-(some(r+3)%46),k=0;x<w;x+=46,k++){px(x,y,46,8,wood[some(r*31+k)%4]);px(x,y,1,8,'#8a4d31');px(x+1,y,45,1,'#dc9c63');for(let n=0;n<3;n++)px(x+4+some(r*7+k*13+n)%34,y+2+n*2,5+some(k+n)%6,1,'#a86237')}
  px(0,y+8,w,1,'#8a4d31');
 }
 px(0,84,w,2,'#7a432f'); // the shade under the wall
}
function windowFrame([l,b,c,r]){
 px(l-6,12,r-l+12,48,ink);px(l-5,13,r-l+10,46,'#d8955b');px(l-5,13,r-l+10,1,'#ffcf8f');px(l-2,16,r-l+4,42,'#5c3440');
 px(b,17,3,39,'#d8955b');px(c,17,3,39,'#d8955b');px(b,17,1,39,'#ffcf8f');px(c,17,1,39,'#ffcf8f');px(l,28,r-l,2,'#d8955b');px(l,28,r-l,1,'#ffcf8f');
 for(const [x,side] of [[l-9,1],[r+3,-1]]){ // curtains, tied back
  px(x,11,6,40,ink);px(x+1,12,4,38,'#c9566b');px(x+(side>0?1:4),12,1,38,'#ef8d92');px(x+(side>0?4:1),13,1,36,'#963c58');px(x+1,37,4,2,'#ffca43');
 }
 px(l-11,9,r-l+22,3,ink);px(l-10,10,r-l+20,1,'#ffca43');px(l-9,57,r-l+18,4,ink);px(l-8,57,r-l+16,2,'#ffcf8f');px(l-8,59,r-l+16,1,'#b56f45');
}
function lamp(x){
 px(x,0,1,14,ink);px(x-2,13,5,3,ink);px(x-1,14,3,2,'#ffca43');
 for(let k=0;k<8;k++){const q=2+Math.floor(k*.8);px(x-q-1,16+k,2*q+3,1,ink);px(x-q,16+k,2*q+1,1,'#2f8f86');px(x-q,16+k,2,1,'#74d9c4')}
 px(x-8,24,17,2,ink);px(x-7,24,15,1,'#74d9c4');
}
function plant(x){
 px(x-10,96,20,2,'#0000002e');
 for(const [a,b,n,c] of [[-1,62,20,'#2f8f5b'],[-6,67,14,'#24745a'],[5,66,15,'#24745a'],[-10,72,8,'#2f8f5b'],[9,72,8,'#2f8f5b']]){
  px(x+a-3,b+1,7,n-3,ink);px(x+a-2,b,5,n-1,ink);px(x+a-2,b+1,5,n-3,c);px(x+a-1,b+1,1,n-4,'#8fd36b');
 }
 px(x-7,77,14,6,ink);px(x-6,77,12,5,'#1c5f4a');px(x-4,78,2,3,'#2f8f5b');px(x+2,78,2,3,'#2f8f5b');
 px(x-8,82,16,13,ink);px(x-7,83,14,11,'#e2e4f2');px(x-7,83,14,2,'#ffffff');px(x-7,88,14,2,'#5c78c9');px(x+4,85,3,9,'#b9bddb');px(x-6,95,12,2,ink);
}
function shelf(x){ // books and a globe, beside the first desk
 px(x,30,27,31,ink);px(x+1,31,25,29,'#8f5540');px(x+2,32,23,12,'#432a3b');px(x+2,47,23,12,'#432a3b');px(x+1,44,25,2,'#d8955b');
 [['#5c78c9',9],['#ffca43',7],['#c9566b',10],['#74d9c4',8],['#e2e4f2',9],['#ef802e',6]].forEach(([c,h],k)=>{px(x+3+k*3,44-h,2,h,c);px(x+3+k*3,45-h,2,1,ink)});
 disc(x+8,52,4,'#5c78c9');px(x+6,50,3,2,'#97d353');px(x+9,53,2,2,'#97d353');px(x+6,57,5,2,'#ffca43');[['#8b5cbe',9],['#97d353',7],['#ff91ab',8]].forEach(([c,h],k)=>px(x+15+k*3,59-h,2,h,c));
}
function chair(x){
 px(x-10,105,20,3,'#0000002e');px(x-1,98,3,7,ink);px(x-9,103,19,3,ink);px(x-8,103,17,1,'#777fae');
 px(x-11,93,23,6,ink);px(x-10,94,21,4,'#5c78c9');px(x-9,72,19,20,ink);px(x-8,73,17,18,'#3e549b');px(x-8,73,17,2,'#86a0e6');px(x-6,77,13,10,'#4a63b3');px(x-1,91,3,3,ink);
}
// Letters of three by five for the sign over the game.
const PLAY={P:'111101111100100',L:'100100100100111',A:'010101111101101',Y:'101101010010010'};
function corner(x){ // a game, a clock, a coffee machine, and the sofa on its rug
 px(x+3,16,30,11,ink);px(x+4,17,28,9,'#8b5cbe');px(x+4,17,28,1,'#c9a4f0');[...'PLAY'].forEach((c,k)=>[...PLAY[c]].forEach((on,n)=>{if(on==='1')px(x+9+k*5+n%3,19+Math.floor(n/3),1,1,'#fff98a')}));
 px(x+1,90,36,3,'#0000002e');px(x+2,31,32,60,ink);px(x+3,32,30,58,'#2f8f86');px(x+3,32,3,58,'#74d9c4');px(x+30,32,3,58,'#1f6560');
 px(x+7,36,22,20,ink);px(x+8,37,20,18,'#1b2147');px(x+10,39,2,2,'#ffca43');px(x+16,40,2,2,'#ff91ab');px(x+22,39,2,2,'#ffca43');px(x+13,45,10,1,'#74d9c4');px(x+17,50,3,3,'#97d353');px(x+16,52,5,1,'#97d353');
 px(x+5,59,26,8,ink);px(x+6,60,24,5,'#e2e4f2');px(x+10,56,2,5,ink);disc(x+11,56,2,'#ff5153');px(x+19,61,3,2,'#ffca43');px(x+24,61,3,2,'#5c78c9');px(x+12,72,12,12,'#1f6560');px(x+15,75,6,2,ink);px(x+15,79,6,2,ink);
 disc(x+47,25,9,ink);disc(x+47,25,8,'#ffca43');disc(x+47,25,7,'#fff4d7');for(const [a,b] of [[0,-6],[6,0],[0,6],[-6,0]])px(x+47+a,25+b,1,1,ink);px(x+47,20,1,6,ink);px(x+47,25,4,1,'#c82842');
 px(x+39,82,20,9,ink);px(x+40,83,18,7,'#a4675a');px(x+40,48,18,35,ink);px(x+41,49,16,33,'#c9566b');px(x+41,49,16,2,'#ef8d92');px(x+44,53,10,5,'#2f345a');px(x+45,54,3,1,'#97d353');px(x+44,61,10,14,'#432a3b');px(x+47,62,4,3,'#e2e4f2');px(x+46,69,6,5,'#fff4d7');px(x+52,70,1,3,'#fff4d7');
 const a=x+54;px(a,102,88,22,ink);px(a+1,103,86,20,'#3e549b');px(a+4,106,80,14,'#5c78c9');for(let k=0;k<84;k+=6){px(a+2+k,104,3,1,'#ffca43');px(a+2+k,121,3,1,'#ffca43')}for(let k=0;k<4;k++){const c=a+14+k*20;for(let d=0;d<4;d++){px(c-d,110+d,1+2*d,1,'#fff4d7');px(c-d,116-d,1+2*d,1,'#fff4d7')}}
 px(a+2,74,84,24,ink);px(a+4,72,80,3,ink);px(a+4,73,80,18,'#e08a3c');px(a+4,73,80,2,'#ffc27a');for(const k of [30,57])px(a+k,75,1,14,'#a9582b');
 px(a+3,89,82,9,'#c9702f');px(a+10,87,68,5,'#f3a557');px(a+10,87,68,1,'#ffd59c');for(const k of [32,56])px(a+k,88,1,4,'#a9582b');
 for(const k of [1,76]){px(a+k,80,11,19,ink);px(a+k+1,81,9,17,'#e08a3c');px(a+k+1,81,9,2,'#ffc27a')}for(const k of [5,79])px(a+k,98,4,4,ink);
 sprite(a+14,78,['kkkkkkkkk','kttttttak','kttwttwak','kttttttak','kttwttwak','kaaaaaaak','kkkkkkkkk']);
}
/// Wall, floor and all that stands there when nobody is at work.
function backdrop(w,h=138,chairs=0){
 wall(w);floor(w,h);L.windows.forEach(windowFrame);shelf(0);for(const x of [15,...L.pots])plant(x);for(const x of L.lamps)lamp(x);
 if(L.sofa)corner(424+L.shift);for(let j=0;j<chairs;j++)chair(60+98*j);
}

// What stands where. A desk takes 98, and beside them is the sofa: four desks on a small page, more on a wider one. A narrow
// page scrolls along six desks without a sofa. Every pixel is square, so the shape of the room follows from this.
const near=[[40,55,77,90],[141,155,177,191],[239,253,275,289]],on=(x)=>[0,14,36,50].map((a)=>x+a),end=(shift)=>[[340,351,373,386],[503,516,538,552]].map((w)=>w.map((x)=>x+shift));
const row=(from,step,below)=>Array.from({length:Math.max(0,Math.ceil((below-from)/step))},(_,k)=>from+step*k);
function layoutOf(kind,desks){
 if(kind==='desks')return {w:604,desks:6,sofa:false,shift:0,windows:[...near,on(337),on(435),on(533)],pots:[110,208,306,404,502],lamps:[11,116,214,312,410,508],sun:[55,254,463],tall:[110,306]};
 const shift=98*(desks-4); // the last window, the sofa and the plant beside it stand this much further to the right
 return {w:578+shift,desks,sofa:true,shift,windows:[...near,...row(337,98,300+shift).map(on),...end(shift)],pots:[...row(110,98,290+shift),310+shift,566+shift],lamps:[11,...row(116,98,300+shift),...[314,412,488,574].map((x)=>x+shift)],sun:[55,254,...row(450,196,400+shift),510+shift],tall:[...row(110,196,190+shift),310+shift]};
}
// cast: [{ i, mode }] with mode work, wait or quiet. scene: from the calendar in workshop.js.
function paint(canvas,{layout,desks,cast,scene:s,dark}){
 L=layoutOf(layout,desks);ctx=canvas.getContext('2d');lively=[];
 const {w,shift}=L,full=!L.sofa;
 canvas.width=w;canvas.height=138;ctx.imageSmoothingEnabled=false;
 backdrop(w,138,L.desks);
 if(dark)px(0,0,w,138,'rgba(18,17,57,.36)');
 if(s.night)px(0,0,w,138,'#10216438');
 if(s.phase==='dusk')px(0,0,w,138,'#ff853129');
 if(s.phase==='dawn')px(0,0,w,138,'#dc92c31a');
 windowsAt(s);furnishings(s,full,w);around(s,full,w);
 if(L.sofa){ctx.save();ctx.translate(113+shift,-10);sleepingCat();catWears(s);ctx.restore()}
 for(let j=0;j<L.desks;j++){
  const a=cast[j],x=60+98*j,mode={work:'working',wait:'waiting',quiet:'quiet'}[a?.mode];
  if(a){person({x,y:84,i:a.i%6,mode});dress(s,x,a.i%6,mode==='working',j)}
  deskAt({desk:x},a?.mode==='work');onDesk(s,x,j);
 }
 const own=ctx,mine=lively;return (turn)=>{ctx=own;for(const f of mine)f(turn)}; // turns the fans a little
}
// More agents than one row of desks holds: the same wall, an aisle with the plants, and rows of desks on one big floor.
// The first row stands HALL.first lower than in the small room, each next one HALL.row lower; a desk has HALL.desk of the width.
const HALL={desk:66,row:54,first:40,seat:56};
const hallSize=(cols,rows)=>({w:cols*HALL.desk,h:HALL.first+112+HALL.row*(rows-1)});
function paintHall(canvas,{cols,rows,cast,scene:s,dark}){
 const {w,h}=hallSize(cols,rows),every=(from,step=98)=>Array.from({length:Math.ceil((w-from)/step)},(_,k)=>from+step*k).filter((x)=>x>0&&x<w-8);
 canvas.width=w;canvas.height=h;ctx=canvas.getContext('2d');lively=[];ctx.imageSmoothingEnabled=false;
 L={w,desks:0,sofa:false,shift:0,windows:every(40).filter((x)=>x+60<w).map((x)=>[0,14,36,50].map((a)=>x+a)),pots:every(110),lamps:[11,...every(116)],sun:every(55,196),tall:every(110,196)};
 backdrop(w,h);
 if(dark)px(0,0,w,h,'rgba(18,17,57,.36)');
 if(s.night)px(0,0,w,h,'#10216438');if(s.phase==='dusk')px(0,0,w,h,'#ff853129');if(s.phase==='dawn')px(0,0,w,h,'#dc92c31a');
 windowsAt(s);furnishings(s,true,w);every(62).forEach((x,j)=>onSill(s,x,j));
 for(let r=0;r<rows;r++){
  ctx.save();ctx.translate(0,HALL.first+HALL.row*r);
  px(4,104,w-8,9,r%2?'#2b4a6b55':'#6b2b4a55'); // a runner under every row
  for(let c=0;c<cols;c++){
   const j=r*cols+c,a=cast[j],x=25+HALL.desk*c,mode={work:'working',wait:'waiting',quiet:'quiet'}[a?.mode];
   if(a){person({x,y:84,i:a.i%6,mode});dress(s,x,a.i%6,mode==='working',j)}
   deskAt({desk:x},a?.mode==='work');if(a)onDesk(s,x,j);
  }
  ctx.restore();
 }
 const free=rows*cols-cast.length;if(free){ctx.save();ctx.translate(25+HALL.desk*(cols-1)-424,HALL.first+HALL.row*(rows-1)-26);sleepingCat();catWears(s);ctx.restore()} // it sleeps where nobody sits
 lively=[];return ()=>{};
}
window.smiaRoom={paint,layoutOf,HALL,hallSize,paintHall,face:(i)=>portraits[i%6]};
})();
