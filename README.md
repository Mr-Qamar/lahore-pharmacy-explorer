# Lahore Pharmacy Coverage Explorer

A professional GIS research dashboard for mapping and analysing pharmacy distribution and 24/7 coverage across Lahore, Pakistan.

---

## Quick Start

### 1 — Install dependencies

```bash
cd lahore-pharmacy-explorer
npm install
```

### 2 — Configure environment

```bash
cp .env.example .env
```

Edit `.env` and fill in your Apple Developer credentials:

```env
APPLE_TEAM_ID=YOUR_TEAM_ID_HERE
APPLE_KEY_ID=YOUR_KEY_ID_HERE
APPLE_PRIVATE_KEY_PATH=./server/AuthKey_YOUR_KEY_ID.p8
PORT=3001
```

Place your `.p8` private key file inside the `server/` directory.

### 3 — Run the app

```bash
npm run dev
```

This starts both:
- **Backend token server** on `http://localhost:3001`
- **Frontend** on `http://localhost:5173`

Open `http://localhost:5173` in your browser.

---

## Running Without Apple Credentials (Demo Mode)

If you don't have Apple MapKit JS credentials yet, the app runs in **Demo Mode** automatically:

- A fallback SVG map replaces the live Apple Maps tiles
- 8 clearly-labelled sample pharmacies are shown
- All dashboard features (filters, analysis, import/export) work normally
- A yellow banner indicates demo mode

To enable live Apple Maps, obtain credentials from the Apple Developer portal and configure `.env`.

---

## Apple MapKit JS Credentials Setup

1. Sign in to [developer.apple.com](https://developer.apple.com)
2. Go to **Certificates, Identifiers & Profiles → Keys**
3. Create a new key — enable **MapKit JS**
4. Download the `.p8` private key (you can only download it once)
5. Note your **Key ID** and **Team ID**
6. Place the `.p8` file in `server/AuthKey_<YOUR_KEY_ID>.p8`
7. Update `.env` with your credentials

---

## Features

| Feature | Description |
|---------|-------------|
| **Apple Maps integration** | Live map with POI search using MapKit JS |
| **City-wide discovery** | Grid-based multi-area search (4×4 grid × 7 search terms) |
| **Colour-coded markers** | Green=Verified 24/7, Orange=Reported 24/7, Blue=Regular, Gray=Unknown, Red=Closed |
| **1.5 km coverage circles** | Geographic circles around each pharmacy, toggleable by type |
| **Coverage analysis** | Mode A (all) vs Mode B (24/7 only), no double-counting |
| **8 Lahore zones** | Approximate polygon boundaries for each research zone |
| **Pharmacy detail card** | Click any marker to view and edit pharmacy details |
| **Field team tracking** | Contact status: Not Contacted → Contacted → Interested → Registered |
| **CSV import** | Import bulk pharmacy data with column validation |
| **CSV export** | Export by all / 24-7 / verified / zone / not-contacted |
| **LocalStorage persistence** | All edits persist across browser sessions |
| **Demo SVG fallback** | Works without Apple credentials |

---

## Known API Limitations

### Opening Hours
Apple MapKit JS **does not expose structured opening-hour data** programmatically. The `Place` object returns `name`, `coordinate`, `formattedAddress`, and sometimes `phoneNumber`, but not hours.

**Consequence:** All pharmacies discovered via Apple Maps search will have `hoursStatus = UNKNOWN` initially. Opening hours must be:
- Manually set via the detail card edit form
- Imported via CSV with an `opening_hours` column
- Obtained from an external source (OpenStreetMap, official pharmacy registry)

### Search Result Limits
Apple Maps typically returns 10–20 results per search query. The discovery feature runs up to 128 searches (16 grid cells × 7–8 terms + POI category searches) to maximise coverage, but cannot guarantee 100% completeness.

### POI Coverage Quality
Apple Maps POI data quality varies by region. Lahore coverage is reasonable for major commercial areas but may be sparse in peripheral localities. Import from OpenStreetMap or official records to supplement.

---

## Importing Additional Data

### From OpenStreetMap

Export pharmacy data from [Overpass Turbo](https://overpass-turbo.eu/) with:

```
[out:csv(::id,name,::lat,::lon,phone,opening_hours)][timeout:60];
area["name"="Lahore"]->.a;
(
  node["amenity"="pharmacy"](area.a);
  way["amenity"="pharmacy"](area.a);
);
out center;
```

Rename columns to match the import template and use the Import tab.

### From Official Registry

If you obtain a licensed pharmacy directory from the Punjab Drug Authority (PDA), format it as CSV using the template available in the Import/Export tab.

### Manual Entry

Click the **Add Pharmacy** button (or right-click on the map in a future release) to add a pharmacy at a specific GPS coordinate.

---

## Project Structure

```
lahore-pharmacy-explorer/
├── server/
│   └── index.js          # Token server (never expose .p8 to frontend)
├── src/
│   ├── components/
│   │   ├── Header.tsx         # Stats bar
│   │   ├── Sidebar.tsx        # Filters, list, analysis, import tabs
│   │   ├── MapView.tsx        # Apple Maps + demo SVG fallback
│   │   ├── PharmacyDetail.tsx # Click-to-edit detail card
│   │   ├── PharmacyList.tsx   # Scrollable filtered pharmacy list
│   │   ├── CoverageAnalysis.tsx # Coverage stats panel
│   │   ├── ImportExport.tsx   # CSV import/export
│   │   ├── Legend.tsx         # Map legend
│   │   └── AddPharmacyModal.tsx # Manual pharmacy entry
│   ├── data/
│   │   ├── lahoreZones.ts     # Zone polygons + search grid
│   │   └── sampleData.ts      # 8 demo pharmacies
│   ├── hooks/
│   │   ├── useMapkitInit.ts   # MapKit JS initialisation
│   │   ├── usePharmacySearch.ts # City-wide discovery
│   │   └── useCSV.ts          # Import/export logic
│   ├── store/
│   │   └── pharmacyStore.ts   # Zustand global state + LocalStorage
│   ├── types/
│   │   └── index.ts           # All TypeScript types
│   └── utils/
│       └── geoUtils.ts        # Haversine, coverage, dedup, CSV mapping
├── .env.example
├── .gitignore                 # Excludes .env and *.p8
└── package.json
```

---

## Security Notes

- `.p8` private key is **never sent to the browser**
- The backend issues short-lived JWT tokens (30 min expiry)
- `.env` and `*.p8` are listed in `.gitignore`
- Never commit secrets to version control
- The token endpoint is CORS-restricted to localhost origins in development

---

## Future Database Integration

The store architecture uses a clean action/selector pattern. To replace LocalStorage with a real database:

1. Replace `persist` middleware in `pharmacyStore.ts` with API calls
2. Add `GET /api/pharmacies`, `POST /api/pharmacies`, `PATCH /api/pharmacies/:id` endpoints to `server/index.js`
3. Connect to PostgreSQL, Supabase, MongoDB or any backend of your choice

The `Pharmacy` TypeScript type in `src/types/index.ts` maps directly to a database row schema.

