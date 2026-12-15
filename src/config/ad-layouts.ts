/**
 * Ad Layout System — Structured layouts for high-converting Meta ads.
 *
 * Each layout defines:
 * - Visual hierarchy (what goes where)
 * - Text placement rules
 * - Image composition guidelines
 * - NanoBanana prompt template for consistent ad-quality output
 *
 * These are NOT artistic styles. They are performance-optimized ad templates
 * based on real DTC/e-commerce Meta ad patterns.
 */

export type LayoutType =
  | "discount_offer"
  | "product_focus"
  | "lifestyle_hook"
  | "bundle_offer"
  | "problem_solution";

export interface AdLayout {
  type: LayoutType;
  label: string;
  description: string;
  // Visual structure
  composition: {
    productPlacement: string;
    textZone: string;
    backgroundStyle: string;
    visualHierarchy: string[];
  };
  // Text overlay rules
  textOverlay: {
    primaryText: string; // What text goes biggest
    secondaryText: string; // Supporting text
    ctaStyle: string; // CTA button/badge style
    maxTextElements: number;
  };
  // NanoBanana prompt template (English)
  promptTemplate: string;
  // When to use this layout
  bestFor: string[];
  funnelStage: ("TOFU" | "MOFU" | "BOFU")[];
}

export const AD_LAYOUTS: Record<LayoutType, AdLayout> = {
  discount_offer: {
    type: "discount_offer",
    label: "Rabatt-Angebot",
    description: "Großer Rabatt/Preis im Vordergrund, Produkt sekundär. Für Sales und Promotions.",
    composition: {
      productPlacement: "Center or right side, 40-50% of frame, slightly angled for dynamism",
      textZone: "Top 40% and bottom 20% reserved for text overlays",
      backgroundStyle: "Solid brand color or subtle gradient, no busy patterns",
      visualHierarchy: [
        "1. Discount percentage or price (BIGGEST, bold, contrasting color)",
        "2. Product image (clean, well-lit, no clutter)",
        "3. Short benefit line or original price crossed out",
        "4. CTA badge or button element at bottom",
      ],
    },
    textOverlay: {
      primaryText: "Discount amount (e.g. '-50%', '29€ statt 59€')",
      secondaryText: "One-line benefit or urgency ('Nur heute', 'Letzte Chance')",
      ctaStyle: "Contrasting color pill/badge ('JETZT SHOPPEN')",
      maxTextElements: 3,
    },
    promptTemplate: `Commercial product advertisement photo for social media. Clean, minimal background in solid {brandColor} tone. Product {productName} positioned center-right, occupying 40% of frame, well-lit with soft studio lighting. Large empty space in top-left for bold discount text overlay. Professional e-commerce photography style. Sharp details, no shadows on background. High-end DTC brand aesthetic. 1080x1080 square format.`,
    bestFor: ["Sale", "Promotion", "Flash Sale", "Saisonale Angebote"],
    funnelStage: ["MOFU", "BOFU"],
  },

  product_focus: {
    type: "product_focus",
    label: "Produkt-Fokus",
    description: "Produkt im Zentrum, minimaler Text. Für Produktlaunches und Bestseller.",
    composition: {
      productPlacement: "Dead center, 60-70% of frame, hero shot",
      textZone: "Bottom 25% for minimal text, top 10% for logo/badge",
      backgroundStyle: "Clean white, off-white, or very subtle gradient matching brand",
      visualHierarchy: [
        "1. Product (DOMINANT, sharp, detailed, hero angle)",
        "2. Product name or key feature as subtle text",
        "3. Price or 'NEU' badge",
        "4. Brand watermark or logo (subtle, corner)",
      ],
    },
    textOverlay: {
      primaryText: "Product name or key feature",
      secondaryText: "Price point or 'NEU' / 'BESTSELLER' badge",
      ctaStyle: "Minimal — small text link or no CTA button",
      maxTextElements: 2,
    },
    promptTemplate: `Professional product photography for paid social advertising. {productName} as hero subject, centered, occupying 65% of the frame. Clean white or {brandColor}-tinted studio background. Dramatic but natural lighting with soft shadows. Shot from slightly elevated angle. Ultra-sharp focus on product details. Minimal, premium feel. No text, no logos, no props unless essential. E-commerce catalog quality. 1080x1080.`,
    bestFor: ["Produktlaunch", "Bestseller", "Neue Kollektion", "Premium Produkte"],
    funnelStage: ["TOFU", "MOFU"],
  },

  lifestyle_hook: {
    type: "lifestyle_hook",
    label: "Lifestyle-Hook",
    description: "Emotionales Szenario mit Produkt im Kontext. Stoppt den Scroll durch Emotion.",
    composition: {
      productPlacement: "Integrated into scene, 30-40% of frame, natural placement",
      textZone: "Top 30% for hook text, bottom for CTA",
      backgroundStyle: "Real-world environment, lifestyle setting matching target audience",
      visualHierarchy: [
        "1. Hook text overlay (bold, scroll-stopping statement)",
        "2. Lifestyle scene with person/environment",
        "3. Product naturally integrated in scene",
        "4. CTA or swipe-up indicator",
      ],
    },
    textOverlay: {
      primaryText: "Hook statement (emotional, provocative, or aspirational)",
      secondaryText: "Subline with benefit or social proof",
      ctaStyle: "Swipe indicator or 'Mehr erfahren' link-style",
      maxTextElements: 3,
    },
    promptTemplate: `Lifestyle advertising photography for social media. Authentic scene showing {targetAudience} in a {setting} environment. {productName} naturally integrated into the scene, visible but not forced. Warm, aspirational lighting. Candid, not posed. Real-life feeling, not stock photo. Shot style: iPhone-quality candid with professional color grading. Top portion of image has clear sky/wall for text overlay. 1080x1080 or 1080x1350.`,
    bestFor: ["Brand Awareness", "Scroll-Stopper", "Emotional Connection", "Neue Zielgruppen"],
    funnelStage: ["TOFU"],
  },

  bundle_offer: {
    type: "bundle_offer",
    label: "Bundle-Angebot",
    description: "Mehrere Produkte zusammen, Spar-Vorteil hervorgehoben. Für Bundles und Sets.",
    composition: {
      productPlacement: "Multiple products arranged in flat-lay or stacked composition, 50-60% of frame",
      textZone: "Top banner for bundle name, bottom for price/savings",
      backgroundStyle: "Textured surface (marble, wood, fabric) or solid brand color",
      visualHierarchy: [
        "1. Bundle visual (all products visible, arranged attractively)",
        "2. Bundle price or savings amount",
        "3. Individual product labels or what's included",
        "4. CTA with urgency element",
      ],
    },
    textOverlay: {
      primaryText: "Bundle name or savings ('Spare 40%', 'Complete Set')",
      secondaryText: "What's included (brief list) or original vs. bundle price",
      ctaStyle: "Bold button style ('SET SICHERN', 'BUNDLE SHOPPEN')",
      maxTextElements: 4,
    },
    promptTemplate: `Flat-lay product photography for e-commerce advertising. {productCount} products arranged in an aesthetically pleasing flat-lay composition on a {surface} surface. Products: {productList}. Even, diffused overhead lighting. Each product clearly visible and identifiable. Professional styling with minimal props. Space at top and bottom for text overlays. Clean, organized, aspirational. 1080x1080.`,
    bestFor: ["Bundle", "Set", "Starter Kit", "Geschenkset", "Cross-Sell"],
    funnelStage: ["MOFU", "BOFU"],
  },

  problem_solution: {
    type: "problem_solution",
    label: "Problem-Lösung",
    description: "Zeigt ein Problem und die Lösung durch das Produkt. Für Pain-Point Marketing.",
    composition: {
      productPlacement: "Right side as 'solution', 35-45% of frame",
      textZone: "Left side and top for problem statement, bottom for solution + CTA",
      backgroundStyle: "Split layout: muted/dark left (problem) → bright right (solution)",
      visualHierarchy: [
        "1. Problem statement (relatable, emotional hook)",
        "2. Visual contrast: before/problem vs. after/solution",
        "3. Product as the solution, well-lit and prominent",
        "4. CTA reinforcing the transformation",
      ],
    },
    textOverlay: {
      primaryText: "Problem question or pain point ('Tired of...?', 'Kennst du das?')",
      secondaryText: "Solution statement with product name",
      ctaStyle: "Action-oriented ('JETZT LÖSEN', 'PROBLEM GELÖST')",
      maxTextElements: 3,
    },
    promptTemplate: `Split-screen advertising concept for social media. Left side: slightly desaturated, showing the problem state ({problemVisual}). Right side: bright, vibrant, showing the solution with {productName} prominently displayed. Clear visual contrast between problem and solution. Clean dividing line or gradient transition. Professional advertising photography. Space for text overlays on both sides. 1080x1080.`,
    bestFor: ["Pain Point", "Transformation", "Vorher/Nachher", "Problemlösung"],
    funnelStage: ["TOFU", "MOFU"],
  },
};

/**
 * Select the best layout for a given angle and context.
 */
export function selectLayout(
  funnelStage: string,
  hasDiscount: boolean,
  isBundle: boolean,
  hasPainPoint: boolean,
): LayoutType {
  if (hasDiscount) return "discount_offer";
  if (isBundle) return "bundle_offer";
  if (hasPainPoint) return "problem_solution";
  if (funnelStage === "TOFU") return "lifestyle_hook";
  return "product_focus";
}

/**
 * Build a production-quality NanoBanana prompt from a layout template.
 */
export function buildAdPrompt(
  layout: AdLayout,
  variables: Record<string, string>,
): string {
  let prompt = layout.promptTemplate;

  // Replace template variables
  for (const [key, value] of Object.entries(variables)) {
    prompt = prompt.replace(new RegExp(`\\{${key}\\}`, "g"), value);
  }

  // Clean up any unreplaced variables
  prompt = prompt.replace(/\{[a-zA-Z]+\}/g, "");

  // Add universal quality modifiers
  prompt += " High resolution, commercial advertising quality, sharp focus, professional color grading. No watermarks, no text rendered in image, no logos unless specified.";

  return prompt.trim();
}

/**
 * Get text overlay instructions for the creative brief.
 */
export function getOverlayInstructions(layout: AdLayout): string {
  return [
    `Layout: ${layout.label}`,
    `Primärtext (GROSS): ${layout.textOverlay.primaryText}`,
    `Sekundärtext: ${layout.textOverlay.secondaryText}`,
    `CTA-Stil: ${layout.textOverlay.ctaStyle}`,
    `Max. Text-Elemente: ${layout.textOverlay.maxTextElements}`,
    `Visuell-Hierarchie:`,
    ...layout.composition.visualHierarchy.map((v) => `  ${v}`),
  ].join("\n");
}
