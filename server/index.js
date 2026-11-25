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
const CHROME_EXECUTABLE_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function loadScrapedOverrides() {
  if (!fs.existsSync(SCRAPED_OVERRIDES_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(SCRAPED_OVERRIDES_PATH, 'utf8')) || {};
  } catch {
    return {};
  }
}

function saveScrapedOverride(pharmacyId, data) {
  if (!pharmacyId) return;
  const overrides = loadScrapedOverrides();
  overrides[pharmacyId] = {
    ...overrides[pharmacyId],
    ...data,
    scrapedAt: new Date().toISOString(),
  };
  fs.writeFileSync(SCRAPED_OVERRIDES_PATH, JSON.stringify(overrides, null, 2), 'utf8');

  // Also update matching entry inside discovered_pharmacies.json if present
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
        fs.writeFileSync(discoveredPath, JSON.stringify(updated, null, 2), 'utf8');
      }
    } catch {}
  }
}

/**
 * Get persisted scraped pharmacy overrides (phone, hours, ratings fetched from Apple Maps)
 */
app.get('/api/scraped-overrides', (req, res) => {
  return res.json({ overrides: loadScrapedOverrides() });
});

/**
 * Scrape real pharmacy info by opening Apple Maps in Google Chrome,
 * waiting for the place card to render, extracting hours/phone/ratings/address,
 * closing Apple Maps, and returning the extracted record.
 */
app.post('/api/scrape-apple-maps-place', async (req, res) => {
  const { pharmacyId, url: providedUrl, placeId, name, address, lat, lng, showWindow } = req.body || {};

  if (!providedUrl && !placeId && (!name || lat == null || lng == null)) {
    return res.status(400).json({ error: 'url, placeId, or pharmacy coordinates/name required' });
  }

  let targetUrl = providedUrl;
  if (!targetUrl) {
    if (placeId && String(placeId).length > 5) {
      const addr = encodeURIComponent(address || 'Lahore, Pakistan');
      const n = encodeURIComponent(name || '');
      targetUrl = `https://maps.apple.com/place?place-id=${encodeURIComponent(placeId)}&address=${addr}&coordinate=${lat}%2C${lng}&name=${n}`;
    } else {
      const q = encodeURIComponent(`${name} Lahore`);
      targetUrl = `https://maps.apple.com/?q=${q}&ll=${lat},${lng}&z=17`;
    }
  }

  let browser = null;
  const startedAt = Date.now();
  console.log(`[${new Date().toISOString()}] 🌐 Opening Apple Maps in Chrome for: ${name || placeId} -> ${targetUrl}`);

  try {
    browser = await puppeteer.launch({
      executablePath: CHROME_EXECUTABLE_PATH,
      headless: showWindow ? false : true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--window-size=1100,820',
      ],
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1100, height: 820 });
    await page.setUserAgent(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    );

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });

    // Wait for either place details card (#axDetails) OR search result list link if opened via ?q=
    await page
      .waitForSelector('#axDetails, .sc-place-details, a[href*="/place?place-id="]', { timeout: 14000 })
      .catch(() => {});

    // If a search results list opened instead of the place card directly, click the first matching place link
    const hasDetailsInitially = await page.$('#axDetails, .sc-place-details');
    if (!hasDetailsInitially) {
      const placeLink = await page.$('a[href*="/place?place-id="]');
      if (placeLink) {
        await placeLink.click();
        await page.waitForSelector('#axDetails, .sc-place-details', { timeout: 10000 }).catch(() => {});
      }
    }

    // Wait briefly so dynamic hours and ratings platter blocks finish rendering inside the card
    await page
      .waitForFunction(
        () => Boolean(document.querySelector('#axHours, #axDetails .sc-phone-number, .sc-ribbon-item.sc-rating')),
        { timeout: 3500 }
      )
      .catch(() => {});
    await new Promise((r) => setTimeout(r, 800));

    const scraped = await page.evaluate(() => {
      // Exact phone number
      const phoneNode = document.querySelector('#axDetails .sc-phone-number');
      let phone = phoneNode?.textContent?.trim() || null;
      if (!phone) {
        const telLink = document.querySelector('#axDetails a[href^="tel:"], a.sc-unified-action-row-item[href^="tel:"]');
        const href = telLink?.getAttribute('href');
        if (href && href.startsWith('tel:')) {
          phone = decodeURIComponent(href.replace(/^tel:/i, '')).trim();
        }
      }

      // Hours rows inside #axHours
      const hourRows = Array.from(document.querySelectorAll('#axHours .sc-hours-row')).map((row) => {
        const day = row.querySelector('.sc-day-range')?.textContent?.trim() || '';
        const rawRange = row.querySelector('.sc-hours-range')?.textContent?.trim() || '';
        // Normalize spacing like "9:00AM" -> "9:00 AM"
        const formattedRange = rawRange.replace(/(\d)(AM|PM)/gi, '$1 $2');
        const combined = `${day} ${formattedRange}`.trim();
        return combined || row.getAttribute('aria-label')?.trim() || '';
      }).filter(Boolean);

      const openingState = document.querySelector('#axHours .sc-opening-state')?.textContent?.trim() || null;
      const hoursContainerText = document.querySelector('#axHours')?.textContent?.trim() || '';

      // Place rating (only real published rating; null if none published)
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

      // Address lines
      const addrLines = Array.from(document.querySelectorAll('#axDetails .sc-address .mw-dir-label'))
        .map((el) => el.textContent?.trim())
        .filter(Boolean);

      // Canonical place URL / Place ID
      const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || window.location.href;
      const pidMatch = canonical.match(/place-id=([^&]+)/);
      const resolvedPlaceId = pidMatch ? decodeURIComponent(pidMatch[1]) : null;

      // Exact Place title inside card header (avoid page "Apple Maps" title)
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

    // Build clean normalized hours string prioritizing weekday/daily schedule first for duration parsing
    let hoursRaw = null;
    if (scraped.hourRows.length > 0) {
      // Order "Every Day" or "Mon..." rows first before "Sunday" so primary schedule parses cleanly
      const sortedRows = [...scraped.hourRows].sort((a, b) => {
        const aIsSunOnly = /^sun(day)?\b/i.test(a) ? 1 : 0;
        const bIsSunOnly = /^sun(day)?\b/i.test(b) ? 1 : 0;
        return aIsSunOnly - bIsSunOnly;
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
    console.log(
      `[${new Date().toISOString()}] ✅ Closed Apple Maps (${durationMs}ms) for ${name || placeId} | Hours: ${hoursRaw || 'Not provided'} | Phone: ${scraped.phone || 'Not provided'} | Rating: ${scraped.rating != null ? scraped.rating + '%' : 'None'}`
    );

    const hasAnyDetails = Boolean(hoursRaw || scraped.phone || scraped.rating != null || scraped.address);

    // Persist scraped fields so reload preserves genuine Apple Maps data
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
      saveScrapedOverride(pharmacyId, overrideRecord);
    }

    return res.json({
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
    });
  } catch (err) {
    console.error(`[${new Date().toISOString()}] ❌ Scraper error for ${name || placeId}:`, err.message);
    return res.status(500).json({
      success: false,
      placeId: placeId || null,
      error: err.message || 'Failed to open Apple Maps in Chrome',
    });
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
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

