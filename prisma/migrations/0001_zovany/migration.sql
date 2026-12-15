-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "SubscriptionPlan" AS ENUM ('FREE', 'DEMO', 'STARTER', 'GROWTH', 'PROFESSIONAL', 'AGENCY');

-- CreateEnum
CREATE TYPE "AiProvider" AS ENUM ('GEMINI_API', 'VERTEX_AI', 'NANOBANANA', 'OPENAI', 'ANTHROPIC', 'KNIGHTVISION');

-- CreateEnum
CREATE TYPE "GdprRequestType" AS ENUM ('AUSKUNFT', 'BERICHTIGUNG', 'LOESCHUNG', 'EINSCHRAENKUNG', 'DATENEXPORT', 'WIDERSPRUCH');

-- CreateEnum
CREATE TYPE "GdprRequestStatus" AS ENUM ('OFFEN', 'IN_BEARBEITUNG', 'ERLEDIGT', 'ABGELEHNT');

-- CreateTable
CREATE TABLE "Agency" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "logo" TEXT,
    "logoDark" TEXT,
    "website" TEXT,
    "primaryColor" TEXT,
    "secondaryColor" TEXT,
    "accentColor" TEXT,
    "brandFont" TEXT,
    "documents" TEXT,
    "customPortalDomain" TEXT,
    "customDomainVerified" BOOLEAN NOT NULL DEFAULT false,
    "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false,
    "balanceCents" INTEGER NOT NULL DEFAULT 0,
    "stripeCustomerId" TEXT,
    "stripeSubscriptionId" TEXT,
    "subscriptionPlan" "SubscriptionPlan" NOT NULL DEFAULT 'FREE',
    "abrechnung" TEXT NOT NULL DEFAULT 'stripe',
    "shopifyAboId" TEXT,
    "shopifyAboShop" TEXT,
    "shopifyAboStatus" TEXT,
    "shopifyNutzungId" TEXT,
    "monthlyCredits" INTEGER NOT NULL DEFAULT 0,
    "creditsResetAt" TIMESTAMP(3),
    "pendingActivation" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Agency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "hashedPassword" TEXT,
    "agencyId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'MEMBER',
    "isPlatformAdmin" BOOLEAN NOT NULL DEFAULT false,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "verificationToken" TEXT,
    "verificationSentAt" TIMESTAMP(3),
    "resetTokenHash" TEXT,
    "resetTokenExpires" TIMESTAMP(3),
    "resetSentAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "deleteReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Client" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "website" TEXT,
    "instagramUrl" TEXT,
    "tiktokUrl" TEXT,
    "logoUrl" TEXT,
    "logoRightsConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "logoRightsConfirmedAt" TIMESTAMP(3),
    "industry" TEXT,
    "crawledData" TEXT,
    "structuredData" TEXT,
    "compressedData" TEXT,
    "documentProcessedAt" TIMESTAMP(3),
    "agencyId" TEXT NOT NULL,
    "marktLaender" TEXT,
    "metaAccessToken" TEXT,
    "metaAdAccountId" TEXT,
    "metaPageId" TEXT,
    "metaTokenExpiresAt" TIMESTAMP(3),
    "metaTokenType" TEXT,
    "metaTokenRefreshedAt" TIMESTAMP(3),
    "metaDeauthorizedAt" TIMESTAMP(3),
    "metaPixelId" TEXT,
    "metaDatasetId" TEXT,
    "businessType" TEXT,
    "geoTargeting" JSONB,
    "geoTargetingScope" TEXT,
    "funnelUrlTofu" TEXT,
    "funnelUrlMofu" TEXT,
    "funnelUrlBofu" TEXT,
    "productPages" JSONB,
    "productCatalogLastCrawled" TIMESTAMP(3),
    "targetAudience" TEXT,
    "budgetRange" TEXT,
    "goals" TEXT,
    "documents" TEXT,
    "workflowStatus" TEXT NOT NULL DEFAULT 'IDLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Styleguide" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "brandStory" TEXT,
    "brandPersonality" TEXT,
    "brandArchetype" TEXT,
    "brandMission" TEXT,
    "brandVision" TEXT,
    "brandValues" TEXT[],
    "brandValuesDetailed" TEXT,
    "positioning" TEXT,
    "targetAudience" TEXT,
    "colors" TEXT[],
    "colorUsage" TEXT,
    "colorCombinations" TEXT,
    "typography" TEXT NOT NULL,
    "imageryStyle" TEXT,
    "imageryDosdonts" TEXT,
    "graphicElements" TEXT,
    "logoUrl" TEXT,
    "logoUsageGuidelines" TEXT,
    "toneOfVoice" TEXT NOT NULL,
    "voiceDimensions" TEXT,
    "addressForm" TEXT,
    "genderLanguage" TEXT,
    "corporateWording" TEXT,
    "toneExamples" TEXT,
    "dosDonts" TEXT,
    "socialMediaGuidelines" TEXT,
    "applicationExamples" TEXT,
    "manusOutputUrl" TEXT,
    "manusTaskId" TEXT,
    "manusHtmlContent" TEXT,
    "structuredData" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Styleguide_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Competitor" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "website" TEXT NOT NULL,
    "analysis" TEXT NOT NULL,
    "swotAnalysis" TEXT,
    "marketPosition" TEXT,
    "pricingStrategy" TEXT,
    "contentStrategy" TEXT,
    "socialMediaPresence" TEXT,
    "structuredData" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Competitor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketAnalysis" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "marketOverview" TEXT NOT NULL,
    "trends" TEXT NOT NULL,
    "opportunities" TEXT NOT NULL,
    "threats" TEXT NOT NULL,
    "targetSegments" TEXT,
    "recommendations" TEXT,
    "structuredData" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Strategy" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "targetAudience" TEXT NOT NULL,
    "targetAudienceDetails" TEXT,
    "budget" DOUBLE PRECISION NOT NULL,
    "exactBudget" DOUBLE PRECISION,
    "frequencyDays" INTEGER NOT NULL,
    "aiRecommendation" TEXT NOT NULL,
    "goal" TEXT,
    "creativeStrategy" TEXT,
    "contentCalendar" TEXT,
    "channelStrategy" TEXT,
    "kpis" TEXT,
    "budgetAllocation" TEXT,
    "userInputs" TEXT,
    "documents" TEXT,
    "manusOutputUrl" TEXT,
    "manusTaskId" TEXT,
    "manusHtmlContent" TEXT,
    "structuredData" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Strategy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "metaCampaignId" TEXT,
    "name" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "budget" DOUBLE PRECISION NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "funnelStage" TEXT,
    "campaignType" TEXT,
    "bidStrategy" TEXT,
    "executionPlan" TEXT,
    "publishBlocker" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdSet" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "metaAdSetId" TEXT,
    "name" TEXT NOT NULL,
    "targeting" TEXT NOT NULL,

    CONSTRAINT "AdSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Creative" (
    "id" TEXT NOT NULL,
    "adSetId" TEXT NOT NULL,
    "metaAdId" TEXT,
    "mediaType" TEXT NOT NULL DEFAULT 'image',
    "imageUrl" TEXT,
    "videoUrl" TEXT,
    "thumbnailUrl" TEXT,
    "metaVideoId" TEXT,
    "headline" TEXT NOT NULL,
    "primaryText" TEXT NOT NULL,
    "callToAction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'GENERATED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Creative_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreativeBatch" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "weeklyCount" INTEGER NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreativeBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GeneratedCreative" (
    "id" TEXT NOT NULL,
    "batchId" TEXT,
    "clientId" TEXT,
    "pillar" TEXT NOT NULL DEFAULT '',
    "platform" TEXT NOT NULL DEFAULT 'Instagram',
    "format" TEXT NOT NULL DEFAULT 'Single Image Ad',
    "adFormatId" TEXT,
    "trendResearchId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'ai_generated',
    "uploadedBy" TEXT,
    "uploadedAt" TIMESTAMP(3),
    "notes" TEXT,
    "tags" TEXT NOT NULL DEFAULT '[]',
    "mediaType" TEXT NOT NULL DEFAULT 'image',
    "imageUrl" TEXT,
    "imagePrompt" TEXT NOT NULL DEFAULT '',
    "nanoBananaTaskId" TEXT,
    "imageSource" TEXT NOT NULL DEFAULT 'nanobanana',
    "productId" TEXT,
    "videoUrl" TEXT,
    "thumbnailUrl" TEXT,
    "videoDuration" INTEGER,
    "videoResolution" TEXT,
    "videoCodec" TEXT,
    "videoFileSize" INTEGER,
    "videoSource" TEXT,
    "videoAnalysis" JSONB,
    "videoUploadId" TEXT,
    "headline" TEXT NOT NULL DEFAULT '',
    "primaryText" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "callToAction" TEXT NOT NULL DEFAULT '',
    "websiteUrl" TEXT NOT NULL DEFAULT '',
    "displayLink" TEXT NOT NULL DEFAULT '',
    "performanceFeedback" TEXT,
    "hypothesis" TEXT,
    "hypothesisResult" TEXT,
    "hypothesisLearning" TEXT,
    "funnelStage" TEXT,
    "campaignType" TEXT,
    "campaignTypeConfidence" INTEGER,
    "campaignTypeReasoning" TEXT,
    "aiConfidence" INTEGER,
    "metaAdId" TEXT,
    "scheduledDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'GENERATED',
    "lifecycleStatus" TEXT NOT NULL DEFAULT 'draft',
    "approvalStatus" TEXT NOT NULL DEFAULT 'not_requested',
    "uploadStatus" TEXT NOT NULL DEFAULT 'not_scheduled',
    "approvalRequestedAt" TIMESTAMP(3),
    "approvalDeadline" TIMESTAMP(3),
    "approvalRespondedAt" TIMESTAMP(3),
    "approvalRequestedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedBy" TEXT,
    "explanation" TEXT,
    "clientRating" TEXT,
    "clientRatingNote" TEXT,
    "clientRatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GeneratedCreative_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreativeComment" (
    "id" TEXT NOT NULL,
    "creativeId" TEXT NOT NULL,
    "userId" TEXT,
    "portalToken" TEXT,
    "authorName" TEXT NOT NULL,
    "authorType" TEXT NOT NULL DEFAULT 'agency',
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreativeComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "price" DOUBLE PRECISION,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "imageUrl" TEXT,
    "storedImageUrl" TEXT,
    "productUrl" TEXT NOT NULL,
    "category" TEXT,
    "sku" TEXT,
    "pageType" TEXT NOT NULL DEFAULT 'PRODUCT',
    "inStock" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isBestseller" BOOLEAN NOT NULL DEFAULT false,
    "totalAdSpend" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalRoas" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "adCount" INTEGER NOT NULL DEFAULT 0,
    "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActiveOffer" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "productIds" TEXT NOT NULL DEFAULT '[]',
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActiveOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdFormat" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL DEFAULT 'image',
    "aspectRatios" TEXT NOT NULL,
    "resolutions" TEXT NOT NULL,
    "fileTypes" TEXT NOT NULL,
    "maxFileSizeMb" INTEGER NOT NULL,
    "primaryTextMaxChars" INTEGER NOT NULL,
    "headlineMaxChars" INTEGER NOT NULL,
    "minImages" INTEGER NOT NULL DEFAULT 1,
    "maxImages" INTEGER NOT NULL DEFAULT 1,
    "videoDurationMin" INTEGER,
    "videoDurationMax" INTEGER,
    "videoAspectRatios" TEXT,
    "audioRequired" BOOLEAN NOT NULL DEFAULT false,
    "placements" TEXT NOT NULL,
    "recommendations" TEXT NOT NULL,
    "examples" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdFormat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrendResearch" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "industry" TEXT NOT NULL,
    "searchQuery" TEXT NOT NULL,
    "findings" TEXT NOT NULL,
    "hooks" TEXT NOT NULL,
    "newsItems" TEXT NOT NULL,
    "manusTaskId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrendResearch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdPerformance" (
    "id" TEXT NOT NULL,
    "creativeId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "metaAdId" TEXT,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "spend" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ctr" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cpc" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cpm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "roas" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "conversions" INTEGER NOT NULL DEFAULT 0,
    "thumbStopRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "holdRate" DOUBLE PRECISION,
    "landingPageViews" INTEGER,
    "outboundClicks" INTEGER,
    "qualityRanking" TEXT,
    "engagementRanking" TEXT,
    "conversionRanking" TEXT,
    "video3sViews" INTEGER,
    "videoThruplay" INTEGER,
    "videoCompletionRate" DOUBLE PRECISION,
    "videoAvgWatchTime" INTEGER,
    "reach" INTEGER,
    "frequency" DOUBLE PRECISION,
    "placement" TEXT,
    "device" TEXT,
    "ageGender" TEXT,
    "revenue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "dateRange" TEXT NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdPerformance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VideoUpload" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "blobUrl" TEXT NOT NULL,
    "thumbnailUrl" TEXT,
    "duration" INTEGER,
    "resolution" TEXT,
    "codec" TEXT,
    "fps" INTEGER,
    "fileSize" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'upload',
    "sourceUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'processing',
    "analysisResult" JSONB,
    "analysisStatus" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VideoUpload_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientPortalAccess" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "subdomain" TEXT,
    "passwordHash" TEXT,
    "email" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientPortalAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalUser" (
    "id" TEXT NOT NULL,
    "portalAccessId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "passwordHash" TEXT,
    "status" TEXT NOT NULL DEFAULT 'invited',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortalUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GlobalInsight" (
    "id" TEXT NOT NULL,
    "industry" TEXT,
    "category" TEXT NOT NULL,
    "insight" TEXT NOT NULL,
    "metrics" JSONB NOT NULL,
    "sampleSize" INTEGER NOT NULL DEFAULT 0,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GlobalInsight_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientBrainSummary" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "performanceSummary" TEXT NOT NULL DEFAULT '',
    "creativeLearnings" TEXT NOT NULL DEFAULT '',
    "audienceInsights" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientBrainSummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GlobalBrain" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "data" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GlobalBrain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IndustryBrain" (
    "id" TEXT NOT NULL,
    "industryKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndustryBrain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientBrain" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "industryBrainId" TEXT,
    "coreOffer" TEXT NOT NULL DEFAULT '',
    "tone" TEXT NOT NULL DEFAULT '',
    "visualDirection" TEXT NOT NULL DEFAULT '',
    "positioning" TEXT NOT NULL DEFAULT '',
    "contentPillars" TEXT NOT NULL DEFAULT '[]',
    "creativeAngles" TEXT NOT NULL DEFAULT '[]',
    "topHooks" TEXT NOT NULL DEFAULT '[]',
    "winningPatterns" TEXT NOT NULL DEFAULT '[]',
    "losingPatterns" TEXT NOT NULL DEFAULT '[]',
    "audienceInsights" TEXT NOT NULL DEFAULT '',
    "productInsights" TEXT NOT NULL DEFAULT '',
    "targetAudience" TEXT NOT NULL DEFAULT '',
    "strategicInsights" TEXT NOT NULL DEFAULT '[]',
    "testMemory" TEXT NOT NULL DEFAULT '[]',
    "coldLearnings" TEXT NOT NULL DEFAULT '{}',
    "brainSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "compressedContext" TEXT NOT NULL DEFAULT '',
    "enrichmentLog" TEXT NOT NULL DEFAULT '[]',
    "enrichmentCount" INTEGER NOT NULL DEFAULT 0,
    "hotMemory" TEXT NOT NULL DEFAULT '',
    "warmMemory" TEXT NOT NULL DEFAULT '',
    "coldMemory" TEXT NOT NULL DEFAULT '',
    "lastHotCompressionAt" TIMESTAMP(3),
    "lastWarmCompressionAt" TIMESTAMP(3),
    "lastColdCompressionAt" TIMESTAMP(3),
    "compressionVersion" INTEGER NOT NULL DEFAULT 0,
    "lastEnrichedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientBrain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiDecisionLog" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "targetId" TEXT,
    "reasoning" TEXT NOT NULL,
    "metricsSnapshot" JSONB NOT NULL,
    "confidenceScore" INTEGER NOT NULL DEFAULT 50,
    "reversible" BOOLEAN NOT NULL DEFAULT true,
    "reversedAt" TIMESTAMP(3),
    "expectedOutcome" TEXT,
    "actualOutcome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiDecisionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyReport" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "content" TEXT NOT NULL,
    "reportType" TEXT NOT NULL DEFAULT 'STANDUP',
    "keyMetrics" JSONB,
    "decisionsMade" INTEGER NOT NULL DEFAULT 0,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DailyReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyInsight" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "weekStart" TIMESTAMP(3) NOT NULL,
    "weekEnd" TIMESTAMP(3) NOT NULL,
    "topPerformerId" TEXT,
    "worstPerformerId" TEXT,
    "roasAvg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cpaAvg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ctrAvg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalSpend" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalConversions" INTEGER NOT NULL DEFAULT 0,
    "keyLearnings" TEXT,
    "recommendations" TEXT,
    "hypothesisResults" JSONB,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeeklyInsight_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrainCycleLog" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "cycleNumber" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "trigger" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "stateAnalysis" TEXT,
    "decisions" JSONB,
    "actionsLog" JSONB,
    "activeAds" INTEGER NOT NULL DEFAULT 0,
    "totalSpend24h" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "avgRoas" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fatigueCount" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "durationMs" INTEGER,
    "nextCycleAt" TIMESTAMP(3),

    CONSTRAINT "BrainCycleLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrainAction" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "brainCycleId" TEXT,
    "actionType" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT,
    "targetName" TEXT,
    "reasoning" TEXT NOT NULL,
    "dataBasis" TEXT,
    "expectedEffect" TEXT,
    "riskLevel" TEXT NOT NULL DEFAULT 'MEDIUM',
    "confidenceScore" INTEGER NOT NULL DEFAULT 50,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "proposedChange" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedBy" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectedReason" TEXT,
    "executedAt" TIMESTAMP(3),
    "executionResult" TEXT,
    "revertedAt" TIMESTAMP(3),
    "revertReason" TEXT,
    "autoApproved" BOOLEAN NOT NULL DEFAULT false,
    "autoApproveRule" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrainAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutonomySettings" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'MANUAL',
    "autoApprovePauseAd" BOOLEAN NOT NULL DEFAULT false,
    "autoApproveActivateAd" BOOLEAN NOT NULL DEFAULT false,
    "autoApproveScaleBudget" BOOLEAN NOT NULL DEFAULT false,
    "autoApproveDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "autoApproveDeploy" BOOLEAN NOT NULL DEFAULT false,
    "autoApproveCreative" BOOLEAN NOT NULL DEFAULT false,
    "maxDailyActions" INTEGER NOT NULL DEFAULT 10,
    "maxDailyPauses" INTEGER NOT NULL DEFAULT 5,
    "maxDailyScales" INTEGER NOT NULL DEFAULT 3,
    "maxDailyDeploys" INTEGER NOT NULL DEFAULT 2,
    "maxBudgetIncreasePct" INTEGER NOT NULL DEFAULT 20,
    "maxDailyBudgetEur" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "brainEnabled" BOOLEAN NOT NULL DEFAULT true,
    "metaWritesEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutonomySettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaAuditLog" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT,
    "userId" TEXT,
    "targetId" TEXT,
    "details" TEXT,
    "success" BOOLEAN NOT NULL DEFAULT false,
    "errorMessage" TEXT,
    "metaResponseId" TEXT,
    "blocked" BOOLEAN NOT NULL DEFAULT false,
    "blockReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaApiCall" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "agencyId" TEXT,
    "clientId" TEXT,
    "adAccountId" TEXT,
    "endpoint" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "callType" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL DEFAULT true,
    "httpStatus" INTEGER,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "durationMs" INTEGER,
    "requestId" TEXT,
    "permissionState" TEXT,
    "environment" TEXT NOT NULL DEFAULT 'production',

    CONSTRAINT "MetaApiCall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsageLog" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "operationType" TEXT NOT NULL,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "totalTokens" INTEGER,
    "cacheReadTokens" INTEGER,
    "cacheWriteTokens" INTEGER,
    "imageCount" INTEGER,
    "taskCount" INTEGER,
    "costCents" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER,
    "success" BOOLEAN NOT NULL DEFAULT true,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiUsageLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsageMonthlyClient" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "geminiTokens" INTEGER NOT NULL DEFAULT 0,
    "geminiCostCents" INTEGER NOT NULL DEFAULT 0,
    "geminiCallCount" INTEGER NOT NULL DEFAULT 0,
    "manusTaskCount" INTEGER NOT NULL DEFAULT 0,
    "manusCostCents" INTEGER NOT NULL DEFAULT 0,
    "nanoBananaImages" INTEGER NOT NULL DEFAULT 0,
    "nanobanaCostCents" INTEGER NOT NULL DEFAULT 0,
    "claudeTokens" INTEGER NOT NULL DEFAULT 0,
    "claudeCostCents" INTEGER NOT NULL DEFAULT 0,
    "claudeCallCount" INTEGER NOT NULL DEFAULT 0,
    "totalCostCents" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiUsageMonthlyClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsageMonthlyAgency" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "geminiTokens" INTEGER NOT NULL DEFAULT 0,
    "geminiCostCents" INTEGER NOT NULL DEFAULT 0,
    "geminiCallCount" INTEGER NOT NULL DEFAULT 0,
    "manusTaskCount" INTEGER NOT NULL DEFAULT 0,
    "manusCostCents" INTEGER NOT NULL DEFAULT 0,
    "nanoBananaImages" INTEGER NOT NULL DEFAULT 0,
    "nanobanaCostCents" INTEGER NOT NULL DEFAULT 0,
    "claudeTokens" INTEGER NOT NULL DEFAULT 0,
    "claudeCostCents" INTEGER NOT NULL DEFAULT 0,
    "claudeCallCount" INTEGER NOT NULL DEFAULT 0,
    "totalCostCents" INTEGER NOT NULL DEFAULT 0,
    "clientCount" INTEGER NOT NULL DEFAULT 0,
    "stripeInvoiceId" TEXT,
    "billedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiUsageMonthlyAgency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BalanceTransaction" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "stripePaymentId" TEXT,
    "relatedUsageLogId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BalanceTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PendingManusTask" (
    "id" TEXT NOT NULL,
    "manusTaskId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "operationType" TEXT NOT NULL,
    "targetRecordId" TEXT,
    "prompt" TEXT,
    "status" TEXT NOT NULL DEFAULT 'POLLING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastPolledAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingManusTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ABTest" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "hypothesis" TEXT NOT NULL,
    "variantAId" TEXT NOT NULL,
    "variantBId" TEXT NOT NULL,
    "metricToTrack" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "winnerId" TEXT,
    "confidenceLevel" DOUBLE PRECISION,
    "metaAdSetAId" TEXT,
    "metaAdSetBId" TEXT,
    "dailyBudget" DOUBLE PRECISION NOT NULL DEFAULT 20,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "minRunDays" INTEGER NOT NULL DEFAULT 7,
    "results" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ABTest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyNote" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "context" TEXT NOT NULL,
    "targetId" TEXT,
    "content" TEXT NOT NULL,
    "aiGenerated" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "isVisibleToClient" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgencyNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "stripeSubscriptionId" TEXT,
    "stripePriceId" TEXT,
    "plan" "SubscriptionPlan" NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "currentPeriodStart" TIMESTAMP(3),
    "currentPeriodEnd" TIMESTAMP(3),
    "canceledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyActivityLog" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT,
    "clientId" TEXT,
    "type" TEXT NOT NULL,
    "surface" TEXT,
    "metadata" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgencyActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contact" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "company" TEXT,
    "contactType" TEXT NOT NULL DEFAULT 'lead',
    "source" TEXT,
    "tags" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "marketingConsent" BOOLEAN NOT NULL DEFAULT false,
    "consentTimestamp" TIMESTAMP(3),
    "consentSource" TEXT,
    "unsubscribedAt" TIMESTAMP(3),
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "verificationToken" TEXT,
    "verificationSentAt" TIMESTAMP(3),
    "agencyId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactList" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "listType" TEXT NOT NULL DEFAULT 'static',
    "filterRules" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactListMember" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "listId" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactListMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailCampaign" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subject" TEXT,
    "previewText" TEXT,
    "content" TEXT,
    "listId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "recipientCount" INTEGER NOT NULL DEFAULT 0,
    "scheduledAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FormSubmission" (
    "id" TEXT NOT NULL,
    "formSource" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "data" TEXT,
    "contactId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FormSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GdprRequest" (
    "id" TEXT NOT NULL,
    "type" "GdprRequestType" NOT NULL,
    "status" "GdprRequestStatus" NOT NULL DEFAULT 'OFFEN',
    "requesterEmail" TEXT NOT NULL,
    "requesterName" TEXT,
    "agencyId" TEXT,
    "userId" TEXT,
    "description" TEXT,
    "internalNotes" TEXT,
    "responseText" TEXT,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "completedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GdprRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrivacySettings" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "marketingEmails" BOOLEAN NOT NULL DEFAULT true,
    "productUpdateEmails" BOOLEAN NOT NULL DEFAULT true,
    "securityAlertEmails" BOOLEAN NOT NULL DEFAULT true,
    "aiDataProcessingConsent" BOOLEAN NOT NULL DEFAULT true,
    "consentUpdatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrivacySettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrainConversation" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "title" TEXT,
    "totalInputTokens" INTEGER NOT NULL DEFAULT 0,
    "totalOutputTokens" INTEGER NOT NULL DEFAULT 0,
    "totalCreditsUsed" INTEGER NOT NULL DEFAULT 0,
    "messageCount" INTEGER NOT NULL DEFAULT 0,
    "lastMessageAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrainConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrainMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "creditsUsed" INTEGER NOT NULL DEFAULT 0,
    "mode" TEXT,
    "contextSources" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrainMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIReportRun" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "timeRange" TEXT,
    "reportJson" TEXT NOT NULL,
    "insightsSnapshot" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "creditsUsed" INTEGER NOT NULL DEFAULT 0,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIReportRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategicInsightRun" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "timeRange" TEXT,
    "insightsJson" TEXT NOT NULL,
    "insightCount" INTEGER NOT NULL DEFAULT 0,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "creditsUsed" INTEGER NOT NULL DEFAULT 0,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StrategicInsightRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginActivity" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "device" TEXT,
    "loginAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportTicket" (
    "id" TEXT NOT NULL,
    "ticketNumber" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "agencyId" TEXT,
    "category" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "senderType" TEXT NOT NULL,
    "senderName" TEXT NOT NULL,
    "senderEmail" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserFeedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "agencyId" TEXT,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "page" TEXT,
    "rating" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'new',
    "adminNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingProgress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dismissedTours" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "completedItems" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "checklistMinimized" BOOLEAN NOT NULL DEFAULT false,
    "ahaReachedAt" TIMESTAMP(3),
    "postAhaSurveySubmittedAt" TIMESTAMP(3),
    "daySevenEmailSentAt" TIMESTAMP(3),
    "daySevenSurveyShownAt" TIMESTAMP(3),
    "welcomeShownAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnboardingProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TourFeedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "rating" INTEGER,
    "comment" TEXT,
    "context" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TourFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandZugang" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rolle" TEXT NOT NULL DEFAULT 'bearbeiten',
    "erteiltVonId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrandZugang_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandEinladung" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "rolle" TEXT NOT NULL DEFAULT 'bearbeiten',
    "tokenHash" TEXT NOT NULL,
    "erteiltVonId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'offen',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrandEinladung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamInvite" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaConnection" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "accessToken" TEXT,
    "adAccountId" TEXT,
    "pageId" TEXT,
    "pixelId" TEXT,
    "datasetId" TEXT,
    "metaUserId" TEXT,
    "scopes" TEXT,
    "tokenType" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "tokenRefreshedAt" TIMESTAMP(3),
    "connectedAt" TIMESTAMP(3),
    "connectedBy" TEXT,
    "disconnectedAt" TIMESTAMP(3),
    "deauthorizedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'pending',
    "accountName" TEXT,
    "currency" TEXT,
    "timezone" TEXT,
    "lastImportAt" TIMESTAMP(3),
    "importStatus" TEXT,
    "importError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopifyConnection" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "shopDomain" TEXT NOT NULL,
    "shopName" TEXT,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scopes" JSONB,
    "settings" JSONB,
    "status" TEXT NOT NULL DEFAULT 'active',
    "installVia" TEXT NOT NULL DEFAULT 'token',
    "webhooksAt" TIMESTAMP(3),
    "uninstalledAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastSyncAt" TIMESTAMP(3),
    "currency" TEXT,
    "timezone" TEXT,
    "primaryDomain" TEXT,
    "lastImportAt" TIMESTAMP(3),
    "importStatus" TEXT,
    "importError" TEXT,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopifyConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopifyOAuthState" (
    "id" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "clientId" TEXT,
    "agencyId" TEXT,
    "userId" TEXT,
    "shopDomain" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopifyOAuthState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopifyPendingInstall" (
    "id" TEXT NOT NULL,
    "shopDomain" TEXT NOT NULL,
    "shopName" TEXT,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scopes" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMP(3),
    "claimedClientId" TEXT,

    CONSTRAINT "ShopifyPendingInstall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopifyWebhookEvent" (
    "id" TEXT NOT NULL,
    "shopDomain" TEXT NOT NULL,
    "clientId" TEXT,
    "topic" TEXT NOT NULL,
    "webhookId" TEXT,
    "orderName" TEXT,
    "tag" TEXT,
    "payload" JSONB,
    "processedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopifyWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VenonConnection" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "apiKey" TEXT NOT NULL,
    "costKey" TEXT,
    "shopHandle" TEXT,
    "settings" JSONB,
    "status" TEXT NOT NULL DEFAULT 'active',
    "lastError" TEXT,
    "lastSyncAt" TIMESTAMP(3),
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VenonConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KlaviyoConnection" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "apiKey" TEXT NOT NULL,
    "metricId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "lastError" TEXT,
    "lastSyncAt" TIMESTAMP(3),
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KlaviyoConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaOAuthState" (
    "id" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaOAuthState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaOAuthAccountCache" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "accounts" TEXT NOT NULL,
    "pages" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaOAuthAccountCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT,
    "clientId" TEXT,
    "type" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'info',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "metadata" TEXT,
    "link" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PerformanceSnapshot" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "metrics" TEXT NOT NULL DEFAULT '{}',
    "patterns" TEXT NOT NULL DEFAULT '{}',
    "dataPointCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PerformanceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampaignSettingsTemplate" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "funnelStage" TEXT NOT NULL,
    "campaignType" TEXT,
    "objective" TEXT NOT NULL,
    "dailyBudget" DOUBLE PRECISION NOT NULL,
    "bidStrategy" TEXT NOT NULL DEFAULT 'LOWEST_COST',
    "costCapAmount" DOUBLE PRECISION,
    "targeting" TEXT NOT NULL DEFAULT '{}',
    "placements" TEXT NOT NULL DEFAULT 'AUTOMATIC',
    "reasoning" TEXT NOT NULL DEFAULT '',
    "basedOnData" TEXT NOT NULL DEFAULT '{}',
    "performanceScore" DOUBLE PRECISION,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampaignSettingsTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaAudience" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "metaAudienceId" TEXT,
    "name" TEXT NOT NULL,
    "audienceType" TEXT NOT NULL,
    "funnelStage" TEXT,
    "retentionDays" INTEGER NOT NULL DEFAULT 30,
    "sourceAudienceId" TEXT,
    "lookalikeRatio" DOUBLE PRECISION,
    "urlKeywords" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "approximateSize" INTEGER,
    "lastSyncedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "reasoning" TEXT,
    "createdByAction" TEXT,
    "usedInCampaigns" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaAudience_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiCredential" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "provider" "AiProvider" NOT NULL,
    "encryptedPayload" TEXT NOT NULL,
    "projectId" TEXT,
    "location" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastUsedAt" TIMESTAMP(3),
    "lastTestedAt" TIMESTAMP(3),
    "lastTestResult" TEXT,
    "lastTestError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiCredential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiCredentialAccessLog" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "provider" "AiProvider" NOT NULL,
    "action" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiCredentialAccessLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SellerboardConnection" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "feedUrl" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "lastError" TEXT,
    "lastSyncAt" TIMESTAMP(3),
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SellerboardConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackingSheetDay" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "values" JSONB NOT NULL DEFAULT '{}',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrackingSheetDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackingSheetMonth" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "product" TEXT,
    "offer" TEXT,
    "beRoas" DOUBLE PRECISION,
    "profit" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrackingSheetMonth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Testrunde" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "schluessel" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "von" DATE NOT NULL,
    "bis" DATE,
    "kampagnen" JSONB NOT NULL DEFAULT '[]',
    "hypothese" TEXT,
    "aufbau" TEXT,
    "ergebnis" TEXT,
    "learning" TEXT,
    "sortierung" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Testrunde_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TestrundeUrteil" (
    "id" TEXT NOT NULL,
    "testrundeId" TEXT NOT NULL,
    "adId" TEXT NOT NULL,
    "anzeige" TEXT NOT NULL,
    "urteil" TEXT NOT NULL,
    "learning" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TestrundeUrteil_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AmazonTag" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "umsatz" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "einheiten" INTEGER NOT NULL DEFAULT 0,
    "bestellungen" INTEGER NOT NULL DEFAULT 0,
    "erstattungen" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ppc" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "gewinn" DOUBLE PRECISION,
    "quelle" TEXT NOT NULL DEFAULT 'sellerboard',
    "gezogen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AmazonTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaAd" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "adId" TEXT NOT NULL,
    "adsetId" TEXT NOT NULL,
    "adsetName" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "campaignName" TEXT NOT NULL,
    "campaignObjective" TEXT,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "effectiveStatus" TEXT,
    "createdTime" TIMESTAMP(3),
    "updatedTime" TIMESTAMP(3),
    "creativeId" TEXT,
    "creativeKey" TEXT,
    "headline" TEXT,
    "primaryText" TEXT,
    "description" TEXT,
    "callToAction" TEXT,
    "linkUrl" TEXT,
    "displayUrl" TEXT,
    "mediaType" TEXT,
    "imageHash" TEXT,
    "imageSourceUrl" TEXT,
    "imageUrl" TEXT,
    "thumbnailUrl" TEXT,
    "videoId" TEXT,
    "videoSourceUrl" TEXT,
    "videoUrl" TEXT,
    "carousel" JSONB,
    "objectStorySpec" JSONB,
    "assetFeedSpec" JSONB,
    "rawCreative" JSONB,
    "rawTargeting" JSONB,
    "urlTags" TEXT,
    "advantageCreative" JSONB,
    "spendTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "purchasesTotal" INTEGER NOT NULL DEFAULT 0,
    "purchaseValueTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "firstDay" DATE,
    "lastDay" DATE,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaAd_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaAdInsightDay" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "metaAdId" TEXT NOT NULL,
    "adId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "spend" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "reach" INTEGER NOT NULL DEFAULT 0,
    "frequency" DOUBLE PRECISION,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "linkClicks" INTEGER NOT NULL DEFAULT 0,
    "outboundClicks" INTEGER NOT NULL DEFAULT 0,
    "landingPageViews" INTEGER NOT NULL DEFAULT 0,
    "viewContent" INTEGER NOT NULL DEFAULT 0,
    "addToCart" INTEGER NOT NULL DEFAULT 0,
    "initiateCheckout" INTEGER NOT NULL DEFAULT 0,
    "purchases" INTEGER NOT NULL DEFAULT 0,
    "purchaseValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "purchasesView" INTEGER NOT NULL DEFAULT 0,
    "video3s" INTEGER NOT NULL DEFAULT 0,
    "thruPlays" INTEGER NOT NULL DEFAULT 0,
    "videoP25" INTEGER NOT NULL DEFAULT 0,
    "videoP50" INTEGER NOT NULL DEFAULT 0,
    "videoP75" INTEGER NOT NULL DEFAULT 0,
    "videoP95" INTEGER NOT NULL DEFAULT 0,
    "videoP100" INTEGER NOT NULL DEFAULT 0,
    "videoPlays" INTEGER NOT NULL DEFAULT 0,
    "video30s" INTEGER NOT NULL DEFAULT 0,
    "videoWatchSec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "videoCurve" JSONB,
    "raw" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaAdInsightDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaAdInsightBreakdown" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "adId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "spend" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "linkClicks" INTEGER NOT NULL DEFAULT 0,
    "purchases" INTEGER NOT NULL DEFAULT 0,
    "purchaseValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaAdInsightBreakdown_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaImportRun" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "von" DATE,
    "bis" DATE,
    "adsImported" INTEGER NOT NULL DEFAULT 0,
    "daysImported" INTEGER NOT NULL DEFAULT 0,
    "mediaCopied" INTEGER NOT NULL DEFAULT 0,
    "cursor" JSONB,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "MetaImportRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopProfile" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "shopName" TEXT,
    "myshopifyDomain" TEXT,
    "primaryDomain" TEXT,
    "currency" TEXT,
    "timezone" TEXT,
    "locale" TEXT,
    "countryCode" TEXT,
    "email" TEXT,
    "aboutText" TEXT,
    "policies" JSONB,
    "pages" JSONB,
    "productCount" INTEGER NOT NULL DEFAULT 0,
    "collectionCount" INTEGER NOT NULL DEFAULT 0,
    "orderCount60d" INTEGER NOT NULL DEFAULT 0,
    "revenue60d" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopProduct" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "shopifyId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "descriptionText" TEXT,
    "productType" TEXT,
    "vendor" TEXT,
    "tags" JSONB,
    "status" TEXT,
    "imageUrl" TEXT,
    "images" JSONB,
    "collections" JSONB,
    "priceMin" DOUBLE PRECISION,
    "priceMax" DOUBLE PRECISION,
    "unitCostMin" DOUBLE PRECISION,
    "unitCostMax" DOUBLE PRECISION,
    "onlineStoreUrl" TEXT,
    "createdAtShop" TIMESTAMP(3),
    "updatedAtShop" TIMESTAMP(3),
    "units60d" INTEGER NOT NULL DEFAULT 0,
    "revenue60d" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "orders60d" INTEGER NOT NULL DEFAULT 0,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopVariant" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "shopifyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sku" TEXT,
    "barcode" TEXT,
    "price" DOUBLE PRECISION NOT NULL,
    "compareAtPrice" DOUBLE PRECISION,
    "unitCost" DOUBLE PRECISION,
    "inventoryQuantity" INTEGER,
    "imageUrl" TEXT,
    "selectedOptions" JSONB,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopCollection" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "shopifyId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "descriptionText" TEXT,
    "imageUrl" TEXT,
    "productCount" INTEGER NOT NULL DEFAULT 0,
    "productShopifyIds" JSONB,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopCollection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopOrder" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "shopifyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAtShop" TIMESTAMP(3) NOT NULL,
    "processedAtShop" TIMESTAMP(3),
    "cancelledAtShop" TIMESTAMP(3),
    "currency" TEXT,
    "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discounts" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "shipping" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tax" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "refunded" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "refundedAtShop" TIMESTAMP(3),
    "financialStatus" TEXT,
    "fulfillmentStatus" TEXT,
    "customerId" TEXT,
    "customerOrdersCount" INTEGER,
    "isNewCustomer" BOOLEAN,
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "landingPage" TEXT,
    "referrer" TEXT,
    "sourceName" TEXT,
    "utmSource" TEXT,
    "utmMedium" TEXT,
    "utmCampaign" TEXT,
    "utmContent" TEXT,
    "utmTerm" TEXT,
    "noteAttributes" JSONB,
    "raw" JSONB,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopOrderLine" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "shopifyId" TEXT,
    "productShopifyId" TEXT,
    "variantShopifyId" TEXT,
    "title" TEXT NOT NULL,
    "variantTitle" TEXT,
    "sku" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unitCost" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopifyImportRun" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "products" INTEGER NOT NULL DEFAULT 0,
    "collections" INTEGER NOT NULL DEFAULT 0,
    "orders" INTEGER NOT NULL DEFAULT 0,
    "cursor" JSONB,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "ShopifyImportRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandProfile" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "source" TEXT NOT NULL DEFAULT 'claude',
    "model" TEXT,
    "summary" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "inputStats" JSONB,
    "costCents" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Morgenbrief" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "brief" TEXT NOT NULL,
    "auswertung" JSONB NOT NULL,
    "learnings" JSONB NOT NULL,
    "warnungen" JSONB,
    "model" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "costCents" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'done',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Morgenbrief_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vorschlag" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "morgenbriefId" TEXT,
    "date" DATE NOT NULL,
    "typ" TEXT NOT NULL,
    "titel" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "begruendung" TEXT,
    "beleg" JSONB,
    "hypothese" TEXT,
    "aufbau" TEXT,
    "prioritaet" INTEGER NOT NULL DEFAULT 2,
    "status" TEXT NOT NULL DEFAULT 'offen',
    "uebernommenAls" JSONB,
    "entschiedenAt" TIMESTAMP(3),
    "entschiedenVon" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vorschlag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AngleKatalogEintrag" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kernaussage" TEXT,
    "avatar" TEXT,
    "desire" TEXT,
    "schmerz" TEXT,
    "emotion" TEXT,
    "moment" TEXT,
    "beleg" TEXT,
    "produkt" TEXT,
    "statusHand" TEXT,
    "notiz" TEXT,
    "quelle" TEXT NOT NULL DEFAULT 'manuell',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AngleKatalogEintrag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnzeigenAngle" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "adId" TEXT NOT NULL,
    "angle" TEXT NOT NULL,
    "hook" TEXT,
    "format" TEXT,
    "quelle" TEXT NOT NULL,
    "konfidenz" DOUBLE PRECISION,
    "begruendung" TEXT,
    "vorschlagId" TEXT,
    "creativeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnzeigenAngle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProduktionsJob" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "vorschlagId" TEXT,
    "creativeId" TEXT,
    "anbieter" TEXT NOT NULL,
    "art" TEXT NOT NULL,
    "modell" TEXT,
    "externeId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'wartet',
    "kostenCredits" INTEGER,
    "kostenCents" INTEGER,
    "eingabe" JSONB NOT NULL,
    "ergebnis" JSONB,
    "fehler" TEXT,
    "gestartetVon" TEXT,
    "fertigAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProduktionsJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Wettbewerber" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pageId" TEXT,
    "pageUrl" TEXT,
    "quelle" TEXT NOT NULL,
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "notiz" TEXT,
    "letzteAbfrage" TIMESTAMP(3),
    "letzterFehler" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Wettbewerber_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WettbewerbsAnzeige" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "wettbewerberId" TEXT NOT NULL,
    "libraryId" TEXT NOT NULL,
    "libraryUrl" TEXT NOT NULL,
    "seit" TIMESTAMP(3),
    "bis" TIMESTAMP(3),
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "aktivTage" INTEGER NOT NULL DEFAULT 0,
    "texte" JSONB,
    "snapshotUrl" TEXT,
    "plattformen" JSONB,
    "quelle" TEXT NOT NULL DEFAULT 'ad_library',
    "erstGesehen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "zuletztGesehen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "analyseStatus" TEXT NOT NULL DEFAULT 'keine',
    "analyseJobId" TEXT,
    "analyse" JSONB,
    "angle" TEXT,
    "hook" TEXT,
    "format" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WettbewerbsAnzeige_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaCampaign" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "objective" TEXT,
    "status" TEXT NOT NULL,
    "effectiveStatus" TEXT,
    "buyingType" TEXT,
    "dailyBudget" DOUBLE PRECISION,
    "lifetimeBudget" DOUBLE PRECISION,
    "bidStrategy" TEXT,
    "createdTime" TIMESTAMP(3),
    "startTime" TIMESTAMP(3),
    "stopTime" TIMESTAMP(3),
    "lebenVon" DATE,
    "lebenBis" DATE,
    "lebenSpend" DOUBLE PRECISION,
    "lebenImpressions" INTEGER,
    "lebenLinkClicks" INTEGER,
    "lebenKaeufeKlick" INTEGER,
    "lebenKaeufeView" INTEGER,
    "lebenUmsatzKlick" DOUBLE PRECISION,
    "lebenStand" TIMESTAMP(3),
    "raw" JSONB,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaAdSet" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "adsetId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "effectiveStatus" TEXT,
    "dailyBudget" DOUBLE PRECISION,
    "lifetimeBudget" DOUBLE PRECISION,
    "bidStrategy" TEXT,
    "bidAmount" DOUBLE PRECISION,
    "optimizationGoal" TEXT,
    "billingEvent" TEXT,
    "promotedObject" JSONB,
    "attributionSpec" JSONB,
    "targeting" JSONB,
    "startTime" TIMESTAMP(3),
    "endTime" TIMESTAMP(3),
    "createdTime" TIMESTAMP(3),
    "raw" JSONB,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetaAdSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KampagnenPlan" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "data" JSONB NOT NULL,
    "geaendertVon" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KampagnenPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardBild" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT,
    "mime" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "daten" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardBild_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardKarte" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "schluessel" TEXT NOT NULL,
    "typ" TEXT NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "breite" DOUBLE PRECISION,
    "hoehe" DOUBLE PRECISION,
    "farbe" TEXT,
    "inhalt" JSONB,
    "erstelltVon" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoardKarte_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardKommentar" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "schluessel" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "autorId" TEXT,
    "autorName" TEXT,
    "erledigt" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoardKommentar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardBewertung" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "schluessel" TEXT NOT NULL,
    "aspekt" TEXT NOT NULL,
    "wert" INTEGER NOT NULL,
    "notiz" TEXT,
    "autorId" TEXT NOT NULL,
    "autorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoardBewertung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreativeMatrix" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "spalten" JSONB NOT NULL,
    "geaendertVon" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreativeMatrix_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreativeMatrixZeile" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "nummer" INTEGER NOT NULL,
    "titel" TEXT,
    "monat" TEXT,
    "adId" TEXT,
    "kennung" TEXT,
    "werte" JSONB NOT NULL DEFAULT '{}',
    "werteQuelle" JSONB NOT NULL DEFAULT '{}',
    "automatischAm" TIMESTAMP(3),
    "notiz" TEXT,
    "geaendertVon" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreativeMatrixZeile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiSchluessel" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "praefix" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "rechte" TEXT[],
    "erstelltVon" TEXT,
    "oauthClientId" TEXT,
    "zuletztGenutzt" TIMESTAMP(3),
    "widerrufenAm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiSchluessel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OAuthClient" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "redirectUris" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OAuthClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OAuthCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userName" TEXT,
    "redirectUri" TEXT NOT NULL,
    "codeChallenge" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OAuthCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosthogConnection" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "apiKey" TEXT NOT NULL,
    "zeitzone" TEXT NOT NULL DEFAULT 'Europe/Berlin',
    "status" TEXT NOT NULL DEFAULT 'active',
    "lastError" TEXT,
    "lastSyncAt" TIMESTAMP(3),
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PosthogConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeitenFunnelTag" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "tag" DATE NOT NULL,
    "kennung" TEXT NOT NULL DEFAULT '',
    "utmCampaign" TEXT NOT NULL DEFAULT '',
    "utmSource" TEXT NOT NULL DEFAULT '',
    "zielseite" TEXT NOT NULL DEFAULT '',
    "zielseiteUrl" TEXT,
    "sitzungen" INTEGER NOT NULL,
    "kaufblock" INTEGER,
    "kaufbereich" INTEGER,
    "kaufknopf" INTEGER,
    "warenkorb" INTEGER,
    "checkout" INTEGER,
    "kauf" INTEGER,
    "mitVorstufe" JSONB NOT NULL DEFAULT '{}',
    "absprung" INTEGER NOT NULL DEFAULT 0,
    "absprungBasis" INTEGER NOT NULL DEFAULT 0,
    "scrollVerteilung" JSONB NOT NULL DEFAULT '{}',
    "dauerVerteilung" JSONB NOT NULL DEFAULT '{}',
    "ohneZustimmung" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeitenFunnelTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeitenFunnelImport" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "tag" DATE NOT NULL,
    "zeitzone" TEXT NOT NULL,
    "sitzungen" INTEGER NOT NULL,
    "zeilen" INTEGER NOT NULL,
    "gemessen" JSONB NOT NULL,
    "kaeufe" INTEGER NOT NULL DEFAULT 0,
    "importiertAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeitenFunnelImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeitenFaktTag" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "tag" DATE NOT NULL,
    "art" TEXT NOT NULL,
    "zielseite" TEXT NOT NULL DEFAULT '',
    "kennung" TEXT NOT NULL DEFAULT '',
    "schluessel" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "sitzungen" INTEGER NOT NULL DEFAULT 0,
    "ereignisse" INTEGER NOT NULL DEFAULT 0,
    "kaufblock" INTEGER,
    "kaufbereich" INTEGER,
    "kaufknopf" INTEGER,
    "warenkorb" INTEGER,
    "checkout" INTEGER,
    "kauf" INTEGER,
    "extra" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeitenFaktTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandAnlass" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "schluessel" TEXT NOT NULL,
    "jahr" INTEGER NOT NULL,
    "terminVon" DATE NOT NULL,
    "terminBis" DATE NOT NULL,
    "eigen" BOOLEAN NOT NULL DEFAULT false,
    "name" TEXT,
    "kaufanlass" TEXT,
    "entscheidung" TEXT NOT NULL DEFAULT 'offen',
    "angebot" TEXT,
    "notiz" TEXT,
    "angebotVon" DATE,
    "angebotBis" DATE,
    "vorlaufTage" INTEGER,
    "plan" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandAnlass_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreativeVideoAnalyse" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "creativeKey" TEXT NOT NULL,
    "videoUrl" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "versuche" INTEGER NOT NULL DEFAULT 0,
    "modell" TEXT,
    "dauerSek" DOUBLE PRECISION,
    "sprache" TEXT,
    "hookText" TEXT,
    "hookBild" TEXT,
    "hookTyp" TEXT,
    "format" TEXT,
    "transkript" JSONB,
    "szenen" JSONB,
    "merkmale" JSONB,
    "fehler" TEXT,
    "eingabeTokens" INTEGER,
    "ausgabeTokens" INTEGER,
    "kostenUsd" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreativeVideoAnalyse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreativeSnapshot" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "titel" TEXT NOT NULL,
    "notiz" TEXT,
    "ohneProfit" BOOLEAN NOT NULL DEFAULT false,
    "daten" JSONB NOT NULL,
    "erstelltVon" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreativeSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SnapshotKommentar" (
    "id" TEXT NOT NULL,
    "snapshotId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "creativeKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SnapshotKommentar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackVerbindung" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "webhookEnc" TEXT NOT NULL,
    "webhookEnde" TEXT NOT NULL,
    "morgenbrief" BOOLEAN NOT NULL DEFAULT true,
    "winnerAlarm" BOOLEAN NOT NULL DEFAULT true,
    "gesendeterBriefId" TEXT,
    "gemeldeteWinner" JSONB NOT NULL DEFAULT '[]',
    "ermuedungAlarm" BOOLEAN NOT NULL DEFAULT true,
    "gemeldeteErmuedung" JSONB NOT NULL DEFAULT '[]',
    "letzteNachricht" TIMESTAMP(3),
    "letzterFehler" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackVerbindung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreativeIteration" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "creativeKey" TEXT NOT NULL,
    "tage" INTEGER NOT NULL,
    "brief" JSONB NOT NULL,
    "modell" TEXT NOT NULL,
    "kostenCents" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreativeIteration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Agency_customPortalDomain_key" ON "Agency"("customPortalDomain");

-- CreateIndex
CREATE UNIQUE INDEX "Agency_stripeCustomerId_key" ON "Agency"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "Agency_stripeSubscriptionId_key" ON "Agency"("stripeSubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_verificationToken_key" ON "User"("verificationToken");

-- CreateIndex
CREATE UNIQUE INDEX "User_resetTokenHash_key" ON "User"("resetTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Account_provider_providerAccountId_key" ON "Account"("provider", "providerAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");

-- CreateIndex
CREATE UNIQUE INDEX "Styleguide_clientId_key" ON "Styleguide"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketAnalysis_clientId_key" ON "MarketAnalysis"("clientId");

-- CreateIndex
CREATE INDEX "Product_clientId_isActive_idx" ON "Product"("clientId", "isActive");

-- CreateIndex
CREATE INDEX "Product_clientId_pageType_idx" ON "Product"("clientId", "pageType");

-- CreateIndex
CREATE UNIQUE INDEX "Product_clientId_productUrl_key" ON "Product"("clientId", "productUrl");

-- CreateIndex
CREATE INDEX "ActiveOffer_clientId_isActive_idx" ON "ActiveOffer"("clientId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "AdFormat_name_key" ON "AdFormat"("name");

-- CreateIndex
CREATE INDEX "TrendResearch_clientId_idx" ON "TrendResearch"("clientId");

-- CreateIndex
CREATE INDEX "AdPerformance_clientId_idx" ON "AdPerformance"("clientId");

-- CreateIndex
CREATE INDEX "AdPerformance_creativeId_idx" ON "AdPerformance"("creativeId");

-- CreateIndex
CREATE INDEX "VideoUpload_clientId_idx" ON "VideoUpload"("clientId");

-- CreateIndex
CREATE INDEX "VideoUpload_agencyId_idx" ON "VideoUpload"("agencyId");

-- CreateIndex
CREATE INDEX "VideoUpload_status_idx" ON "VideoUpload"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ClientPortalAccess_clientId_key" ON "ClientPortalAccess"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientPortalAccess_token_key" ON "ClientPortalAccess"("token");

-- CreateIndex
CREATE UNIQUE INDEX "ClientPortalAccess_subdomain_key" ON "ClientPortalAccess"("subdomain");

-- CreateIndex
CREATE UNIQUE INDEX "PortalUser_portalAccessId_email_key" ON "PortalUser"("portalAccessId", "email");

-- CreateIndex
CREATE INDEX "GlobalInsight_industry_idx" ON "GlobalInsight"("industry");

-- CreateIndex
CREATE UNIQUE INDEX "GlobalInsight_industry_category_key" ON "GlobalInsight"("industry", "category");

-- CreateIndex
CREATE UNIQUE INDEX "ClientBrainSummary_clientId_key" ON "ClientBrainSummary"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "IndustryBrain_industryKey_key" ON "IndustryBrain"("industryKey");

-- CreateIndex
CREATE UNIQUE INDEX "ClientBrain_clientId_key" ON "ClientBrain"("clientId");

-- CreateIndex
CREATE INDEX "AiDecisionLog_clientId_idx" ON "AiDecisionLog"("clientId");

-- CreateIndex
CREATE INDEX "AiDecisionLog_actionType_idx" ON "AiDecisionLog"("actionType");

-- CreateIndex
CREATE INDEX "DailyReport_clientId_idx" ON "DailyReport"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "DailyReport_clientId_date_reportType_key" ON "DailyReport"("clientId", "date", "reportType");

-- CreateIndex
CREATE INDEX "WeeklyInsight_clientId_idx" ON "WeeklyInsight"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyInsight_clientId_weekStart_key" ON "WeeklyInsight"("clientId", "weekStart");

-- CreateIndex
CREATE INDEX "BrainCycleLog_clientId_idx" ON "BrainCycleLog"("clientId");

-- CreateIndex
CREATE INDEX "BrainCycleLog_status_idx" ON "BrainCycleLog"("status");

-- CreateIndex
CREATE INDEX "BrainAction_clientId_idx" ON "BrainAction"("clientId");

-- CreateIndex
CREATE INDEX "BrainAction_status_idx" ON "BrainAction"("status");

-- CreateIndex
CREATE INDEX "BrainAction_actionType_idx" ON "BrainAction"("actionType");

-- CreateIndex
CREATE INDEX "BrainAction_riskLevel_idx" ON "BrainAction"("riskLevel");

-- CreateIndex
CREATE INDEX "BrainAction_createdAt_idx" ON "BrainAction"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AutonomySettings_clientId_key" ON "AutonomySettings"("clientId");

-- CreateIndex
CREATE INDEX "MetaAuditLog_clientId_idx" ON "MetaAuditLog"("clientId");

-- CreateIndex
CREATE INDEX "MetaAuditLog_action_idx" ON "MetaAuditLog"("action");

-- CreateIndex
CREATE INDEX "MetaAuditLog_source_idx" ON "MetaAuditLog"("source");

-- CreateIndex
CREATE INDEX "MetaAuditLog_createdAt_idx" ON "MetaAuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "MetaApiCall_createdAt_idx" ON "MetaApiCall"("createdAt");

-- CreateIndex
CREATE INDEX "MetaApiCall_clientId_idx" ON "MetaApiCall"("clientId");

-- CreateIndex
CREATE INDEX "MetaApiCall_agencyId_idx" ON "MetaApiCall"("agencyId");

-- CreateIndex
CREATE INDEX "MetaApiCall_source_idx" ON "MetaApiCall"("source");

-- CreateIndex
CREATE INDEX "MetaApiCall_success_idx" ON "MetaApiCall"("success");

-- CreateIndex
CREATE INDEX "MetaApiCall_adAccountId_idx" ON "MetaApiCall"("adAccountId");

-- CreateIndex
CREATE INDEX "AiUsageLog_clientId_idx" ON "AiUsageLog"("clientId");

-- CreateIndex
CREATE INDEX "AiUsageLog_agencyId_idx" ON "AiUsageLog"("agencyId");

-- CreateIndex
CREATE INDEX "AiUsageLog_createdAt_idx" ON "AiUsageLog"("createdAt");

-- CreateIndex
CREATE INDEX "AiUsageMonthlyClient_agencyId_year_month_idx" ON "AiUsageMonthlyClient"("agencyId", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "AiUsageMonthlyClient_clientId_year_month_key" ON "AiUsageMonthlyClient"("clientId", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "AiUsageMonthlyAgency_agencyId_year_month_key" ON "AiUsageMonthlyAgency"("agencyId", "year", "month");

-- CreateIndex
CREATE INDEX "BalanceTransaction_agencyId_idx" ON "BalanceTransaction"("agencyId");

-- CreateIndex
CREATE INDEX "BalanceTransaction_createdAt_idx" ON "BalanceTransaction"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PendingManusTask_manusTaskId_key" ON "PendingManusTask"("manusTaskId");

-- CreateIndex
CREATE INDEX "PendingManusTask_status_idx" ON "PendingManusTask"("status");

-- CreateIndex
CREATE INDEX "PendingManusTask_clientId_idx" ON "PendingManusTask"("clientId");

-- CreateIndex
CREATE INDEX "ABTest_clientId_idx" ON "ABTest"("clientId");

-- CreateIndex
CREATE INDEX "ABTest_status_idx" ON "ABTest"("status");

-- CreateIndex
CREATE INDEX "AgencyNote_clientId_idx" ON "AgencyNote"("clientId");

-- CreateIndex
CREATE INDEX "AgencyNote_clientId_context_idx" ON "AgencyNote"("clientId", "context");

-- CreateIndex
CREATE INDEX "Subscription_agencyId_idx" ON "Subscription"("agencyId");

-- CreateIndex
CREATE INDEX "Subscription_stripeSubscriptionId_idx" ON "Subscription"("stripeSubscriptionId");

-- CreateIndex
CREATE INDEX "AdminAuditLog_adminId_createdAt_idx" ON "AdminAuditLog"("adminId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminAuditLog_targetType_targetId_idx" ON "AdminAuditLog"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "AgencyActivityLog_agencyId_createdAt_idx" ON "AgencyActivityLog"("agencyId", "createdAt");

-- CreateIndex
CREATE INDEX "AgencyActivityLog_clientId_createdAt_idx" ON "AgencyActivityLog"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "AgencyActivityLog_type_createdAt_idx" ON "AgencyActivityLog"("type", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Contact_email_key" ON "Contact"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Contact_verificationToken_key" ON "Contact"("verificationToken");

-- CreateIndex
CREATE INDEX "Contact_contactType_idx" ON "Contact"("contactType");

-- CreateIndex
CREATE INDEX "Contact_source_idx" ON "Contact"("source");

-- CreateIndex
CREATE INDEX "Contact_status_idx" ON "Contact"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ContactListMember_contactId_listId_key" ON "ContactListMember"("contactId", "listId");

-- CreateIndex
CREATE INDEX "FormSubmission_formSource_createdAt_idx" ON "FormSubmission"("formSource", "createdAt");

-- CreateIndex
CREATE INDEX "GdprRequest_status_dueDate_idx" ON "GdprRequest"("status", "dueDate");

-- CreateIndex
CREATE INDEX "GdprRequest_requesterEmail_idx" ON "GdprRequest"("requesterEmail");

-- CreateIndex
CREATE INDEX "GdprRequest_agencyId_idx" ON "GdprRequest"("agencyId");

-- CreateIndex
CREATE UNIQUE INDEX "PrivacySettings_userId_key" ON "PrivacySettings"("userId");

-- CreateIndex
CREATE INDEX "BrainConversation_clientId_idx" ON "BrainConversation"("clientId");

-- CreateIndex
CREATE INDEX "BrainConversation_userId_idx" ON "BrainConversation"("userId");

-- CreateIndex
CREATE INDEX "BrainConversation_clientId_mode_idx" ON "BrainConversation"("clientId", "mode");

-- CreateIndex
CREATE INDEX "BrainMessage_conversationId_idx" ON "BrainMessage"("conversationId");

-- CreateIndex
CREATE INDEX "BrainMessage_conversationId_createdAt_idx" ON "BrainMessage"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "AIReportRun_clientId_idx" ON "AIReportRun"("clientId");

-- CreateIndex
CREATE INDEX "AIReportRun_clientId_generatedAt_idx" ON "AIReportRun"("clientId", "generatedAt");

-- CreateIndex
CREATE INDEX "StrategicInsightRun_clientId_idx" ON "StrategicInsightRun"("clientId");

-- CreateIndex
CREATE INDEX "StrategicInsightRun_clientId_generatedAt_idx" ON "StrategicInsightRun"("clientId", "generatedAt");

-- CreateIndex
CREATE INDEX "LoginActivity_userId_idx" ON "LoginActivity"("userId");

-- CreateIndex
CREATE INDEX "LoginActivity_userId_loginAt_idx" ON "LoginActivity"("userId", "loginAt");

-- CreateIndex
CREATE UNIQUE INDEX "SupportTicket_ticketNumber_key" ON "SupportTicket"("ticketNumber");

-- CreateIndex
CREATE INDEX "SupportTicket_userId_idx" ON "SupportTicket"("userId");

-- CreateIndex
CREATE INDEX "SupportTicket_agencyId_idx" ON "SupportTicket"("agencyId");

-- CreateIndex
CREATE INDEX "SupportTicket_status_idx" ON "SupportTicket"("status");

-- CreateIndex
CREATE INDEX "SupportTicket_createdAt_idx" ON "SupportTicket"("createdAt");

-- CreateIndex
CREATE INDEX "SupportMessage_ticketId_idx" ON "SupportMessage"("ticketId");

-- CreateIndex
CREATE INDEX "SupportMessage_ticketId_createdAt_idx" ON "SupportMessage"("ticketId", "createdAt");

-- CreateIndex
CREATE INDEX "UserFeedback_userId_idx" ON "UserFeedback"("userId");

-- CreateIndex
CREATE INDEX "UserFeedback_agencyId_idx" ON "UserFeedback"("agencyId");

-- CreateIndex
CREATE INDEX "UserFeedback_category_idx" ON "UserFeedback"("category");

-- CreateIndex
CREATE INDEX "UserFeedback_status_idx" ON "UserFeedback"("status");

-- CreateIndex
CREATE INDEX "UserFeedback_createdAt_idx" ON "UserFeedback"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OnboardingProgress_userId_key" ON "OnboardingProgress"("userId");

-- CreateIndex
CREATE INDEX "OnboardingProgress_ahaReachedAt_idx" ON "OnboardingProgress"("ahaReachedAt");

-- CreateIndex
CREATE INDEX "OnboardingProgress_daySevenEmailSentAt_idx" ON "OnboardingProgress"("daySevenEmailSentAt");

-- CreateIndex
CREATE INDEX "TourFeedback_userId_idx" ON "TourFeedback"("userId");

-- CreateIndex
CREATE INDEX "TourFeedback_agencyId_idx" ON "TourFeedback"("agencyId");

-- CreateIndex
CREATE INDEX "TourFeedback_trigger_idx" ON "TourFeedback"("trigger");

-- CreateIndex
CREATE INDEX "TourFeedback_createdAt_idx" ON "TourFeedback"("createdAt");

-- CreateIndex
CREATE INDEX "BrandZugang_userId_idx" ON "BrandZugang"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BrandZugang_clientId_userId_key" ON "BrandZugang"("clientId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "BrandEinladung_tokenHash_key" ON "BrandEinladung"("tokenHash");

-- CreateIndex
CREATE INDEX "BrandEinladung_email_idx" ON "BrandEinladung"("email");

-- CreateIndex
CREATE UNIQUE INDEX "BrandEinladung_clientId_email_key" ON "BrandEinladung"("clientId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "TeamInvite_token_key" ON "TeamInvite"("token");

-- CreateIndex
CREATE INDEX "TeamInvite_token_idx" ON "TeamInvite"("token");

-- CreateIndex
CREATE INDEX "TeamInvite_agencyId_idx" ON "TeamInvite"("agencyId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamInvite_agencyId_email_key" ON "TeamInvite"("agencyId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "MetaConnection_clientId_key" ON "MetaConnection"("clientId");

-- CreateIndex
CREATE INDEX "MetaConnection_clientId_idx" ON "MetaConnection"("clientId");

-- CreateIndex
CREATE INDEX "MetaConnection_agencyId_idx" ON "MetaConnection"("agencyId");

-- CreateIndex
CREATE INDEX "MetaConnection_metaUserId_idx" ON "MetaConnection"("metaUserId");

-- CreateIndex
CREATE INDEX "MetaConnection_status_idx" ON "MetaConnection"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyConnection_clientId_key" ON "ShopifyConnection"("clientId");

-- CreateIndex
CREATE INDEX "ShopifyConnection_agencyId_idx" ON "ShopifyConnection"("agencyId");

-- CreateIndex
CREATE INDEX "ShopifyConnection_status_idx" ON "ShopifyConnection"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyOAuthState_state_key" ON "ShopifyOAuthState"("state");

-- CreateIndex
CREATE INDEX "ShopifyOAuthState_expiresAt_idx" ON "ShopifyOAuthState"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyPendingInstall_shopDomain_key" ON "ShopifyPendingInstall"("shopDomain");

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyWebhookEvent_webhookId_key" ON "ShopifyWebhookEvent"("webhookId");

-- CreateIndex
CREATE INDEX "ShopifyWebhookEvent_shopDomain_receivedAt_idx" ON "ShopifyWebhookEvent"("shopDomain", "receivedAt");

-- CreateIndex
CREATE INDEX "ShopifyWebhookEvent_clientId_tag_idx" ON "ShopifyWebhookEvent"("clientId", "tag");

-- CreateIndex
CREATE INDEX "ShopifyWebhookEvent_processedAt_idx" ON "ShopifyWebhookEvent"("processedAt");

-- CreateIndex
CREATE UNIQUE INDEX "VenonConnection_clientId_key" ON "VenonConnection"("clientId");

-- CreateIndex
CREATE INDEX "VenonConnection_agencyId_idx" ON "VenonConnection"("agencyId");

-- CreateIndex
CREATE INDEX "VenonConnection_status_idx" ON "VenonConnection"("status");

-- CreateIndex
CREATE UNIQUE INDEX "KlaviyoConnection_clientId_key" ON "KlaviyoConnection"("clientId");

-- CreateIndex
CREATE INDEX "KlaviyoConnection_agencyId_idx" ON "KlaviyoConnection"("agencyId");

-- CreateIndex
CREATE INDEX "KlaviyoConnection_status_idx" ON "KlaviyoConnection"("status");

-- CreateIndex
CREATE UNIQUE INDEX "MetaOAuthState_state_key" ON "MetaOAuthState"("state");

-- CreateIndex
CREATE INDEX "MetaOAuthState_state_idx" ON "MetaOAuthState"("state");

-- CreateIndex
CREATE INDEX "MetaOAuthState_expiresAt_idx" ON "MetaOAuthState"("expiresAt");

-- CreateIndex
CREATE INDEX "MetaOAuthAccountCache_expiresAt_idx" ON "MetaOAuthAccountCache"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "MetaOAuthAccountCache_clientId_userId_key" ON "MetaOAuthAccountCache"("clientId", "userId");

-- CreateIndex
CREATE INDEX "Notification_agencyId_isRead_createdAt_idx" ON "Notification"("agencyId", "isRead", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_isRead_createdAt_idx" ON "Notification"("userId", "isRead", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_agencyId_createdAt_idx" ON "Notification"("agencyId", "createdAt");

-- CreateIndex
CREATE INDEX "PerformanceSnapshot_clientId_idx" ON "PerformanceSnapshot"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "PerformanceSnapshot_clientId_period_key" ON "PerformanceSnapshot"("clientId", "period");

-- CreateIndex
CREATE INDEX "CampaignSettingsTemplate_clientId_idx" ON "CampaignSettingsTemplate"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "CampaignSettingsTemplate_clientId_funnelStage_key" ON "CampaignSettingsTemplate"("clientId", "funnelStage");

-- CreateIndex
CREATE INDEX "MetaAudience_clientId_idx" ON "MetaAudience"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "MetaAudience_clientId_audienceType_funnelStage_key" ON "MetaAudience"("clientId", "audienceType", "funnelStage");

-- CreateIndex
CREATE INDEX "AiCredential_agencyId_idx" ON "AiCredential"("agencyId");

-- CreateIndex
CREATE UNIQUE INDEX "AiCredential_agencyId_provider_key" ON "AiCredential"("agencyId", "provider");

-- CreateIndex
CREATE INDEX "AiCredentialAccessLog_agencyId_createdAt_idx" ON "AiCredentialAccessLog"("agencyId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SellerboardConnection_clientId_key" ON "SellerboardConnection"("clientId");

-- CreateIndex
CREATE INDEX "SellerboardConnection_agencyId_idx" ON "SellerboardConnection"("agencyId");

-- CreateIndex
CREATE INDEX "TrackingSheetDay_clientId_idx" ON "TrackingSheetDay"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "TrackingSheetDay_clientId_date_key" ON "TrackingSheetDay"("clientId", "date");

-- CreateIndex
CREATE INDEX "TrackingSheetMonth_clientId_idx" ON "TrackingSheetMonth"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "TrackingSheetMonth_clientId_month_key" ON "TrackingSheetMonth"("clientId", "month");

-- CreateIndex
CREATE INDEX "Testrunde_clientId_idx" ON "Testrunde"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "Testrunde_clientId_schluessel_key" ON "Testrunde"("clientId", "schluessel");

-- CreateIndex
CREATE INDEX "TestrundeUrteil_testrundeId_idx" ON "TestrundeUrteil"("testrundeId");

-- CreateIndex
CREATE UNIQUE INDEX "TestrundeUrteil_testrundeId_adId_key" ON "TestrundeUrteil"("testrundeId", "adId");

-- CreateIndex
CREATE INDEX "AmazonTag_clientId_idx" ON "AmazonTag"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "AmazonTag_clientId_tag_key" ON "AmazonTag"("clientId", "tag");

-- CreateIndex
CREATE INDEX "MetaAd_clientId_campaignId_idx" ON "MetaAd"("clientId", "campaignId");

-- CreateIndex
CREATE INDEX "MetaAd_clientId_status_idx" ON "MetaAd"("clientId", "status");

-- CreateIndex
CREATE INDEX "MetaAd_clientId_creativeKey_idx" ON "MetaAd"("clientId", "creativeKey");

-- CreateIndex
CREATE UNIQUE INDEX "MetaAd_clientId_adId_key" ON "MetaAd"("clientId", "adId");

-- CreateIndex
CREATE INDEX "MetaAdInsightDay_clientId_date_idx" ON "MetaAdInsightDay"("clientId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "MetaAdInsightDay_clientId_adId_date_key" ON "MetaAdInsightDay"("clientId", "adId", "date");

-- CreateIndex
CREATE INDEX "MetaAdInsightBreakdown_clientId_date_kind_idx" ON "MetaAdInsightBreakdown"("clientId", "date", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "MetaAdInsightBreakdown_clientId_adId_date_kind_key_key" ON "MetaAdInsightBreakdown"("clientId", "adId", "date", "kind", "key");

-- CreateIndex
CREATE INDEX "MetaImportRun_clientId_startedAt_idx" ON "MetaImportRun"("clientId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ShopProfile_clientId_key" ON "ShopProfile"("clientId");

-- CreateIndex
CREATE INDEX "ShopProduct_clientId_handle_idx" ON "ShopProduct"("clientId", "handle");

-- CreateIndex
CREATE UNIQUE INDEX "ShopProduct_clientId_shopifyId_key" ON "ShopProduct"("clientId", "shopifyId");

-- CreateIndex
CREATE INDEX "ShopVariant_productId_idx" ON "ShopVariant"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopVariant_clientId_shopifyId_key" ON "ShopVariant"("clientId", "shopifyId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopCollection_clientId_shopifyId_key" ON "ShopCollection"("clientId", "shopifyId");

-- CreateIndex
CREATE INDEX "ShopOrder_clientId_createdAtShop_idx" ON "ShopOrder"("clientId", "createdAtShop");

-- CreateIndex
CREATE UNIQUE INDEX "ShopOrder_clientId_shopifyId_key" ON "ShopOrder"("clientId", "shopifyId");

-- CreateIndex
CREATE INDEX "ShopOrderLine_orderId_idx" ON "ShopOrderLine"("orderId");

-- CreateIndex
CREATE INDEX "ShopOrderLine_clientId_productShopifyId_idx" ON "ShopOrderLine"("clientId", "productShopifyId");

-- CreateIndex
CREATE INDEX "ShopifyImportRun_clientId_startedAt_idx" ON "ShopifyImportRun"("clientId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BrandProfile_clientId_key" ON "BrandProfile"("clientId");

-- CreateIndex
CREATE INDEX "Morgenbrief_clientId_date_idx" ON "Morgenbrief"("clientId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Morgenbrief_clientId_date_key" ON "Morgenbrief"("clientId", "date");

-- CreateIndex
CREATE INDEX "Vorschlag_clientId_status_idx" ON "Vorschlag"("clientId", "status");

-- CreateIndex
CREATE INDEX "Vorschlag_clientId_date_idx" ON "Vorschlag"("clientId", "date");

-- CreateIndex
CREATE INDEX "AngleKatalogEintrag_clientId_idx" ON "AngleKatalogEintrag"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "AngleKatalogEintrag_clientId_name_key" ON "AngleKatalogEintrag"("clientId", "name");

-- CreateIndex
CREATE INDEX "AnzeigenAngle_clientId_angle_idx" ON "AnzeigenAngle"("clientId", "angle");

-- CreateIndex
CREATE INDEX "AnzeigenAngle_vorschlagId_idx" ON "AnzeigenAngle"("vorschlagId");

-- CreateIndex
CREATE UNIQUE INDEX "AnzeigenAngle_clientId_adId_key" ON "AnzeigenAngle"("clientId", "adId");

-- CreateIndex
CREATE INDEX "ProduktionsJob_clientId_createdAt_idx" ON "ProduktionsJob"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "ProduktionsJob_status_idx" ON "ProduktionsJob"("status");

-- CreateIndex
CREATE INDEX "ProduktionsJob_vorschlagId_idx" ON "ProduktionsJob"("vorschlagId");

-- CreateIndex
CREATE INDEX "Wettbewerber_clientId_idx" ON "Wettbewerber"("clientId");

-- CreateIndex
CREATE INDEX "WettbewerbsAnzeige_clientId_wettbewerberId_idx" ON "WettbewerbsAnzeige"("clientId", "wettbewerberId");

-- CreateIndex
CREATE INDEX "WettbewerbsAnzeige_clientId_aktivTage_idx" ON "WettbewerbsAnzeige"("clientId", "aktivTage");

-- CreateIndex
CREATE UNIQUE INDEX "WettbewerbsAnzeige_clientId_libraryId_key" ON "WettbewerbsAnzeige"("clientId", "libraryId");

-- CreateIndex
CREATE INDEX "MetaCampaign_clientId_status_idx" ON "MetaCampaign"("clientId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MetaCampaign_clientId_campaignId_key" ON "MetaCampaign"("clientId", "campaignId");

-- CreateIndex
CREATE INDEX "MetaAdSet_clientId_campaignId_idx" ON "MetaAdSet"("clientId", "campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "MetaAdSet_clientId_adsetId_key" ON "MetaAdSet"("clientId", "adsetId");

-- CreateIndex
CREATE UNIQUE INDEX "KampagnenPlan_clientId_key" ON "KampagnenPlan"("clientId");

-- CreateIndex
CREATE INDEX "BoardBild_clientId_idx" ON "BoardBild"("clientId");

-- CreateIndex
CREATE INDEX "BoardKarte_clientId_idx" ON "BoardKarte"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "BoardKarte_clientId_schluessel_key" ON "BoardKarte"("clientId", "schluessel");

-- CreateIndex
CREATE INDEX "BoardKommentar_clientId_schluessel_idx" ON "BoardKommentar"("clientId", "schluessel");

-- CreateIndex
CREATE INDEX "BoardBewertung_clientId_schluessel_idx" ON "BoardBewertung"("clientId", "schluessel");

-- CreateIndex
CREATE UNIQUE INDEX "BoardBewertung_clientId_schluessel_aspekt_autorId_key" ON "BoardBewertung"("clientId", "schluessel", "aspekt", "autorId");

-- CreateIndex
CREATE UNIQUE INDEX "CreativeMatrix_clientId_key" ON "CreativeMatrix"("clientId");

-- CreateIndex
CREATE INDEX "CreativeMatrixZeile_clientId_monat_idx" ON "CreativeMatrixZeile"("clientId", "monat");

-- CreateIndex
CREATE UNIQUE INDEX "CreativeMatrixZeile_clientId_nummer_key" ON "CreativeMatrixZeile"("clientId", "nummer");

-- CreateIndex
CREATE UNIQUE INDEX "CreativeMatrixZeile_clientId_adId_key" ON "CreativeMatrixZeile"("clientId", "adId");

-- CreateIndex
CREATE UNIQUE INDEX "ApiSchluessel_hash_key" ON "ApiSchluessel"("hash");

-- CreateIndex
CREATE INDEX "ApiSchluessel_agencyId_idx" ON "ApiSchluessel"("agencyId");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthClient_clientId_key" ON "OAuthClient"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthCode_codeHash_key" ON "OAuthCode"("codeHash");

-- CreateIndex
CREATE UNIQUE INDEX "PosthogConnection_clientId_key" ON "PosthogConnection"("clientId");

-- CreateIndex
CREATE INDEX "PosthogConnection_agencyId_idx" ON "PosthogConnection"("agencyId");

-- CreateIndex
CREATE INDEX "PosthogConnection_status_idx" ON "PosthogConnection"("status");

-- CreateIndex
CREATE UNIQUE INDEX "SeitenFunnelTag_clientId_tag_kennung_utmCampaign_utmSource__key" ON "SeitenFunnelTag"("clientId", "tag", "kennung", "utmCampaign", "utmSource", "zielseite");

-- CreateIndex
CREATE UNIQUE INDEX "SeitenFunnelImport_clientId_tag_key" ON "SeitenFunnelImport"("clientId", "tag");

-- CreateIndex
CREATE INDEX "SeitenFaktTag_clientId_tag_art_idx" ON "SeitenFaktTag"("clientId", "tag", "art");

-- CreateIndex
CREATE UNIQUE INDEX "SeitenFaktTag_clientId_tag_art_zielseite_kennung_schluessel_key" ON "SeitenFaktTag"("clientId", "tag", "art", "zielseite", "kennung", "schluessel");

-- CreateIndex
CREATE INDEX "BrandAnlass_clientId_idx" ON "BrandAnlass"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "BrandAnlass_clientId_schluessel_jahr_terminVon_key" ON "BrandAnlass"("clientId", "schluessel", "jahr", "terminVon");

-- CreateIndex
CREATE INDEX "CreativeVideoAnalyse_clientId_idx" ON "CreativeVideoAnalyse"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "CreativeVideoAnalyse_clientId_creativeKey_key" ON "CreativeVideoAnalyse"("clientId", "creativeKey");

-- CreateIndex
CREATE UNIQUE INDEX "CreativeSnapshot_token_key" ON "CreativeSnapshot"("token");

-- CreateIndex
CREATE INDEX "CreativeSnapshot_clientId_idx" ON "CreativeSnapshot"("clientId");

-- CreateIndex
CREATE INDEX "SnapshotKommentar_snapshotId_idx" ON "SnapshotKommentar"("snapshotId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackVerbindung_clientId_key" ON "SlackVerbindung"("clientId");

-- CreateIndex
CREATE INDEX "CreativeIteration_clientId_creativeKey_createdAt_idx" ON "CreativeIteration"("clientId", "creativeKey", "createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Styleguide" ADD CONSTRAINT "Styleguide_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Competitor" ADD CONSTRAINT "Competitor_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketAnalysis" ADD CONSTRAINT "MarketAnalysis_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Strategy" ADD CONSTRAINT "Strategy_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdSet" ADD CONSTRAINT "AdSet_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Creative" ADD CONSTRAINT "Creative_adSetId_fkey" FOREIGN KEY ("adSetId") REFERENCES "AdSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeBatch" ADD CONSTRAINT "CreativeBatch_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeBatch" ADD CONSTRAINT "CreativeBatch_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneratedCreative" ADD CONSTRAINT "GeneratedCreative_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "CreativeBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneratedCreative" ADD CONSTRAINT "GeneratedCreative_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneratedCreative" ADD CONSTRAINT "GeneratedCreative_adFormatId_fkey" FOREIGN KEY ("adFormatId") REFERENCES "AdFormat"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneratedCreative" ADD CONSTRAINT "GeneratedCreative_trendResearchId_fkey" FOREIGN KEY ("trendResearchId") REFERENCES "TrendResearch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneratedCreative" ADD CONSTRAINT "GeneratedCreative_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneratedCreative" ADD CONSTRAINT "GeneratedCreative_videoUploadId_fkey" FOREIGN KEY ("videoUploadId") REFERENCES "VideoUpload"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeComment" ADD CONSTRAINT "CreativeComment_creativeId_fkey" FOREIGN KEY ("creativeId") REFERENCES "GeneratedCreative"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActiveOffer" ADD CONSTRAINT "ActiveOffer_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrendResearch" ADD CONSTRAINT "TrendResearch_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdPerformance" ADD CONSTRAINT "AdPerformance_creativeId_fkey" FOREIGN KEY ("creativeId") REFERENCES "GeneratedCreative"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdPerformance" ADD CONSTRAINT "AdPerformance_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoUpload" ADD CONSTRAINT "VideoUpload_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientPortalAccess" ADD CONSTRAINT "ClientPortalAccess_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortalUser" ADD CONSTRAINT "PortalUser_portalAccessId_fkey" FOREIGN KEY ("portalAccessId") REFERENCES "ClientPortalAccess"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientBrainSummary" ADD CONSTRAINT "ClientBrainSummary_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientBrain" ADD CONSTRAINT "ClientBrain_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientBrain" ADD CONSTRAINT "ClientBrain_industryBrainId_fkey" FOREIGN KEY ("industryBrainId") REFERENCES "IndustryBrain"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiDecisionLog" ADD CONSTRAINT "AiDecisionLog_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyReport" ADD CONSTRAINT "DailyReport_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyInsight" ADD CONSTRAINT "WeeklyInsight_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainCycleLog" ADD CONSTRAINT "BrainCycleLog_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainAction" ADD CONSTRAINT "BrainAction_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutonomySettings" ADD CONSTRAINT "AutonomySettings_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiUsageLog" ADD CONSTRAINT "AiUsageLog_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiUsageLog" ADD CONSTRAINT "AiUsageLog_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiUsageMonthlyClient" ADD CONSTRAINT "AiUsageMonthlyClient_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiUsageMonthlyClient" ADD CONSTRAINT "AiUsageMonthlyClient_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiUsageMonthlyAgency" ADD CONSTRAINT "AiUsageMonthlyAgency_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BalanceTransaction" ADD CONSTRAINT "BalanceTransaction_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PendingManusTask" ADD CONSTRAINT "PendingManusTask_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ABTest" ADD CONSTRAINT "ABTest_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyNote" ADD CONSTRAINT "AgencyNote_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "AdminAuditLog_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactListMember" ADD CONSTRAINT "ContactListMember_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactListMember" ADD CONSTRAINT "ContactListMember_listId_fkey" FOREIGN KEY ("listId") REFERENCES "ContactList"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailCampaign" ADD CONSTRAINT "EmailCampaign_listId_fkey" FOREIGN KEY ("listId") REFERENCES "ContactList"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FormSubmission" ADD CONSTRAINT "FormSubmission_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GdprRequest" ADD CONSTRAINT "GdprRequest_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GdprRequest" ADD CONSTRAINT "GdprRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GdprRequest" ADD CONSTRAINT "GdprRequest_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrivacySettings" ADD CONSTRAINT "PrivacySettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainConversation" ADD CONSTRAINT "BrainConversation_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainConversation" ADD CONSTRAINT "BrainConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainMessage" ADD CONSTRAINT "BrainMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "BrainConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIReportRun" ADD CONSTRAINT "AIReportRun_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategicInsightRun" ADD CONSTRAINT "StrategicInsightRun_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoginActivity" ADD CONSTRAINT "LoginActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserFeedback" ADD CONSTRAINT "UserFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserFeedback" ADD CONSTRAINT "UserFeedback_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingProgress" ADD CONSTRAINT "OnboardingProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourFeedback" ADD CONSTRAINT "TourFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandZugang" ADD CONSTRAINT "BrandZugang_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandZugang" ADD CONSTRAINT "BrandZugang_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandEinladung" ADD CONSTRAINT "BrandEinladung_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamInvite" ADD CONSTRAINT "TeamInvite_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamInvite" ADD CONSTRAINT "TeamInvite_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaConnection" ADD CONSTRAINT "MetaConnection_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifyConnection" ADD CONSTRAINT "ShopifyConnection_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VenonConnection" ADD CONSTRAINT "VenonConnection_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KlaviyoConnection" ADD CONSTRAINT "KlaviyoConnection_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceSnapshot" ADD CONSTRAINT "PerformanceSnapshot_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignSettingsTemplate" ADD CONSTRAINT "CampaignSettingsTemplate_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaAudience" ADD CONSTRAINT "MetaAudience_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiCredential" ADD CONSTRAINT "AiCredential_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiCredentialAccessLog" ADD CONSTRAINT "AiCredentialAccessLog_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerboardConnection" ADD CONSTRAINT "SellerboardConnection_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingSheetDay" ADD CONSTRAINT "TrackingSheetDay_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingSheetMonth" ADD CONSTRAINT "TrackingSheetMonth_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Testrunde" ADD CONSTRAINT "Testrunde_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestrundeUrteil" ADD CONSTRAINT "TestrundeUrteil_testrundeId_fkey" FOREIGN KEY ("testrundeId") REFERENCES "Testrunde"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AmazonTag" ADD CONSTRAINT "AmazonTag_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaAd" ADD CONSTRAINT "MetaAd_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaAdInsightDay" ADD CONSTRAINT "MetaAdInsightDay_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaAdInsightDay" ADD CONSTRAINT "MetaAdInsightDay_metaAdId_fkey" FOREIGN KEY ("metaAdId") REFERENCES "MetaAd"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaAdInsightBreakdown" ADD CONSTRAINT "MetaAdInsightBreakdown_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaImportRun" ADD CONSTRAINT "MetaImportRun_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopProfile" ADD CONSTRAINT "ShopProfile_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopProduct" ADD CONSTRAINT "ShopProduct_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopVariant" ADD CONSTRAINT "ShopVariant_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopVariant" ADD CONSTRAINT "ShopVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "ShopProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopCollection" ADD CONSTRAINT "ShopCollection_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopOrder" ADD CONSTRAINT "ShopOrder_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopOrderLine" ADD CONSTRAINT "ShopOrderLine_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopOrderLine" ADD CONSTRAINT "ShopOrderLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ShopOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifyImportRun" ADD CONSTRAINT "ShopifyImportRun_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandProfile" ADD CONSTRAINT "BrandProfile_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Morgenbrief" ADD CONSTRAINT "Morgenbrief_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vorschlag" ADD CONSTRAINT "Vorschlag_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vorschlag" ADD CONSTRAINT "Vorschlag_morgenbriefId_fkey" FOREIGN KEY ("morgenbriefId") REFERENCES "Morgenbrief"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AngleKatalogEintrag" ADD CONSTRAINT "AngleKatalogEintrag_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnzeigenAngle" ADD CONSTRAINT "AnzeigenAngle_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProduktionsJob" ADD CONSTRAINT "ProduktionsJob_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wettbewerber" ADD CONSTRAINT "Wettbewerber_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WettbewerbsAnzeige" ADD CONSTRAINT "WettbewerbsAnzeige_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WettbewerbsAnzeige" ADD CONSTRAINT "WettbewerbsAnzeige_wettbewerberId_fkey" FOREIGN KEY ("wettbewerberId") REFERENCES "Wettbewerber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaCampaign" ADD CONSTRAINT "MetaCampaign_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaAdSet" ADD CONSTRAINT "MetaAdSet_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KampagnenPlan" ADD CONSTRAINT "KampagnenPlan_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardBild" ADD CONSTRAINT "BoardBild_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardKarte" ADD CONSTRAINT "BoardKarte_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardKommentar" ADD CONSTRAINT "BoardKommentar_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardBewertung" ADD CONSTRAINT "BoardBewertung_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeMatrix" ADD CONSTRAINT "CreativeMatrix_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeMatrixZeile" ADD CONSTRAINT "CreativeMatrixZeile_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiSchluessel" ADD CONSTRAINT "ApiSchluessel_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosthogConnection" ADD CONSTRAINT "PosthogConnection_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeitenFunnelTag" ADD CONSTRAINT "SeitenFunnelTag_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeitenFunnelImport" ADD CONSTRAINT "SeitenFunnelImport_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeitenFaktTag" ADD CONSTRAINT "SeitenFaktTag_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandAnlass" ADD CONSTRAINT "BrandAnlass_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeVideoAnalyse" ADD CONSTRAINT "CreativeVideoAnalyse_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeSnapshot" ADD CONSTRAINT "CreativeSnapshot_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SnapshotKommentar" ADD CONSTRAINT "SnapshotKommentar_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "CreativeSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackVerbindung" ADD CONSTRAINT "SlackVerbindung_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeIteration" ADD CONSTRAINT "CreativeIteration_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

