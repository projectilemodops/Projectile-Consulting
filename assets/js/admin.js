// Blog admin: /admin/index.html. Talks to /api/admin.
(function () {
  var TOKEN_KEY = 'projectile-admin-token';
  var $ = function (id) { return document.getElementById(id); };
  var token = null;
  try { token = sessionStorage.getItem(TOKEN_KEY); } catch (e) { /* storage unavailable */ }

  var current = null;      // post being edited: { file, sha, slug, status } or null for a new one
  var dirty = false;
  var localImages = {};    // "images/x.jpg" -> object URL, for previewing pictures not yet live

  // ---------- helpers ----------
  function show(view) {
    ['login', 'list', 'editor', 'ideas'].forEach(function (v) { $('view-' + v).hidden = v !== view; });
    $('admin-nav').hidden = view === 'login';
    $('admin-nav').querySelectorAll('button').forEach(function (b) {
      var on = b.dataset.view === (view === 'editor' ? 'list' : view);
      b.classList.toggle('border-projectile-teal', on); b.classList.toggle('text-projectile-teal', on);
      b.classList.toggle('border-transparent', !on); b.classList.toggle('text-light-on-surface-variant', !on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    $('logout-btn').hidden = view === 'login';
    window.scrollTo(0, 0);
  }

  function flash(text, kind) {
    var box = $('flash');
    var inner = box.firstElementChild;
    inner.className = 'rounded-lg px-4 py-3 text-[15px] flex items-start gap-3 ' +
      (kind === 'error' ? 'bg-[#FFF0EB] text-coral-text border border-projectile-coral/40' : 'bg-projectile-teal/10 text-projectile-teal border border-projectile-teal/30');
    $('flash-text').textContent = text;
    box.hidden = false;
  }
  $('flash-close').addEventListener('click', function () { $('flash').hidden = true; });

  function api(action, data) {
    var body = Object.assign({ action: action, token: token }, data || {});
    return fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return { ok: false, error: 'Unexpected reply from the server (HTTP ' + res.status + ').' }; })
        .then(function (b) {
          if (b && b.relogin) { logout('Your session has ended. Please log in again.'); }
          if (!b || !b.ok) { var e = new Error((b && b.error) || 'Something went wrong.'); e.body = b; throw e; }
          return b;
        });
    }, function () { throw new Error('Could not reach the server. Check your connection and try again.'); });
  }

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function niceDate(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T12:00:00');
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  var STATUS = {
    live: ['Live', 'bg-projectile-teal text-on-projectile-teal'],
    draft: ['Draft', 'bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant'],
    scheduled: ['Scheduled', 'bg-[#FFF0EB] text-coral-text'],
    error: ['Cannot read', 'bg-[#FFF0EB] text-coral-text'],
    new: ['New post', 'bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant']
  };
  function badge(status) {
    var s = STATUS[status] || STATUS.draft;
    var el = document.createElement('span');
    el.className = 'text-[12px] font-medium px-2.5 py-1 rounded-full whitespace-nowrap ' + s[1];
    el.textContent = s[0];
    return el;
  }

  // ---------- login ----------
  function logout(message) {
    token = null;
    try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
    show('login');
    if (message) { $('login-error').textContent = message; $('login-error').hidden = false; }
    $('password').focus();
  }

  function showPassword(on) {
    $('password').type = on ? 'text' : 'password';
    $('password-toggle').textContent = on ? 'Hide' : 'Show';
    $('password-toggle').setAttribute('aria-label', on ? 'Hide password' : 'Show password');
  }
  $('password-toggle').addEventListener('click', function () {
    showPassword($('password').type === 'password');
    $('password').focus();
  });

  $('login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    showPassword(false);
    var btn = e.target.querySelector('button');
    btn.disabled = true;
    $('login-error').hidden = true;
    api('login', { password: $('password').value }).then(function (b) {
      token = b.token;
      try { sessionStorage.setItem(TOKEN_KEY, token); } catch (err) { /* ignore */ }
      $('password').value = '';
      loadList();
    }).catch(function (err) {
      $('login-error').textContent = err.message;
      $('login-error').hidden = false;
    }).then(function () { btn.disabled = false; });
  });

  $('logout-btn').addEventListener('click', function () {
    if (dirty && !confirm('You have unsaved changes. Log out anyway?')) return;
    dirty = false;
    logout();
  });

  // ---------- list ----------
  function loadList() {
    show('list');
    $('post-list').textContent = '';
    $('list-empty').hidden = true;
    $('list-loading').hidden = false;
    api('list').then(function (b) {
      $('list-loading').hidden = true;
      if (!b.posts.length) { $('list-empty').hidden = false; return; }
      b.posts.forEach(function (p) {
        var row = document.createElement('div');
        row.className = 'bg-white rounded-xl border border-light-outline-variant p-4 flex flex-col sm:flex-row sm:items-center gap-3';
        var main = document.createElement('div');
        main.className = 'flex-1 min-w-0';
        var t = document.createElement('div');
        t.className = 'font-headline text-[18px] font-semibold truncate';
        t.textContent = p.title;
        var meta = document.createElement('div');
        meta.className = 'text-[13px] text-light-on-surface-variant mt-0.5 truncate';
        meta.textContent = niceDate(p.date) + (p.summary ? ' · ' + p.summary : '');
        main.appendChild(t); main.appendChild(meta);
        var actions = document.createElement('div');
        actions.className = 'flex items-center gap-2';
        actions.appendChild(badge(p.status));
        if (p.status === 'live') {
          var view = document.createElement('a');
          view.href = '../blog/' + p.slug + '.html';
          view.target = '_blank'; view.rel = 'noopener';
          view.className = 'text-[14px] text-projectile-teal underline px-2';
          view.textContent = 'View';
          actions.appendChild(view);
        }
        var edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'px-3 py-1.5 rounded border border-light-outline-variant text-[14px] hover:border-projectile-teal';
        edit.textContent = 'Edit';
        edit.addEventListener('click', function () { openPost(p.file); });
        actions.appendChild(edit);
        row.appendChild(main); row.appendChild(actions);
        $('post-list').appendChild(row);
      });
    }).catch(function (err) {
      $('list-loading').hidden = true;
      flash(err.message, 'error');
    });
  }
  $('refresh-btn').addEventListener('click', loadList);
  $('new-btn').addEventListener('click', function () { openEditor(null); });

  // ---------- sections ----------
  var ideas = window.ProjectileIdeas($('view-ideas'), api, flash);
  $('admin-nav').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-view]');
    if (!b) return;
    if (dirty && !confirm('You have unsaved changes. Leave without saving?')) return;
    dirty = false;
    $('flash').hidden = true;
    if (b.dataset.view === 'ideas') { show('ideas'); ideas.load(); } else loadList();
  });

  // ---------- editor ----------
  var fields = ['title', 'summary', 'date', 'tags', 'author', 'cover-alt'];

  function setCover(path) {
    $('editor-form').dataset.cover = path || '';
    var img = $('cover-img');
    if (path) {
      img.src = localImages[path] || ('../blog/' + path);
      img.hidden = false;
      $('cover-default').hidden = true;
      $('cover-remove').hidden = false;
    } else {
      img.removeAttribute('src');
      img.hidden = true;
      $('cover-default').hidden = false;
      $('cover-remove').hidden = true;
    }
  }

  function openEditor(post) {
    current = post ? { file: post.file, sha: post.sha, slug: post.slug, status: post.status } : null;
    $('f-title').value = post ? post.title : '';
    $('f-summary').value = post ? post.summary : '';
    $('f-date').value = post ? post.date : todayIso();
    $('f-tags').value = post ? post.tags : '';
    $('f-author').value = post ? post.author : '';
    $('f-cover-alt').value = post ? post.cover_alt : '';
    $('f-body').value = post ? post.body : '';
    setCover(post ? post.cover : '');
    var nb = badge(post ? post.status : 'new');
    nb.id = 'editor-status';
    $('editor-status').replaceWith(nb);
    $('delete-btn').hidden = !post;
    $('view-live').hidden = !(post && post.status === 'live');
    if (post) $('view-live').href = '../blog/' + post.slug + '.html';
    $('editor-error').hidden = true;
    setTab('write');
    dirty = false;
    show('editor');
    $('f-title').focus();
  }

  function openPost(file) {
    flash('Opening the post...', 'info');
    api('get', { file: file }).then(function (b) {
      $('flash').hidden = true;
      openEditor(b.post);
    }).catch(function (err) { flash(err.message, 'error'); });
  }

  $('editor-form').addEventListener('input', function () { dirty = true; });
  $('back-btn').addEventListener('click', function () {
    if (dirty && !confirm('You have unsaved changes. Leave without saving?')) return;
    dirty = false;
    loadList();
  });
  window.addEventListener('beforeunload', function (e) {
    if (dirty) { e.preventDefault(); e.returnValue = ''; }
  });

  function collect(draft) {
    return {
      title: $('f-title').value.trim(),
      summary: $('f-summary').value.trim(),
      date: $('f-date').value,
      tags: $('f-tags').value,
      author: $('f-author').value.trim() || 'Projectile Consulting',
      cover: $('editor-form').dataset.cover || '',
      cover_alt: $('f-cover-alt').value.trim(),
      body: $('f-body').value,
      draft: draft
    };
  }

  var FIELD_NAMES = { title: 'a title', date: 'a publish date', body: 'some text in the article', cover: 'a valid cover picture' };

  function save(draft) {
    var post = collect(draft);
    $('editor-error').hidden = true;
    if (!post.title) { $('editor-error').textContent = 'Please add a title.'; $('editor-error').hidden = false; $('f-title').focus(); return; }
    if (!draft && !post.body.trim()) { $('editor-error').textContent = 'Please write the article before publishing, or save it as a draft.'; $('editor-error').hidden = false; return; }
    $('publish-btn').disabled = true;
    $('draft-btn').disabled = true;
    var label = draft ? $('draft-btn') : $('publish-btn');
    var old = label.textContent;
    label.textContent = 'Saving...';
    api('save', { file: current && current.file, sha: current && current.sha, post: post }).then(function (b) {
      dirty = false;
      current = { file: b.post.file, sha: b.post.sha, slug: b.post.slug, status: b.post.status };
      var status = document.getElementById('editor-status');
      var nb = badge(b.post.status); nb.id = 'editor-status'; status.replaceWith(nb);
      $('delete-btn').hidden = false;
      $('view-live').href = '../blog/' + b.post.slug + '.html';
      $('view-live').hidden = b.post.status !== 'live';
      if (b.post.status === 'live') {
        flash('Published. "' + b.post.title + '" will be on the blog in about 2 to 3 minutes.', 'info');
      } else if (b.post.status === 'scheduled') {
        flash('Saved. "' + b.post.title + '" will appear on the blog on ' + niceDate(b.post.date) + '.', 'info');
      } else {
        flash('Draft saved. It is not on the blog until you press Publish.', 'info');
      }
    }).catch(function (err) {
      var msg = err.message;
      if (err.body && err.body.fields) msg = 'Please add ' + err.body.fields.map(function (f) { return FIELD_NAMES[f] || f; }).join(', ') + '.';
      $('editor-error').textContent = msg;
      $('editor-error').hidden = false;
    }).then(function () {
      label.textContent = old;
      $('publish-btn').disabled = false;
      $('draft-btn').disabled = false;
    });
  }

  $('editor-form').addEventListener('submit', function (e) { e.preventDefault(); save(false); });
  $('draft-btn').addEventListener('click', function () { save(true); });

  $('delete-btn').addEventListener('click', function () {
    if (!current) return;
    if (!confirm('Delete "' + ($('f-title').value || 'this post') + '"? It will be removed from the blog.')) return;
    api('delete', { file: current.file, sha: current.sha }).then(function () {
      dirty = false;
      flash('Post deleted. It will disappear from the blog in about 2 to 3 minutes.', 'info');
      loadList();
    }).catch(function (err) { flash(err.message, 'error'); });
  });

  // ---------- pictures ----------
  function shrink(file) {
    // Resizes large photos so uploads stay small and pages load fast on mobile data.
    return new Promise(function (resolve, reject) {
      if (file.type === 'image/gif') {
        var r = new FileReader();
        r.onload = function () { resolve(r.result); };
        r.onerror = reject;
        r.readAsDataURL(file);
        return;
      }
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 1600;
        var scale = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(file.type === 'image/png' && file.size < 600000 ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = function () { reject(new Error('That file could not be read as a picture.')); };
      img.src = url;
    });
  }

  function upload(file) {
    flash('Uploading "' + file.name + '"...', 'info');
    return shrink(file).then(function (data) {
      return api('upload', { name: file.name, data: data }).then(function (b) {
        localImages[b.path] = data;
        $('flash').hidden = true;
        dirty = true;
        return b.path;
      });
    }).catch(function (err) { flash(err.message, 'error'); throw err; });
  }

  $('cover-btn').addEventListener('click', function () { $('cover-input').click(); });
  $('cover-input').addEventListener('change', function () {
    var f = this.files[0];
    this.value = '';
    if (f) upload(f).then(setCover, function () {});
  });
  $('cover-remove').addEventListener('click', function () { setCover(''); dirty = true; });

  $('body-image-input').addEventListener('change', function () {
    var f = this.files[0];
    this.value = '';
    if (!f) return;
    var ta = $('f-body');
    var pos = ta.selectionStart;
    upload(f).then(function (path) {
      var alt = f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ');
      insertAt(ta, pos, pos, '\n\n![' + alt + '](' + path + ')\n\n');
    }, function () {});
  });

  // ---------- formatting toolbar ----------
  function insertAt(ta, start, end, text, selStart, selEnd) {
    ta.focus();
    ta.setRangeText(text, start, end, 'end');
    if (selStart != null) ta.setSelectionRange(start + selStart, start + selEnd);
    dirty = true;
  }

  function wrap(ta, before, after, placeholder) {
    var s = ta.selectionStart, e = ta.selectionEnd;
    var sel = ta.value.slice(s, e) || placeholder;
    insertAt(ta, s, e, before + sel + after, before.length, before.length + sel.length);
  }

  function prefixLines(ta, makePrefix, placeholder) {
    var v = ta.value;
    var s = v.lastIndexOf('\n', ta.selectionStart - 1) + 1;
    var e = ta.selectionEnd;
    var endLine = v.indexOf('\n', e);
    if (endLine === -1) endLine = v.length;
    var block = v.slice(s, endLine) || placeholder;
    var out = block.split('\n').map(function (line, i) { return makePrefix(i) + line.replace(/^(#{1,6} |[-*] |\d+\. |> )/, ''); }).join('\n');
    insertAt(ta, s, endLine, out, 0, out.length);
  }

  $('toolbar').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-md]');
    if (!btn) return;
    var ta = $('f-body');
    setTab('write');
    switch (btn.dataset.md) {
      case 'h2': prefixLines(ta, function () { return '## '; }, 'Section heading'); break;
      case 'h3': prefixLines(ta, function () { return '### '; }, 'Smaller heading'); break;
      case 'bold': wrap(ta, '**', '**', 'bold text'); break;
      case 'italic': wrap(ta, '*', '*', 'italic text'); break;
      case 'ul': prefixLines(ta, function () { return '- '; }, 'List item'); break;
      case 'ol': prefixLines(ta, function (i) { return (i + 1) + '. '; }, 'List item'); break;
      case 'quote': prefixLines(ta, function () { return '> '; }, 'A line worth highlighting'); break;
      case 'link': {
        var url = prompt('Paste the web address for the link:', 'https://');
        if (url && url !== 'https://') wrap(ta, '[', '](' + url.trim() + ')', 'link text');
        break;
      }
      case 'image': $('body-image-input').click(); break;
    }
  });

  // ---------- preview ----------
  function setTab(tab) {
    var preview = tab === 'preview';
    $('f-body').hidden = preview;
    $('preview').hidden = !preview;
    $('toolbar').classList.toggle('opacity-40', preview);
    $('tab-write').className = 'px-3 py-1.5 text-[14px] font-medium ' + (preview ? 'bg-white' : 'bg-projectile-teal text-on-projectile-teal');
    $('tab-preview').className = 'px-3 py-1.5 text-[14px] font-medium ' + (preview ? 'bg-projectile-teal text-on-projectile-teal' : 'bg-white');
    if (preview) renderPreview();
  }

  function renderPreview() {
    $('pv-title').textContent = $('f-title').value || 'Untitled';
    $('pv-summary').textContent = $('f-summary').value;
    var html = window.marked ? window.marked.parse($('f-body').value || '') : '';
    var box = $('pv-body');
    // The preview shows only your own writing; scripts are not allowed in it.
    var tpl = document.createElement('template');
    tpl.innerHTML = html;
    tpl.content.querySelectorAll('script, iframe, object, embed').forEach(function (n) { n.remove(); });
    tpl.content.querySelectorAll('img').forEach(function (img) {
      var src = img.getAttribute('src') || '';
      if (localImages[src]) img.src = localImages[src];
      else if (/^images\//.test(src)) img.src = '../blog/' + src;
    });
    box.textContent = '';
    box.appendChild(tpl.content);
    if (!window.marked) box.textContent = 'Preview needs an internet connection. Your text is safe.';
  }
  $('tab-write').addEventListener('click', function () { setTab('write'); });
  $('tab-preview').addEventListener('click', function () { setTab('preview'); });

  // ---------- start ----------
  if (token) loadList(); else show('login');
})();
