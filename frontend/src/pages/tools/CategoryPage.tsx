import { AdSlot } from "../../components/common/AdSlot";
import { ToolCard } from "../../components/common/ToolCard";
import { TOOLS } from "../../constants/tools";
import { useSeo } from "../../hooks/useSeo";
import { breadcrumbList, collectionPage } from "../../seo/structuredData";
import type { ToolCategory } from "../../types/tool";

interface CategoryMeta {
  label: string;
  title: string;
  description: string;
  blurb: string;
}

const CATEGORY_META: Record<ToolCategory, CategoryMeta> = {
  image: {
    label: "Image Tools",
    title: "Image Tools — Free Online Photo Editors",
    description:
      "Free online image tools: compress, resize, convert and turn photos into PDFs.",
    blurb:
      "Edit, optimise and convert your photos — everything runs fast and privately.",
  },
  pdf: {
    label: "PDF Tools",
    title: "PDF Tools — Free Online PDF Editors",
    description:
      "Free online PDF tools: merge, split, compress, rotate and convert PDFs.",
    blurb:
      "Work with PDFs: combine, split, rotate and convert with no sign-up.",
  },
  excel: {
    label: "Excel Tools",
    title: "Excel Tools — Edit & Convert XLSX, XLS and CSV Online",
    description:
      "Open, edit and convert spreadsheets right in your browser: XLSX, XLS and CSV. Edit cells in a live grid, convert to PDF, JSON or CSV, and download — free and private.",
    blurb:
      "Open spreadsheets, edit them live, and export as XLSX, CSV, JSON or PDF — no software needed.",
  },
  word: {
    label: "Word Tools",
    title: "Word Tools — Edit & Convert DOCX Documents Online",
    description:
      "Open, edit and convert Word documents in your browser. Edit DOCX with rich text, then convert to PDF, HTML, Markdown or plain text.",
    blurb:
      "Open Word documents, edit them live, and save as DOCX, PDF, Markdown, HTML or text.",
  },
  ai: {
    label: "AI Tools",
    title: "AI Tools — OCR & Smart Document Utilities",
    description:
      "Free AI-assisted tools: extract text from images and scanned PDFs with OCR, then summarise, translate, caption and classify documents.",
    blurb:
      "Smart tools that read your documents for you. No sign-up required.",
  },
  calculator: {
    label: "Calculators",
    title: "Calculators — Free Income Tax, GST, EMI & More",
    description:
      "Free online calculators for India: income tax, GST, EMI, SIP, FD, HRA, gratuity, PPF, percentage, discount, age and BMI. Instant, accurate and private.",
    blurb:
      "Money, tax and everyday calculators that run instantly in your browser — nothing is sent to a server.",
  },
  utility: {
    label: "Utility Tools",
    title: "Utility Tools — Email, Text & Everyday Helpers",
    description:
      "Helpful extras: email a document, generate QR codes, format JSON, convert Base64, change text case and count words — plus everyday utilities.",
    blurb:
      "Handy helpers that sit alongside the image, PDF, Excel, Word and AI tools.",
  },
};

interface CategoryPageProps {
  category: ToolCategory;
}

export function CategoryPage({ category }: CategoryPageProps) {
  const meta = CATEGORY_META[category];
  const tools = TOOLS.filter((t) => t.category === category);

  useSeo({
    title: meta.title,
    description: meta.description,
    canonicalPath: `/${category}`,
    jsonLd: [
      breadcrumbList([
        { name: "Home", path: "/" },
        { name: meta.label, path: `/${category}` },
      ]),
      collectionPage({
        name: meta.title,
        description: meta.description,
        path: `/${category}`,
        tools,
      }),
    ],
  });

  return (
    <div className="page container">
      <h1>{meta.label}</h1>
      <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
        {meta.blurb}
      </p>

      <AdSlot slot={`category-top-${category}`} />

      <div className="tool-grid">
        {tools.map((tool) => (
          <ToolCard key={tool.id} tool={tool} />
        ))}
      </div>

      <AdSlot variant="rectangle" slot={`category-bottom-${category}`} />
    </div>
  );
}

export function ImageToolsPage() {
  return <CategoryPage category="image" />;
}

export function PdfToolsPage() {
  return <CategoryPage category="pdf" />;
}

export function AiToolsPage() {
  return <CategoryPage category="ai" />;
}

export function ExcelToolsPage() {
  return <CategoryPage category="excel" />;
}

export function WordToolsPage() {
  return <CategoryPage category="word" />;
}

export function UtilityToolsPage() {
  return <CategoryPage category="utility" />;
}
