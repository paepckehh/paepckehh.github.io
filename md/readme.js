/* paepcke.de README viewer: fetches the repo HEAD README.md from GitHub
   (raw.githubusercontent.com, CORS enabled) and renders it client-side with
   marked (GFM) + DOMPurify (sanitize) + highlight.js. Self-hosted, no CDN. */
(function () {
  'use strict';

  var repo = (new URLSearchParams(location.search).get('r') || '').toLowerCase();
  var content = document.getElementById('content');
  var title = document.getElementById('title');
  var back = document.getElementById('back');
  var github = document.getElementById('github');
  var OWNER = 'paepckehh';

  function fail(msg, link) {
    content.innerHTML = '<p class="md-err">' + msg + '</p>';
    if (link) {
      github.href = link;
      github.hidden = false;
    }
  }

  if (!/^[a-z0-9][a-z0-9._-]*$/.test(repo)) {
    title.textContent = 'README';
    fail('Unknown project. Use <a href="/readme/?r=PROJECT">/readme/?r=PROJECT</a>.');
    return;
  }

  var rawBase = 'https://raw.githubusercontent.com/' + OWNER + '/' + repo + '/HEAD/';
  var blobBase = 'https://github.com/' + OWNER + '/' + repo + '/blob/HEAD/';
  var repoUrl = 'https://github.com/' + OWNER + '/' + repo;

  document.title = repo + ' README · paepcke.de';
  title.textContent = repo + ' README';
  back.href = '/' + repo + '/';
  github.href = repoUrl;
  github.hidden = false;

  function slugify(text) {
    return text.toLowerCase().trim()
      .replace(/[^\w\- ]/g, '')
      .replace(/\s+/g, '-');
  }

  function addHeadingIds(root) {
    var seen = {};
    root.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(function (h) {
      var base = slugify(h.textContent) || 'section';
      var id = base, n = 0;
      while (seen[id] !== undefined) { id = base + '-' + (++n); }
      seen[id] = true;
      h.id = id;
    });
  }

  function absolutize(root) {
    function resolve(v, base) {
      try {
        return new URL(v.replace(/^\/+(?!\/)/, ''), base).href;
      } catch (e) {
        return null;
      }
    }

    function isAbsolute(v) {
      return /^(https?:|\/\/|mailto:|#|data:)/i.test(v);
    }

    var BLOB = /^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\//;

    function toRaw(v) {
      return v.replace(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\//,
        'https://raw.githubusercontent.com/$1/$2/');
    }

    root.querySelectorAll('img,source,a,video').forEach(function (el) {
      ['src', 'href', 'poster'].forEach(function (attr) {
        var v = el.getAttribute(attr);
        if (!v) return;
        if (attr !== 'href' && BLOB.test(v)) {
          el.setAttribute(attr, toRaw(v));
          return;
        }
        if (isAbsolute(v)) return;
        var abs = resolve(v, attr === 'href' ? blobBase : rawBase);
        if (abs) el.setAttribute(attr, abs);
      });
      var set = el.getAttribute('srcset');
      if (!set || /^data:/i.test(set)) return;
      // shortcut: a srcset holding a data: URL is left untouched, its commas break the split
      el.setAttribute('srcset', set.split(',').map(function (c) {
        var parts = c.trim().split(/\s+/);
        var abs = BLOB.test(parts[0]) ? toRaw(parts[0]) : resolve(parts[0], rawBase);
        return abs ? [abs].concat(parts.slice(1)).join(' ') : c.trim();
      }).join(', '));
    });
    root.querySelectorAll('a[href^="http"]').forEach(function (a) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    });
  }

  function render(md) {
    var html = marked.parse(md, { gfm: true });
    var tpl = document.createElement('template');
    tpl.innerHTML = html;
    addHeadingIds(tpl.content);
    absolutize(tpl.content);
    content.innerHTML = DOMPurify.sanitize(tpl.innerHTML, {
      ADD_TAGS: ['input'],
      ADD_ATTR: ['type', 'checked', 'disabled', 'target', 'rel', 'align']
    });
    content.querySelectorAll('pre code').forEach(function (el) {
      hljs.highlightElement(el);
    });
  }

  function tryFetch(names, i) {
    if (i >= names.length) {
      fail('No README.md found in <a href="' + repoUrl + '">' + repo + '</a>.', repoUrl);
      return;
    }
    fetch(rawBase + names[i]).then(function (res) {
      if (res.ok) return res.text().then(render);
      return tryFetch(names, i + 1);
    }, function () {
      fail('Could not reach GitHub. See <a href="' + repoUrl + '">' + repo + '</a> directly.', repoUrl);
    });
  }

  tryFetch(['README.md', 'readme.md', 'README.markdown'], 0);
})();