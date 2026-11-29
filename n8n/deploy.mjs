import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadEnv() {
  const envPath = path.join(ROOT, '.env');
  const raw = fs.readFileSync(envPath, 'utf8');
  const env = {};
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const idx = trimmed.indexOf('=');
    env[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  return env;
}

const env = loadEnv();
const N8N_URL = env.N8N_API_URL || 'http://localhost:5678';
const N8N_KEY = env.N8N_API_KEY;

if (!N8N_KEY) {
  console.error('N8N_API_KEY is missing in .env');
  process.exit(1);
}

// ---------- SHARED CODE HELPERS (embedded in n8n Code nodes) ----------

const STATE_HELPER = `
const fs = require('fs');
const STATE_PATH = '/home/node/.n8n/price_monitor_state.json';

const DEFAULT_PRODUCTS = [
  { sku: 'dtz-5244', name: 'Трактор ДТЗ 5244НРХ', price: 385000, in_stock: true, updated_at: '2026-01-15T10:00:00.000Z' },
  { sku: 'dtz-404', name: 'Трактор ДТЗ 404', price: 245000, in_stock: true, updated_at: '2026-01-15T10:00:00.000Z' },
  { sku: 'filter-oil-01', name: 'Фільтр масляний ДТЗ-01', price: 450, in_stock: true, updated_at: '2026-01-15T10:00:00.000Z' },
  { sku: 'hydraulics-pump-7', name: 'Насос гідравлічний НШ-32', price: 3850, in_stock: true, updated_at: '2026-01-15T10:00:00.000Z' },
  { sku: 'plow-3x35', name: 'Плуг навісний 3х35', price: 28900, in_stock: true, updated_at: '2026-01-15T10:00:00.000Z' },
  { sku: 'battery-190ah', name: 'Акумулятор 190Ah 12V', price: 8400, in_stock: true, updated_at: '2026-01-15T10:00:00.000Z' },
];

function createInitialState(seedList) {
  const products = {};
  for (const item of seedList || DEFAULT_PRODUCTS) {
    products[item.sku] = {
      sku: item.sku,
      name: item.name,
      url: 'http://mock-shop:3000/product/' + encodeURIComponent(item.sku),
      css_selector: '.price',
      enabled: true,
      last_price: item.price,
      in_stock: item.in_stock,
      updated_at: item.updated_at || new Date().toISOString(),
      consecutive_errors: 0,
      last_error: null,
      last_parse_method: 'seed',
    };
  }
  return {
    tg_offset: 0,
    settings: {
      price_rule: 'any',
      track_stock: true,
      notify_errors: true,
      mode: 'default',
    },
    products,
  };
}

async function loadState(helpers) {
  if (fs.existsSync(STATE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
      if (parsed && parsed.products && parsed.settings) {
        return parsed;
      }
    } catch (_) {}
  }
  let seed = DEFAULT_PRODUCTS;
  try {
    if (helpers && helpers.httpRequest) {
      const data = await helpers.httpRequest({
        method: 'GET',
        url: 'http://mock-shop:3000/api/state',
        json: true,
        timeout: 3000,
      });
      if (Array.isArray(data) && data.length > 0) seed = data;
    }
  } catch (_) {}
  const state = createInitialState(seed);
  saveState(state);
  return state;
}

function saveState(state) {
  const tmp = STATE_PATH + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, STATE_PATH);
}
`;

// ---------- WORKFLOW 1: PRICE MONITOR ----------

const loadProductsCode = `
${STATE_HELPER}

const state = await loadState(this.helpers);
const triggerData = $input.first()?.json || {};
const body = triggerData.body || triggerData || {};
const isManual = Boolean(body.manual || triggerData.manual);
const mode = body.mode || state.settings.mode || 'default';

const enabledProducts = Object.values(state.products).filter((p) => p.enabled);

if (enabledProducts.length === 0) {
  if (isManual) {
    return [{
      json: {
        skip_fetch: true,
        manual: true,
        mode,
        sku: '__none__',
        fetch_url: 'http://mock-shop:3000/health',
      },
    }];
  }
  return [];
}

return enabledProducts.map((p) => ({
  json: {
    skip_fetch: false,
    manual: isManual,
    mode,
    sku: p.sku,
    name: p.name,
    base_url: p.url,
    fetch_url: mode && mode !== 'default' ? p.url + '?mode=' + encodeURIComponent(mode) : p.url,
    prev_price: p.last_price,
    prev_in_stock: p.in_stock,
    consecutive_errors: p.consecutive_errors || 0,
  },
}));
`;

const parseHtmlCode = `
const reqItems = $('Load Enabled Products').all();
const resItems = $input.all();

function decodeEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function stripTags(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<style[\\s\\S]*?<\\/style>/gi, ' ')
      .replace(/<script[\\s\\S]*?<\\/script>/gi, ' ')
      .replace(/<svg[\\s\\S]*?<\\/svg>/gi, ' ')
      .replace(/<header[\\s\\S]*?<\\/header>/gi, ' ')
      .replace(/<footer[\\s\\S]*?<\\/footer>/gi, ' ')
      .replace(/<nav[\\s\\S]*?<\\/nav>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\\s+/g, ' ')
      .trim()
  );
}

function parsePriceValue(text) {
  const clean = decodeEntities(text).trim();
  if (/немає|відсутн|очікується|out of stock/i.test(clean)) {
    return { price: null, outOfStockHint: true };
  }
  const normalized = clean.replace(/[\\u00A0\\s]+/g, '');
  const match = normalized.match(/(\\d+(?:[.,]\\d{1,2})?)/);
  if (!match) return { price: null, outOfStockHint: false };
  const num = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return { price: null, outOfStockHint: false };
  return { price: Math.floor(num), outOfStockHint: false };
}

function parseStockValue(text, fallback) {
  const clean = decodeEntities(text).trim();
  if (!clean) return fallback;
  if (/немає|відсутн|очікується|не в наявності|out of stock/i.test(clean)) return false;
  if (/наявност|на складі|готов|✓|in stock/i.test(clean)) return true;
  return fallback;
}

const out = [];

for (let i = 0; i < resItems.length; i++) {
  const req = reqItems[i]?.json || {};
  const res = resItems[i]?.json || {};

  if (req.skip_fetch) {
    out.push({ json: { ...req, ok: true, needs_llm: false, skipped: true } });
    continue;
  }

  const statusCode = Number(res.statusCode || (res.error ? 0 : 200));
  const body = typeof res.body === 'string' ? res.body : (typeof res.data === 'string' ? res.data : '');

  if (res.error || statusCode !== 200 || !body) {
    const errText = res.error?.message || ('HTTP ' + (statusCode || 'NETWORK_ERROR'));
    out.push({
      json: {
        ...req,
        ok: false,
        needs_llm: false,
        http_status: statusCode,
        error_message: errText,
        parse_method: 'error',
      },
    });
    continue;
  }

  const priceMatch = body.match(/<[^>]*class=["'][^"']*\\bprice\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/[^>]+>/i);
  const stockMatch = body.match(/<[^>]*class=["'][^"']*\\bstock-status\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/[^>]+>/i);

  if (priceMatch) {
    const rawPrice = stripTags(priceMatch[1]);
    const rawStock = stockMatch ? stripTags(stockMatch[1]) : '';
    const parsedPrice = parsePriceValue(rawPrice);
    const inStock = parsedPrice.outOfStockHint
      ? false
      : parseStockValue(rawStock, req.prev_in_stock);

    if (parsedPrice.price !== null || parsedPrice.outOfStockHint) {
      out.push({
        json: {
          ...req,
          ok: true,
          needs_llm: false,
          css_broken: false,
          http_status: 200,
          parsed_price: parsedPrice.price,
          parsed_in_stock: inStock,
          parse_method: 'css',
          raw_price: rawPrice,
        },
      });
      continue;
    }
  }

  // CSS selector missing (broken_css) or unparseable -> trigger LLM fallback
  const articleMatch = body.match(/<article[\\s\\S]*?<\\/article>/i);
  const snippet = stripTags(articleMatch ? articleMatch[0] : body).slice(0, 1200);

  out.push({
    json: {
      ...req,
      ok: true,
      needs_llm: true,
      css_broken: true,
      http_status: 200,
      page_snippet: snippet,
      llm_prompt:
        'Extract product price (integer UAH, or null if out of stock / not shown) and in_stock (boolean) from this Ukrainian e-commerce product text. ' +
        'Reply ONLY with valid JSON: {"price": 12345, "in_stock": true}. Text: ' + snippet,
    },
  });
}

return out;
`;

const parseLlmFallbackCode = `
const reqItems = $('Needs LLM Fallback?').all();
const llmItems = $input.all();

function heuristicExtract(snippet, prevStock) {
  const text = String(snippet || '');
  const outHint = /немає в наявності|тимчасово відсутній|очікується поставка/i.test(text);
  const inHint = /в наявності|на складі|є в наявності/i.test(text);
  const inStock = outHint ? false : (inHint ? true : prevStock);

  const m = text.match(/(\\d[\\d\\s\\u00A0]{0,12}(?:[.,]\\d{1,2})?)\\s*(?:грн|uah|₴)/i);
  let price = null;
  if (m) {
    const num = Number(m[1].replace(/[\\s\\u00A0]+/g, '').replace(',', '.'));
    if (Number.isFinite(num) && num > 0) price = Math.floor(num);
  }
  return { price, inStock };
}

const out = [];

for (let i = 0; i < llmItems.length; i++) {
  const req = reqItems[i]?.json || {};
  const res = llmItems[i]?.json || {};

  let price = null;
  let inStock = req.prev_in_stock;
  let method = 'llm';
  let llmOk = false;

  try {
    const content = res?.choices?.[0]?.message?.content || '';
    const jsonMatch = String(content).match(/\\{[\\s\\S]*?\\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed && (typeof parsed.price === 'number' || parsed.price === null)) {
        price = typeof parsed.price === 'number' && parsed.price > 0 ? Math.floor(parsed.price) : null;
        if (typeof parsed.in_stock === 'boolean') inStock = parsed.in_stock;
        llmOk = price !== null || inStock === false;
      }
    }
  } catch (_) {}

  if (!llmOk) {
    const h = heuristicExtract(req.page_snippet, req.prev_in_stock);
    price = h.price;
    inStock = h.inStock;
    method = 'heuristic';
  }

  if (price === null && inStock === true) {
    out.push({
      json: {
        ...req,
        ok: false,
        needs_llm: false,
        error_message: 'Не удалось извлечь цену (CSS сломан, LLM и эвристика не нашли цену)',
        parse_method: 'parse_failed',
      },
    });
  } else {
    out.push({
      json: {
        ...req,
        ok: true,
        needs_llm: false,
        css_broken: true,
        parsed_price: price,
        parsed_in_stock: inStock,
        parse_method: method,
      },
    });
  }
}

return out;
`;

const diffAndSaveCode = `
${STATE_HELPER}

const state = await loadState(this.helpers);
const items = $input.all().map((i) => i.json);
if (items.length === 0) return [];

const isManual = items.some((i) => i.manual);
const skippedAll = items.every((i) => i.skipped);
const mode = items[0]?.mode || state.settings.mode || 'default';
const now = new Date().toISOString();

if (skippedAll) {
  return [{
    json: {
      should_notify: true,
      chat_id: String($env.TELEGRAM_CHAT_ID || process.env.TELEGRAM_CHAT_ID || ''),
      text: 'ℹ️ Нет выбранных товаров для проверки. Включите нужные позиции в меню «📦 Выбор товаров».',
    },
  }];
}

function matchesPriceRule(rule, oldPrice, newPrice) {
  if (oldPrice === newPrice) return false;
  if (!oldPrice || oldPrice <= 0) return true;
  const pct = ((newPrice - oldPrice) / oldPrice) * 100;
  if (rule === 'drop_only') return newPrice < oldPrice;
  if (rule === 'gte_5') return Math.abs(pct) >= 5;
  if (rule === 'gte_10') return Math.abs(pct) >= 10;
  return true; // 'any'
}

function fmtPrice(n) {
  return String(n).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ' ') + ' грн';
}

const changeLines = [];
const alertLines = [];
const recoveryLines = [];
const summaryLines = [];

for (const item of items) {
  if (item.skipped) continue;
  const prod = state.products[item.sku];
  if (!prod) continue;

  if (!item.ok) {
    prod.consecutive_errors = (prod.consecutive_errors || 0) + 1;
    prod.last_error = item.error_message || 'Unknown error';
    prod.last_parse_method = item.parse_method || 'error';

    const shouldAlertErr =
      state.settings.notify_errors &&
      (isManual || prod.consecutive_errors === 1 || prod.consecutive_errors % 3 === 0);

    if (shouldAlertErr) {
      alertLines.push(
        '🚨 <b>' + prod.name + '</b> (<code>' + prod.sku + '</code>)\\n' +
        '   Ошибка: <code>' + prod.last_error + '</code> (подряд: ' + prod.consecutive_errors + ')\\n' +
        '   Последняя цена сохранена: <b>' + fmtPrice(prod.last_price) + '</b>'
      );
    }
    summaryLines.push('🔴 ' + prod.name + ' — ошибка (' + prod.last_error + ')');
    continue;
  }

  // Recovered from previous error
  if ((prod.consecutive_errors || 0) > 0) {
    recoveryLines.push('✅ <b>' + prod.name + '</b> — сайт снова доступен');
    prod.consecutive_errors = 0;
    prod.last_error = null;
  }

  const oldPrice = prod.last_price;
  const oldStock = prod.in_stock;
  const newPrice = item.parsed_price !== null && item.parsed_price !== undefined ? item.parsed_price : oldPrice;
  const newStock = typeof item.parsed_in_stock === 'boolean' ? item.parsed_in_stock : oldStock;

  const priceChanged = matchesPriceRule(state.settings.price_rule, oldPrice, newPrice);
  const stockChanged = state.settings.track_stock && oldStock !== newStock;

  prod.last_price = newPrice;
  prod.in_stock = newStock;
  prod.updated_at = now;
  prod.last_parse_method = item.parse_method || 'css';

  const methodTag =
    item.parse_method === 'llm'
      ? ' 🤖 <i>(вёрстка сломана → LLM)</i>'
      : item.parse_method === 'heuristic'
        ? ' 🧩 <i>(вёрстка сломана → резервный парсер)</i>'
        : '';

  if (priceChanged || stockChanged) {
    const parts = [];
    if (oldPrice !== newPrice) {
      const diff = newPrice - oldPrice;
      const pct = oldPrice > 0 ? ((diff / oldPrice) * 100).toFixed(1) : '0.0';
      const arrow = diff < 0 ? '📉' : '📈';
      const sign = diff > 0 ? '+' : '';
      parts.push(
        arrow + ' Цена: <s>' + fmtPrice(oldPrice) + '</s> → <b>' + fmtPrice(newPrice) + '</b> (' + sign + pct + '%)'
      );
    }
    if (oldStock !== newStock) {
      parts.push(
        newStock ? '🟢 Наличие: <b>снова в наличии</b>' : '🔴 Наличие: <b>нет в наличии</b>'
      );
    }
    changeLines.push(
      '• <b>' + prod.name + '</b> (<code>' + prod.sku + '</code>)' + methodTag + '\\n   ' + parts.join('\\n   ')
    );
  } else if (item.css_broken && state.settings.notify_errors && isManual) {
    alertLines.push(
      '⚠️ <b>' + prod.name + '</b> — CSS-селектор <code>.price</code> не найден, цена считана через ' +
      (item.parse_method === 'llm' ? 'LLM (OpenRouter)' : 'резервный парсер') + ': <b>' + fmtPrice(newPrice) + '</b>'
    );
  }

  const stockEmoji = newStock ? '🟢' : '🔴';
  summaryLines.push(stockEmoji + ' ' + prod.name + ': <b>' + fmtPrice(newPrice) + '</b>' + methodTag);
}

saveState(state);

const sections = [];
if (changeLines.length > 0) {
  sections.push('🔔 <b>Изменения цен / наличия</b>\\n\\n' + changeLines.join('\\n\\n'));
}
if (alertLines.length > 0) {
  sections.push('⚠️ <b>Проблемы на сайте</b>\\n\\n' + alertLines.join('\\n\\n'));
}
if (recoveryLines.length > 0) {
  sections.push(recoveryLines.join('\\n'));
}

if (sections.length === 0 && isManual) {
  sections.push(
    '✅ <b>Проверка завершена</b> (режим: <code>' + mode + '</code>)\\nИзменений по текущим правилам нет.\\n\\n' +
    summaryLines.join('\\n')
  );
}

if (sections.length === 0) {
  return [{ json: { should_notify: false } }];
}

return [{
  json: {
    should_notify: true,
    chat_id: String($env.TELEGRAM_CHAT_ID || process.env.TELEGRAM_CHAT_ID || ''),
    text: sections.join('\\n\\n──────────\\n\\n'),
  },
}];
`;

const priceMonitorWorkflow = {
  name: 'Price Monitor (Auto & Manual)',
  nodes: [
    {
      id: 'pm-schedule',
      name: 'Every 1 Minute',
      type: 'n8n-nodes-base.scheduleTrigger',
      typeVersion: 1.2,
      position: [0, 0],
      parameters: {
        rule: {
          interval: [{ field: 'minutes', minutesInterval: 1 }],
        },
      },
    },
    {
      id: 'pm-webhook',
      name: 'Manual Check Webhook',
      type: 'n8n-nodes-base.webhook',
      typeVersion: 2,
      position: [0, 180],
      webhookId: 'price-monitor-run',
      parameters: {
        path: 'price-monitor-run',
        httpMethod: 'POST',
        responseMode: 'onReceived',
        options: {},
      },
    },
    {
      id: 'pm-manual',
      name: 'Manual Trigger',
      type: 'n8n-nodes-base.manualTrigger',
      typeVersion: 1,
      position: [0, 360],
      parameters: {},
    },
    {
      id: 'pm-load',
      name: 'Load Enabled Products',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [260, 180],
      parameters: {
        mode: 'runOnceForAllItems',
        jsCode: loadProductsCode,
      },
    },
    {
      id: 'pm-fetch',
      name: 'Fetch Product Page',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.2,
      position: [500, 180],
      retryOnFail: true,
      maxTries: 2,
      waitBetweenTries: 800,
      onError: 'continueRegularOutput',
      parameters: {
        method: 'GET',
        url: '={{ $json.fetch_url }}',
        options: {
          timeout: 6000,
          response: {
            response: {
              fullResponse: true,
              neverError: true,
              responseFormat: 'text',
            },
          },
        },
      },
    },
    {
      id: 'pm-parse',
      name: 'Parse HTML (CSS + Dirty)',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [740, 180],
      parameters: {
        mode: 'runOnceForAllItems',
        jsCode: parseHtmlCode,
      },
    },
    {
      id: 'pm-if-llm',
      name: 'Needs LLM Fallback?',
      type: 'n8n-nodes-base.if',
      typeVersion: 2.2,
      position: [980, 180],
      parameters: {
        conditions: {
          options: {
            caseSensitive: true,
            leftValue: '',
            typeValidation: 'strict',
            version: 2,
          },
          conditions: [
            {
              id: 'cond-llm',
              leftValue: '={{ $json.needs_llm }}',
              rightValue: true,
              operator: { type: 'boolean', operation: 'true', singleValue: true },
            },
          ],
          combinator: 'and',
        },
        options: {},
      },
    },
    {
      id: 'pm-llm',
      name: 'OpenRouter LLM Fallback',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.2,
      position: [1240, 60],
      onError: 'continueRegularOutput',
      parameters: {
        method: 'POST',
        url: 'https://openrouter.ai/api/v1/chat/completions',
        sendHeaders: true,
        headerParameters: {
          parameters: [
            { name: 'Authorization', value: '={{ "Bearer " + $env.OPENROUTER_API_KEY }}' },
            { name: 'Content-Type', value: 'application/json' },
          ],
        },
        sendBody: true,
        specifyBody: 'json',
        jsonBody:
          '={{ JSON.stringify({ model: $env.OPENROUTER_MODEL || "openrouter/free", max_tokens: 1024, temperature: 0, messages: [{ role: "user", content: $json.llm_prompt }] }) }}',
        options: {
          timeout: 25000,
          response: {
            response: {
              neverError: true,
            },
          },
        },
      },
    },
    {
      id: 'pm-llm-parse',
      name: 'Parse LLM + Heuristic',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1480, 60],
      parameters: {
        mode: 'runOnceForAllItems',
        jsCode: parseLlmFallbackCode,
      },
    },
    {
      id: 'pm-merge',
      name: 'Merge Results',
      type: 'n8n-nodes-base.merge',
      typeVersion: 3,
      position: [1720, 180],
      parameters: {
        mode: 'append',
      },
    },
    {
      id: 'pm-diff',
      name: 'Diff, Save State & Build Alerts',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1960, 180],
      parameters: {
        mode: 'runOnceForAllItems',
        jsCode: diffAndSaveCode,
      },
    },
    {
      id: 'pm-if-notify',
      name: 'Should Notify?',
      type: 'n8n-nodes-base.if',
      typeVersion: 2.2,
      position: [2200, 180],
      parameters: {
        conditions: {
          options: {
            caseSensitive: true,
            leftValue: '',
            typeValidation: 'strict',
            version: 2,
          },
          conditions: [
            {
              id: 'cond-notify',
              leftValue: '={{ $json.should_notify }}',
              rightValue: true,
              operator: { type: 'boolean', operation: 'true', singleValue: true },
            },
          ],
          combinator: 'and',
        },
        options: {},
      },
    },
    {
      id: 'pm-tg-send',
      name: 'Send Telegram Alert',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.2,
      position: [2440, 160],
      retryOnFail: true,
      maxTries: 2,
      waitBetweenTries: 1000,
      onError: 'continueRegularOutput',
      parameters: {
        method: 'POST',
        url: '={{ "https://api.telegram.org/bot" + $env.TELEGRAM_BOT_TOKEN + "/sendMessage" }}',
        sendBody: true,
        specifyBody: 'json',
        jsonBody:
          '={{ JSON.stringify({ chat_id: $json.chat_id, text: $json.text, parse_mode: "HTML", disable_web_page_preview: true }) }}',
        options: {
          timeout: 10000,
        },
      },
    },
  ],
  connections: {
    'Every 1 Minute': {
      main: [[{ node: 'Load Enabled Products', type: 'main', index: 0 }]],
    },
    'Manual Check Webhook': {
      main: [[{ node: 'Load Enabled Products', type: 'main', index: 0 }]],
    },
    'Manual Trigger': {
      main: [[{ node: 'Load Enabled Products', type: 'main', index: 0 }]],
    },
    'Load Enabled Products': {
      main: [[{ node: 'Fetch Product Page', type: 'main', index: 0 }]],
    },
    'Fetch Product Page': {
      main: [[{ node: 'Parse HTML (CSS + Dirty)', type: 'main', index: 0 }]],
    },
    'Parse HTML (CSS + Dirty)': {
      main: [[{ node: 'Needs LLM Fallback?', type: 'main', index: 0 }]],
    },
    'Needs LLM Fallback?': {
      main: [
        [{ node: 'OpenRouter LLM Fallback', type: 'main', index: 0 }],
        [{ node: 'Merge Results', type: 'main', index: 1 }],
      ],
    },
    'OpenRouter LLM Fallback': {
      main: [[{ node: 'Parse LLM + Heuristic', type: 'main', index: 0 }]],
    },
    'Parse LLM + Heuristic': {
      main: [[{ node: 'Merge Results', type: 'main', index: 0 }]],
    },
    'Merge Results': {
      main: [[{ node: 'Diff, Save State & Build Alerts', type: 'main', index: 0 }]],
    },
    'Diff, Save State & Build Alerts': {
      main: [[{ node: 'Should Notify?', type: 'main', index: 0 }]],
    },
    'Should Notify?': {
      main: [[{ node: 'Send Telegram Alert', type: 'main', index: 0 }], []],
    },
  },
  settings: {
    executionOrder: 'v1',
    saveDataErrorExecution: 'all',
    saveDataSuccessExecution: 'none',
    saveManualExecutions: true,
    timezone: 'Europe/Kyiv',
  },
};

// ---------- WORKFLOW 2: TELEGRAM BOT CONTROLLER ----------

const telegramBotCode = `
${STATE_HELPER}

const TOKEN = $env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '';
const ALLOWED_CHAT = String($env.TELEGRAM_CHAT_ID || process.env.TELEGRAM_CHAT_ID || '');

if (!TOKEN) return [];

const API = 'https://api.telegram.org/bot' + TOKEN;
const helpers = this.helpers;

async function tg(method, payload) {
  return helpers.httpRequest({
    method: 'POST',
    url: API + '/' + method,
    body: payload,
    json: true,
    timeout: 8000,
  });
}

const RULE_LABELS = {
  any: 'Любое изменение цены',
  drop_only: 'Только снижение цены',
  gte_5: 'Изменение от ±5%',
  gte_10: 'Изменение от ±10%',
};

function fmtPrice(n) {
  return String(n).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ' ') + ' грн';
}

function buildMainMenu(state) {
  const products = Object.values(state.products);
  const enabledCount = products.filter((p) => p.enabled).length;
  const text =
    '🤖 <b>Мониторинг цен — АгроТех</b>\\n\\n' +
    '• Отслеживается товаров: <b>' + enabledCount + ' / ' + products.length + '</b>\\n' +
    '• Правило цен: <b>' + (RULE_LABELS[state.settings.price_rule] || state.settings.price_rule) + '</b>\\n' +
    '• Наличие: <b>' + (state.settings.track_stock ? 'ВКЛ' : 'ВЫКЛ') + '</b> · Ошибки: <b>' + (state.settings.notify_errors ? 'ВКЛ' : 'ВЫКЛ') + '</b>\\n' +
    '• Режим сайта: <code>' + state.settings.mode + '</code>';

  const keyboard = {
    inline_keyboard: [
      [{ text: '📦 Выбор товаров (' + enabledCount + '/' + products.length + ')', callback_data: 'menu:products' }],
      [{ text: '⚙️ Правила уведомлений', callback_data: 'menu:rules' }],
      [{ text: '🧪 Режим сайта: ' + state.settings.mode, callback_data: 'menu:mode' }],
      [
        { text: '🔄 Проверить сейчас', callback_data: 'action:check' },
        { text: '📊 Текущие цены', callback_data: 'action:status' },
      ],
      [{ text: '🎲 Мутировать цены (стенд)', callback_data: 'action:mutate' }],
    ],
  };
  return { text, reply_markup: keyboard };
}

function buildProductsMenu(state) {
  const rows = Object.values(state.products).map((p) => [
    {
      text: (p.enabled ? '✅ ' : '⬜ ') + p.name + ' (' + fmtPrice(p.last_price) + ')',
      callback_data: 'toggle:' + p.sku,
    },
  ]);
  rows.push([
    { text: '✅ Включить все', callback_data: 'all:on' },
    { text: '⬜ Выключить все', callback_data: 'all:off' },
  ]);
  rows.push([{ text: '⬅️ Назад в меню', callback_data: 'menu:main' }]);
  return {
    text: '📦 <b>Выберите товары для мониторинга:</b>\\nНажмите на товар, чтобы включить или выключить отслеживание.',
    reply_markup: { inline_keyboard: rows },
  };
}

function buildRulesMenu(state) {
  const r = state.settings.price_rule;
  const rows = Object.entries(RULE_LABELS).map(([key, label]) => [
    {
      text: (r === key ? '🔘 ' : '⚪ ') + label,
      callback_data: 'rule:' + key,
    },
  ]);
  rows.push([
    {
      text: (state.settings.track_stock ? '✅ ' : '⬜ ') + 'Уведомлять о смене наличия',
      callback_data: 'opt:stock',
    },
  ]);
  rows.push([
    {
      text: (state.settings.notify_errors ? '✅ ' : '⬜ ') + 'Алерты об ошибках сайта (503/403)',
      callback_data: 'opt:errors',
    },
  ]);
  rows.push([{ text: '⬅️ Назад в меню', callback_data: 'menu:main' }]);
  return {
    text: '⚙️ <b>Правила уведомлений:</b>\\nВыберите, какие изменения цен и событий присылать.',
    reply_markup: { inline_keyboard: rows },
  };
}

function buildModeMenu(state) {
  const modes = [
    ['default', 'Чистая вёрстка (.price)'],
    ['dirty', 'Грязные цены (dirty)'],
    ['broken_css', 'Сломанный CSS → LLM'],
    ['error', 'Ошибки 503/403 + задержка'],
    ['chaos', 'Случайный хаос (chaos)'],
  ];
  const rows = modes.map(([m, desc]) => [
    {
      text: (state.settings.mode === m ? '🔘 ' : '⚪ ') + m + ' — ' + desc,
      callback_data: 'mode:' + m,
    },
  ]);
  rows.push([{ text: '⬅️ Назад в меню', callback_data: 'menu:main' }]);
  return {
    text: '🧪 <b>Режим тестирования mock-shop:</b>\\nТекущий: <code>' + state.settings.mode + '</code>',
    reply_markup: { inline_keyboard: rows },
  };
}

function buildStatusText(state) {
  const lines = Object.values(state.products).map((p) => {
    const en = p.enabled ? '✅' : '⬜';
    const st = p.in_stock ? '🟢' : '🔴';
    const err = p.consecutive_errors > 0 ? ' · ⚠️ ' + p.last_error : '';
    return en + ' ' + st + ' <b>' + p.name + '</b>: ' + fmtPrice(p.last_price) + ' <i>(' + p.last_parse_method + ')</i>' + err;
  });
  return '📊 <b>Состояние каталога</b> (режим: <code>' + state.settings.mode + '</code>)\\n\\n' + lines.join('\\n');
}

const state = await loadState(this.helpers);
const offset = (state.tg_offset || 0) > 0 ? state.tg_offset : 0;

let updatesData;
try {
  updatesData = await helpers.httpRequest({
    method: 'GET',
    url: API + '/getUpdates?offset=' + offset + '&limit=20&timeout=0',
    json: true,
    timeout: 3500,
  });
} catch (_) {
  return [];
}

if (!updatesData.ok || !Array.isArray(updatesData.result) || updatesData.result.length === 0) {
  return [];
}

let maxUpdateId = offset - 1;
let triggerCheck = false;

// Advance offset immediately so retries never double-handle
for (const upd of updatesData.result) {
  if (upd.update_id > maxUpdateId) maxUpdateId = upd.update_id;
}
state.tg_offset = maxUpdateId + 1;
saveState(state);

for (const upd of updatesData.result) {
  if (upd.message) {
    const chatId = String(upd.message.chat.id);
    if (ALLOWED_CHAT && chatId !== ALLOWED_CHAT) continue;
    const text = (upd.message.text || '').trim();

    if (text.startsWith('/start') || text.startsWith('/menu')) {
      const m = buildMainMenu(state);
      await tg('sendMessage', { chat_id: chatId, text: m.text, parse_mode: 'HTML', reply_markup: m.reply_markup });
    } else if (text.startsWith('/check')) {
      await tg('sendMessage', { chat_id: chatId, text: '🔄 Запускаю проверку цен...' });
      triggerCheck = true;
    } else if (text.startsWith('/status')) {
      await tg('sendMessage', {
        chat_id: chatId,
        text: buildStatusText(state),
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: '📋 Меню', callback_data: 'menu:main' }]] },
      });
    } else {
      const m = buildMainMenu(state);
      await tg('sendMessage', { chat_id: chatId, text: m.text, parse_mode: 'HTML', reply_markup: m.reply_markup });
    }
  } else if (upd.callback_query) {
    const cq = upd.callback_query;
    const chatId = String(cq.message?.chat?.id || '');
    const msgId = cq.message?.message_id;
    if (ALLOWED_CHAT && chatId !== ALLOWED_CHAT) continue;
    const data = cq.data || '';

    if (data === 'menu:main') {
      const m = buildMainMenu(state);
      await tg('editMessageText', { chat_id: chatId, message_id: msgId, text: m.text, parse_mode: 'HTML', reply_markup: m.reply_markup });
      await tg('answerCallbackQuery', { callback_query_id: cq.id });
    } else if (data === 'menu:products') {
      const m = buildProductsMenu(state);
      await tg('editMessageText', { chat_id: chatId, message_id: msgId, text: m.text, parse_mode: 'HTML', reply_markup: m.reply_markup });
      await tg('answerCallbackQuery', { callback_query_id: cq.id });
    } else if (data.startsWith('toggle:')) {
      const sku = data.slice('toggle:'.length);
      if (state.products[sku]) {
        state.products[sku].enabled = !state.products[sku].enabled;
        saveState(state);
      }
      const m = buildProductsMenu(state);
      await tg('editMessageText', { chat_id: chatId, message_id: msgId, text: m.text, parse_mode: 'HTML', reply_markup: m.reply_markup });
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'Обновлено' });
    } else if (data === 'all:on' || data === 'all:off') {
      const val = data === 'all:on';
      for (const p of Object.values(state.products)) p.enabled = val;
      saveState(state);
      const m = buildProductsMenu(state);
      await tg('editMessageText', { chat_id: chatId, message_id: msgId, text: m.text, parse_mode: 'HTML', reply_markup: m.reply_markup });
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: val ? 'Все включены' : 'Все выключены' });
    } else if (data === 'menu:rules') {
      const m = buildRulesMenu(state);
      await tg('editMessageText', { chat_id: chatId, message_id: msgId, text: m.text, parse_mode: 'HTML', reply_markup: m.reply_markup });
      await tg('answerCallbackQuery', { callback_query_id: cq.id });
    } else if (data.startsWith('rule:')) {
      const rule = data.slice('rule:'.length);
      if (RULE_LABELS[rule]) {
        state.settings.price_rule = rule;
        saveState(state);
      }
      const m = buildRulesMenu(state);
      await tg('editMessageText', { chat_id: chatId, message_id: msgId, text: m.text, parse_mode: 'HTML', reply_markup: m.reply_markup });
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'Правило сохранено' });
    } else if (data === 'opt:stock') {
      state.settings.track_stock = !state.settings.track_stock;
      saveState(state);
      const m = buildRulesMenu(state);
      await tg('editMessageText', { chat_id: chatId, message_id: msgId, text: m.text, parse_mode: 'HTML', reply_markup: m.reply_markup });
      await tg('answerCallbackQuery', { callback_query_id: cq.id });
    } else if (data === 'opt:errors') {
      state.settings.notify_errors = !state.settings.notify_errors;
      saveState(state);
      const m = buildRulesMenu(state);
      await tg('editMessageText', { chat_id: chatId, message_id: msgId, text: m.text, parse_mode: 'HTML', reply_markup: m.reply_markup });
      await tg('answerCallbackQuery', { callback_query_id: cq.id });
    } else if (data === 'menu:mode') {
      const m = buildModeMenu(state);
      await tg('editMessageText', { chat_id: chatId, message_id: msgId, text: m.text, parse_mode: 'HTML', reply_markup: m.reply_markup });
      await tg('answerCallbackQuery', { callback_query_id: cq.id });
    } else if (data.startsWith('mode:')) {
      state.settings.mode = data.slice('mode:'.length);
      saveState(state);
      const m = buildModeMenu(state);
      await tg('editMessageText', { chat_id: chatId, message_id: msgId, text: m.text, parse_mode: 'HTML', reply_markup: m.reply_markup });
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'Режим: ' + state.settings.mode });
    } else if (data === 'action:status') {
      await tg('sendMessage', {
        chat_id: chatId,
        text: buildStatusText(state),
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: '📋 Меню', callback_data: 'menu:main' }]] },
      });
      await tg('answerCallbackQuery', { callback_query_id: cq.id });
    } else if (data === 'action:check') {
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'Запускаю проверку...' });
      triggerCheck = true;
    } else if (data === 'action:mutate') {
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'Мутирую цены...' });
      try {
        const mData = await helpers.httpRequest({
          method: 'POST',
          url: 'http://mock-shop:3000/mutate',
          json: true,
          timeout: 5000,
        });
        const lines = (mData.changes || []).map((c) => {
          const diff = c.after.price - c.before.price;
          const sign = diff > 0 ? '+' : '';
          const st = c.before.in_stock !== c.after.in_stock ? (c.after.in_stock ? ' · 🟢 в наличии' : ' · 🔴 нет в наличии') : '';
          return '• <code>' + c.sku + '</code>: ' + c.before.price + ' → <b>' + c.after.price + ' грн</b> (' + sign + diff + ')' + st;
        });
        await tg('sendMessage', {
          chat_id: chatId,
          text: '🎲 <b>Цены на mock-shop изменены:</b>\\n\\n' + lines.join('\\n') + '\\n\\nНажмите «🔄 Проверить сейчас» или подождите автопроверку (до 1 мин).',
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: [[{ text: '🔄 Проверить сейчас', callback_data: 'action:check' }]] },
        });
      } catch (e) {
        await tg('sendMessage', { chat_id: chatId, text: '❌ Не удалось вызвать /mutate: ' + e.message });
      }
    }
  }
}

if (triggerCheck) {
  return [{ json: { trigger_check: true, manual: true, mode: state.settings.mode } }];
}
return [];
`;

const telegramBotWorkflow = {
  name: 'Telegram Bot Controller (Price Monitor)',
  nodes: [
    {
      id: 'tg-poll',
      name: 'Poll Every 3 Seconds',
      type: 'n8n-nodes-base.scheduleTrigger',
      typeVersion: 1.2,
      position: [0, 0],
      parameters: {
        rule: {
          interval: [{ field: 'seconds', secondsInterval: 4 }],
        },
      },
    },
    {
      id: 'tg-handle',
      name: 'Poll & Handle Telegram Updates',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [260, 0],
      parameters: {
        mode: 'runOnceForAllItems',
        jsCode: telegramBotCode,
      },
    },
    {
      id: 'tg-trigger-monitor',
      name: 'Trigger Price Monitor',
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.2,
      position: [520, 0],
      onError: 'continueRegularOutput',
      parameters: {
        method: 'POST',
        url: 'http://127.0.0.1:5678/webhook/price-monitor-run',
        sendBody: true,
        specifyBody: 'json',
        jsonBody: '={{ JSON.stringify({ manual: true, mode: $json.mode }) }}',
        options: {
          timeout: 10000,
        },
      },
    },
  ],
  connections: {
    'Poll Every 3 Seconds': {
      main: [[{ node: 'Poll & Handle Telegram Updates', type: 'main', index: 0 }]],
    },
    'Poll & Handle Telegram Updates': {
      main: [[{ node: 'Trigger Price Monitor', type: 'main', index: 0 }]],
    },
  },
  settings: {
    executionOrder: 'v1',
    saveDataErrorExecution: 'all',
    saveDataSuccessExecution: 'none',
    saveManualExecutions: false,
    timezone: 'Europe/Kyiv',
  },
};

// ---------- DEPLOY TO N8N VIA REST API ----------

async function api(method, endpoint, body) {
  const res = await fetch(`${N8N_URL}/api/v1${endpoint}`, {
    method,
    headers: {
      'X-N8N-API-KEY': N8N_KEY,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`n8n API ${method} ${endpoint} failed (${res.status}): ${text}`);
  }
  return text ? JSON.parse(text) : {};
}

async function upsertWorkflow(wf, filename) {
  fs.writeFileSync(path.join(__dirname, filename), JSON.stringify(wf, null, 2), 'utf8');

  const existing = await api('GET', '/workflows?limit=100');
  const found = (existing.data || []).find((w) => w.name === wf.name);

  let saved;
  if (found) {
    saved = await api('PUT', `/workflows/${found.id}`, wf);
    console.log(`Updated workflow "${wf.name}" (id=${saved.id})`);
  } else {
    saved = await api('POST', '/workflows', wf);
    console.log(`Created workflow "${wf.name}" (id=${saved.id})`);
  }

  await api('POST', `/workflows/${saved.id}/activate`);
  console.log(`Activated workflow "${wf.name}" (id=${saved.id})`);
  return saved;
}

(async () => {
  await upsertWorkflow(priceMonitorWorkflow, 'price-monitor.workflow.json');
  await upsertWorkflow(telegramBotWorkflow, 'telegram-bot.workflow.json');

  // Ensure Telegram webhook is cleared so getUpdates polling works cleanly
  if (env.TELEGRAM_BOT_TOKEN) {
    const delWh = await fetch(
      `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/deleteWebhook?drop_pending_updates=false`
    );
    console.log('Telegram deleteWebhook:', await delWh.text());
  }
})();
