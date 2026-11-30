// Minimal MapKit JS type declarations to supplement @types/mapkit-js
// Full types: https://developer.apple.com/documentation/mapkitjs

declare namespace mapkit {
  function init(options: { authorizationCallback: (done: (token: string) => void) => void; language?: string }): void;
  function addEventListener(event: string, handler: (e?: unknown) => void): void;
  function removeEventListener(event: string, handler: (e?: unknown) => void): void;

  class Coordinate {
    constructor(latitude: number, longitude: number);
    latitude: number;
    longitude: number;
  }

  class CoordinateSpan {
    constructor(latitudeDelta: number, longitudeDelta: number);
    latitudeDelta: number;
    longitudeDelta: number;
  }

  class CoordinateRegion {
    constructor(center: Coordinate, span: CoordinateSpan);
    center: Coordinate;
    span: CoordinateSpan;
  }

  class CameraZoomRange {
    constructor(minCameraDistance?: number, maxCameraDistance?: number);
    minCameraDistance: number;
    maxCameraDistance: number;
  }

  class CameraBoundary {
    constructor(coordinateRegion: CoordinateRegion);
    coordinateRegion: CoordinateRegion;
  }

  class Map {
    constructor(element: HTMLElement, options?: Record<string, unknown>);
    center: Coordinate;
    region: CoordinateRegion;
    cameraZoomRange?: CameraZoomRange;
    cameraBoundary?: CameraBoundary;
    mapType: string;
    colorScheme?: string;
    showsPointsOfInterest?: boolean;
    pointOfInterestFilter?: PointOfInterestFilter;
    selectedAnnotation?: Annotation | MarkerAnnotation | null;
    annotations?: (Annotation | MarkerAnnotation)[];
    overlays?: (CircleOverlay | PolygonOverlay | unknown)[];
    addAnnotation(annotation: Annotation | MarkerAnnotation): void;
    addAnnotations(annotations: (Annotation | MarkerAnnotation)[]): void;
    removeAnnotation(annotation: Annotation | MarkerAnnotation): void;
    removeAnnotations(annotations: (Annotation | MarkerAnnotation)[]): void;
    addOverlay(overlay: CircleOverlay | PolygonOverlay | unknown): void;
    addOverlays(overlays: (CircleOverlay | PolygonOverlay | unknown)[]): void;
    removeOverlay(overlay: CircleOverlay | PolygonOverlay | unknown): void;
    removeOverlays(overlays: (CircleOverlay | PolygonOverlay | unknown)[]): void;
    destroy?(): void;
    setCenterAnimated(coord: Coordinate, animate?: boolean): void;
    setRegionAnimated(region: CoordinateRegion, animate?: boolean): void;
    setCameraZoomRangeAnimated(cameraZoomRange: CameraZoomRange, animate?: boolean): void;
    addEventListener(event: string, handler: (e?: unknown) => void): void;
    convertPointOnPageToCoordinate?(point: DOMPoint): Coordinate;
    static MapTypes: { Standard: string; Satellite: string; Hybrid: string };
    static ColorSchemes: { Light: string; Dark: string };
  }

  class Annotation {
    constructor(
      coord: Coordinate,
      factory: (coord: Coordinate, options: unknown) => HTMLElement,
      options?: {
        calloutEnabled?: boolean;
        animates?: boolean;
        collisionMode?: string;
        displayPriority?: number;
        data?: Record<string, unknown>;
      }
    );
    coordinate: Coordinate;
    element?: HTMLElement;
    data?: Record<string, unknown>;
    addEventListener(event: string, handler: (e?: unknown) => void): void;
    static CollisionMode: { Rectangle: string; Circle: string; None: string };
    static DisplayPriority: { Low: number; High: number; Required: number };
  }

  class MarkerAnnotation {
    constructor(coord: Coordinate, options?: {
      title?: string;
      subtitle?: string;
      color?: string;
      glyphColor?: string;
      selectedGlyphColor?: string;
      glyphText?: string;
      selected?: boolean;
      titleVisibility?: string;
      subtitleVisibility?: string;
      calloutEnabled?: boolean;
      animates?: boolean;
      data?: Record<string, unknown>;
    });
    addEventListener(event: string, handler: (e?: unknown) => void): void;
    title?: string;
    subtitle?: string;
    selected: boolean;
    color: string;
    glyphColor?: string;
    selectedGlyphColor?: string;
    glyphText?: string;
    titleVisibility: string;
    subtitleVisibility: string;
    data: Record<string, unknown>;
    element?: HTMLElement;
  }

  class CircleOverlay {
    constructor(coord: Coordinate, radius: number, options?: { style?: Style });
    style: Style;
  }

  class PolygonOverlay {
    constructor(points: Coordinate[][] | Coordinate[], options?: { style?: Style });
    style: Style;
  }

  class PolylineOverlay {
    constructor(points: Coordinate[], options?: { style?: Style });
    style: Style;
  }

  class Style {
    constructor(options?: {
      strokeColor?: string;
      strokeOpacity?: number;
      lineWidth?: number;
      lineDash?: number[];
      fillColor?: string;
      fillOpacity?: number;
    });
  }

  class Search {
    constructor(options?: { region?: CoordinateRegion; includePointsOfInterest?: boolean; includeAddresses?: boolean });
    search(query: string, callback: (err: unknown, data: { places: Place[] }) => void): void;
  }

  class PointsOfInterestSearch {
    constructor(options?: { region?: CoordinateRegion; pointOfInterestFilter?: PointOfInterestFilter });
    search(callback: (err: unknown, data: { places: Place[] }) => void): void;
  }

  class PointOfInterestFilter {
    static filterIncludingAllCategories: PointOfInterestFilter;
    static filterExcludingAllCategories: PointOfInterestFilter;
    static including(categories: string[]): PointOfInterestFilter;
    static excluding(categories: string[]): PointOfInterestFilter;
  }

  namespace PointOfInterestCategory {
    const pharmacy: string;
  }

  namespace FeatureVisibility {
    const Adaptive: string;
    const Hidden: string;
    const Visible: string;
  }

  interface Place {
    name: string;
    coordinate: Coordinate;
    formattedAddress: string;
    locality?: string;
    country?: string;
    pointOfInterestCategory?: string;
  }
}

