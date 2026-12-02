// Interactive Apple Maps View powered by official Apple MapKit JS.
// Focused, ultra-high-performance implementation with 60fps progressive rendering.

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePharmacyStore } from '../store/pharmacyStore';
import { LAHORE_CENTER, LAHORE_ZONES, LAHORE_SPAN, LAHORE_BOUNDARY } from '../data/lahoreZones';
import {
  MARKER_COLORS,
  MARKER_LABELS,
  PARTNER_MARKER_COLOR,
  PARTNER_CIRCLE_STROKE,
  getPharmacyMarkerColor,
  computeMultiZoneCoverageSummary,
  getActiveZones,
  assignZone,
  computeMeasurement,
  matchesPharmacyBaseFilter,
  countPharmaciesByOperatingTier,
  computeUncoveredGapCells,
} from '../utils/geoUtils';
import { TierBreakdownBadges } from './TierBreakdownBadges';
import { ZoneManagerHud, ZoneModeActiveBanner } from './ZoneManagerHud';
import { usePharmacySearch } from '../hooks/usePharmacySearch';
import type { Pharmacy, LahoreZone, MeasurePoint } from '../types';
import {
  MapPin, Plus, Ruler, X, Target, Shuffle, Radar, Loader2, CheckCheck, Map as MapIcon,
  Sun, Moon, SlidersHorizontal, LocateFixed
} from 'lucide-react';

const COVERAGE_RADIUS_M = 1500; // 1.5 km geodesic radius

export function MapView() {
  const appleContainerRef = useRef<HTMLDivElement>(null);
  const appleMapRef = useRef<mapkit.Map | null>(null);
  const [isAppleMapReady, setIsAppleMapReady] = useState(false);
  const [mobileHudExpanded, setMobileHudExpanded] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);

  const appleAnnotationsRef = useRef<Map<string, mapkit.MarkerAnnotation>>(new Map());
  const appleZoneAnnotsRef = useRef<
    Map<
      string,
      {
        annot: mapkit.Annotation;
        el: HTMLButtonElement;
        update: (isSelected: boolean, count: number, isDark: boolean) => void;
      }
    >
  >(new Map());
  const appleCirclesRef = useRef<Map<string, mapkit.CircleOverlay>>(new Map());
  const applePolygonsRef = useRef<Map<string, mapkit.PolygonOverlay>>(new Map());
  const appleGapOverlaysRef = useRef<mapkit.PolygonOverlay[]>([]);
  const circleStyleCache = useRef<Map<string, mapkit.Style>>(new Map());
  const prevSchemeRef = useRef<string | undefined>(undefined);
  const zoneToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

      if (appleMapRef.current?.region) {
        cLat = appleMapRef.current.region.center.latitude;
        cLng = appleMapRef.current.region.center.longitude;
        sLat = appleMapRef.current.region.span.latitudeDelta;
        sLng = appleMapRef.current.region.span.longitudeDelta;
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
    convertAllNewToExisting,
    shuffleSparseTier,
    resetSparseShuffle,
    sparsePinnedIds,
    sparseExcludedIds,
    clearSparseManualOverrides,
    toggleZoneSelection,
    clearZones,
    setZoneMode,
  } = usePharmacyStore();

  const activeZones = useMemo(
    () => getActiveZones(filter),
    [filter.zone, filter.zones]
  );
  const activeZonesKey = activeZones.join(',');

  const filtered = useMemo(
    () => getFilteredPharmacies(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pharmacies, filter, sparsePinnedIds, sparseExcludedIds]
  );

  const zonePharmacyCounts = useMemo(() => {
    const counts = new Map<LahoreZone, number>();
    for (const p of pharmacies) {
      counts.set(p.zone, (counts.get(p.zone) || 0) + 1);
    }
    return counts;
  }, [pharmacies]);

  const partnerHudCount = useMemo(
    () => filtered.filter((p) => Boolean(p.isPartner)).length,
    [filtered]
  );

  const showToastNotice = (msg: string, durationMs = 3400) => {
    if (zoneToastTimerRef.current) clearTimeout(zoneToastTimerRef.current);
    setScanResultToast(msg);
    zoneToastTimerRef.current = setTimeout(() => setScanResultToast(null), durationMs);
  };

  const handleInteractiveZoneToggle = (zoneId: LahoreZone) => {
    const cur = getActiveZones(usePharmacyStore.getState().filter);
    const wasSelected = cur.includes(zoneId);
    toggleZoneSelection(zoneId);
    const zDef = LAHORE_ZONES.find((z) => z.id === zoneId);
    const nextCount = wasSelected ? Math.max(0, cur.length - 1) : cur.length + 1;
    showToastNotice(
      wasSelected
        ? `Removed ${zDef?.name || zoneId} (${nextCount} active ${nextCount === 1 ? 'zone' : 'zones'})`
        : `+ Added ${zDef?.name || zoneId} (${nextCount} active ${nextCount === 1 ? 'zone' : 'zones'}) — double-click nearby zones to combine`,
      3400
    );
  };

  const toggleZoneRef = useRef(handleInteractiveZoneToggle);
  toggleZoneRef.current = handleInteractiveZoneToggle;

  const recentPharmaciesCount = useMemo(() => {
    return pharmacies.filter((p) => p.isRecentlyAdded).length;
  }, [pharmacies]);

  // ── Viewport-Based Virtualized Progressive Rendering ──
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

  const totalInScope = useMemo(
    () => pharmacies.filter((p) => matchesPharmacyBaseFilter(p, filter)).length,
    [pharmacies, filter]
  );

  const sparseHiddenCount = Math.max(0, totalInScope - filtered.length);

  const filteredTierCounts = useMemo(
    () => countPharmaciesByOperatingTier(filtered),
    [filtered]
  );

  const getCircleTargets = () => {
    if (!mapSettings.showCoverageCircles) {
      return [];
    }

    if (mapSettings.coverageCircleMode === 'selected') {
      return pharmacies.filter(
        (p) => p.id === selectedPharmacyId || mapSettings.selectedPharmacyIds.has(p.id)
      );
    }

    const visibleIds = new Set(visiblePharmacies.map((p) => p.id));
    const base = filtered.filter((p) => visibleIds.has(p.id));

    if (mapSettings.coverageCircleMode === 'partners') {
      return base.filter((p) => Boolean(p.isPartner));
    }

    if (mapSettings.coverageCircleMode === 'verified_247') {
      return base.filter(
        (p) =>
          p.hoursStatus === 'VERIFIED_24_7' ||
          p.hoursStatus === 'REPORTED_24_7' ||
          p.operatingCategory === '24_hours'
      );
    }

    return base;
  };

  const zoneSummary = useMemo(
    () =>
      activeZones.length > 0
        ? computeMultiZoneCoverageSummary(activeZones, pharmacies, coverageMode)
        : null,
    [activeZones, pharmacies, coverageMode]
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
    if (appleMapRef.current && window.mapkit) {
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
    }
  };

  const measureResult = measurePoints.length === 2
    ? computeMeasurement(measurePoints[0], measurePoints[1])
    : null;

  // ── Helper to retrieve or create cached Circle Styles (eliminates GPU & JS churn) ──
  const getCircleStyle = (
    isDark: boolean,
    color: string,
    opacity: number,
    is247: boolean,
    isPartner = false
  ) => {
    const key = `${isDark ? 'd' : 'l'}_${color}_${opacity}_${is247}_${isPartner ? 'p' : 'n'}`;
    let s = circleStyleCache.current.get(key);
    if (!s && window.mapkit?.Style) {
      s = new window.mapkit.Style(
        isPartner
          ? {
              strokeColor: PARTNER_CIRCLE_STROKE,
              strokeOpacity: 0.98,
              lineWidth: 3,
              fillColor: PARTNER_MARKER_COLOR,
              fillOpacity: Math.min(0.42, Math.max(opacity + 0.08, 0.24)),
            }
          : {
              strokeColor: isDark ? '#ffffff' : color,
              strokeOpacity: isDark ? 0.95 : 0.65,
              lineWidth: isDark ? 2.5 : (is247 ? 2 : 1.2),
              fillColor: color,
              fillOpacity: opacity,
            }
      );
      circleStyleCache.current.set(key, s);
    }
    return s;
  };

  // ── Apple MapKit JS Setup ──────────────────────────────────────────────────
  // Unmount-only cleanup so mode transitions never destroy & recreate Map mid-auth on reload.
  useEffect(() => {
    return () => {
      const existingMap = appleMapRef.current;
      if (existingMap) {
        try {
          (existingMap as unknown as { __cleanupListeners?: () => void }).__cleanupListeners?.();
          if (typeof (existingMap as any).destroy === 'function') {
            (existingMap as any).destroy();
          }
        } catch {}
      }
      appleAnnotationsRef.current.clear();
      appleZoneAnnotsRef.current.clear();
      appleCirclesRef.current.clear();
      applePolygonsRef.current.clear();
      appleGapOverlaysRef.current = [];
      setIsAppleMapReady(false);
      appleMapRef.current = null;
    };
  }, []);

  useEffect(() => {
    // Wait until useMapkitInit finishes authenticating so window.mapkit.Map instantiates once with live tiles.
    if (mapkitStatus.mode === 'loading') return;

    let unmounted = false;
    let timer: ReturnType<typeof setInterval> | null = null;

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

        // Capture-phase double-click listener: in Zone Mode (or when any zone is selected),
        // double-clicking inside any Lahore zone toggles that zone instead of zooming the map.
        const handleAppleDblClick = (e: MouseEvent) => {
          const target = e.target as HTMLElement | null;
          if (
            target?.closest('.zone-popup-badge') ||
            target?.closest('button') ||
            target?.closest('select') ||
            target?.closest('input')
          ) {
            return;
          }
          if (isMeasuringRef.current) return;
          const st = usePharmacyStore.getState();
          const curZones = getActiveZones(st.filter);
          if (!st.filter.zoneMode && curZones.length === 0) return;

          if (typeof appleMap.convertPointOnPageToCoordinate === 'function') {
            try {
              const coord = appleMap.convertPointOnPageToCoordinate(new DOMPoint(e.pageX, e.pageY));
              if (!coord) return;
              const zId = assignZone(coord.latitude, coord.longitude);
              if (zId === 'unknown') return;

              e.preventDefault();
              e.stopPropagation();
              if (!st.filter.zoneMode) st.setZoneMode(true);
              toggleZoneRef.current(zId);
            } catch (err) {
              console.warn('Zone double-click notice:', err);
            }
          }
        };
        container?.addEventListener('dblclick', handleAppleDblClick, true);

        // Mobile long-press (>600ms without pan) opens Add Pharmacy modal at touch coordinates
        let longPressTimer: ReturnType<typeof setTimeout> | null = null;
        let touchStartPos: { x: number; y: number } | null = null;
        const clearLongPress = () => {
          if (longPressTimer) {
            clearTimeout(longPressTimer);
            longPressTimer = null;
          }
        };
        const handleTouchStart = (e: TouchEvent) => {
          const target = e.target as HTMLElement | null;
          if (
            e.touches.length !== 1 ||
            isMeasuringRef.current ||
            target?.closest('button') ||
            target?.closest('select') ||
            target?.closest('input')
          ) {
            clearLongPress();
            return;
          }
          const t = e.touches[0];
          touchStartPos = { x: t.clientX, y: t.clientY };
          clearLongPress();
          longPressTimer = setTimeout(() => {
            if (typeof appleMap.convertPointOnPageToCoordinate === 'function') {
              try {
                const coord = appleMap.convertPointOnPageToCoordinate(new DOMPoint(t.pageX, t.pageY));
                if (coord) {
                  setAddModalCoords({ lat: coord.latitude, lng: coord.longitude });
                }
              } catch {}
            }
          }, 600);
        };
        const handleTouchMove = (e: TouchEvent) => {
          if (!touchStartPos || e.touches.length !== 1) {
            clearLongPress();
            return;
          }
          const t = e.touches[0];
          if (Math.hypot(t.clientX - touchStartPos.x, t.clientY - touchStartPos.y) > 10) {
            clearLongPress();
          }
        };
        container?.addEventListener('touchstart', handleTouchStart, { passive: true });
        container?.addEventListener('touchmove', handleTouchMove, { passive: true });
        container?.addEventListener('touchend', clearLongPress, { passive: true });
        container?.addEventListener('touchcancel', clearLongPress, { passive: true });

        (appleMap as unknown as { __cleanupListeners?: () => void }).__cleanupListeners = () => {
          clearLongPress();
          container?.removeEventListener('contextmenu', handleAppleContextMenu);
          container?.removeEventListener('dblclick', handleAppleDblClick, true);
          container?.removeEventListener('touchstart', handleTouchStart);
          container?.removeEventListener('touchmove', handleTouchMove);
          container?.removeEventListener('touchend', clearLongPress);
          container?.removeEventListener('touchcancel', clearLongPress);
        };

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
          if (window.innerWidth < 768) {
            usePharmacyStore.getState().setMobileDrawerOpen(false);
          }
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

        let scrollThrottleTimer: NodeJS.Timeout | null = null;
        const handleThrottledScroll = () => {
          if (scrollThrottleTimer) return;
          scrollThrottleTimer = setTimeout(() => {
            scrollThrottleTimer = null;
            updateAppleViewport();
          }, 120);
        };

        appleMap.addEventListener('region-change-end', updateAppleViewport);
        appleMap.addEventListener('scroll', handleThrottledScroll);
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
      }, 120);
    }

    return () => {
      unmounted = true;
      if (timer) clearInterval(timer);
    };
  }, [mapkitStatus.mode]);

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

    if (!mapSettings.showZones && !filter.zoneMode) return;

    const activeSet = new Set(activeZones);
    const hasActiveSelection = activeSet.size > 0;

    // Keep neighboring zone boundaries visible so users can easily spot & double-click adjacent zones
    for (const zone of LAHORE_ZONES) {
      try {
        const hasSearchMatch = isSearchActive && matchingZoneIds.has(zone.id);
        const isSelectedZone = activeSet.has(zone.id);
        const isHighlighted = isSelectedZone || (!hasActiveSelection && hasSearchMatch);
        const coords = zone.polygon.map(([lng, lat]) => new window.mapkit.Coordinate(lat, lng));
        const polygon = new window.mapkit.PolygonOverlay([coords]);
        polygon.style = new window.mapkit.Style({
          strokeColor: zone.color,
          strokeOpacity: isHighlighted ? 0.98 : filter.zoneMode ? 0.65 : !hasActiveSelection ? 0.5 : 0.35,
          lineWidth: isSelectedZone ? 3 : isHighlighted ? 2.4 : 1.1,
          lineDash: isSelectedZone ? [] : [4, 4],
          fillColor: zone.color,
          fillOpacity: isSelectedZone ? 0.16 : isHighlighted ? 0.11 : filter.zoneMode ? 0.04 : 0.02,
        });
        map.addOverlay(polygon);
        applePolygonsRef.current.set(zone.id, polygon);
      } catch (e) {
        console.warn('Zone polygon notice:', e);
      }
    }
  }, [mapSettings.showZones, filter.zoneMode, activeZonesKey, mapkitStatus.mode, isSearchActive, matchingZoneKey, isAppleMapReady]);

  // Interactive Zone Name Popups Sync (shown in Zone Mode or while zones are active)
  useEffect(() => {
    const map = appleMapRef.current;
    if (!map || !window.mapkit || typeof window.mapkit.Annotation !== 'function') return;

    const showLabels = filter.zoneMode || activeZones.length > 0;
    const isDark = mapSettings.appleColorScheme !== 'light';

    if (!showLabels) {
      if (appleZoneAnnotsRef.current.size > 0) {
        const toRemove = Array.from(appleZoneAnnotsRef.current.values()).map((v) => v.annot);
        try {
          if (typeof map.removeAnnotations === 'function') map.removeAnnotations(toRemove);
          else for (const a of toRemove) map.removeAnnotation(a);
        } catch {}
        appleZoneAnnotsRef.current.clear();
      }
      return;
    }

    const activeSet = new Set(activeZones);

    if (appleZoneAnnotsRef.current.size === 0) {
      const toAdd: mapkit.Annotation[] = [];
      for (const zone of LAHORE_ZONES) {
        const isSelected = activeSet.has(zone.id);
        const count = zonePharmacyCounts.get(zone.id) || 0;

        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'zone-popup-badge';
        el.dataset.zoneId = zone.id;
        el.title = `Click or double-click to toggle ${zone.name}`;
        el.style.cssText =
          'display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:9999px;font-size:11px;font-weight:700;line-height:1.1;cursor:pointer;user-select:none;pointer-events:auto;white-space:nowrap;transition:all 140ms ease;backdrop-filter:blur(8px);';

        const dot = document.createElement('span');
        dot.style.cssText = `width:8px;height:8px;border-radius:9999px;background:${zone.color};flex-shrink:0;`;

        const label = document.createElement('span');
        label.textContent = zone.name;

        const badge = document.createElement('span');
        badge.style.cssText =
          'font-family:ui-monospace,monospace;font-size:10px;padding:1px 5px;border-radius:9999px;';

        el.appendChild(dot);
        el.appendChild(label);
        el.appendChild(badge);

        const applyStyles = (sel: boolean, c: number, dark: boolean) => {
          label.textContent = sel ? `✓ ${zone.name}` : zone.name;
          badge.textContent = String(c);
          if (sel) {
            el.style.background = dark ? 'rgba(15, 23, 42, 0.94)' : 'rgba(255, 255, 255, 0.96)';
            el.style.color = dark ? '#ffffff' : '#0f172a';
            el.style.border = `2px solid ${zone.color}`;
            el.style.boxShadow = `0 0 0 3px ${zone.color}44, 0 8px 18px rgba(0,0,0,0.45)`;
            el.style.transform = 'scale(1.06)';
            badge.style.background = `${zone.color}33`;
            badge.style.color = dark ? '#ffffff' : '#0f172a';
          } else {
            el.style.background = dark ? 'rgba(15, 23, 42, 0.78)' : 'rgba(248, 250, 252, 0.88)';
            el.style.color = dark ? '#e2e8f0' : '#334155';
            el.style.border = `1px solid ${zone.color}88`;
            el.style.boxShadow = '0 2px 8px rgba(0,0,0,0.3)';
            el.style.transform = 'scale(1)';
            badge.style.background = dark ? 'rgba(51, 65, 85, 0.75)' : 'rgba(226, 232, 240, 0.9)';
            badge.style.color = dark ? '#cbd5e1' : '#475569';
          }
        };

        applyStyles(isSelected, count, isDark);

        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (ev.detail > 1) return;
          toggleZoneRef.current(zone.id);
        });
        el.addEventListener('dblclick', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
        });

        try {
          const annot = new window.mapkit.Annotation(
            new window.mapkit.Coordinate(zone.center.lat, zone.center.lng),
            () => el,
            {
              calloutEnabled: false,
              animates: false,
              collisionMode: window.mapkit.Annotation.CollisionMode.None,
              displayPriority: window.mapkit.Annotation.DisplayPriority.Low,
              data: { zoneId: zone.id },
            }
          );
          (annot as unknown as { __zoneAnnotationId?: string }).__zoneAnnotationId = zone.id;
          appleZoneAnnotsRef.current.set(zone.id, { annot, el, update: applyStyles });
          toAdd.push(annot);
        } catch (err) {
          console.warn('Zone annotation notice:', err);
        }
      }
      if (toAdd.length > 0) {
        try {
          if (typeof map.addAnnotations === 'function') map.addAnnotations(toAdd);
          else for (const a of toAdd) map.addAnnotation(a);
        } catch {}
      }
    } else {
      for (const zone of LAHORE_ZONES) {
        const entry = appleZoneAnnotsRef.current.get(zone.id);
        if (entry) {
          entry.update(activeSet.has(zone.id), zonePharmacyCounts.get(zone.id) || 0, isDark);
        }
      }
    }
  }, [
    filter.zoneMode,
    activeZonesKey,
    zonePharmacyCounts,
    mapSettings.appleColorScheme,
    isAppleMapReady,
    mapkitStatus.mode,
  ]);

  // Apple MapKit Circles Sync (Keyed Diffing with Cached Styles)
  useEffect(() => {
    const map = appleMapRef.current;
    if (!map || !window.mapkit) return;

    const circlesMap = appleCirclesRef.current;
    const circleTargets = getCircleTargets();
    const targetIds = new Set(circleTargets.map((p) => p.id));
    const isDarkMode = mapSettings.appleColorScheme !== 'light';

    // 1. Batch remove out-of-scope circles + any orphaned pharmacy circles
    const circlesToRemove: mapkit.CircleOverlay[] = [];
    for (const [id, circ] of circlesMap.entries()) {
      if (!targetIds.has(id)) {
        circlesToRemove.push(circ);
        circlesMap.delete(id);
      }
    }
    if (Array.isArray(map.overlays)) {
      for (const ov of map.overlays) {
        const pid = (ov as unknown as { __circlePharmacyId?: string }).__circlePharmacyId;
        if (pid && !targetIds.has(pid) && !circlesToRemove.includes(ov as mapkit.CircleOverlay)) {
          circlesToRemove.push(ov as mapkit.CircleOverlay);
        }
      }
    }
    if (circlesToRemove.length > 0) {
      try {
        if (typeof map.removeOverlays === 'function') {
          map.removeOverlays(circlesToRemove);
        } else {
          for (const c of circlesToRemove) map.removeOverlay(c);
        }
      } catch {}
    }

    // 2. Add or update in-scope circles with prominent white edges in dark mode (or Warm Gold edge for Partners)
    const orderedCircleTargets = [...circleTargets].sort(
      (a, b) => Number(Boolean(a.isPartner)) - Number(Boolean(b.isPartner))
    );
    const circlesToAdd: mapkit.CircleOverlay[] = [];
    for (const p of orderedCircleTargets) {
      const color = getPharmacyMarkerColor(p, false);
      const is247 = p.hoursStatus === 'VERIFIED_24_7';
      const targetStyle = getCircleStyle(
        isDarkMode,
        color,
        mapSettings.coverageOpacity,
        is247,
        Boolean(p.isPartner)
      );

      if (circlesMap.has(p.id)) {
        const circle = circlesMap.get(p.id)!;
        if (targetStyle && circle.style !== targetStyle) {
          circle.style = targetStyle;
        }
      } else {
        const coord = new window.mapkit.Coordinate(p.lat, p.lng);
        const circle = new window.mapkit.CircleOverlay(coord, COVERAGE_RADIUS_M);
        (circle as unknown as { __circlePharmacyId?: string }).__circlePharmacyId = p.id;
        if (targetStyle) circle.style = targetStyle;
        circlesToAdd.push(circle);
        circlesMap.set(p.id, circle);
      }
    }
    if (circlesToAdd.length > 0) {
      try {
        if (typeof map.addOverlays === 'function') {
          map.addOverlays(circlesToAdd);
        } else {
          for (const c of circlesToAdd) map.addOverlay(c);
        }
      } catch {}
    }
  }, [filtered, visiblePharmacies, pharmacies, selectedPharmacyId, filter.sparseCoverageFilter, mapSettings.showCoverageCircles, mapSettings.coverageCircleMode, mapSettings.coverageOpacity, mapSettings.selectedPharmacyIds, mapkitStatus.mode, isAppleMapReady, mapSettings.appleColorScheme]);

  // Apple MapKit Uncovered Areas Sync (Highlights regions > 1.5 km from any active hub)
  useEffect(() => {
    const map = appleMapRef.current;
    if (!map || !window.mapkit) return;

    if (appleGapOverlaysRef.current.length > 0) {
      try {
        if (typeof map.removeOverlays === 'function') {
          map.removeOverlays(appleGapOverlaysRef.current);
        } else {
          for (const ov of appleGapOverlaysRef.current) map.removeOverlay(ov);
        }
      } catch {}
      appleGapOverlaysRef.current = [];
    }

    if (!mapSettings.showUncoveredAreas) return;

    const targetPolygon =
      activeZones.length > 0
        ? LAHORE_ZONES.filter((z) => activeZones.includes(z.id)).map((z) => z.polygon)
        : LAHORE_BOUNDARY;

    const activePharmacies =
      coverageMode === 'partners_only'
        ? filtered.filter((p) => Boolean(p.isPartner))
        : coverageMode === '247_only'
          ? filtered.filter(
              (p) =>
                p.hoursStatus === 'VERIFIED_24_7' ||
                p.hoursStatus === 'REPORTED_24_7' ||
                p.operatingCategory === '24_hours'
            )
          : filtered;

    const cells = computeUncoveredGapCells(
      activePharmacies,
      targetPolygon,
      filter.sparseRadiusKm || 1.5
    );

    const gapStyle = new window.mapkit.Style({
      strokeColor: '#ef4444',
      strokeOpacity: 0,
      lineWidth: 0,
      fillColor: '#ef4444',
      fillOpacity: 0.28,
    });

    const newOverlays = cells.map((cell) => {
      const coords = [
        new window.mapkit.Coordinate(cell.minLat, cell.minLng),
        new window.mapkit.Coordinate(cell.maxLat, cell.minLng),
        new window.mapkit.Coordinate(cell.maxLat, cell.maxLng),
        new window.mapkit.Coordinate(cell.minLat, cell.maxLng),
      ];
      const poly = new window.mapkit.PolygonOverlay([coords]);
      poly.style = gapStyle;
      return poly;
    });

    if (newOverlays.length > 0) {
      try {
        if (typeof map.addOverlays === 'function') {
          map.addOverlays(newOverlays);
        } else {
          for (const ov of newOverlays) map.addOverlay(ov);
        }
        appleGapOverlaysRef.current = newOverlays;
      } catch {}
    }
  }, [mapSettings.showUncoveredAreas, filtered, activeZonesKey, filter.sparseRadiusKm, coverageMode, isAppleMapReady, mapkitStatus.mode]);

  // Apple MapKit Markers Sync (All pharmacies loaded upfront with keyed diffing)
  useEffect(() => {
    const map = appleMapRef.current;
    if (!map || !window.mapkit) return;

    const annotsMap = appleAnnotationsRef.current;
    const targetPharmacies = mapSettings.showMarkers ? filtered : [];
    const targetIds = new Set(targetPharmacies.map((p) => p.id));
    const showSearchTitles = isSearchActive && filtered.length <= 60;
    const isDarkMode = mapSettings.appleColorScheme !== 'light';
    const schemeChanged = prevSchemeRef.current !== mapSettings.appleColorScheme;
    prevSchemeRef.current = mapSettings.appleColorScheme;

    // 1. Batch remove markers that are filtered out + any orphaned pharmacy pins
    const annotsToRemove: mapkit.MarkerAnnotation[] = [];
    for (const [id, annot] of annotsMap.entries()) {
      if (!targetIds.has(id)) {
        annotsToRemove.push(annot);
        annotsMap.delete(id);
      }
    }
    if (Array.isArray(map.annotations)) {
      for (const a of map.annotations) {
        const pid = (a as unknown as { __pharmacyId?: string }).__pharmacyId;
        if (pid && !targetIds.has(pid) && !annotsToRemove.includes(a as mapkit.MarkerAnnotation)) {
          annotsToRemove.push(a as mapkit.MarkerAnnotation);
        }
      }
    }
    if (annotsToRemove.length > 0) {
      try {
        if (typeof map.removeAnnotations === 'function') {
          map.removeAnnotations(annotsToRemove);
        } else {
          for (const a of annotsToRemove) map.removeAnnotation(a);
        }
      } catch {}
    }

    // 2. Add or update all pharmacy markers
    const annotsToAdd: mapkit.MarkerAnnotation[] = [];
    for (const p of targetPharmacies) {
      const isSelected = p.id === selectedPharmacyId;
      const isPartner = Boolean(p.isPartner);
      const isRecent = Boolean(p.isRecentlyAdded);
      const glyph = isSelected
        ? '📍'
        : isPartner
        ? '✓P'
        : isRecent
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
      const pinColor = isSelected
        ? '#ec4899'
        : isPartner
        ? PARTNER_MARKER_COLOR
        : isRecent
        ? '#06b6d4'
        : isSearchActive
        ? '#f59e0b'
        : getPharmacyMarkerColor(p, isDarkMode);
      const normalizedPin = pinColor.toLowerCase();
      const useDarkGlyph =
        normalizedPin === '#ffffff' ||
        normalizedPin === '#fff' ||
        normalizedPin === '#22d3ee';
      const glyphColor = useDarkGlyph ? '#0f172a' : '#ffffff';

      const expectedTitle = isPartner
        ? `★ Partner: ${p.name}`
        : isRecent
        ? `⚡ NEW: ${p.name}`
        : p.name;

      if (annotsMap.has(p.id)) {
        const annot = annotsMap.get(p.id)!;
        if (annot.color !== pinColor) annot.color = pinColor;
        if (annot.glyphColor !== glyphColor) annot.glyphColor = glyphColor;
        if (annot.glyphText !== glyph) annot.glyphText = glyph;
        if (annot.title !== expectedTitle) annot.title = expectedTitle;
        const expectedVisibility = (showSearchTitles || isRecent || isSelected || isPartner)
          ? window.mapkit.FeatureVisibility.Visible
          : window.mapkit.FeatureVisibility.Hidden;
        if (annot.titleVisibility !== expectedVisibility) annot.titleVisibility = expectedVisibility;
        if (isSelected) {
          try { annot.selected = true; } catch {}
        }
      } else {
        const coord = new window.mapkit.Coordinate(p.lat, p.lng);
        const annot = new window.mapkit.MarkerAnnotation(coord, {
          title: expectedTitle,
          subtitle: isSearchActive ? `${zName} • ${p.address}` : p.address,
          color: pinColor,
          glyphColor: glyphColor,
          glyphText: glyph,
          titleVisibility: (showSearchTitles || isRecent || isSelected || isPartner) ? window.mapkit.FeatureVisibility.Visible : window.mapkit.FeatureVisibility.Hidden,
          subtitleVisibility: window.mapkit.FeatureVisibility.Hidden,
          calloutEnabled: true,
          animates: false,
          selected: isSelected,
        });
        (annot as unknown as { __pharmacyId?: string }).__pharmacyId = p.id;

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

        annotsToAdd.push(annot);
        annotsMap.set(p.id, annot);
      }
    }
    if (annotsToAdd.length > 0) {
      try {
        if (typeof map.addAnnotations === 'function') {
          map.addAnnotations(annotsToAdd);
        } else {
          for (const a of annotsToAdd) map.addAnnotation(a);
        }
      } catch {}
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

  // Pan & Zoom Apple Map directly onto selected pharmacy
  useEffect(() => {
    const map = appleMapRef.current;
    if (!map || !selectedPharmacyId || !window.mapkit) return;
    const p = pharmacies.find((ph) => ph.id === selectedPharmacyId);
    if (p) {
      // Zoom into close street level view (span 0.006)
      map.setRegionAnimated(
        new window.mapkit.CoordinateRegion(
          new window.mapkit.Coordinate(p.lat, p.lng),
          new window.mapkit.CoordinateSpan(0.006, 0.006)
        ),
        true
      );

      const annot = appleAnnotationsRef.current.get(selectedPharmacyId);
      if (annot) {
        try {
          map.selectedAnnotation = annot;
        } catch {}
      }
    }
  }, [selectedPharmacyId, pharmacies]);

  const fitZonesRegion = (zonesToFit: LahoreZone[]) => {
    const selectedDefs = LAHORE_ZONES.filter((z) => zonesToFit.includes(z.id));
    if (selectedDefs.length === 0) {
      setViewport({
        minLat: LAHORE_CENTER.lat - LAHORE_SPAN.latDelta / 2,
        maxLat: LAHORE_CENTER.lat + LAHORE_SPAN.latDelta / 2,
        minLng: LAHORE_CENTER.lng - LAHORE_SPAN.lngDelta / 2,
        maxLng: LAHORE_CENTER.lng + LAHORE_SPAN.lngDelta / 2,
        zoomSpan: LAHORE_SPAN.latDelta,
      });

      if (appleMapRef.current && window.mapkit) {
        appleMapRef.current.setRegionAnimated(
          new window.mapkit.CoordinateRegion(
            new window.mapkit.Coordinate(LAHORE_CENTER.lat, LAHORE_CENTER.lng),
            new window.mapkit.CoordinateSpan(LAHORE_SPAN.latDelta, LAHORE_SPAN.lngDelta)
          ),
          true
        );
      }
      return;
    }

    let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
    for (const zone of selectedDefs) {
      for (const [lng, lat] of zone.polygon) {
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
      }
    }

    const centerLat = (minLat + maxLat) / 2;
    const centerLng = (minLng + maxLng) / 2;
    const padFactor = selectedDefs.length > 1 ? 1.38 : 1.5;
    const latDelta = Math.max((maxLat - minLat) * padFactor, 0.045);
    const lngDelta = Math.max((maxLng - minLng) * padFactor, 0.045);

    setViewport({
      minLat: minLat - 0.015,
      maxLat: maxLat + 0.015,
      minLng: minLng - 0.015,
      maxLng: maxLng + 0.015,
      zoomSpan: latDelta,
    });

    if (appleMapRef.current && window.mapkit) {
      const center = new window.mapkit.Coordinate(centerLat, centerLng);
      const span = new window.mapkit.CoordinateSpan(latDelta, lngDelta);
      appleMapRef.current.setRegionAnimated(new window.mapkit.CoordinateRegion(center, span), true);
    }
  };

  // Auto-fit union bounding box whenever active selected zones change
  const prevActiveZonesKeyRef = useRef<string>(activeZonesKey);
  useEffect(() => {
    if (prevActiveZonesKeyRef.current === activeZonesKey) return;
    prevActiveZonesKeyRef.current = activeZonesKey;
    fitZonesRegion(activeZones);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeZonesKey]);

  // ── Measurement Line & Points Sync (Apple Maps) ─────────────────
  useEffect(() => {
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
    if (zoneId === 'all' || !zoneId) {
      clearZones();
      return;
    }
    setFilter({ zone: zoneId as LahoreZone });
    if (!mapSettings.showMarkers) {
      setMapSettings({ showMarkers: true });
    }
  };

  // Pre-fill coordinates inside active zone (prefers map center if within active zone)
  const handleAddPharmacyInZone = () => {
    const mapCenter = appleMapRef.current?.region?.center;
    if (mapCenter) {
      const centerZone = assignZone(mapCenter.latitude, mapCenter.longitude);
      if (activeZones.length === 0 || activeZones.includes(centerZone)) {
        setAddModalCoords({ lat: mapCenter.latitude, lng: mapCenter.longitude });
        return;
      }
    }
    const targetZone = activeZones[activeZones.length - 1];
    const zDef = LAHORE_ZONES.find((z) => z.id === targetZone);
    if (zDef) {
      setAddModalCoords({ lat: zDef.center.lat, lng: zDef.center.lng });
    } else {
      setAddModalCoords({ lat: LAHORE_CENTER.lat, lng: LAHORE_CENTER.lng });
    }
  };

  return (
    <div className="relative w-full h-full bg-gis-bg overflow-hidden">
      {/* ── Apple MapKit Container ── */}
      <div
        ref={appleContainerRef}
        id="pharmacy-map"
        className="w-full h-full"
      />

      {/* ── Live Apple Maps Scan / Zone Toast ── */}
      {scanResultToast && (
        <div className="pointer-events-none absolute top-14 right-4 z-[1050] bg-gis-panel/95 backdrop-blur-md border border-emerald-500/80 rounded-xl px-3.5 py-2 shadow-2xl text-gis-text text-xs flex items-center gap-2 max-w-md">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
          <span className="font-semibold text-white">{scanResultToast}</span>
        </div>
      )}

      {/* ── Non-overlapping Top Toolbar + Left HUD Stack ── */}
      <div className="absolute inset-x-2.5 md:inset-x-3 top-2.5 md:top-3 z-[1000] flex flex-col gap-2 md:gap-2.5 pointer-events-none">
        {/* Compact Top Banner when Interactive Zone Mode is active before zone selection */}
        {filter.zoneMode && activeZones.length === 0 && (
          <ZoneModeActiveBanner
            onExitZoneMode={() => {
              setZoneMode(false);
              clearZones();
            }}
          />
        )}

        {/* Left HUD Column (desktop full stack; mobile clean expandable popovers) */}
        <div className="order-2 self-start flex flex-col gap-2 w-[calc(100%-52px)] md:w-[385px] max-w-full">
          {/* ── Floating Sparse 1.5 km Grid HUD ── */}
          {filter.sparseCoverageFilter && (
            <>
              {/* Full HUD Card (always visible on md+, toggled via mobile top-left pill on < md) */}
              <div
                className={`order-1 ${
                  mobileHudExpanded ? 'flex' : 'hidden md:flex'
                } pointer-events-auto bg-gis-panel/95 backdrop-blur-xl border border-cyan-500/60 rounded-2xl md:rounded-xl px-3.5 py-2.5 shadow-2xl text-gis-text flex-col gap-2 max-h-[44dvh] md:max-h-none overflow-y-auto`}
              >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-cyan-400 flex items-center gap-1.5 truncate">
                    <span>🎯 1.5 km Radius Filter (3 km Grid)</span>
                  </div>
                  <div className="text-[10px] text-gis-muted mt-0.5 flex flex-wrap items-center gap-x-1.5">
                    <span>
                      <span className="text-white font-semibold">{filtered.length}</span> Hubs shown
                    </span>
                    <span>•</span>
                    <span>
                      <span className="text-cyan-300 font-semibold">{sparseHiddenCount}</span> clustered hidden
                    </span>
                    {partnerHudCount > 0 && (
                      <>
                        <span>•</span>
                        <span
                          className="text-amber-300 font-semibold"
                          title="Partner pharmacies automatically show on the map without any 1.5 km overlap restriction"
                        >
                          ✓ {partnerHudCount} Partner{partnerHudCount === 1 ? '' : 's'} (No Limit)
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {((filter.sparseSeed || 0) > 0 ||
                    Object.values(filter.sparseTierSeeds || {}).some((n) => (n || 0) > 0)) && (
                    <button
                      onClick={resetSparseShuffle}
                      className="px-1.5 py-1 rounded bg-gis-bg hover:bg-gis-border border border-gis-border text-[10px] font-semibold text-gis-muted hover:text-white transition-colors"
                      title="Reset all tiers back to default highest-hours priority"
                    >
                      ↺
                    </button>
                  )}
                  <button
                    onClick={() => shuffleSparseTier()}
                    className="px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/40 border border-cyan-400/50 text-[10px] font-semibold text-cyan-300 transition-colors flex items-center gap-1"
                    title="Shuffle all operating tiers randomly at once"
                  >
                    <Shuffle size={11} />
                    <span>Shuffle All</span>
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
              <div className="pt-1.5 border-t border-cyan-500/25 space-y-1">
                <div className="text-[9px] text-gis-muted">
                  Click any tier below to shuffle independently:
                </div>
                <TierBreakdownBadges
                  counts={filteredTierCounts}
                  selectedCategories={filter.operatingCategories}
                  tierSeeds={filter.sparseTierSeeds}
                  globalSeed={filter.sparseSeed}
                  onShuffleTier={shuffleSparseTier}
                  className="gap-1.5"
                />
              </div>
              {(sparsePinnedIds.length > 0 || sparseExcludedIds.length > 0) && (
                <div className="pt-1.5 border-t border-cyan-500/25 flex items-center justify-between gap-2 text-[10px]">
                  <span className="text-cyan-200 font-medium">
                    📌 Manual:{' '}
                    {sparsePinnedIds.length > 0 && (
                      <span className="text-emerald-300 font-semibold">+{sparsePinnedIds.length} added</span>
                    )}
                    {sparsePinnedIds.length > 0 && sparseExcludedIds.length > 0 && ' • '}
                    {sparseExcludedIds.length > 0 && (
                      <span className="text-rose-300 font-semibold">−{sparseExcludedIds.length} removed</span>
                    )}
                  </span>
                  <button
                    onClick={clearSparseManualOverrides}
                    className="px-1.5 py-0.5 rounded bg-gis-bg hover:bg-gis-border border border-gis-border text-[9px] text-gis-muted hover:text-white transition-colors"
                    title="Clear all manually added/removed points from 1.5 km filter"
                  >
                    <span>Clear Manual</span>
                  </button>
                </div>
              )}
              </div>
            </>
          )}

          {/* ── Floating Multi-Branch Search HUD ── */}
          {isSearchActive && (
            <div className="order-2 pointer-events-auto bg-gis-panel/95 backdrop-blur-md border border-amber-500/60 rounded-xl px-3.5 py-2.5 shadow-2xl text-gis-text flex items-center justify-between gap-3">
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

          {/* ── Interactive Multi-Zone Mode HUD (Metrics + View / Edit / Add / Remove) ── */}
          <ZoneManagerHud
            activeZones={activeZones}
            zoneSummary={zoneSummary}
            pharmacies={pharmacies}
            filtered={filtered}
            sparseCoverageFilter={Boolean(filter.sparseCoverageFilter)}
            mapSettings={mapSettings}
            isScanningApple={isScanningApple}
            onToggleZone={handleInteractiveZoneToggle}
            onClearZones={clearZones}
            onFitZones={() => fitZonesRegion(activeZones)}
            onAddPharmacyInZone={handleAddPharmacyInZone}
            onScanZone={handleScanAppleViewport}
            onShowCircles={() => setMapSettings({ showCoverageCircles: true })}
            onShowMarkers={() => setMapSettings({ showMarkers: true })}
          />
        </div>

        {/* ── Mobile Native maps.apple.com Top Overlay (hidden on md+) ── */}
        <div className="order-1 md:hidden w-full pointer-events-none">
          {/* Top-Left: Clean empty map by default; shows slim dismissible chip only when active zone/partner/new filter is applied */}
          <div className="flex flex-wrap items-center gap-1.5 max-w-[calc(100%-52px)] pointer-events-auto">
            {activeZones.length > 0 && (
              <button
                type="button"
                onClick={clearZones}
                className="bg-indigo-600/90 backdrop-blur-xl border border-indigo-400/70 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg flex items-center gap-1"
              >
                <MapPin size={11} />
                <span className="truncate max-w-[140px]">
                  {activeZones.length === 1 ? LAHORE_ZONES.find((z) => z.id === activeZones[0])?.name || activeZones[0] : `${activeZones.length} Zones`}
                </span>
                <X size={11} className="opacity-80" />
              </button>
            )}
            {filter.partnerFilter === 'partners_only' && (
              <button
                type="button"
                onClick={() => setFilter({ partnerFilter: 'all' })}
                className="bg-orange-600/90 backdrop-blur-xl border border-amber-400 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg flex items-center gap-1"
              >
                <span>✓ Partners Only</span>
                <X size={11} />
              </button>
            )}
            {recentPharmaciesCount > 0 && filter.showRecentlyAddedOnly && (
              <button
                type="button"
                onClick={() => setFilter({ showRecentlyAddedOnly: false })}
                className="bg-cyan-500 text-black border border-cyan-300 rounded-full px-2.5 py-1 text-[11px] font-bold shadow-lg flex items-center gap-1"
              >
                <span>⚡ New ({recentPharmaciesCount})</span>
                <X size={11} />
              </button>
            )}
          </div>

          {/* Top-Right Apple Maps Vertical Glass Control Capsule (anchored top-right so it never pushes left chips/pills down) */}
          <div className="absolute right-0 top-0 pointer-events-auto flex flex-col items-end z-20">
            <div className="bg-[#1c1f2b]/90 backdrop-blur-xl border border-white/15 rounded-2xl shadow-2xl divide-y divide-white/10 flex flex-col overflow-hidden w-10">
              <button
                type="button"
                onClick={() => {
                  setMobileToolsOpen((v) => !v);
                  setMobileHudExpanded(false);
                }}
                className={`h-10 flex items-center justify-center transition-colors ${
                  mobileToolsOpen
                    ? 'bg-gis-accent text-white'
                    : 'text-slate-200 hover:text-white active:bg-white/10'
                }`}
                aria-label="Map Layers and Tools"
                aria-expanded={mobileToolsOpen}
                title="Map Controls & Layers"
              >
                <SlidersHorizontal size={16} />
              </button>
              <button
                type="button"
                onClick={() => fitZonesRegion(activeZones)}
                className="h-10 flex items-center justify-center text-slate-200 hover:text-emerald-300 active:bg-white/10 transition-colors"
                aria-label="Recenter map"
                title="Recenter Map"
              >
                <LocateFixed size={16} />
              </button>
              <button
                type="button"
                onClick={() => {
                  let cLat = LAHORE_CENTER.lat;
                  let cLng = LAHORE_CENTER.lng;
                  if (appleMapRef.current?.region) {
                    cLat = appleMapRef.current.region.center.latitude;
                    cLng = appleMapRef.current.region.center.longitude;
                  }
                  setAddModalCoords({ lat: cLat, lng: cLng });
                }}
                className="h-10 flex items-center justify-center text-blue-400 hover:text-white active:bg-white/10 transition-colors"
                aria-label="Add Pharmacy"
                title="Add Pharmacy"
              >
                <Plus size={18} />
              </button>
            </div>

            {/* Clean Apple Maps Layers & Controls Popover */}
            {mobileToolsOpen && (
              <div className="absolute right-12 top-0 w-64 max-w-[calc(100vw-68px)] max-h-[70dvh] overflow-y-auto bg-[#161922]/95 backdrop-blur-2xl border border-white/15 rounded-2xl shadow-2xl p-3 space-y-2.5 text-xs text-gis-text z-20">
                <div className="flex items-center justify-between pb-1.5 border-b border-white/10">
                  <span className="font-bold text-[11px] uppercase tracking-wider text-slate-300">
                    Map &amp; Layers
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileToolsOpen(false)}
                    className="p-1 text-gis-muted hover:text-white"
                    aria-label="Close map controls"
                  >
                    <X size={13} />
                  </button>
                </div>

                {/* Theme & Zone Selector */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setMapSettings({
                        appleColorScheme: mapSettings.appleColorScheme === 'light' ? 'dark' : 'light',
                      })
                    }
                    className="py-1.5 px-2.5 rounded-xl bg-gis-bg border border-gis-border flex items-center gap-1.5 font-semibold text-gis-text shrink-0"
                  >
                    {mapSettings.appleColorScheme === 'light' ? (
                      <>
                        <Moon size={12} className="text-cyan-300" />
                        <span>Dark</span>
                      </>
                    ) : (
                      <>
                        <Sun size={12} className="text-amber-300" />
                        <span>Light</span>
                      </>
                    )}
                  </button>
                  <select
                    aria-label="Select Lahore zone"
                    className="flex-1 min-w-0 bg-gis-bg border border-gis-border rounded-xl px-2 py-1.5 text-xs text-gis-text outline-none"
                    value={activeZones.length === 0 ? '' : activeZones.length === 1 ? activeZones[0] : '__multi__'}
                    onChange={(e) => {
                      if (e.target.value !== '__multi__') {
                        jumpToZone(e.target.value || 'all');
                        setMobileToolsOpen(false);
                      }
                    }}
                  >
                    <option value="">All Zones ({pharmacies.length})</option>
                    {LAHORE_ZONES.map((z) => (
                      <option key={z.id} value={z.id}>{z.name}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFilter({ sparseCoverageFilter: !filter.sparseCoverageFilter })}
                    className={`py-2 px-2 rounded-xl border font-semibold flex items-center justify-center gap-1 ${
                      filter.sparseCoverageFilter
                        ? 'bg-cyan-600/30 border-cyan-400 text-cyan-200'
                        : 'bg-gis-bg border-gis-border text-gis-muted'
                    }`}
                  >
                    <Target size={12} />
                    <span>3km Grid</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !filter.zoneMode;
                      setZoneMode(next);
                      setMobileToolsOpen(false);
                    }}
                    className={`py-2 px-2 rounded-xl border font-semibold flex items-center justify-center gap-1 ${
                      filter.zoneMode
                        ? 'bg-indigo-600/40 border-indigo-400 text-white'
                        : 'bg-gis-bg border-gis-border text-gis-muted'
                    }`}
                  >
                    <MapIcon size={12} />
                    <span>Zone Mode</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      handleScanAppleViewport();
                    }}
                    disabled={isScanningApple}
                    className="py-2 px-2 rounded-xl border border-gis-border bg-gis-bg text-emerald-300 font-semibold flex items-center justify-center gap-1 disabled:opacity-60"
                  >
                    <Radar size={12} />
                    <span>{isScanningApple ? 'Scanning…' : 'Scan Area'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !isMeasuring;
                      setIsMeasuring(next);
                      if (!next) setMeasurePoints([]);
                      setMobileToolsOpen(false);
                    }}
                    className={`py-2 px-2 rounded-xl border font-semibold flex items-center justify-center gap-1 ${
                      isMeasuring
                        ? 'bg-cyan-600 border-cyan-400 text-white'
                        : 'bg-gis-bg border-gis-border text-gis-text'
                    }`}
                  >
                    <Ruler size={12} />
                    <span>{isMeasuring ? 'Measuring' : 'Measure'}</span>
                  </button>
                </div>

                {filter.sparseCoverageFilter && (
                  <button
                    type="button"
                    onClick={() => shuffleSparseTier()}
                    className="w-full py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Shuffle size={12} />
                    <span>Shuffle 1.5 km Hubs ({filtered.length})</span>
                  </button>
                )}

                <div className="pt-1.5 border-t border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-gis-muted">1.5 km Circles</span>
                    <button
                      type="button"
                      onClick={() =>
                        setMapSettings({ showCoverageCircles: !mapSettings.showCoverageCircles })
                      }
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                        mapSettings.showCoverageCircles
                          ? 'bg-gis-accent border-gis-accent text-white'
                          : 'bg-gis-bg border-gis-border text-gis-muted'
                      }`}
                    >
                      {mapSettings.showCoverageCircles ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ['all', 'All'],
                        ['partners', 'Partners'],
                        ['verified_247', '24/7'],
                      ] as const
                    ).map(([mode, lbl]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setMapSettings({ coverageCircleMode: mode })}
                        className={`py-1 rounded-lg border text-[10px] font-semibold ${
                          mapSettings.coverageCircleMode === mode
                            ? 'bg-orange-500/25 border-amber-400 text-amber-200'
                            : 'bg-gis-bg border-gis-border text-gis-muted'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Compact Mobile Pin Legend */}
                <div className="pt-1.5 border-t border-white/10 flex flex-wrap gap-x-2.5 gap-y-1 text-[10px] text-gis-muted">
                  <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                    <span className="w-2 h-2 rounded-full bg-[#f97316]" /> Partner
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#22c55e]" /> 24h
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#22d3ee]" /> 20h+
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#6366f1]" /> 15h+
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#d946ef]" /> 12h+
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-white border border-slate-600" /> Unk
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMobileToolsOpen(false);
                    usePharmacyStore.getState().setMobileDrawerOpen(true);
                  }}
                  className="w-full py-2 px-2.5 rounded-xl bg-gis-accent hover:bg-blue-600 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow"
                >
                  <span>Filters, Pharmacy List &amp; Analytics</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ── Desktop Top Map Action Toolbar (preserved verbatim on md+) ── */}
        <div className="order-1 hidden md:flex flex-wrap justify-end items-center gap-2 max-w-full pointer-events-auto">
        {/* Apple Maps Dark / Light Theme Toggle */}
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

        {/* Highlight & Convert Recently Added Pharmacies */}
        {recentPharmaciesCount > 0 && (
          <div className="flex items-center gap-1 bg-gis-panel/90 backdrop-blur-md border border-cyan-500/40 rounded-lg p-0.5 shadow-lg">
            <button
              onClick={() => setFilter({ showRecentlyAddedOnly: !filter.showRecentlyAddedOnly })}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all ${
                filter.showRecentlyAddedOnly
                  ? 'bg-cyan-500 text-black shadow-sm font-bold animate-pulse'
                  : 'bg-cyan-950/60 text-cyan-300 hover:text-white hover:bg-cyan-900/80'
              }`}
              title="Filter and show only newly discovered pharmacies from this session"
            >
              <span>⚡ New Discovered ({recentPharmaciesCount})</span>
            </button>
            <button
              onClick={() => {
                const count = recentPharmaciesCount;
                convertAllNewToExisting();
                setScanResultToast(`✅ Converted ${count} newly discovered pharmacies into permanent existing records!`);
                setTimeout(() => setScanResultToast(null), 4500);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-600/85 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm transition-all border border-emerald-400/50 hover:shadow-emerald-600/30 active:scale-95 cursor-pointer"
              title="Convert all newly discovered pharmacies into permanent existing records and clear new discovery history"
            >
              <CheckCheck size={14} className="text-emerald-200" />
              <span>Convert All to Existing</span>
            </button>
          </div>
        )}

        {/* Interactive Zone Mode Toggle */}
        <button
          onClick={() => {
            const next = !filter.zoneMode;
            setZoneMode(next);
            if (next) {
              showToastNotice(
                '🗺️ Zone Mode ON — click any zone name badge or double-click areas on map to combine zones',
                3800
              );
            }
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold shadow-lg transition-all ${
            filter.zoneMode
              ? 'bg-indigo-600 border-indigo-400 text-white shadow-indigo-900/40'
              : 'bg-gis-panel/90 backdrop-blur-md border-gis-border text-gis-text hover:border-indigo-400 hover:text-white'
          }`}
          title="Highlight zone name popups on map & double-click zones to select multiple zones simultaneously"
        >
          <MapIcon size={13} />
          <span>
            {filter.zoneMode
              ? activeZones.length > 0
                ? `Zone Mode (${activeZones.length})`
                : 'Zone Mode: ON'
              : 'Zone Mode'}
          </span>
        </button>

        {/* Quick Area Jump */}
        <div className="bg-gis-panel/90 backdrop-blur-md border border-gis-border rounded-lg shadow-lg flex items-center px-2 py-1">
          <MapPin size={12} className="text-gis-accent mr-1 shrink-0" />
          <select
            className="bg-transparent text-xs text-gis-text outline-none cursor-pointer max-w-[160px]"
            value={activeZones.length === 0 ? '' : activeZones.length === 1 ? activeZones[0] : '__multi__'}
            onChange={(e) => {
              if (e.target.value !== '__multi__') {
                jumpToZone(e.target.value || 'all');
              }
            }}
          >
            <option value="" className="bg-gis-panel text-gis-text">All Zones / Overview</option>
            {activeZones.length > 1 && (
              <option value="__multi__" disabled className="bg-gis-panel text-indigo-300">
                {activeZones.length} Zones Selected
              </option>
            )}
            {LAHORE_ZONES.map((z) => (
              <option key={z.id} value={z.id} className="bg-gis-panel text-gis-text">
                {z.name}
              </option>
            ))}
          </select>
        </div>

        {/* Clear Individual Circles Button */}
        {mapSettings.showCoverageCircles &&
          mapSettings.coverageCircleMode === 'selected' &&
          mapSettings.selectedPharmacyIds.size > 0 && (
          <button
            onClick={() => {
              clearSelectedCircles();
              selectPharmacy(null);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-500/60 bg-blue-600/20 hover:bg-blue-600/40 text-blue-200 text-xs font-semibold shadow-lg transition-all"
            title="Clear all individual pharmacy coverage circles"
          >
            <span>Clear {mapSettings.selectedPharmacyIds.size} {mapSettings.selectedPharmacyIds.size === 1 ? 'Circle' : 'Circles'}</span>
          </button>
        )}

        {/* 3 km Grid Sparse Coverage Filter Button */}
        <button
          onClick={() => setFilter({ sparseCoverageFilter: !filter.sparseCoverageFilter })}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold shadow-lg transition-all ${
            filter.sparseCoverageFilter
              ? 'bg-cyan-600 border-cyan-400 text-white shadow-cyan-900/40'
              : 'bg-gis-panel/90 backdrop-blur-md border-gis-border text-gis-text hover:border-cyan-400 hover:text-white'
          }`}
          title="Filter pharmacies area-wise so each real pharmacy covers a 1.5 km radius circle (3 km diameter) with clustered pharmacies removed"
        >
          <Target size={13} />
          <span>{filter.sparseCoverageFilter ? '3 km Grid: ON' : '3 km Grid Filter'}</span>
        </button>

        {/* Scan & Extract Apple Maps in View (Symmetrical & High Contrast) */}
        <button
          onClick={handleScanAppleViewport}
          disabled={isScanningApple}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold shadow-lg transition-all ${
            isScanningApple
              ? 'bg-amber-950/60 border-amber-500/70 text-amber-300 animate-pulse'
              : 'bg-gis-panel/90 backdrop-blur-md border-gis-border text-gis-text hover:border-emerald-400 hover:text-white'
          }`}
          title="Extract all registered pharmacies directly from Apple Maps API in this view"
        >
          {isScanningApple ? (
            <Loader2 size={13} className="animate-spin text-amber-300" />
          ) : (
            <Radar size={13} className="text-emerald-400" />
          )}
          <span>{isScanningApple ? 'Scanning…' : 'Scan Apple Maps'}</span>
        </button>

        {/* Measure Distance Button */}
        <button
          onClick={() => {
            const next = !isMeasuring;
            setIsMeasuring(next);
            if (!next) setMeasurePoints([]);
          }}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold shadow-lg transition-all ${
            isMeasuring
              ? 'bg-cyan-600 border-cyan-400 text-white animate-pulse'
              : 'bg-gis-panel/90 backdrop-blur-md border-gis-border text-gis-text hover:border-cyan-400 hover:text-white'
          }`}
          title="Measure Distance between 2 Pharmacies or Map Points"
        >
          <Ruler size={13} />
          <span>{isMeasuring ? 'Measuring ON' : 'Measure'}</span>
        </button>

        {/* Add / Search Pharmacy Button */}
        <button
          onClick={() => {
            let cLat = LAHORE_CENTER.lat;
            let cLng = LAHORE_CENTER.lng;
            if (appleMapRef.current?.region) {
              cLat = appleMapRef.current.region.center.latitude;
              cLng = appleMapRef.current.region.center.longitude;
            }
            setAddModalCoords({ lat: cLat, lng: cLng });
          }}
          className="flex items-center gap-1 bg-gis-accent hover:bg-blue-600 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold shadow-lg transition-colors cursor-pointer"
          title="Search & Add Pharmacy by Name from Apple Maps or Coordinates"
        >
          <Plus size={13} />
          <span>Add Pharmacy</span>
        </button>
        </div>
      </div>

      {/* Floating Instructions Banner (desktop bottom-right; hidden on mobile touch devices) */}
      {!zoneSummary && !isMeasuring && (
        <div className="hidden md:flex absolute bottom-3 right-3 z-[1000] bg-gis-panel/85 backdrop-blur-md border border-gis-border/70 rounded-lg px-2.5 py-1.5 text-[11px] text-gis-muted shadow-md items-center gap-2 pointer-events-none">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span>Right-click anywhere to add pharmacy • Click pin to inspect</span>
        </div>
      )}

      {/* Loaded Count Pill (desktop bottom-left; mobile summary is in the bottom sheet header) */}
      <div className="hidden md:flex absolute bottom-3 left-4 z-[990] bg-gis-panel/90 backdrop-blur-md border border-gis-border px-3 py-1.5 rounded-lg text-xs font-mono shadow-lg flex-wrap items-center gap-2 max-w-[calc(100%-320px)]">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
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
        {filtered.length > 0 && (
          <TierBreakdownBadges
            counts={filteredTierCounts}
            selectedCategories={filter.operatingCategories}
            compact
            className="hidden xl:flex pl-2 border-l border-gis-border/70 font-sans"
          />
        )}
        {!mapSettings.showMarkers && (
          <span className="text-amber-400 text-[10px] font-medium ml-1">
            (Pins hidden)
          </span>
        )}
      </div>

      {/* ── Distance Measurement HUD ── */}
      {isMeasuring && (
        <div className="fixed md:absolute bottom-[100px] md:bottom-6 left-1/2 -translate-x-1/2 z-[1050] md:z-[1000] bg-gis-panel/95 backdrop-blur-md border border-cyan-500/50 rounded-xl p-3.5 shadow-2xl text-gis-text w-[calc(100vw-24px)] md:w-auto md:min-w-[330px] max-w-[440px]">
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
