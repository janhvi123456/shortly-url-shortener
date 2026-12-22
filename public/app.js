const urlInput = document.getElementById('url-input');
const shortenBtn = document.getElementById('shorten-btn');
const resultArea = document.getElementById('result-area');
const inputHint = document.getElementById('input-hint');
const linksList = document.getElementById('links-list');
const linkCount = document.getElementById('link-count');
const clearAllBtn = document.getElementById('clear-all-btn');
const csvInput = document.getElementById('csv-input');
const bulkStatus = document.getElementById('bulk-status');
const navBtns = document.querySelectorAll('.nav-btn');
const views = document.querySelectorAll('.view');

let currentView = 'home';
let liveSource = null;

function setView(viewName) {
  currentView = viewName;
  navBtns.forEach(b => {
    const active = b.dataset.view === viewName || (viewName === 'analytics' && b.dataset.view === 'links');
    b.classList.toggle('active', active);
  });
  views.forEach(v => v.classList.toggle('active', v.id === `view-${viewName}`));

  if (viewName !== 'analytics' && liveSource) {
    liveSource.close();
    liveSource = null;
  }
}

navBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    if (view === currentView) return;
    setView(view);
    if (view === 'links') loadLinks();
  });
});

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (currentView === 'home' && (e.key === '/' || e.key === 's')) {
    e.preventDefault();
    urlInput.focus();
  }
});

function showToast(message, type = 'success') {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('hide');
    setTimeout(() => toast.remove(), 250);
  }, 2600);
}

function attachCopy(button, text) {
  button.addEventListener('click', async (e) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      await navigator.clipboard.writeText(text);
      const original = button.textContent;
      button.textContent = 'Copied!';
      button.classList.add('copied');
      setTimeout(() => {
        button.textContent = original;
        button.classList.remove('copied');
      }, 1600);
    } catch {
      showToast('Could not copy. Please copy manually.', 'error');
    }
  });
}

function attachTwoClickConfirm(button, onConfirm, normalLabel, confirmLabel) {
  let timer = null;
  let armed = false;
  button.addEventListener('click', async (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (!armed) {
      armed = true;
      button.classList.add('confirming');
      button.textContent = confirmLabel;
      timer = setTimeout(() => {
        armed = false;
        button.classList.remove('confirming');
        button.textContent = normalLabel;
      }, 3000);
      return;
    }
    clearTimeout(timer);
    armed = false;
    button.disabled = true;
    await onConfirm();
  });
}

function showError(message) {
  document.querySelector('.shorten-box').classList.add('error');
  inputHint.textContent = message;
  inputHint.style.color = 'var(--error)';
}

function clearError() {
  document.querySelector('.shorten-box').classList.remove('error');
  inputHint.textContent = 'Press Enter to shorten';
  inputHint.style.color = '';
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderResult(data) {
  resultArea.innerHTML = `
    <div class="result-card">
      <div class="result-left">
        <span class="result-label">Short link ready</span>
        <a class="result-short" href="${escapeHtml(data.short_url)}" target="_blank" rel="noopener">${escapeHtml(data.short_url)}</a>
        <span class="result-original">→ ${escapeHtml(data.original_url)}</span>
      </div>
      <button class="btn-copy">Copy</button>
    </div>
  `;
  attachCopy(resultArea.querySelector('.btn-copy'), data.short_url);
}

async function shortenUrl() {
  const raw = urlInput.value.trim();
  if (!raw) {
    showError('Please paste a URL first');
    urlInput.focus();
    return;
  }

  clearError();
  shortenBtn.disabled = true;
  shortenBtn.classList.add('loading');

  try {
    const res = await fetch('/shorten', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: raw })
    });
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || 'Something went wrong');
      return;
    }
    renderResult(data);
    urlInput.value = '';
    showToast('Short link created', 'success');
  } catch {
    showError('Network error. Is the server running?');
  } finally {
    shortenBtn.disabled = false;
    shortenBtn.classList.remove('loading');
  }
}

shortenBtn.addEventListener('click', shortenUrl);
urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') shortenUrl(); });
urlInput.addEventListener('input', () => { if (urlInput.value.trim()) clearError(); });

csvInput.addEventListener('change', async () => {
  const file = csvInput.files[0];
  if (!file) return;

  bulkStatus.textContent = 'Uploading...';
  const form = new FormData();
  form.append('file', file);

  try {
    const res = await fetch('/shorten/bulk', { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');

    bulkStatus.textContent = `Created ${data.created_count} links${data.failed_count ? `, ${data.failed_count} failed` : ''}`;
    showToast(`Bulk upload done: ${data.created_count} links`, 'success');
  } catch (err) {
    bulkStatus.textContent = 'Upload failed';
    showToast(err.message || 'Bulk upload failed', 'error');
  } finally {
    csvInput.value = '';
  }
});

let clearAllArmed = false;
let clearAllTimer = null;

clearAllBtn.addEventListener('click', async () => {
  if (clearAllBtn.disabled) return;

  if (!clearAllArmed) {
    clearAllArmed = true;
    clearAllBtn.classList.add('confirming');
    clearAllBtn.textContent = 'Confirm clear all?';
    clearAllTimer = setTimeout(() => {
      clearAllArmed = false;
      clearAllBtn.classList.remove('confirming');
      clearAllBtn.textContent = 'Clear all';
    }, 3000);
    return;
  }

  clearTimeout(clearAllTimer);
  clearAllArmed = false;
  clearAllBtn.disabled = true;
  clearAllBtn.classList.remove('confirming');
  clearAllBtn.textContent = 'Clearing...';

  try {
    const res = await fetch('/links', { method: 'DELETE' });
    if (!res.ok) throw new Error();
    showToast('All links cleared', 'success');
    await loadLinks();
  } catch {
    showToast('Could not clear links', 'error');
  } finally {
    clearAllBtn.disabled = false;
    clearAllBtn.textContent = 'Clear all';
  }
});

async function deleteLink(code, cardEl) {
  cardEl.classList.add('removing');
  try {
    const res = await fetch(`/links/${encodeURIComponent(code)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error();
    showToast('Link deleted', 'success');
    await loadLinks();
  } catch {
    cardEl.classList.remove('removing');
    showToast('Could not delete link', 'error');
  }
}

async function loadLinks() {
  linksList.innerHTML = `<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>`;
  clearAllBtn.style.display = 'none';

  try {
    const res = await fetch('/links');
    const links = await res.json();
    linkCount.textContent = `${links.length} total`;
    clearAllBtn.style.display = links.length ? 'inline-block' : 'none';

    if (links.length === 0) {
      linksList.innerHTML = `<div class="empty-state">No links yet. Shorten your first URL above.</div>`;
      return;
    }

    linksList.innerHTML = links.map((link, index) => {
      const shortUrl = link.short_url || `${window.location.origin}/${link.short_code}`;
      return `
        <div class="link-card" data-code="${escapeHtml(link.short_code)}" style="animation-delay:${Math.min(index * 0.05, 0.4)}s">
          <div class="link-card-top">
            <a class="link-short" href="${escapeHtml(shortUrl)}" target="_blank" rel="noopener" data-stop>${escapeHtml(shortUrl)}</a>
            <div class="link-actions">
              <button class="btn-copy" data-url="${escapeHtml(shortUrl)}">Copy</button>
              <button class="btn-delete" data-code="${escapeHtml(link.short_code)}">Delete</button>
            </div>
          </div>
          <div class="link-original">→ ${escapeHtml(link.original_url)}</div>
          <div class="link-meta">
            <span class="click-badge">${link.click_count} clicks</span>
            <span>created ${new Date(link.created_at).toLocaleDateString()}</span>
            <span class="analytics-link">Analytics →</span>
          </div>
        </div>
      `;
    }).join('');

    linksList.querySelectorAll('.btn-copy').forEach(btn => {
      attachCopy(btn, btn.dataset.url);
    });

    linksList.querySelectorAll('[data-stop]').forEach(el => {
      el.addEventListener('click', (e) => e.stopPropagation());
    });

    linksList.querySelectorAll('.link-card').forEach(card => {
      card.addEventListener('click', () => openAnalytics(card.dataset.code));
    });

    linksList.querySelectorAll('.btn-delete').forEach(btn => {
      const card = btn.closest('.link-card');
      attachTwoClickConfirm(
        btn,
        () => deleteLink(btn.dataset.code, card),
        'Delete',
        'Confirm?'
      );
    });
  } catch {
    linksList.innerHTML = `<div class="empty-state">Could not load links. Try refreshing.</div>`;
  }
}

const analyticsShort = document.getElementById('analytics-short');
const analyticsOriginal = document.getElementById('analytics-original');
const statTotal = document.getElementById('stat-total');
const statToday = document.getElementById('stat-today');
const statTopReferrer = document.getElementById('stat-top-referrer');
const chartContainer = document.getElementById('chart-container');
const referrersContainer = document.getElementById('referrers-container');
const analyticsQrBtn = document.getElementById('analytics-qr-btn');
const analyticsQr = document.getElementById('analytics-qr');
const liveFeed = document.getElementById('live-feed');

let currentAnalyticsCode = null;
let currentAnalyticsUrl = null;

document.getElementById('back-to-links').addEventListener('click', () => {
  setView('links');
  loadLinks();
});

analyticsQrBtn.addEventListener('click', () => {
  if (!currentAnalyticsCode) return;

  if (analyticsQr.style.display === 'none') {
    analyticsQr.style.display = 'flex';
    analyticsQr.innerHTML = `
      <img class="qr-svg" src="/links/${encodeURIComponent(currentAnalyticsCode)}/qr?t=${Date.now()}" alt="QR Code">
      <button id="qr-download-btn" class="btn-copy">Download SVG</button>
    `;
    analyticsQrBtn.textContent = 'Hide QR';

    document.getElementById('qr-download-btn').addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = `/links/${encodeURIComponent(currentAnalyticsCode)}/qr`;
      a.download = `shortly-${currentAnalyticsCode}.svg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    });
  } else {
    analyticsQr.style.display = 'none';
    analyticsQrBtn.textContent = 'Show QR';
  }
});

async function openAnalytics(code) {
  setView('analytics');
  currentAnalyticsCode = code;
  analyticsQr.style.display = 'none';
  analyticsQrBtn.textContent = 'Show QR';
  analyticsShort.textContent = 'Loading...';
  analyticsOriginal.textContent = '';
  statTotal.textContent = '—';
  statToday.textContent = '—';
  statTopReferrer.textContent = '—';
  chartContainer.innerHTML = `<div class="skeleton" style="width:100%;height:170px;"></div>`;
  referrersContainer.innerHTML = `<div class="skeleton" style="height:90px;"></div>`;
  liveFeed.innerHTML = '';

  try {
    const res = await fetch(`/links/${encodeURIComponent(code)}/analytics`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Not found');

    const { link, total_clicks, clicks_over_time, referrers } = data;
    const shortUrl = link.short_url || `${window.location.origin}/${link.short_code}`;
    currentAnalyticsUrl = shortUrl;

    analyticsShort.textContent = shortUrl;
    analyticsOriginal.textContent = `→ ${link.original_url}`;
    attachCopy(document.getElementById('analytics-copy'), shortUrl);

    const todayStr = new Date().toISOString().slice(0, 10);
    const todayRow = clicks_over_time.find(r => r.date === todayStr);
    statTotal.textContent = total_clicks;
    statToday.textContent = todayRow ? todayRow.count : 0;
    statTopReferrer.textContent = referrers.length ? referrers[0].referrer : 'none';

    renderChart(clicks_over_time);
    renderReferrers(referrers);

    if (liveSource) liveSource.close();
    liveSource = new EventSource(`/links/${encodeURIComponent(code)}/stream`);
    liveSource.onmessage = (event) => {
      try {
        const click = JSON.parse(event.data);
        const item = document.createElement('div');
        item.className = 'live-item';
        const time = new Date(click.clicked_at).toLocaleTimeString();
        item.textContent = `[${time}] click · referrer: ${click.referrer}`;
        liveFeed.prepend(item);
        while (liveFeed.children.length > 20) liveFeed.lastChild.remove();

        statTotal.textContent = Number(statTotal.textContent) + 1;
        statToday.textContent = Number(statToday.textContent) + 1;
      } catch {}
    };
  } catch {
    analyticsShort.textContent = 'Could not load analytics';
    analyticsOriginal.textContent = '';
    chartContainer.innerHTML = `<div class="empty-state">No data available</div>`;
    referrersContainer.innerHTML = '';
  }
}

function renderChart(rows) {
  const days = 14;
  const map = new Map(rows.map(r => [r.date, Number(r.count)]));
  const series = [];
  const now = new Date();

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    series.push({
      date: key,
      label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      count: map.get(key) || 0
    });
  }

  const max = Math.max(1, ...series.map(s => s.count));
  const W = 600, H = 190, padL = 8, padR = 8, padT = 16, padB = 28;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const barGap = 8;
  const barW = Math.max(8, (chartW - barGap * (days - 1)) / days);

  let bars = '';
  let labels = '';
  series.forEach((s, i) => {
    const x = padL + i * (barW + barGap);
    const barH = (s.count / max) * chartH;
    const y = padT + chartH - barH;
    const delay = (i * 0.03).toFixed(2);
    bars += `
      <rect class="chart-bar" style="animation-delay:${delay}s"
        x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(barH, 2).toFixed(1)}"
        rx="4" fill="url(#barGrad)" opacity="${s.count ? 0.95 : 0.18}">
        <title>${s.label}: ${s.count} click${s.count === 1 ? '' : 's'}</title>
      </rect>
    `;
    if (i % 2 === 0 || i === days - 1) {
      labels += `<text x="${(x + barW / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" fill="#6E6E7A" font-size="10" font-family="Inter, sans-serif">${s.label}</text>`;
    }
  });

  chartContainer.innerHTML = `
    <svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <defs>
        <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#A78BFA" />
          <stop offset="100%" stop-color="#7C5CFF" stop-opacity="0.45" />
        </linearGradient>
      </defs>
      <line x1="${padL}" y1="${padT + chartH}" x2="${W - padR}" y2="${padT + chartH}" stroke="rgba(255,255,255,0.08)" stroke-width="1" />
      ${bars}
      ${labels}
    </svg>
  `;
}

function renderReferrers(referrers) {
  if (!referrers.length) {
    referrersContainer.innerHTML = `<div class="empty-state">No referrer data yet. Share your link and check back.</div>`;
    return;
  }
  const max = Math.max(1, ...referrers.map(r => Number(r.count)));
  referrersContainer.innerHTML = referrers.map(r => {
    const pct = Math.round((Number(r.count) / max) * 100);
    return `
      <div class="referrer-row">
        <div class="referrer-top">
          <span class="referrer-name">${escapeHtml(r.referrer)}</span>
          <span class="referrer-count">${r.count} clicks</span>
        </div>
        <div class="referrer-bar-bg">
          <div class="referrer-bar-fill" style="width:${pct}%"></div>
        </div>
      </div>
    `;
  }).join('');
}