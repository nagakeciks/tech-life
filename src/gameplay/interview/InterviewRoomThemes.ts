import type { CompanyVisualTheme } from './InterviewApiClient';

export interface InterviewRoomDecor {
  assetId: string;
  x: number;
  y: number;
  depth: number;
  scale?: number;
}

export interface InterviewRoomThemeDefinition {
  id: CompanyVisualTheme;
  label: string;
  wallColor: number;
  floorColor: number;
  panelColor: number;
  accentColor: number;
  decor: InterviewRoomDecor[];
}

export interface InterviewSceneSeatLayout {
  chair: {
    x: number;
    y: number;
    scale: number;
    flipX: boolean;
    depths: { back: number; seat: number; front: number };
    seatSurface: { x: number; y: number };
  };
  character: {
    x: number;
    y: number;
    scale: number;
    depth: number;
    flipX: boolean;
    facing: 'se' | 'sw';
    seatedBodyAnchor: { x: number; y: number };
  };
}

export interface InterviewSceneLayout {
  focus: { x: number; y: number };
  table: {
    assetId: 'desk_large_se' | 'conference_table';
    integratedChairs?: boolean;
    x: number;
    y: number;
    depth: number;
    scale: number;
    tabletop: {
      sourcePolygon: Array<{ x: number; y: number }>;
      center: { x: number; y: number };
      playerEdge: { x: number; y: number };
      interviewerEdge: { x: number; y: number };
    };
  };
  interviewer: InterviewSceneSeatLayout;
  player: InterviewSceneSeatLayout;
}

// The uploaded conference-table art contains six chairs in the PNG itself.
// Do not render additional chair sprites on top of its existing chairs.
// Artwork is resized with nearest-neighbour to 436x238 for a 1:1 scene scale.
// Coordinates refer to the 1180x760 Phaser scene, NOT the HTML overlay.
// Seating positions are calibrated against two of the integrated chair seats.
// Both characters still use the project's available front-three-quarter seated art;
// a true rear-facing seat requires dedicated sprite frames.
export const INTERVIEW_SCENE_LAYOUT: InterviewSceneLayout = {
  focus: { x: 304, y: 350 },
  table: {
    assetId: 'conference_table',
    integratedChairs: true,
    x: 304, y: 354, depth: 300, scale: 1,
    tabletop: {
      // Polygon in pixels of the resized 436x238 conference-table PNG.
      sourcePolygon: [
        { x: 84, y: 129 },
        { x: 285, y: 38 },
        { x: 361, y: 70 },
        { x: 166, y: 171 },
      ],
      center: { x: 310, y: 337 },
      playerEdge: { x: 210, y: 385 },
      interviewerEdge: { x: 409, y: 289 },
    },
  },
  interviewer: {
    chair: {
      // Embedded far-left chair; not rendered as a separate office asset.
      x: 231, y: 343, scale: 1, flipX: false,
      depths: { back: 295, seat: 296, front: 297 },
      seatSurface: { x: 231, y: 325 },
    },
    character: {
      x: 230, y: 347, scale: 1.18, depth: 330, flipX: false, facing: 'se',
      seatedBodyAnchor: { x: 231, y: 325 },
    },
  },
  player: {
    chair: {
      // Embedded near-right chair; no extra chair sprites.
      x: 383, y: 402, scale: 1, flipX: true,
      depths: { back: 355, seat: 356, front: 357 },
      seatSurface: { x: 383, y: 384 },
    },
    character: {
      x: 384, y: 406, scale: 1.18, depth: 370, flipX: true, facing: 'sw',
      seatedBodyAnchor: { x: 383, y: 384 },
    },
  },
};

export const INTERVIEW_ROOM_THEMES: Record<CompanyVisualTheme, InterviewRoomThemeDefinition> = {
  corporate: {
    id: 'corporate',
    label: 'Corporate interview suite',
    wallColor: 0x182b3d,
    floorColor: 0x2a4052,
    panelColor: 0x9bc7d2,
    accentColor: 0x55c4de,
    decor: [
      { assetId: 'glass_partition', x: 105, y: 214, depth: 175, scale: 1.15 },
      { assetId: 'glass_partition', x: 670, y: 214, depth: 175, scale: 1.15 },
      { assetId: 'office_art', x: 380, y: 168, depth: 180, scale: 1.1 },
      { assetId: 'plant_tall', x: 104, y: 512, depth: 455, scale: 1.05 },
      { assetId: 'plant_tall', x: 676, y: 512, depth: 455, scale: 1.05 },
    ],
  },
  startup: {
    id: 'startup',
    label: 'Technology startup studio',
    wallColor: 0x30243d,
    floorColor: 0x463a4e,
    panelColor: 0xe3b36c,
    accentColor: 0xf5a65b,
    decor: [
      { assetId: 'wall_display', x: 380, y: 168, depth: 180, scale: 1.1 },
      { assetId: 'laptop', x: 380, y: 370, depth: 325, scale: .82 },
      { assetId: 'noticeboard', x: 104, y: 188, depth: 180, scale: 1.08 },
      { assetId: 'waiting_sofa', x: 662, y: 510, depth: 460, scale: .92 },
      { assetId: 'plant_small', x: 108, y: 512, depth: 460, scale: 1.1 },
    ],
  },
  'it-services': {
    id: 'it-services',
    label: 'IT services technical room',
    wallColor: 0x172d2a,
    floorColor: 0x29423f,
    panelColor: 0x7fc6a5,
    accentColor: 0x66d19e,
    decor: [
      { assetId: 'whiteboard', x: 380, y: 166, depth: 180, scale: 1.16 },
      { assetId: 'server_rack_active', x: 98, y: 492, depth: 430, scale: 1.08 },
      { assetId: 'network_cabinet', x: 678, y: 492, depth: 430, scale: 1.08 },
      { assetId: 'wall_display', x: 650, y: 174, depth: 180, scale: .92 },
      { assetId: 'plant_small', x: 156, y: 512, depth: 460, scale: 1.0 },
    ],
  },
};

export function getInterviewRoomTheme(theme: CompanyVisualTheme): InterviewRoomThemeDefinition {
  return INTERVIEW_ROOM_THEMES[theme];
}
