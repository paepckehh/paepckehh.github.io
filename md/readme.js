/* paepcke.de markdown viewer: fetches a repo HEAD README.md - or its
   ARCHITECTURE.md - from GitHub (raw.githubusercontent.com, CORS enabled) and
   renders it client-side with marked (GFM) + DOMPurify (sanitize) +
   highlight.js. ```mermaid fences are drawn by a self-hosted mermaid that is
   only fetched when a document actually contains a diagram. */
(function () {
  'use strict';

  var OWNER = 'paepckehh';
  var DOCS = {
    README: {
      label: 'README.md',
      names: ['README.md', 'readme.md', 'README.markdown']
    },
    ARCHITECTURE: {
      label: 'ARCHITECTURE.md',
      names: ['ARCHITECTURE.md', 'architecture.md', 'ARCHITECTURE.markdown']
    }
  };

  var params = new URLSearchParams(location.search);
  var repo = (params.get('r') || '').toLowerCase();
  var wanted = (params.get('doc') || '').toUpperCase();
  var doc = DOCS[wanted] || DOCS.README;
  var content = document.getElementById('content');
  var title = document.getElementById('title');
  var back = document.getElementById('back');
  var github = document.getElementById('github');
  var arch = document.getElementById('arch');

  function fail(msg, link) {
    content.innerHTML = '<p class="md-err">' + msg + '</p>';
    if (link) {
      github.href = link;
      github.hidden = false;
    }
  }

  if (!/^[a-z0-9][a-z0-9._-]*$/.test(repo)) {
    title.textContent = 'README.md => paepcke.de';
    fail('Unknown project. Use <a href="/readme/?r=PROJECT">/readme/?r=PROJECT</a>.');
    return;
  }

  var rawBase = 'https://raw.githubusercontent.com/' + OWNER + '/' + repo + '/HEAD/';
  var blobBase = 'https://github.com/' + OWNER + '/' + repo + '/blob/HEAD/';
  var repoUrl = 'https://github.com/' + OWNER + '/' + repo;
  var shortUrl = 'paepcke.de/' + repo;

  document.title = doc.label + ' => ' + shortUrl + ' · paepcke.de';
  title.textContent = doc.label + ' => ' + shortUrl;
  back.href = '/' + repo + '/';
  github.href = repoUrl;
  github.hidden = false;

  // offer the other document, but only when it is really in the repo
  function showSwitch(name) {
    var target = DOCS[name];
    arch.href = '/readme/?r=' + repo + (name === 'README' ? '' : '&doc=' + name);
    arch.firstElementChild.textContent = '[ ' + target.label + ' ]';
    arch.hidden = false;
  }

  function exists(names, i, done) {
    if (i >= names.length) {
      done(false);
      return;
    }
    fetch(rawBase + names[i], { method: 'HEAD' }).then(function (res) {
      if (res.ok) done(true);
      else exists(names, i + 1, done);
    }, function () {
      done(false);
    });
  }

  exists(DOCS.ARCHITECTURE.names, 0, function (hasArchitecture) {
    if (doc === DOCS.ARCHITECTURE) showSwitch('README');
    else if (hasArchitecture) showSwitch('ARCHITECTURE');
  });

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
    root.querySelectorAll('a[href$=".md"],a[href*=".md#"]').forEach(function (a) {
      var href = a.getAttribute('href') || '';
      var m = new RegExp('^https://github\\.com/' + OWNER + '/' + repo + '/blob/HEAD/([^/#?]+\\.md)(#.*)?$', 'i').exec(href);
      if (!m) return;
      var fragment = m[2] || '';
      var name = m[1].toUpperCase();
      if (name === DOCS.README.names[0].toUpperCase()) {
        a.href = '/readme/?r=' + repo + fragment;
      } else if (name === DOCS.ARCHITECTURE.names[0].toUpperCase()) {
        a.href = '/readme/?r=' + repo + '&doc=ARCHITECTURE' + fragment;
      } else {
        return;
      }
      a.removeAttribute('target');
      a.removeAttribute('rel');
    });
  }

  var diagrams = [];

  var ALERTS = {
    NOTE: 'Note',
    TIP: 'Tip',
    IMPORTANT: 'Important',
    WARNING: 'Warning',
    CAUTION: 'Caution'
  };

  // > [!NOTE] ... blockquotes render as a callout on github
  function githubAlerts(root) {
    root.querySelectorAll('blockquote').forEach(function (quote) {
      var first = quote.querySelector('p');
      if (!first) return;
      var found = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/.exec(first.innerHTML);
      if (!found) return;
      var kind = found[1].toLowerCase();
      first.innerHTML = first.innerHTML.slice(found[0].length);
      if (!first.textContent.trim() && !first.children.length) first.parentNode.removeChild(first);
      var box = document.createElement('div');
      box.className = 'md-alert md-alert-' + kind;
      var head = document.createElement('p');
      head.className = 'md-alert-title';
      head.textContent = ALERTS[found[1]];
      box.appendChild(head);
      while (quote.firstChild) box.appendChild(quote.firstChild);
      quote.parentNode.replaceChild(box, quote);
    });
  }

  function extractDiagrams(root) {
    root.querySelectorAll('pre > code').forEach(function (code) {
      if (!/(^|\s)language-mermaid(\s|$)/.test(code.className)) return;
      var pre = code.parentNode;
      var host = document.createElement('div');
      host.className = 'md-mermaid';
      host.textContent = code.textContent;
      pre.parentNode.replaceChild(host, pre);
      diagrams.push(host);
    });
  }

  // mermaid ships its diagram CSS inside the generated svg. An inline <style>
  // element is blocked by our strict CSP, so move it into a constructed
  // stylesheet, which CSP does not cover.
  function adoptStyles(svgRoot) {
    svgRoot.querySelectorAll('style').forEach(function (node) {
      var css = node.textContent;
      node.parentNode.removeChild(node);
      if (!document.adoptedStyleSheets || typeof CSSStyleSheet !== 'function') return;
      try {
        var sheet = new CSSStyleSheet();
        sheet.replaceSync(css);
        document.adoptedStyleSheets = document.adoptedStyleSheets.concat([sheet]);
      } catch (e) {
        // keep the diagram unstyled rather than failing the whole render
      }
    });
  }

  // cap the diagram at its natural size like github does; the inline
  // max-width mermaid puts on the svg is blocked by our CSP
  function fitSvg(host) {
    var svg = host.querySelector('svg');
    if (!svg) return;
    var box = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if (box.length !== 4 || !(box[2] > 0) || !(box[3] > 0)) return;
    svg.setAttribute('width', box[2]);
    svg.setAttribute('height', box[3]);
  }

  function asSource(host, note) {
    var pre = document.createElement('pre');
    var code = document.createElement('code');
    code.textContent = host.textContent;
    pre.appendChild(code);
    if (note) pre.title = note;
    if (host.parentNode) host.parentNode.replaceChild(pre, host);
    return pre;
  }

  function drawDiagrams() {
    if (!diagrams.length) return;
    load(function () {
      try {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'dark',
          htmlLabels: false,
          fontFamily: 'Helvetica,Arial,sans-serif',
          themeVariables: { fontFamily: 'Helvetica,Arial,sans-serif' },
          flowchart: { htmlLabels: false, useMaxWidth: true },
          sequence: { useMaxWidth: true },
          gantt: { useMaxWidth: true },
          journey: { useMaxWidth: true },
          timeline: { useMaxWidth: true },
          class: { useMaxWidth: true },
          state: { useMaxWidth: true },
          er: { useMaxWidth: true },
          gitGraph: { useMaxWidth: true },
          mindmap: { useMaxWidth: true },
          pie: { useMaxWidth: true },
          quadrantChart: { useMaxWidth: true },
          requirement: { useMaxWidth: true },
          sankey: { useMaxWidth: true },
          xychart: { useMaxWidth: true },
          block: { useMaxWidth: true }
        });
      } catch (e) {
        diagrams.forEach(function (host) { asSource(host, 'mermaid setup failed'); });
        return;
      }
      diagrams.forEach(function (host, i) {
        var source = host.textContent;
        var id = 'mermaid-diagram-' + i + '-' + Date.now();
        host.setAttribute('role', 'img');
        var drawn;
        try {
          drawn = mermaid.render(id, source);
        } catch (e) {
          asSource(host, e && e.message);
          return;
        }
        if (!drawn || typeof drawn.then !== 'function') {
          asSource(host, 'mermaid returned no diagram');
          return;
        }
        drawn.then(function (out) {
          // inline styles are blocked by the page CSP anyway, and the diagram
          // css is adopted as a stylesheet further down
          host.innerHTML = DOMPurify.sanitize(out.svg, {
            USE_PROFILES: { svg: true, svgFilters: true },
            ADD_TAGS: ['style'],
            ADD_ATTR: ['marker-end', 'marker-start'],
            FORBID_ATTR: ['style']
          });
          host.classList.add('md-mermaid-drawn');
          fitSvg(host);
          adoptStyles(host);
        }, function (e) {
          asSource(host, e && e.message);
        });
      });
    }, function () {
      diagrams.forEach(function (host) { asSource(host, 'mermaid not available'); });
    });
  }

  function load(done, failed) {
    if (window.mermaid && typeof window.mermaid.render === 'function') {
      done();
      return;
    }
    var script = document.createElement('script');
    script.src = '/md/mermaid.min.js';
    script.onload = function () {
      if (window.mermaid) done();
      else failed();
    };
    script.onerror = failed;
    document.head.appendChild(script);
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
    githubAlerts(content);
    extractDiagrams(content);
    content.querySelectorAll('pre code').forEach(function (el) {
      hljs.highlightElement(el);
    });
    drawDiagrams();
  }

  function tryFetch(names, i) {
    if (i >= names.length) {
      fail('No ' + doc.label + ' found in <a href="' + repoUrl + '">' + repo + '</a>.', repoUrl);
      return;
    }
    fetch(rawBase + names[i]).then(function (res) {
      if (res.ok) return res.text().then(render);
      return tryFetch(names, i + 1);
    }, function () {
      fail('Could not reach GitHub. See <a href="' + repoUrl + '">' + repo + '</a> directly.', repoUrl);
    });
  }

  tryFetch(doc.names, 0);
})();
