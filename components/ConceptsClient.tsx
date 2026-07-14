"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ConceptRecord } from "@/lib/types";

export function ConceptsClient() {
  const [concepts, setConcepts] = useState<ConceptRecord[]>([]);
  useEffect(() => { fetch("/api/concepts").then((response) => response.json()).then(setConcepts); }, []);
  return (
    <main className="concepts-page">
      <p className="eyebrow">CONNECTED READING</p>
      <h1>Concepts</h1>
      <p className="page-intro">Ideas that recur across your sources gather here.</p>
      {concepts.length ? <div className="concept-index">{concepts.map((concept) => <Link href={`/concepts/${concept.id}`} key={concept.id}><span>{concept.name}</span><b>→</b></Link>)}</div> : <div className="empty-state"><h3>No concepts yet</h3><p>Add a concept to a highlight and it will appear here.</p></div>}
    </main>
  );
}
