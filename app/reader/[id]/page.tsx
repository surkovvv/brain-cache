import { ReaderWorkspace } from "@/components/reader/ReaderWorkspace";

export default async function ReaderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ card?: string }> }) {
  const { id } = await params;
  const { card } = await searchParams;
  return <ReaderWorkspace documentId={id} cardId={card} />;
}
