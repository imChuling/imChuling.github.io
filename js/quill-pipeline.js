// The source spectrum is a representative note. The MIDI score and
// waveform use the selected performance and share the player’s time axis.
const instruments={violin:'Violin',trumpet:'Trumpet',glass:'Glass'};
const copper='#94662c',ink='#302c28',grey='#615e59',teal='#216961',rose='#993f56';
const fmt=n=>Number(n.toFixed(2));
const translate=(x,y)=>'translate('+x+' '+y+')';
const text=(x,y,s,size,fill=ink,anchor='start',face='mono')=>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="${fill}" class="qa-${face}">${s}</text>`;
function control(action,value,label,x,y,w,h,content,pressed,disabled=false){
  const state=pressed==null?'':` aria-pressed="${pressed}"`;
  return `<g role="button" class="qa-control" aria-label="${label}" tabindex="${disabled?-1:0}" aria-disabled="${disabled}" data-command="${action}" data-value="${value}"${state}>
    <rect class="qa-hit" x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="transparent"/>
    ${content}</g>`;
}
// Each quadrant is an independent illustration, cropped by the SVG viewport.
function instrument(index,x,y,size){
  const box=['0 0 627 627','627 0 627 627','0 627 627 627'][index];
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${box}" overflow="hidden" aria-hidden="true">
    <image href="images/quill-instruments.png" width="1254" height="1254"/></svg>`;
}
// Long notes make the time and pitch transformations easier to see.
// Changing the inspected note never changes playback or seeks the recording.
const initialNotes={Folk:7,Haven:2,Cove:3};
const pitchName=m=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][m%12]+(Math.floor(m/12)-1);
const midiHz=m=>440*2**((m-69)/12);
const rule=(x,y,w)=>`<path d="M${x} ${y}h${w}" stroke="#aca08b" stroke-width=".85"/>`;
function trace(values,X,Y){
  let pen=false,path='';
  values.forEach((v,i)=>{
    if(!Number.isFinite(v)){pen=false;return}
    path+=(pen?'L':'M')+fmt(X(i))+' '+fmt(Y(v));
    pen=true;
  });
  return path;
}
// Draw the 16 STFT frames front to back. Clip the hidden contours along
// the silhouette of the rows in front so the paper stays transparent.
function spectrum(sample,x,y,width,height){
  const depth=width*.19, span=width-depth, frames=sample.db;
  const horizon=new Float32Array(Math.ceil(width)+2).fill(Infinity);
  let traces='';
  for(let i=0;i<frames.length;i++){
    const offset=depth*i/(frames.length-1),base=height-height*.41*i/(frames.length-1);
    const frame=frames[i];
    let d='',seen=false;
    for(let j=0;j<=Math.ceil(span);j++){
      const a=Math.min(j,span)/span*(frame.length-1),k=Math.floor(a);
      const db=frame[k]+(a-k)*((frame[k+1]??frame[k])-frame[k]);
      const px=offset+j,py=base-(db+55)*height*.59/55;
      const ix=Math.round(px),visible=py<horizon[ix]-.24;
      if(visible){
        d+=(seen?'L':'M')+fmt(px)+' '+fmt(py);
        horizon[ix]=py;seen=true;
      }else seen=false;
    }
    traces+=`<path d="${d}" stroke-opacity="${fmt(1-.033*i)}"/>`;
  }
  return `<g transform="${translate(x,y)}">
    <title>STFT of the source note. 0–5 kHz, front to back in time. −55 to 0 dB relative to its peak.</title>
    <g fill="none" stroke="${teal}" stroke-width="1.1" stroke-linejoin="round">${traces}</g>
    ${label(0,height+15,'0',12)}${label(width,height+15,'5 kHz',12,'end')}
  </g>`;
}
// The two thumbnail plots refer to the SAME captured note. Its row is fixed
// for each recording. Selecting a MIDI note only affects the lookup below.

const title=(x,y,s,c=ink,size=22,align='start')=>text(x,y,s,size,c,align,'serif');
const label=(x,y,s,size=15,align='start')=>text(x,y,s,size,grey,align);
const wire=(path,c=copper)=>`<path d="${path}" stroke="${c}" stroke-width="1.5" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`;
const tip=(x,y,c=copper,down=false)=>`<path transform="${translate(x,y)} rotate(${down?90:0})" d="M0 0l-9 -4v8Z" fill="${c}"/>`;
const port=(x,y,key,c)=>`<circle cx="${x}" cy="${y}" r="12" fill="${c}"/>${text(x,y+5,key,15,'white','middle')}`;
function band(n,y,name,note,small){
  const w=small?370:1074;
  return text(2,y-1,n,15,copper)+text(37,y,name,small?22:24,ink,'start','title')+
    label(w,y-2,note,small?12.5:15,'end')+rule(2,y+13,w-2);
}
function profile(sample,x,y,w,small){
  const labels=['Pitch','Level','Centroid','Flatness'];
  return ['pitch','level','bright','noise'].map((key,i)=>{
    const data=sample[key],mid=y+i*(small?21:23),left=x+(small?64:82);
    const peak=Math.max(.001,...data.map(Math.abs));
    const path=trace(data,j=>left+(w-left+x)*j/(data.length-1),v=>mid-8*v/peak);
    return text(x,mid+4,labels[i],small?12:13.5,rose)+
      `<path d="M${left} ${mid}H${x+w}" stroke="#af9d91" stroke-width=".8" stroke-dasharray="2 3"/>
        <path d="${path}V${mid}H${left}Z" fill="${rose}" fill-opacity=".09"/>
        <path d="${path}" fill="none" stroke="${rose}" stroke-linejoin="round" stroke-width="1.55"/>`;
  }).join('');
}
// All signal plots are reduced from source audio or stored controls. Only
// the keyboard, recurrent decoder and output icons are schematic.
function arrow(x,X,y,c=copper){
  return wire(`M${x} ${y}H${X-4}`,c)+tip(X,y,c);
}
function down(x,y,Y,c=copper){
  return wire(`M${x} ${y}V${Y-4}`,c)+tip(x,Y,c,true);
}
function panel(x,y,w,h,c,dashed=false){
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12"
    stroke="${c}" stroke-width="1.1" stroke-opacity=".42" ${dashed?'stroke-dasharray="5 4"':''}
    fill="${c}" fill-opacity=".026"/>`;
}
function recording(s,x,y,w,h){
  const env=s.peaks.map((amp,i)=>{const u=fmt(i*w/(s.peaks.length-1)),a=fmt(Math.max(amp/1000*h,.5));
    return 'M'+u+' '+(-a)+'V'+a;}).join('');
  const pos=s.start/s.takeSeconds*w;
  return `<g transform="${translate(x,y)}"><title>Source recording · ${s.takeSeconds.toFixed(1)} seconds. The shaded note supplies both example plots.</title>
    <path stroke="#786348" stroke-width="1" d="${env}"/><rect x="${fmt(pos)}" width="${fmt(w*s.ms/1000/s.takeSeconds)}" y="-${h+1}" height="${2*h+2}" fill="${copper}" opacity=".26" stroke="${copper}"/></g>`;
}
function keyboard(x,y){
  const white=Array.from({length:10},(_,i)=>`<rect x="${1+i*15}" y="1" rx="2" width="14" height="47" fill="${i===4?'#e6c689':'#fffaf0'}" stroke="#827458" stroke-width=".9"/>`).join('');
  const black=[1,2,4,5,6,8,9].map(i=>`<rect x="${i*15-4}" width="9" height="30" rx="1.5" fill="#332e26"/>`).join('');
  return `<g transform="${translate(x,y)}"><rect x="-3" y="-5" width="157" height="57" rx="5" fill="#453e35"/>${white+black}</g>`;
}
function speaker(x,y){
  return `<g transform="${translate(x,y)}">
   <rect x="-23" y="-36" width="46" height="71" rx="5" fill="#eee2c9" stroke="#755535" stroke-width="1.5"/>
   <rect x="-19" y="-32" width="38" height="63" rx="3" fill="#463e33"/>
   <circle cy="-18" r="6" fill="#ba965d" stroke="#211d16" stroke-width="2"/>
   <circle cy="10" r="15" fill="#686353" stroke="#201d19" stroke-width="2"/>
   <circle cy="10" r="6.5" fill="#25231d"/>${wire('M31 -9Q39 0 31 9M37 -15Q50 0 37 15M43 -21Q60 0 43 21')}</g>`;
}
function scoreMini(notes,x,y,w,h){
  const end=Math.max(...notes.map(n=>n.start+n.len)),min=Math.min(...notes.map(n=>n.midi));
  const span=Math.max(...notes.map(n=>n.midi))-min;
  const grid=Array.from({length:9},(_,i)=>'M'+fmt(i*w/8)+' 0v'+h).join('')+
    Array.from({length:5},(_,i)=>'M0 '+fmt(i*h/4)+'h'+w).join('');
  return `<g transform="${translate(x,y)}"><path stroke="#a6987c" stroke-opacity=".55" stroke-width=".75" d="${grid}"/>
    ${notes.map((n,i)=>`<rect x="${fmt(w*n.start/end)}" y="${fmt(4+(h-14)*(1-(n.midi-min)/span))}" height="6.5" width="${fmt(Math.max(1,w*n.len/end-1))}" rx="1.5" fill="#a5712d"/>`).join('')}</g>`;
}
// Schematic signal routing. The loop marks the GRU's state across frames.
function decoder(x,y){
  return `<g transform="${translate(x,y)}">
   ${panel(0,0,64,34,teal)+text(32,22,'MLP',15,teal,'middle')+arrow(65,90,17,teal)}
   ${panel(92,0,65,34,teal)+text(124,22,'GRU',15,teal,'middle')}
   ${wire('M109 0V-6C109 -24 141 -24 141 -6',teal)+tip(141,0,teal,true)}
   </g>`;
}
function curves(controls,x,y,w,small=false){
  // Relative shape of a fresh lookup, on its own packed control grid.
  // No assumption about the original recording's hidden decoder inputs.
  return ['hz','loud'].map((key,i)=>{
    const v=controls.flatMap(row=>row[key]);
    const min=Math.min(...v),span=Math.max(...v)-min||1;
    const top=y+(small?38:56)*i,dy=small?18:26;
    const d=trace(v,j=>x+w*j/(v.length-1),a=>top+dy-(a-min)*dy/span);
    return label(x,top-6,i?'Loudness':'Pitch',13)+
      `<path d="${d}" fill="none" stroke="${i?copper:rose}" stroke-linejoin="round" stroke-width="1.35"/>`;
  }).join('');
}
function wideFlow(index,name,spec,controls,notes,song,donor){
  return band('01',26,'Capture and build','Mic or file → one take',false)+
    instrument(index,22,103,116)+title(80,242,name+' take',ink,19,'middle')+
    recording(spec,6,280,148,25)+label(80,332,spec.takeSeconds.toFixed(1)+' s',13,'middle')+
    wire('M161 235H182V114Q182 103 193 103H208',teal)+tip(214,103,teal)+
    arrow(182,214,235,rose)+wire('M182 235V353Q182 364 193 364H208')+tip(214,364)+
    panel(222,55,554,100,teal)+
    title(240,85,'Timbre analysis',teal)+label(240,111,'STFT · harmonic tracking')+label(240,134,'Noise · optional attack')+
    spectrum(spec,519,67,230,67)+
    arrow(777,808,104,teal)+port(831,78,'T',teal)+title(853,85,'Instant timbre',teal,21)+
    label(820,113,'Up to 60 harmonics')+label(820,136,'40 mel bands')+
    panel(222,169,554,128,rose)+
    title(240,201,'Note segmentation',rose)+label(240,227,'pYIN · onset detection')+
    label(240,250,'Articulation labels')+label(240,273,'Plain · Vibrato · Slide',14)+
    profile(spec.channels,509,199,244,false)+
    arrow(777,808,235,rose)+port(831,202,'B',rose)+title(853,209,'Behavior library',rose,20)+
    label(820,236,'4 × 48 points per note')+label(820,260,'Context · confidence')+
    panel(222,311,554,106,copper,true)+
    title(240,343,'Optional fine-tuning',copper,21)+label(240,370,'≥ 8 s + base checkpoint')+label(240,394,'Multiscale spectral loss')+
    decoder(574,350)+
    arrow(777,808,364,teal)+port(831,337,'D',teal)+title(853,344,'DDSP voice',teal,21)+
    label(820,368,'60 harmonic weights')+label(820,389,'65 noise bands')+label(820,409,'250 frames/s',13)+
    band('02',466,'Play live','Duration estimated from recent playing',false)+
    keyboard(6,549)+title(82,637,'MIDI keys',ink,20,'middle')+arrow(163,211,571)+
    title(227,521,'Gesture selection',rose,20)+
    label(228,548,'Key rules',15)+text(325,548,'or',14,grey)+
    port(239,571,'B',rose)+label(260,576,'Context match')+label(260,599,'or Follow take')+
    wire('M435 568H449Q459 568 459 558V534Q459 524 469 524H484',teal)+tip(490,524,teal)+
    wire('M435 568H449Q459 568 459 578V606Q459 616 469 616H484',teal)+tip(490,616,teal)+
    port(515,510,'T',teal)+title(537,517,'Instant',teal,20)+
    label(631,516,'Pitch + amplitude',13.5)+label(506,539,'Additive synthesis + noise',14.5)+
    rule(506,561,346)+
    port(515,588,'D',teal)+title(537,595,'DDSP',teal,20)+label(606,594,'Gesture plan → response',13.5)+
    label(506,616,'Pitch + loudness → MLP + GRU',14.5)+
    label(506,637,'Harmonics + filtered noise',14.5)+label(506,658,'Attack first · sustain in background',14.5)+
    wire('M866 524H886Q896 524 896 534V560Q896 570 906 570H939')+tip(944,570)+
    wire('M866 616H886Q896 616 896 606V580Q896 570 906 570H939')+
    speaker(996,565)+title(1008,636,'Live audio',ink,18,'middle')+
    band('03',698,'Render a score','Classic · '+song+' · '+donor+' gestures → '+name+' timbre',false)+
    scoreMini(notes,4,768,150,64)+title(79,862,'Piano roll',ink,19,'middle')+label(79,882,'Known duration',13,'middle')+arrow(163,211,800)+
    port(239,756,'B',rose)+title(261,763,'Retrieve',rose,20)+
    label(227,792,'Filter by label')+label(227,815,'Nearest neighbor')+label(227,838,'in 6 dimensions')+
    arrow(387,430,800,rose)+
    title(446,763,'Retime and adapt',rose,20)+
    label(446,792,'Plain · smooth')+label(446,815,'Vibrato · detrend')+label(446,838,'Slide · fit interval')+
    arrow(642,681,800,rose)+
    curves(controls,686,766,89)+arrow(785,817,800,teal)+
    port(839,781,'T',teal)+label(861,786,'Instant')+port(839,822,'D',teal)+label(861,827,'DDSP')+
    arrow(934,964,800)+
    title(1021,793,'Playback',ink,18,'middle')+label(1021,820,'or WAV',14,'middle')+
    rule(2,889,1072);
}
function narrowFlow(index,name,spec,controls,notes,song,donor){
  return band('01',24,'Capture and build','Mic or file',true)+
    instrument(index,23,47,80)+title(131,78,name+' take',ink,19)+recording(spec,131,105,215,18)+
    wire('M75 128V136Q75 146 65 146H25Q15 146 15 156V492')+
    arrow(15,42,212,teal)+arrow(15,42,355,rose)+arrow(15,42,492)+
    panel(47,156,325,116,teal)+port(68,178,'T',teal)+title(88,184,'Instant timbre',teal,19)+
    label(58,212,'STFT · noise',13)+label(58,232,'≤ 60 harmonics',13)+label(58,252,'40 mel bands',13)+
    spectrum(spec,184,195,174,52)+
    panel(47,284,325,134,rose)+port(68,306,'B',rose)+title(88,312,'Behavior library',rose,19)+
    label(58,340,'pYIN · onsets',13)+label(58,360,'Split notes',13)+label(58,380,'Label gestures',13)+label(58,400,'4 × 48 points',13)+
    profile(spec.channels,187,333,174,true)+
    panel(47,431,325,150,copper,true)+port(68,455,'D',teal)+title(89,461,'Optional DDSP training',teal,18)+
    label(59,486,'≥ 8 s + base checkpoint',13)+label(59,506,'Multiscale spectral loss',13)+
    decoder(59,534)+label(227,542,'60 harmonics',13)+label(227,562,'65 noise bands',13)+
    band('02',630,'Play live','Duration estimated',true)+
    keyboard(6,685)+title(81,763,'MIDI keys',ink,17,'middle')+arrow(164,191,707)+
    title(202,681,'Select gesture',rose,17)+label(202,706,'Key rules or',13)+port(212,724,'B',rose)+
    label(230,729,'Context match',13)+label(229,751,'or Follow take',13)+
    wire('M269 761V766Q269 775 259 775H94Q84 775 84 785V793',teal)+tip(84,798,teal,true)+down(269,761,798,teal)+
    port(14,819,'T',teal)+title(35,825,'Instant',teal,18)+port(205,819,'D',teal)+title(226,825,'DDSP',teal,18)+
    label(1,854,'Pitch + amplitude',13)+label(1,875,'Additive synthesis',13)+label(1,896,'+ noise',13)+
    label(192,854,'Plan → response',13)+label(192,875,'Pitch + loudness',13)+label(192,896,'→ DDSP decoder',13)+
    wire('M84 913V919Q84 929 94 929H175Q185 929 185 939V949')+tip(185,954,copper,true)+
    wire('M269 913V919Q269 929 259 929H195Q185 929 185 939')+
    title(185,977,'Mixer → live audio',ink,18,'middle')+
    band('03',1032,'Render a score','Classic · '+song,true)+
    scoreMini(notes,4,1085,146,63)+title(77,1179,'Piano roll',ink,17,'middle')+arrow(162,188,1117)+
    port(209,1078,'B',rose)+title(230,1084,'Retrieve',rose,17)+
    label(198,1110,'Filter by label',13)+label(198,1131,'Nearest neighbor',13)+label(198,1152,'in 6 dimensions',13)+text(198,1174,donor+' gestures',13,rose)+
    wire('M269 1164V1178Q269 1190 257 1190H100Q88 1190 88 1202V1210',rose)+tip(88,1215,rose,true)+
    title(1,1241,'Retime and adapt',rose,17)+label(1,1267,'Plain · smooth',12.5)+label(1,1288,'Vibrato · detrend',12.5)+label(1,1309,'Slide · fit interval',12.5)+
    arrow(169,195,1265,rose)+curves(controls,210,1236,140,true)+down(283,1298,1315,teal)+port(221,1335,'T',teal)+port(261,1335,'D',teal)+text(282,1340,name,13,teal)+
    wire('M261 1354V1358Q261 1367 251 1367H196Q186 1367 186 1377V1382')+tip(186,1387,copper,true)+
    title(186,1411,'Playback or WAV',ink,18,'middle')+rule(1,1431,369);
}
export function architecture(bank,id,notes,song,behavior,small=false){
  const controls=bank.transfer[song][behavior],donor=instruments[behavior];
  const name=instruments[id],index=Object.keys(instruments).indexOf(id);
  const spec=bank.examples[id];
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" viewBox="0 0 ${small?'374 1435':'1080 900'}"
    aria-label="One ${name.toLowerCase()} recording yields an Instant timbre and a separate behavior library. DDSP fine-tuning is optional. Live MIDI estimates note duration. Classic score rendering retrieves by articulation and context, adapts the curves, and uses the chosen voice.">
    <desc>The source plots show the same ${spec.ms} ms source note. Each curve has its own scale. For ${song}, the score example uses ${donor.toLowerCase()} gestures with ${name.toLowerCase()} timbre. Studio’s live DDSP path plans gestures and adapts them to the target timbre before synthesis.</desc>
    ${(small?narrowFlow:wideFlow)(index,name,spec,controls,notes,song,donor)}
  </svg>`;
}
// The scale beside each row is the half range around its median. These are
// four stored descriptors, not four separate inputs to the DDSP decoder.
function gestures(sample,x,y,w,name){
  const lanes=[['Pitch','¢',sample.pitch],['Level','dB',sample.level],
    ['Centroid','oct',sample.bright],['Flatness','log',sample.noise]];
  function lane([label,unit,values],i){
    const top=46+i*32,left=83,end=w-80;
    const peak=Math.max(...values.map(Math.abs));
    const range=[.1,.2,.5,1,2,3,5,10,20,25,40,50,100,120].find(v=>v>=peak);
    const path=trace(values,j=>left+(end-left)*j/(values.length-1),v=>top-v*14/range);
    return `${text(0,top+4,label,14,rose)}
     <path d="M${left} ${top}H${end}" stroke="#a99a90" stroke-dasharray="2 3" stroke-width=".8"/>
     <path d="${path}V${top}H${left}Z" fill="${rose}" fill-opacity=".09"/>
     <path d="${path}" stroke="${rose}" stroke-linejoin="round" stroke-width="1.65" fill="none"/>
     ${text(w,top+4,'±'+range+' '+unit,12,grey,'end')}`;
  }
  return `<g transform="${translate(x,y)}">
    ${text(0,17,name+' gesture',19,rose,'start','serif')}
    ${text(w,17,'4 × 48',14,grey,'end')}
    ${lanes.map(lane).join('')}
    <title>Selected library note, 48 samples per row. Pitch in cents, level in dB, spectral centroid in octaves and spectral flatness in log10 units. Each is relative to that note’s median.</title>
  </g>`;
}
// All three views use the same vertical span in cents, including the two
// frequency plots. The outer labels show the corresponding frequencies in Hz.
function transfer(state,source,target,index,small){
  const notes=state.series.notes,n=notes[index],w=small?374:1080;
  const hz=midiHz(n.midi),cents=(v,center)=>1200*Math.log2(v/center);
  const requested=state.behavior==='violin'?'vibrato':'plain';
  const forward=(shift,x)=>{
    const d=shift>0?1:-1;
    return control('step',shift,shift>0?'Next note':'Previous note',x-17,-26,34,34,
      `<circle cx="${x}" cy="-9" r="14" fill="transparent" stroke="#ae9e82"/>
       <path d="M${x-2*d} -14l${5*d} 5 ${-5*d} 5" fill="none" stroke="${copper}" stroke-width="1.6" stroke-linecap="round"/>`);
  };
  const peak=Math.max(...source.pitch.map(Math.abs),
    ...source.hz.filter(Number.isFinite).map(v=>Math.abs(cents(v,source.mid))),
    ...target.hz.map(v=>Math.abs(cents(v,hz))));
  const span=Math.ceil(Math.max(peak,45)/25)*25;
  const width=small?370:304;
  function panel(i,label,caption,color,data,center){
    const x=small?0:i*388,y=small?78+i*162:58;
    const left=48,r=width-3;
    const X=k=>left+(r-left)*(i===0?source.first+source.hop*k:k/(data.length-1));
    const Y=v=>75-(center?cents(v,center):v)*36/span;
    const line=trace(data,X,Y);
    const axis=(delta,py)=>text(left-10,py+4,center?(center*2**(delta/1200)).toFixed(0):(delta>0?'+':'')+delta,12,grey,'end');
    const dots=i===1?data.map((v,j)=>`<circle cx="${fmt(X(j))}" cy="${fmt(Y(v))}" r="1.6" fill="${color}"/>`).join(''):'';
    return `<g transform="${translate(x,y)}">
      ${text(0,0,label,19,color,'start','serif')}
      ${text(width-1,0,center?'Hz':'cents',13,grey,'end')}
      ${axis(span,39)}${axis(0,75)}${axis(-span,111)}
      <path d="M${left} 39H${r}M${left} 111H${r}" stroke="#aa9e89" stroke-opacity=".55" stroke-width=".8"/>
      <path d="M${left} 75H${r}" stroke="#998a77" stroke-dasharray="3 4" stroke-width=".8"/>
      <path d="${line}" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${i===1?1.25:1.75}"/>${dots}
      ${text(left,135,caption,13,grey)}
    </g>`;
  }
  const arrow=x=>`<path d="M${x} 133h41m-7-5 7 5-7 5" fill="none" stroke="${copper}" stroke-width="1.5"/>`;
  return `<g transform="${translate(small?4:0,small?243:210)}" aria-label="Worked control example" role="group">
    <circle cx="10" cy="-12" r="8" stroke="${copper}" stroke-width="1.75" fill="none"/>
    <path d="M16 -6l8 8" stroke="${copper}" stroke-width="2.5" stroke-linecap="round"/>
    ${text(33,0,'Control example',small?18:21,ink,'start','serif')}
    ${text(small?0:248,small?43:-3,instruments[state.behavior]+' · '+requested+' query',14,rose)}
    ${forward(-1,w-152)}${text(w-85,-4,'Note '+(index+1)+'/'+notes.length,13,ink,'middle')}${forward(1,w-17)}
    ${rule(0,16,w)}
    ${panel(0,'Source pitch','Median '+source.mid.toFixed(1)+' Hz · '+source.ms+' ms',ink,source.hz,source.mid)}
    ${panel(1,'Stored offset','48 points · relative pitch',rose,source.pitch,null)}
    ${panel(2,'DDSP pitch control',pitchName(n.midi)+' · '+hz.toFixed(1)+' Hz · '+Math.round(n.len*1000)+' ms',teal,target.hz,hz)}
    ${small?'':arrow(321)+arrow(709)}
  </g>`;
}
// The archive player follows the same clock as the main listening panel.
// Only the score and selected behavior affect the example control below.
function archive({song,series,guide},wave,small,index){
  const width=small?372:794,h=small?71:81;
  const X=t=>fmt(width*t/wave.duration);
  const data=series.notes,low=Math.min(...data.map(n=>n.midi)),high=Math.max(...data.map(n=>n.midi));
  const rects=data.map((note,j)=>{
    const x=X(note.start),y=fmt(6+(high-note.midi)*(h-23)/Math.max(1,high-low));
    const active=j===index,len=Math.max(1,Math.min(X(note.len),width-x));
    return control('note',j,'Inspect note '+(j+1)+', '+pitchName(note.midi),x-1,y-10,Math.max(len+2,12),29,
      `<rect x="${x}" y="${y}" width="${len}" height="9" rx="1.7" fill="${active?rose:'#af7b36'}"/>
       ${active?wire('M'+x+' '+(y+13)+'h'+len,rose):''}`,active);
  }).join('');
  const center=h+29;
  const bar=arr=>arr.map((v,i)=>fmt(i*width/(arr.length-1))+' '+fmt(center-18*v/1000));
  const envelope=bar(wave.high).concat(bar(wave.low).reverse()).join(' ');
  const play=control('play','','Play archived audio',0,0,small?208:234,54,
    `<circle r="21" cx="24" cy="27" fill="${ink}"/><path data-icon="" transform="translate(24,27)" fill="#faf8ef"/>
     <text x="60" y="23" class="qa-mono" font-size="15" fill="${ink}" data-action=""></text>
     ${label(60,44,'Archive · '+wave.duration.toFixed(2)+' s',13)}`);
  return `<g transform="${translate(3,small?9:53)}">${play}
    ${small?label(365,31,song+' · MIDI',14,'end'):label(60,75,song+' · MIDI',14)}</g>
    <g transform="${translate(small?3:279,small?78:25)}">
     ${guide?`<rect x="${X(guide.from)}" width="${X(guide.to-guide.from)}" y="-4" height="${h+57}" fill="#b78a42" fill-opacity=".13"/>`:''}
     ${rule(0,h+4,width)}
     <polygon fill="#807b70" points="${envelope}"><title>Peak-normalized waveform of the archived performance</title></polygon>
     ${rects}
     <path data-playhead="" d="M0 -4V${h+52}" stroke="#aa561e" stroke-width="1.5" pointer-events="none" visibility="hidden"/>
    </g>`;
}

export function drawPipeline(state,bank,small=false,index=initialNotes[state.song]){
  const {song,behavior,key}=state;
  const target=bank.transfer[song][behavior][index];
  const source=bank.library[behavior][target.row];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${small?'380 794':'1080 418'}" role="group"
    aria-label="Archived playback and separate gesture example. ${instruments[state.row]} timbre, ${instruments[behavior]} behavior.">
    ${archive(state,bank.waves[key],small,index)}
    ${transfer(state,source,target,index,small)}
  </svg>`;
}

export function mountPipeline(section,{on,signal,action}){
  if(!section)return;
  const find=s=>section.querySelector(s);
  const example=find('.qa-example'),diagram=find('.qa-diagram'),stage=find('.qa-stage');
  const details=find('.qa-features div'),pair=find('.qa-pair'),songs=find('.qa-tunes');
  const swap=find('[data-command="swap"]'),zoom=find('.qa-zoom'),dialog=find('dialog');
  const picked={...initialNotes};
  let bank,state,rendered,sourceId,head,position=0,scale=0;
  on(pair,'change',({target})=>{
    if(!state.round&&target.dataset.role)action('asset',target.dataset.role+':'+target.value);
  });
  on(section,'click',e=>{
    const btn=e.target.closest('[data-command]');
    if(!btn||state?.round||btn.disabled)return;
    const {command,value}=btn.dataset;
    if(command==='note'||command==='step'){
      const {song,series}=state;
      const count=series.notes.length;
      picked[song]=command==='note'?Number(value):(picked[song]+Number(value)+count)%count;
      refresh();
    }else action(command,value);
  });
  on(stage,'keydown',e=>{
    const btn=e.target.closest('[data-command]');
    if(!btn||![' ','Enter'].includes(e.key))return;
    e.preventDefault();
    if(!e.repeat)btn.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  });
  function enlarge(){
    if(!bank||!state?.series||state.round)return;
    dialog.querySelector('div').innerHTML=architecture(bank,state.row,state.series.notes,state.song,state.behavior);
    dialog.showModal();
    dialog.querySelector('div').scrollTo(0,0);
  }
  on(zoom,'click',enlarge);
  on(diagram,'click',enlarge);
  on(dialog,'click',e=>{if(e.target===dialog||e.target.closest('button'))dialog.close()});
  on(dialog,'close',()=>dialog.querySelector('div').replaceChildren());
  function tick(seconds){
    position=seconds;
    if(!head)return;
    head.setAttribute('transform',translate(fmt(seconds*scale),0));
    head.setAttribute('visibility',seconds>0?'visible':'hidden');
  }
  function refresh(){
    if(!state||signal.aborted)return;
    const {key,round,playing,series,guide,behavior,song,row}=state;
    section.hidden=round;
    if(round){
      if(dialog.open)dialog.close();
      stage.replaceChildren();diagram.replaceChildren();details.replaceChildren();
      for(const sel of pair.querySelectorAll('select'))sel.selectedIndex=-1;
      rendered=sourceId=head=null;
      return;
    }
    if(!bank)return;
    const narrow=section.clientWidth<840;
    section.classList.toggle('qa-compact',narrow);
    if(!series||!bank.waves[key]){
      if(rendered)stage.style.minHeight=stage.clientHeight+'px';
      stage.textContent=series?'Plot unavailable.':'Loading notes…';
      rendered=head=null;return;
    }
    example.hidden=false;zoom.hidden=false;
    const view=[row,behavior,song,narrow].join('-');
    if(view!==sourceId){
      diagram.innerHTML=architecture(bank,row,series.notes,song,behavior,narrow);
      if(dialog.open)dialog.querySelector('div').innerHTML=architecture(bank,row,series.notes,song,behavior);
      sourceId=view;
    }
    const id=[key,narrow,!!guide,picked[song]].join('-');
    if(rendered!==id){
      const focused=stage.contains(document.activeElement)?document.activeElement.dataset:null;
      stage.style.minHeight='';
      pair.querySelector('[data-role="tone"]').value=row;
      pair.querySelector('[data-role="hand"]').value=behavior;
      swap.disabled=row===behavior;
      for(const b of songs.querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.value===song);
      stage.innerHTML=drawPipeline(state,bank,narrow,picked[song]);
      const exampleRow=bank.transfer[song][behavior][picked[song]].row;
      const w=narrow?364:660;
      details.innerHTML=`<svg viewBox="0 0 ${w} 165" role="img" aria-label="Stored pitch, level, centroid and flatness of this retrieved note">${gestures(bank.library[behavior][exampleRow],4,4,w-8,instruments[behavior])}</svg>`;
      if(focused)stage.querySelector(`[data-command="${focused.command}"][data-value="${focused.value}"]`)?.focus({preventScroll:true});
      head=stage.querySelector('[data-playhead]');
      scale=(narrow?372:794)/bank.waves[key].duration;
      rendered=id;tick(position);
    }
    const button=stage.querySelector('[data-command="play"]');
    const caption=playing?'Pause':guide?'Play excerpt':'Play phrase';
    button.querySelector('[data-icon]').setAttribute('d',playing?'M-7 -8h5v16h-5zM2 -8h5v16h-5z':'M-6 -9L9 0L-6 9Z');
    button.querySelector('[data-action]').textContent=caption;
    button.setAttribute('aria-label',caption+' · archived audio');
  }
  const observer=new ResizeObserver(refresh);
  observer.observe(section);
  signal.addEventListener('abort',()=>{observer.disconnect();if(dialog.open)dialog.close()},{once:true});
  fetch('assets/quill/pipeline.json?v=3',{signal}).then(r=>{
    if(!r.ok)throw Error('Missing plot data');
    return r.json();
  }).then(data=>{bank=data;refresh()}).catch(()=>{
    // The bundled static diagram and listening panel still work without the lookup table.
    if(!signal.aborted)example.hidden=true;
  });
  return {tick,update(next){state=next;refresh()}};
}
