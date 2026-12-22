export interface LmsUser {
  email: string;
  name: string;
  avatarUrl?: string;
  role: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
}

export interface TakeoffReportData {
  dwgTitle: string;
  generatedAt: string;
  units: string;
  earthwork: Array<{
    station: string;
    cutAreaM2: number;
    fillAreaM2: number;
    cutVolM3: number;
    fillVolM3: number;
    shrinkFactor: number;
  }>;
  pavement: Array<{
    corridor: string;
    layer: string;
    thicknessM: number;
    areaM2: number;
    volumeM3: number;
  }>;
  linearElements: Array<{
    category: string;
    name: string;
    lengthM: number;
    count: number;
    notes: string;
  }>;
  traceability: Array<{
    handle: string;
    objectType: string;
    name: string;
    layer: string;
    details: string;
  }>;
}

export interface ProjectSummaryItem {
  id: string;
  name: string;
  dwgTitle: string;
  dwgId: string;
  messageCount: number;
  hasTakeoff: boolean;
  traceCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StatusResponse {
  ok: boolean;
  pairCode: string | null;
  connected: boolean;
  machineName: string | null;
  toolCount: number;
  activeDocument: {
    title: string;
    path: string;
    id: string;
    productVersion: string;
    language: string;
  } | null;
  storeMode: 'postgres' | 'json';
  hasServerGeminiKey: boolean;
}

export interface DrawingCatalog {
  surfaces: string[];
  alignments: string[];
  profiles: Array<{ name: string; alignmentName?: string; type?: string }>;
  corridors: string[];
  pointFormats: string[];
  surfaceStyles: string[];
  alignmentStyles: string[];
  profileStyles: string[];
  labelSets: string[];
  layers: string[];
  units?: string;
}
