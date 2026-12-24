// The agents' office on the board: who holds a task now, each at a desk. It follows the date and the daylight by itself.
// The board says who is there (smiaWorkshop.show); workshop-art.js draws. While nobody can see it, nothing runs.
(() => {
'use strict';
const seasons=['Winter','Spring','Summer','Autumn'];
// Where a time zone's best known city lies, for the daylight. Nothing is asked for and nothing is sent.
const cities={
 'Europe/Oslo':[59.91,10.75],'Europe/London':[51.51,-.13],'America/New_York':[40.71,-74],'Australia/Sydney':[-33.87,151.21],
 'Asia/Tokyo':[35.68,139.69],'Asia/Singapore':[1.35,103.82],'Africa/Johannesburg':[-33.92,18.42],
 'Europe/Stockholm':[59.33,18.07],'Europe/Copenhagen':[55.68,12.57],'Europe/Helsinki':[60.17,24.94],
 'Europe/Berlin':[52.52,13.4],'Europe/Paris':[48.86,2.35],'Europe/Madrid':[40.42,-3.7],
 'Europe/Dublin':[53.35,-6.26],'Atlantic/Reykjavik':[64.15,-21.94],'Europe/Rome':[41.9,12.5],
 'America/Los_Angeles':[34.05,-118.24],'America/Chicago':[41.88,-87.63],'America/Toronto':[43.65,-79.38],
 'America/Denver':[39.74,-104.99],'America/Sao_Paulo':[-23.55,-46.63],'Asia/Shanghai':[31.23,121.47],
 'Asia/Kolkata':[22.57,88.36],'Asia/Calcutta':[22.57,88.36],'Pacific/Auckland':[-36.85,174.76],
 'Australia/Perth':[-31.95,115.86],'Australia/Melbourne':[-37.81,144.96]
};
let homeZone='';
try{homeZone=Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch{}
// Zones south of the equator, by their new and their old names. Summer time in January gives away any that is missing.
const SOUTH=new RegExp('^(Australia|Antarctica|Brazil|Chile)/|^NZ|^America/Argentina/|/('+[
 'Johannesburg|Maputo|Lusaka|Harare|Windhoek|Gaborone|Lubumbashi|Blantyre|Bujumbura|Kigali|Dar_es_Salaam|Nairobi|Luanda|Kinshasa|Brazzaville|Maseru|Mbabane',
 'Buenos_Aires|Catamarca|Cordoba|Jujuy|Mendoza|Rosario|Sao_Paulo|Araguaina|Bahia|Belem|Campo_Grande|Cuiaba|Eirunepe|Fortaleza|Maceio|Manaus|Noronha|Porto_Acre|Porto_Velho|Recife|Rio_Branco|Santarem',
 'Asuncion|La_Paz|Lima|Guayaquil|Montevideo|Santiago|Punta_Arenas|Coyhaique|Jakarta|Makassar|Ujung_Pandang|Jayapura|Dili|St_Helena|South_Georgia|Stanley',
 'Antananarivo|Chagos|Christmas|Cocos|Comoro|Kerguelen|Mahe|Mauritius|Mayotte|Reunion|Apia|Auckland|Chatham|Easter|Efate|Fakaofo|Fiji|Funafuti|Gambier|Guadalcanal|Marquesas|Noumea|Norfolk',
 'Niue|Nauru|Galapagos|Pontianak|Pago_Pago|Pitcairn|Port_Moresby|Bougainville|Rarotonga|Samoa|Tahiti|Tongatapu|Wallis|Enderbury|Kanton'].join('|')+')$');
function approximate(zone,standard,southern){
 const south=SOUTH.test(zone)||southern;
 return cities[zone]||[south?-30:/^(Africa|Pacific)/.test(zone)?0:40,standard/4];
}
// Gregorian computus, returning the UTC day number of Easter Sunday.
function easter(year){
 const f=Math.floor,a=year%19,b=f(year/100),c=year%100;
 const h=(19*a+b-f(b/4)-f((b-f((b+8)/25)+1)/3)+15)%30;
 const l=(32+2*(b%4)+2*f(c/4)-h-c%4)%7;
 const n=h+l-7*f((a+11*h+22*l)/451)+114;
 return Date.UTC(year,f(n/31)-1,n%31+1)/86400000;
}
function calendar(day,south,plain){
 const d=new Date(day*86400000),month=d.getUTCMonth()+1,key=month*100+d.getUTCDate();
 if(plain)return {season:'',feast:''};
 const season=seasons[(Math.floor(month/3)+(south?2:0))%4];
 const since=day-easter(d.getUTCFullYear());
 const feast=key===1231||key===101?'New Year':key>=1201||key<=106?'Christmas':
  key===517?'17 May':key>=1025&&key<=1031?'Halloween':since>=-7&&since<=1?'Easter':'';
 return {season,feast};
}
// NOAA fractional-year approximation. All three times are minutes on a local clock.
function solar(day,lat,lon,offset){
 const y=new Date(day*86400000).getUTCFullYear(),start=Date.UTC(y,0,1);
 const g=2*Math.PI*(day*86400000-start)/(Date.UTC(y+1,0,1)-start);
 const {sin,cos,acos,PI}=Math,rad=PI/180;
 const eq=229.18*(.000075+.001868*cos(g)-.032077*sin(g)-.014615*cos(2*g)-.040849*sin(2*g));
 const dec=.006918-.399912*cos(g)+.070257*sin(g)-.006758*cos(2*g)+.000907*sin(2*g)-.002697*cos(3*g)+.00148*sin(3*g);
 const noon=720+offset-4*lon-eq;
 const base=sin(lat*rad)*sin(dec),swing=cos(lat*rad)*cos(dec),limit=(cos(90.833*rad)-base)/swing;
 const span=limit>=1?0:limit<=-1?720:4*acos(limit)/rad;
 return {noon,rise:noon-span,set:noon+span,span,base,swing};
}
function lightAt(day,minute,lat,lon,offset){
 const {noon,rise,set,span,base,swing}=solar(day,lat,lon,offset);
 const delta=((minute-noon+2160)%1440)-720;
 const altitude=Math.asin(base+swing*Math.cos(delta*Math.PI/720))*180/Math.PI;
 if(span===0||altitude < -5)return 'night';
 if(span!==720&&(noon+delta<rise||noon+delta>set))return delta<0?'dawn':'dusk';
 return Math.abs(delta)<Math.min(135,span*.38)?'midday':delta<0?'morning':'afternoon';
}
function localClock(d){
 return {day:Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000,minute:d.getHours()*60+d.getMinutes(),offset:-d.getTimezoneOffset()};
}

function sceneAt(now,plain,zone=homeZone){
 const {day,minute,offset}=localClock(now),d=new Date(day*86400000),year=d.getUTCFullYear();
 const january=new Date(year,0,1).getTimezoneOffset(),july=new Date(year,6,1).getTimezoneOffset(),standard=-Math.max(january,july);
 const [lat,lon]=approximate(zone,standard,zone===homeZone&&january<july),phase=lightAt(day,Math.floor(minute/10)*10,lat,lon,offset);
 const {season,feast}=calendar(day,lat<0,plain);
 return {season,feast,phase,xmas:feast==='Christmas'||feast==='New Year',night:phase==='night',low:['night','dawn','dusk'].includes(phase),newYear:year+(d.getUTCMonth()===11?1:0)};
}
// Who sits where. Those who need the owner come first when not all fit on the screen; otherwise everybody keeps their desk.
function seatsOf(cast,places,page,narrow){
 const first={wait:0,quiet:1,work:2},all=narrow||cast.length>places?[...cast].sort((a,b)=>first[a.mode]-first[b.mode]):cast;
 const pages=Math.max(1,Math.ceil(all.length/places)),at=Math.min(page,pages-1);
 return {here:all.slice(at*places,at*places+places),page:at,pages};
}
// Which room, how many desks, and how large one drawn pixel is on the page: for the room with the sofa and for the rows of
// desks alike, so that the robots are the same size in both. A wider page gets more desks, not larger ones; more agents
// than desks get the rows. Below 820 the room holds four beside the sofa, or six in a row at least 700 wide (page.html).
const SIZE=1.55,DESK=98,REST=186,SMALL=66; // on a wide page; a desk, what stands beside them, a desk in the rows
function officeOf(count,width){
 const wide=width>=820,desks=wide?Math.max(4,Math.round((width/SIZE-REST)/DESK)):count>4||width<620?6:4,sofa=wide||desks===4;
 const scale=sofa?width/(REST+DESK*desks):Math.max(width,700)/604;
 if(count<=desks)return {kind:sofa?'sofa':'desks',desks,scale};
 const cols=Math.max(3,Math.round(width/SMALL/scale));return {kind:'hall',cols,scale:width/(cols*SMALL)};
}
// The rows: as many as it takes, four at most (three on a phone) until all are shown; desks nobody has yet stand empty.
function hallOf(count,width,all){
 const most=width<580?3:4,cols=officeOf(Math.max(count,1e3),width).cols,need=Math.ceil(count/cols),rows=all?need:Math.min(need,most);
 return {cols,rows,places:cols*rows,more:need>most};
}
// A robot keeps its colours: by name, or the next free one when two in the room would look the same.
const colours=new Map();
function colourOf(name){
 if(!colours.has(name)){let n=0;for(const ch of name)n=(n*31+ch.codePointAt(0))%9973;colours.set(name,n%6);if(colours.size>200)colours.delete(colours.keys().next().value)}
 return colours.get(name);
}
let seated=new Set();
function dressAll(names){
 // Who already sat here comes first and keeps their colour; then those who come back, and the new ones.
 const used=new Set(),rank=(n)=>seated.has(n)?0:colours.has(n)?1:2,order=[0,1,2].flatMap((r)=>names.filter((n)=>rank(n)===r));
 seated=new Set(names);
 for(const name of order){
  let i=colourOf(name);if(used.size<6)while(used.has(i))i=(i+1)%6;
  colours.set(name,i);used.add(i);
 }
}
const api=window.smiaWorkshop={sceneAt,seatsOf,hallOf,officeOf,colourOf,dressAll,show(){},face:(name)=>window.smiaRoom?.face(colourOf(name))||''};
const box=document.getElementById('studio'),stage=document.getElementById('stage'),room=document.getElementById('room');
if(!box||!stage||!room?.getContext||!window.smiaRoom)return;
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
const seats=document.getElementById('seats'),nobody=document.getElementById('nobody'),pager=document.getElementById('room-pager');
const toggle=document.getElementById('room-toggle'),look=document.getElementById('office-show'),deco=document.getElementById('office-decorate');
const still=matchMedia('(prefers-reduced-motion: reduce)'),darkly=matchMedia('(prefers-color-scheme: dark)');
let prefs={hidden:false,plain:false,all:false};
let state=null,page=0,seen=false,timer,spin=0,turn=0,move=()=>{},shown='',drawn='';
const isDark=()=>{const t=document.documentElement.getAttribute('data-theme');return t?t==='dark':darkly.matches};
const inView=()=>seen&&!document.hidden&&!prefs.hidden;
function layoutFor(){
 const width=box.clientWidth,o=officeOf(state?.cast.length||0,width);
 return o.kind+' '+(o.kind==='hall'?Math.floor(width/20):o.desks); // drawn again when it gets wider or narrower
}
function draw(){
 clearTimeout(timer);
 if(!state||!inView())return;
 const layout=layoutFor();if(layout.startsWith('hall'))return drawHall(layout);
 const [kind,desks]=layout.split(' '),L=window.smiaRoom.layoutOf(kind,Number(desks)),{here,page:at,pages}=seatsOf(state.cast,L.desks,page,box.clientWidth<580);
 page=at;
 const scene=sceneAt(new Date(),prefs.plain),dark=isDark(),cast=here.map((a)=>({i:colourOf(a.name),mode:a.mode}));
 const key=JSON.stringify([layout,scene,dark,cast]);
 if(key!==drawn){drawn=key;move=window.smiaRoom.paint(room,{layout:kind,desks:L.desks,cast,scene,dark})}
 stage.style.setProperty('--room',L.w+' / 138');stage.dataset.layout=kind;
 const words=JSON.stringify([layout,here,at,pages,state.cast.length]);
 if(words!==shown){
  shown=words;
  const had=document.activeElement,key=seats.contains(had)?had.dataset.who:null,place=key===null?-1:[...seats.children].indexOf(had),paging=pager.contains(had)?had.dataset.step:null;
  seats.replaceChildren(...here.map((a,j)=>{
   const b=el('button','seat '+a.mode),said=el('span','speech '+a.mode);b.type='button';b.dataset.who=a.name;
   b.style.left=(60+98*j-49)/L.w*100+'%';b.style.width=98/L.w*100+'%';
   b.setAttribute('aria-label',a.label);b.title=a.label;
   said.append(el('span','cut',a.says));const plate=el('span','plate');plate.append(el('span','cut',a.shown||a.name));if(a.no)plate.append(el('span','','· '+a.no+(a.more?' +'+a.more:'')));
   b.append(said,plate);b.addEventListener('click',()=>state.open(a.id,a.system));return b;
  }));
  pager.hidden=pages<2;
  pager.replaceChildren(...(pages<2?[]:[[-1,'‹','Earlier desks'],[0,(at*L.desks+1)+'–'+(at*L.desks+here.length)+' of '+state.cast.length],[1,'›','More desks']].map(([step,text,name])=>{
   if(!step)return el('span','',text);
   const b=el('button','',text);b.type='button';b.dataset.step=step;b.setAttribute('aria-label',name);
   b.addEventListener('click',()=>{page=(page+step+pages)%pages;draw()});return b;
  })));
  // Whoever was at a desk that is now empty goes to the one beside it.
  nobody.hidden=!!state.cast.length;
  const back=[...seats.children].find((n)=>n.dataset.who===key)||((place>=0||had===nobody)&&(seats.children[Math.min(Math.max(0,place),seats.children.length-1)]||nobody))||(paging&&[...pager.children].find((n)=>n.dataset.step===paging));if(back)back.focus({preventScroll:true});
 }
 nobody.hidden=!!state.cast.length;if(nobody.textContent!==state.idle)nobody.textContent=state.idle;
 const now=new Date();timer=setTimeout(draw,(10-now.getMinutes()%10)*60000-now.getSeconds()*1000+100); // the light, the date
}
// The big room: everybody by name when all are shown, else those who need the owner first.
function drawHall(layout){
 const {hallSize,HALL,paintHall}=window.smiaRoom,width=box.clientWidth,count=state.cast.length,{cols,rows,places,more}=hallOf(count,width,prefs.all),{here}=seatsOf(state.cast,places,0),{w,h}=hallSize(cols,rows);page=0;
 const scene=sceneAt(new Date(),prefs.plain),dark=isDark(),cast=here.map((a)=>({i:colourOf(a.name),mode:a.mode})),key=JSON.stringify([layout,cols,rows,scene,dark,cast]);
 if(key!==drawn){drawn=key;stop();move=paintHall(room,{cols,rows,cast,scene,dark})}
 stage.style.setProperty('--room',w+' / '+h);stage.dataset.layout='hall';stage.dataset.size=width/cols<95?'small':'';
 const words=JSON.stringify([layout,here,cols,rows,count]);
 if(words!==shown){
  shown=words;
  const had=document.activeElement,who=seats.contains(had)?had.dataset.who:null,place=who===null?-1:[...seats.children].indexOf(had),onMore=pager.contains(had);
  seats.replaceChildren(...here.map((a,j)=>{
   const b=el('button','seat '+a.mode),r=Math.floor(j/cols);b.type='button';b.dataset.who=a.name;
   b.style.left=j%cols/cols*100+'%';b.style.width=100/cols+'%';b.style.top=(HALL.first+HALL.seat+HALL.row*r)/h*100+'%';b.style.height=HALL.row/h*100+'%';
   b.setAttribute('aria-label',a.label);b.title=a.label;if(a.mode!=='work')b.append(el('span','sign '+a.mode,a.mode==='wait'?'?':'…'));
   const plate=el('span','plate');plate.append(el('span','cut',a.shown||a.name));if(a.no)plate.append(el('span','no',a.no+(a.more?' +'+a.more:'')));
   b.append(plate);b.addEventListener('click',()=>state.open(a.id,a.system));return b;
  }));
  pager.hidden=!more;
  if(more){
   const b=el('button','',prefs.all?'Show fewer':'Show all '+count);b.type='button';b.setAttribute('aria-expanded',String(prefs.all));b.addEventListener('click',()=>{prefs.all=!prefs.all;keep()});
   pager.replaceChildren(...(prefs.all?[]:[el('span','',here.length+' of '+count)]),b);if(onMore)b.focus({preventScroll:true});
  }else pager.replaceChildren();
  const back=[...seats.children].find((n)=>n.dataset.who===who)||(place>=0&&seats.children[Math.min(place,seats.children.length-1)]);if(back)back.focus({preventScroll:true});
 }
 nobody.hidden=true;const now=new Date();timer=setTimeout(draw,(10-now.getMinutes()%10)*60000-now.getSeconds()*1000+100);
}
const stop=()=>{clearInterval(spin);spin=0};
function read(){try{const p=JSON.parse(localStorage.getItem('smia-office'));prefs={hidden:p?.hidden===true,plain:p?.plain===true,all:p?.all===true}}catch{}}
function settings(){
 stage.hidden=prefs.hidden;if(stage.hidden){pager.hidden=true;stop()}shown='';toggle.hidden=false;toggle.lastElementChild.textContent=prefs.hidden?'Show room':'Hide room';look.checked=!prefs.hidden;deco.checked=!prefs.plain;deco.disabled=prefs.hidden;
}
function keep(){try{localStorage.setItem('smia-office',JSON.stringify(prefs))}catch{}settings();draw()}
look.addEventListener('change',()=>{prefs.hidden=!look.checked;keep()});
toggle.addEventListener('click',()=>{prefs.hidden=!prefs.hidden;keep()});
deco.addEventListener('change',()=>{prefs.plain=!deco.checked;keep()});
window.addEventListener('storage',(e)=>{if(e.key==='smia-office'||e.key===null){read();settings();draw()}}); // another open board
document.getElementById('office-room').hidden=false;read();settings();
// cast: [{ name, shown, no, mode, says, label, id, system, more }], name: the agent's id, shown: its friendly name; idle: what to say when nobody is at work.
api.show=(next)=>{state=next;dressAll(next.cast.map((a)=>a.name));box.hidden=false;draw()};
new IntersectionObserver((all)=>{seen=all.at(-1).isIntersecting;if(seen)draw();else{clearTimeout(timer);stop()}}).observe(box);
let sized='';new ResizeObserver(()=>{const now=layoutFor();if(sized!==now){sized=now;draw()}}).observe(box);
new MutationObserver(draw).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
darkly.addEventListener('change',draw);still.addEventListener('change',stop);window.addEventListener('pageshow',draw);
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer);stop()}else draw()});
// What can turn does so while the mouse is over the room, and stops with it.
stage.addEventListener('pointermove',()=>{if(!spin&&stage.dataset.layout!=='hall'&&!still.matches&&inView())spin=setInterval(()=>move(++turn),90)});
stage.addEventListener('pointerleave',stop);
if(window.smiaOffice)api.show(window.smiaOffice);
})();
