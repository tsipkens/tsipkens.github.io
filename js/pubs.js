/* PUBS.JS: publications (search, year groups, citations) and GitHub repositories.
   Created by T. A. Sipkens */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);

  /* ======================================================================
     1. Helpers
     ====================================================================== */

  /* Escape everything that comes from data before it goes into innerHTML. */
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

  /* Only plain web or relative links are allowed in href attributes (no javascript: etc.). */
  const url = u => (/^\s*(javascript|data|vbscript):/i.test(u) ? '#' : esc(u));

  const icon = (name, style = 'fa-solid') => `<i class="${style} fa-${name}"></i>`;

  /* ---------- authors ---------- */
  const OWN_NAME = /(Timothy A\. Sipkens|T\. A\. Sipkens|T\. Sipkens)/g;
  const authorList = (s = '') => s.replace(/,?\s+and\s+/g, ', ').split(', ').filter(Boolean);

  /* Display form: long lists are shortened, and the site owner's name is bold. */
  const authorsHTML = (s, max = 7) => {
    let list = authorList(s);
    if (list.length > max) list = [...list.slice(0, 6), 'et al.'];
    return esc(list.join(', ')).replace(OWN_NAME, '<b>$1</b>').replace(/\*/g, '<b>*</b>');
  };

  /* Compact form for cards: up to three authors in full ("A, B, C"), otherwise the first two and
     "et al." If the site owner is further down the list, their name is kept: "A, …, Sipkens, et al." */
  const shortAuthorsHTML = s => {
    const list = authorList(s);
    let out;
    if (list.length <= 3) out = list.join(', ');
    else {
      const own = list.findIndex(a => a.match(OWN_NAME));
      out = own > 1 ? `${list[0]}, …, ${list[own]}, et al.` : `${list[0]}, ${list[1]}, et al.`;
    }
    return esc(out).replace(OWN_NAME, '<b>$1</b>').replace(/\*/g, '<b>*</b>');
  };

  /* ---------- titles ---------- */
  /* Converts Title Case / ALL CAPS titles to sentence case; leaves sentence-case titles and acronyms alone. */
  const sentenceCase = (title = '') => {
    const words = title.split(' ');
    const caps = words.filter(w => /^[A-Z]/.test(w) && w.length > 1).length;
    if (caps <= words.length / 2) return title;

    return words.map((word, i) => word.split('-').map((part, j) => {
      if (j > 0) return part.toLowerCase();
      if (/[A-Z]/.test(part.slice(1))) return part;                 // acronyms such as NASA
      return i === 0 ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : part.toLowerCase();
    }).join('-')).join(' ');
  };

  const doiText = d => (d || '').replace('https://doi.org/', '');
  const doiLink = d => (d ? `<a class="doi" href="${url(d)}">${esc(doiText(d).toLowerCase())}</a>` : '');

  /* ---------- search ---------- */
  /* Words are AND-ed; "quoted phrases" stay together; a leading "-" excludes. */
  const parseQuery = q => (q.toUpperCase().match(/-?"[^"]*"|\S+/g) || [])
    .map(t => t.replace(/"/g, '')).filter(t => t && t !== '-');

  const haystack = e => [e.author, e.title, `(${e.year})`, e.journal, e.booktitle, e.type, e.tags].join(' ').toUpperCase();

  const matches = (e, terms) => {
    const h = haystack(e);
    return terms.every(t => (t[0] === '-' ? !h.includes(t.slice(1)) : h.includes(t)));
  };

  /* ---------- topics ---------- */
  /* Topic chips above the journal list. Each topic gathers one or more tags from article-doi.yaml;
     topics with no papers (in the current search) are not shown. */
  const TOPICS = [
    { key: 'lii', label: 'Laser-induced incandescence', tags: ['#lii'] },
    { key: 'ppe', label: 'Filtration & masks', tags: ['#ppe'] },
    { key: 'tandem', label: 'Tandem & bivariate', tags: ['#tandem', '#bidimensional'] },
    { key: 'review', label: 'Reviews', tags: ['#review'] },
    { key: 'aviation', label: 'Aviation', tags: ['#aviation'] },
    { key: 'tem', label: 'Electron microscopy', tags: ['#tem'] },
    { key: 'md', label: 'Molecular dynamics', tags: ['#md'] },
    { key: 'marine', label: 'Marine', tags: ['#marine'] },
  ];
  let topic = 'all';

  const inTopic = (e, key) => {
    if (key === 'all') return true;
    const own = (e.tags || '').split(/\s+/);
    return TOPICS.find(t => t.key === key)?.tags.some(t => own.includes(t)) ?? false;
  };

  /* ======================================================================
     2. Citations (copy buttons)
     ====================================================================== */

  const BIB_SKIP = new Set(['honours', 'tags', 'badge']);

  const bibtex = e => {
    const names = authorList(e.author).map(a => {
      const p = a.split(' ');
      return p.length > 1 ? `${p.pop()}, ${p.join(' ')}` : a;
    });
    const last = (names[0] || 'unknown').split(',')[0];
    const key = (last + (e.year || '') + (e.title || 'pub').split(/[\s:-]/)[0]).toLowerCase();
    const fields = Object.entries({ ...e, author: names.join(' and ') })
      .filter(([k, v]) => v && !BIB_SKIP.has(k))
      .map(([k, v]) => `  ${k} = {${v}}`);
    return `@article{${key},\n${fields.join(',\n')}\n}`;
  };

  const plainCitation = e =>
    `${authorList(e.author).join(', ')}. ${e.title}. ${e.journal} (${e.year}) ${[e.volume, e.pages].filter(Boolean).join(', ')}. ${doiText(e.doi)}`;

  const COPY = {
    bib: { icon: 'quote-right', label: 'Copy BibTeX', text: bibtex },
    txt: { icon: 'align-left', label: 'Copy citation as text', text: plainCitation },
  };

  /* Whole-list citation (for pasting into a CV): numbered (J20, B1, T2), full author list, own name bold,
     title in quotes, journal/book italic. `html` switches between rich text (bold/italic and the DOI link
     survive a paste into Word) and plain text. */
  const LIST_PREFIX = { journal: 'J', chapter: 'B', thesis: 'T' };

  const listEntry = ({ e, d }, kind, html) => {
    const label = `${LIST_PREFIX[kind]}${d}.`;
    if (!html) return `${label}\t${listCitation(e, kind, false)}`;
    /* hanging indent with the label in grey, like a numbered list, but plain text Word won't renumber */
    return `<p style="margin:0 0 6pt 0.45in;text-indent:-0.45in"><span style="color:#8A8A8A">${label}</span>`
      + `<span style="mso-tab-count:1">&#9;</span>${listCitation(e, kind, true)}</p>`;
  };

  const listCitation = (e, kind, html) => {
    const t = html ? esc : s => String(s ?? '');
    const it = s => (s && html ? `<i>${t(s)}</i>` : t(s));
    let authors = t(authorList(e.author).join(', '));
    if (html) authors = authors.replace(OWN_NAME, '<b>$1</b>');
    /* rich text: short DOI (no https://doi.org/) as a link; plain text: the full URL, since it can't link */
    const link = !e.doi ? '' : html ? ` <a href="${url(e.doi)}">${esc(doiText(e.doi))}</a>` : ` ${e.doi}`;
    const where = {
      journal: `${it(e.journal)} ${t(joined([e.volume, e.pages], ', '))}`.trim(),
      chapter: joined([it(e.booktitle), e.pages && `pp. ${t(e.pages)}`, t(e.publisher)], ', '),
      thesis: joined([t(e.type), t(e.school)], ', '),
    }[kind];
    const title = sentenceCase(e.title).replace(/[.\s]+$/, '');
    return `${authors}. "${t(title)}." ${where} (${t(e.year)}).${link}`;
  };

  const copyButtons = n => Object.entries(COPY).map(([kind, c]) =>
    `<button type="button" class="little-icon" data-copy="${kind}" data-n="${n}" aria-label="${c.label}" title="${c.label}">${icon(c.icon)}</button>`
  ).join('');

  /* ======================================================================
     3. Card templates: one per publication type
     ====================================================================== */

  const BADGES = [
    ['#tem', 'microscope', 'Electron microscopy'],
    ['#bidim', 'ruler-combined', 'Bivariate and tandem measurements'],
    ['#tandem', 'ruler-combined', 'Bivariate and tandem measurements'],
    ['#md', 'atom', 'Molecular dynamics'],
    ['#ppe', 'mask-face', 'Respiratory protection'],
  ];
  const badge = (tags = '') => {
    const b = BADGES.find(([t]) => tags.includes(t));
    return b ? `<span class="little-icon tag" title="${b[2]}" aria-label="${b[2]}" role="img">${icon(b[1])}</span>` : '';
  };

  const honours = h => (h ? `<span class="honours">${icon('award', 'fas')} ${esc(h)}</span>` : '');
  const joined = (parts, sep = '. ') => parts.filter(Boolean).join(sep);

  const TEMPLATES = {
    journal: (e, n, d) => `
      <p class="card-title"><span class="idx num">${d}.</span> ${esc(sentenceCase(e.title))}</p>
      <p class="meta">${shortAuthorsHTML(e.author)} · <i>${esc(e.journal)}</i></p>
      <div class="entry-foot">${doiLink(e.doi)}${honours(e.honours)}<div class="card-actions">${badge(e.tags)}${copyButtons(n)}</div></div>`,

    chapter: e => `<p>${joined([
      authorsHTML(e.author),
      esc(sentenceCase(e.title)),
      e.booktitle && `<i>${esc(e.booktitle)}</i>`,
      esc(e.publisher),
    ])} (${esc(e.year)}). ${doiLink(e.doi)}</p>`,

    thesis: e => `<p>${joined([
      authorsHTML(e.author),
      esc(sentenceCase(e.title)),
      esc(e.type),
      esc(e.school),
    ])} (${esc(e.year)}). ${doiLink(e.doi)}</p>`,
  };

  /* ======================================================================
     4. Rendering
     ====================================================================== */

  const EMPTY = '<p class="empty">No matching items.</p>';
  const OPEN_YEARS = 3;   // most recent years shown expanded; older years start collapsed

  const card = (inner, cls = '') => `<li class="list-entry${cls}">${inner}</li>`;
  const grid = cards => `<ul class="pub-grid">${cards.join('')}</ul>`;

  /* items: [{ e, n }]; groups by year (newest first) when `grouped` */
  function listHTML(items, template, { grouped = false, expandAll = false } = {}) {
    if (!items.length) return EMPTY;
    const cards = ({ e, n, d }) => card(template(e, n, d));
    if (!grouped) return grid(items.map(cards));

    const years = new Map();
    items.forEach(it => { const y = it.e.year || 'Other'; years.set(y, [...(years.get(y) || []), it]); });

    return [...years].map(([year, group], i) => {
      const open = expandAll || i < OPEN_YEARS;
      return `<section class="pub-year-group${open ? '' : ' collapsed'}">
        <h3 class="year-head"><button type="button" aria-expanded="${open}" aria-controls="yr-${esc(year)}">
          <span>${esc(year)}<span class="num">(${group.length})</span></span><i class="fas fa-chevron-down year-toggle-icon" aria-hidden="true"></i>
        </button></h3>
        <div class="pub-body" id="yr-${esc(year)}"><div class="pub-clip">${grid(group.map(cards))}</div></div>
      </section>`;
    }).join('');
  }

  const SOURCES = {
    journal: { url: 'js/article.json', target: 'pubs-j', grouped: true },
    chapter: { url: 'js/chapter.json', target: 'pubs-chapter' },
    thesis: { url: 'js/thesis.json', target: 'pubs-theses' },
  };

  const loaded = {};   // kind -> [{ e, n }], newest first, numbered from the full list
  const shown = {};    // panel id -> { kind, items } currently matching the search

  async function load(kind) {
    try {
      const res = await fetch(SOURCES[kind].url);
      if (!res.ok) return;
      const data = (await res.json()).sort((a, b) => b.year - a.year);
      loaded[kind] = data.map((e, i) => ({ e, n: data.length - i }));
      if (kind === 'journal') addSchema(data);
    } catch (err) { console.error(`Failed to load ${kind} list`, err); }
  }

  function render(query = '') {
    const terms = parseQuery(query);
    for (const [kind, { target, grouped }] of Object.entries(SOURCES)) {
      if (!loaded[kind]) continue;
      let items = terms.length ? loaded[kind].filter(({ e }) => matches(e, terms)) : loaded[kind];
      if (kind === 'journal') {
        renderTopics(items);   // counts reflect the search, before the topic is applied
        items = items.filter(({ e }) => inTopic(e, topic));
      }
      items = items.map((it, i, all) => ({ ...it, d: all.length - i }));   // d = number shown, counted from the current results
      shown[target] = { kind, items };
      const filtered = terms.length > 0 || (kind === 'journal' && topic !== 'all');
      $(target).innerHTML = listHTML(items, TEMPLATES[kind], { grouped, expandAll: filtered });
    }
  }

  function renderTopics(items) {
    const root = $('topics');
    if (!root) return;
    const chips = [{ key: 'all', label: 'All' }, ...TOPICS]
      .map(t => ({ ...t, count: items.filter(({ e }) => inTopic(e, t.key)).length }))
      .filter(t => t.count || t.key === 'all' || t.key === topic);
    root.innerHTML = '<span class="topics-label">Topic</span>' + chips.map(t =>
      `<button type="button" data-topic="${t.key}" aria-pressed="${t.key === topic}">${esc(t.label)} <span class="topic-count">${t.count}</span></button>`
    ).join('');
  }

  /* Structured data so search engines can read the publication list, which is loaded with JavaScript. */
  function addSchema(articles) {
    if ($('pubs-schema')) return;
    const s = document.createElement('script');
    s.id = 'pubs-schema';
    s.type = 'application/ld+json';
    s.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Journal articles by Timothy A. Sipkens',
      itemListElement: articles.map((e, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: {
          '@type': 'ScholarlyArticle',
          name: e.title,
          datePublished: e.year && String(e.year),
          url: e.doi,
          author: authorList(e.author).map(name => ({ '@type': 'Person', name })),
          isPartOf: e.journal && { '@type': 'Periodical', name: e.journal },
        },
      })),
    });
    document.head.append(s);
  }

  /* ======================================================================
     5. Interaction (event delegation, so re-rendering needs no re-wiring)
     ====================================================================== */

  function initPublications() {
    const panels = $('pubs-div');
    if (!panels) return;

    /* expand / collapse a year */
    panels.addEventListener('click', async ev => {
      const head = ev.target.closest('.year-head button');
      if (head) {
        const group = head.closest('.pub-year-group');
        head.setAttribute('aria-expanded', group.classList.toggle('collapsed') ? 'false' : 'true');
        return;
      }

      /* copy BibTeX / plain-text citation */
      const btn = ev.target.closest('[data-copy]');
      if (btn) {
        const entry = loaded.journal.find(it => it.n === +btn.dataset.n)?.e;
        if (!entry) return;
        await navigator.clipboard.writeText(COPY[btn.dataset.copy].text(entry));
        const original = btn.innerHTML;
        btn.innerHTML = icon('check');
        setTimeout(() => { btn.innerHTML = original; }, 1000);
      }
    });

    /* copy every publication in the open tab that matches the search, as a list for a CV.
       HTML keeps bold/italic when pasted into Word; plain text is the fallback. */
    const copyAll = $('copyList');
    copyAll.addEventListener('click', async () => {
      const tab = panels.querySelector('.tabs [aria-pressed="true"]');
      const { kind, items = [] } = shown[tab.getAttribute('aria-controls')] || {};
      if (!items.length) return;
      const html = items.map(it => listEntry(it, kind, true)).join('');
      const text = items.map(it => listEntry(it, kind, false)).join('\n');
      try {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' }),
        })]);
      } catch {
        await navigator.clipboard.writeText(text);
      }
      const label = copyAll.querySelector('span');
      const original = label.textContent;
      label.textContent = `Copied ${items.length}`;
      setTimeout(() => { label.textContent = original; }, 1500);
    });

    /* publication type switch */
    const switcher = panels.querySelector('.tabs');
    switcher.addEventListener('click', ev => {
      const chosen = ev.target.closest('button');
      if (!chosen) return;
      switcher.querySelectorAll('button').forEach(b => {
        const on = b === chosen;
        b.setAttribute('aria-pressed', on);
        $(b.getAttribute('aria-controls')).hidden = !on;
      });
      $('topics').hidden = chosen.getAttribute('aria-controls') !== 'pubs-j';   // topics apply to journal articles only
    });

    /* topic chips (re-rendered with each search, so focus is put back on the chosen chip) */
    $('topics').addEventListener('click', ev => {
      const chip = ev.target.closest('[data-topic]');
      if (!chip) return;
      topic = chip.dataset.topic;
      render($('filtBox').value);
      $('topics').querySelector(`[data-topic="${topic}"]`)?.focus();
    });

    /* search as you type */
    let timer;
    $('filtBox').addEventListener('input', ev => {
      clearTimeout(timer);
      timer = setTimeout(() => render(ev.target.value), 150);
    });

    Promise.all(Object.keys(SOURCES).map(load)).then(() => render($('filtBox').value));
  }

  /* ======================================================================
     6. GitHub repositories
     ====================================================================== */

  const USER = 'tsipkens';
  const REPOS = new Set(['atems', 'py-atems', 'aerosol-icon-project', 'cmap', 'bidias', 'tfer-pma', 'pydias', 'autils', 'aubos']);
  const CACHE_MS = 60 * 60 * 1000;   // the unauthenticated GitHub API allows only 60 requests/hour per visitor

  async function fetchRepos() {
    const key = `repos:${USER}`;
    try {
      const hit = JSON.parse(sessionStorage.getItem(key));
      if (hit && Date.now() - hit.time < CACHE_MS) return hit.repos;
    } catch { /* no cache yet */ }

    const res = await fetch(`https://api.github.com/users/${USER}/repos?per_page=100`);
    if (!res.ok) throw new Error(`GitHub responded ${res.status}`);
    const repos = (await res.json()).filter(r => REPOS.has(r.name))
      .map(({ name, html_url, description, language, stargazers_count, forks_count, license, homepage, has_pages }) => {
        let site = homepage || (has_pages ? `https://${USER}.github.io/${name}/` : '');
        if (site && !/^https?:\/\//i.test(site)) site = `https://${site}`;   // homepage is sometimes typed without a scheme
        return { name, html_url, description, language, stargazers_count, forks_count, license: license?.spdx_id, site };
      });
    try { sessionStorage.setItem(key, JSON.stringify({ time: Date.now(), repos })); } catch { /* storage blocked */ }
    return repos;
  }

  /* small icon link with an optional label (stars, forks); `title` (already escaped) names icon-only links */
  const repoStat = (href, glyph, label, style, title = '') =>
    `<a class="little-icon" href="${url(href)}"${title ? ` title="${title}" aria-label="${title}"` : ''}>${icon(glyph, style)}${label ? ` ${esc(label)}` : ''}</a>`;

  const repoCard = r => card(`
    <p class="card-title"><a href="${url(r.html_url)}">${esc(r.name)}</a></p>
    <p class="repo-desc">${esc(r.description)}</p>
    <div class="entry-foot repo-foot">
      ${r.language ? `<span class="repo-lang">${esc(r.language)}</span>` : ''}
      ${repoStat(r.html_url, 'code', '', 'fa-solid', 'Repository')}
      ${r.stargazers_count ? repoStat(`${r.html_url}/stargazers`, 'star', r.stargazers_count, 'far') : ''}
      ${r.forks_count ? repoStat(`${r.html_url}/network/members`, 'code-branch', r.forks_count, 'fas') : ''}
      ${r.license ? repoStat(r.html_url, 'scale-balanced', '', 'fa-solid', `Licence: ${esc(r.license)}`) : ''}
      ${r.site ? repoStat(r.site, 'globe', '', 'fa-solid', 'Project site') : ''}
    </div>`, ' repo-card');

  async function initRepos() {
    const root = $('userRepos');
    if (!root) return;
    try { root.innerHTML = (await fetchRepos()).map(repoCard).join(''); }
    catch (err) { console.error('Error fetching GitHub repositories:', err); }
  }

  initPublications();
  initRepos();
})();
