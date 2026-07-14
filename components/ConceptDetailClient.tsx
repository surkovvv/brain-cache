"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ConceptDetail } from "@/lib/types";

export function ConceptDetailClient({ conceptId }: { conceptId: string }) {
  const [concept, setConcept] = useState<ConceptDetail | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => { fetch(`/api/concepts/${conceptId}`).then((response) => response.ok ? response.json() : Promise.reject()).then(setConcept).catch(() => setMissing(true)); }, [conceptId]);
  if (missing) return <main className="not-found"><h1>Concept not found</h1><Link href="/concepts">All concepts</Link></main>;
  if (!concept) return <main className="reader-loading"><span className="spinner" /> Gathering contexts…</main>;
  return (
    <main className="concept-detail-page">
      <Link className="back-link" href="/concepts">← All concepts</Link>
      <p className="eyebrow">CONCEPT</p>
      <h1>{concept.name}</h1>
      <p className="page-intro">{concept.documents.reduce((sum, group) => sum + group.highlights.length, 0)} passages across {concept.documents.length} sources</p>
      <div className="concept-sources">
        {concept.documents.map((group) => (
          <section key={group.document.id}>
            <div className="concept-source-heading"><div><span>{group.document.type?.toUpperCase()}</span><h2>{group.document.title}</h2><p>{group.document.author}</p></div><Link href={`/reader/${group.document.id}`}>Open source →</Link></div>
            <div className="context-grid">{group.highlights.map((highlight) => <article key={highlight.id}><blockquote>{highlight.quotedText}</blockquote>{highlight.thesis && <div><b>Thesis</b><p>{highlight.thesis}</p></div>}{highlight.thought && <div><b>My thought</b><p>{highlight.thought}</p></div>}{highlight.application && <div><b>Application</b><p>{highlight.application}</p></div>}</article>)}</div>
          </section>
        ))}
      </div>
    </main>
  );
}
