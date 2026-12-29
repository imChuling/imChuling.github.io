// Shared transport for each pair of controls in the public Project example.
(() => {
  const project = document.querySelector('#listening-project');
  if (!project) return;
  const status = document.getElementById('problem');
  const songs = Array.from(project.querySelectorAll('audio'));
  const clock = n => {
    const t = Math.max(0, Math.round(n));
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  };
  // The portfolio can open this page inside its project sheet.
  let host;
  try { if (parent !== window && location.protocol !== 'file:') host = parent.document; } catch {}
  const demo = project.querySelector('.song iframe');
  let demoFocused = false;
  function duck() {
    const on = songs.some(s=>!s.paused && !s.ended);
    host?.dispatchEvent(new CustomEvent('score:duck', {detail:{on,pocket:true}}));
  }
  function stopTakes() { songs.forEach(s=>s.pause()); }
  // Suno runs on another origin. Reload it only when leaving an active preview.
  function resetDemo() {
    if (!demoFocused) return;
    demoFocused = false;
    demo.src = demo.src;
  }
  function stopAll() { stopTakes(); resetDemo(); }
  window.addEventListener('blur', () => requestAnimationFrame(() => {
    if (document.activeElement !== demo) return;
    demoFocused = true;
    stopTakes();
  }));
  project.querySelector('.song a').addEventListener('click',stopAll);
  window.addEventListener('message', e => { if(e.source === parent && e.data === 'pp:pause') stopAll(); });
  const lifetime = new AbortController();
  window.addEventListener('pagehide', e => { stopAll(); duck(); if(!e.persisted) lifetime.abort(); });
  // The homepage sheet mounts only the markup, without the standalone script.
  host?.addEventListener('click', e => {
    if (e.target.closest('.pp-film a,.pp-viewbar a,.pp-links a[href*="youtube.com"]')) stopAll();
  }, {signal:lifetime.signal});
  host?.addEventListener('score:detail', e => { if(!e.detail.open) stopAll(); }, {signal:lifetime.signal});
  const controls = Array.from(project.querySelectorAll('[data-player]'));
  for (const audio of songs) {
    const rows = controls.filter(row => row.dataset.player === audio.id);
    const title = audio.getAttribute('aria-label');
    const expected = Number(rows[0].querySelector('input').max);
    const length = () => Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : expected;
    function render() {
      const playing = !audio.paused && !audio.ended;
      const total = length(), at = audio.ended ? 0 : audio.currentTime;
      for(const row of rows){
        const slider = row.querySelector('input');
        row.classList.toggle('playing',playing);
        row.querySelector('button').setAttribute('aria-label',(playing ? 'Pause ' : 'Play ') + title);
        slider.max = total;
        slider.value = at;
        slider.setAttribute('aria-valuetext',clock(at) + ' of ' + clock(total));
        row.style.setProperty('--at', Math.min(100,100 * at / total) + '%');
        row.querySelector('time').textContent = clock(total-at);
      }
    }
    function showError() {
      status.hidden=false;
      status.textContent = title + ' could not play. ';
      const link = document.createElement('a');
      link.href = audio.src; link.target = '_blank'; link.rel = 'noopener';
      link.textContent = 'Open the recording ↗'; status.append(link);
      render(); duck();
    }
    for (const row of rows) {
      row.querySelector('button').addEventListener('click', async () => {
        if (!audio.paused) { audio.pause(); return; }
        resetDemo();
        songs.forEach(other => { if (audio!==other) other.pause(); });
        status.hidden=true;
        if(audio.error) audio.load();
        try { await audio.play(); } catch(e){ if(e.name!=='AbortError') showError(); }
      });
      row.querySelector('input').addEventListener('input', e => {
        audio.currentTime = e.target.valueAsNumber;
        render();
      });
    }
    for(const ev of ['timeupdate','loadedmetadata','durationchange','seeked']) audio.addEventListener(ev,render);
    for(const ev of ['play','pause','ended']) audio.addEventListener(ev,()=>{render();duck();});
    audio.addEventListener('error',showError);
    render();
  }
  project.classList.add('enhanced');

  const byId = id => document.getElementById(id);
  const actions = project.querySelector('.actions'), actionStatus = byId('action-status');
  actions.hidden=false;
  for (const id of ['done','skip','undo']) byId(id).onclick=()=>{
    byId('undo').hidden=actionStatus.hidden=id==='undo';
    byId('done').hidden=byId('skip').hidden=id!=='undo';
    actionStatus.textContent=id==='undo'?'':(id==='done'?'Completed':'Skipped')+' in this preview only.';
  };

})();
