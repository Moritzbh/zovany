import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Data Deletion Status — Zovany",
  description: "Check the status of your data deletion request.",
};

interface PageProps {
  searchParams: Promise<{ code?: string }>;
}

export default async function DataDeletionPage({ searchParams }: PageProps) {
  const { code } = await searchParams;

  return (
    <article className="prose prose-slate max-w-none">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">
        Data Deletion Request
      </h1>

      {code ? (
        <>
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-6">
            <h2 className="mt-0 text-lg font-semibold text-emerald-800">
              Request Confirmed
            </h2>
            <p className="mb-0 text-sm text-emerald-700">
              Your data deletion request has been processed successfully.
            </p>
            <p className="mt-2 mb-0 text-sm text-emerald-600">
              <strong>Confirmation Code:</strong>{" "}
              <code className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-mono">
                {code}
              </code>
            </p>
          </div>

          <h2>What was deleted</h2>
          <ul>
            <li>Your Meta access tokens and connection credentials</li>
            <li>Cached Meta ad account data and performance metrics</li>
            <li>Cached page and profile information from Meta</li>
          </ul>

          <h2>What was retained</h2>
          <ul>
            <li>Your Zovany account and settings (not linked to Meta)</li>
            <li>Abstracted, anonymized learnings in the Client Brain (no personal data)</li>
            <li>Creatives and content you created within Zovany</li>
          </ul>

          <h2>Questions?</h2>
          <p>
            If you have any questions about your data or want to request a complete
            account deletion, please contact us at{" "}
            <a href="mailto:info@example.invalid" className="text-indigo-600 hover:text-indigo-700">
              info@example.invalid
            </a>.
          </p>
        </>
      ) : (
        <>
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-6">
            <h2 className="mt-0 text-lg font-semibold text-slate-700">
              No Deletion Request Found
            </h2>
            <p className="mb-0 text-sm text-slate-600">
              This page shows the status of data deletion requests initiated through
              Meta (Facebook). If you disconnected your Meta account from Zovany, your
              data has been automatically deleted.
            </p>
          </div>

          <h2>How it works</h2>
          <p>
            When you revoke Zovany&apos;s access to your Meta account (via Facebook
            Settings or the Zovany dashboard), we automatically:
          </p>
          <ol>
            <li>Delete all stored Meta access tokens immediately</li>
            <li>Remove cached Meta ad account data and performance metrics</li>
            <li>Clean up any cached page and profile information</li>
          </ol>

          <h2>Request full account deletion</h2>
          <p>
            To request a complete deletion of all your data from Zovany (including
            your account), please contact us at{" "}
            <a href="mailto:info@example.invalid" className="text-indigo-600 hover:text-indigo-700">
              info@example.invalid
            </a>{" "}
            or use the GDPR request form on our{" "}
            <a href="/datenschutz" className="text-indigo-600 hover:text-indigo-700">
              privacy policy page
            </a>.
          </p>
        </>
      )}
    </article>
  );
}
