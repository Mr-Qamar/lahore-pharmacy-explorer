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

