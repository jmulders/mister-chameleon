/**
 * The customer manual (docs/handleiding.md), whole, inside the tenant
 * workspace so a tenant admin can read it too (the platform docs are
 * superadmin only). The "?" panel links here as /help#<section>.
 */
import { readManual } from "@/lib/help/read-manual";
import { HelpMarkdown } from "@/components/admin/help/HelpMarkdown";

export const metadata = { title: "Handleiding" };

export default async function TenantHelpPage({ params }: { params: Promise<{ tenantId: string }> }) {
  await params;
  const manual = readManual();

  if (!manual) {
    return (
      <div className="p-4 sm:p-8">
        <h1 className="text-xl font-semibold text-neutral-900">Handleiding</h1>
        <p className="mt-2 text-sm text-neutral-500">De handleiding kon niet worden geladen. Probeer het zo nog eens.</p>
      </div>
    );
  }

  const toc = manual.parsed.sections.filter((s) => s.level === 2 || s.level === 3);

  return (
    <div className="p-4 sm:p-8">
      <div className="grid gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Inhoud van de handleiding" className="hidden lg:block">
          <div className="sticky top-16 max-h-[calc(100vh-5rem)] overflow-y-auto pr-2">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Inhoud</p>
            <ul className="space-y-0.5 text-sm">
              {toc.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className={s.level === 2
                      ? "mt-2 block font-medium text-neutral-800 hover:text-brand-700"
                      : "block pl-3 text-neutral-500 hover:text-brand-700"}
                  >
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>
        <article className="min-w-0 max-w-3xl">
          <HelpMarkdown content={manual.raw} />
        </article>
      </div>
    </div>
  );
}
