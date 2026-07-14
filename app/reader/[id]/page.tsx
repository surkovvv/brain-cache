import { ReaderWorkspace } from "@/components/reader/ReaderWorkspace";

export default async function ReaderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReaderWorkspace documentId={id} />;
}
