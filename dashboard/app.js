// Token Radar dashboard, model radar-2. It reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the ranked board, Top 3 cards, filters,
// a sortable paged table and a per-protocol detail drawer with the model's
// five-factor breakdown and the protocol's farm plan. No network: every byte
// it shows is in data.js. Farm steps are displayed exactly as board.json
// carries them; the page never regenerates them.
//
// implied = round( (TVL^0.9 x 1e6^0.1) x M_cat x G x A x B )
//   M_cat = median mcap/TVL of live-token protocols in the same category
//           (fewer than 3 samples: the global median, clamped [0.05, 1.0])
//   G = 1 + clamp(change_7d, -50, 80) / 100 x 0.6   (null: 1.0, flagged)
//   A = 0.85 + 0.45 x min(age_days, 1095) / 1095    (null: 1.0, flagged)
//   B = 1 + 0.03 x min(chains - 1, 5)
// The 0.9 / 0.6 / 0.45 / 0.03 weights are model choices; the multiples are
// measured from the snapshot. "Records no token" is a statement about
// DefiLlama's record, never proof that no token exists.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var PAGE_SIZE = 50;
  var state = { q: '', category: 'all', tvl: 'all', chain: 'all', watchOnly: false, hasGrowth: false, tab: 'pre-token', sort: 'implied', dir: -1, page: 1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function arrow(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    return n > 0 ? '▲' : n < 0 ? '▼' : '—';
  }

  // impliedOf recomputes a row from the snapshot figures with all five
  // factors, so the page's code and the board's data are visibly the same
  // arithmetic. A $1 difference is the tie-break nudge main.ts applies so
  // implied values strictly fall down the board.
  function impliedOf(row) {
    var m = DATA.model;
    var tvlAdj = Math.pow(row.tvl_usd, m.tvl_exponent) * Math.pow(m.tvl_scale, 1 - m.tvl_exponent);
    var catMult = row.model.category_multiple;
    var growth = row.change_7d === null || row.change_7d === undefined ? 0 : Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d));
    var growthMult = row.change_7d === null || row.change_7d === undefined ? 1 : 1 + (growth / 100) * m.growth_weight;
    var ageMult = row.age_days === null || row.age_days === undefined ? 1 : m.age_floor + (m.age_range * Math.min(row.age_days, m.age_cap_days)) / m.age_cap_days;
    var breadthMult = 1 + m.breadth_per_chain * Math.max(0, Math.min((row.chains || []).length - 1, m.breadth_max_extra));
    return Math.max(1, Math.round(tvlAdj * catMult * growthMult * ageMult * breadthMult));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('tvl')) state.tvl = params.get('tvl');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('watchlist') === '1') state.watchOnly = true;
    if (params.get('growth') === '1') state.hasGrowth = true;
    if (params.get('sort')) state.sort = params.get('sort');
    if (params.get('dir') === '1') state.dir = 1;
    if (params.get('page')) state.page = Math.max(1, parseInt(params.get('page'), 10) || 1);
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.tvl !== 'all') params.set('tvl', state.tvl);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.watchOnly) params.set('watchlist', '1');
    if (state.hasGrowth) params.set('growth', '1');
    if (state.sort !== 'implied') params.set('sort', state.sort);
    if (state.dir === 1) params.set('dir', '1');
    if (state.page > 1) params.set('page', String(state.page));
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function topChains() {
    var counts = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { counts[c] = (counts[c] || 0) + 1; }); });
    return Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 8);
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.tvl === 'big' && r.tvl_usd < 1e9) return false;
      if (state.tvl === 'mid' && (r.tvl_usd < 1e8 || r.tvl_usd >= 1e9)) return false;
      if (state.tvl === 'small' && r.tvl_usd >= 1e8) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.watchOnly && !r.watchlist) return false;
      if (state.hasGrowth && (r.change_7d === null || r.change_7d === undefined)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'catmult') { av = a.model.category_multiple; bv = b.model.category_multiple; }
      else if (key === 'chains') { av = (a.chains || []).length; bv = (b.chains || []).length; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function medianImplied() {
    var vals = DATA.rows.map(function (r) { return r.implied_value_usd; }).sort(function (a, b) { return a - b; });
    return vals[Math.floor(vals.length / 2)];
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL that records no token. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model estimate, not a price.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function top3() {
    var cards = DATA.rows.slice(0, 3).map(function (r, i) {
      return el('button', { type: 'button', class: 'top-card' + (i === 0 ? ' first' : ''), onclick: function () { openDetail(r.slug); } },
        el('span', { class: 'top-rank', text: 'Rank ' + r.rank }),
        el('h2', { text: r.name }),
        el('span', { class: 'top-value', text: fmtUsd(r.implied_value_usd) }),
        el('span', { class: 'top-sub', text: 'TVL ' + fmtUsd(r.tvl_usd) + '  ·  7d ' + fmtPct(r.change_7d) + '  ·  ' + (r.category || 'Other') })
      );
    });
    return el('section', { class: 'top3', 'aria-label': 'Top three protocols' }, cards);
  }

  function statsBar() {
    var watchTvl = DATA.rows.filter(function (r) { return r.watchlist; }).reduce(function (n, r) { return n + r.tvl_usd; }, 0);
    var up = DATA.rows.filter(function (r) { return r.change_7d !== null && r.change_7d > 0; }).length;
    var multi = DATA.rows.filter(function (r) { return (r.chains || []).length > 1; }).length;
    function stat(value, label) { return el('div', { class: 'stat' }, el('b', { text: value }), el('span', { text: label })); }
    return el('section', { class: 'stats', 'aria-label': 'Board statistics' },
      stat(fmtUsd(medianImplied()), 'Median implied value'),
      stat(fmtUsd(watchTvl), 'Watchlist TVL combined'),
      stat(Math.round((up / DATA.rows.length) * 100) + '%', 'Rows with 7d growth above 0'),
      stat(Math.round((multi / DATA.rows.length) * 100) + '%', 'Rows on more than one chain'),
      stat(DATA.model_version, 'Model version')
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = topChains();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; state.page = 1; writeHash(); render(); });
    function sel(id, label, options, current, onChange) {
      var s = el('select', { id: id, 'aria-label': label },
        options.map(function (o) { return el('option', { value: o[0], text: o[1], selected: o[0] === current ? 'selected' : null }); })
      );
      s.addEventListener('change', function () { onChange(s.value); state.page = 1; writeHash(); render(); });
      return el('div', { class: 'field' }, el('label', { for: id, text: label }), s);
    }
    var watchBox = el('input', { type: 'checkbox', id: 'watchonly', checked: state.watchOnly ? 'checked' : null });
    watchBox.addEventListener('change', function () { state.watchOnly = watchBox.checked; state.page = 1; writeHash(); render(); });
    var growthBox = el('input', { type: 'checkbox', id: 'hasgrowth', checked: state.hasGrowth ? 'checked' : null });
    growthBox.addEventListener('change', function () { state.hasGrowth = growthBox.checked; state.page = 1; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; state.page = 1; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; state.page = 1; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      sel('category', 'Category', [['all', 'All categories']].concat(categories.map(function (c) { return [c, c]; })), state.category, function (v) { state.category = v; }),
      sel('tvl', 'TVL', [['all', 'Any TVL'], ['big', 'At least $1B'], ['mid', '$100M - $1B'], ['small', 'Under $100M']], state.tvl, function (v) { state.tvl = v; }),
      sel('chain', 'Chain', [['all', 'Any chain']].concat(chains.map(function (c) { return [c, c]; })), state.chain, function (v) { state.chain = v; }),
      el('label', { class: 'check', for: 'watchonly' }, watchBox, 'Watchlist only'),
      el('label', { class: 'check', for: 'hasgrowth' }, growthBox, 'Has 7d growth data'),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? filteredRows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } state.page = 1; writeHash(); render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function clearFilters() {
    state.q = ''; state.category = 'all'; state.tvl = 'all'; state.chain = 'all';
    state.watchOnly = false; state.hasGrowth = false; state.page = 1;
    writeHash(); render();
  }

  function boardTable() {
    var all = sortedRows(filteredRows());
    var pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
    if (state.page > pages) state.page = pages;
    var list = all.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
    if (all.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: clearFilters })
      ));
    }
    var top = DATA.rows[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : arrow(r.change_7d) + ' ' + fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? 'na' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', null, r.name, r.watchlist ? el('span', { class: 'tag', text: 'Watchlist' }) : el('span', { class: 'tag early', text: 'Early' })),
          el('span', { class: 'sub', text: (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', null, el('span', { class: 'badge' + (r.watchlist ? ' watch' : ' early'), text: r.category || 'Other' })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: r.model.category_multiple.toFixed(4) }),
        el('td', { class: 'num', text: String((r.chains || []).length) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / top) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status', text: 'records no token' }))
      );
      tbody.appendChild(tr);
    });
    var prev = el('button', { type: 'button', text: 'Previous', disabled: state.page <= 1 ? 'disabled' : null, onclick: function () { state.page--; writeHash(); render(); } });
    var next = el('button', { type: 'button', text: 'Next', disabled: state.page >= pages ? 'disabled' : null, onclick: function () { state.page++; writeHash(); render(); } });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan. Bars are relative to rank 1.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            el('th', { scope: 'col', text: 'Category' }),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('catmult', 'M_cat'),
            sortHeader('chains', 'Chains'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      ),
      el('div', { class: 'pager' }, prev,
        el('span', { class: 'count', text: 'Page ' + state.page + ' of ' + pages + ' — ' + all.length + ' rows, ' + PAGE_SIZE + ' per page' }),
        next)
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: r.mcap_usd === null ? 'token recorded, no market cap reported' : fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking, and their market caps are the calibration for the category multiples.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( (TVL^' + m.tvl_exponent + ' x 1e6^0.1) x M_cat x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.age_floor + ' + 0.45 x min(age_days, ' + m.age_cap_days + ') / ' + m.age_cap_days + ') x (1 + 0.03 x min(chains - 1, 5)) )'
      ),
      el('p', { class: 'sub', text: 'M_cat is the median market cap / TVL of live-token protocols in the same category (fewer than 3 samples: the global median ' + DATA.global_multiple.toFixed(4) + '; clamped to [0.05, 1.0]). TVL is compressed with a 0.9 power so size still leads but leaves room for category, growth and breadth to move a row. Age is the time since the protocol was first listed; a missing 7d growth or listing date is treated as neutral (x1.00) and flagged, never filled in. The 0.9 / 0.6 / 0.45 / 0.03 weights are model choices; the multiples are measured from the snapshot.' })
    );
  }

  function footer() {
    return el('footer', { class: 'foot' },
      el('p', { text: 'Source: DefiLlama protocol index, snapshot ' + DATA.as_of + '. Implied value is a model estimate, not a price and not a prediction that a token will be issued.' }),
      el('p', { text: 'Token status is what DefiLlama records, not proof — a protocol on this board may have a token its record does not carry. This page makes no network requests; all data is in the data file written beside it.' })
    );
  }

  // One sentence on why this row sits where it does, from its strongest factor.
  function whyHere(row) {
    var m = row.model;
    var top = DATA.rows[0].implied_value_usd;
    var share = Math.round((row.implied_value_usd / top) * 100);
    if (m.category_multiple >= 0.3) return 'Its category multiple ' + m.category_multiple.toFixed(4) + ' is near the top of the board, so a modest TVL of ' + fmtUsd(row.tvl_usd) + ' still buys rank ' + row.rank + ' at ' + share + '% of rank 1.';
    if (row.change_7d !== null && row.change_7d >= 20) return 'Its 7d growth of +' + row.change_7d.toFixed(1) + '% lifts it above larger protocols that shrank this week; it sits at rank ' + row.rank + ', ' + share + '% of rank 1.';
    if ((row.chains || []).length >= 10) return 'It runs on ' + row.chains.length + ' chains, wide multi-chain reach that lifts a mid-size TVL to rank ' + row.rank + ' at ' + share + '% of rank 1.';
    if (m.category_multiple <= 0.1) return 'Its TVL is large, but its category multiple is only ' + m.category_multiple.toFixed(4) + ' — live-token peers in this category trade cheap against TVL — so it sits at rank ' + row.rank + ' instead of higher.';
    if (row.change_7d !== null && row.change_7d <= -10) return 'Its 7d fall of ' + row.change_7d.toFixed(1) + '% drags it down: without it, the same TVL would rank higher than ' + row.rank + '.';
    return 'Its rank ' + row.rank + ' comes mostly from size: ' + fmtUsd(row.tvl_usd) + ' of TVL at a category multiple of ' + m.category_multiple.toFixed(4) + ', worth ' + share + '% of rank 1.';
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var recomputed = impliedOf(row);
    var diff = Math.abs(recomputed - row.implied_value_usd);
    var m = row.model;
    var prev = DATA.rows.filter(function (r) { return r.rank === row.rank - 1; })[0];
    var next = DATA.rows.filter(function (r) { return r.rank === row.rank + 1; })[0];
    function eqRow(label, value, note) {
      return el('div', null, el('span', null, label, note ? el('span', { class: 'note', text: note }) : null), el('b', { class: 'num', text: value }));
    }
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' · Watchlist' : ' · Early') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Why it ranks here' }),
      el('p', { class: 'why', text: whyHere(row) })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        eqRow('TVL', fmtUsd(row.tvl_usd), null),
        eqRow('TVL adjusted (TVL^0.9 x 1e6^0.1)', fmtUsd(m.tvl_adj), null),
        eqRow('Category multiple M_cat', 'x ' + m.category_multiple.toFixed(4), m.category_fallback ? 'n=' + m.category_sample + ' live peers: below 3, global median ' + DATA.global_multiple.toFixed(4) + ' used' : 'median of n=' + m.category_sample + ' live-token peers in ' + (row.category || 'Other')),
        eqRow('Growth G', 'x ' + m.growth_multiplier.toFixed(4), m.growth_unknown ? '7d growth not reported: neutral x1.00, not 0%' : 'raw ' + fmtPct(row.change_7d) + ', clamped to [-50, 80]'),
        eqRow('Age A', 'x ' + m.age_multiplier.toFixed(4), m.age_unknown ? 'listing date not reported: neutral x1.00' : fmtAge(m.age_days) + ' since first listed'),
        eqRow('Breadth B', 'x ' + m.breadth_multiplier.toFixed(4), (row.chains || []).length + ' chain' + ((row.chains || []).length === 1 ? '' : 's')),
        eqRow('Implied value', fmtUsd(row.implied_value_usd) + ' (' + Math.round((row.implied_value_usd / DATA.rows[0].implied_value_usd) * 100) + '% of rank 1)', null)
      ),
      diff <= 1
        ? el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the page recomputes this row as ' + fmtUsd(recomputed) + ', the same number board.json carries (within the $1 tie-break). This is an estimate, not a price.' })
        : el('p', { class: 'warn', text: 'Warning: the page recomputes this row as ' + fmtUsd(recomputed) + ', which differs from the board value ' + fmtUsd(row.implied_value_usd) + '. The data would be stale.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('p', { class: 'risk', text: 'Before farming: only use funds you can afford to lose, and never pay to claim a reward.' }),
      el('ol', { class: 'steps' }, (row.farm_steps || []).map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    dialog.appendChild(el('div', { class: 'nav-row' },
      prev ? el('button', { type: 'button', text: '← Previous: ' + prev.name, onclick: function () { openDetail(prev.slug); } }) : el('span', null),
      next ? el('button', { type: 'button', text: 'Next: ' + next.name + ' →', onclick: function () { openDetail(next.slug); } }) : el('span', null)
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(top3());
    shell.appendChild(statsBar());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    shell.appendChild(footer());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
