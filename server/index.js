/**
 * Lahore Pharmacy Explorer - Backend Token Server
 * 
 * Generates Apple MapKit JS JWT tokens securely.
 * Your Apple private key (.p8) NEVER leaves the server.
 * 
 * Setup:
 * 1. Copy .env.example to .env
 * 2. Fill in your Apple Developer credentials
 * 3. Place your .p8 key file in ./server/ directory
 * 4. Run: node server/index.js
 */

import express from 'express';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';
import dotenv from 'dotenv';
import puppeteer from 'puppeteer-core';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;
const DEMO_MODE = process.env.MAPKIT_MODE === 'demo' || !process.env.APPLE_TEAM_ID || process.env.APPLE_TEAM_ID === 'YOUR_TEAM_ID_HERE';

app.use(cors({ 
  origin: [
    'http://localhost:5173', 
    'http://localhost:4173', 
    'http://127.0.0.1:5173', 
    'http://127.0.0.1:4173'
  ] 
}));
app.use(express.json({ limit: '20mb' }));
app.use(express.static(__dirname));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    mode: DEMO_MODE ? 'demo' : 'live',
    timestamp: new Date().toISOString()
  });
});

/**
 * Token endpoint — MapKit JS calls this via authorizationCallback
 * Returns a signed JWT or demo indicator
 */
app.get('/api/map-token', (req, res) => {
  if (DEMO_MODE) {
    // In demo mode, return a placeholder. The frontend will show the map
    // with placeholder tiles and sample data.
    return res.json({ 
      token: null, 
      mode: 'demo',
      message: 'Running in demo mode. Configure Apple credentials in .env to load live Apple Maps.'
    });
  }

  try {
    let keyPath = process.env.APPLE_PRIVATE_KEY_PATH 
      ? path.resolve(process.cwd(), process.env.APPLE_PRIVATE_KEY_PATH) 
      : null;
    
    if (!keyPath || !fs.existsSync(keyPath)) {
      keyPath = path.join(__dirname, `AuthKey_${process.env.APPLE_KEY_ID}.p8`);
    }

    if (!fs.existsSync(keyPath)) {
      keyPath = path.resolve(process.cwd(), `AuthKey_${process.env.APPLE_KEY_ID}.p8`);
    }
    
    if (!fs.existsSync(keyPath)) {
      console.error(`Private key not found at: ${keyPath}`);
      return res.status(500).json({ 
        error: 'Private key file not found', 
        hint: `Place your .p8 file at: ${keyPath}` 
      });
    }

    const privateKey = fs.readFileSync(keyPath, 'utf8');
    const issuedAt = Math.floor(Date.now() / 1000);
    const expiration = issuedAt + 1800; // 30 minutes

    const payload = {
      iss: process.env.APPLE_TEAM_ID,
      iat: issuedAt,
      exp: expiration,
    };

    const header = {
      alg: 'ES256',
      kid: process.env.APPLE_KEY_ID,
      typ: 'JWT',
    };

    const token = jwt.sign(payload, privateKey, { algorithm: 'ES256', header });
    console.log(`[${new Date().toISOString()}] Token generated for MapKit JS (expires in 30min)`);
    
    return res.json({ token, mode: 'live' });
  } catch (error) {
    console.error('Token generation error:', error.message);
    return res.status(500).json({ error: 'Failed to generate MapKit token', details: error.message });
  }
});

const NON_PHARMACY_EXCLUSION_REGEX =
  /\b(spa|spas|massage|massages|masseur|salon|salons|beauty|parlour|parlor|gym|fitness|yoga|snooker|hotel|motel|resort|restaurant|cafe|coffee|bakery|bakers|bake|burger|pizza|shawarma|sweets|sweet|boutique|tailor|garments|cloth|textile|laundry|dry clean|dry cleaner|rent a car|car rental|real estate|property|properties|barber|hair cut|hair salon|auto|motors|workshop|hardware|sanitary)\b/i;

const PHARMACY_CONFIRMATION_REGEX =
  /\b(pharmacy|pharmacies|pharma|pharmacie|pharmacia|farmacia|farmazia|phamacy|pharmaceuticals|chemist|chemists|medical store|medical|medicos|medicose|medica|medicine|medicines|drug store|drugstore|drug|drugs|dispensary|dispensery|dawakhana|dawa khana|apothecary|homeopathic|homeo|meds|servaid|dvago|clinix|fazal din|d-watson|chughtai)\b|فارمیسی|میڈیکل|دواخانہ/i;

function isValidPharmacy(name) {
  if (!name || typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (trimmed.length < 3) return false;
  if (NON_PHARMACY_EXCLUSION_REGEX.test(trimmed)) {
    if (/\b(spa|spas|massage|massages|masseur|salon|salons|gym|fitness|snooker|hotel|motel|resort|restaurant|cafe|coffee|burger|pizza|shawarma|bakery|barber)\b/i.test(trimmed)) {
      return false;
    }
  }
  return PHARMACY_CONFIRMATION_REGEX.test(trimmed);
}

/**
 * Get all dynamically discovered pharmacies (persisted without triggering Vite HMR reloads)
 */
app.get('/api/discovered-pharmacies', (req, res) => {
  try {
    const discoveredPath = path.resolve(__dirname, 'discovered_pharmacies.json');
    if (!fs.existsSync(discoveredPath)) {
      return res.json({ pharmacies: [] });
    }
    const data = JSON.parse(fs.readFileSync(discoveredPath, 'utf8'));
    const valid = data.filter((p) => isValidPharmacy(p.name));
    return res.json({ pharmacies: valid });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * Convert all newly discovered pharmacies to permanent existing pharmacies (isRecentlyAdded: false)
 * and empty the new discovery history.
 */
app.post('/api/convert-new-to-existing', (req, res) => {
  try {
    const discoveredPath = path.resolve(__dirname, 'discovered_pharmacies.json');
    if (!fs.existsSync(discoveredPath)) {
      return res.json({ success: true, converted: 0 });
    }

    let data = JSON.parse(fs.readFileSync(discoveredPath, 'utf8'));
    let converted = 0;
    data = data.map((p) => {
      if (p.isRecentlyAdded) {
        converted++;
        return { ...p, isRecentlyAdded: false };
      }
      return p;
    });

    fs.writeFileSync(discoveredPath, JSON.stringify(data, null, 2), 'utf8');
    console.log(`[${new Date().toISOString()}] Successfully converted ${converted} newly discovered pharmacies into permanent existing ones.`);
    return res.json({ success: true, converted, total: data.length });
  } catch (err) {
    console.error('Error converting pharmacies:', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * Save newly discovered pharmacies safely to discovered_pharmacies.json
 * (Writing outside src/ prevents Vite HMR from resetting the user's map zoom!)
 */
app.post('/api/save-discovered-pharmacies', (req, res) => {
  try {
    const { pharmacies: incoming } = req.body;
    if (!Array.isArray(incoming) || incoming.length === 0) {
      return res.json({ success: true, added: 0 });
    }

    const discoveredPath = path.resolve(__dirname, 'discovered_pharmacies.json');
    let existingDiscovered = [];
    if (fs.existsSync(discoveredPath)) {
      try {
        existingDiscovered = JSON.parse(fs.readFileSync(discoveredPath, 'utf8'));
        existingDiscovered = existingDiscovered.filter((p) => isValidPharmacy(p.name));
      } catch {}
    }

    const existingIds = new Set(existingDiscovered.map((p) => p.id));
    const existingPlaceIds = new Set(existingDiscovered.map((p) => p.appleMapPlaceId).filter(Boolean));

    const newToAdd = [];
    const validIncoming = incoming.filter((p) => isValidPharmacy(p.name));
    for (const p of validIncoming) {
      if (existingIds.has(p.id)) continue;
      if (p.appleMapPlaceId && existingPlaceIds.has(p.appleMapPlaceId)) continue;

      // Duplicate check: only skip if within 4 meters with matching name
      const isDuplicate = existingDiscovered.some((existing) => {
        if (p.appleMapPlaceId && existing.appleMapPlaceId && p.appleMapPlaceId === existing.appleMapPlaceId) return true;
        const dLat = (existing.lat - p.lat) * 111000;
        const dLng = (existing.lng - p.lng) * 111000 * Math.cos(p.lat * (Math.PI / 180));
        const dist = Math.sqrt(dLat * dLat + dLng * dLng);
        if (dist < 4) {
          const n1 = existing.name.toLowerCase().replace(/[^a-z0-9]/g, '');
          const n2 = p.name.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (n1 === n2) return true;
        }
        return false;
      });

      if (!isDuplicate) {
        newToAdd.push(p);
        existingDiscovered.push(p);
        existingIds.add(p.id);
        if (p.appleMapPlaceId) existingPlaceIds.add(p.appleMapPlaceId);
      }
    }

    if (newToAdd.length > 0) {
      fs.writeFileSync(discoveredPath, JSON.stringify(existingDiscovered, null, 2), 'utf8');
      console.log(`[${new Date().toISOString()}] Successfully saved ${newToAdd.length} newly discovered pharmacies to server/discovered_pharmacies.json (Total saved: ${existingDiscovered.length})`);
    }

    return res.json({ success: true, added: newToAdd.length, total: existingDiscovered.length });
  } catch (err) {
    console.error('Error saving pharmacies:', err);
    return res.status(500).json({ error: err.message });
  }
});

const SCRAPED_OVERRIDES_PATH = path.resolve(__dirname, 'scraped_overrides.json');
const SCRAPER_STATE_PATH = path.resolve(__dirname, 'scraper_state.json');
const CHROME_EXECUTABLE_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function atomicWriteJson(filePath, data) {
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function loadScrapedOverrides() {
  if (!fs.existsSync(SCRAPED_OVERRIDES_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(SCRAPED_OVERRIDES_PATH, 'utf8')) || {};
  } catch {
    return {};
  }
}

function saveScrapedOverride(pharmacyId, data) {
  if (!pharmacyId) return null;
  const overrides = loadScrapedOverrides();
  const nextRecord = {
    ...overrides[pharmacyId],
    ...data,
    scrapedAt: new Date().toISOString(),
  };
  overrides[pharmacyId] = nextRecord;
  atomicWriteJson(SCRAPED_OVERRIDES_PATH, overrides);

  // Also keep discovered_pharmacies.json in sync if present
  const discoveredPath = path.resolve(__dirname, 'discovered_pharmacies.json');
  if (fs.existsSync(discoveredPath)) {
    try {
      const list = JSON.parse(fs.readFileSync(discoveredPath, 'utf8'));
      let changed = false;
      const updated = list.map((p) => {
        if (p.id === pharmacyId || (data.appleMapPlaceId && p.appleMapPlaceId === data.appleMapPlaceId)) {
          changed = true;
          return { ...p, ...data, lastUpdated: new Date().toISOString() };
        }
        return p;
      });
      if (changed) {
        atomicWriteJson(discoveredPath, updated);
      }
    } catch {}
  }
  return nextRecord;
}

// ── Reusable Warm Chrome Pool & Mutex ──────────────────────────────────────
let sharedBrowser = null;
let sharedPage = null;
let sharedScrapeCount = 0;
let chromeLockChain = Promise.resolve();

function withChromeLock(fn) {
  const next = chromeLockChain.then(fn, fn);
  chromeLockChain = next.catch(() => {});
  return next;
}

async function closeSharedChrome() {
  try {
    if (sharedPage && !sharedPage.isClosed()) {
      await sharedPage.close().catch(() => {});
    }
  } catch {}
  sharedPage = null;
  try {
    if (sharedBrowser) {
      await sharedBrowser.close().catch(() => {});
    }
  } catch {}
  sharedBrowser = null;
  sharedScrapeCount = 0;
}

async function getReusablePage() {
  // Recycle Chrome cleanly every 45 places so long batch runs never leak RAM
  if (sharedScrapeCount >= 45 || (sharedBrowser && !sharedBrowser.connected)) {
    await closeSharedChrome();
  }

  if (!sharedBrowser) {
    sharedBrowser = await puppeteer.launch({
      executablePath: CHROME_EXECUTABLE_PATH,
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1100,820'],
    });
  }

  if (!sharedPage || sharedPage.isClosed()) {
    sharedPage = await sharedBrowser.newPage();
    await sharedPage.setViewport({ width: 1100, height: 820 });
    await sharedPage.setUserAgent(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    );
    await sharedPage.setRequestInterception(true);
    sharedPage.on('request', (req) => {
      const type = req.resourceType();
      // Abort heavy map-tile images/fonts/media to keep loading ~1.3s without breaking Apple Maps JS/API
      if (type === 'image' || type === 'media' || type === 'font') {
        req.abort();
      } else {
        req.continue();
      }
    });
  }

  sharedScrapeCount++;
  return sharedPage;
}

function buildAppleMapsTargetUrl({ url, placeId, name, address, lat, lng }) {
  if (url) return url;
  if (placeId && String(placeId).length > 5) {
    const addr = encodeURIComponent(address || 'Lahore, Pakistan');
    const n = encodeURIComponent(name || '');
    return `https://maps.apple.com/place?place-id=${encodeURIComponent(placeId)}&address=${addr}&coordinate=${lat}%2C${lng}&name=${n}`;
  }
  const q = encodeURIComponent(`${name || ''} Lahore`);
  return `https://maps.apple.com/?q=${q}&ll=${lat},${lng}&z=17`;
}

/**
 * Core Apple Maps Chrome DOM scraper.
 * Reuses shared headless Chrome by default for batch speed (~1.3s/place),
 * or launches a visible Chrome window when showWindow=true.
 */
async function scrapeAppleMapsPlaceCore(params, onPhase) {
  const { pharmacyId, placeId, name, showWindow = false } = params;
  const targetUrl = buildAppleMapsTargetUrl(params);
  const startedAt = Date.now();

  let tempBrowser = null;
  let page = null;

  try {
    if (onPhase) onPhase('Opening Apple Maps…');

    if (showWindow) {
      tempBrowser = await puppeteer.launch({
        executablePath: CHROME_EXECUTABLE_PATH,
        headless: false,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1100,820'],
      });
      page = await tempBrowser.newPage();
      await page.setViewport({ width: 1100, height: 820 });
      await page.setUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
      );
    } else {
      page = await getReusablePage();
    }

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 22000 });

    if (onPhase) onPhase('Waiting for place card…');

    // Wait for place details card OR search results list when using ?q=...
    await page
      .waitForSelector('#axDetails, .sc-place-details, a[href*="/place?place-id="]', { timeout: 14000 })
      .catch(() => {});

    const hasDetailsInitially = await page.$('#axDetails, .sc-place-details');
    if (!hasDetailsInitially) {
      const placeLink = await page.$('a[href*="/place?place-id="]');
      if (placeLink) {
        await placeLink.click();
        await page.waitForSelector('#axDetails, .sc-place-details', { timeout: 10000 }).catch(() => {});
      }
    }

    // If placeId was specified, ensure canonical matches before extracting (zero cross-contamination)
    if (placeId && String(placeId).length > 5) {
      await page
        .waitForFunction(
          (expectedPid) => {
            const c = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || window.location.href;
            return c.includes(expectedPid);
          },
          { timeout: 3000 },
          placeId
        )
        .catch(() => {});
    }

    if (onPhase) onPhase('Extracting hours, phone & rating…');

    // Wait briefly for dynamic hours / phone / rating blocks inside #axDetails
    await page
      .waitForFunction(
        () => Boolean(document.querySelector('#axHours .sc-hours-row, #axDetails .sc-phone-number, .sc-ribbon-item.sc-rating')),
        { timeout: 2000 }
      )
      .catch(() => {});
    await new Promise((r) => setTimeout(r, 400));

    const scraped = await page.evaluate(() => {
      const phoneNode = document.querySelector('#axDetails .sc-phone-number');
      let phone = phoneNode?.textContent?.trim() || null;
      if (!phone) {
        const telLink = document.querySelector('#axDetails a[href^="tel:"], a.sc-unified-action-row-item[href^="tel:"]');
        const href = telLink?.getAttribute('href');
        if (href && href.startsWith('tel:')) {
          phone = decodeURIComponent(href.replace(/^tel:/i, '')).trim();
        }
      }

      const hourRows = Array.from(document.querySelectorAll('#axHours .sc-hours-row'))
        .map((row) => {
          const day = row.querySelector('.sc-day-range')?.textContent?.trim() || '';
          const rawRange = row.querySelector('.sc-hours-range')?.textContent?.trim() || '';
          const formattedRange = rawRange.replace(/(\d)(AM|PM)/gi, '$1 $2');
          const combined = `${day} ${formattedRange}`.trim();
          return combined || row.getAttribute('aria-label')?.trim() || '';
        })
        .filter(Boolean);

      const openingState = document.querySelector('#axHours .sc-opening-state')?.textContent?.trim() || null;
      const hoursContainerText = document.querySelector('#axHours')?.textContent?.trim() || '';

      const ratingPctRaw = document.querySelector('.sc-ribbon-item.sc-rating .sc-value')?.textContent?.trim() || null;
      const ratingCountRaw = document.querySelector('.sc-ribbon-item.sc-rating .sc-ribbon-header')?.textContent?.trim() || null;

      let rating = null;
      if (ratingPctRaw) {
        const m = ratingPctRaw.match(/(\d{1,3})%/);
        if (m) rating = parseInt(m[1], 10);
      }
      let ratingCount = null;
      if (ratingCountRaw) {
        const m = ratingCountRaw.match(/(\d+)/);
        if (m) ratingCount = parseInt(m[1], 10);
      }

      const addrLines = Array.from(document.querySelectorAll('#axDetails .sc-address .mw-dir-label'))
        .map((el) => el.textContent?.trim())
        .filter(Boolean);

      const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || window.location.href;
      const pidMatch = canonical.match(/place-id=([^&]+)/);
      const resolvedPlaceId = pidMatch ? decodeURIComponent(pidMatch[1]) : null;

      const cardTitle =
        document.querySelector('.sc-header-title, .sc-place-title, header h1:not(.mw-header-title)')?.textContent?.trim() ||
        document.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim() ||
        null;

      const hasPlaceCard = Boolean(document.querySelector('#axDetails, .sc-place-details'));

      return {
        hasPlaceCard,
        cardTitle,
        resolvedPlaceId,
        resolvedUrl: canonical,
        phone,
        hourRows,
        openingState,
        hoursContainerText,
        rating,
        ratingCount,
        address: addrLines.length > 0 ? addrLines.join(', ') : null,
      };
    });

    // Strict canonical guard against wrong place bleeding in
    if (placeId && scraped.resolvedPlaceId && scraped.resolvedPlaceId !== placeId) {
      throw new Error(`Canonical Place ID mismatch (expected ${placeId}, got ${scraped.resolvedPlaceId})`);
    }

    let hoursRaw = null;
    if (scraped.hourRows.length > 0) {
      const sortedRows = [...scraped.hourRows].sort((a, b) => {
        const aSun = /^sun(day)?\b/i.test(a) ? 1 : 0;
        const bSun = /^sun(day)?\b/i.test(b) ? 1 : 0;
        return aSun - bSun;
      });
      hoursRaw = sortedRows.join(' · ');
    } else if (/24\s*hours/i.test(scraped.hoursContainerText)) {
      hoursRaw = 'Every Day Open 24 Hours';
    } else if (/permanently\s*closed/i.test(scraped.hoursContainerText)) {
      hoursRaw = 'Permanently Closed';
    } else if (/temporarily\s*closed/i.test(scraped.hoursContainerText)) {
      hoursRaw = 'Temporarily Closed';
    }

    const durationMs = Date.now() - startedAt;
    const hasAnyDetails = Boolean(hoursRaw || scraped.phone || scraped.rating != null);

    let savedOverride = null;
    if (pharmacyId && scraped.hasPlaceCard) {
      const overrideRecord = {
        id: pharmacyId,
        appleMapPlaceId: scraped.resolvedPlaceId || placeId || undefined,
        appleMapUrl: scraped.resolvedUrl || targetUrl,
        phone: scraped.phone || undefined,
        hoursRaw: hoursRaw || undefined,
        rating: scraped.rating ?? undefined,
        ratingCount: scraped.ratingCount ?? undefined,
        verifiedBy: 'apple_maps_scraper',
      };
      if (scraped.address) {
        overrideRecord.address = scraped.address;
      }
      savedOverride = saveScrapedOverride(pharmacyId, overrideRecord);
    }

    return {
      success: scraped.hasPlaceCard,
      durationMs,
      url: scraped.resolvedUrl || targetUrl,
      placeId: scraped.resolvedPlaceId || placeId || null,
      cardTitle: scraped.cardTitle,
      phone: scraped.phone,
      hoursRaw,
      hourRows: scraped.hourRows,
      openingState: scraped.openingState,
      rating: scraped.rating,
      ratingCount: scraped.ratingCount,
      address: scraped.address,
      hasDetails: hasAnyDetails,
      savedOverride,
    };
  } catch (err) {
    // If reusable browser crashed, tear it down cleanly so next attempt gets fresh Chrome
    if (!showWindow) {
      await closeSharedChrome();
    }
    throw err;
  } finally {
    if (tempBrowser) {
      await tempBrowser.close().catch(() => {});
    }
  }
}

// ── Persistent Sequential Batch Scraper Engine & SSE Hub ───────────────────
const DEFAULT_SCRAPER_STATE = {
  status: 'idle', // 'idle' | 'running' | 'paused' | 'completed'
  mode: 'whole',  // 'whole' | 'multi' | 'retry_failed'
  jobStartedAt: null,
  lastActivityAt: null,
  delayMs: 1200,
  stealthJitter: true,
  queue: [],
  currentIndex: 0,
  currentItem: null,
  results: {},
  logs: [],
};

function loadScraperState() {
  if (!fs.existsSync(SCRAPER_STATE_PATH)) return { ...DEFAULT_SCRAPER_STATE };
  try {
    const parsed = JSON.parse(fs.readFileSync(SCRAPER_STATE_PATH, 'utf8'));
    const loaded = { ...DEFAULT_SCRAPER_STATE, ...parsed };
    // Recover safely from unexpected server shutdown: transition running -> paused
    if (loaded.status === 'running') {
      loaded.status = 'paused';
      loaded.currentItem = null;
      loaded.logs = [
        ...(loaded.logs || []).slice(-199),
        {
          id: `log-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
          pharmacyId: 'system',
          pharmacyName: 'Scraper Engine',
          status: 'paused',
          message: `Recovered from server restart at #${loaded.currentIndex + 1} / ${loaded.queue.length}. Click Resume to continue.`,
        },
      ];
      atomicWriteJson(SCRAPER_STATE_PATH, loaded);
    }
    return loaded;
  } catch {
    return { ...DEFAULT_SCRAPER_STATE };
  }
}

let scraperState = loadScraperState();
const sseClients = new Set();
let pauseRequested = false;
let stopRequested = false;
let workerActive = false;

function computeScraperStats(state) {
  const queue = state.queue || [];
  const totalInQueue = queue.length;
  let updated = 0;
  let noDetails = 0;
  let failed = 0;
  let totalDuration = 0;
  let timedCount = 0;

  for (const item of queue) {
    const r = state.results?.[item.id];
    if (!r) continue;
    if (r.status === 'updated') updated++;
    else if (r.status === 'no_details') noDetails++;
    else if (r.status === 'error') failed++;
    if (r.durationMs) {
      totalDuration += r.durationMs;
      timedCount++;
    }
  }

  const done = updated + noDetails + failed;
  const remaining = Math.max(0, totalInQueue - done);
  const avgMs = timedCount > 0 ? Math.round(totalDuration / timedCount) : 2000;
  const etaSeconds = Math.round((remaining * (avgMs + (state.delayMs || 1200))) / 1000);

  return {
    totalInQueue,
    done,
    updated,
    noDetails,
    failed,
    remaining,
    avgMs,
    etaSeconds,
    percent: totalInQueue > 0 ? Math.round((done / totalInQueue) * 100) : 0,
  };
}

function broadcastSse(payload) {
  const encoded = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(encoded);
    } catch {
      sseClients.delete(res);
    }
  }
}

function persistScraperState() {
  scraperState.lastActivityAt = new Date().toISOString();
  atomicWriteJson(SCRAPER_STATE_PATH, scraperState);
}

function pushLog(entry) {
  const item = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
    ...entry,
  };
  scraperState.logs = [...(scraperState.logs || []).slice(-199), item];
  return item;
}

async function runBatchWorker() {
  if (workerActive) return;
  workerActive = true;
  pauseRequested = false;
  stopRequested = false;
  scraperState.status = 'running';
  if (!scraperState.jobStartedAt) scraperState.jobStartedAt = new Date().toISOString();
  persistScraperState();
  broadcastSse({
    type: 'status',
    status: scraperState.status,
    currentIndex: scraperState.currentIndex,
    currentItem: null,
    stats: computeScraperStats(scraperState),
  });

  try {
    while (
      scraperState.currentIndex < scraperState.queue.length &&
      !pauseRequested &&
      !stopRequested
    ) {
      const idx = scraperState.currentIndex;
      const item = scraperState.queue[idx];

      // Skip already completed items cleanly if resuming after partial overlap
      const existingRes = scraperState.results[item.id];
      if (existingRes && (existingRes.status === 'updated' || existingRes.status === 'no_details')) {
        scraperState.currentIndex++;
        continue;
      }

      scraperState.currentItem = {
        id: item.id,
        name: item.name,
        zone: item.zone,
        placeId: item.placeId,
        index: idx,
        phase: 'Opening Apple Maps…',
        startedAt: new Date().toISOString(),
      };
      broadcastSse({
        type: 'tick',
        status: scraperState.status,
        currentIndex: idx,
        currentItem: scraperState.currentItem,
        stats: computeScraperStats(scraperState),
      });

      let resultRecord = null;
      let savedOverride = null;
      let logItem = null;

      try {
        const resData = await withChromeLock(() =>
          scrapeAppleMapsPlaceCore(
            {
              pharmacyId: item.id,
              placeId: item.placeId,
              name: item.name,
              address: item.address,
              lat: item.lat,
              lng: item.lng,
              showWindow: false,
            },
            (phase) => {
              if (scraperState.currentItem?.id === item.id) {
                scraperState.currentItem.phase = phase;
                broadcastSse({
                  type: 'phase',
                  currentIndex: idx,
                  currentItem: scraperState.currentItem,
                });
              }
            }
          )
        );

        const foundSomething = Boolean(resData.hoursRaw || resData.phone || resData.rating != null);
        resultRecord = {
          status: resData.success ? (foundSomething ? 'updated' : 'no_details') : 'error',
          durationMs: resData.durationMs,
          phone: resData.phone || null,
          hoursRaw: resData.hoursRaw || null,
          rating: resData.rating ?? null,
          ratingCount: resData.ratingCount ?? null,
          address: resData.address || null,
          placeId: resData.placeId || item.placeId || null,
          scrapedAt: new Date().toISOString(),
        };
        savedOverride = resData.savedOverride || null;

        if (!resData.success) {
          resultRecord.error = 'Place card failed to render on Apple Maps';
          logItem = pushLog({
            pharmacyId: item.id,
            pharmacyName: item.name,
            status: 'error',
            durationMs: resData.durationMs,
            message: 'Place card did not render on Apple Maps.',
          });
        } else if (foundSomething) {
          const parts = [];
          if (resData.hoursRaw) parts.push(`Hours: ${resData.hoursRaw}`);
          if (resData.phone) parts.push(`Phone: ${resData.phone}`);
          if (resData.rating != null) parts.push(`Rating: ${resData.rating}%`);
          logItem = pushLog({
            pharmacyId: item.id,
            pharmacyName: item.name,
            status: 'updated',
            durationMs: resData.durationMs,
            message: parts.join(' | '),
          });
        } else {
          logItem = pushLog({
            pharmacyId: item.id,
            pharmacyName: item.name,
            status: 'no_details',
            durationMs: resData.durationMs,
            message: 'Apple Maps card verified — owner has not published hours, phone, or ratings.',
          });
        }
      } catch (err) {
        resultRecord = {
          status: 'error',
          error: err.message || 'Scrape error',
          scrapedAt: new Date().toISOString(),
        };
        logItem = pushLog({
          pharmacyId: item.id,
          pharmacyName: item.name,
          status: 'error',
          message: err.message || 'Failed to load Apple Maps page',
        });
      }

      scraperState.results[item.id] = resultRecord;
      scraperState.currentIndex = idx + 1;
      scraperState.currentItem = null;
      persistScraperState();

      broadcastSse({
        type: 'item_done',
        status: scraperState.status,
        currentIndex: scraperState.currentIndex,
        currentItem: null,
        stats: computeScraperStats(scraperState),
        pharmacyId: item.id,
        result: resultRecord,
        override: savedOverride,
        log: logItem,
      });

      if (pauseRequested || stopRequested || scraperState.currentIndex >= scraperState.queue.length) {
        break;
      }

      // Polite configurable delay + optional stealth jitter
      let waitMs = Math.max(200, scraperState.delayMs || 1200);
      if (scraperState.stealthJitter) {
        waitMs = Math.round(waitMs * (0.75 + Math.random() * 0.55));
      }
      await new Promise((r) => setTimeout(r, waitMs));
    }
  } finally {
    workerActive = false;
    scraperState.currentItem = null;

    if (stopRequested) {
      scraperState.status = 'idle';
      pushLog({
        pharmacyId: 'system',
        pharmacyName: 'Scraper Engine',
        status: 'paused',
        message: 'Stopped by user. All scraped data has been saved safely.',
      });
      await closeSharedChrome();
    } else if (pauseRequested) {
      scraperState.status = 'paused';
      pushLog({
        pharmacyId: 'system',
        pharmacyName: 'Scraper Engine',
        status: 'paused',
        message: `Paused at #${scraperState.currentIndex} / ${scraperState.queue.length}. Ready to resume anytime.`,
      });
      await closeSharedChrome();
    } else if (scraperState.currentIndex >= scraperState.queue.length) {
      scraperState.status = 'completed';
      pushLog({
        pharmacyId: 'system',
        pharmacyName: 'Scraper Engine',
        status: 'updated',
        message: `Completed all ${scraperState.queue.length} pharmacies in queue!`,
      });
      await closeSharedChrome();
    }

    persistScraperState();
    broadcastSse({
      type: 'status',
      status: scraperState.status,
      currentIndex: scraperState.currentIndex,
      currentItem: null,
      stats: computeScraperStats(scraperState),
      logs: scraperState.logs.slice(-10),
    });
  }
}

/**
 * Get persisted scraped pharmacy overrides (phone, hours, ratings fetched from Apple Maps)
 */
app.get('/api/scraped-overrides', (req, res) => {
  return res.json({ overrides: loadScrapedOverrides() });
});

/**
 * Single pharmacy Apple Maps scrape endpoint (used by Detail Card & single-row Scrape button)
 */
app.post('/api/scrape-apple-maps-place', async (req, res) => {
  const body = req.body || {};
  const { pharmacyId, url, placeId, name, lat, lng, showWindow } = body;

  if (!url && !placeId && (!name || lat == null || lng == null)) {
    return res.status(400).json({ error: 'url, placeId, or pharmacy coordinates/name required' });
  }

  console.log(`[${new Date().toISOString()}] 🌐 Single scrape for: ${name || placeId}`);

  try {
    const data = await withChromeLock(() => scrapeAppleMapsPlaceCore(body));

    // Also reflect in scraperState.results & logs so Scraper Center stays synchronized
    if (pharmacyId) {
      const foundSomething = Boolean(data.hoursRaw || data.phone || data.rating != null);
      scraperState.results[pharmacyId] = {
        status: data.success ? (foundSomething ? 'updated' : 'no_details') : 'error',
        durationMs: data.durationMs,
        phone: data.phone || null,
        hoursRaw: data.hoursRaw || null,
        rating: data.rating ?? null,
        ratingCount: data.ratingCount ?? null,
        address: data.address || null,
        placeId: data.placeId || placeId || null,
        scrapedAt: new Date().toISOString(),
      };
      const logItem = pushLog({
        pharmacyId,
        pharmacyName: name || pharmacyId,
        status: scraperState.results[pharmacyId].status,
        durationMs: data.durationMs,
        message: foundSomething
          ? `[Single] ${[data.hoursRaw, data.phone, data.rating != null ? `${data.rating}%` : null].filter(Boolean).join(' | ')}`
          : '[Single] Verified on Apple Maps — no hours/phone published.',
      });
      persistScraperState();
      broadcastSse({
        type: 'item_done',
        status: scraperState.status,
        currentIndex: scraperState.currentIndex,
        currentItem: scraperState.currentItem,
        stats: computeScraperStats(scraperState),
        pharmacyId,
        result: scraperState.results[pharmacyId],
        override: data.savedOverride || null,
        log: logItem,
      });
    }

    if (!showWindow && !workerActive) {
      // Leave warm Chrome briefly or keep ready; user can scrape next pharmacy immediately in ~1.3s!
    }

    return res.json(data);
  } catch (err) {
    console.error(`[${new Date().toISOString()}] ❌ Scraper error for ${name || placeId}:`, err.message);
    return res.status(500).json({
      success: false,
      placeId: placeId || null,
      error: err.message || 'Failed to open Apple Maps in Chrome',
    });
  }
});

/**
 * Batch Scraper Endpoints (Status, SSE Stream, Start, Pause, Resume, Stop, Config, Edit, Wipe)
 */
app.get('/api/scraper/status', (req, res) => {
  return res.json({
    ...scraperState,
    stats: computeScraperStats(scraperState),
    overridesCount: Object.keys(loadScrapedOverrides()).length,
  });
});

app.get('/api/scraper/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({
    type: 'connected',
    status: scraperState.status,
    currentIndex: scraperState.currentIndex,
    currentItem: scraperState.currentItem,
    stats: computeScraperStats(scraperState),
  })}\n\n`);
  sseClients.add(res);
  const keepalive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepalive);
    }
  }, 25000);
  req.on('close', () => {
    clearInterval(keepalive);
    sseClients.delete(res);
  });
});

app.post('/api/scraper/start', async (req, res) => {
  const { items, mode = 'whole', skipAlreadyScraped = true, delayMs = 1200, stealthJitter = true } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Queue items required to start scraping.' });
  }

  // Stop any existing worker loop before resetting queue
  if (workerActive) {
    stopRequested = true;
    await new Promise((r) => setTimeout(r, 400));
  }

  const overrides = loadScrapedOverrides();
  const filteredQueue = skipAlreadyScraped
    ? items.filter((item) => {
        const ov = overrides[item.id];
        const r = scraperState.results?.[item.id];
        // Skip only if cleanly verified/scraped before (retry errors!)
        return !ov && !(r && (r.status === 'updated' || r.status === 'no_details'));
      })
    : items;

  scraperState.mode = mode;
  scraperState.delayMs = delayMs;
  scraperState.stealthJitter = stealthJitter;
  scraperState.jobStartedAt = new Date().toISOString();
  scraperState.queue = filteredQueue.map((p) => ({
    id: p.id,
    placeId: p.appleMapPlaceId || p.placeId || null,
    name: p.name,
    address: p.address || 'Lahore, Pakistan',
    lat: p.lat,
    lng: p.lng,
    zone: p.zone || 'unknown',
  }));
  scraperState.currentIndex = 0;

  if (!skipAlreadyScraped) {
    for (const p of scraperState.queue) {
      delete scraperState.results[p.id];
    }
  }

  pushLog({
    pharmacyId: 'system',
    pharmacyName: 'Scraper Engine',
    status: 'searching',
    message: `Starting ${mode} batch: ${scraperState.queue.length} pharmacies queued (delay ${delayMs}ms, jitter ${stealthJitter ? 'ON' : 'OFF'}).`,
  });

  if (scraperState.queue.length === 0) {
    scraperState.status = 'completed';
    persistScraperState();
    return res.json({ success: true, state: scraperState, stats: computeScraperStats(scraperState) });
  }

  runBatchWorker();
  return res.json({ success: true, state: scraperState, stats: computeScraperStats(scraperState) });
});

app.post('/api/scraper/pause', (req, res) => {
  pauseRequested = true;
  if (!workerActive && scraperState.status === 'running') {
    scraperState.status = 'paused';
    persistScraperState();
  }
  return res.json({ success: true, status: scraperState.status });
});

app.post('/api/scraper/resume', (req, res) => {
  if (workerActive) {
    return res.json({ success: true, status: 'running' });
  }
  if (!scraperState.queue || scraperState.currentIndex >= scraperState.queue.length) {
    return res.status(400).json({ error: 'No remaining items in paused queue.' });
  }
  pushLog({
    pharmacyId: 'system',
    pharmacyName: 'Scraper Engine',
    status: 'searching',
    message: `Resuming sequential scrape from #${scraperState.currentIndex + 1} / ${scraperState.queue.length}.`,
  });
  runBatchWorker();
  return res.json({ success: true, status: 'running' });
});

app.post('/api/scraper/stop', async (req, res) => {
  stopRequested = true;
  if (!workerActive) {
    scraperState.status = 'idle';
    scraperState.currentItem = null;
    persistScraperState();
    await closeSharedChrome();
  }
  return res.json({ success: true, status: 'idle' });
});

app.post('/api/scraper/config', (req, res) => {
  const { delayMs, stealthJitter } = req.body || {};
  if (typeof delayMs === 'number' && delayMs >= 200 && delayMs <= 15000) {
    scraperState.delayMs = delayMs;
  }
  if (typeof stealthJitter === 'boolean') {
    scraperState.stealthJitter = stealthJitter;
  }
  persistScraperState();
  return res.json({ success: true, delayMs: scraperState.delayMs, stealthJitter: scraperState.stealthJitter });
});

app.post('/api/scraper/update-pharmacy', (req, res) => {
  const { pharmacyId, updates } = req.body || {};
  if (!pharmacyId || !updates) {
    return res.status(400).json({ error: 'pharmacyId and updates required' });
  }

  const savedOverride = saveScrapedOverride(pharmacyId, {
    ...updates,
    id: pharmacyId,
    verifiedBy: 'apple_maps_scraper',
  });

  const hasInfo = Boolean(savedOverride.hoursRaw || savedOverride.phone || savedOverride.rating != null);
  scraperState.results[pharmacyId] = {
    ...(scraperState.results[pharmacyId] || {}),
    status: hasInfo ? 'updated' : 'no_details',
    phone: savedOverride.phone || null,
    hoursRaw: savedOverride.hoursRaw || null,
    rating: savedOverride.rating ?? null,
    ratingCount: savedOverride.ratingCount ?? null,
    address: savedOverride.address || null,
    scrapedAt: new Date().toISOString(),
  };

  pushLog({
    pharmacyId,
    pharmacyName: updates.name || pharmacyId,
    status: 'updated',
    message: '[Manual Edit] Updated scraped record details.',
  });
  persistScraperState();

  broadcastSse({
    type: 'item_done',
    status: scraperState.status,
    currentIndex: scraperState.currentIndex,
    currentItem: scraperState.currentItem,
    stats: computeScraperStats(scraperState),
    pharmacyId,
    result: scraperState.results[pharmacyId],
    override: savedOverride,
  });

  return res.json({ success: true, override: savedOverride });
});

app.post('/api/scraper/wipe-details', async (req, res) => {
  if (workerActive) {
    stopRequested = true;
    await new Promise((r) => setTimeout(r, 400));
  }
  await closeSharedChrome();

  atomicWriteJson(SCRAPED_OVERRIDES_PATH, {});
  scraperState = { ...DEFAULT_SCRAPER_STATE };
  atomicWriteJson(SCRAPER_STATE_PATH, scraperState);

  const discoveredPath = path.resolve(__dirname, 'discovered_pharmacies.json');
  if (fs.existsSync(discoveredPath)) {
    try {
      const list = JSON.parse(fs.readFileSync(discoveredPath, 'utf8'));
      const wiped = list.map((p) => ({
        id: p.id,
        ...(p.appleMapPlaceId ? { appleMapPlaceId: p.appleMapPlaceId } : {}),
        name: p.name,
        address: p.address || 'Lahore, Pakistan',
        lat: p.lat,
        lng: p.lng,
        hoursStatus: 'UNKNOWN',
        hoursConfidence: 'low',
        verificationStatus: 'UNVERIFIED',
        dataSource: p.dataSource || 'APPLE_MAPS_POI',
        discoveredAt: p.discoveredAt || new Date().toISOString(),
        lastUpdated: new Date().toISOString(),
        contactStatus: p.contactStatus || 'NOT_CONTACTED',
        zone: p.zone || 'unknown',
        operatingCategory: 'unknown',
        dailyHoursDuration: 0,
        isBestPharmacy: false,
        ...(p.isRecentlyAdded ? { isRecentlyAdded: true } : {}),
      }));
      atomicWriteJson(discoveredPath, wiped);
    } catch {}
  }

  broadcastSse({ type: 'wiped', status: 'idle', currentIndex: 0, stats: computeScraperStats(scraperState) });
  return res.json({ success: true });
});

app.listen(PORT, () => {
  console.log(`\n🗺️  Lahore Pharmacy Explorer - Token Server`);
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`📡 Running on: http://localhost:${PORT}`);
  console.log(`🔑 Mode: ${DEMO_MODE ? '⚠️  DEMO (no Apple credentials configured)' : '✅ LIVE (Apple MapKit JS)'}`);
  if (DEMO_MODE) {
    console.log(`\n   To enable live Apple Maps:`);
    console.log(`   1. Copy .env.example to .env`);
    console.log(`   2. Fill in APPLE_TEAM_ID, APPLE_KEY_ID`);
    console.log(`   3. Place AuthKey_*.p8 in the ./server/ directory`);
  }
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`);
});

