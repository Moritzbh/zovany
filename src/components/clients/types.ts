export interface ClientData {
  id: string;
  name: string;
  website: string | null;
  instagramUrl: string | null;
  tiktokUrl: string | null;
  industry: string | null;
  niche: string | null;
  subNiche: string | null;
  workflowStatus: string;
  styleguide: {
    id: string;
    status: string;
  } | null;
  competitors: {
    id: string;
    name: string;
    website: string;
    analysis: string;
    swotAnalysis: string | null;
    marketPosition: string | null;
    pricingStrategy: string | null;
    contentStrategy: string | null;
    socialMediaPresence: string | null;
  }[];
  marketAnalysis: {
    id: string;
    marketOverview: string;
    trends: string;
    opportunities: string;
    threats: string;
    targetSegments: string | null;
    recommendations: string | null;
    status: string;
  } | null;
  strategies: {
    id: string;
    status: string;
  }[];
  campaigns: {
    id: string;
    name: string;
    status: string;
  }[];
  targetAudience: string | null;
  budgetRange: string | null;
  goals: string | null;
  businessType: string | null;
  geoTargeting: {
    countries?: string[];
    regions?: string[];
    cities?: Array<{ key: string; name: string; radius?: number }>;
    zips?: string[];
    excludedCountries?: string[];
    excludedRegions?: string[];
    excludedCities?: string[];
    excludedZips?: string[];
    locationTypes?: string[]; // "home" | "recent" | "travel"
  } | null;
  geoTargetingScope: string | null;
  funnelUrlTofu: string | null;
  funnelUrlMofu: string | null;
  funnelUrlBofu: string | null;
  logoUrl: string | null;
  logoRightsConfirmed: boolean;
  productPages: { url: string; title: string; category?: string; price?: string }[] | null;
  portalAccess: {
    id: string;
    token: string;
    subdomain: string | null;
    email: string | null;
    isActive: boolean;
    users?: {
      id: string;
      email: string;
      name: string | null;
      status: string;
      createdAt: string;
    }[];
  } | null;
  updatedAt?: string;
  totalCreatives?: number;
  analysisInfo?: {
    hasPendingTask: boolean;
    pendingTaskAttempts?: number;
    pendingTaskAge?: number;
  };
  _count?: {
    creativeBatches: number;
  };
}
