export type AgentId = "mike" | "emma" | "bob" | "alex" | "iris" | "sarah";

export type WorkspaceMode = "team" | "engineer";

export type BuildIntent = "build" | "plan";

export interface AgentProfile {
  id: AgentId;
  name: string;
  role: string;
  shortRole: string;
  tagline: string;
  accentColor: string;
  bgGradient: string;
  badgeBg: string;
  badgeText: string;
  avatarEmoji: string;
}

export interface AgentStep {
  id: string;
  label: string;
  detail?: string;
  status: "running" | "done" | "error";
  fileTarget?: string;
}

export interface PrdArtifact {
  type: "prd";
  appName: string;
  positioning: string;
  targetUsers: string;
  coreFeatures: string[];
  designSystem: {
    vibe: string;
    primaryColor: string;
    surfaceStyle: string;
  };
}

export interface ArchitectureArtifact {
  type: "architecture";
  techStack: string[];
  stateStrategy: string;
  filePlan: Array<{
    path: string;
    purpose: string;
  }>;
}

export interface CodeDiffArtifact {
  type: "code_diff";
  versionNumber: number;
  versionTitle: string;
  changedFiles: Array<{
    path: string;
    action: "created" | "updated";
    lines: number;
  }>;
  highlights: string[];
}

export interface ResearchArtifact {
  type: "research";
  topic: string;
  insights: string[];
  recommendations: string[];
}

export interface SeoArtifact {
  type: "seo";
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  ogTagline: string;
}

export interface IssueReportArtifact {
  type: "issue_report";
  errorMessage: string;
  fileHint?: string;
  stack?: string;
  resolved?: boolean;
}

export interface RaceCandidate {
  laneId: "A" | "B";
  model: string;
  modelLabel: string;
  styleLabelZh: string;
  styleLabelEn: string;
  status: "streaming" | "ready" | "error";
  charsStreamed?: number;
  durationMs?: number;
  versionTitle?: string;
  summary?: string;
  highlights?: string[];
  files?: Record<string, string>;
  errorMessage?: string;
}

export interface RaceArtifact {
  type: "race_result";
  prompt: string;
  candidates: RaceCandidate[];
  selectedLaneId?: "A" | "B";
  selectedVersionId?: string;
}

export interface FusionRecipe {
  layout: "A" | "B";
  visual: "A" | "B";
  behavior: "A" | "B";
  regions: Array<{ source: "A" | "B"; description: string }>;
  instruction: string;
}

export interface FusionArtifact {
  type: "fusion_result";
  sourceMessageId: string;
  sourceModels: { A: string; B: string };
  recipe: FusionRecipe;
  model: string;
  files: Record<string, string>;
  versionTitle: string;
  summary: string;
  highlights: string[];
  selectedVersionId?: string;
}

export type ArtifactCard =
  | PrdArtifact
  | ArchitectureArtifact
  | CodeDiffArtifact
  | ResearchArtifact
  | SeoArtifact
  | IssueReportArtifact
  | RaceArtifact
  | FusionArtifact;

export interface VisualEditPin {
  id: string;
  selector: string;
  atomsId?: string;
  tagName: string;
  label: string;
  originalText?: string;
  newText?: string;
  styleChanges: Record<string, string>;
  instruction: string;
}

export interface ChatMessage {
  id: string;
  projectId: string;
  role: "user" | "agent";
  agentId?: AgentId;
  content: string;
  steps?: AgentStep[];
  artifact?: ArtifactCard;
  visualPins?: VisualEditPin[];
  versionId?: string;
  versionNumber?: number;
  createdAt: string;
}

export interface ProjectVersion {
  id: string;
  projectId: string;
  versionNumber: number;
  title: string;
  summary: string;
  files: Record<string, string>;
  entryFile: string;
  createdAt: string;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  category: string;
  mode: WorkspaceMode;
  theme: string;
  isPublic: boolean;
  isFeatured: boolean;
  publishedSlug: string | null;
  publishedVersionId: string | null;
  currentVersionId: string | null;
  remixedFromId: string | null;
  viewCount: number;
  remixCount: number;
  seoTitle: string;
  seoDescription: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetail extends Project {
  messages: ChatMessage[];
  versions: ProjectVersion[];
  currentVersion: ProjectVersion | null;
}

export interface CustomLlmConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}
