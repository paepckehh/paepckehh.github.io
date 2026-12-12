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
    root.querySelectorAll('img,source,a').forEach(function (el) {
      ['src', 'href'].forEach(function (attr) {
        var v = el.getAttribute(attr);
        if (!v || /^(https?:|\/\/|mailto:|#|data:image\/)/i.test(v)) return;
        if (attr === 'href') {
          el.setAttribute('href', blobBase + v.replace(/^\.\//, ''));
        } else {
          el.setAttribute('src', rawBase + v.replace(/^\.\//, ''));
        }
      });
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