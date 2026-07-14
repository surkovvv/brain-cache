import { ConceptDetailClient } from "@/components/ConceptDetailClient";

export default async function ConceptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ConceptDetailClient conceptId={id} />;
}
