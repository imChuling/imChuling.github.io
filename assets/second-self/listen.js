// The portfolio opens this page in a sheet. Keep playback local to its lifetime.
(() => {
  function mountLyrics(root, jump, audio, playAt, on) {
    const parts = [...root.querySelectorAll('.ss-part')];
    const buttons = [...root.querySelectorAll('[data-start]')];
    const view = root.querySelector('.ss-view');
    const play = root.querySelector('.ss-play');
    const ending = root.querySelector('.ss-ending');
    const coda = Number(root.dataset.coda);
    // Leave a little room before each consonant. Device act changes occur in the rests.
    const entries = buttons.map(b => Number(b.dataset.start) - 0.32);
    ending.querySelector('span').textContent = parts[3].querySelector('.ss-stanza:last-child span:last-child').textContent;

    let previous;
    const sync = () => {
      const t = audio.currentTime;
      const atEnd = t >= coda;
      const active = atEnd ? -1 : Math.max(0, entries.filter(start => t >= start).length - 1);
      const label = audio.ended ? 'Replay' : audio.paused ? 'Play' : 'Pause';
      if (play.textContent !== label) play.textContent = label;
      if (previous === active) return;
      previous = active;
      parts.forEach((part,i) => {
        part.classList.toggle('is-current', i === active);
        if (i === active) buttons[i].setAttribute('aria-current','true');
        else buttons[i].removeAttribute('aria-current');
      });
      ending.hidden = !atEnd;
    };

    on(root,'toggle', () => jump.setAttribute('aria-expanded', String(root.open)));
    on(jump,'click', () => {
      root.open = true;
      root.querySelector('summary').focus({preventScroll:true});
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      root.scrollIntoView({behavior:reduce ? 'instant' : 'smooth',block:'start'});
    });
    on(view,'click', () => {
      const all = !root.classList.toggle('ss-follow');
      view.setAttribute('aria-expanded', String(all));
      view.textContent = all ? 'Show current part' : 'View all lyrics';
    });
    buttons.forEach((b,i) => on(b,'click', () => playAt(entries[i])));
    on(play,'click', () => {
      if (!audio.paused) audio.pause();
      else if (audio.ended) playAt(0);
      else playAt(audio.currentTime === 0 ? entries[0] : null);
    });
    for (const event of ['play','pause','seeking','seeked','timeupdate','ended']) on(audio,event,sync);
    root.classList.add('ss-follow');
    view.hidden = jump.hidden = root.querySelector('.ss-transport').hidden = false;
    sync();
  }

  class SecondSelfPerformance extends HTMLElement {
    connectedCallback() {
      const audio = this.querySelector('audio');
      // A sheet adopts inert markup from DOMParser. Start media selection
      // again in the live document so the native player can load the track.
      if (this.closest('.sheet-body')) audio.load();
      const cues = [...this.querySelectorAll('[data-at]')];
      const pause = this.querySelector('.ss-pause');
      const status = this.querySelector('.ss-status');
      const film = () => document.querySelector('.ss-film iframe');
      const listeners = new AbortController();
      const on = (target, event, fn) => target.addEventListener(event, fn, {signal:listeners.signal});
      const duck = on => document.dispatchEvent(new CustomEvent('score:duck', {detail:{on, secondSelf:true}}));
      let playing = false;
      const update = () => {
        pause.hidden = audio.paused;
        cues.forEach(b => {
          const offset = audio.currentTime - Number(b.dataset.at);
          if (!audio.paused && offset >= -2.1 && offset < 1.32) b.setAttribute('aria-current','true');
          else b.removeAttribute('aria-current');
        });
      };
      const stop = () => {
        audio.pause();
        if (playing) duck(false);
        playing = false;
        update();
      };
      on(audio, 'play', () => {
        film()?.contentWindow?.postMessage(JSON.stringify({event:'command',func:'pauseVideo',args:[]}), 'https://www.youtube.com');
        status.textContent = '';
        playing = true;
        duck(true);
        update();
      });
      on(audio, 'pause', () => { if (audio.paused) stop(); });
      on(audio, 'timeupdate', update);
      on(audio, 'error', () => {
        stop();
        status.textContent = 'The rehearsal recording could not be loaded.';
      });
      on(pause, 'click', stop);
      on(this.parentElement.querySelector('.ss-demo'), 'click', stop);
      const playAt = time => {
        if (time != null) audio.currentTime = time;
        audio.play().catch(error => {
          if (error.name !== 'AbortError') status.textContent = 'Press play on the audio player to listen.';
        });
      };
      for (const b of cues) on(b,'click', () => playAt(Number(b.dataset.at) - 2));
      const lyrics = this.parentElement.querySelector('.ss-lyrics');
      if (lyrics) mountLyrics(lyrics, this.querySelector('.ss-jump'), audio, playAt, on);
      on(document, 'score:detail', e => { if (!e.detail.open) stop(); });
      on(document, 'score:duck', e => {
        if (e.detail.secondSelf || !playing) return;
        if (e.detail.on) { playing = false; stop(); }
        else duck(true);
      });
      on(window, 'blur', () => {
        if (document.activeElement === film()) stop();
      });
      on(window, 'pagehide', stop);
      this.querySelector('.ss-cues').hidden = false;
      this.querySelector('.ss-controls').hidden = false;
      this.dispose = () => { listeners.abort(); stop(); };
    }
    disconnectedCallback() { this.dispose?.(); }
  }
  customElements.define('ss-performance', SecondSelfPerformance);
})();
