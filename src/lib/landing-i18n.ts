/**
 * Landing page internationalization (EN/DE).
 *
 * English is the default for international Acquire.com buyers.
 * German is preserved and accessible via the EN|DE toggle in the header.
 *
 * All landing-page user-facing strings live here. Components import the
 * `landingStrings` object and use the `useT()` hook (from
 * `@/components/landing/language-context`) to pick the active language.
 */

export type Lang = "en" | "de";

export const LANG_STORAGE_KEY = "zovany-landing-lang";

type Bilingual = { en: string; de: string };

export const landingStrings = {
  header: {
    navWhy: { en: "Why Zovany", de: "Warum Zovany" },
    navFeatures: { en: "Features", de: "Funktionen" },
    navBrain: { en: "For agents", de: "Für Agenten" },
    navSystem: { en: "Platform", de: "Plattform" },
    navCode: { en: "Own code", de: "Eigener Code" },
    navWhitelabel: { en: "White-Label", de: "White-Label" },
    newsletter: { en: "Newsletter", de: "Newsletter" },
    signIn: { en: "Sign in", de: "Anmelden" },
    ctaDemo: { en: "Get started", de: "Jetzt starten" },
    openMenu: { en: "Open menu", de: "Menü öffnen" },
    switchToEn: { en: "Switch to English", de: "Auf Englisch wechseln" },
    switchToDe: { en: "Switch to German", de: "Auf Deutsch wechseln" },
  },

  footer: {
    signIn: { en: "Sign in", de: "Anmelden" },
    ctaDemo: { en: "Get started", de: "Jetzt starten" },
    trustEuHosting: { en: "EU hosting", de: "EU-Hosting" },
    trustGdpr: { en: "GDPR-aligned", de: "DSGVO-orientiert" },
    trustDpa: {
      en: "DPAs with core sub-processors",
      de: "AVVs mit Kerndienstleistern",
    },
    trustArchitecture: {
      en: "Data-minimizing AI architecture",
      de: "Datensparsame KI-Architektur",
    },
    legalImpressum: { en: "Legal", de: "Impressum" },
    legalPrivacy: { en: "Privacy", de: "Datenschutz" },
    legalTerms: { en: "Terms", de: "AGB" },
    legalCookies: { en: "Cookies", de: "Cookies" },
    legalWithdrawal: { en: "Right of Withdrawal", de: "Widerruf" },
    trademarkDisclaimer: {
      en: "Meta is a trademark of Meta Platforms, Inc. This product is not endorsed by Meta.",
      de: "Meta ist eine Marke der Meta Platforms, Inc. Dieses Produkt wird nicht von Meta unterstützt.",
    },
  },

  hero: {
    builtNote: { en: "Built by media buyers who run their own client accounts on it every day.", de: "Gebaut von Media Buyern, die damit jeden Tag eigene Kundenkonten fahren." },
    badge: { en: "New: Zovany as your own code", de: "Neu: Zovany als eigener Code" },
    headlineLine1: { en: "Everything for profitable ads.", de: "Alles für profitable Ads." },
    headlineLine2Prefix: { en: "In the browser or as ", de: "Im Browser oder als " },
    headlineLine2Accent: { en: "your\u00a0own\u00a0code.", de: "dein\u00a0eigener\u00a0Code." },
    subheadlinePart1: { en: "Zovany calculates every ad down to profit, after product cost, shipping, fees and returns, and shows which creative carries and what to shoot next.", de: "Zovany rechnet jede Anzeige bis zum Gewinn, nach Einkauf, Versand, Gebühren und Retouren, und zeigt, welches Creative trägt und was du als Nächstes drehst." },
    subheadlinePart2: { en: "Use it ready-made, or change it with Claude like your own software. Hosting, Meta and updates stay with us.", de: "Nutze es fertig, oder bau es mit Claude um wie deine eigene Software. Hosting, Meta und Updates bleiben bei uns." },
    ctaPrimary: { en: "Get started", de: "Jetzt starten" },
    ctaSecondary: { en: "How it works", de: "So funktioniert es" },
    pricingMain: { en: "One monthly price per brand. Hosting, connections and updates included.", de: "Ein Monatspreis je Brand. Hosting, Anbindung und Updates inklusive." },
    pricingNote: { en: "Your first daily report is ready the morning after you connect.", de: "Am Morgen nach dem Verbinden liegt dein erster Tagesreport da." },
    trackingNote: { en: "Works with your tracking: Venon, Shopify or Meta directly.", de: "Arbeitet mit deinem Tracking: Venon, Shopify oder direkt Meta." },
    trustPrivacy: { en: "Built privacy-first: DPAs, EU infrastructure and data-minimizing AI", de: "Datenschutzfreundlich aufgebaut: AVVs, EU-Infrastruktur und datensparsame KI" },
    metaBadgeTitle: { en: "Zovany is reviewed by Meta and uses the official Meta Marketing API. Our business is Meta Business verified.", de: "Zovany ist von Meta geprüft und nutzt die offizielle Meta Marketing API. Unser Business ist Meta Business verifiziert." },
    metaBadgeLabel: { en: "Official Meta API integration", de: "Offizielle Meta-API-Integration" },
    metaBadgeVerified: { en: "Business verified", de: "Business verifiziert" },
  },

  vorschau: {
    tabsLabel: { en: "Views of the software", de: "Ansichten der Software" },
    tabTagesreport: { en: "Daily report", de: "Tagesreport" },
    tabAngles: { en: "Angle balance", de: "Angle-Bilanz" },
    tabHistorie: { en: "History", de: "Historie" },
    tabBoard: { en: "Campaign board", de: "Kampagnen-Board" },
    tabMatrix: { en: "Creative matrix", de: "Creative-Matrix" },
    tabSeiten: { en: "Page analysis", de: "Seiten-Analyse" },
    frageTagesreport: { en: "Did the brand earn money with Meta yesterday, and which campaign carries it?", de: "Hat die Brand gestern mit Meta Geld verdient, und welche Kampagne trägt?" },
    frageAngles: { en: "Which angle carries, and which one belongs in the next test?", de: "Welcher Angle trägt, und welcher gehört als Nächstes in den Test?" },
    frageHistorie: { en: "What ran this quarter, and which of it actually sold?", de: "Was lief im Quartal, und was davon hat verkauft?" },
    frageBoard: { en: "What is live, what is planned, and what is waiting for your yes?", de: "Was läuft, was ist geplant, und was wartet auf dein Ja?" },
    frageMatrix: { en: "Where do the winners come from: offer, avatar, angle or format?", de: "Woher kommen die Winner: Angebot, Avatar, Angle oder Format?" },
    frageSeiten: { en: "Where does the landing page lose buyers, per page and per ad?", de: "Wo verliert die Zielseite Käufer, je Seite und je Anzeige?" },
    hinweis: { en: "Sample data of a fictional brand. The interface is the one from the app, the menu on the left is clickable.", de: "Beispieldaten einer erfundenen Brand. Die Oberfläche ist die aus der App, das Menü links lässt sich anklicken." },
  },

  trailer: {
    headline: {
      en: "All of Zovany in one minute.",
      de: "Ganz Zovany in einer Minute.",
    },
    unmute: { en: "Unmute", de: "Ton aktivieren" },
    mute: { en: "Mute", de: "Ton deaktivieren" },
    play: { en: "Play", de: "Abspielen" },
    pause: { en: "Pause", de: "Anhalten" },
  },

  problem: {
    eyebrow: { en: "The problem", de: "Das Problem" },
    headlinePart1: { en: "You pay for three tools.", de: "Du zahlst für drei Tools." },
    headlineAccent: { en: " And still guess which ad makes money.", de: " Und rätst trotzdem, welche Anzeige Geld verdient." },
    painAnalyze: { en: "Open Ads Manager, Shopify, tracking", de: "Ads Manager, Shopify, Tracking öffnen" },
    painResearch: { en: "Reconcile numbers that never match", de: "Zahlen abgleichen, die nie passen" },
    painBrainstorm: { en: "Read creative reports that stop at ROAS", de: "Creative-Reports lesen, die bei ROAS enden" },
    painWrite: { en: "Guess the next angle", de: "Nächsten Angle raten" },
    painDesign: { en: "Paste screenshots into the chat", de: "Screenshots in den Chat kopieren" },
    painTest: { en: "Launch a test without a hypothesis", de: "Test ohne Hypothese starten" },
    painRepeat: { en: "Start over tomorrow", de: "Morgen wieder von vorn" },
    solutionTitle: { en: "Zovany turns that into one app. And counts in profit.", de: "Zovany macht daraus eine App. Und rechnet in Gewinn." },
    solutionBody: { en: "Before you open your laptop, everything is matched: Meta, Shopify, tracking. Every ad stands there with its real contribution margin, after product cost, shipping, fees and returns. You see it at once: which creative carries. Which angle is burned out. Where the landing page loses buyers. What to shoot next. No exports, no screenshots, no guessing.", de: "Bevor du den Laptop aufklappst, ist alles abgeglichen: Meta, Shopify, Tracking. Jede Anzeige steht mit ihrem echten Deckungsbeitrag da, nach Einkauf, Versand, Gebühren und Retouren. Du siehst sofort: Welches Creative trägt. Welcher Angle ist ausgereizt. Wo verliert die Zielseite Käufer. Was drehst du als Nächstes. Keine Exporte, keine Screenshots, kein Raten." },
  },

  differentiator: {
    spalteTool: { en: "Creative analytics tools", de: "Creative-Analytics-Tools" },
    spalteZovany: { en: "Zovany", de: "Zovany" },
    ja: { en: "Yes", de: "Ja" },
    nein: { en: "No", de: "Nein" },
    zeileGewinn: { en: "Profit per ad after all costs", de: "Gewinn je Anzeige nach allen Kosten" },
    zeileReports: { en: "Visual reports and AI tagging of creatives", de: "Bild-Reports und AI-Tagging der Creatives" },
    zeileAngle: { en: "Angles with desire, pain and trigger of the avatar", de: "Angles mit Verlangen, Schmerz und Auslöser des Avatars" },
    zeileSeite: { en: "Landing page in the same funnel: buy block, buy button, purchase", de: "Zielseite im selben Funnel: Kaufblock, Kaufknopf, Kauf" },
    zeileRadar: { en: "Competitor ads as references", de: "Konkurrenz-Anzeigen als Vorbild" },
    zeileKi: { en: "AI", de: "KI" },
    zeileCode: { en: "Change the software itself", de: "Software selbst ändern" },
    codeTool: { en: "Settings only", de: "Nur Einstellungen" },
    codeZovany: { en: "Your own code, hosted by us", de: "Eigener Code, gehostet von uns" },
    kiTool: { en: "Own chat, own data only", de: "Eigener Chat, nur eigene Daten" },
    kiZovany: { en: "Your agent, through the connector", de: "Dein Agent, über den Connector" },
    zeilePreis: { en: "Price", de: "Preis" },
    preisTool: { en: "Monthly subscription", de: "Abo je Monat" },
    preisZovany: { en: "Monthly, hosting and updates included", de: "Monatlich, Hosting und Updates inklusive" },
    eyebrow: { en: "The difference", de: "Der Unterschied" },
    headlineLine1: { en: "Creative analytics shows you the winner.", de: "Creative Analytics zeigt dir den Winner." },
    headlineLine2: { en: "Zovany shows you what it earns.", de: "Zovany zeigt dir, was er verdient." },
    body: { en: "A creative with a ROAS of 3 can still cost you money. Creative reporting tools do not see that, they stop at ROAS. Zovany counts all the way to profit, puts angle, hook and landing page next to every creative and lets your agent work on the same data. That is the difference between a pretty report and a decision.", de: "Ein Creative mit ROAS 3 kann dich trotzdem Geld kosten. Tools für Creative-Reports sehen das nicht, sie enden beim ROAS. Zovany rechnet bis zum Gewinn, legt Angle, Hook und Zielseite neben jedes Creative und lässt deinen Agenten auf dieselben Daten. Das ist der Unterschied zwischen einem schönen Report und einer Entscheidung." },
    capContext: { en: "Profit per creative, not ROAS theater", de: "Gewinn je Creative statt ROAS-Theater" },
    capPerformance: { en: "Patterns across angle, avatar, hook and format", de: "Muster über Angle, Avatar, Hook und Format" },
    capStrategy: { en: "Creative and landing page in one funnel", de: "Creative und Zielseite in einem Funnel" },
    capIterate: { en: "Open to your agent, nothing goes live without your yes", de: "Offen für deinen Agenten, nichts geht live ohne dein Ja" },
  },

  agenten: {
    headlineLine1: { en: "Your agent does not need screenshots.", de: "Dein Agent braucht keine Screenshots." },
    headlineLine2: { en: " It reads along.", de: " Er liest mit." },
    body: { en: "Zovany does not come with its own chat that only knows its own data. It is a connector in Claude: your agent pulls the angle balance, the creative matrix and the page analysis itself, opens single sessions with a link to the recording and writes back what it has classified. You ask in the chat. You see the result in the interface. No export in between.", de: "Zovany kommt nicht mit einem eigenen Chat, der nur seine Daten kennt. Es ist ein Connector in Claude: Dein Agent zieht Angle-Bilanz, Creative-Matrix und Seiten-Analyse selbst, öffnet einzelne Sitzungen mit Link zur Aufnahme und trägt ein, was er zugeordnet hat. Du fragst im Chat. Du siehst das Ergebnis in der Oberfläche. Kein Export dazwischen." },
    punkt1Titel: { en: "One connector, 13 tools", de: "Ein Connector, 13 Werkzeuge" },
    punkt1Text: { en: "Read and fill the matrix, classify angles, read pages, list sessions. Sign-in through your Zovany login, revocable at any time.", de: "Matrix lesen und füllen, Angles zuordnen, Seiten lesen, Sitzungen auflisten. Anmeldung über deinen Zovany-Login, jederzeit widerrufbar." },
    punkt2Titel: { en: "Answers an agent can read", de: "Antworten, die ein Agent lesen kann" },
    punkt2Text: { en: "Markdown or JSON, every number with period and source. Below 30 sessions it says direction only. Empty means not measured, never zero.", de: "Markdown oder JSON, jede Zahl mit Zeitraum und Quelle. Unter 30 Sitzungen steht dabei: nur Richtung. Leer heißt nicht gemessen, nie null." },
    punkt3Titel: { en: "Your entries stay yours", de: "Deine Eingaben bleiben" },
    punkt3Text: { en: "The agent only fills empty cells, and they are marked blue. Whatever you set by hand is never overwritten.", de: "Der Agent füllt nur leere Zellen, und die sind blau markiert. Was du von Hand gesetzt hast, überschreibt er nie." },
    adresseLabel: { en: "Connector address", de: "Adresse des Connectors" },
    kopieren: { en: "Copy", de: "Kopieren" },
    kopiert: { en: "Copied", de: "Kopiert" },
    clients: { en: "Runs in Claude: claude.ai, desktop and Claude Code. A REST API with a key is available as well.", de: "Läuft in Claude: claude.ai, Desktop und Claude Code. Dazu gibt es eine REST-API mit Schlüssel." },
    sitzungTitel: { en: "Agent session · Nordhain", de: "Agenten-Sitzung · Nordhain" },
    sitzungHinweis: { en: "Example run with sample data. Tool names as in the connector.", de: "Beispiel-Ablauf mit Beispieldaten. Werkzeugnamen wie im Connector." },
  },

  intelligence: {
    ctaHint: { en: "Two connections and you are in.", de: "Zwei Verbindungen, und du bist drin." },
    cta: { en: "Get started", de: "Jetzt starten" },
    eyebrow: { en: "What you get", de: "Was du bekommst" },
    headlineLine1: { en: "Six views.", de: "Sechs Ansichten." },
    headlineLine2: { en: " One login. Zero exports.", de: " Ein Login. Null Exporte." },
    body: { en: "No tile dashboards. Tables, trees and creatives with images, as dense as media buyers and creative strategists work.", de: "Keine Kachel-Dashboards. Tabellen, Bäume und Creatives mit Bild, so dicht, wie Media Buyer und Creative Strategists arbeiten." },
    capAnalysisTitle: { en: "Daily report and profitability", de: "Tagesreport und Profitabilität" },
    capAnalysisDesc: { en: "Contribution margin per campaign, ad set and ad, after product cost, shipping, payment fees and returns. Your break-even CPA as the limit.", de: "Deckungsbeitrag je Kampagne, Anzeigengruppe und Anzeige, nach Einkauf, Versand, Zahlungsgebühren und Retouren. Dein Break-even-CPA als Grenze." },
    capTrendTitle: { en: "Angle balance", de: "Angle-Bilanz" },
    capTrendDesc: { en: "All ads of an angle added up, with a verdict: winner, close, loser, too early. Plus desire, pain and trigger of the avatar, so the next brief writes itself.", de: "Alle Anzeigen eines Angles zusammengezählt, mit Urteil: Gewinner, knapp, Verlierer, zu früh. Dazu Verlangen, Schmerz und Auslöser des Avatars, damit der nächste Brief sich fast von selbst schreibt." },
    capStrategyTitle: { en: "Creative matrix", de: "Creative-Matrix" },
    capStrategyDesc: { en: "Zovany tags every creative itself: offer, avatar, awareness stage, emotion, format. One row per creative, one column per decision. You see where the winners come from.", de: "Zovany taggt jedes Creative selbst: Angebot, Avatar, Bewusstseinsstufe, Emotion, Format. Eine Zeile je Creative, eine Spalte je Entscheidung. Du siehst, woher die Winner kommen." },
    capCreativeTitle: { en: "Campaign board", de: "Kampagnen-Board" },
    capCreativeDesc: { en: "Your account as a whiteboard: live, planned, up for approval. Rate hooks, park ideas, keep competitor ads as references, approve creatives.", de: "Dein Konto als Whiteboard: live, geplant, zur Freigabe. Hooks bewerten, Ideen ablegen, Anzeigen der Konkurrenz als Vorbild merken, Creatives freigeben." },
    capLaunchTitle: { en: "Page analysis", de: "Seiten-Analyse" },
    capLaunchDesc: { en: "How far visitors get per landing page and per ad: buy block seen, buy button clicked, purchase. With finding and hypothesis. Creative analytics ends at the click, Zovany does not.", de: "Wie weit Besucher je Zielseite und je Anzeige kommen: Kaufblock gesehen, Kaufknopf geklickt, Kauf. Mit Befund und Hypothese. Creative Analytics endet beim Klick, Zovany nicht." },
    capIterationTitle: { en: "History", de: "Historie" },
    capIterationDesc: { en: "Every quarter from the ad account as a gallery: what ran, what sold, with hook rate, hold rate and the whole funnel per ad.", de: "Jedes Quartal aus dem Werbekonto als Galerie: was lief, was verkauft hat, mit Hook-Rate, Hold-Rate und dem ganzen Funnel je Anzeige." },
    pillVideo: { en: "Coming soon: creative reports with image, hook rate and profit, to share with your team", de: "Bald: Creative-Reports mit Bild, Hook-Rate und Gewinn, zum Teilen mit dem Team" },
    pillStandup: { en: "Coming soon: Google Ads, Amazon and Klaviyo in the same profit view", de: "Bald: Google Ads, Amazon und Klaviyo im selben Gewinnbild" },
    pillInsights: { en: "Coming soon: autopilot with your own rules", de: "Bald: Autopilot mit deinen Regeln" },
  },

  memory: {
    eyebrow: { en: "Memory per brand", de: "Gedächtnis je Brand" },
    headlineLine1: { en: "Every brand gets", de: "Jede Brand bekommt" },
    headlineLine2: { en: " its own memory.", de: " ihr eigenes Gedächtnis." },
    body: { en: "When your media buyer leaves, their learnings leave too. With Zovany they stay: every ad, every angle, every tag, every rating, with evidence. You switch the brand at the top and everything applies to that brand only. Your agent reads the same memory and does not start from zero.", de: "Wenn dein Media Buyer geht, gehen seine Learnings mit. Bei Zovany bleiben sie: jede Anzeige, jeder Angle, jeder Tag, jede Bewertung, mit Beleg. Du schaltest oben die Brand um, und alles gilt nur für diese Brand. Dein Agent liest dasselbe Gedächtnis und fängt nicht bei null an." },
    layerCampaignHistory: { en: "Profit by ad", de: "Gewinn je Anzeige" },
    layerCreativePerformance: { en: "Angle catalog", de: "Angle-Katalog" },
    layerBrandContext: { en: "Creative matrix", de: "Creative-Matrix" },
    layerWinningPatterns: { en: "Landing pages", de: "Zielseiten" },
    layerAngleLearnings: { en: "Hook ratings", de: "Hook-Bewertungen" },
    sampleClientName: { en: "Sample brand", de: "Beispiel-Brand" },
    campaignsLabel: { en: "ads", de: "Anzeigen" },
    propIsolated: { en: "Learnings no longer get lost", de: "Learnings gehen nicht mehr verloren" },
    propHistory: { en: "No angle gets burned twice", de: "Kein Angle wird zweimal verbrannt" },
    propCompound: { en: "Human and agent on the same state", de: "Mensch und Agent auf demselben Stand" },
    twoLayersTitle: { en: "Onboarding without a questionnaire:", de: "Onboarding ohne Fragebogen:" },
    twoLayersBody: { en: "Connect your ad account and Shopify. Zovany reads ads, products and orders itself. No kick-off call, no briefing document.", de: "Werbeaccount und Shopify verbinden. Anzeigen, Produkte und Bestellungen liest Zovany selbst. Kein Kick-off-Call, kein Briefing-Dokument." },
  },

  cycle: {
    eyebrow: { en: "System", de: "System" },
    headlinePart1: { en: "One loop", de: "Ein Kreislauf," },
    headlineAccent: { en: " that both work in.", de: " in dem beide mitarbeiten." },
    body: { en: "You and your agent work on the same data. What one of you enters, the other one sees.", de: "Du und dein Agent arbeiten auf denselben Daten. Was einer einträgt, sieht der andere." },
    stepAnalysisTitle: { en: "Connect", de: "Verbinden" },
    stepAnalysisDesc: { en: "Ad account and Shopify", de: "Werbeaccount und Shopify" },
    stepResearchTitle: { en: "Calculate", de: "Rechnen" },
    stepResearchDesc: { en: "Contribution margin per ad, every night", de: "Deckungsbeitrag je Anzeige, jede Nacht" },
    stepStrategyTitle: { en: "Read", de: "Lesen" },
    stepStrategyDesc: { en: "You in the interface, the agent through the connector", de: "Du in der Oberfläche, der Agent über den Connector" },
    stepCreativesTitle: { en: "Classify", de: "Zuordnen" },
    stepCreativesDesc: { en: "Angles, avatars, matrix", de: "Angles, Avatare, Matrix" },
    stepLaunchTitle: { en: "Decide", de: "Entscheiden" },
    stepLaunchDesc: { en: "Stop, scale, test. You approve", de: "Stoppen, skalieren, testen. Du gibst frei" },
    stepFeedbackTitle: { en: "Learn", de: "Lernen" },
    stepFeedbackDesc: { en: "The verdict stays with the brand", de: "Das Urteil bleibt bei der Brand" },
    loopBack: { en: "Every decision flows back → the next evaluation gets sharper", de: "Jede Entscheidung fließt zurück → die nächste Auswertung wird genauer" },
  },

  whitelabel: {
    eyebrow: { en: "White-Label", de: "White-Label" },
    headlineLine1: { en: "Your brand.", de: "Dein Brand." },
    headlineLine2: {
      en: "Your client portal.",
      de: "Dein Kundenportal.",
    },
    body: {
      en: "Every end client gets their own access, fully in your agency’s look and feel.",
      de: "Jeder Kunde erhält einen eigenen Zugang, komplett im Look & Feel deiner Agentur.",
    },
    mockupUrl: {
      en: "portal.your-agency.com",
      de: "portal.deine-agentur.de",
    },
    yourLogoLine1: { en: "Your", de: "Dein" },
    yourLogoLine2: { en: "Logo", de: "Logo" },
    yourPartner: { en: "Your Partner", de: "Dein Partner" },
    navOverview: { en: "Overview", de: "Übersicht" },
    navAnalysis: { en: "Analysis", de: "Analyse" },
    navStrategy: { en: "Strategy", de: "Strategie" },
    navCreatives: { en: "Creatives", de: "Creatives" },
    navReporting: { en: "Reporting", de: "Auswertung" },
    navCalendar: { en: "Calendar", de: "Kalender" },
    clientPortalLabel: { en: "Client Portal", de: "Kundenportal" },
    signOut: { en: "Sign out", de: "Abmelden" },
    welcomeHeadline: {
      en: "Welcome, Your Client",
      de: "Willkommen, Dein Kunde",
    },
    managedBy: {
      en: "managed by Your Agency",
      de: "betreut von Deine Agentur",
    },
    welcomeSubline: {
      en: "See the current status of your project at a glance.",
      de: "Hier sehen Sie den aktuellen Stand Ihres Projekts auf einen Blick.",
    },
    statusOnTrack: {
      en: "Everything is on track, no open tasks",
      de: "Alles läuft nach Plan, keine offenen Aufgaben",
    },
    yourProgress: { en: "Your Progress", de: "Ihr Fortschritt" },
    stepAnalysis: { en: "Analysis", de: "Analyse" },
    stepStrategy: { en: "Strategy", de: "Strategie" },
    stepCreatives: { en: "Creatives", de: "Creatives" },
    stepCampaign: { en: "Campaign", de: "Kampagne" },
    statCreatives: { en: "Creatives", de: "Creatives" },
    statApproved: { en: "Approved", de: "Freigegeben" },
    statPending: { en: "Pending", de: "Wartend" },
    statStrategies: { en: "Strategies", de: "Strategien" },
    yourNextSteps: { en: "Your next steps", de: "Ihre nächsten Schritte" },
    reviewAnalysis: {
      en: "Review analysis results",
      de: "Analyse-Ergebnis prüfen",
    },
    benefitBrandingTitle: {
      en: "Full branding",
      de: "Vollständiges Branding",
    },
    benefitBrandingDesc: {
      en: "Logo, colors and visual identity, all yours.",
      de: "Logo, Farben und visuelle Identität, alles deins.",
    },
    benefitIsolatedTitle: {
      en: "Isolated per client",
      de: "Pro Kunde isoliert",
    },
    benefitIsolatedDesc: {
      en: "Each end client gets their own separate access.",
      de: "Jeder Endkunde hat seinen eigenen, separaten Zugang.",
    },
    benefitNoBrandingTitle: {
      en: "No third-party branding",
      de: "Kein Fremdbranding",
    },
    benefitNoBrandingDesc: {
      en: "Zero Zovany visibility. Your brand, everywhere.",
      de: "Null Zovany-Sichtbarkeit. Deine Marke, überall.",
    },
  },

  finalCta: {
    headlinePart1: { en: "You build the brand.", de: "Du baust die Brand." },
    headlineAccent: { en: " Zovany", de: " Zovany" },
    headlinePart2: { en: " knows what every creative earns.", de: " weiß, was jedes Creative verdient." },
    body: { en: "Connect your ad account and Shopify. Tomorrow morning your first daily report is waiting: profit per ad, tagged creatives, the landing pages behind them. Use it in the browser, give your agent the address, or take the code and build on it.", de: "Werbeaccount und Shopify verbinden. Morgen früh liegt dein erster Tagesreport da: Gewinn je Anzeige, getaggte Creatives, die Zielseiten dahinter. Nutze ihn im Browser, gib deinem Agenten die Adresse, oder hol dir den Code und bau darauf." },
    mvpOffer: { en: "Browser or code. One monthly price. Cancel anytime.", de: "Browser oder Code. Ein Monatspreis. Jederzeit kündbar." },
    cta: { en: "Get started", de: "Jetzt starten" },
    note: { en: "Early adopters get an exclusive discount. Cancel anytime, nothing goes live without your yes.", de: "Early Adopter bekommen einen exklusiven Rabatt. Jederzeit kündbar, nichts geht live ohne dein Ja." },
  },

  faq: {
    headline: { en: "Questions before you start.", de: "Fragen, bevor du startest." },
    f1: { en: "What does Zovany cost?", de: "Was kostet Zovany?" },
    a1: { en: "One monthly price per brand, whether you use the browser or your own code. It covers the core, hosting, the Meta and Shopify connections and every update. Your agent runs on your own Claude account.", de: "Ein Monatspreis je Brand, ob im Browser oder mit eigenem Code. Darin stecken Kern, Hosting, die Meta- und Shopify-Anbindung und jedes Update. Dein Agent läuft über dein eigenes Claude-Konto." },
    f2: { en: "What do I have to connect?", de: "Was muss ich verbinden?" },
    a2: { en: "Your Meta ad account and Shopify. If you use Venon, costs and orders come from there. Everything else Zovany reads itself: products, ads, orders.", de: "Deinen Meta-Werbeaccount und Shopify. Wenn du Venon nutzt, kommen Kosten und Bestellungen von dort. Alles Weitere liest Zovany selbst: Produkte, Anzeigen, Bestellungen." },
    f3: { en: "Where does the profit per ad come from?", de: "Woher kommt der Gewinn je Anzeige?" },
    a3: { en: "From the orders and costs of your shop: product cost, shipping, payment fees, returns, minus Meta spend. Attribution by last paid click within 7 days. Every number shows its source.", de: "Aus den Bestellungen und Kosten deines Shops: Einkauf, Versand, Zahlungsgebühren, Retouren, minus Meta-Spend. Zuordnung über den letzten bezahlten Klick innerhalb von 7 Tagen. Jede Zahl zeigt ihre Quelle." },
    f4: { en: "How does my AI agent work with it?", de: "Wie arbeitet mein AI-Agent damit?" },
    a4: { en: "Through the Claude connector. You connect it with your Zovany login, your agent gets 13 tools and reads the same data you do. It only fills empty cells, your entries stay.", de: "Über den Claude-Connector. Du verbindest ihn mit deinem Zovany-Login, dein Agent bekommt 13 Werkzeuge und liest dieselben Daten wie du. Er füllt nur leere Zellen, deine Eingaben bleiben." },
    f5: { en: "Does anything go live without me?", de: "Geht etwas ohne mich live?" },
    a5: { en: "No. Approved creatives are created paused in your ad account. Nothing runs before you want it to.", de: "Nein. Freigegebene Creatives landen pausiert in deinem Werbeaccount. Nichts läuft, bevor du es willst." },
    f6: { en: "I run several brands.", de: "Ich habe mehrere Brands." },
    a6: { en: "Switch at the top, done. Every brand has its own memory, its own connections and its own numbers.", de: "Oben umschalten, fertig. Jede Brand hat ihr eigenes Gedächtnis, ihre eigenen Verbindungen und ihre eigenen Zahlen." },
    f7: { en: "Where is my data?", de: "Wo liegen meine Daten?" },
    a7: { en: "EU hosting, data processing agreements with the core sub-processors, data-minimizing AI. Meta is connected through the official Marketing API.", de: "EU-Hosting, AVVs mit den Kerndienstleistern, datensparsame KI. Meta ist über die offizielle Marketing API angebunden." },
  },

  newsletter: {
    badge: { en: "Newsletter", de: "Newsletter" },
    headlineLine1: { en: "Profit on Meta,", de: "Gewinn auf Meta," },
    headlineLine2: { en: " in your inbox.", de: " in deinem Postfach." },
    body: { en: "What we learn about creatives, profit and angles on Meta while building Zovany.", de: "Was wir beim Bauen von Zovany über Creatives, Gewinn und Angles auf Meta lernen." },
    valueAi: { en: "Creatives and angles that bring profit", de: "Creatives und Angles, die Gewinn bringen" },
    valueInsights: { en: "Hands-on insights and best practices", de: "Praxisnahe Einblicke und Best Practices" },
  },

  newsletterForm: {
    errorEmpty: {
      en: "Please enter your email address.",
      de: "Bitte gib deine E-Mail-Adresse ein.",
    },
    errorGeneric: {
      en: "Subscription failed",
      de: "Fehler beim Abonnieren",
    },
    successTitle: {
      en: "Thanks for signing up!",
      de: "Danke für deine Anmeldung!",
    },
    successBody: {
      en: "We’ve sent you a confirmation email. Click the link inside to activate your subscription.",
      de: "Wir haben dir eine Bestätigungs-E-Mail gesendet. Bitte klicke auf den Link in der E-Mail, um dein Abo zu aktivieren.",
    },
    successSpam: {
      en: "Didn’t get the email? Please also check your spam folder.",
      de: "Keine E-Mail erhalten? Schau bitte auch in deinem Spam-Ordner nach.",
    },
    label: { en: "Work email", de: "Geschäftliche E-Mail" },
    placeholder: {
      en: "jane.doe@company.com",
      de: "max.mustermann@firma.de",
    },
    sending: { en: "Sending...", de: "Wird gesendet..." },
    submit: { en: "Subscribe", de: "Eintragen" },
    consentPrefix: {
      en: "By signing up you accept our ",
      de: "Durch deine Anmeldung akzeptierst du unsere ",
    },
    consentLink: {
      en: "privacy policy",
      de: "Datenschutzbestimmungen",
    },
    consentSuffix: {
      en: ". Unsubscribe anytime.",
      de: ". Jederzeit abmeldbar.",
    },
  },
} as const;

export function pickLang<T extends Bilingual>(s: T, lang: Lang): string {
  return s[lang];
}
