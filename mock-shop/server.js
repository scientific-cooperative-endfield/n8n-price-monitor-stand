const http = require('node:http');
const { URL } = require('node:url');

const PORT = Number(process.env.PORT || 3000);
const AUTO_MUTATE_SEC = Number(process.env.AUTO_MUTATE_SEC || 0);
const INITIAL_UPDATED_AT = '2026-01-15T10:00:00.000Z';

const INITIAL_CATALOG = [
  {
    sku: 'dtz-5244',
    name: 'Трактор ДТЗ 5244НРХ',
    price: 385000,
    in_stock: true,
    updated_at: INITIAL_UPDATED_AT,
  },
  {
    sku: 'dtz-404',
    name: 'Трактор ДТЗ 404',
    price: 245000,
    in_stock: true,
    updated_at: INITIAL_UPDATED_AT,
  },
  {
    sku: 'filter-oil-01',
    name: 'Фільтр масляний ДТЗ-01',
    price: 450,
    in_stock: true,
    updated_at: INITIAL_UPDATED_AT,
  },
  {
    sku: 'hydraulics-pump-7',
    name: 'Насос гідравлічний НШ-32',
    price: 3850,
    in_stock: true,
    updated_at: INITIAL_UPDATED_AT,
  },
  {
    sku: 'plow-3x35',
    name: 'Плуг навісний 3х35',
    price: 28900,
    in_stock: true,
    updated_at: INITIAL_UPDATED_AT,
  },
  {
    sku: 'battery-190ah',
    name: 'Акумулятор 190Ah 12V',
    price: 8400,
    in_stock: true,
    updated_at: INITIAL_UPDATED_AT,
  },
];

const PRODUCT_DETAILS = {
  'dtz-5244': {
    category: 'Трактори',
    icon: 'tractor',
    summary: 'Повнопривідний універсальний трактор 24 к.с. з реверсивною КПП та гідропідсилювачем керма.',
    specs: [
      ['Потужність', '24 к.с. (17,6 кВт)'],
      ['Привід', '4×4 повний'],
      ['КПП', '(4+4)×2 реверс'],
      ['Гарантія', '36 місяців'],
    ],
  },
  'dtz-404': {
    category: 'Трактори',
    icon: 'tractor',
    summary: 'Компактний дизельний трактор 40 к.с. для фермерських та комунальних робіт.',
    specs: [
      ['Потужність', '40 к.с. (29,4 кВт)'],
      ['Привід', '4×4 повний'],
      ['Двигун', '4-циліндровий дизель'],
      ['Гарантія', '36 місяців'],
    ],
  },
  'filter-oil-01': {
    category: 'Витратні матеріали',
    icon: 'filter',
    summary: 'Оригінальний накрутний масляний фільтр тонкого очищення для дизельних двигунів ДТЗ.',
    specs: [
      ['Тип', 'Накрутний (Spin-on)'],
      ['Різьба', 'M20×1.5'],
      ['Ресурс', '250 мотогодин'],
      ['Сумісність', 'ДТЗ 5244 / 404'],
    ],
  },
  'hydraulics-pump-7': {
    category: 'Гідравліка',
    icon: 'pump',
    summary: 'Шестеренний гідравлічний насос правого обертання з робочим обʼємом 32 см³.',
    specs: [
      ['Робочий обʼєм', '32 см³'],
      ['Номінальний тиск', '16 МПа'],
      ['Обертання', 'Праве'],
      ['Корпус', 'Алюмінієвий сплав'],
    ],
  },
  'plow-3x35': {
    category: 'Навісне обладнання',
    icon: 'plow',
    summary: 'Трьохкорпусний навісний плуг із посиленою рамою для оранки ґрунтів середньої щільності.',
    specs: [
      ['Кількість корпусів', '3 шт.'],
      ['Ширина захвату', '105 см (3×35)'],
      ['Глибина оранки', 'до 27 см'],
      ['Вага', '290 кг'],
    ],
  },
  'battery-190ah': {
    category: 'Електрика',
    icon: 'battery',
    summary: 'Стартерна свинцево-кислотна батарея підвищеної пускової потужності для важкої техніки.',
    specs: [
      ['Ємність', '190 Ah'],
      ['Напруга', '12 V'],
      ['Пусковий струм', '1250 A (EN)'],
      ['Полярність', 'Пряма (+ зліва)'],
    ],
  },
};

let catalog = cloneCatalog(INITIAL_CATALOG);

function cloneCatalog(items) {
  return items.map((item) => ({ ...item }));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatGrouped(num, sep = ' ') {
  return String(num).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

function formatDateShort(iso) {
  return iso.replace('T', ' ').slice(0, 19) + ' UTC';
}

function renderIconSvg(type, size = 48) {
  const icons = {
    tractor: `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="20" cy="44" r="12"/><circle cx="20" cy="44" r="4"/><circle cx="48" cy="48" r="8"/><circle cx="48" cy="48" r="2.5"/><path d="M14 33V18h18l4 12h16v10"/><path d="M32 30h-18"/><path d="M46 30v-8h4"/></svg>`,
    filter: `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="18" y="16" width="28" height="38" rx="4"/><path d="M22 16v-5h20v5"/><path d="M18 26h28M18 36h28M26 26v10M38 26v10"/></svg>`,
    pump: `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="32" cy="32" r="15"/><circle cx="32" cy="32" r="6"/><path d="M32 10v7M32 47v7M10 32h7M47 32h7M16.5 16.5l5 5M42.5 42.5l5 5M47.5 16.5l-5 5M21.5 42.5l-5 5"/></svg>`,
    plow: `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 22h44"/><path d="M20 22v16l-8 8h14"/><path d="M34 22v16l-8 8h14"/><path d="M48 22v16l-8 8h14"/><path d="M16 14l6 8M28 14l-6 8"/></svg>`,
    battery: `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="10" y="20" width="44" height="30" rx="4"/><path d="M18 20v-5h8v5M38 20v-5h8v5"/><path d="M20 35h8M24 31v8M38 35h8"/></svg>`,
  };
  return icons[type] || icons.pump;
}

function formatDirtyPrice(product) {
  if (!product.in_stock) {
    return 'Немає в наявності';
  }
  const cents = Math.random() < 0.5 ? ',50' : ',00';
  const variants = [
    `від ${formatGrouped(product.price, ' ')}${cents} грн.`,
    `${formatGrouped(product.price, '\u00A0')} UAH`,
    `Ціна: ${product.price}₴`,
    `  ${formatGrouped(product.price, ' ')}   грн  `,
  ];
  return variants[Math.floor(Math.random() * variants.length)];
}

function formatDirtyStock(inStock) {
  if (inStock) {
    const variants = ['Є в наявності!', 'На складі (готов до відправки)', 'В наявності ✓'];
    return variants[Math.floor(Math.random() * variants.length)];
  }
  const variants = ['Немає в наявності', 'Очікується поставка', 'Тимчасово відсутній'];
  return variants[Math.floor(Math.random() * variants.length)];
}

function mutateCatalog() {
  const count = Math.random() < 0.5 ? 2 : 3;
  const indices = catalog.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const selected = indices.slice(0, count);
  const now = new Date().toISOString();
  const changes = [];

  for (const idx of selected) {
    const item = catalog[idx];
    const before = { ...item };

    const pct = 0.05 + Math.random() * 0.15; // 5%..20%
    const sign = Math.random() < 0.5 ? -1 : 1;
    let nextPrice = Math.max(1, Math.round(item.price * (1 + sign * pct)));
    if (nextPrice === item.price) {
      nextPrice = item.price + sign;
    }

    const toggleStock = Math.random() < 0.35;
    item.price = nextPrice;
    if (toggleStock) {
      item.in_stock = !item.in_stock;
    }
    item.updated_at = now;

    changes.push({
      sku: item.sku,
      before,
      after: { ...item },
    });
  }

  return {
    mutated_at: now,
    count: changes.length,
    changes,
  };
}

const SHARED_STYLES = `
  :root {
    --bg: #f6f7f9;
    --surface: #ffffff;
    --border: #e5e7eb;
    --border-strong: #d1d5db;
    --text: #111827;
    --muted: #6b7280;
    --accent: #111827;
    --accent-hover: #1f2937;
    --ok-bg: #ecfdf5;
    --ok-text: #065f46;
    --ok-border: #a7f3d0;
    --out-bg: #fef2f2;
    --out-text: #991b1b;
    --out-border: #fecaca;
    --warn-bg: #fffbeb;
    --warn-text: #92400e;
    --warn-border: #fde68a;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.5;
  }
  a { color: inherit; text-decoration: none; }
  .topbar {
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    position: sticky;
    top: 0;
    z-index: 10;
  }
  .topbar-inner {
    max-width: 1080px;
    margin: 0 auto;
    padding: 0.85rem 1.25rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    font-weight: 700;
    font-size: 1.05rem;
    letter-spacing: -0.01em;
  }
  .brand-mark {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    background: var(--accent);
    color: #fff;
    display: grid;
    place-items: center;
  }
  .brand-sub {
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--muted);
    margin-left: 0.25rem;
    padding: 0.15rem 0.45rem;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 999px;
  }
  .nav-links {
    display: flex;
    align-items: center;
    gap: 1rem;
    font-size: 0.9rem;
    color: var(--muted);
  }
  .nav-links a:hover { color: var(--text); }
  .container {
    max-width: 1080px;
    margin: 0 auto;
    padding: 1.75rem 1.25rem 3rem;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.55rem 1rem;
    font-size: 0.9rem;
    font-weight: 500;
    border-radius: 8px;
    border: 1px solid var(--accent);
    background: var(--accent);
    color: #fff;
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease;
  }
  .btn:hover { background: var(--accent-hover); }
  .btn.secondary {
    background: var(--surface);
    color: var(--text);
    border-color: var(--border-strong);
  }
  .btn.secondary:hover { background: #f3f4f6; }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.78rem;
    font-weight: 600;
    padding: 0.2rem 0.6rem;
    border-radius: 999px;
    border: 1px solid transparent;
  }
  .badge.ok { background: var(--ok-bg); color: var(--ok-text); border-color: var(--ok-border); }
  .badge.out { background: var(--out-bg); color: var(--out-text); border-color: var(--out-border); }
  .badge.cat { background: var(--bg); color: var(--muted); border-color: var(--border); font-weight: 500; }
  .footer {
    max-width: 1080px;
    margin: 0 auto;
    padding: 1.25rem;
    border-top: 1px solid var(--border);
    color: var(--muted);
    font-size: 0.82rem;
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
`;

function renderHeader() {
  return `
  <header class="topbar">
    <div class="topbar-inner">
      <a href="/" class="brand">
        <span class="brand-mark">${renderIconSvg('tractor', 18)}</span>
        <span>АгроТех <span class="brand-sub">mock-shop</span></span>
      </a>
      <nav class="nav-links">
        <a href="/">Каталог</a>
        <a href="/api/state" target="_blank">JSON API</a>
        <a href="/health" target="_blank">Health</a>
      </nav>
    </div>
  </header>`;
}

function renderIndexPage() {
  const inStockCount = catalog.filter((p) => p.in_stock).length;

  const cards = catalog
    .map((p) => {
      const details = PRODUCT_DETAILS[p.sku] || {
        category: 'Запчастини',
        icon: 'pump',
        summary: '',
      };
      const skuEnc = encodeURIComponent(p.sku);
      return `
      <article class="product-card" data-sku="${escapeHtml(p.sku)}">
        <a href="/product/${skuEnc}" class="card-visual">
          <div class="visual-icon">${renderIconSvg(details.icon, 52)}</div>
          <span class="badge cat">${escapeHtml(details.category)}</span>
        </a>
        <div class="card-body">
          <div class="card-meta">
            <code>${escapeHtml(p.sku)}</code>
            <span class="badge ${p.in_stock ? 'ok' : 'out'}">
              ${p.in_stock ? '● В наявності' : '● Немає'}
            </span>
          </div>
          <h2 class="card-title">
            <a href="/product/${skuEnc}">${escapeHtml(p.name)}</a>
          </h2>
          <p class="card-summary">${escapeHtml(details.summary)}</p>
          <div class="card-footer">
            <div>
              <div class="card-amount">${formatGrouped(p.price)} грн</div>
              <div class="card-updated">Оновлено: ${escapeHtml(formatDateShort(p.updated_at))}</div>
            </div>
            <a class="btn secondary" href="/product/${skuEnc}">Картка →</a>
          </div>
          <div class="chaos-row">
            <span class="chaos-label">Тест:</span>
            <a href="/product/${skuEnc}?mode=dirty">dirty</a>
            <a href="/product/${skuEnc}?mode=broken_css">broken_css</a>
            <a href="/product/${skuEnc}?mode=error">error</a>
            <a href="/product/${skuEnc}?mode=chaos">chaos</a>
          </div>
        </div>
      </article>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="uk">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>АгроТех — Каталог техніки та запчастин</title>
  <style>
    ${SHARED_STYLES}
    .hero {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 1.4rem 1.5rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 1.25rem;
      margin-bottom: 1.5rem;
    }
    .hero h1 {
      margin: 0 0 0.25rem;
      font-size: 1.5rem;
      letter-spacing: -0.02em;
    }
    .hero p {
      margin: 0;
      color: var(--muted);
      font-size: 0.92rem;
    }
    .hero-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.65rem;
    }
    .stats-strip {
      display: flex;
      gap: 1.5rem;
      margin-top: 0.75rem;
      font-size: 0.85rem;
      color: var(--muted);
    }
    .stats-strip strong { color: var(--text); }
    .diff-panel {
      display: none;
      background: var(--warn-bg);
      border: 1px solid var(--warn-border);
      color: var(--warn-text);
      border-radius: 10px;
      padding: 0.9rem 1.1rem;
      margin-bottom: 1.5rem;
      font-size: 0.88rem;
    }
    .diff-panel.visible { display: block; }
    .diff-panel-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 600;
      margin-bottom: 0.5rem;
    }
    .diff-list {
      margin: 0;
      padding-left: 1.1rem;
    }
    .diff-list li { margin: 0.25rem 0; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
      gap: 1.15rem;
    }
    .product-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .product-card:hover {
      border-color: var(--border-strong);
      box-shadow: 0 6px 18px rgba(17, 24, 39, 0.05);
    }
    .card-visual {
      background: linear-gradient(180deg, #f9fafb 0%, #f3f4f6 100%);
      border-bottom: 1px solid var(--border);
      padding: 1.25rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .visual-icon {
      color: #374151;
      display: flex;
      align-items: center;
    }
    .card-body {
      padding: 1.1rem 1.2rem 1rem;
      display: flex;
      flex-direction: column;
      flex: 1;
    }
    .card-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.5rem;
    }
    .card-meta code {
      font-size: 0.78rem;
      color: var(--muted);
      background: var(--bg);
      padding: 0.15rem 0.45rem;
      border-radius: 5px;
    }
    .card-title {
      margin: 0 0 0.4rem;
      font-size: 1.05rem;
      line-height: 1.35;
    }
    .card-title a:hover { text-decoration: underline; }
    .card-summary {
      margin: 0 0 1rem;
      font-size: 0.85rem;
      color: var(--muted);
      flex: 1;
    }
    .card-footer {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 0.75rem;
      padding-top: 0.75rem;
      border-top: 1px solid var(--border);
    }
    .card-amount {
      font-size: 1.25rem;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .card-updated {
      font-size: 0.74rem;
      color: var(--muted);
      margin-top: 0.15rem;
    }
    .chaos-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
      margin-top: 0.85rem;
      padding-top: 0.7rem;
      border-top: 1px dashed var(--border);
      font-size: 0.76rem;
    }
    .chaos-label { color: var(--muted); margin-right: 0.15rem; }
    .chaos-row a {
      padding: 0.12rem 0.45rem;
      border-radius: 5px;
      background: var(--bg);
      border: 1px solid var(--border);
      color: #374151;
    }
    .chaos-row a:hover {
      background: #e5e7eb;
      color: var(--text);
    }
  </style>
</head>
<body>
  ${renderHeader()}
  <main class="container">
    <section class="hero">
      <div>
        <h1>Каталог техніки та запчастин</h1>
        <p>Локальний тестовий магазин для пайплайна моніторингу цін у n8n</p>
        <div class="stats-strip">
          <span>Товарів: <strong>${catalog.length}</strong></span>
          <span>В наявності: <strong>${inStockCount}</strong></span>
          <span>Автомутація: <strong>${AUTO_MUTATE_SEC > 0 ? `${AUTO_MUTATE_SEC} с` : 'вимкнено'}</strong></span>
        </div>
      </div>
      <div class="hero-actions">
        <button id="mutate-btn" class="btn" type="button">Мутировать цены</button>
        <button id="reset-btn" class="btn secondary" type="button">Сбросить</button>
      </div>
    </section>

    <section id="diff-panel" class="diff-panel" aria-live="polite"></section>

    <section class="grid">${cards}</section>
  </main>
  <footer class="footer">
    <span>АгроТех Mock Shop · Порт 3000</span>
    <span>Внутрішній URL для n8n: <code>http://mock-shop:3000</code></span>
  </footer>
  <script>
    const diffPanel = document.getElementById('diff-panel');

    function showSavedDiff() {
      const raw = sessionStorage.getItem('last_mutation');
      if (!raw) return;
      sessionStorage.removeItem('last_mutation');
      try {
        const data = JSON.parse(raw);
        const items = data.changes.map((c) => {
          const delta = c.after.price - c.before.price;
          const sign = delta > 0 ? '+' : '';
          const stockNote = c.before.in_stock !== c.after.in_stock
            ? ' · наявність: ' + (c.after.in_stock ? 'зʼявився' : 'закінчився')
            : '';
          return '<li><code>' + c.sku + '</code>: ' + c.before.price + ' → <strong>' + c.after.price + ' грн</strong> (' + sign + delta + ' грн)' + stockNote + '</li>';
        }).join('');
        diffPanel.innerHTML = '<div class="diff-panel-header"><span>Останні зміни (' + data.count + ' поз.)</span><span>' + data.mutated_at + '</span></div><ul class="diff-list">' + items + '</ul>';
        diffPanel.classList.add('visible');
      } catch (_) {}
    }

    showSavedDiff();

    document.getElementById('mutate-btn').addEventListener('click', async () => {
      const res = await fetch('/mutate', { method: 'POST' });
      const data = await res.json();
      sessionStorage.setItem('last_mutation', JSON.stringify(data));
      location.reload();
    });

    document.getElementById('reset-btn').addEventListener('click', async () => {
      await fetch('/reset', { method: 'POST' });
      sessionStorage.removeItem('last_mutation');
      location.reload();
    });
  </script>
</body>
</html>`;
}

function renderProductPage(product, mode) {
  const isDirty = mode === 'dirty';
  const isBrokenCss = mode === 'broken_css';

  const priceClass = isBrokenCss ? 'cost-v2-val' : 'price';
  const stockClass = isBrokenCss ? 'avail-box' : 'stock-status';

  const priceText = isDirty
    ? formatDirtyPrice(product)
    : `${product.price} грн`;

  const stockText = isDirty
    ? formatDirtyStock(product.in_stock)
    : product.in_stock
      ? 'В наявності'
      : 'Немає в наявності';

  const details = PRODUCT_DETAILS[product.sku] || {
    category: 'Запчастини',
    icon: 'pump',
    summary: 'Оригінальна позиція з каталогу АгроТех.',
    specs: [],
  };

  const specsRows = details.specs
    .map(
      ([label, val]) => `
      <tr>
        <th>${escapeHtml(label)}</th>
        <td>${escapeHtml(val)}</td>
      </tr>`
    )
    .join('');

  const skuEnc = encodeURIComponent(product.sku);
  const modes = ['default', 'dirty', 'broken_css', 'error', 'chaos'];
  const modeLinks = modes
    .map((m) => {
      const href = m === 'default' ? `/product/${skuEnc}` : `/product/${skuEnc}?mode=${m}`;
      const active = mode === m ? 'active' : '';
      return `<a class="mode-pill ${active}" href="${href}">${m}</a>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="uk">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(product.name)} — АгроТех</title>
  <style>
    ${SHARED_STYLES}
    .breadcrumbs {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      font-size: 0.85rem;
      color: var(--muted);
      margin-bottom: 1.25rem;
    }
    .breadcrumbs a:hover { color: var(--text); text-decoration: underline; }
    .product-layout {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
      display: grid;
      grid-template-columns: minmax(260px, 360px) 1fr;
    }
    @media (max-width: 760px) {
      .product-layout { grid-template-columns: 1fr; }
    }
    .product-media {
      background: linear-gradient(180deg, #f9fafb 0%, #f3f4f6 100%);
      border-right: 1px solid var(--border);
      padding: 2.5rem 2rem;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 1rem;
      color: #374151;
    }
    @media (max-width: 760px) {
      .product-media { border-right: none; border-bottom: 1px solid var(--border); }
    }
    .product-info {
      padding: 1.75rem 2rem;
    }
    .product-title {
      margin: 0.4rem 0 0.65rem;
      font-size: 1.65rem;
      line-height: 1.25;
      letter-spacing: -0.02em;
    }
    .meta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      align-items: center;
      font-size: 0.84rem;
      color: var(--muted);
      margin-bottom: 1.25rem;
    }
    .meta-row code {
      background: var(--bg);
      padding: 0.15rem 0.45rem;
      border-radius: 5px;
      color: var(--text);
    }
    .buy-box {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 1.15rem 1.25rem;
      margin-bottom: 1.35rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
    }
    .${priceClass} {
      display: block;
      font-size: 1.85rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text);
    }
    .${stockClass} {
      display: inline-block;
      margin-top: 0.35rem;
      font-size: 0.85rem;
      font-weight: 600;
      padding: 0.2rem 0.65rem;
      border-radius: 999px;
      background: ${product.in_stock ? 'var(--ok-bg)' : 'var(--out-bg)'};
      color: ${product.in_stock ? 'var(--ok-text)' : 'var(--out-text)'};
      border: 1px solid ${product.in_stock ? 'var(--ok-border)' : 'var(--out-border)'};
    }
    .summary {
      margin: 0 0 1.25rem;
      color: #374151;
      font-size: 0.95rem;
    }
    .specs-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.88rem;
    }
    .specs-table th, .specs-table td {
      padding: 0.55rem 0.2rem;
      border-bottom: 1px solid var(--border);
      text-align: left;
    }
    .specs-table th {
      color: var(--muted);
      font-weight: 500;
      width: 44%;
    }
    .specs-table tr:last-child th, .specs-table tr:last-child td { border-bottom: none; }
    .mode-bar {
      margin-top: 1.25rem;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 0.85rem 1.1rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.84rem;
      color: var(--muted);
    }
    .mode-pill {
      padding: 0.25rem 0.65rem;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: #374151;
    }
    .mode-pill:hover { background: #e5e7eb; }
    .mode-pill.active {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
  </style>
</head>
<body>
  ${renderHeader()}
  <main class="container">
    <nav class="breadcrumbs">
      <a href="/">Каталог</a>
      <span>/</span>
      <span>${escapeHtml(details.category)}</span>
      <span>/</span>
      <span>${escapeHtml(product.name)}</span>
    </nav>

    <article class="product-layout" data-sku="${escapeHtml(product.sku)}" data-mode="${escapeHtml(mode)}">
      <div class="product-media">
        ${renderIconSvg(details.icon, 96)}
        <span class="badge cat">${escapeHtml(details.category)}</span>
      </div>

      <div class="product-info">
        <h1 class="product-title">${escapeHtml(product.name)}</h1>
        <div class="meta-row">
          <span>Артикул: <code>${escapeHtml(product.sku)}</code></span>
          <span>Оновлено: ${escapeHtml(formatDateShort(product.updated_at))}</span>
        </div>

        <div class="buy-box">
          <div>
            <span class="${priceClass}">${escapeHtml(priceText)}</span>
            <div class="${stockClass}">${escapeHtml(stockText)}</div>
          </div>
          <button class="btn" type="button" disabled style="opacity:0.75; cursor:default;">
            ${product.in_stock ? 'Оформити замовлення' : 'Повідомити про появу'}
          </button>
        </div>

        <p class="summary">${escapeHtml(details.summary)}</p>

        ${specsRows ? `<table class="specs-table"><tbody>${specsRows}</tbody></table>` : ''}
      </div>
    </article>

    <div class="mode-bar">
      <span>Режим рендеру:</span>
      ${modeLinks}
    </div>
  </main>
  <footer class="footer">
    <span>АгроТех Mock Shop · Офіційна гарантія · Доставка по Україні</span>
    <span>Режим сторінки: <code>${escapeHtml(mode)}</code></span>
  </footer>
</body>
</html>`;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendHtml(res, statusCode, html) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
  });
  res.end(html);
}

function resolveMode(rawMode) {
  const allowed = ['default', 'dirty', 'broken_css', 'error', 'chaos'];
  const mode = allowed.includes(rawMode) ? rawMode : 'default';
  if (mode === 'chaos') {
    const pool = ['default', 'dirty', 'broken_css', 'error'];
    return pool[Math.floor(Math.random() * pool.length)];
  }
  return mode;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const { pathname, searchParams } = url;

  if (req.method === 'GET' && pathname === '/health') {
    return sendJson(res, 200, { status: 'ok', items: catalog.length });
  }

  if (req.method === 'GET' && pathname === '/') {
    return sendHtml(res, 200, renderIndexPage());
  }

  if (req.method === 'GET' && pathname === '/api/state') {
    return sendJson(res, 200, catalog);
  }

  if (req.method === 'POST' && pathname === '/mutate') {
    const result = mutateCatalog();
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/reset') {
    catalog = cloneCatalog(INITIAL_CATALOG);
    return sendJson(res, 200, {
      status: 'reset',
      items: catalog,
    });
  }

  if (req.method === 'GET' && pathname.startsWith('/product/')) {
    const sku = decodeURIComponent(pathname.slice('/product/'.length));
    const product = catalog.find((p) => p.sku === sku);
    if (!product) {
      return sendHtml(res, 404, '<h1>404 — Product not found</h1>');
    }

    const mode = resolveMode(searchParams.get('mode') || 'default');

    if (mode === 'error') {
      if (Math.random() < 0.5) {
        const status = Math.random() < 0.7 ? 503 : 403;
        const msg = status === 503 ? '503 Service Unavailable' : '403 Forbidden';
        return sendHtml(res, status, `<h1>${msg}</h1><p>Simulated upstream error.</p>`);
      }
      setTimeout(() => {
        sendHtml(res, 200, renderProductPage(product, 'default'));
      }, 1500);
      return;
    }

    return sendHtml(res, 200, renderProductPage(product, mode));
  }

  sendJson(res, 404, { error: 'Not Found' });
});

if (AUTO_MUTATE_SEC > 0) {
  setInterval(() => {
    const res = mutateCatalog();
    console.log(`[auto-mutate] ${res.mutated_at}: changed ${res.count} items`);
  }, AUTO_MUTATE_SEC * 1000);
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`mock-shop listening on http://0.0.0.0:${PORT} (AUTO_MUTATE_SEC=${AUTO_MUTATE_SEC})`);
});
