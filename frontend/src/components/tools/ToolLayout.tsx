import type { ReactNode } from "react";

import { AdSlot } from "../common/AdSlot";
import { Breadcrumbs } from "../common/Breadcrumbs";
import { CATEGORY_META } from "../../constants/categories";
import { useSeo } from "../../hooks/useSeo";
import type { Tool } from "../../types/tool";

interface ToolLayoutProps {
  tool: Tool;
  children: ReactNode;
  /** Extra content shown below the standard info cards. */
  extra?: ReactNode;
  /** Two "good to know" style cards. */
  info?: { title: string; items: string[] }[];
}

const DEFAULT_INFO = [
  {
    title: "How it works",
    items: [
      "Add your file using drag-and-drop or browse.",
      "Adjust the settings.",
      "Process and download the result.",
    ],
  },
  {
    title: "Privacy",
    items: [
      "No sign-up required.",
      "Your file is never stored.",
      "Everything is deleted automatically after processing.",
    ],
  },
];

export function ToolLayout({ tool, children, extra, info = DEFAULT_INFO }: ToolLayoutProps) {
  const categoryLabel = CATEGORY_META[tool.category].label;
  const categoryPath = CATEGORY_META[tool.category].path;

  useSeo({
    title: `${tool.name} Online — Free & Private`,
    description: tool.description,
    canonicalPath: tool.path,
    keywords: tool.keywords,
  });

  return (
    <div className="page container">
      <Breadcrumbs items={[{ label: categoryLabel, to: categoryPath }, { label: tool.name }]} />
      <h1>
        <span aria-hidden="true" style={{ marginRight: 8 }}>
          {tool.icon}
        </span>
        {tool.name}
      </h1>
      <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
        {tool.description}
      </p>

      <AdSlot slot={`tool-top-${tool.id}`} />

      <section className="tool-panel" aria-label={`${tool.name} workspace`}>
        {children}
      </section>

      <AdSlot variant="rectangle" slot={`tool-bottom-${tool.id}`} />

      <div className="info-grid">
        {info.map((card) => (
          <section className="info-card" key={card.title}>
            <h3>{card.title}</h3>
            <ul className="steps">
              {card.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {extra}
    </div>
  );
}

export { DEFAULT_INFO };
