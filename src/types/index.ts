import type { Session } from "next-auth";

export interface ExtendedSession extends Session {
  user: Session["user"] & {
    id: string;
    agencyId: string;
    role: string;
  };
}

// ── Brand Style Guide Types ──

export interface ColorEntry {
  hex: string;
  name: string;
  rgb?: string;
  type: "primary" | "secondary" | "accent" | "neutral" | "background";
  usage: string;
  ratio?: string;
}

export interface TypographyHierarchyEntry {
  size: string;
  weight: string;
  lineHeight: string;
  usage?: string;
}

export interface TypographyData {
  headingFont: string;
  bodyFont: string;
  displayFont?: string | null;
  fallbackFont?: string;
  hierarchy: Record<string, TypographyHierarchyEntry>;
  letterSpacing: {
    headlines: string;
    body: string;
    uppercase: string;
  };
}

export interface ToneExample {
  context: string;
  good?: string;
  bad?: string;
  explanation: string;
}

export interface BrandValue {
  name: string;
  description: string;
}

export interface LogoUsageGuidelines {
  description: string;
  type?: string;
  variations: string[];
  minSize: { print: string; digital: string };
  safeZone: string;
  backgrounds?: {
    allowed: string[];
    forbidden: string[];
  };
  donts: string[];
}

export interface SocialMediaPlatformGuideline {
  style: string;
  formats: string[];
  tone: string;
  hashtags?: string;
  frequency?: string;
}

export interface VoiceDimensions {
  character: string;
  tone: string;
  language: string;
  purpose: string;
}

export interface StyleguideData {
  // Strategic Foundation
  brandStory?: string;
  brandPersonality?: string;
  brandArchetype?: string;
  brandMission?: string;
  brandVision?: string;
  brandValues: BrandValue[] | string[];
  positioning?: string;
  targetAudience?: {
    primary: string;
    secondary: string;
  };

  // Visual Identity
  colors: ColorEntry[];
  colorCombinations?: {
    allowed: string[];
    forbidden: string[];
  };
  typography: TypographyData;
  imageryStyle?: string;
  imageryDosdonts?: {
    dos: string[];
    donts: string[];
  };
  graphicElements?: string;
  logoUsageGuidelines?: LogoUsageGuidelines;

  // Tone of Voice
  toneOfVoice: string;
  voiceDimensions?: VoiceDimensions;
  addressForm?: string;
  genderLanguage?: string;
  corporateWording?: {
    preferred: string[];
    avoided: string[];
  };
  toneExamples?: {
    dos: ToneExample[];
    donts: ToneExample[];
  };

  // Guidelines
  dosDonts?: {
    dos: string[];
    donts: string[];
  };
  socialMediaGuidelines?: Record<string, SocialMediaPlatformGuideline>;

  // Application Examples
  applicationExamples?: {
    digital: string;
    print: string;
    advertising: string;
  };
}

// Legacy compat: simple colors array from old styleguide
export interface LegacyStyleguideData {
  colors: string[];
  typography: {
    headingFont: string;
    bodyFont: string;
    sizes: Record<string, string>;
  };
  toneOfVoice: string;
  brandValues: string[];
}

// ── Crawled Data ──

export interface CrawledData {
  title: string;
  description: string;
  headings: string[];
  bodyText: string[];
  metaTags: Record<string, string>;
  colors: string[];
  images: string[];
}

// ── Competitor Analysis Types ──

export interface SWOTAnalysis {
  strengths: string[];
  weaknesses: string[];
  opportunities: string[];
  threats: string[];
}

export interface SocialMediaPresence {
  platforms: string[];
  strategy: string;
  visualConsistency: string;
  engagement: string;
}

export interface CompetitorAnalysis {
  strengths: string[];
  weaknesses: string[];
  differentiators: string[];
  summary: string;
  swotAnalysis?: SWOTAnalysis;
  marketPosition?: string;
  pricingStrategy?: string;
  contentStrategy?: string;
  socialMediaPresence?: SocialMediaPresence;
}

export interface IdentifiedCompetitor {
  name: string;
  website: string;
  reason: string;
}

// ── Market Analysis Types ──

export interface MarketTrend {
  title: string;
  description: string;
  relevance: "high" | "medium" | "low";
}

export interface MarketOpportunity {
  title: string;
  description: string;
  priority: "high" | "medium" | "low";
}

export interface MarketThreat {
  title: string;
  description: string;
  severity: "high" | "medium" | "low";
}

export interface TargetSegment {
  name: string;
  description: string;
  size: string;
  potential: "high" | "medium" | "low";
}

export interface MarketRecommendation {
  title: string;
  description: string;
  impact: "high" | "medium" | "low";
  effort: "high" | "medium" | "low";
}

export interface MarketAnalysisData {
  marketOverview: string;
  trends: MarketTrend[];
  opportunities: MarketOpportunity[];
  threats: MarketThreat[];
  targetSegments?: TargetSegment[];
  recommendations?: MarketRecommendation[];
}

// ── Strategy Types ──

export interface Persona {
  name: string;
  age: string;
  demographics: string;
  psychographics: string;
  painPoints: string[];
  motivations: string[];
  channels: string[];
}

export interface ContentPillar {
  name: string;
  description: string;
  percentage: number;
}

export interface CreativeBreakdown {
  type: string;
  count: number;
  description: string;
}

export interface ChannelStrategy {
  platform: string;
  strategy: string;
  formats: string[];
  frequency: string;
  budgetPercentage: number;
  organicVsPaid: string;
}

export interface ContentCalendarEntry {
  day: string;
  platform: string;
  format: string;
  topic: string;
  pillar: string;
}

export interface BudgetChannelAllocation {
  name: string;
  percentage: number;
  amount: number;
}

export interface BudgetPhase {
  name: string;
  budgetPercentage: number;
  focus: string;
}

export interface KPI {
  name: string;
  target: string;
  metric: string;
  frequency: string;
}

export interface StrategyRecommendation {
  title: string;
  description: string;
  targetAudience: string;
  targetAudienceDetails?: {
    primaryPersona: Persona;
    secondaryPersona?: Persona;
  };
  budget: number;
  frequencyDays: number;
  aiRecommendation: string;
  goal?: string;
  creativeStrategy?: {
    concept: string;
    contentPillars: ContentPillar[];
    weeklyCreatives: {
      total: number;
      breakdown: CreativeBreakdown[];
    };
    testingPlan: string;
  };
  channelStrategy?: ChannelStrategy[];
  contentCalendar?: {
    week1: ContentCalendarEntry[];
    notes: string;
  };
  budgetAllocation?: {
    channels: BudgetChannelAllocation[];
    phases: BudgetPhase[];
  };
  kpis?: KPI[];
}

// ── Strategy User Inputs ──

export interface StrategyUserInputs {
  goal: string;
  goalKey?: string;
  budget: number;
  targetAudience: string;
  platforms: string[];
  objectiveDetailPrimary?: string;
  numericGoal?: string;
  additionalInfo?: string;
}

export interface InferredAnalysisData {
  targetAudience: string;
  industry: string;
  offer: string;
  positioning: string;
  tone: string;
  painPoints: string[];
  competitors: string[];
}

// ── Creative Types ──

export interface CreativeContent {
  headline: string;
  primaryText: string;
  callToAction: string;
  imagePrompt: string;
}

// ── Creative Batch Types ──

export interface BrainSummary {
  clientName: string;
  brandPersonality: string;
  targetAudience: string;
  marketPosition: string;
  keyInsights: string[];
}

export interface DataSourceUsed {
  name: string;
  available: boolean;
  summary: string;
}

export interface CreativeSuggestion {
  weeklyCount: number;
  reasoning: string;
  breakdown: CreativeBreakdown[];
  brainSummary?: BrainSummary;
  dataSourcesUsed?: DataSourceUsed[];
}

export interface CreativeBrief {
  pillar: string;
  platform: string;
  format: string;
  mediaType: "image" | "video";
  imagePrompt: string;
  headline: string;
  primaryText: string;
  callToAction: string;
  scheduledDate: string; // ISO date
  videoUploadId?: string; // Reference to uploaded video
}

export interface GeneratedCreativeData {
  id: string;
  pillar: string;
  platform: string;
  format: string;
  mediaType: string; // "image" | "video"
  imageUrl: string | null;
  imagePrompt: string;
  nanoBananaTaskId: string | null;
  imageSource: string; // "nanobanana" | "product_catalog" | "manual"
  productId: string | null;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  videoDuration: number | null;
  headline: string;
  primaryText: string;
  description: string;
  callToAction: string;
  websiteUrl: string;
  displayLink: string;
  scheduledDate: string;
  status: string;
  campaignType?: string | null;
  campaignTypeConfidence?: number | null;
  campaignTypeReasoning?: string | null;
}

export interface CreativeBatchData {
  id: string;
  weeklyCount: number;
  startDate: string;
  status: string;
  creatives: GeneratedCreativeData[];
}

// ── Workflow Status ──

export type WorkflowStatus = "IDLE" | "ANALYZING" | "READY" | "STRATEGY_PENDING" | "COMPLETE";

// ── Trend Research Types ──

export interface TrendFinding {
  title: string;
  description: string;
  relevance: "high" | "medium" | "low";
  source: string;
}

export interface HookIdea {
  hook: string;
  format: string;
  reasoning: string;
}

export interface NewsItem {
  title: string;
  summary: string;
  date: string;
  adAngle: string;
}

export interface TrendResearchResult {
  trends: TrendFinding[];
  hooks: HookIdea[];
  newsItems: NewsItem[];
}

// ── Enhanced Creative Brief (with ad format + trend context) ──

export interface EnhancedCreativeBrief extends CreativeBrief {
  adFormatId?: string;
  adFormatName?: string;
  trendReference?: string;
  performanceNote?: string;
  funnelStage?: "TOFU" | "MOFU" | "BOFU";
  imageSource?: "nanobanana" | "product_catalog";
  productId?: string;
  videoAnalysis?: VideoAnalysisData;
}

// ── Video Types ──

export interface VideoAnalysisData {
  brandFitScore: number;
  hookStrength: number;
  contentDescription: string;
  audienceMatch: string;
  suggestedFormats: string[];
  improvements: string[];
  keyMoments: { timestamp: string; description: string }[];
  overallRating: "excellent" | "good" | "average" | "needs_work";
  adCopyRecommendation: string;
}

export interface VideoUploadData {
  id: string;
  originalName: string;
  blobUrl: string;
  thumbnailUrl: string | null;
  duration: number | null;
  resolution: string | null;
  fileSize: number;
  mimeType: string;
  source: string;
  status: string;
  analysisStatus: string | null;
  analysisResult: VideoAnalysisData | null;
  createdAt: string;
}
