/* Offline layer for the standalone site.
   Registers the service worker, keeps the recitation of a surah you play on the device, and adds a
   quiet keep/remove control under the player. If anything here is unsupported the page behaves
   exactly as it did before: nothing is shown and nothing breaks. */
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;
  if (!/^https?:$/.test(location.protocol)) return;

  var AYAH_BASE = 'https://everyayah.com/data/';
  var AUTO_LIMIT = 60 * 1024 * 1024; // a surah larger than this is kept only when asked for

  var SURAH_COUNTS = [7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6];

  var RECITERS = [
    { id: 'husary', name: 'محمود خليل الحصري', style: 'ترتيل', folder: 'Husary_128kbps', missing: '' },
    { id: 'husary_mujawwad', name: 'محمود خليل الحصري', style: 'تجويد', folder: 'Husary_128kbps_Mujawwad', missing: '' },
    { id: 'minshawi', name: 'محمد صديق المنشاوي', style: 'ترتيل', folder: 'Minshawy_Murattal_128kbps', missing: '' },
    { id: 'minshawi_mujawwad', name: 'محمد صديق المنشاوي', style: 'تجويد', folder: 'Minshawy_Mujawwad_64kbps', missing: '' },
    { id: 'basit', name: 'عبد الباسط عبد الصمد', style: 'ترتيل', folder: 'Abdul_Basit_Murattal_192kbps', missing: '' },
    { id: 'basit_mujawwad', name: 'عبد الباسط عبد الصمد', style: 'تجويد', folder: 'Abdul_Basit_Mujawwad_128kbps', missing: '' },
    { id: 'banna', name: 'محمود علي البنا', style: 'ترتيل', folder: 'mahmoud_ali_al_banna_32kbps', missing: '' },
    { id: 'tablawi', name: 'محمد محمود الطبلاوي', style: 'ترتيل', folder: 'Mohammad_al_Tablaway_128kbps', missing: '' },
    { id: 'neana', name: 'أحمد نعينع', style: 'ترتيل', folder: 'Ahmed_Neana_128kbps', missing: '' },
    { id: 'suesy', name: 'علي حجاج السويسي', style: 'ترتيل', folder: 'Ali_Hajjaj_AlSuesy_128kbps', missing: '' },
    { id: 'jibreel', name: 'محمد جبريل', style: 'ترتيل', folder: 'Muhammad_Jibreel_128kbps', missing: '' },
    { id: 'rifai', name: 'نبيل الرفاعي', style: 'ترتيل', folder: 'Nabil_Rifa3i_48kbps', missing: '3252,4269,5470,5551,6176' },
    { id: 'mustafa_ismail', name: 'مصطفى إسماعيل', style: 'ترتيل', surahBase: 'https://cdn.mp3quran.net/audio/mustafa-ismail/r1/' },
    { id: 'mustafa_ismail_mujawwad', name: 'مصطفى إسماعيل', style: 'تجويد', surahBase: 'https://cdn.mp3quran.net/audio/mustafa-ismail/r2/' },
    { id: 'anwar', name: 'الشحات محمد أنور', style: 'ترتيل', surahBase: 'https://archive.org/download/elshahhat_-_-_-__--mohammad---anwar----128kb---mp3----quran/' },
  ];

  var pad3 = function (n) { return String(n).padStart(3, '0'); };

  function flatIndex(surah, ayah) {
    var index = 0;
    for (var s = 0; s < surah - 1; s += 1) index += SURAH_COUNTS[s];
    return index + ayah;
  }

  function available(reciter, surah, ayah) {
    if (!reciter.missing) return true;
    var index = flatIndex(surah, ayah);
    var parts = reciter.missing.split(',');
    for (var i = 0; i < parts.length; i += 1) {
      var pair = parts[i].split('-').map(Number);
      var from = pair[0];
      var to = pair[1] || pair[0];
      if (index >= from && index <= to) return false;
    }
    return true;
  }

  function urlsFor(reciter, surah) {
    if (reciter.surahBase) return [reciter.surahBase + pad3(surah) + '.mp3'];
    var total = SURAH_COUNTS[surah - 1];
    var out = [];
    for (var ayah = 1; ayah <= total; ayah += 1) {
      if (available(reciter, surah, ayah)) out.push(AYAH_BASE + reciter.folder + '/' + pad3(surah) + pad3(ayah) + '.mp3');
    }
    return out;
  }

  var ARABIC = '٠١٢٣٤٥٦٧٨٩';
  function arDigits(value) {
    return String(value).replace(/[0-9]/g, function (digit) { return ARABIC[Number(digit)]; });
  }

  function surahsText(n) {
    if (n === 1) return 'سورة واحدة';
    if (n === 2) return 'سورتان';
    if (n >= 3 && n <= 10) return arDigits(n) + ' سور';
    return arDigits(n) + ' سورة';
  }

  function size(bytes) {
    if (!bytes) return '';
    var mb = bytes / (1024 * 1024);
    if (mb >= 1024) {
      var gb = Math.round((mb / 1024) * 10) / 10;
      return arDigits(String(gb).replace('.', '٫')) + ' ج.ب';
    }
    if (mb >= 1) {
      var rounded = mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10;
      return arDigits(String(rounded).replace('.', '٫')) + ' م.ب';
    }
    return arDigits(Math.round(bytes / 1024)) + ' ك.ب';
  }

  /* ---- worker plumbing ---- */

  var waiters = {};
  var busy = {};      // key -> { done, total, bytes } for what the reader asked for
  var bulkKey = '';   // the surah the background queue is on
  var bulkState = null;
  var autoStarted = {};
  var EST_KEY = 'adfile:offline-est.v1';
  var estimates = (function () {
    try {
      var stored = JSON.parse(localStorage.getItem(EST_KEY) || '{}');
      return stored && typeof stored === 'object' ? stored : {};
    } catch (error) {
      return {};
    }
  })();

  function rememberEstimate(key, bytes) {
    if (!(bytes > 0)) return;
    estimates[key] = bytes;
    try {
      localStorage.setItem(EST_KEY, JSON.stringify(estimates));
    } catch (error) {
      // a full disk only costs the label, not the download
    }
  }
  var index = { byUrl: {}, total: 0, keys: {} };
  var statsAt = 0;
  var lastRender = '';
  var indexVersion = 0;

  navigator.serviceWorker.addEventListener('message', function (event) {
    var data = event.data || {};
    if (data.type === 'progress' && data.key) {
      var slot = { done: data.done || 0, total: data.total || 0, bytes: data.bytes || 0 };
      if (data.key === bulkKey) bulkState = slot; else busy[data.key] = slot;
      render();
      return;
    }
    var waiter = data.id && waiters[data.id];
    if (waiter) {
      delete waiters[data.id];
      waiter(data);
    }
  });

  function ask(message, timeout) {
    return navigator.serviceWorker.ready.then(function (registration) {
      var worker = registration.active || navigator.serviceWorker.controller;
      if (!worker) return null;
      var id = 'r' + Date.now() + Math.random().toString(16).slice(2);
      message.id = id;
      return new Promise(function (resolve) {
        waiters[id] = resolve;
        worker.postMessage(message);
        setTimeout(function () {
          if (waiters[id]) { delete waiters[id]; resolve(null); }
        }, timeout || 10000);
      });
    }).catch(function () { return null; });
  }

  function refreshStats(force) {
    var now = Date.now();
    if (!force && now - statsAt < 5000) return Promise.resolve(index);
    statsAt = now;
    return ask({ type: 'stats' }, 8000).then(function (reply) {
      if (!reply || !reply.items) return index;
      var byUrl = {};
      var keys = {};
      var total = 0;
      reply.items.forEach(function (item) {
        byUrl[item.url] = item.bytes;
        total += item.bytes;
        var key = keyOfUrl(item.url);
        if (key) keys[key] = (keys[key] || 0) + item.bytes;
      });
      index = { byUrl: byUrl, total: total, keys: keys };
      indexVersion += 1;
      return index;
    });
  }

  function keyOfUrl(url) {
    for (var i = 0; i < RECITERS.length; i += 1) {
      var reciter = RECITERS[i];
      if (reciter.surahBase && url.indexOf(reciter.surahBase) === 0) {
        var n = Number(url.slice(reciter.surahBase.length).replace(/\.mp3$/i, ''));
        if (n >= 1 && n <= 114) return reciter.id + ':' + n;
        continue;
      }
      if (reciter.folder) {
        var prefix = AYAH_BASE + reciter.folder + '/';
        if (url.indexOf(prefix) === 0) {
          var surah = Number(url.slice(prefix.length, prefix.length + 3));
          if (surah >= 1 && surah <= 114) return reciter.id + ':' + surah;
        }
      }
    }
    return null;
  }

  function estimate(reciter, surah) {
    var key = reciter.id + ':' + surah;
    if (estimates[key] !== undefined) return Promise.resolve(estimates[key]);
    var head = function (url) {
      return fetch(url, { method: 'HEAD', cache: 'no-store' }).then(function (res) {
        var n = Number(res.headers.get('content-length') || 0);
        return Number.isFinite(n) && n > 0 ? n : 0;
      }).catch(function () { return 0; });
    };
    if (reciter.surahBase) {
      return head(reciter.surahBase + pad3(surah) + '.mp3').then(function (bytes) {
        rememberEstimate(key, bytes);
        return bytes;
      });
    }
    var total = SURAH_COUNTS[surah - 1];
    var picks = [1, Math.round(total * 0.25), Math.round(total * 0.5), Math.round(total * 0.75), total]
      .filter(function (n, i, all) { return n >= 1 && n <= total && all.indexOf(n) === i; });
    return Promise.all(picks.map(function (ayah) {
      return head(AYAH_BASE + reciter.folder + '/' + pad3(surah) + pad3(ayah) + '.mp3');
    })).then(function (sizes) {
      var sum = 0;
      var seen = 0;
      sizes.forEach(function (bytes) { if (bytes > 0) { sum += bytes; seen += 1; } });
      var bytes = seen ? Math.round((sum / seen) * total) : 0;
      rememberEstimate(key, bytes);
      return bytes;
    });
  }

  /* ---- where we are on the page ---- */

  function context() {
    var ayahEl = document.querySelector('[id^="ayah-"]');
    var match = ayahEl && /^ayah-(\d+)-(\d+)$/.exec(ayahEl.id);
    if (!match) return null;
    var box = document.querySelector('.ad-reciter-current');
    if (!box) return null;
    var nameEl = box.querySelector('.ad-reciter-name');
    var styleEl = box.querySelector('.ad-reciter-style');
    var name = (nameEl ? nameEl.textContent : '').replace(/^القارئ:\s*الشيخ\s*/, '').trim();
    var style = (styleEl ? styleEl.textContent : '').split('·')[0].trim();
    for (var i = 0; i < RECITERS.length; i += 1) {
      if (RECITERS[i].name === name && RECITERS[i].style === style) {
        return { surah: Number(match[1]), reciter: RECITERS[i] };
      }
    }
    return null;
  }

  function mount() {
    var audio = document.querySelector('.ad-audio');
    var row = document.getElementById('ad-offline-row');
    if (!audio) {
      if (row) row.remove();
      return null;
    }
    if (!row) {
      row = document.createElement('div');
      row.id = 'ad-offline-row';
      row.className = 'ad-offline';
      audio.insertAdjacentElement('afterend', row);
    } else if (row.previousElementSibling !== audio) {
      audio.insertAdjacentElement('afterend', row);
    }
    return row;
  }

  function styleOnce() {
    if (document.getElementById('ad-offline-style')) return;
    var style = document.createElement('style');
    style.id = 'ad-offline-style';
    style.textContent = '.ad-offline{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:0 0 10px}.ad-offline .ad-chip{cursor:pointer}.ad-offline .ad-chip[disabled]{opacity:.65;cursor:default}.ad-offline .ad-offline-sum{font-size:13px;margin:0}';
    document.head.appendChild(style);
  }

  function render() {
    var row = mount();
    if (!row) return;
    var where = context();
    if (!where) { row.innerHTML = ''; lastRender = ''; return; }

    var key = where.reciter.id + ':' + where.surah;
    var urls = urlsFor(where.reciter, where.surah);
    var have = 0;
    var bytes = 0;
    urls.forEach(function (url) {
      if (index.byUrl[url] !== undefined) { have += 1; bytes += index.byUrl[url] || 0; }
    });
    var done = urls.length > 0 && have === urls.length;
    var running = busy[key] || (key === bulkKey ? bulkState : null);
    var signature = [key, done ? 'done' : 'open', have, bytes, running ? running.done : -1, estimates[key] || 0, index.total, bulk.stopped, bulkKey === key, indexVersion].join('|');
    if (signature === lastRender) return;
    lastRender = signature;

    styleOnce();
    row.innerHTML = '';

    if (done) {
      var label = document.createElement('span');
      label.className = 'ad-chip is-on';
      label.textContent = 'محفوظة · ' + size(bytes);
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'ad-linkbtn';
      remove.textContent = 'إزالة';
      remove.addEventListener('click', function () {
        remove.disabled = true;
        delete busy[key];
        bulk.skip[where.surah] = true;
        saveBulk();
        indexVersion += 1;
        ask({ type: 'drop', key: key, urls: urls }, 20000).then(function () {
          return refreshStats(true);
        }).then(render);
      });
      row.appendChild(label);
      row.appendChild(remove);
    } else if (running) {
      var working = document.createElement('button');
      working.type = 'button';
      working.className = 'ad-chip';
      working.disabled = true;
      var percent = running.total ? Math.min(99, Math.round((running.done / running.total) * 100)) : 0;
      working.textContent = 'جارٍ الحفظ ' + arDigits(percent) + '٪';
      row.appendChild(working);
    } else {
      var start = document.createElement('button');
      start.type = 'button';
      start.className = 'ad-chip';
      start.textContent = estimates[key] ? 'حفظ السورة · ' + size(estimates[key]) : 'حفظ السورة';
      start.addEventListener('click', function () {
        startKeep(key, urls.filter(function (url) { return index.byUrl[url] === undefined; }), urls.length - have);
      });
      row.appendChild(start);
      if (!estimates[key]) {
        estimate(where.reciter, where.surah).then(render);
      }
    }

    var surahs = {};
    Object.keys(index.keys).forEach(function (stored) { surahs[stored.split(':')[1]] = true; });
    var kept = Object.keys(surahs).length;
    var line = '';
    if (bulk.stopped || onWifi() || kept > 0) {
      var parts = [bulk.stopped === 'done' ? 'المصحف كامل' : arDigits(bulkDone(bulkReciter())) + ' من ١١٤ سورة'];
      if (index.total) parts.push(size(index.total));
      if (bulk.stopped === 'space') parts.push('المساحة لا تكفي لبقية المصحف');
      line = 'على جهازك: ' + parts.join(' · ');
    }
    if (line) {
      var sum = document.createElement('span');
      sum.className = 'ad-hint ad-offline-sum';
      sum.textContent = line;
      row.appendChild(sum);
    }
  }

  function startKeep(key, missing, already) {
    if (!missing.length) return;
    busy[key] = { done: already || 0, total: (already || 0) + missing.length, bytes: 0 };
    render();
    ask({ type: 'keep', key: key, urls: missing }, 3600000).then(function () {
      delete busy[key];
      return refreshStats(true);
    }).then(render);
  }

  /* ---- a surah you play is kept on the device ---- */

  document.addEventListener('play', function (event) {
    var target = event.target;
    if (!target || target.tagName !== 'AUDIO') return;
    hold(true);
    var where = context();
    if (!where) return;
    var key = where.reciter.id + ':' + where.surah;
    if (autoStarted[key]) return;
    autoStarted[key] = true;
    var connection = navigator.connection || {};
    if (connection.saveData) return;
    var urls = urlsFor(where.reciter, where.surah);
    estimate(where.reciter, where.surah).then(function (bytes) {
      if (bytes && bytes > AUTO_LIMIT) return; // a very large surah waits for the button
      return refreshStats(true).then(function () {
        var missing = urls.filter(function (url) { return index.byUrl[url] === undefined; });
        if (!missing.length) return undefined;
        busy[key] = { done: urls.length - missing.length, total: urls.length, bytes: 0 };
        return ask({ type: 'keep', key: key, urls: missing }, 3600000).then(function () {
          delete busy[key];
          return refreshStats(true);
        });
      });
    }).then(render).catch(function () { /* quiet: playing still works */ });
  }, true);

  document.addEventListener('pause', function (event) {
    var target = event.target;
    if (target && target.tagName === 'AUDIO') hold(false);
  }, true);
  document.addEventListener('ended', function (event) {
    var target = event.target;
    if (target && target.tagName === 'AUDIO') hold(false);
  }, true);

  /* ---- the rest of the Quran, fetched quietly in the background ---- */

  var BULK_KEY = 'adfile:offline-bulk.v1';
  var MIN_FREE = 250 * 1024 * 1024;
  var CHUNK = 24; // files per request, so one long surah never pins the worker
  var bulk = (function () {
    try {
      var stored = JSON.parse(localStorage.getItem(BULK_KEY) || 'null');
      return stored && typeof stored === 'object' ? stored : null;
    } catch (error) {
      return null;
    }
  })() || { reciter: '', skip: {}, stopped: '' };
  if (!bulk.skip) bulk.skip = {};
  var bulkRunning = false;

  function saveBulk() {
    try {
      localStorage.setItem(BULK_KEY, JSON.stringify(bulk));
    } catch (error) {
      // the queue still runs this visit; only the note about a stop would be lost
    }
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function connection() {
    return navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
  }

  // Wifi only, always: without a plain report of wifi the queue does not run at all.
  function onWifi() {
    var link = connection();
    if (!link) return false;
    if (link.saveData) return false;
    return link.type === 'wifi' || link.type === 'ethernet';
  }

  function freeSpace() {
    if (!navigator.storage || !navigator.storage.estimate) return Promise.resolve(null);
    return navigator.storage.estimate().then(function (estimate) {
      if (!estimate || !estimate.quota) return null;
      return estimate.quota - (estimate.usage || 0);
    }).catch(function () { return null; });
  }

  function hold(on) {
    navigator.serviceWorker.ready.then(function (registration) {
      var worker = registration.active || navigator.serviceWorker.controller;
      if (worker) worker.postMessage({ type: 'hold', on: on });
    }).catch(function () { /* nothing to hold */ });
  }

  function audioPlaying() {
    var el = document.querySelector('audio');
    return Boolean(el && !el.paused && !el.ended);
  }

  function bulkReciter() {
    for (var i = 0; i < RECITERS.length; i += 1) {
      if (RECITERS[i].id === bulk.reciter) return RECITERS[i];
    }
    var where = context();
    var pick = where && !bulk.reciter && !surahsKept() ? where.reciter.id : RECITERS[0].id;
    bulk.reciter = pick;
    saveBulk();
    for (var j = 0; j < RECITERS.length; j += 1) {
      if (RECITERS[j].id === pick) return RECITERS[j];
    }
    return RECITERS[0];
  }

  function missingFor(reciter, surah) {
    if (bulk.skip[surah]) return [];
    return urlsFor(reciter, surah).filter(function (url) { return index.byUrl[url] === undefined; });
  }

  function surahsKept() {
    var seen = {};
    var count = 0;
    Object.keys(index.keys).forEach(function (key) {
      var surah = key.split(':')[1];
      if (!seen[surah]) { seen[surah] = true; count += 1; }
    });
    return count;
  }

  function bulkDone(reciter) {
    var done = 0;
    for (var surah = 1; surah <= 114; surah += 1) {
      if (bulk.skip[surah]) { done += 1; continue; }
      var urls = urlsFor(reciter, surah);
      var complete = true;
      for (var i = 0; i < urls.length; i += 1) {
        if (index.byUrl[urls[i]] === undefined) { complete = false; break; }
      }
      if (complete) done += 1;
    }
    return done;
  }

  function markKept(urls, bytes) {
    var per = urls.length ? Math.round(bytes / urls.length) : 0;
    urls.forEach(function (url) {
      if (index.byUrl[url] === undefined) {
        index.byUrl[url] = per;
        index.total += per;
      }
    });
    indexVersion += 1;
  }

  async function runBulk() {
    if (bulkRunning || bulk.stopped === 'space') return;
    bulkRunning = true;
    try {
      await refreshStats(true);
      while (bulk.stopped !== 'space') {
        if (!onWifi()) { await sleep(20000); continue; }
        if (audioPlaying() || Object.keys(busy).length > 0) { await sleep(4000); continue; }
        var reciter = bulkReciter();
        var surah = 0;
        for (var s = 1; s <= 114; s += 1) {
          if (missingFor(reciter, s).length) { surah = s; break; }
        }
        if (!surah) { bulk.stopped = 'done'; saveBulk(); render(); break; }
        var free = await freeSpace();
        if (free !== null && free < MIN_FREE) { bulk.stopped = 'space'; saveBulk(); render(); break; }
        var chunk = missingFor(reciter, surah).slice(0, CHUNK);
        if (!chunk.length) { await sleep(300); continue; }
        bulkKey = reciter.id + ':' + surah;
        bulkState = { done: 0, total: chunk.length, bytes: 0 };
        render();
        var result = await ask({ type: 'keep', key: bulkKey, urls: chunk }, 900000);
        bulkKey = '';
        bulkState = null;
        if (!result) { await sleep(15000); continue; }
        if (result.outOfSpace) { bulk.stopped = 'space'; saveBulk(); render(); break; }
        markKept(chunk, result.bytes || 0);
        saveBulk();
        render();
        await sleep(400);
      }
    } finally {
      bulkKey = '';
      bulkState = null;
      bulkRunning = false;
    }
  }

  /* ---- keep the panel in step with the page ---- */

  var timer = 0;
  var observer = new MutationObserver(function () {
    window.clearTimeout(timer);
    timer = window.setTimeout(function () {
      if (context()) {
        render();
      } else {
        lastRender = '';
        var row = document.getElementById('ad-offline-row');
        if (row) row.remove();
      }
    }, 180);
  });

  function boot() {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', boot, { once: true });
      return;
    }
    observer.observe(document.body, { childList: true, subtree: true });
    refreshStats(true).then(render);
    window.addEventListener('hashchange', function () { lastRender = ''; render(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') refreshStats(true).then(render);
    });
  }

  navigator.serviceWorker.register('./sw.js').then(function () {
    boot();
    refreshStats(true).then(render).then(function () { void runBulk(); });
  }).catch(function () {
    // no worker, no offline: the page stays exactly as it is
  });
})();
