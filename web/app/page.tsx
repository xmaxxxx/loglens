import LogLens from "@/components/LogLens";
import { REPO_URL } from "@/lib/logs";

export default function Page() {
  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8">
      <header className="flex items-center justify-between py-5">
        <span className="text-lg font-bold tracking-tight">LogLens</span>
        <a href={REPO_URL} className="text-muted underline-offset-4 hover:text-ink hover:underline">
          GitHub
        </a>
      </header>
      {/* Only the public demo on Vercel has a daily limit. */}
      <LogLens dailyLimit={process.env.VERCEL ? 3 : null} />
      <footer className="border-t border-rule py-8 text-sm text-muted">
        AI explanations can be wrong. Check a fix before you run it.
      </footer>
    </div>
  );
}
