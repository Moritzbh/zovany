# How an ad becomes a contribution figure

The standalone demo uses demo/model.js to validate one row per ad and date and convert money into integer cents. demo/core.js is the JavaScript extraction of baumAusReports and its helpers from src/services/profitabilitaet-service.ts and src/types/tagesreport.ts. demo/app.js renders the result. The sample has varying days and a refund.

In the server application scripts/local-demo.ts generates two synthetic orders per day, each with a cost breakdown. It calls zaehleTag in src/services/tagesreport-zaehlung.ts and saveTagesreport in src/services/tagesreport-service.ts. The report dates roll with Berlin time. Each day contributes €10. The browser example varies its daily values and matches the 30-day totals. Neither demo needs real customer data.

The application reads DailyReport through Prisma. Session and brand access are separate checks. Look at src/lib/auth.ts, src/lib/brand-zugriff.ts and the routes in src/app/api/clients/[id]. The local API allowlist is in src/middleware.ts. Credentials, live connectors and external jobs stay out of the default demo. The wider source includes integrations and hosted-product screens that require separate infrastructure. PDF exports require a local Chrome installation and are outside the demo.

When changing calculations, compare daily, ad and campaign totals including refunds, missing costs, rounding and zero spend. Update both implementations and regenerate the standalone file with node scripts/offline.cjs.
