import {mountPipeline} from './quill-pipeline.js?v=3';
// The standalone project and the portfolio detail sheet share the same instrument.
const names={violin:'Violin',trumpet:'Trumpet',glass:'Glass'};
const code={violin:'B',trumpet:'T',glass:'Y'};
const COLORS={violin:'#5A6880',trumpet:'#B0763A',glass:'#3F8A86'};
const play='M7 4v16l13-8Z', pause='M5 4h5v16H5zM14 4h5v16h-5z';
const path='assets/quill/phrases/';
const songs={
  Folk:'In the Glass row, compare the Glass and Violin columns.',
  Haven:'Virtual MIDI recording. Compare the third note on trumpet.',
  Cove:'Offline render. Listen to the fourth attack and seventh release.'
};
// Keep the approach to the held note in each excerpt. Times refer to the original WAV.
const cues={
  Folk:{timbre:'glass',a:'glass',b:'violin',from:2.22,to:4.53,trimDb:-1.09},
  Haven:{timbre:'trumpet',a:'trumpet',b:'glass',from:0,to:2.61,trimDb:-2.55}
};
// Both the MIDI clips and the annotated excerpt share the plot's seconds axis.
function drawScore(g,notes,X,y,height,cursor){
  if(!notes?.length)return;
  const low=Math.min(...notes.map(n=>n.midi)),high=Math.max(...notes.map(n=>n.midi));
  g.save();
  g.font='10px "JetBrains Mono",monospace';g.textAlign='center';
  for(const n of notes){
    const x=X(n.start),width=Math.max(1,X(n.start+n.len)-x);
    const top=y+(high-n.midi)*(height-12)/Math.max(1,high-low);
    const active=cursor>=n.start&&cursor<n.start+n.len;
    g.fillStyle=active?'#303746':'#bfc9d5';
    g.beginPath();g.roundRect(x,top,width,12,Math.min(3,width/2));g.fill();
    if(width<26)continue;
    const note=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n.midi%12]+(Math.floor(n.midi/12)-1);
    g.fillStyle=active?'#fff':'#26272c';g.fillText(note,x+width/2,top+6);
  }
  g.restore();
}

// Break the trace across missing or out-of-range samples. One triangle
// marks the start of each excursion, without drawing a false plateau.
function drawContour(g,values,lane,X,fps,jump=Infinity){
  const {lo,hi,y0,h}=lane;
  const marks=[];
  let previous=null,edge=0;
  g.beginPath();
  values.forEach((v,i)=>{
    if(!Number.isFinite(v)){previous=null;edge=0;return}
    const x=X(i/fps);
    const direction=v<lo?1:v>hi?-1:0;
    if(direction){
      if(direction!==edge)marks.push([x,direction]);
      edge=direction;previous=null;return;
    }
    edge=0;
    const y=y0+h*(hi-v)/(hi-lo);
    if(previous===null||Math.abs(v-previous)>jump)g.moveTo(x,y);
    else g.lineTo(x,y);
    previous=v;
  });
  g.stroke();
  if(!marks.length)return;
  g.fillStyle=g.strokeStyle;
  g.beginPath();
  for(const [x,direction] of marks){
    const boundary=direction>0?y0+h:y0;
    g.moveTo(x-3,boundary);g.lineTo(x+3,boundary);
    g.lineTo(x,boundary+direction*4.5);g.closePath();
  }
  g.fill();
}

export function mount(root){
  const $=s=>root.querySelector(s), all=s=>Array.from(root.querySelectorAll(s));
  const events=new AbortController();
  const on=(target,event,fn)=>target.addEventListener(event,fn,{signal:events.signal});
  const viz=$('.qm-viz'),canvas=$('canvas'),status=$('.qm-status'),seek=$('.qm-seek');
  const intro=$('.qm-intro'), source=$('.qm-source'), main=$('.qm-main'), blind=$('.qm-blind');
  const cells=all('.qm-play').map(el=>{
    const [,timbre,behavior]=/folk_(\w+)T_(\w+)B\.wav$/.exec(el.dataset.src);
    el.innerHTML='<svg class="qm-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+play+'"/></svg><svg class="qm-wave" aria-hidden="true" viewBox="0 0 180 32" preserveAspectRatio="none"><path/></svg>';
    return {el,timbre,behavior,original:el.dataset.src};
  });
  let song='Folk',row=viz.dataset.row,behavior=viz.dataset.focus,data=null,round=null;
  let context,voice=null,position=0,playing=false,loop=false,raf,revision=0,ref=null;
  let guide=null,sequence=false,exploring=false;
  const explore=$('.qm-explore'), library=$('#qm-library');
  const guides=all('.qm-guide').map(el=>{
    const tune=el.dataset.guide, cue=cues[tune], both=el.querySelector('.qm-both');
    const samples=Array.from(el.querySelectorAll('[data-sample]'));
    return {el,tune,cue,both,samples};
  });
  const page=root.closest('.sheet-body')||document;
  const pipeline=mountPipeline(page.querySelector('.q-pipeline'),{
    on,signal:events.signal,
    action(command,value){
      if(round)return;
      if(command==='asset'){
        const [role,id]=value.split(':');
        $('.'+role+' [data-asset="'+id+'"]').click();
      }
      if(command==='song')$('[data-song="'+value+'"]').click();
      if(command==='swap')$('.qm-swap').click();
      if(command==='play')main.click();
    }
  });
  const piece=page.querySelector('.q-piece');
  const track=piece?.querySelector('audio');
  const listen=page.querySelector('.q-listen-jump'),video=page.querySelector('.q-demo');
  const frame=video?.querySelector('iframe');
  const original=page.querySelector('.qv-hear'),example=page.querySelector('.qv-mix');
  const research=page.querySelector('.q-study');
  function focusSection(section){
    section.focus({preventScroll:true});
    section.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  function goTo(section){
    pauseDemo();stopPiece();joins?.stop();stopRef();stop();
    focusSection(section);
  }
  on(page.querySelector('.q-research-jump'),'click',()=>goTo(research));
  function showReflection(){
    page.querySelector('.q-join').open=true;
    goTo(page.querySelector('#q-reflection'));
  }
  on(page.querySelector('.q-reflection-jump'),'click',showReflection);
  on(research.querySelector('.q-find-join'),'click',showReflection);
  function pauseDemo(){
    frame?.contentWindow?.postMessage(JSON.stringify({event:'command',func:'pauseVideo',args:[]}), 'https://www.youtube.com');
  }
  function stopPiece(){track?.pause()}
  if(listen)on(listen,'click',()=>{
    pauseDemo();
    focusSection(page.querySelector('.q-overview')||root);
  });
  const desktop=page.querySelector('.q-desktop');
  on(page.querySelector('.q-jump'),'click',()=>goTo(desktop));
  const views={
    workspace:["Trumpet timbre and violin behavior above nine MIDI notes", "Nine MIDI notes with trumpet timbre and violin gestures."],
    swapped:["Violin timbre and trumpet behavior after Swap", "After Swap, violin timbre with trumpet gestures. Same nine notes."],
    scope:["The Scope view in the Studio workspace", "Scope shows reference harmonics, pitch and energy for this pair."],
    capture:["A 6.5-second violin recording in the Capture window", "Save both stores this violin excerpt’s timbre and gestures separately."]
  };
  const buttons=[...desktop.querySelectorAll('[data-view]')];
  for(const button of buttons)on(button,'click',()=>{
    const view=button.dataset.view;
    const [alt,caption]=views[view],link=desktop.querySelector('a'),img=link.querySelector('img');
    buttons.forEach(b=>b.setAttribute('aria-pressed',b===button));
    img.alt=alt;img.src=link.href='images/quill-147-'+view+'.jpg';
    desktop.querySelector('figcaption').textContent=caption;
  });
  const buffers=new Map(),charts=new Map();
  const key=(t,b)=>song==='Folk'?'folk_'+t+'T_'+b+'B':song+code[t]+code[b];
  const selected=()=>cells.find(c=>c.timbre===row&&c.behavior===behavior);
  const rowKeys=()=>cells.filter(c=>c.timbre===row).map(c=>({key:key(row,c.behavior),behavior:c.behavior}));
  const masked=()=>round&&!round.guess;
  const duration=()=>song==='Folk'?7.15:6.54;
  const joins=mountJoins(page.querySelector('.q-join'),{
    on,signal:events.signal,fade,duck:()=>duck(),
    audio:()=>context??=new AudioContext(),
    claim(){pauseDemo();stopPiece();stopRef();if(playing)stop()}
  });
  const duck=()=>document.dispatchEvent(new CustomEvent('score:duck',{detail:{on:playing||!!ref||!!joins?.active()||!!(track&&!track.paused)}}));

  // The final recording is optional. Never request an empty URL or show a blank player.
  if(track && piece.dataset.track){
    on(track,'loadedmetadata',()=>{piece.hidden=false});
    on(track,'error',()=>{piece.hidden=true;duck()});
    on(track,'play',()=>{
      joins?.stop();stopRef();stop();duck();
      pauseDemo();
    });
    on(track,'pause',duck);
    on(track,'ended',duck);
    track.preload='metadata';
    track.src=piece.dataset.track;
  }
  function stopForVideo(){
    stopPiece();joins?.stop();stopRef();stop();
  }
  // The portfolio sheet owns its player. The standalone page uses the embed directly.
  if(page===document && frame){
    const subscribe=()=>{
      const send=msg=>frame.contentWindow?.postMessage(JSON.stringify(msg),'https://www.youtube.com');
      send({event:'listening'});
      send({event:'command',func:'addEventListener',args:['onStateChange']});
    };
    on(frame,'load',subscribe);
    on(window,'message',event=>{
      if(event.origin!=='https://www.youtube.com'||event.source!==frame.contentWindow)return;
      let msg;
      try{msg=JSON.parse(event.data)}catch{return}
      if(msg?.event==='onStateChange' && msg.info===1 && (playing||ref||joins?.active()||(track&&!track.paused)))stopForVideo();
    });
    subscribe();
  }else on(document,'quill:video',stopForVideo);

  // The original plots use one time axis for the three behavior sources.
  function draw(t){
    if(!data||!canvas)return;
    const dpr=window.devicePixelRatio||1,W=canvas.clientWidth,H=canvas.clientHeight;
    if(canvas.width!==Math.round(W*dpr)||canvas.height!==Math.round(H*dpr)){canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);}
    const g=canvas.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
    const css=getComputedStyle(document.documentElement);
    const ink=css.getPropertyValue('--muted').trim()||'#63646A',line='rgba(38,39,44,.12)';
    const padL=W<420?48:64,padR=10,gap=33,top=104,pH=Math.round((H-top-gap-22)*0.55),lH=H-top-gap-22-pH;
    const dur=duration(),focus=key(row,behavior);
    const X=s=>padL+(W-padL-padR)*Math.min(1,s/dur);
    const lanes=[{y0:top,h:pH,lo:-60,hi:60,ticks:[-50,0,50],unit:'¢',title:W<360?'Pitch offset (cents)':'Pitch, cents from the written note'},
                 {y0:top+pH+gap,h:lH,lo:-40,hi:0,ticks:[-40,-20,0],unit:'dB',title:W<360?'dB from clip peak RMS':'Level in dB relative to each clip’s peak RMS'}];
    g.font='11px "JetBrains Mono", monospace';g.textBaseline='middle';
    g.fillStyle=ink;g.textAlign='left';g.fillText('MIDI',padL,10);
    if(guide){
      g.fillStyle='rgba(90,104,128,.09)';
      g.fillRect(X(guide.from),20,X(guide.to)-X(guide.from),53);
      g.fillStyle=ink;g.textAlign='right';g.fillText('Excerpt '+guide.from.toFixed(2)+'–'+guide.to.toFixed(2)+' s',W-padR,10);
    }
    for(const n of data.notes){
      g.fillStyle=line;
      for(const lane of lanes)g.fillRect(X(n.start),lane.y0,1,lane.h);
      g.fillRect(X(n.start),20,1,53);
    }
    drawScore(g,data.notes,X,21,51,t);
    lanes.forEach(L=>{
      g.fillStyle=ink;g.textAlign='left';g.fillText(L.title,padL,L.y0-14);
      L.ticks.forEach(v=>{const y=L.y0+L.h*(L.hi-v)/(L.hi-L.lo);g.strokeStyle=line;g.lineWidth=1;g.beginPath();g.moveTo(padL,y);g.lineTo(W-padR,y);g.stroke();g.textAlign='right';g.fillText(`${v>0?'+':''}${v} ${L.unit}`,padL-6,y);});
    });
    if(guide){
      g.fillStyle='rgba(90,104,128,.075)';
      for(const lane of lanes)g.fillRect(X(guide.from),lane.y0,X(guide.to)-X(guide.from),lane.h);
    }

    const keys=rowKeys().filter(k=>!guide||k.behavior===guide.a||k.behavior===guide.b);
    const order=keys.filter(k=>k.key!==focus).concat(keys.filter(k=>k.key===focus));
    order.forEach(k=>{const c=data.clips[k.key];if(!c)return;const on=!focus||k.key===focus;
      g.strokeStyle=COLORS[k.behavior]||ink;g.globalAlpha=on?1:.28;g.lineWidth=on?1.8:1.2;
      drawContour(g,c.cents,lanes[0],X,data.fps,60);
      drawContour(g,c.db,lanes[1],X,data.fps);
    });
    g.globalAlpha=1;
    if(t!=null){const x=X(Math.min(t,dur));g.strokeStyle='#26272C';g.lineWidth=1;g.beginPath();g.moveTo(x,18);g.lineTo(x,75);for(const l of lanes){g.moveTo(x,l.y0);g.lineTo(x,l.y0+l.h)}g.stroke();}
    g.fillStyle=ink;g.textAlign='right';g.fillText(`${dur.toFixed(1)} s`,W-padR,H-8);g.textAlign='left';g.fillText('0 s',padL,H-8);
  }
  function plot(){
    if(!viz.hidden)draw(position);
  }
  function chart(){
    const tune=song;
    data=charts.get(tune)||null;
    if(data)return;
    canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
    const url=tune==='Folk'?viz.dataset.curves:path+tune+'.json';
    fetch(url,{signal:events.signal}).then(r=>{
      if(!r.ok)throw Error('Chart unavailable');
      return r.json();
    }).then(d=>{
      charts.set(tune,d);
      if(song===tune&&!events.signal.aborted){data=d;render()}
    }).catch(()=>{
      if(song===tune&&!events.signal.aborted)status.textContent='The curves could not load. You can still play the clips.';
    });
  }
  // Cell thumbnails are envelopes of the measured levels, not a second signal.
  function envelope(cell){
    const db=data?.clips[key(cell.timbre,cell.behavior)]?.db;
    const bars=cell.el.querySelector('.qm-wave path');
    if(!db){bars.removeAttribute('d');return}
    if(bars.dataset.song===song&&bars.hasAttribute('d'))return;
    let d='';
    for(let j=0;j<60;j++){
      const level=Math.max(...db.slice(Math.floor(j*db.length/60),Math.floor((j+1)*db.length/60)));
      const h=Math.max(1,Math.round(15*10**(level/35)));
      d+='M'+(3*j)+' '+(16-h)+'h2v'+(2*h)+'h-2Z';
    }
    bars.setAttribute('d',d);bars.dataset.song=song;
  }
  function clock(){
    if(!voice)return position;
    const d=voice.node.buffer.duration, elapsed=voice.offset+Math.max(0,context.currentTime-voice.start);
    return voice.node.loop?elapsed%d:Math.min(elapsed,d);
  }
  function tick(){
    cancelAnimationFrame(raf);
    if(voice)position=clock();
    const d=duration();
    seek.max=d;seek.value=position;
    seek.style.setProperty('--progress',100*Math.min(position/d,1)+'%');
    seek.setAttribute('aria-valuetext',position.toFixed(1)+' of '+d.toFixed(1)+' seconds');
    $('.qm-time').textContent=position.toFixed(1)+' / '+d.toFixed(1)+'s';
    plot();
    pipeline?.tick(position);
    if(playing)raf=requestAnimationFrame(tick);
  }
  function render(){
    const q=!!round,hide=!!masked(),cur=selected();
    example.disabled=q;
    example.setAttribute('aria-pressed',String(playing&&guide===cues.Folk&&behavior===guide.b&&!sequence));
    $('.qm-grid').hidden=q;
    $('.q-full').hidden=!guide||q;
    $('.q-assets').hidden=q;
    $('.q-listen-head').hidden=q;
    $('.q-more').hidden=q;
    for(const b of all('[data-asset]')){
      const id=b.closest('.tone')?row:behavior;
      b.setAttribute('aria-pressed',!q&&b.dataset.asset===id);
    }
    $('.qm-guides').hidden=q;
    $('.qm-toolbar').hidden=q;
    library.hidden=q||!exploring;
    explore.setAttribute('aria-expanded',String(exploring));
    explore.textContent=exploring?'Close matrix −':'All combinations +';
    for(const g of guides){
      const active=guide===g.cue;
      const running=active&&sequence&&playing;
      g.both.textContent=running?'Stop':'Play A → B';
      g.both.setAttribute('aria-label',(running?'Stop comparison':'Play A then B')+' on '+g.cue.timbre);
      g.both.classList.toggle('is-running',running);
      for(const b of g.samples){
        const on=active&&behavior===b.dataset.sample;
        b.setAttribute('aria-pressed',String(on));
        b.classList.toggle('is-playing',on&&playing);
      }
    }
    $('.qm-quiz').hidden=!q;
    viz.hidden=hide;
    source.hidden=q||song==='Folk';
    if(song==='Folk')$('.qm-midi').removeAttribute('href');
    else $('.qm-midi').href=path+song+'.mid';
    intro.textContent=q?'Listen for the attack, pitch and decay.':songs[song];
    if(q){
      $('.qm-question').textContent='You’re hearing '+names[row].toLowerCase()+'. Which recording supplied the gesture?';
      $('.qm-result').textContent=hide?'':(round.guess===behavior?'Correct. ':'You chose '+names[round.guess]+'. ')+'The gesture comes from the '+names[behavior].toLowerCase()+'.';
      $('.qm-again').hidden=hide;
      all('[data-guess]').forEach(b=>{
        b.disabled=!hide;b.classList.toggle('qm-answer',!hide&&b.dataset.guess===behavior);
      });
    }
    blind.textContent=q?'End round':'Try it blind';
    $('.qm-swap').hidden=q;$('.qm-swap').disabled=q||row===behavior;
    $('.qm-pair').textContent=(guide?(behavior===guide.a?'A · ':'B · '):'')+names[row]+' × '+(hide?'?':names[behavior]+' gesture');
    all('[data-song]').forEach(b=>{b.disabled=q;b.setAttribute('aria-pressed',b.dataset.song===song)});
    all('.qm-head').forEach(b=>b.classList.toggle('qm-active',!q&&b.textContent===names[behavior]));
    all('.qm-row').forEach(b=>b.classList.toggle('qm-active',!q&&b.textContent===names[row]));
    for(const c of cells){
      const active=!q&&c===cur;
      c.el.classList.toggle('is-chosen',active);
      c.el.classList.toggle('is-playing',active&&playing);
      c.el.setAttribute('aria-pressed',active);
      c.el.querySelector('.qm-icon path').setAttribute('d',active&&playing?pause:play);
      envelope(c);
    }
    main.title=playing?'Pause':'Play';main.setAttribute('aria-label',main.title);
    main.querySelector('path').setAttribute('d',playing?pause:play);
    $('.qm-loop').setAttribute('aria-pressed',loop);
    $('.qm-viz-now').textContent=names[row]+' timbre · '+song;
    canvas.setAttribute('aria-label','MIDI, pitch and loudness for '+names[row]+' timbre, '+(guide?'two':'three')+' gesture sources');
    const sources=guide?[guide.a,guide.b]:Object.keys(names);
    $('.qm-viz-legend').innerHTML=sources.map(b=>{
      const label=guide?(b===guide.a?'A · ':'B · ')+names[b]:names[b];
      return '<span class="'+(!hide&&behavior===b?'on':'')+'"><i style="background:'+COLORS[b]+'"></i>'+label+'</span>';
    }).join('');
    pipeline?.update({song,row,behavior,key:key(row,behavior),guide,series:data,round:!!round,playing});
    tick();
  }

  function fade(v,at,dt){
    if(!v)return;
    v.node.onended=null;
    v.gain.gain.cancelScheduledValues(at);
    v.gain.gain.setValueAtTime(v.gain.gain.value,at);
    v.gain.gain.linearRampToValueAtTime(0,at+dt);
    v.node.stop(at+dt+.002);
  }
  function stopRef(){
    if(!ref)return;
    if(ref.audio){ref.audio.onended=null;ref.audio.pause()}
    if(ref.voice)fade(ref.voice,context.currentTime,.009);
    ref.button.setAttribute('aria-pressed','false');
    ref=null;duck();
  }
  function stop(reset=false){
    sequence=false;revision++;
    position=reset?(guide?.from??0):clock();
    if(voice)fade(voice,context.currentTime,.012);
    voice=null;playing=false;duck();render();
  }
  function clip(b){
    const src=song==='Folk'?cells.find(c=>c.timbre===row&&c.behavior===b).original:path+key(row,b)+'.wav';
    return loadAudio(src);
  }
  function loadAudio(src){
    if(!buffers.has(src)){
      buffers.set(src,fetch(src,{signal:events.signal}).then(r=>{
        if(!r.ok)throw Error('Missing clip');
        return r.arrayBuffer();
      }).then(b=>context.decodeAudioData(b)).catch(e=>{buffers.delete(src);throw e}));
    }
    return buffers.get(src);
  }
  async function start(offset){
    pauseDemo();stopPiece();joins?.stop();stopRef();
    const token=++revision;
    if(offset!=null)position=offset;
    playing=true;status.textContent='';duck();render();
    try{
      context??=new AudioContext();
      const [,audio]=await Promise.all([context.resume(),clip(behavior),
        sequence&&guide?clip(guide.b):null]);
      if(token!==revision)return;
      // Use the old source's clock after decoding so a swap stays on the beat.
      const at=context.currentTime;
      let t=(offset??clock())%audio.duration;
      if(guide&&(t<guide.from||t>=guide.to-.02))t=guide.from;
      const node=context.createBufferSource(),gain=context.createGain();
      node.buffer=audio;node.loop=loop&&!guide;
      node.connect(gain).connect(context.destination);
      const dt=Math.min(voice ? .035 : .006,guide?(guide.to-t)/3:Infinity);
      gain.gain.setValueAtTime(0,at);
      // Match overall RMS within each guided pair without compressing the note envelope.
      const level=guide&&behavior===guide.a?10**(guide.trimDb/20):1;
      gain.gain.linearRampToValueAtTime(level,at+dt);
      if(guide){
        const end=at+guide.to-t;
        gain.gain.setValueAtTime(level,Math.max(at+dt,end-.018));
        gain.gain.linearRampToValueAtTime(0,Math.max(at+dt,end));
      }
      fade(voice,at,dt);
      voice={node,gain,start:at,offset:t};
      node.onended=()=>{
        if(voice?.node!==node)return;
        voice=null;position=guide?guide.from:0;
        if(token!==revision)return;
        if(guide&&sequence&&behavior===guide.a){behavior=guide.b;start(guide.from);return}
        if(guide&&loop){if(sequence)behavior=guide.a;start(guide.from);return}
        sequence=false;playing=false;duck();render();
      };
      if(guide)node.start(at,t,guide.to-t);else node.start(at,t);
      tick();
    }catch(e){
      if(token!==revision)return;
      stop();status.textContent='Couldn’t play this clip. Press Play to retry.';
    }
  }
  function leaveGuide(){
    guide=null;sequence=false;
  }
  function audition(g,b,both){
    const same=guide===g.cue;
    if(same&&playing&&(both?sequence:behavior===b&&!sequence)){stop(true);return}
    const sync=same&&playing&&!both&&behavior!==b;
    if(!sync)stop(true);
    exploring=false;
    if(song!==g.tune){song=g.tune;source.open=false;chart()}
    row=g.cue.timbre;behavior=b;guide=g.cue;sequence=both;
    start(sync?undefined:guide.from);
  }
  // The plotted note is row 7 of the violin capture, also present in refB.
  // Folk is an independent render. Its button uses the first comparison's B clip.
  original.hidden=example.hidden=false;
  on(original,'click',async()=>{
    if(ref?.button===original){stopRef();return}
    pauseDemo();stopPiece();joins?.stop();stopRef();stop();
    const error=page.querySelector('.qv-status');
    error.textContent='';
    const request=ref={button:original};
    original.setAttribute('aria-pressed','true');duck();
    try{
      context??=new AudioContext();
      const [,audio]=await Promise.all([context.resume(),loadAudio(path+'refB.wav')]);
      if(ref!==request)return;
      const node=context.createBufferSource(),gain=context.createGain();
      const at=context.currentTime,length=1.080;
      node.buffer=audio;node.connect(gain).connect(context.destination);
      gain.gain.setValueAtTime(0,at);
      gain.gain.linearRampToValueAtTime(1,at+.008);
      gain.gain.setValueAtTime(1,at+length-.015);
      gain.gain.linearRampToValueAtTime(0,at+length);
      request.voice={node,gain};
      node.onended=()=>{
        if(ref===request){request.voice=null;stopRef()}
      };
      node.start(at,4.609,length);
    }catch{
      if(ref===request){stopRef();error.textContent='Couldn’t load the violin note. Try again.'}
    }
  });
  on(example,'click',()=>audition(guides.find(g=>g.tune==='Folk'),cues.Folk.b,false));
  for(const g of guides){
    on(g.both,'click',()=>audition(g,g.cue.a,true));
    for(const b of g.samples)on(b,'click',()=>audition(g,b.dataset.sample,false));
  }
  on($('.q-grid-jump'),'click',()=>{
    goTo(viz);
    if(!exploring)explore.click();
  });
  on(explore,'click',()=>{
    exploring=!exploring;
    if(exploring&&guide){
      leaveGuide();
      if(playing)start(clock());else position=0;
    }
    render();
  });
  function jump(time){
    if(guide){leaveGuide();render()}
    stopRef();
    position=Math.max(0,Math.min(time,duration()-.01));
    if(playing)start(position);else tick();
  }
  on(seek,'input',()=>jump(Number(seek.value)));
  on(canvas,'click',e=>{
    const box=canvas.getBoundingClientRect(),left=box.width<420?48:64;
    jump(duration()*(e.clientX-box.left-left)/(box.width-left-10));
  });
  on($('.q-full'),'click',()=>{
    leaveGuide();start(0);
  });
  on(main,'click',()=>playing?stop():start());
  on($('.qm-restart'),'click',()=>start(guide?guide.from:0));
  on($('.qm-loop'),'click',()=>{
    loop=!loop;
    if(voice&&!guide){
      // Reschedule at the current offset when leaving a repeated passage.
      if(!loop)start(clock());else voice.node.loop=true;
    }
    render();
  });
  for(const c of cells)on(c.el,'click',()=>{
    if(round)return;
    if(!guide&&playing&&selected()===c){stop();return}
    leaveGuide();row=c.timbre;behavior=c.behavior;start();
  });
  for(const b of all('[data-asset]'))on(b,'click',()=>{
    if(round)return;
    const id=b.dataset.asset;
    leaveGuide();stopRef();
    if(b.closest('.tone'))row=id;else behavior=id;
    if(playing)start();else render();
  });
  on($('.qm-swap'),'click',()=>{
    leaveGuide();[row,behavior]=[behavior,row];
    stopRef();
    if(playing)start();else render();
  });
  for(const b of all('[data-song]'))on(b,'click',()=>{
    if((song===b.dataset.song&&!guide)||round)return;
    const active=playing;
    leaveGuide();stopRef();stop(true);status.textContent='';source.open=false;
    song=b.dataset.song;chart();
    if(active)start(0);else render();
  });
  function quiz(){
    leaveGuide();stopRef();stop(true);
    const saved=round?.before||behavior;
    round={before:saved,guess:null};
    behavior=Object.keys(names)[Math.floor(Math.random()*3)];
    start(0);
    $('[data-guess]').focus({preventScroll:true});
  }
  on(blind,'click',()=>{
    if(!round){quiz();return}
    stop(true);behavior=round.before;round=null;render();
  });
  on($('.qm-again'),'click',quiz);
  for(const b of all('[data-guess]'))on(b,'click',()=>{
    if(!masked())return;
    round.guess=b.dataset.guess;
    render();$('.qm-again').focus({preventScroll:true});
  });
  for(const button of all('[data-ref]'))on(button,'click',()=>{
    if(ref?.button===button){stopRef();return}
    pauseDemo();stopPiece();joins?.stop();stopRef();stop();status.textContent='';
    const audio=new Audio(path+'ref'+button.dataset.ref+'.wav');
    ref={audio,button};button.setAttribute('aria-pressed','true');duck();
    audio.onended=()=>{if(ref?.audio===audio)stopRef()};
    audio.play().catch(()=>{
      if(ref?.audio!==audio)return;
      stopRef();status.textContent='Couldn’t load this excerpt. Try again.';
    });
  });
  on(source,'toggle',()=>{if(!source.open&&ref?.audio)stopRef()});
  const observer=new ResizeObserver(plot);
  observer.observe(canvas);
  on(window,'pagehide',()=>{stopPiece();joins?.stop();stopRef();stop()});
  chart();render();
  return ()=>{
    stopPiece();events.abort();joins?.destroy();observer.disconnect();stopRef();stop(true);
    cancelAnimationFrame(raf);buffers.clear();context?.close();
  };
}


// A time-aligned excerpt from the violin connection pilot. The same fourth-note
// annotation and 20 ms RMS windows are used for all three level traces.
function mountJoins(panel,{on,signal,fade,duck,audio,claim}){
  if(!panel)return;
  const $=selector=>panel.querySelector(selector);
  const canvas=$('canvas'),slider=$('input'),toggle=$('.q-start'),repeat=$('.q-repeat');
  const versions=[...panel.querySelectorAll('.q-versions button')];
  const folder='assets/quill/joins/', warning=$('.q-join-alert');
  let series,loading, ctx, current, frame, active=false, loop=false;
  let which=0, cursor=0, generation=0;
  const left=46, right=12, buffers=new Map();
  const from=()=>loop ? .80 : 0, to=()=>loop?1.93:Number(slider.max);

  function load(){
    return loading??=fetch(folder+'levels.json',{signal}).then(r=>{
      if(!r.ok)throw Error('Missing levels');
      return r.json();
    }).then(d=>{
      series=d;
      versions.forEach((b,i)=>b.querySelector('b').textContent=d.clips[i].dip.toFixed(1)+' dB');
      update();
    }).catch(e=>{loading=null;throw e});
  }
  function readClip(file){
    if(!buffers.has(file))buffers.set(file,fetch(folder+file,{signal})
      .then(r=>{if(!r.ok)throw Error(file);return r.arrayBuffer()})
      .then(bytes=>ctx.decodeAudioData(bytes))
      .catch(e=>{buffers.delete(file);throw e}));
    return buffers.get(file);
  }
  function draw(){
    if(!series||!panel.open||!canvas.clientWidth)return;
    const W=canvas.clientWidth,H=canvas.clientHeight,dpr=devicePixelRatio||1;
    if(canvas.width!==Math.round(W*dpr)||canvas.height!==Math.round(H*dpr)){
      canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
    }
    const g=canvas.getContext('2d'),bottom=H-24,top=82;
    const X=t=>left+(W-left-right)*t/series.duration;
    const Y=db=>top+(bottom-top)*(-db-10)/45;
    const x=X(series.onset);
    g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
    g.font='11px "JetBrains Mono",monospace';g.textBaseline='middle';
    g.fillStyle='#63646A';g.textAlign='right';
    for(const db of [-10,-20,-30,-40,-50]){
      g.fillText(String(db),left-7,Y(db));
      g.fillStyle='rgba(38,39,44,.1)';g.fillRect(left,Y(db),W-left-right,1);
      g.fillStyle='#63646A';
    }
    g.fillText('dBFS',left-7,top-12);g.fillText('2.56 s',W-right,H-7);
    g.textAlign='left';g.fillText('0 s',left,H-7);
    // The bars keep the violinist's timing across all three renders.
    const barLabel='Recorded notes',marker='Note 4 · 1.275 s';
    const available=x-g.measureText(marker).width/2-10;
    const labelStart=Math.max(0,Math.min(left,available-g.measureText(barLabel).width));
    g.fillText(barLabel,labelStart,12,available-labelStart);
    g.textAlign='center';g.fillStyle='#26272C';g.fillText(marker,x,12);
    drawScore(g,series.score,X,26,42,cursor);
    if(loop){
      g.fillStyle='rgba(90,104,128,.08)';
      g.fillRect(X(from()),top,X(to())-X(from()),bottom-top);
    }
    g.fillStyle='rgba(90,104,128,.12)';
    g.fillRect(X(series.onset-.06),top,X(.12)-left,bottom-top);
    g.strokeStyle='#63646A';g.setLineDash([3,3]);g.lineWidth=1;
    g.beginPath();g.moveTo(x,23);g.lineTo(x,bottom);g.stroke();g.setLineDash([]);
    for(const i of [0,1,2].filter(i=>i!==which).concat(which)){
      g.strokeStyle=getComputedStyle(versions[i]).getPropertyValue('--trace').trim();
      g.lineWidth=i===which?2.2:1.25;g.globalAlpha=i===which?1:.4;
      g.beginPath();
      series.clips[i].db.forEach((v,j)=>g.lineTo(X(series.first+j*series.dt),Y(v)));
      g.stroke();
    }
    g.globalAlpha=1;g.fillStyle='#26272C';g.fillRect(X(cursor),22,1,bottom-20);
  }
  function clock(){
    return current?Math.min(current.end,current.offset+Math.max(0,ctx.currentTime-current.start)):cursor;
  }
  function update(){
    cancelAnimationFrame(frame);
    cursor=clock();slider.value=cursor;
    slider.style.setProperty('--progress',100*cursor/Number(slider.max)+'%');
    $('.qm-time').textContent=cursor.toFixed(2)+' / 2.56s';
    slider.setAttribute('aria-valuetext',cursor.toFixed(2)+' of 2.56 seconds');
    draw();
    if(current)frame=requestAnimationFrame(update);
  }
  function render(){
    versions.forEach((b,i)=>{
      b.setAttribute('aria-pressed',i===which);
      b.classList.toggle('is-playing',active&&i===which);
    });
    toggle.setAttribute('aria-label',(active?'Pause':'Play')+' violin comparison');
    toggle.querySelector('path').setAttribute('d',active?pause:play);
    repeat.setAttribute('aria-pressed',loop);
    update();
  }
  function stop(){
    generation++;
    cursor=clock();
    if(current)fade(current,ctx.currentTime,.009);
    current=null;active=false;duck();render();
  }
  async function start(offset){
    claim();
    const token=++generation;
    active=true;warning.textContent='';duck();render();
    try{
      ctx=audio();
      const selected=which;
      await Promise.all([ctx.resume(),load()]);
      if(token!==generation)return;
      const buffer=await readClip(series.clips[selected].file);
      if(token!==generation)return;
      const at=ctx.currentTime,end=to();
      let t=offset??clock();
      if(t<from()||t>end-.025)t=from();
      const node=ctx.createBufferSource(),gain=ctx.createGain();
      node.buffer=buffer;node.connect(gain).connect(ctx.destination);
      const finish=at+end-t;
      gain.gain.setValueAtTime(0,at);
      gain.gain.linearRampToValueAtTime(1,at+.009);
      gain.gain.setValueAtTime(1,finish-.012);
      gain.gain.linearRampToValueAtTime(0,finish);
      fade(current,at,.009);
      current={node,gain,offset:t,start:at,end};
      node.onended=()=>{
        if(current?.node!==node)return;
        current=null;cursor=from();
        if(token!==generation)return;
        if(loop)start(cursor);else stop();
      };
      node.start(at,t,end-t);update();
    }catch(e){
      if(token!==generation)return;
      stop();warning.textContent='Could not load the comparison. Press play to retry.';
    }
  }
  function seek(t){
    cursor=Math.min(Number(slider.max)-.005,Math.max(0,t));
    if(cursor<from()||cursor>=to())loop=false;
    if(active)start(cursor);else render();
  }
  versions.forEach((b,i)=>on(b,'click',()=>{
    if(i===which&&active){stop();return}
    which=i;start();
  }));
  on(toggle,'click',()=>active?stop():start());
  on(repeat,'click',()=>{
    loop=!loop;
    if(loop)start(from());else if(active)start();else render();
  });
  on(slider,'input',()=>seek(Number(slider.value)));
  on(canvas,'click',e=>{
    const box=canvas.getBoundingClientRect();
    seek(Number(slider.max)*(e.clientX-box.left-left)/(box.width-left-right));
  });
  function showComparison(){
    if(!panel.open){stop();return}
    warning.textContent='';
    load().catch(()=>{if(!signal.aborted)warning.textContent='Could not load the plot. Press play to retry.'});
    render();
  }
  on(panel,'toggle',showComparison);
  if(panel.open)showComparison();
  const resize=new ResizeObserver(draw);
  resize.observe(canvas);
  return {active:()=>active,stop:()=>{if(active)stop()},destroy(){stop();resize.disconnect();buffers.clear()}};
}
