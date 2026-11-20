// Interactive GIS Map View supporting official Apple MapKit JS
// with fallback/toggle to Leaflet (Dark Matter, OpenStreetMap, Satellite).

import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { usePharmacyStore } from '../store/pharmacyStore';
import { LAHORE_CENTER, LAHORE_ZONES, LAHORE_SPAN, LAHORE_BOUNDARY } from '../data/lahoreZones';
import { MARKER_COLORS, MARKER_LABELS, getPharmacyMarkerColor, computeZoneCoverageSummary, computeMeasurement } from '../utils/geoUtils';
import { usePharmacySearch } from '../hooks/usePharmacySearch';
import type { Pharmacy, LahoreZone, MeasurePoint } from '../types';
import { Layers, MapPin, Plus, Sparkles, Ruler, X, Target, Shuffle, Search, Radar, Loader2 } from 'lucide-react';

const COVERAGE_RADIUS_M = 1500; // 1.5 km geodesic radius

const TILE_PROVIDERS = {
  dark: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    className: 'dark-gis-tiles',
    maxZoom: 22,
    maxNativeZoom: 19,
  },
  streets: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 22,
    maxNativeZoom: 19,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxZoom: 22,
    maxNativeZoom: 18,
  },
};

function createLeafletMarkerIcon(p: Pharmacy, isSelected: boolean, isMatchHighlighted: boolean, isDarkMode = true): L.DivIcon {
  const isRecent = Boolean(p.isRecentlyAdded);
  const color = isRecent ? '#06b6d4' : isMatchHighlighted ? '#f59e0b' : getPharmacyMarkerColor(p, isDarkMode);
  const glyph = isRecent
    ? '⚡'
    : p.isBestPharmacy
      ? '★'
      : p.verificationStatus === 'VERIFIED_PLUS'
        ? 'V+'
        : p.verificationStatus === 'VERIFIED'
          ? '✓'
          : p.hoursStatus === 'VERIFIED_24_7'
            ? '24'
            : p.hoursStatus === 'REPORTED_24_7'
              ? '★'
              : '＋';
  const size = isRecent ? 34 : isSelected ? 32 : isMatchHighlighted ? 29 : 26;
  const half = Math.floor(size / 2);
  const isWhitePin = color === '#ffffff' || color.toLowerCase() === '#fff';
  const glyphTextColor = isWhitePin ? '#0f172a' : '#ffffff';
  const borderColor = isRecent
    ? '#22d3ee'
    : isWhitePin
      ? '#ffffff'
      : p.verificationStatus === 'VERIFIED_PLUS'
        ? '#fde047'
        : p.verificationStatus === 'VERIFIED'
          ? '#86efac'
          : isMatchHighlighted
            ? '#fde047'
            : isSelected
              ? '#fff'
              : 'rgba(255,255,255,0.85)';
  const shadow = isRecent
    ? '0 0 16px #06b6d4, 0 0 26px rgba(6,182,212,0.6)'
    : isWhitePin
      ? '0 0 10px rgba(255,255,255,0.85), 0 0 18px rgba(255,255,255,0.45)'
      : `0 0 ${isSelected || isMatchHighlighted ? '14px' : '6px'} ${color}`;
  return L.divIcon({
    className: 'custom-pharmacy-pin',
    html: `
      <div style="
        display: flex; align-items: center; justify-content: center;
        width: ${size}px; height: ${size}px;
        border-radius: 50%; background: ${color};
        border: ${isSelected ? '3px solid #38bdf8' : `2px solid ${borderColor}`};
        box-shadow: ${shadow};
        color: ${glyphTextColor}; font-size: ${isRecent ? '13px' : isSelected ? '12px' : '11px'};
        font-weight: 900; font-family: monospace; cursor: pointer;
      ">
        ${glyph}
      </div>
    `,
    iconSize: [size, size],
    iconAnchor: [half, half],
  });
}

export function MapView() {
  const leafletContainerRef = useRef<HTMLDivElement>(null);
  const appleContainerRef = useRef<HTMLDivElement>(null);

  const leafletMapRef = useRef<L.Map | null>(null);
  const appleMapRef = useRef<mapkit.Map | null>(null);
  const [isAppleMapReady, setIsAppleMapReady] = useState(false);

  const currentTileLayerRef = useRef<L.TileLayer | null>(null);
  const leafletMarkersGroupRef = useRef<L.LayerGroup | null>(null);
  const leafletMarkersMapRef = useRef<Map<string, { marker: L.Marker; pharmacy: Pharmacy }>>(new Map());
  const leafletCirclesGroupRef = useRef<L.LayerGroup | null>(null);
  const leafletCirclesMapRef = useRef<Map<string, L.Circle>>(new Map());
  const leafletZonesGroupRef = useRef<L.LayerGroup | null>(null);
  const leafletMeasureGroupRef = useRef<L.LayerGroup | null>(null);

  const appleAnnotationsRef = useRef<Map<string, mapkit.MarkerAnnotation>>(new Map());
  const appleCirclesRef = useRef<Map<string, mapkit.CircleOverlay>>(new Map());
  const applePolygonsRef = useRef<Map<string, mapkit.PolygonOverlay>>(new Map());
  const appleMeasureOverlaysRef = useRef<{ overlays: unknown[]; annotations: mapkit.MarkerAnnotation[] }>({
    overlays: [],
    annotations: [],
  });

  // Measure Distance State
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<MeasurePoint[]>([]);
  const isMeasuringRef = useRef(isMeasuring);
  isMeasuringRef.current = isMeasuring;

  const { searchViewport } = usePharmacySearch();
  const [isScanningApple, setIsScanningApple] = useState(false);
  const [scanResultToast, setScanResultToast] = useState<string | null>(null);

  const handleScanAppleViewport = async () => {
    if (isScanningApple) return;
    setIsScanningApple(true);
    setScanResultToast('Scanning Apple Maps for pharmacies in this visible area...');
    try {
      let cLat = LAHORE_CENTER.lat;
      let cLng = LAHORE_CENTER.lng;
      let sLat = 0.012;
      let sLng = 0.012;

      if (isApple && appleMapRef.current?.region) {
        cLat = appleMapRef.current.region.center.latitude;
        cLng = appleMapRef.current.region.center.longitude;
        sLat = appleMapRef.current.region.span.latitudeDelta;
        sLng = appleMapRef.current.region.span.longitudeDelta;
      } else if (leafletMapRef.current) {
        const center = leafletMapRef.current.getCenter();
        const bounds = leafletMapRef.current.getBounds();
        cLat = center.lat;
        cLng = center.lng;
        sLat = bounds.getNorth() - bounds.getSouth();
        sLng = bounds.getEast() - bounds.getWest();
      }

      const added = await searchViewport(cLat, cLng, sLat, sLng);
      setScanResultToast(
        added > 0
          ? `✅ Found & added ${added} registered pharmacies from Apple Maps in this area!`
          : `Apple Maps checked: all registered pharmacies in this area are already loaded.`
      );
      setTimeout(() => setScanResultToast(null), 5000);
    } catch (e) {
      console.error(e);
      setScanResultToast('Could not complete Apple Maps scan.');
      setTimeout(() => setScanResultToast(null), 3500);
    } finally {
      setIsScanningApple(false);
    }
  };

  const handleMeasureClickRef = useRef<(pt: MeasurePoint) => void>(() => { });
  handleMeasureClickRef.current = (pt: MeasurePoint) => {
    setMeasurePoints((prev) => {
      if (prev.length >= 2) {
        return [pt];
      }
      return [...prev, pt];
    });
  };

  const {
    pharmacies,
    selectedPharmacyId,
    mapSettings,
    setMapSettings,
    mapkitStatus,
    filter,
    setFilter,
    coverageMode,
    selectPharmacy,
    hoverPharmacy,
    clearSelectedCircles,
    setAddModalCoords,
    getFilteredPharmacies,
  } = usePharmacyStore();

  const filtered = useMemo(
    () => getFilteredPharmacies(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pharmacies, filter]
  );

  const recentPharmaciesCount = useMemo(() => {
    return pharmacies.filter((p) => p.isRecentlyAdded).length;
  }, [pharmacies]);

  // ── Viewport-Based Virtualized Progressive Rendering ──
  // Only render markers and circles within the visible screen (+ 35% margin).
  // Eliminates white-screen buffer freeze and keeps tile rendering instant at 60fps!
  const [viewport, setViewport] = useState<{
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
    zoomSpan: number;
  } | null>(null);

  const visiblePharmacies = useMemo(() => {
    if (!viewport) return filtered;

    const inView = filtered.filter(
      (p) =>
        p.lat >= viewport.minLat &&
        p.lat <= viewport.maxLat &&
        p.lng >= viewport.minLng &&
        p.lng <= viewport.maxLng
    );

    // Selected pharmacy is always kept in view
    if (selectedPharmacyId && !inView.some((p) => p.id === selectedPharmacyId)) {
      const selected = pharmacies.find((p) => p.id === selectedPharmacyId);
      if (selected) inView.push(selected);
    }

    return inView;
  }, [filtered, viewport, selectedPharmacyId, pharmacies]);

  const totalInScope = useMemo(() => {
    return pharmacies.filter((p) => {
      if (filter.hoursStatus.length > 0 && !filter.hoursStatus.includes(p.hoursStatus)) return false;
      if (filter.verificationStatus.length > 0 && !filter.verificationStatus.includes(p.verificationStatus)) return false;
      if (filter.contactStatus.length > 0 && !filter.contactStatus.includes(p.contactStatus)) return false;
      if (filter.zone !== 'all' && p.zone !== filter.zone) return false;
      if (filter.searchQuery) {
        const q = filter.searchQuery.toLowerCase();
        if (!p.name.toLowerCase().includes(q) && !p.address.toLowerCase().includes(q)) return false;
      }
      return true;
    }).length;
  }, [pharmacies, filter.hoursStatus, filter.verificationStatus, filter.contactStatus, filter.zone, filter.searchQuery]);

  const sparseHiddenCount = Math.max(0, totalInScope - filtered.length);

  const getCircleTargets = () => {
    // Only render coverage circles for visible pharmacies + individually pinned circles
    const visibleIds = new Set(visiblePharmacies.map((p) => p.id));
    const base = filtered.filter((p) => visibleIds.has(p.id) || mapSettings.selectedPharmacyIds.has(p.id));

    if (filter.sparseCoverageFilter || mapSettings.showCoverageCircles) {
      if (mapSettings.coverageCircleMode === 'verified_247') {
        return base.filter(
          (p) =>
            p.hoursStatus === 'VERIFIED_24_7' ||
            p.hoursStatus === 'REPORTED_24_7' ||
            mapSettings.selectedPharmacyIds.has(p.id)
        );
      }
      if (mapSettings.coverageCircleMode === 'selected') {
        return base.filter((p) => mapSettings.selectedPharmacyIds.has(p.id));
      }
      return base;
    }
    if (mapSettings.selectedPharmacyIds.size > 0) {
      return base.filter((p) => mapSettings.selectedPharmacyIds.has(p.id));
    }
    return [];
  };
  const isApple = mapSettings.mapProvider === 'apple';

  const zoneSummary = useMemo(
    () =>
      filter.zone !== 'all'
        ? computeZoneCoverageSummary(filter.zone, pharmacies, coverageMode)
        : null,
    [filter.zone, pharmacies, coverageMode]
  );

  const isSearchActive = filter.searchQuery.trim().length > 0;
  const matchingZoneIds = new Set(isSearchActive ? filtered.map((p) => p.zone) : []);
  const matchingZoneKey = Array.from(matchingZoneIds).sort().join(',');

  const fitSearchResults = () => {
    if (filtered.length === 0) return;
    let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
    for (const p of filtered) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    if (isApple && appleMapRef.current && window.mapkit) {
      const cLat = (minLat + maxLat) / 2;
      const cLng = (minLng + maxLng) / 2;
      const dLat = Math.max((maxLat - minLat) * 1.4, 0.03);
      const dLng = Math.max((maxLng - minLng) * 1.4, 0.03);
      appleMapRef.current.setRegionAnimated(
        new window.mapkit.CoordinateRegion(
          new window.mapkit.Coordinate(cLat, cLng),
          new window.mapkit.CoordinateSpan(dLat, dLng)
        ),
        true
      );
    } else if (leafletMapRef.current) {
      leafletMapRef.current.fitBounds(
        [[minLat, minLng], [maxLat, maxLng]],
        { padding: [50, 50], maxZoom: 15, animate: true }
      );
    }
  };

  const measureResult = measurePoints.length === 2
    ? computeMeasurement(measurePoints[0], measurePoints[1])
    : null;

  // ── Leaflet Map Setup ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!leafletContainerRef.current) return;
    if (leafletMapRef.current) return;

    // Restrict map to Lahore bounds only — prevents loading tiles outside Lahore
    const lahoreBounds = L.latLngBounds(
      [31.30, 74.08],  // southwest corner
      [31.72, 74.58],  // northeast corner
    );

    const map = L.map(leafletContainerRef.current, {
      center: [LAHORE_CENTER.lat, LAHORE_CENTER.lng],
      zoom: 12,
      minZoom: 11,
      maxZoom: 22,
      maxBounds: lahoreBounds,
      maxBoundsViscosity: 1.0,
      zoomControl: true,
      attributionControl: false,
    });

    const initialConfig = TILE_PROVIDERS[mapSettings.tileLayer] || TILE_PROVIDERS.dark;
    const tileLayer = L.tileLayer(initialConfig.url, initialConfig).addTo(map);
    currentTileLayerRef.current = tileLayer;

    leafletCirclesGroupRef.current = L.layerGroup().addTo(map);
    leafletZonesGroupRef.current = L.layerGroup().addTo(map);
    leafletMarkersGroupRef.current = L.layerGroup().addTo(map);
    leafletMeasureGroupRef.current = L.layerGroup().addTo(map);

    leafletMapRef.current = map;

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (isMeasuringRef.current) {
        handleMeasureClickRef.current({
          lat: e.latlng.lat,
          lng: e.latlng.lng,
          name: `Map Point (${e.latlng.lat.toFixed(4)}, ${e.latlng.lng.toFixed(4)})`,
        });
        return;
      }
      selectPharmacy(null);
    });
    map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      setAddModalCoords({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    const updateLeafletViewport = () => {
      try {
        const b = map.getBounds().pad(0.35);
        const zoom = map.getZoom();
        const approxSpan = 0.5 / Math.pow(2, Math.max(0, zoom - 11));
        setViewport({
          minLat: b.getSouth(),
          maxLat: b.getNorth(),
          minLng: b.getWest(),
          maxLng: b.getEast(),
          zoomSpan: approxSpan,
        });
      } catch { }
    };

    map.on('moveend zoomend', updateLeafletViewport);
    setTimeout(updateLeafletViewport, 150);

    return () => {
      map.remove();
      leafletMapRef.current = null;
    };
  }, []);

  // Update Leaflet tile layer
  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map) return;
    if (currentTileLayerRef.current) map.removeLayer(currentTileLayerRef.current);
    const config = TILE_PROVIDERS[mapSettings.tileLayer] || TILE_PROVIDERS.dark;
    const newTile = L.tileLayer(config.url, config).addTo(map);
    currentTileLayerRef.current = newTile;
    newTile.bringToBack();
  }, [mapSettings.tileLayer]);

  // Leaflet Zones & Default Overall Lahore Boundary
  useEffect(() => {
    const group = leafletZonesGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // Always draw overall Lahore administrative city boundary (red dashed line like Google Maps)
    const cityLatLngs = LAHORE_BOUNDARY.map(([lng, lat]) => [lat, lng] as [number, number]);
    const cityBoundary = L.polygon(cityLatLngs, {
      color: '#ef4444',
      weight: 2,
      opacity: 0.9,
      fillColor: '#ef4444',
      fillOpacity: 0.01,
      dashArray: '5, 5',
      interactive: false,
    });
    group.addLayer(cityBoundary);

    if (!mapSettings.showZones) return;

    const selectedZoneId = filter.zone;

    for (const zone of LAHORE_ZONES) {
      const hasSearchMatch = isSearchActive && matchingZoneIds.has(zone.id);
      const isCurrent = selectedZoneId === zone.id || (selectedZoneId === 'all' && hasSearchMatch);
      const isAll = selectedZoneId === 'all' && !isSearchActive;
      const latLngs = zone.polygon.map(([lng, lat]) => [lat, lng] as [number, number]);
      const polygon = L.polygon(latLngs, {
        color: zone.color,
        weight: isCurrent ? 2.5 : isAll ? 1.2 : 0.8,
        opacity: isCurrent ? 0.95 : isAll ? 0.55 : 0.18,
        fillColor: zone.color,
        fillOpacity: isCurrent ? 0.14 : isAll ? 0.04 : 0.01,
        dashArray: '4, 4',
      });
      polygon.bindTooltip(
        `<div class="text-[11px] font-bold text-white">${zone.name}</div><div class="text-[10px] text-gray-300">${zone.description}</div>`,
        { sticky: true, className: 'gis-zone-tooltip' }
      );
      group.addLayer(polygon);
    }
  }, [mapSettings.showZones, filter.zone, isSearchActive, matchingZoneKey]);

  // Leaflet Circles (Keyed Diffing)
  useEffect(() => {
    const group = leafletCirclesGroupRef.current;
    if (!group) return;
    const circlesMap = leafletCirclesMapRef.current;
    const targets = getCircleTargets();
    const targetIds = new Set(targets.map((p) => p.id));
    const isDarkMode = mapSettings.tileLayer === 'dark';

    // Remove old circles
    for (const [id, circle] of circlesMap.entries()) {
      if (!targetIds.has(id)) {
        group.removeLayer(circle);
        circlesMap.delete(id);
      }
    }

    // Add or update circles with prominent white edges in dark mode
    for (const p of targets) {
      const color = MARKER_COLORS[p.hoursStatus];
      const is247 = p.hoursStatus === 'VERIFIED_24_7';
      const strokeColor = isDarkMode ? '#ffffff' : color;
      const strokeOpacity = isDarkMode ? 0.95 : 0.65;
      const weight = isDarkMode ? 2.5 : (is247 ? 1.8 : 1.2);

      if (circlesMap.has(p.id)) {
        const circle = circlesMap.get(p.id)!;
        circle.setStyle({
          color: strokeColor,
          weight,
          opacity: strokeOpacity,
          fillColor: color,
          fillOpacity: mapSettings.coverageOpacity,
        });
      } else {
        const circle = L.circle([p.lat, p.lng], {
          radius: COVERAGE_RADIUS_M,
          color: strokeColor,
          weight,
          opacity: strokeOpacity,
          fillColor: color,
          fillOpacity: mapSettings.coverageOpacity,
          interactive: false,
        });
        group.addLayer(circle);
        circlesMap.set(p.id, circle);
      }
    }
  }, [visiblePharmacies, filter.sparseCoverageFilter, mapSettings.showCoverageCircles, mapSettings.coverageCircleMode, mapSettings.coverageOpacity, mapSettings.selectedPharmacyIds, mapSettings.tileLayer]);

  // Leaflet Markers (All pharmacies loaded upfront with keyed diffing)
  useEffect(() => {
    const group = leafletMarkersGroupRef.current;
    if (!group) return;
    const markersMap = leafletMarkersMapRef.current;
    const targetPharmacies = mapSettings.showMarkers ? filtered : [];
    const targetIds = new Set(targetPharmacies.map((p) => p.id));
    const showPermanentSearchLabels = isSearchActive && filtered.length <= 45;
    const currentSelectedId = usePharmacyStore.getState().selectedPharmacyId;
    const isDarkMode = mapSettings.tileLayer === 'dark';

    // 1. Remove markers that are filtered out
    for (const [id, entry] of markersMap.entries()) {
      if (!targetIds.has(id)) {
        group.removeLayer(entry.marker);
        markersMap.delete(id);
      }
    }

    // 2. Add or update all pharmacy markers
    for (const p of targetPharmacies) {
      const isSelected = p.id === currentSelectedId;
      const isMatchHighlighted = isSearchActive;
      const icon = createLeafletMarkerIcon(p, isSelected, isMatchHighlighted, isDarkMode);

      if (markersMap.has(p.id)) {
        const entry = markersMap.get(p.id)!;
        entry.marker.setIcon(icon);
      } else {
        const zName = LAHORE_ZONES.find((z) => z.id === p.zone)?.name || 'Lahore';
        const marker = L.marker([p.lat, p.lng], { icon });
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          if (isMeasuringRef.current) {
            handleMeasureClickRef.current({
              lat: p.lat,
              lng: p.lng,
              name: p.name,
              address: p.address,
              pharmacyId: p.id,
            });
            return;
          }
          selectPharmacy(p.id);
        });
        marker.on('mouseover', () => hoverPharmacy(p.id));
        marker.on('mouseout', () => hoverPharmacy(null));
        marker.bindTooltip(
          `<div class="font-bold text-xs">${p.name}</div>
           <div class="text-[10px] text-amber-300 font-medium">${zName}</div>
           <div class="text-[10px] text-gray-400">${MARKER_LABELS[p.hoursStatus]} • ${p.address || 'Lahore'}</div>`,
          {
            direction: 'top',
            offset: [0, -14],
            permanent: showPermanentSearchLabels,
            className: 'gis-marker-tooltip',
          }
        );
        group.addLayer(marker);
        markersMap.set(p.id, { marker, pharmacy: p });
      }
    }
  }, [filtered, mapSettings.showMarkers, selectPharmacy, hoverPharmacy, isSearchActive, mapSettings.tileLayer]);

  // Update only the selected Leaflet marker icon without rebuilding all 1,376 markers
  const prevSelectedLeafletIdRef = useRef<string | null>(null);
  useEffect(() => {
    const prevId = prevSelectedLeafletIdRef.current;
    const isDarkMode = mapSettings.tileLayer === 'dark';
    if (prevId && prevId !== selectedPharmacyId) {
      const prevEntry = leafletMarkersMapRef.current.get(prevId);
      if (prevEntry) {
        prevEntry.marker.setIcon(createLeafletMarkerIcon(prevEntry.pharmacy, false, isSearchActive, isDarkMode));
      }
    }
    if (selectedPharmacyId) {
      const nextEntry = leafletMarkersMapRef.current.get(selectedPharmacyId);
      if (nextEntry) {
        nextEntry.marker.setIcon(createLeafletMarkerIcon(nextEntry.pharmacy, true, isSearchActive, isDarkMode));
      }
    }
    prevSelectedLeafletIdRef.current = selectedPharmacyId;
  }, [selectedPharmacyId, isSearchActive, mapSettings.tileLayer]);

  // Pan Leaflet on select
  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map || !selectedPharmacyId || isApple) return;
    const p = pharmacies.find((ph) => ph.id === selectedPharmacyId);
    if (p) map.flyTo([p.lat, p.lng], 14.5, { duration: 1.2 });
  }, [selectedPharmacyId, pharmacies, isApple]);

  // ── Invalidate Leaflet size when switching to Leaflet ─────────────────────
  useEffect(() => {
    if (!isApple && leafletMapRef.current) {
      const timer = setTimeout(() => {
        try {
          leafletMapRef.current?.invalidateSize();
        } catch { }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [isApple]);

  // ── Apple MapKit JS Setup ──────────────────────────────────────────────────
  useEffect(() => {
    let unmounted = false;
    let timer: NodeJS.Timeout | null = null;

    const tryInitAppleMap = () => {
      if (unmounted || !appleContainerRef.current) return;
      if (appleMapRef.current) {
        setIsAppleMapReady(true);
        return;
      }
      if (typeof window === 'undefined' || !window.mapkit || typeof window.mapkit.Map !== 'function') return;

      try {
        const initialScheme = mapSettings.appleColorScheme === 'light'
          ? (window.mapkit.Map.ColorSchemes?.Light || 'light')
          : (window.mapkit.Map.ColorSchemes?.Dark || 'dark');

        const appleMap = new window.mapkit.Map(appleContainerRef.current, {
          center: new window.mapkit.Coordinate(LAHORE_CENTER.lat, LAHORE_CENTER.lng),
          region: new window.mapkit.CoordinateRegion(
            new window.mapkit.Coordinate(LAHORE_CENTER.lat, LAHORE_CENTER.lng),
            new window.mapkit.CoordinateSpan(LAHORE_SPAN.latDelta, LAHORE_SPAN.lngDelta)
          ),
          colorScheme: initialScheme as any,
          showsCompass: window.mapkit.FeatureVisibility.Adaptive,
          showsZoomControl: true,
          showsMapTypeControl: true,
          showsPointsOfInterest: true,
          pointOfInterestFilter: window.mapkit.PointOfInterestFilter?.filterIncludingAllCategories,
          isScrollEnabled: true,
          isZoomEnabled: true,
          mapType: window.mapkit.Map.MapTypes.Standard,
        });

        if (
          typeof window.mapkit.CameraZoomRange === 'function' &&
          typeof appleMap.setCameraZoomRangeAnimated === 'function'
        ) {
          try {
            // minCameraDistance: 15 meters allows extreme street and building zoom just like maps.apple.com!
            // maxCameraDistance: 48,000 meters keeps view focused strictly inside Lahore city
            const zoomRange = new window.mapkit.CameraZoomRange(15, 48000);
            appleMap.setCameraZoomRangeAnimated(zoomRange, false);
          } catch (e) {
            console.warn('Camera zoom range notice:', e);
          }
        }

        // Restrict camera boundary strictly to Lahore
        if (typeof window.mapkit.CoordinateRegion === 'function' && typeof window.mapkit.CameraBoundary === 'function') {
          try {
            const lahoreBoundaryRegion = new window.mapkit.CoordinateRegion(
              new window.mapkit.Coordinate(LAHORE_CENTER.lat, LAHORE_CENTER.lng),
              new window.mapkit.CoordinateSpan(0.48, 0.52)
            );
            appleMap.cameraBoundary = new window.mapkit.CameraBoundary(lahoreBoundaryRegion);
          } catch (e) {
            console.warn('Camera boundary notice:', e);
          }
        }

        appleMapRef.current = appleMap;
        setIsAppleMapReady(true);

        // Enable right-click anywhere on Apple Maps to add a pharmacy
        const container = appleContainerRef.current;
        const handleAppleContextMenu = (e: MouseEvent) => {
          e.preventDefault();
          if (appleMap && typeof appleMap.convertPointOnPageToCoordinate === 'function') {
            try {
              const domPoint = new DOMPoint(e.pageX, e.pageY);
              const coord = appleMap.convertPointOnPageToCoordinate(domPoint);
              if (coord) {
                setAddModalCoords({ lat: coord.latitude, lng: coord.longitude });
              }
            } catch (err) {
              console.warn('Apple context menu error:', err);
            }
          }
        };
        container?.addEventListener('contextmenu', handleAppleContextMenu);

        appleMap.addEventListener('single-tap', (e: unknown) => {
          if (isMeasuringRef.current) {
            const evt = e as { pointOnPage?: DOMPoint };
            if (evt?.pointOnPage && typeof appleMap.convertPointOnPageToCoordinate === 'function') {
              try {
                const coord = appleMap.convertPointOnPageToCoordinate(evt.pointOnPage);
                handleMeasureClickRef.current({
                  lat: coord.latitude,
                  lng: coord.longitude,
                  name: `Map Point (${coord.latitude.toFixed(4)}, ${coord.longitude.toFixed(4)})`,
                });
              } catch { }
            }
            return;
          }
          selectPharmacy(null);
        });

        // ── Viewport tracking: dynamically render only the area in focus ──
        const updateAppleViewport = () => {
          if (!appleMap?.region) return;
          const { center, span } = appleMap.region;
          const padLat = span.latitudeDelta * 0.35;
          const padLng = span.longitudeDelta * 0.35;
          setViewport({
            minLat: center.latitude - (span.latitudeDelta / 2 + padLat),
            maxLat: center.latitude + (span.latitudeDelta / 2 + padLat),
            minLng: center.longitude - (span.longitudeDelta / 2 + padLng),
            maxLng: center.longitude + (span.longitudeDelta / 2 + padLng),
            zoomSpan: span.latitudeDelta,
          });
        };

        appleMap.addEventListener('region-change-end', updateAppleViewport);
        appleMap.addEventListener('scroll', updateAppleViewport);
        setTimeout(updateAppleViewport, 200);
      } catch (err) {
        console.warn('Apple MapKit mount retry notice:', err);
      }
    };

    tryInitAppleMap();

    // In case mapkit.js was still loading asynchronously from the Apple CDN
    if (!appleMapRef.current) {
      timer = setInterval(() => {
        if (appleMapRef.current) {
          setIsAppleMapReady(true);
          if (timer) clearInterval(timer);
          return;
        }
        tryInitAppleMap();
      }, 150);
    }

    return () => {
      unmounted = true;
      if (timer) clearInterval(timer);
      setIsAppleMapReady(false);
      appleMapRef.current = null;
    };
  }, [mapkitStatus.mode, isApple]);

  // Apple MapKit Theme Sync (Dark / Light)
  useEffect(() => {
    const map = appleMapRef.current;
    if (!map || !window.mapkit) return;
    try {
      const scheme = mapSettings.appleColorScheme === 'light'
        ? (window.mapkit.Map.ColorSchemes?.Light || 'light')
        : (window.mapkit.Map.ColorSchemes?.Dark || 'dark');
      (map as any).colorScheme = scheme;
    } catch (e) {
      console.warn('Apple colorScheme notice:', e);
    }
  }, [mapSettings.appleColorScheme, isAppleMapReady]);

  // Apple MapKit Zones & Default Overall Lahore Boundary Sync
  useEffect(() => {
    const map = appleMapRef.current;
    if (!map || !window.mapkit) return;

    // Remove old polygons
    for (const [, poly] of applePolygonsRef.current) {
      try {
        map.removeOverlay(poly);
      } catch { }
    }
    applePolygonsRef.current.clear();

    // Always draw overall Lahore administrative city boundary (red outline like Google Maps)
    try {
      const cityCoords = LAHORE_BOUNDARY.map(([lng, lat]) => new window.mapkit.Coordinate(lat, lng));
      const cityPoly = new window.mapkit.PolygonOverlay([cityCoords]);
      cityPoly.style = new window.mapkit.Style({
        strokeColor: '#ef4444',
        strokeOpacity: 0.9,
        lineWidth: 2,
        lineDash: [5, 5],
        fillColor: '#ef4444',
        fillOpacity: 0.01,
      });
      map.addOverlay(cityPoly);
      applePolygonsRef.current.set('__lahore_city_boundary__', cityPoly);
    } catch (e) {
      console.warn('City boundary notice:', e);
    }

    if (!mapSettings.showZones) return;

    const selectedZoneId = filter.zone;
    // When a specific zone is selected, only render that zone's boundary for maximum performance
    const zonesToDraw = selectedZoneId !== 'all'
      ? LAHORE_ZONES.filter((z) => z.id === selectedZoneId)
      : LAHORE_ZONES;

    for (const zone of zonesToDraw) {
      try {
        const hasSearchMatch = isSearchActive && matchingZoneIds.has(zone.id);
        const isCurrent = selectedZoneId === zone.id || (selectedZoneId === 'all' && hasSearchMatch);
        const isAll = selectedZoneId === 'all' && !isSearchActive;
        const coords = zone.polygon.map(([lng, lat]) => new window.mapkit.Coordinate(lat, lng));
        const polygon = new window.mapkit.PolygonOverlay([coords]);
        polygon.style = new window.mapkit.Style({
          strokeColor: zone.color,
          strokeOpacity: isCurrent ? 0.95 : isAll ? 0.55 : 0.18,
          lineWidth: isCurrent ? 2.5 : isAll ? 1.2 : 0.8,
          lineDash: [4, 4],
          fillColor: zone.color,
          fillOpacity: isCurrent ? 0.14 : isAll ? 0.04 : 0.01,
        });
        map.addOverlay(polygon);
        applePolygonsRef.current.set(zone.id, polygon);
      } catch (e) {
        console.warn('Zone polygon notice:', e);
      }
    }
  }, [mapSettings.showZones, filter.zone, mapkitStatus.mode, isSearchActive, matchingZoneKey, isAppleMapReady]);

  // Apple MapKit Circles Sync (Keyed Diffing against visiblePharmacies)
  useEffect(() => {
    const map = appleMapRef.current;
    if (!map || !window.mapkit) return;

    const circlesMap = appleCirclesRef.current;
    const circleTargets = getCircleTargets();
    const targetIds = new Set(circleTargets.map((p) => p.id));
    const isDarkMode = mapSettings.appleColorScheme !== 'light';

    // 1. Remove out-of-scope circles
    for (const [id, circ] of circlesMap.entries()) {
      if (!targetIds.has(id)) {
        try {
          map.removeOverlay(circ);
        } catch { }
        circlesMap.delete(id);
      }
    }

    // 2. Add or update in-scope circles with prominent white edges in dark mode
    for (const p of circleTargets) {
      const color = MARKER_COLORS[p.hoursStatus];
      const strokeColor = isDarkMode ? '#ffffff' : color;
      const strokeOpacity = isDarkMode ? 0.95 : 0.65;
      const lineWidth = isDarkMode ? 2.5 : (p.hoursStatus === 'VERIFIED_24_7' ? 2 : 1.2);

      if (circlesMap.has(p.id)) {
        const circle = circlesMap.get(p.id)!;
        circle.style = new window.mapkit.Style({
          strokeColor,
          strokeOpacity,
          lineWidth,
          fillColor: color,
          fillOpacity: mapSettings.coverageOpacity,
        });
      } else {
        const coord = new window.mapkit.Coordinate(p.lat, p.lng);
        const circle = new window.mapkit.CircleOverlay(coord, COVERAGE_RADIUS_M);
        circle.style = new window.mapkit.Style({
          strokeColor,
          strokeOpacity,
          lineWidth,
          fillColor: color,
          fillOpacity: mapSettings.coverageOpacity,
        });
        map.addOverlay(circle);
        circlesMap.set(p.id, circle);
      }
    }
  }, [visiblePharmacies, filter.sparseCoverageFilter, mapSettings.showCoverageCircles, mapSettings.coverageCircleMode, mapSettings.coverageOpacity, mapSettings.selectedPharmacyIds, mapkitStatus.mode, isAppleMapReady, mapSettings.appleColorScheme]);

  // Apple MapKit Markers Sync (All pharmacies loaded upfront with keyed diffing)
  useEffect(() => {
    const map = appleMapRef.current;
    if (!map || !window.mapkit) return;

    const annotsMap = appleAnnotationsRef.current;
    const targetPharmacies = mapSettings.showMarkers ? filtered : [];
    const targetIds = new Set(targetPharmacies.map((p) => p.id));
    const showSearchTitles = isSearchActive && filtered.length <= 60;
    const isDarkMode = mapSettings.appleColorScheme !== 'light';

    // 1. Remove markers that are filtered out
    for (const [id, annot] of annotsMap.entries()) {
      if (!targetIds.has(id)) {
        try {
          map.removeAnnotation(annot);
        } catch { }
        annotsMap.delete(id);
      }
    }

    // 2. Add or update all pharmacy markers
    for (const p of targetPharmacies) {
      const isRecent = Boolean(p.isRecentlyAdded);
      const glyph = isRecent
        ? '⚡'
        : p.isBestPharmacy
          ? '★'
          : p.verificationStatus === 'VERIFIED_PLUS'
            ? '★'
            : p.verificationStatus === 'VERIFIED'
              ? '✓'
              : p.hoursStatus === 'VERIFIED_24_7'
                ? '24'
                : p.hoursStatus === 'REPORTED_24_7'
                  ? '★'
                  : '＋';
      const zName = LAHORE_ZONES.find((z) => z.id === p.zone)?.name || 'Lahore';
      const pinColor = isRecent ? '#06b6d4' : (isSearchActive ? '#f59e0b' : getPharmacyMarkerColor(p, isDarkMode));
      const isWhitePin = pinColor === '#ffffff' || pinColor.toLowerCase() === '#fff';
      const glyphColor = isWhitePin ? '#0f172a' : '#ffffff';

      if (annotsMap.has(p.id)) {
        const annot = annotsMap.get(p.id)!;
        if (annot.color !== pinColor) {
          annot.color = pinColor;
        }
        if (annot.glyphColor !== glyphColor) {
          annot.glyphColor = glyphColor;
        }
      } else {
        const coord = new window.mapkit.Coordinate(p.lat, p.lng);
        const annot = new window.mapkit.MarkerAnnotation(coord, {
          title: isRecent ? `⚡ NEW: ${p.name}` : p.name,
          subtitle: isSearchActive ? `${zName} • ${p.address}` : p.address,
          color: pinColor,
          glyphColor: glyphColor,
          glyphText: glyph,
          titleVisibility: (showSearchTitles || isRecent) ? window.mapkit.FeatureVisibility.Visible : window.mapkit.FeatureVisibility.Hidden,
          subtitleVisibility: window.mapkit.FeatureVisibility.Hidden,
          calloutEnabled: true,
        });

        annot.addEventListener('select', () => {
          if (isMeasuringRef.current) {
            handleMeasureClickRef.current({
              lat: p.lat,
              lng: p.lng,
              name: p.name,
              address: p.address,
              pharmacyId: p.id,
            });
            setTimeout(() => {
              try { annot.selected = false; } catch { }
            }, 50);
            return;
          }
          if (usePharmacyStore.getState().selectedPharmacyId !== p.id) {
            selectPharmacy(p.id);
          }
        });

        map.addAnnotation(annot);
        annotsMap.set(p.id, annot);

        // Attach hover interactions safely
        setTimeout(() => {
          if (annot?.element) {
            annot.element.style.cursor = 'pointer';
            annot.element.title = `${p.name} • ${MARKER_LABELS[p.hoursStatus]}`;
            annot.element.addEventListener('mouseenter', () => {
              try {
                annot.titleVisibility = window.mapkit.FeatureVisibility.Visible;
              } catch { }
              hoverPharmacy(p.id);
            });
            annot.element.addEventListener('mouseleave', () => {
              try {
                if (!showSearchTitles) {
                  annot.titleVisibility = window.mapkit.FeatureVisibility.Hidden;
                }
              } catch { }
              hoverPharmacy(null);
            });
          }
        }, 80);
      }
    }
  }, [filtered, mapSettings.showMarkers, mapkitStatus.mode, selectPharmacy, hoverPharmacy, isSearchActive, isAppleMapReady, mapSettings.appleColorScheme]);

  // Sync selected annotation state without re-creating all annotations
  useEffect(() => {
    if (!appleMapRef.current || !window.mapkit) return;
    for (const [id, annot] of appleAnnotationsRef.current) {
      if (id === selectedPharmacyId && !annot.selected) {
        annot.selected = true;
      } else if (id !== selectedPharmacyId && annot.selected) {
        annot.selected = false;
      }
    }
  }, [selectedPharmacyId]);

  // Pan Apple Map on select
  useEffect(() => {
    const map = appleMapRef.current;
    if (!map || !selectedPharmacyId || !window.mapkit || !isApple) return;
    const p = pharmacies.find((ph) => ph.id === selectedPharmacyId);
    if (p) {
      map.setCenterAnimated(new window.mapkit.Coordinate(p.lat, p.lng), true);
    }
  }, [selectedPharmacyId, pharmacies, isApple]);

  // Auto-fit & Highlight Zone Boundary when zone is selected
  useEffect(() => {
    const zoneId = filter.zone;

    if (zoneId === 'all') {
      setViewport({
        minLat: LAHORE_CENTER.lat - LAHORE_SPAN.latDelta / 2,
        maxLat: LAHORE_CENTER.lat + LAHORE_SPAN.latDelta / 2,
        minLng: LAHORE_CENTER.lng - LAHORE_SPAN.lngDelta / 2,
        maxLng: LAHORE_CENTER.lng + LAHORE_SPAN.lngDelta / 2,
        zoomSpan: LAHORE_SPAN.latDelta,
      });

      if (isApple && appleMapRef.current && window.mapkit) {
        appleMapRef.current.setRegionAnimated(
          new window.mapkit.CoordinateRegion(
            new window.mapkit.Coordinate(LAHORE_CENTER.lat, LAHORE_CENTER.lng),
            new window.mapkit.CoordinateSpan(LAHORE_SPAN.latDelta, LAHORE_SPAN.lngDelta)
          ),
          true
        );
      } else if (leafletMapRef.current) {
        leafletMapRef.current.flyTo([LAHORE_CENTER.lat, LAHORE_CENTER.lng], 12, { duration: 1.2 });
      }
      return;
    }

    const zone = LAHORE_ZONES.find((z) => z.id === zoneId);
    if (!zone) return;

    // Calculate bounding box coordinates
    let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
    for (const [lng, lat] of zone.polygon) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }

    const centerLat = (minLat + maxLat) / 2;
    const centerLng = (minLng + maxLng) / 2;
    const latDelta = Math.max((maxLat - minLat) * 1.5, 0.045);
    const lngDelta = Math.max((maxLng - minLng) * 1.5, 0.045);

    // Immediately update viewport for instantaneous progressive rendering
    setViewport({
      minLat: minLat - 0.015,
      maxLat: maxLat + 0.015,
      minLng: minLng - 0.015,
      maxLng: maxLng + 0.015,
      zoomSpan: latDelta,
    });

    if (isApple && appleMapRef.current && window.mapkit) {
      const center = new window.mapkit.Coordinate(centerLat, centerLng);
      const span = new window.mapkit.CoordinateSpan(latDelta, lngDelta);
      appleMapRef.current.setRegionAnimated(new window.mapkit.CoordinateRegion(center, span), true);
    } else if (leafletMapRef.current) {
      leafletMapRef.current.fitBounds(
        [[minLat, minLng], [maxLat, maxLng]],
        { padding: [50, 50], maxZoom: 14, animate: true }
      );
    }
  }, [filter.zone, isApple]);

  // ── Measurement Line & Points Sync (Leaflet + Apple Maps) ─────────────────
  useEffect(() => {
    // 1. Update Leaflet Measurement Layer
    const lGroup = leafletMeasureGroupRef.current;
    if (lGroup) {
      lGroup.clearLayers();
      measurePoints.forEach((pt, idx) => {
        const isFirst = idx === 0;
        const pinIcon = L.divIcon({
          className: 'custom-measure-pin',
          html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:${isFirst ? '#06b6d4' : '#f43f5e'};border:2px solid #fff;color:#fff;font-weight:bold;font-size:12px;box-shadow:0 0 12px rgba(0,0,0,0.6);">${isFirst ? 'A' : 'B'}</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        const m = L.marker([pt.lat, pt.lng], { icon: pinIcon });
        if (pt.name) {
          m.bindTooltip(pt.name, { direction: 'top', offset: [0, -14] });
        }
        lGroup.addLayer(m);
      });

      if (measurePoints.length === 2 && measureResult) {
        const line = L.polyline(
          [
            [measurePoints[0].lat, measurePoints[0].lng],
            [measurePoints[1].lat, measurePoints[1].lng],
          ],
          { color: '#06b6d4', weight: 4, dashArray: '8, 6', opacity: 0.95 }
        );
        line.bindTooltip(
          `<div class="font-bold text-xs text-cyan-300">${measureResult.displacementKm} km direct</div><div class="text-[10px] text-gray-300">~${measureResult.estimatedRoadKm} km road • ~${measureResult.estimatedBikeMinutes}m</div>`,
          { permanent: true, direction: 'center', className: 'gis-marker-tooltip' }
        );
        lGroup.addLayer(line);
      }
    }

    // 2. Update Apple MapKit Measurement Layer
    const appleMap = appleMapRef.current;
    if (appleMap && window.mapkit) {
      for (const ov of appleMeasureOverlaysRef.current.overlays) {
        try { appleMap.removeOverlay(ov); } catch { }
      }
      for (const ann of appleMeasureOverlaysRef.current.annotations) {
        try { appleMap.removeAnnotation(ann); } catch { }
      }
      appleMeasureOverlaysRef.current = { overlays: [], annotations: [] };

      measurePoints.forEach((pt, idx) => {
        try {
          const isFirst = idx === 0;
          const coord = new window.mapkit.Coordinate(pt.lat, pt.lng);
          const ann = new window.mapkit.MarkerAnnotation(coord, {
            title: `${isFirst ? 'Point A' : 'Point B'}: ${pt.name || 'Selected Point'}`,
            color: isFirst ? '#06b6d4' : '#f43f5e',
            glyphText: isFirst ? 'A' : 'B',
            titleVisibility: window.mapkit.FeatureVisibility.Visible,
          });
          appleMap.addAnnotation(ann);
          appleMeasureOverlaysRef.current.annotations.push(ann);
        } catch { }
      });

      if (measurePoints.length === 2 && typeof window.mapkit.PolylineOverlay === 'function') {
        try {
          const coords = [
            new window.mapkit.Coordinate(measurePoints[0].lat, measurePoints[0].lng),
            new window.mapkit.Coordinate(measurePoints[1].lat, measurePoints[1].lng),
          ];
          const polyline = new window.mapkit.PolylineOverlay(coords, {
            style: new window.mapkit.Style({
              strokeColor: '#06b6d4',
              strokeOpacity: 0.95,
              lineWidth: 4,
            }),
          });
          appleMap.addOverlay(polyline);
          appleMeasureOverlaysRef.current.overlays.push(polyline);
        } catch { }
      }
    }
  }, [measurePoints, measureResult]);

  // Jump to Area helper
  const jumpToZone = (zoneId: string) => {
    setFilter({ zone: zoneId as LahoreZone });
    if (!mapSettings.showMarkers) {
      setMapSettings({ showMarkers: true });
    }
  };

  return (
    <div className="relative w-full h-full bg-gis-bg overflow-hidden">
      {/* ── Leaflet Container ── */}
      <div
        ref={leafletContainerRef}
        className={`w-full h-full transition-opacity duration-300 ${isApple ? 'hidden pointer-events-none' : 'block'}`}
      />

      {/* ── Apple MapKit Container ── */}
      <div
        ref={appleContainerRef}
        id="pharmacy-map"
        className={`w-full h-full transition-opacity duration-300 ${isApple ? 'block' : 'hidden pointer-events-none'}`}
      />

      {/* ── Floating Zone Coverage Details HUD ── */}
      {zoneSummary && (
        <div className="absolute top-3 left-3 z-[1000] bg-gis-panel/95 backdrop-blur-md border border-gis-border rounded-xl p-3.5 shadow-2xl text-gis-text max-w-[320px] transition-all">
          {/* Zone Title & Close Button */}
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-gis-border/60">
            <div className="flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-full shadow-sm animate-pulse"
                style={{ backgroundColor: zoneSummary.color }}
              />
              <h3 className="font-bold text-xs text-white tracking-wide">
                {zoneSummary.zoneName}
              </h3>
            </div>
            <button
              onClick={() => setFilter({ zone: 'all' })}
              className="text-gis-muted hover:text-white px-1.5 py-0.5 rounded bg-gis-bg border border-gis-border text-[10px] transition-colors"
              title="Reset to All Zones"
            >
              ✕ All Zones
            </button>
          </div>

          {/* Metric Cards Grid */}
          <div className="grid grid-cols-2 gap-2 mb-2.5">
            <div className="bg-gis-bg/80 border border-gis-border/50 rounded-lg p-2">
              <span className="text-[10px] text-gis-muted block font-medium">Zone Total Area</span>
              <span className="text-sm font-bold text-white font-mono">
                {zoneSummary.totalAreaKm2} <span className="text-[10px] font-normal text-gis-muted">km²</span>
              </span>
            </div>

            <div className="bg-gis-bg/80 border border-gis-border/50 rounded-lg p-2">
              <span className="text-[10px] text-gis-muted block font-medium">Covered Area</span>
              <span className="text-sm font-bold text-emerald-400 font-mono">
                {zoneSummary.coveredAreaKm2} <span className="text-[10px] font-normal text-gis-muted">km²</span>
              </span>
            </div>

            <div className="bg-gis-bg/80 border border-gis-border/50 rounded-lg p-2">
              <span className="text-[10px] text-gis-muted block font-medium">Coverage Level</span>
              <div className="flex items-baseline gap-1">
                <span className={`text-sm font-bold font-mono ${zoneSummary.coveragePercentage >= 80 ? 'text-emerald-400' : zoneSummary.coveragePercentage >= 50 ? 'text-amber-400' : 'text-red-400'
                  }`}>
                  {zoneSummary.coveragePercentage}%
                </span>
                <span className="text-[9px] text-gis-muted uppercase">
                  {zoneSummary.coveragePercentage >= 80 ? 'High' : zoneSummary.coveragePercentage >= 50 ? 'Med' : 'Low'}
                </span>
              </div>
            </div>

            <div className="bg-gis-bg/80 border border-gis-border/50 rounded-lg p-2">
              <span className="text-[10px] text-gis-muted block font-medium">Pharmacies</span>
              <span className="text-sm font-bold text-blue-400 font-mono">
                {zoneSummary.totalPharmacies} <span className="text-[10px] font-normal text-gis-muted font-sans">({zoneSummary.verified247Count} 24/7)</span>
              </span>
            </div>
          </div>

          {/* Coverage Progress Bar */}
          <div className="space-y-1 mb-2">
            <div className="flex justify-between text-[10px] text-gis-muted">
              <span>Coverage (1.5 km radius)</span>
              <span className="font-mono text-white font-semibold">{zoneSummary.coveragePercentage}%</span>
            </div>
            <div className="w-full h-2 bg-gis-bg rounded-full overflow-hidden border border-gis-border/60">
              <div
                className="h-full rounded-full transition-all duration-700 bg-gradient-to-r from-emerald-500 to-teal-400"
                style={{ width: `${zoneSummary.coveragePercentage}%` }}
              />
            </div>
            <div className="flex justify-between text-[9px] text-gis-muted">
              <span>Covered: {zoneSummary.coveredAreaKm2} km²</span>
              <span>Gap: {zoneSummary.uncoveredAreaKm2} km²</span>
            </div>
          </div>

          {/* Quick Visibility Helper if circles or markers are turned off */}
          {(!mapSettings.showCoverageCircles || !mapSettings.showMarkers) && (
            <div className="pt-2 border-t border-gis-border/50 flex flex-col gap-1.5">
              {!mapSettings.showCoverageCircles && (
                <button
                  onClick={() => setMapSettings({ showCoverageCircles: true })}
                  className="w-full py-1 px-2 rounded bg-blue-600/30 hover:bg-blue-600/50 border border-blue-500/50 text-[10px] font-medium text-blue-300 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>👁️ Click to Show 1.5 km Coverage Circles</span>
                </button>
              )}
              {!mapSettings.showMarkers && (
                <button
                  onClick={() => setMapSettings({ showMarkers: true })}
                  className="w-full py-1 px-2 rounded bg-emerald-600/30 hover:bg-emerald-600/50 border border-emerald-500/50 text-[10px] font-medium text-emerald-300 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>📍 Click to Show Pharmacy Markers</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Floating Sparse 1.5 km Grid HUD ── */}
      {filter.sparseCoverageFilter && (
        <div
          className={`absolute left-3 z-[1000] bg-gis-panel/95 backdrop-blur-md border border-cyan-500/60 rounded-xl px-3.5 py-2.5 shadow-2xl text-gis-text max-w-[340px] flex items-center justify-between gap-3 ${zoneSummary && isSearchActive
              ? 'top-[365px]'
              : zoneSummary
                ? 'top-[295px]'
                : isSearchActive
                  ? 'top-[75px]'
                  : 'top-3'
            }`}
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-cyan-400 flex items-center gap-1.5 truncate">
              <span>🎯 1.5 km Radius Filter (3 km Grid)</span>
            </div>
            <div className="text-[10px] text-gis-muted mt-0.5">
              <span className="text-white font-semibold">{filtered.length}</span> Hubs shown •{' '}
              <span className="text-cyan-300 font-semibold">{sparseHiddenCount}</span> clustered hidden
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              onClick={() => setFilter({ sparseSeed: (filter.sparseSeed || 0) + 1 })}
              className="px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/40 border border-cyan-400/50 text-[10px] font-semibold text-cyan-300 transition-colors flex items-center gap-1"
              title="Pick different random starting pharmacies in each area"
            >
              <Shuffle size={11} />
              <span>Shuffle</span>
            </button>
            <button
              onClick={() => setFilter({ sparseCoverageFilter: false })}
              className="px-1.5 py-1 rounded bg-gis-bg hover:bg-gis-border border border-gis-border text-[10px] text-gis-muted hover:text-white transition-colors"
              title="Turn off 1.5km radius filter"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* ── Floating Multi-Branch Search HUD ── */}
      {isSearchActive && (
        <div
          className={`absolute left-3 z-[1000] bg-gis-panel/95 backdrop-blur-md border border-amber-500/60 rounded-xl px-3.5 py-2.5 shadow-2xl text-gis-text max-w-[340px] flex items-center justify-between gap-3 ${zoneSummary ? 'top-[295px]' : 'top-3'
            }`}
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-amber-400 truncate">
              🔍 "{filter.searchQuery}"
            </div>
            <div className="text-[10px] text-gis-muted">
              <span className="text-white font-semibold">{filtered.length}</span> branches highlighted in{' '}
              <span className="text-white font-semibold">{matchingZoneIds.size}</span> zones
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {filtered.length > 0 && (
              <button
                onClick={fitSearchResults}
                className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/40 border border-amber-400/50 text-[10px] font-semibold text-amber-300 transition-colors"
                title="Zoom to fit all matching branches"
              >
                Fit All
              </button>
            )}
            <button
              onClick={() => setFilter({ searchQuery: '' })}
              className="px-1.5 py-1 rounded bg-gis-bg hover:bg-gis-border border border-gis-border text-[10px] text-gis-muted hover:text-white transition-colors"
              title="Clear search"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* ── Live Apple Maps Scan Toast ── */}
      {scanResultToast && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-[1050] bg-gis-panel/95 backdrop-blur-md border border-emerald-500/80 rounded-xl px-4 py-2.5 shadow-2xl text-gis-text text-xs flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
          <span className="font-semibold text-white">{scanResultToast}</span>
        </div>
      )}

      {/* ── Top Map Action Toolbar ── */}
      <div className="absolute top-3 right-3 z-[1000] flex flex-wrap justify-end items-center gap-2 max-w-[calc(100%-24px)]">
        {/* Map Engine Toggle */}
        <div className="bg-gis-panel/90 backdrop-blur-md border border-gis-border rounded-lg shadow-lg flex items-center p-0.5">
          <button
            onClick={() => setMapSettings({ mapProvider: 'apple' })}
            className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-semibold transition-all ${isApple
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow'
                : 'text-gis-muted hover:text-gis-text'
              }`}
            title="Official Apple Maps Engine"
          >
            <span> Apple Maps</span>
            {mapkitStatus.mode === 'live' && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            )}
          </button>
          <button
            onClick={() => setMapSettings({ mapProvider: 'leaflet' })}
            className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-semibold transition-all ${!isApple
                ? 'bg-gis-accent text-white shadow'
                : 'text-gis-muted hover:text-gis-text'
              }`}
            title="Dark GIS Tile Engine"
          >
            <Sparkles size={11} />
            <span>Dark GIS</span>
          </button>
        </div>

        {/* Apple Maps Dark / Light Theme Toggle */}
        {isApple && (
          <div className="bg-gis-panel/90 backdrop-blur-md border border-gis-border rounded-lg shadow-lg flex items-center p-0.5">
            <button
              onClick={() => setMapSettings({ appleColorScheme: 'dark' })}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-all ${
                mapSettings.appleColorScheme !== 'light'
                  ? 'bg-slate-800 text-cyan-300 border border-cyan-500/50 shadow'
                  : 'text-gis-muted hover:text-gis-text'
              }`}
              title="Official Apple Maps Dark Mode (like maps.apple.com)"
            >
              <span>🌙 Dark</span>
            </button>
            <button
              onClick={() => setMapSettings({ appleColorScheme: 'light' })}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-all ${
                mapSettings.appleColorScheme === 'light'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50 shadow'
                  : 'text-gis-muted hover:text-gis-text'
              }`}
              title="Apple Maps Light Mode"
            >
              <span>☀️ Light</span>
            </button>
          </div>
        )}

        {/* Highlight Recently Added Pharmacies Filter */}
        {recentPharmaciesCount > 0 && (
          <button
            onClick={() => setFilter({ showRecentlyAddedOnly: !filter.showRecentlyAddedOnly })}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold shadow-lg transition-all ${
              filter.showRecentlyAddedOnly
                ? 'bg-cyan-500 text-black border-cyan-300 shadow-cyan-500/50 animate-pulse'
                : 'bg-cyan-950/70 border-cyan-500/60 text-cyan-300 hover:text-white hover:bg-cyan-900/80 shadow-cyan-950/40'
            }`}
            title="Filter and show only newly discovered pharmacies from this session"
          >
            <span>⚡ New Discovered ({recentPharmaciesCount})</span>
          </button>
        )}

        {/* Quick Area Jump */}
        <div className="bg-gis-panel/90 backdrop-blur-md border border-gis-border rounded-lg shadow-lg flex items-center px-2 py-1">
          <MapPin size={12} className="text-gis-accent mr-1.5" />
          <select
            className="bg-transparent text-xs text-gis-text outline-none cursor-pointer"
            value={filter.zone === 'all' ? '' : filter.zone}
            onChange={(e) => {
              jumpToZone(e.target.value || 'all');
            }}
          >
            <option value="" className="bg-gis-panel text-gis-text">All Zones / Overview</option>
            {LAHORE_ZONES.map((z) => (
              <option key={z.id} value={z.id} className="bg-gis-panel text-gis-text">
                {z.name}
              </option>
            ))}
          </select>
        </div>

        {/* Basemap Switcher (when on Leaflet) */}
        {!isApple && (
          <div className="bg-gis-panel/90 backdrop-blur-md border border-gis-border rounded-lg shadow-lg flex items-center p-0.5">
            {(['dark', 'streets', 'satellite'] as const).map((layer) => (
              <button
                key={layer}
                onClick={() => setMapSettings({ tileLayer: layer })}
                className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize transition-colors ${mapSettings.tileLayer === layer
                    ? 'bg-gis-accent text-white shadow-sm'
                    : 'text-gis-muted hover:text-gis-text'
                  }`}
              >
                {layer}
              </button>
            ))}
          </div>
        )}

        {/* Clear Individual Circles Button */}
        {!mapSettings.showCoverageCircles && mapSettings.selectedPharmacyIds.size > 0 && (
          <button
            onClick={clearSelectedCircles}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-500/60 bg-blue-600/20 hover:bg-blue-600/40 text-blue-200 text-xs font-semibold shadow-lg transition-all"
            title="Clear all individual pharmacy coverage circles"
          >
            <span>Clear {mapSettings.selectedPharmacyIds.size} {mapSettings.selectedPharmacyIds.size === 1 ? 'Circle' : 'Circles'}</span>
          </button>
        )}

        {/* 3 km Grid Sparse Coverage Filter Button */}
        <button
          onClick={() => setFilter({ sparseCoverageFilter: !filter.sparseCoverageFilter })}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold shadow-lg transition-all ${filter.sparseCoverageFilter
              ? 'bg-cyan-600 border-cyan-400 text-white shadow-cyan-900/40'
              : 'bg-gis-panel/90 backdrop-blur-md border-gis-border text-gis-text hover:border-cyan-400 hover:text-white'
            }`}
          title="Filter pharmacies area-wise so each real pharmacy covers a 1.5 km radius circle (3 km diameter) with clustered pharmacies removed"
        >
          <Target size={13} />
          <span>{filter.sparseCoverageFilter ? '3 km Grid: ON' : '3 km Grid Filter'}</span>
        </button>

        {/* Scan & Extract Apple Maps in View */}
        <button
          onClick={handleScanAppleViewport}
          disabled={isScanningApple}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold shadow-lg transition-all ${
            isScanningApple
              ? 'bg-amber-600/30 border-amber-400 text-amber-300 animate-pulse'
              : 'bg-emerald-600/25 hover:bg-emerald-600/40 border-emerald-500/70 text-emerald-300 hover:text-white shadow-emerald-950/40'
          }`}
          title="Extract all registered pharmacies and medical stores directly from Apple Maps API in this view"
        >
          {isScanningApple ? (
            <Loader2 size={13} className="animate-spin text-amber-300" />
          ) : (
            <Radar size={13} className="text-emerald-400 animate-pulse" />
          )}
          <span>{isScanningApple ? 'Scanning Apple Maps…' : 'Scan Apple Maps in View'}</span>
        </button>

        {/* Measure Distance Button */}
        <button
          onClick={() => {
            const next = !isMeasuring;
            setIsMeasuring(next);
            if (!next) setMeasurePoints([]);
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold shadow-lg transition-all ${isMeasuring
              ? 'bg-cyan-600 border-cyan-400 text-white animate-pulse'
              : 'bg-gis-panel/90 backdrop-blur-md border-gis-border text-gis-text hover:border-cyan-400 hover:text-white'
            }`}
          title="Measure Distance between 2 Pharmacies or Map Points"
        >
          <Ruler size={13} />
          <span>{isMeasuring ? 'Measuring ON' : 'Measure Distance'}</span>
        </button>

        {/* Add Pharmacy Pin Button */}
        <button
          onClick={() => setAddModalCoords({ lat: LAHORE_CENTER.lat, lng: LAHORE_CENTER.lng })}
          className="flex items-center gap-1 bg-gis-accent hover:bg-blue-600 text-white px-2.5 py-1.5 rounded-lg text-xs font-medium shadow-lg transition-colors"
          title="Add a new pharmacy"
        >
          <Plus size={13} />
          <span>Add</span>
        </button>
      </div>

      {/* Floating Instructions Banner (bottom-right so top toolbar never overlaps) */}
      {!zoneSummary && !isMeasuring && (
        <div className="absolute bottom-3 right-14 z-[1000] bg-gis-panel/80 backdrop-blur-md border border-gis-border rounded-md px-2.5 py-1 text-[11px] text-gis-muted hidden md:flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>Right-click anywhere to add pharmacy • Click pin to inspect</span>
        </div>
      )}

      {/* ── Lahore Map & Pharmacies Status Badge ── */}
      <div className="absolute bottom-3 left-3 z-[1000] bg-gis-panel/90 backdrop-blur-md border border-gis-border/80 rounded-lg px-3 py-1.5 shadow-lg text-[11px] flex items-center gap-2 pointer-events-none">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
        </span>
        <span className="text-gis-muted">
          Lahore Pharmacies:{' '}
          <strong className="text-emerald-400 font-semibold">{filtered.length}</strong>
          <span className="text-gis-muted text-[10px]"> All Points Loaded</span>
          {visiblePharmacies.length < filtered.length && (
            <span className="text-cyan-300 text-[10px] ml-1.5 font-medium">
              ({visiblePharmacies.length} in focus view)
            </span>
          )}
        </span>
        {!mapSettings.showMarkers && (
          <span className="text-amber-400 text-[10px] font-medium ml-1">
            (Pins hidden)
          </span>
        )}
      </div>

      {/* ── Distance Measurement HUD ── */}
      {isMeasuring && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[1000] bg-gis-panel/95 backdrop-blur-md border border-cyan-500/50 rounded-xl p-3.5 shadow-2xl text-gis-text min-w-[330px] max-w-[440px]">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-gis-border/60">
            <div className="flex items-center gap-2 text-cyan-400 font-bold text-xs">
              <Ruler size={14} />
              <span>Distance & Route Displacement</span>
            </div>
            <button
              onClick={() => {
                setIsMeasuring(false);
                setMeasurePoints([]);
              }}
              className="text-gis-muted hover:text-white p-0.5 rounded transition-colors"
              title="Exit Measure Mode"
            >
              <X size={14} />
            </button>
          </div>

          {measurePoints.length === 0 && (
            <p className="text-xs text-gis-muted">
              Click any <span className="text-white font-semibold">Pharmacy Pin</span> or any point on the map as <span className="text-cyan-400 font-bold">Point A</span>.
            </p>
          )}

          {measurePoints.length === 1 && (
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-cyan-600 text-white font-bold flex items-center justify-center text-[10px]">A</span>
                <span className="text-white font-medium truncate">{measurePoints[0].name}</span>
              </div>
              <p className="text-gis-muted text-[11px]">
                Now click any other <span className="text-white font-semibold">Pharmacy</span> or map point as <span className="text-rose-400 font-bold">Point B</span>.
              </p>
            </div>
          )}

          {measurePoints.length === 2 && measureResult && (
            <div className="space-y-2.5">
              <div className="space-y-1 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full bg-cyan-600 text-white font-bold flex items-center justify-center text-[9px] flex-shrink-0">A</span>
                  <span className="text-white truncate">{measureResult.from.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full bg-rose-600 text-white font-bold flex items-center justify-center text-[9px] flex-shrink-0">B</span>
                  <span className="text-white truncate">{measureResult.to.name}</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="bg-gis-bg border border-gis-border rounded-lg p-2 text-center">
                  <span className="text-[9px] text-gis-muted block uppercase">Displacement</span>
                  <span className="text-sm font-bold text-cyan-400 font-mono">{measureResult.displacementKm} km</span>
                </div>
                <div className="bg-gis-bg border border-gis-border rounded-lg p-2 text-center">
                  <span className="text-[9px] text-gis-muted block uppercase">Est. Road</span>
                  <span className="text-sm font-bold text-white font-mono">~{measureResult.estimatedRoadKm} km</span>
                </div>
                <div className="bg-gis-bg border border-gis-border rounded-lg p-2 text-center">
                  <span className="text-[9px] text-gis-muted block uppercase">Bike Time</span>
                  <span className="text-sm font-bold text-emerald-400 font-mono">~{measureResult.estimatedBikeMinutes}m</span>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => setMeasurePoints([])}
                  className="flex-1 py-1.5 px-2 rounded-lg bg-gis-bg hover:bg-gis-border text-xs font-medium text-white border border-gis-border transition-colors"
                >
                  Clear / Measure New
                </button>
                <button
                  onClick={() => {
                    setIsMeasuring(false);
                    setMeasurePoints([]);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/40 text-xs font-medium text-rose-300 border border-rose-500/40 transition-colors"
                >
                  Exit
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
