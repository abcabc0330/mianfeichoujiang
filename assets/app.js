/* 免费抽奖 — 前端逻辑
   全部在浏览器本地运行：名单不上传、无后端、无第三方依赖。 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var STORE_KEY = 'mfcj.names.v1';

  var state = {
    names: [],
    pool: [],
    history: [],
    activeTab: 'draw',
    lastResult: '',
    wheelRotation: 0,
    wheelBusy: false,
    wheelToken: 0,
    fateRotation: 0,
    fateBusy: false,
    fateToken: 0,
    fateSpin: 0,
    fateAlive: 0,
    fateRevealed: false
  };

  /* ---------- 工具函数 ---------- */

  function secureInt(max) {
    // [0, max) 的均匀随机整数；不可用 crypto 时退回 Math.random
    if (max <= 0) return 0;
    if (window.crypto && window.crypto.getRandomValues) {
      var limit = Math.floor(4294967296 / max) * max;
      var buf = new Uint32Array(1);
      do { window.crypto.getRandomValues(buf); } while (buf[0] >= limit);
      return buf[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function pick(arr) { return arr.length ? arr[secureInt(arr.length)] : null; }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = secureInt(i + 1);
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function parseNames(raw) {
    if (!raw) return [];
    var seen = Object.create(null);
    var out = [];
    raw.split(/[\n\r,，、\t]+/).forEach(function (part) {
      var s = part.trim();
      if (s && !seen[s]) { seen[s] = true; out.push(s); }
    });
    return out;
  }

  function note(msg) { $('listNote').textContent = msg || ''; }

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        names: state.names,
        noRepeat: $('noRepeat').checked
      }));
    } catch (e) { /* 隐私模式下 localStorage 可能不可用，忽略 */ }
  }

  function load() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (saved && Array.isArray(saved.names)) {
        state.names = saved.names.filter(function (s) { return typeof s === 'string'; });
        if (typeof saved.noRepeat === 'boolean') $('noRepeat').checked = saved.noRepeat;
      }
    } catch (e) { /* 忽略 */ }

    // 分享链接：#names=编码后的名单，优先级高于本地缓存
    var m = location.hash.match(/names=([^&]+)/);
    if (m) {
      try {
        var decoded = decodeURIComponent(escape(window.atob(m[1])));
        state.names = parseNames(decoded);
        note('已从分享链接导入 ' + state.names.length + ' 个名字');
      } catch (e) { /* 链接损坏则忽略 */ }
    }
    $('namesInput').value = state.names.join('\n');
    refreshNames();
  }

  function refreshNames() {
    state.names = parseNames($('namesInput').value);
    state.pool = state.names.slice();
    state.history = [];
    updateStats();
    renderHistory();
    drawWheel();
    save();
  }

  function updateStats() {
    var left = state.pool.length;
    var total = state.names.length;
    $('listStats').textContent = $('noRepeat').checked
      ? '剩余 ' + left + ' / 共 ' + total
      : '共 ' + total + ' 人';
  }

  function ensureNames(min) {
    if (!state.names.length) {
      note('先在上面「名单池」里贴几个名字吧');
      $('namesInput').focus();
      return false;
    }
    if (min && state.names.length < min) {
      note('名单人数不够，至少需要 ' + min + ' 人');
      return false;
    }
    return true;
  }

  function takeOne() {
    if (!state.names.length) return null;
    if (!$('noRepeat').checked) return pick(state.names);
    if (!state.pool.length) {
      state.pool = state.names.slice();
      note('名单已抽完，自动重置了一轮');
    }
    var idx = secureInt(state.pool.length);
    var item = state.pool.splice(idx, 1)[0];
    updateStats();
    return item;
  }

  function renderHistory() {
    var box = $('drawHistory');
    var list = $('historyList');
    if (!state.history.length) { box.hidden = true; list.innerHTML = ''; return; }
    box.hidden = false;
    list.innerHTML = '';
    state.history.slice().reverse().forEach(function (item) {
      var li = document.createElement('li');
      li.textContent = item;
      list.appendChild(li);
    });
  }

  function pop(el) {
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }

  /* ---------- 语音朗读（浏览器原生，名单不上传） ---------- */
  var voiceReady = false;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return null;
    var voices = window.speechSynthesis.getVoices() || [];
    for (var i = 0; i < voices.length; i++) {
      var lang = (voices[i].lang || '').toLowerCase().replace('_', '-');
      if (lang === 'zh-cn') return voices[i];
    }
    for (var j = 0; j < voices.length; j++) {
      if ((voices[j].lang || '').toLowerCase().indexOf('zh') === 0) return voices[j];
    }
    return null;
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = function () { voiceReady = true; };
  }
  function speak(text) {
    if (!$('speakOn').checked || !text) return;
    if (!('speechSynthesis' in window)) {
      note('这个浏览器不支持语音朗读，点名照常可用');
      return;
    }
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = 0.9;
      var v = pickVoice();
      if (v) u.voice = v;
      u.onerror = function () { note('朗读失败，可能是浏览器没装中文语音包'); };
      window.speechSynthesis.speak(u);
    } catch (e) {
      note('朗读暂不可用，点名照常可用');
    }
  }

  function pop(el) {
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }

  /* ---------- 名单池交互 ---------- */

  $('namesInput').addEventListener('input', refreshNames);
  $('noRepeat').addEventListener('change', function () {
    state.pool = state.names.slice();
    state.history = [];
    updateStats();
    renderHistory();
    save();
  });
  $('importBtn').addEventListener('click', function () { $('importFile').click(); });
  $('importFile').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    var ext = (f.name.split('.').pop() || '').toLowerCase();
    function apply(text) {
      $('namesInput').value = String(text || '');
      refreshNames();
      note('已从文件导入 ' + state.names.length + ' 个名字');
    }
    if (ext === 'xls' || ext === 'xlsx') {
      if (typeof XLSX === 'undefined') { note('表格解析库没加载成功，试试另存为 CSV'); return; }
      var fr = new FileReader();
      fr.onload = function () {
        try {
          var wb = XLSX.read(new Uint8Array(fr.result), { type: 'array' });
          var sheet = wb.Sheets[wb.SheetNames[0]];
          var rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
          var lines = [];
          rows.forEach(function (row) {
            var cell = (row || []).filter(function (v) { return String(v).trim(); })[0];
            if (cell !== undefined && String(cell).trim()) lines.push(String(cell).trim());
          });
          apply(lines.join('\n'));
        } catch (err) { note('表格读取失败，试试另存为 CSV'); }
      };
      fr.onerror = function () { note('文件读取失败，换一个试试'); };
      fr.readAsArrayBuffer(f);
    } else {
      var fr2 = new FileReader();
      fr2.onload = function () { apply(fr2.result); };
      fr2.onerror = function () { note('文件读取失败，换一个试试'); };
      fr2.readAsText(f, 'UTF-8');
    }
  });

  $('clearNames').addEventListener('click', function () {
    $('namesInput').value = '';
    refreshNames();
    note('');
    $('namesInput').focus();
  });
  $('demoNames').addEventListener('click', function () {
    $('namesInput').value = '张三\n李四\n王五\n赵六\n钱七\n孙八\n周九\n吴十';
    refreshNames();
    note('示例名单已填入，可以直接抽了');
  });
  $('shareList').addEventListener('click', function () {
    if (!ensureNames()) return;
    var b64 = window.btoa(unescape(encodeURIComponent(state.names.join('\n'))));
    var url = location.href.split('#')[0] + '#names=' + b64;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        note('分享链接已复制，发给别人就能用同一份名单');
      }, function () { note('复制失败，可手动复制地址栏：' + url); });
    } else {
      location.hash = 'names=' + b64;
      note('链接已生成在地址栏，可直接复制');
    }
  });

  /* ---------- Tabs ---------- */

  var tabs = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));
  function activateTab(tab) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    });
    state.activeTab = tab.getAttribute('data-tab');
    if (state.activeTab === 'wheel') drawWheel();
    if (state.activeTab === 'fate') drawFateWheel();
  }
  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () { activateTab(tab); });
    tab.addEventListener('keydown', function (e) {
      var next = null;
      if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
      if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
      if (e.key === 'Home') next = tabs[0];
      if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) { e.preventDefault(); activateTab(next); next.focus(); }
    });
  });

  /* ---------- 名单抽取 ---------- */

  $('drawBtn').addEventListener('click', function () {
    if (!ensureNames()) return;
    var count = Math.max(1, Math.min(50, parseInt($('drawCount').value, 10) || 1));
    var picked = [];
    for (var i = 0; i < count; i++) {
      var item = takeOne();
      if (item === null) break;
      picked.push(item);
      state.history.push(item);
    }
    if (!picked.length) return;
    $('drawResult').textContent = picked.join('、');
    $('drawSub').textContent = picked.length > 1 ? '本次点名 ' + picked.length + ' 位' : '从名单池随机点一个';
    state.lastResult = picked.join('、');
    speak(picked.join('、'));
    pop($('drawResult'));
    renderHistory();
  });
  $('speakRetry').addEventListener('click', function () {
    speak(state.lastResult);
  });

  $('drawReset').addEventListener('click', function () {
    state.pool = state.names.slice();
    state.history = [];
    updateStats();
    renderHistory();
    note('剩余名单已重置');
  });

  /* ---------- 转盘 ---------- */

  function drawWheel() {
    var canvas = $('wheelCanvas');
    var ctx = canvas.getContext('2d');
    var size = canvas.width;
    var cx = size / 2, cy = size / 2, r = size / 2 - 6;
    ctx.clearRect(0, 0, size, size);
    var names = state.names;
    if (!names.length) {
      ctx.fillStyle = '#f1e3d3';
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7a6b5f';
      ctx.font = '20px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('先贴名单', cx, cy);
      return;
    }
    var n = names.length;
    var step = (Math.PI * 2) / n;
    var colors = ['#ef6637', '#fffaf3', '#e8a33d', '#ffffff'];
    for (var i = 0; i < n; i++) {
      var start = -Math.PI / 2 + i * step;
      var end = start + step;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, end);
      ctx.closePath();
      ctx.fillStyle = colors[i % colors.length];
      ctx.fill();
      ctx.strokeStyle = '#efdfcd'; ctx.lineWidth = 1; ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(start + step / 2);
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      var dark = (i % colors.length === 1 || i % colors.length === 3);
      ctx.fillStyle = dark ? '#3d312a' : '#fff';
      var label = names[i];
      if (label.length > 7) label = label.slice(0, 6) + '…';
      ctx.font = (n > 16 ? 12 : n > 8 ? 15 : 18) + 'px system-ui, sans-serif';
      ctx.fillText(label, r - 14, 0);
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#3d312a'; ctx.fill();
  }

  $('wheelBtn').addEventListener('click', function () {
    if (!ensureNames() || state.wheelBusy) return;
    var n = state.names.length;
    var idx = secureInt(n);
    var stepDeg = 360 / n;
    // 让第 idx 扇区中心落在顶部指针处，并留一点随机偏移避免每次停正中间
    var targetMod = ((-(idx + 0.5) * stepDeg) + (Math.random() - 0.5) * stepDeg * 0.5 + 720) % 360;
    var currentMod = ((state.wheelRotation % 360) + 360) % 360;
    var delta = (targetMod - currentMod + 360) % 360;
    state.wheelRotation += 360 * 5 + delta;
    var token = ++state.wheelToken;
    state.wheelBusy = true;
    $('wheelBtn').disabled = true;
    $('wheelResult').textContent = '转动中…';
    $('wheelCanvas').style.transform = 'rotate(' + state.wheelRotation + 'deg)';
    window.setTimeout(function () {
      if (token !== state.wheelToken) return;
      state.wheelBusy = false;
      $('wheelBtn').disabled = false;
      var item = state.names[idx];
      $('wheelResult').textContent = '停在了：' + item;
      state.lastResult = item;
      // 转盘也走防重复池：若该名字已被抽走，同步移除
      if ($('noRepeat').checked) {
        var p = state.pool.indexOf(item);
        if (p >= 0) state.pool.splice(p, 1);
        updateStats();
      }
    }, 3300);
  });

  $('wheelReset').addEventListener('click', function () {
    state.wheelToken++;
    state.wheelBusy = false;
    $('wheelBtn').disabled = false;
    var canvas = $('wheelCanvas');
    canvas.style.transition = 'none';
    state.wheelRotation = 0;
    canvas.style.transform = 'rotate(0deg)';
    void canvas.offsetWidth;
    canvas.style.transition = '';
    $('wheelResult').textContent = '点「转起来」，停在谁就是谁';
    state.pool = state.names.slice();
    updateStats();
  });

  /* ---------- 盲盒 ---------- */

  $('blindBtn').addEventListener('click', function () {
    if (!ensureNames()) return;
    var item = takeOne();
    if (item === null) return;
    var box = $('blindBox');
    var out = $('blindResult');
    box.classList.remove('open'); void box.offsetWidth; box.classList.add('open');
    out.textContent = '拆开中…';
    window.setTimeout(function () {
      out.textContent = item;
      state.lastResult = item;
      pop(out);
    }, 320);
  });

  /* ---------- 分组配对 ---------- */

  $('groupBtn').addEventListener('click', function () {
    if (!ensureNames(2)) return;
    var groups = Math.max(2, Math.min(50, parseInt($('groupCount').value, 10) || 2));
    groups = Math.min(groups, state.names.length);
    var shuffled = shuffle(state.names);
    var buckets = [];
    for (var i = 0; i < groups; i++) buckets.push([]);
    shuffled.forEach(function (name, i) { buckets[i % groups].push(name); });
    var out = $('groupOutput');
    out.innerHTML = '';
    var grid = document.createElement('div');
    grid.className = 'group-grid';
    buckets.forEach(function (bucket, i) {
      var card = document.createElement('div');
      card.className = 'group-card';
      var h = document.createElement('h4');
      h.textContent = '第 ' + (i + 1) + ' 组 · ' + bucket.length + ' 人';
      var ul = document.createElement('ul');
      bucket.forEach(function (name) {
        var li = document.createElement('li');
        li.textContent = name;
        ul.appendChild(li);
      });
      card.appendChild(h); card.appendChild(ul); grid.appendChild(card);
    });
    out.appendChild(grid);
  });

  /* ---------- 随机数字 ---------- */

  $('numBtn').addEventListener('click', function () {
    var min = parseInt($('numMin').value, 10);
    var max = parseInt($('numMax').value, 10);
    var count = Math.max(1, Math.min(100, parseInt($('numCount').value, 10) || 1));
    if (isNaN(min) || isNaN(max) || min > max) { note('数字范围不对，最小要小于等于最大'); return; }
    var unique = $('numUnique').checked;
    var range = max - min + 1;
    if (unique && count > range) {
      note('不重复模式最多只能出 ' + range + ' 个，已按最大值生成');
      count = range;
    }
    var nums = [];
    if (unique) {
      var all = [];
      for (var i = 0; i < range; i++) all.push(min + i);
      all = shuffle(all);
      nums = all.slice(0, count);
    } else {
      for (var j = 0; j < count; j++) nums.push(min + secureInt(range));
    }
    var out = $('numberOutput');
    out.innerHTML = '';
    nums.forEach(function (n, i) {
      var chip = document.createElement('span');
      chip.className = 'num-chip';
      chip.textContent = n;
      chip.style.animationDelay = (i * 25) + 'ms';
      out.appendChild(chip);
    });
  });

  /* ---------- 骰子 ---------- */

  var PIP_MAP = {
    1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8]
  };
  function renderDie(value) {
    var die = document.createElement('div');
    die.className = 'die rolling';
    var on = PIP_MAP[value] || [];
    for (var i = 0; i < 9; i++) {
      var pip = document.createElement('span');
      pip.className = 'pip' + (on.indexOf(i) >= 0 ? '' : ' hidden');
      die.appendChild(pip);
    }
    return die;
  }
  $('diceBtn').addEventListener('click', function () {
    var count = Math.max(1, Math.min(6, parseInt($('diceCount').value, 10) || 1));
    var out = $('diceStage');
    out.innerHTML = '';
    var values = [];
    for (var i = 0; i < count; i++) {
      var v = 1 + secureInt(6);
      values.push(v);
      out.appendChild(renderDie(v));
    }
    state.lastResult = '骰子：' + values.join('、');
  });

  /* ---------- 硬币 ---------- */

  $('coinBtn').addEventListener('click', function () {
    var coin = $('coin');
    coin.classList.remove('flip'); void coin.offsetWidth; coin.classList.add('flip');
    var result = secureInt(2) === 0 ? '正面' : '反面';
    window.setTimeout(function () {
      coin.querySelector('span').textContent = result;
      $('coinSub').textContent = result === '正面' ? '选它' : '选另一边';
      state.lastResult = result;
    }, 700);
  });

  /* ---------- 全屏演示 ---------- */

  var layer = $('presentLayer');
  function openPresent() {
    layer.hidden = false;
    $('presentResult').textContent = state.lastResult || '准备好了就点抽一个';
    document.body.style.overflow = 'hidden';
    if (layer.requestFullscreen) {
      layer.requestFullscreen().catch(function () { /* 浏览器拒绝就保留页面内遮罩 */ });
    }
    $('presentDraw').focus();
  }
  function closePresent() {
    layer.hidden = true;
    document.body.style.overflow = '';
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
  }
  $('fullscreenBtn').addEventListener('click', openPresent);
  $('presentClose').addEventListener('click', closePresent);
  $('presentDraw').addEventListener('click', function () {
    if (!ensureNames()) return;
    var item = takeOne();
    if (item === null) return;
    $('presentResult').textContent = item;
    state.lastResult = item;
    speak(item);
    state.lastResult = item;
    pop($('presentResult'));
  });
  document.addEventListener('keydown', function (e) {
    if (layer.hidden) return;
    if (e.key === 'Escape') { closePresent(); return; }
    if (e.key === ' ' && e.target.tagName !== 'BUTTON') {
      e.preventDefault();
      $('presentDraw').click();
    }
  });
  document.addEventListener('fullscreenchange', function () {
    if (!document.fullscreenElement && !layer.hidden) closePresent();
  });

  /* ---------- 九死一生：十档转盘 ---------- */
  function drawFateWheel() {
    var canvas = $('fateCanvas');
    var ctx = canvas.getContext('2d');
    var size = canvas.width, cx = size / 2, cy = size / 2, r = size / 2 - 6;
    var hidden = $('fateBlind').checked && !state.fateRevealed;
    ctx.clearRect(0, 0, size, size);
    var step = (Math.PI * 2) / 10;
    for (var i = 0; i < 10; i++) {
      var start = -Math.PI / 2 + i * step;
      var alive = i === 0;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, start + step); ctx.closePath();
      ctx.fillStyle = hidden ? (i % 2 ? '#d9603f' : '#cf5232') : (alive ? '#2f6d63' : (i % 2 ? '#c8452d' : '#a63926'));
      ctx.fill();
      ctx.strokeStyle = '#fffdf8'; ctx.lineWidth = 2; ctx.stroke();
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(start + step / 2);
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(hidden ? '?' : (alive ? '生' : '死'), r - 16, 0);
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#3d312a'; ctx.fill();
  }

  $('fateBlind').addEventListener('change', function () {
    state.fateRevealed = false;
    drawFateWheel();
  });
  $('fateBtn').addEventListener('click', function () {
    if (state.fateBusy) return;
    var idx = secureInt(10);
    var alive = idx === 0;
    var stepDeg = 36;
    var targetMod = ((-(idx + 0.5) * stepDeg) + (Math.random() - 0.5) * 12 + 720) % 360;
    var currentMod = ((state.fateRotation % 360) + 360) % 360;
    var delta = (targetMod - currentMod + 360) % 360;
    var token = ++state.fateToken;
    state.fateRevealed = false;
    drawFateWheel();
    state.fateRotation += 360 * 6 + delta;
    state.fateBusy = true;
    $('fateBtn').disabled = true;
    $('fateResult').textContent = '转动中…';
    $('fateCanvas').style.transform = 'rotate(' + state.fateRotation + 'deg)';
    window.setTimeout(function () {
      if (token !== state.fateToken) return;
      state.fateBusy = false;
      $('fateBtn').disabled = false;
      state.fateSpin++;
      if (alive) state.fateAlive++;
      $('fateResult').textContent = alive ? '生 · 九死一生，中了！' : '死 · 再来一次';
      $('fateStats').textContent = '共转 ' + state.fateSpin + ' 次 · 生还 ' + state.fateAlive + ' 次 · 生还率 ' + Math.round(state.fateAlive / state.fateSpin * 100) + '%';
      speak(alive ? '生，九死一生，中了' : '死，再来一次');
      state.fateRevealed = true;
      drawFateWheel();
      pop($('fateResult'));
    }, 3300);
  });
  $('fateReset').addEventListener('click', function () {
    state.fateToken++;
    state.fateBusy = false;
    $('fateBtn').disabled = false;
    state.fateSpin = 0; state.fateAlive = 0;
    state.fateRevealed = false;
    var canvas = $('fateCanvas');
    canvas.style.transition = 'none';
    state.fateRotation = 0;
    canvas.style.transform = 'rotate(0deg)';
    void canvas.offsetWidth;
    canvas.style.transition = '';
    drawFateWheel();
    $('fateResult').textContent = '等你转';
    $('fateStats').textContent = '还没转过';
  });
  drawFateWheel();

  /* ---------- 启动 ---------- */

  load();
})();
