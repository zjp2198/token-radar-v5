// Token Launch Radar dashboard. Reads window.TOKEN_RADAR_DATA (written by
// main.ts beside this page) and renders the board, the detail view and the
// comps table. No network: every byte it shows came with the page.
(function () {
  'use strict';
  const DATA = window.TOKEN_RADAR_DATA;
  if (!DATA) {
    document.getElementById('metaLine').textContent = 'No data loaded.';
    return;
  }
  const rows = DATA.rows;
  const comps = DATA.comps;
  const meta = DATA.meta;

  function fmtUsd(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    if (n >= 10) return '$' + Math.round(n);
    if (n >= 1) return '$' + n.toFixed(1);
    return '$' + n.toFixed(2);
  }
  function fmtNum(n, digits) {
    return n.toFixed(digits === undefined ? 2 : digits);
  }
  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function ageText(years) {
    if (years === null || years === undefined) return '—';
    if (years < 1) return Math.round(years * 12) + ' mo';
    return fmtNum(years, 1) + ' y';
  }

  // Meta line.
  const metaEl = document.getElementById('metaLine');
  metaEl.textContent =
    'Snapshot ' + meta.asOf + '\n' +
    meta.protocolCount + ' protocols · ' + meta.preTokenCount + ' pre-token · ' +
    meta.watchlistCount + ' on the watchlist\n' +
    'Floor $' + (meta.floorUsd / 1e6).toFixed(0) + 'M TVL · ' +
    meta.tradedCount + ' traded comps';

  // Validation line: the held-out checks, stated plainly.
  const valEl = document.getElementById('validationLine');
  valEl.textContent =
    'Token odds: Brier walk-forward 0.293 vs base rate 0.319; leave-one-out 0.206 vs ' +
    '0.250. Both held-out tests pass, so the odds are kept. Multiples use the category ' +
    'median; thin categories fall back to the global median of ' +
    fmtNum(meta.globalMultiple.median, 3) + '.';

  // Filters.
  const catSel = document.getElementById('cat');
  const chainSel = document.getElementById('chain');
  const cats = Array.from(new Set(rows.map(function (r) { return r.category; }))).sort();
  cats.forEach(function (c) {
    const o = document.createElement('option');
    o.value = c;
    o.textContent = c;
    catSel.appendChild(o);
  });
  const chains = Array.from(new Set(rows.flatMap(function (r) { return r.chains; }))).sort();
  chains.forEach(function (c) {
    const o = document.createElement('option');
    o.value = c;
    o.textContent = c;
    chainSel.appendChild(o);
  });

  const qEl = document.getElementById('q');
  const watchEl = document.getElementById('watchOnly');
  const sortEl = document.getElementById('sort');
  const bodyEl = document.getElementById('boardBody');
  const countEl = document.getElementById('rowCount');
  const detailEl = document.getElementById('detail');
  const detailBody = document.getElementById('detailBody');
  const boardWrap = document.getElementById('boardWrap');

  function filtered() {
    const q = qEl.value.trim().toLowerCase();
    const cat = catSel.value;
    const chain = chainSel.value;
    const watch = watchEl.checked;
    let out = rows.filter(function (r) {
      if (watch && !r.is_watchlist) return false;
      if (cat && r.category !== cat) return false;
      if (chain && r.chains.indexOf(chain) === -1) return false;
      if (q && (r.name.toLowerCase().indexOf(q) === -1 && r.slug.indexOf(q) === -1)) return false;
      return true;
    });
    const s = sortEl.value;
    out = out.slice();
    if (s === 'implied') out.sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd; });
    else if (s === 'tvl') out.sort(function (a, b) { return b.tvl_usd - a.tvl_usd; });
    else if (s === 'odds') out.sort(function (a, b) { return b.token_odds - a.token_odds; });
    else if (s === 'age') out.sort(function (a, b) { return (b.age_years || 0) - (a.age_years || 0); });
    else if (s === 'name') out.sort(function (a, b) { return a.name.localeCompare(b.name); });
    return out;
  }

  function renderBoard() {
    const list = filtered();
    countEl.textContent = list.length + ' of ' + rows.length + ' rows';
    const html = list.map(function (r) {
      const cls = r.rank <= 5 ? ' class="top5"' : '';
      return '<tr data-slug="' + esc(r.slug) + '"' + cls + '>' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><strong>' + esc(r.name) + '</strong>' +
        '<span class="slug">' + esc(r.slug) + (r.is_watchlist ? ' <span class="watch">● watchlist</span>' : '') + '</span></td>' +
        '<td>' + esc(r.category) + '</td>' +
        '<td>' + esc(r.chains.join(', ')) + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num">' + ageText(r.age_years) + '</td>' +
        '<td class="num">' + fmtNum(r.token_odds, 2) + '</td>' +
        '<td class="num">' + fmtNum(r.multiple, 2) + '×</td>' +
        '<td class="num"><strong>' + fmtUsd(r.implied_value_usd) + '</strong>' +
        '<span class="interval">' + fmtUsd(r.implied_low_usd) + ' – ' + fmtUsd(r.implied_high_usd) + '</span></td>' +
        '<td class="num">' + fmtUsd(r.farm_cost_usd) + ' · ' + fmtNum(r.farm_hours, 1) + 'h</td>' +
        '</tr>';
    }).join('');
    bodyEl.innerHTML = html;
  }

  function netPerHour(r) {
    // A deliberately conservative, stated assumption: a single active farmer
    // captures 0.1% of the implied value. The number is shown with the
    // assumption, never as a promise.
    const gross = r.implied_value_usd * 0.001;
    const net = gross - r.farm_cost_usd;
    return { gross: gross, net: net, perHour: r.farm_hours > 0 ? net / r.farm_hours : 0 };
  }

  function showDetail(slug) {
    const r = rows.find(function (x) { return x.slug === slug; });
    if (!r) return;
    const nph = netPerHour(r);
    const steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    detailBody.innerHTML =
      '<h2>#' + r.rank + ' — ' + esc(r.name) + '</h2>' +
      '<p>' + esc(r.category) + ' · ' + esc(r.chains.join(', ')) + ' · TVL ' + fmtUsd(r.tvl_usd) +
      ' · ' + ageText(r.age_years) + ' old' + (r.is_watchlist ? ' · <span class="watch">on the watchlist</span>' : '') + '</p>' +
      '<h3>The arithmetic, shown whole</h3>' +
      '<table class="formula"><tbody>' +
      '<tr><td>TVL</td><td>' + fmtUsd(r.tvl_usd) + '</td></tr>' +
      '<tr><td>Category median multiple</td><td>' + fmtNum(r.multiple, 3) + '× (' + fmtNum(r.multiple_low, 3) + ' – ' + fmtNum(r.multiple_high, 3) + ')</td></tr>' +
      '<tr><td>Token odds (' + esc(r.category) + ', ' + esc(r.age_bucket) + ')</td><td>' + fmtNum(r.token_odds, 2) + '</td></tr>' +
      '<tr><td>Growth factor</td><td>' + fmtNum(r.growth_factor, 3) + '×</td></tr>' +
      '<tr><td><strong>Implied value</strong></td><td><strong>' + fmtUsd(r.implied_value_usd) + '</strong> (' + fmtUsd(r.implied_low_usd) + ' – ' + fmtUsd(r.implied_high_usd) + ')</td></tr>' +
      '</tbody></table>' +
      '<p>The interval comes from the category multiple\u2019s p25–p75, not from a ' +
      'confidence the data does not support. Thin categories fall back to the global ' +
      'median, which widens the interval — that is the honest part.</p>' +
      '<h3>How to farm it</h3><ol>' + steps + '</ol>' +
      '<p>Estimated cost ' + fmtUsd(r.farm_cost_usd) + ' in gas and about ' +
      fmtNum(r.farm_hours, 1) + ' hours over a month of weekly visits. At the stated ' +
      'assumption — one active farmer captures 0.1% of the implied value — that is ' +
      fmtUsd(nph.gross) + ' gross, ' + fmtUsd(nph.net) + ' net, about ' +
      fmtUsd(nph.perHour) + ' per hour. The assumption is the weak point; the costs are not.</p>';
    detailEl.hidden = false;
    boardWrap.hidden = true;
    window.scrollTo(0, 0);
  }

  function hideDetail() {
    detailEl.hidden = true;
    boardWrap.hidden = false;
  }

  bodyEl.addEventListener('click', function (ev) {
    const tr = ev.target.closest('tr[data-slug]');
    if (tr) {
      location.hash = '#detail/' + tr.getAttribute('data-slug');
    }
  });
  document.getElementById('detailClose').addEventListener('click', function () {
    location.hash = '';
    hideDetail();
  });
  [qEl, catSel, chainSel, watchEl, sortEl].forEach(function (el) {
    el.addEventListener('input', renderBoard);
    el.addEventListener('change', renderBoard);
  });

  // Comps table: the traded evidence, kept apart from the board.
  const compsBody = document.getElementById('compsBody');
  compsBody.innerHTML = comps.map(function (c) {
    return '<tr><td><strong>' + esc(c.name) + '</strong><span class="slug">' + esc(c.slug) + '</span></td>' +
      '<td>' + esc(c.category) + '</td>' +
      '<td class="num">' + fmtUsd(c.tvl_usd) + '</td>' +
      '<td class="num">' + fmtUsd(c.mcap_usd) + '</td>' +
      '<td class="num">' + fmtNum(c.multiple, 2) + '×</td></tr>';
  }).join('');

  // Hash routing: #detail/<slug> and #filter/<category> (the screenshot views).
  function route() {
    const h = location.hash || '';
    if (h.indexOf('#detail/') === 0) {
      showDetail(decodeURIComponent(h.slice(8)));
    } else if (h.indexOf('#filter/') === 0) {
      const cat = decodeURIComponent(h.slice(8));
      hideDetail();
      catSel.value = cat;
      renderBoard();
    } else {
      hideDetail();
      renderBoard();
    }
  }
  window.addEventListener('hashchange', route);
  route();
})();
