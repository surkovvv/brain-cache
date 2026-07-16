import type { Metadata } from "next";
import Link from "next/link";
import "react-pdf-highlighter-extended/dist/esm/style/PdfHighlighter.css";
import "react-pdf-highlighter-extended/dist/esm/style/TextHighlight.css";
import "react-pdf-highlighter-extended/dist/esm/style/pdf_viewer.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Margin — personal reader",
  description: "A quiet place to read, annotate, and connect ideas.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header className="app-header">
          <Link href="/" className="brand" aria-label="Margin library">
            <span className="brand-mark">M</span>
            <span>Margin</span>
          </Link>
          <nav aria-label="Primary navigation">
            <Link href="/">Library</Link>
            <Link href="/concepts">Concepts</Link>
            <Link href="/cards">Cards</Link>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
