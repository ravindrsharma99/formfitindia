import type { Tool } from "../types/tool";

/**
 * Central tool registry. Add new tools here and they automatically appear in
 * the homepage, the searchable directory and the search index.
 */
export const TOOLS: Tool[] = [
  // ----------------------- Image tools -----------------------
  {
    id: "compress-image",
    name: "Image Compressor",
    category: "image",
    icon: "🗜️",
    shortDescription: "Reduce image file size and hit a target KB.",
    description:
      "Compress JPG, PNG and WebP images online. Set a target file size in KB or choose a quality level. Perfect for exam forms, job portals and government uploads that specify a maximum image size.",
    path: "/image/compress",
    status: "available",
    keywords: ["compress", "reduce", "size", "kb", "jpeg", "optimize"],
  },
  {
    id: "resize-image",
    name: "Photo Resizer",
    category: "image",
    icon: "📐",
    shortDescription: "Resize photos to exact pixel dimensions.",
    description:
      "Resize any photo to exact width and height in pixels. Keep the aspect ratio or crop to fit. Commonly used for passport photos, forms and social media dimensions.",
    path: "/image/resize",
    status: "available",
    keywords: ["resize", "dimensions", "pixels", "scale", "width", "height"],
  },
  {
    id: "image-to-pdf",
    name: "Image to PDF",
    category: "image",
    icon: "🖼️",
    shortDescription: "Combine images into a single PDF file.",
    description:
      "Convert JPG, PNG and WebP images into a single PDF document. Reorder pages, choose A4, Letter or fit-to-image page size, and set margins.",
    path: "/image/to-pdf",
    status: "available",
    keywords: ["image to pdf", "jpg to pdf", "png to pdf", "convert", "combine"],
  },
  {
    id: "print-sheet",
    name: "Print Sheet Maker",
    category: "image",
    icon: "🖨️",
    shortDescription: "Lay multiple photos on one printable sheet.",
    description:
      "Create a printable sheet with multiple copies of a photo, like passport photo sheets. Choose rows, columns and page size, then download a print-ready PDF.",
    path: "/image/print-sheet",
    status: "available",
    keywords: ["print", "sheet", "passport", "multiple", "layout", "grid"],
  },
  {
    id: "passport-photo",
    name: "Passport Photo Maker",
    category: "image",
    icon: "🪪",
    shortDescription: "Create passport & visa size photos.",
    description:
      "Make passport, visa and stamp size photos with the correct dimensions and print layouts for Indian requirements.",
    path: "/image/passport-photo",
    status: "available",
    keywords: ["passport", "visa", "photo", "stamp size", "id"],
  },
  {
    id: "convert-image",
    name: "Image Converter",
    category: "image",
    icon: "🔄",
    shortDescription: "Convert between JPG, PNG, WebP and more.",
    description:
      "Convert images between JPG, PNG, WebP, BMP and TIFF formats quickly and privately.",
    path: "/image/convert",
    status: "available",
    keywords: ["convert", "format", "png", "jpg", "webp", "tiff"],
  },
  {
    id: "signature-resize",
    name: "Signature Resizer",
    category: "image",
    icon: "✍️",
    shortDescription: "Resize signatures for forms and exams.",
    description:
      "Resize and compress scanned signatures to the exact dimensions and file size required by online forms.",
    path: "/image/signature-resize",
    status: "available",
    keywords: ["signature", "resize", "form", "exam", "upload"],
  },
  {
    id: "crop-image",
    name: "Image Cropper",
    category: "image",
    icon: "✂️",
    shortDescription: "Crop images to a chosen area.",
    description:
      "Crop photos precisely to focus on the subject or meet a required aspect ratio.",
    path: "/image/crop",
    status: "available",
    keywords: ["crop", "trim", "cut", "aspect ratio"],
  },
  {
    id: "rotate-image",
    name: "Rotate & Flip Image",
    category: "image",
    icon: "🔃",
    shortDescription: "Rotate or flip photos instantly.",
    description:
      "Rotate photos by 90°, 180° or 270° and flip them horizontally or vertically, all in your browser.",
    path: "/image/rotate",
    status: "available",
    keywords: ["rotate", "flip", "mirror", "orientation"],
  },
  {
    id: "dpi-changer",
    name: "DPI Changer",
    category: "image",
    icon: "📏",
    shortDescription: "Change image DPI metadata.",
    description:
      "Set the DPI (dots per inch) of an image for printing and submission requirements.",
    path: "/image/dpi",
    status: "available",
    keywords: ["dpi", "ppi", "print", "resolution"],
  },

  // ----------------------- PDF tools -----------------------
  {
    id: "pdf-editor",
    name: "PDF Editor",
    category: "pdf",
    icon: "🖊️",
    shortDescription: "Edit a PDF by hand — rotate, delete, reorder and extract pages.",
    description:
      "Open a PDF in a big live preview and edit it page by page: rotate, delete, reorder and extract pages. Every change stacks onto a working copy that stays in your browser, with undo and redo, and you download the finished file when you are done. Free, no sign-up and your file is never stored.",
    path: "/pdf/editor",
    status: "available",
    keywords: [
      "pdf",
      "editor",
      "edit pdf",
      "rotate",
      "delete pages",
      "reorder",
      "organize",
      "extract",
      "pages",
    ],
  },
  {
    id: "merge-pdf",
    name: "Merge PDF",
    category: "pdf",
    icon: "🧩",
    shortDescription: "Combine multiple PDFs into one.",
    description:
      "Merge two or more PDF files into a single document. Drag to reorder before merging. Files are processed securely and deleted automatically.",
    path: "/pdf/merge",
    status: "available",
    keywords: ["merge", "combine", "join", "concatenate"],
  },
  {
    id: "compress-pdf",
    name: "Compress PDF",
    category: "pdf",
    icon: "🗜️",
    shortDescription: "Shrink PDF size while keeping quality.",
    description:
      "Reduce PDF file size for email and online uploads. Choose the compression level that suits your needs.",
    path: "/pdf/compress",
    status: "available",
    keywords: ["compress", "reduce", "shrink", "optimize", "size"],
  },
  {
    id: "split-pdf",
    name: "Split PDF",
    category: "pdf",
    icon: "✂️",
    shortDescription: "Split a PDF into separate files.",
    description:
      "Split a large PDF into multiple documents by page ranges, or extract every page as a separate PDF.",
    path: "/pdf/split",
    status: "available",
    keywords: ["split", "separate", "break", "divide", "range"],
  },
  {
    id: "pdf-to-jpg",
    name: "PDF to JPG",
    category: "pdf",
    icon: "🖼️",
    shortDescription: "Convert PDF pages to JPG images.",
    description:
      "Turn PDF pages into high quality JPG images. Download every page or a single page.",
    path: "/pdf/to-jpg",
    status: "available",
    keywords: ["pdf to jpg", "image", "convert", "export", "render"],
  },
  {
    id: "jpg-to-pdf",
    name: "JPG to PDF",
    category: "pdf",
    icon: "📄",
    shortDescription: "Convert JPG images into a PDF.",
    description:
      "Convert one or more JPG or PNG images into a single PDF document.",
    path: "/pdf/from-jpg",
    status: "available",
    keywords: ["jpg to pdf", "png to pdf", "images", "convert"],
  },
  {
    id: "rotate-pdf",
    name: "Rotate PDF Pages",
    category: "pdf",
    icon: "🔃",
    shortDescription: "Rotate all or selected PDF pages.",
    description:
      "Rotate PDF pages by 90°, 180° or 270°, either the whole document or selected pages.",
    path: "/pdf/rotate",
    status: "available",
    keywords: ["rotate", "orientation", "landscape", "portrait", "pages"],
  },
  {
    id: "reorder-pdf",
    name: "Reorder PDF Pages",
    category: "pdf",
    icon: "🔢",
    shortDescription: "Rearrange the page order in a PDF.",
    description:
      "Change the order of pages in your PDF by dragging them into place.",
    path: "/pdf/reorder",
    status: "available",
    keywords: ["reorder", "organize", "arrange", "sort", "pages"],
  },
  {
    id: "delete-pdf-pages",
    name: "Delete PDF Pages",
    category: "pdf",
    icon: "🗑️",
    shortDescription: "Remove unwanted pages from a PDF.",
    description:
      "Delete specific pages from a PDF document and download the cleaned-up file.",
    path: "/pdf/delete-pages",
    status: "available",
    keywords: ["delete", "remove", "pages", "clean"],
  },
  {
    id: "page-numbers",
    name: "Add Page Numbers",
    category: "pdf",
    icon: "🔢",
    shortDescription: "Insert page numbers into a PDF.",
    description:
      "Add page numbers to a PDF with a choice of position, format and starting number.",
    path: "/pdf/page-numbers",
    status: "available",
    keywords: ["page numbers", "numbering", "footer", "header"],
  },
  {
    id: "watermark-pdf",
    name: "Add Watermark",
    category: "pdf",
    icon: "💧",
    shortDescription: "Stamp text or image watermarks.",
    description:
      "Add a text or image watermark to your PDF to protect or brand your documents.",
    path: "/pdf/watermark",
    status: "available",
    keywords: ["watermark", "stamp", "brand", "text", "protect"],
  },
  {
    id: "extract-pdf-pages",
    name: "Extract PDF Pages",
    category: "pdf",
    icon: "📑",
    shortDescription: "Pull selected pages into a new PDF.",
    description:
      "Extract chosen pages from a PDF into a new document without changing the original.",
    path: "/pdf/extract",
    status: "available",
    keywords: ["extract", "pages", "select", "copy"],
  },
  {
    id: "unlock-pdf",
    name: "Unlock PDF",
    category: "pdf",
    icon: "🔓",
    shortDescription: "Remove a PDF password you know.",
    description:
      "Remove password protection from a PDF when you know the password, so it opens freely everywhere.",
    path: "/pdf/unlock",
    status: "available",
    keywords: ["unlock", "password", "remove", "decrypt", "unprotect"],
  },
  {
    id: "protect-pdf",
    name: "Protect PDF",
    category: "pdf",
    icon: "🔐",
    shortDescription: "Add a password to a PDF.",
    description:
      "Encrypt a PDF with a password and optional printing, copying and editing permissions.",
    path: "/pdf/protect",
    status: "available",
    keywords: ["protect", "password", "encrypt", "secure", "lock"],
  },
  {
    id: "redact-pdf",
    name: "Redact PDF",
    category: "pdf",
    icon: "🖍️",
    shortDescription: "Black out words or phrases permanently.",
    description:
      "Permanently black out and remove sensitive words or phrases from a PDF.",
    path: "/pdf/redact",
    status: "available",
    keywords: ["redact", "censor", "black out", "hide", "sensitive"],
  },
  {
    id: "extract-text-pdf",
    name: "Extract PDF Text",
    category: "pdf",
    icon: "📝",
    shortDescription: "Copy the text out of a PDF.",
    description:
      "Extract the text layer from a PDF so you can copy, search or reuse it.",
    path: "/pdf/extract-text",
    status: "available",
    keywords: ["text", "extract", "copy", "txt", "content"],
  },
  {
    id: "sign-pdf",
    name: "Sign PDF",
    category: "pdf",
    icon: "✍️",
    shortDescription: "Stamp a signature image onto a PDF.",
    description:
      "Place an image of your signature onto any page of a PDF and download the signed document.",
    path: "/pdf/sign",
    status: "available",
    keywords: ["sign", "signature", "stamp", "esign"],
  },
  {
    id: "watermark-image",
    name: "Watermark Image",
    category: "image",
    icon: "💧",
    shortDescription: "Add a text watermark to photos.",
    description:
      "Protect or brand your photos with a customisable text watermark — choose the position, opacity and size.",
    path: "/image/watermark",
    status: "available",
    keywords: ["watermark", "brand", "protect", "copyright", "stamp"],
  },
  {
    id: "enhance-image",
    name: "Enhance Photo",
    category: "image",
    icon: "✨",
    shortDescription: "Brighten and sharpen dull photos.",
    description:
      "Improve photos with automatic and manual brightness, contrast, colour and sharpness adjustments.",
    path: "/image/enhance",
    status: "available",
    keywords: ["enhance", "improve", "brighten", "sharpen", "contrast", "auto"],
  },
  {
    id: "ocr",
    name: "OCR — Image & PDF to Text",
    category: "ai",
    icon: "🔎",
    shortDescription: "Read text from images and scanned PDFs.",
    description:
      "Extract text from photos and scanned documents. Digital PDFs are read instantly; scanned images use AI when configured.",
    path: "/ai/ocr",
    status: "available",
    keywords: ["ocr", "text", "scan", "recognise", "read", "ai"],
  },
  {
    id: "ai-summarize",
    name: "Summarize Document",
    category: "ai",
    icon: "🧠",
    shortDescription: "Turn long documents into a short summary.",
    description:
      "Summarise a document or pasted text into a few key sentences. Uses AI when configured, with a local fallback that always works.",
    path: "/ai/summarize",
    status: "available",
    keywords: ["summarize", "summary", "tldr", "document", "text", "ai"],
  },
  {
    id: "ai-ask",
    name: "Ask Your Document",
    category: "ai",
    icon: "💬",
    shortDescription: "Ask questions about a PDF or text.",
    description:
      "Ask a question and get an answer drawn from your PDF or pasted text, with the matching passages listed as sources.",
    path: "/ai/ask",
    status: "available",
    keywords: ["ask", "question", "answer", "qa", "document", "rag", "ai"],
  },
  {
    id: "ai-caption",
    name: "Image Caption & Tags",
    category: "ai",
    icon: "🏷️",
    shortDescription: "Generate a caption and tags for an image.",
    description:
      "Create a short caption and a set of descriptive tags for any image. Uses AI vision when configured, with local heuristics as a fallback.",
    path: "/ai/caption",
    status: "available",
    keywords: ["caption", "tags", "image", "describe", "alt text", "ai"],
  },
  {
    id: "ai-translate",
    name: "Translate Text",
    category: "ai",
    icon: "🌐",
    shortDescription: "Translate text into another language.",
    description:
      "Translate text between languages such as Hindi, English, Tamil and more. Translation requires an AI provider to be configured.",
    path: "/ai/translate",
    status: "available",
    keywords: ["translate", "language", "hindi", "tamil", "english", "ai"],
  },
  {
    id: "ai-classify",
    name: "Classify Document",
    category: "ai",
    icon: "🗂️",
    shortDescription: "Detect what type of document you have.",
    description:
      "Classify a document as an invoice, receipt, letter, ID and more, with a confidence score and a short explanation.",
    path: "/ai/classify",
    status: "available",
    keywords: ["classify", "category", "document", "invoice", "receipt", "ai"],
  },

  // ----------------------- PDF editing tools -----------------------
  {
    id: "pdf-metadata",
    name: "PDF Metadata",
    category: "pdf",
    icon: "📇",
    shortDescription: "View and edit PDF title, author and more.",
    description:
      "Read and update a PDF's document information such as the title, author, subject, keywords and creator.",
    path: "/pdf/metadata",
    status: "available",
    keywords: ["metadata", "title", "author", "subject", "keywords", "properties"],
  },
  {
    id: "pdf-crop",
    name: "Crop PDF",
    category: "pdf",
    icon: "✂️",
    shortDescription: "Crop PDF pages to a chosen area.",
    description:
      "Trim the margins or crop all or selected PDF pages to an exact rectangle measured in points.",
    path: "/pdf/crop",
    status: "available",
    keywords: ["crop", "trim", "margins", "pages", "rectangle"],
  },
  {
    id: "pdf-annotate",
    name: "Annotate PDF",
    category: "pdf",
    icon: "🖊️",
    shortDescription: "Add text notes onto a PDF page.",
    description:
      "Place a free-text annotation anywhere on a PDF page — choose the page, position, font size and colour.",
    path: "/pdf/annotate",
    status: "available",
    keywords: ["annotate", "note", "comment", "text", "pages"],
  },
  {
    id: "pdf-grayscale",
    name: "Grayscale PDF",
    category: "pdf",
    icon: "🌗",
    shortDescription: "Convert a PDF to black and white.",
    description:
      "Convert every page of a PDF to grayscale, which can reduce colour printing costs and file size.",
    path: "/pdf/grayscale",
    status: "available",
    keywords: ["grayscale", "greyscale", "black and white", "colour", "convert"],
  },
  {
    id: "pdf-nup",
    name: "N-up PDF",
    category: "pdf",
    icon: "🔲",
    shortDescription: "Fit multiple PDF pages on one sheet.",
    description:
      "Arrange several PDF pages onto each sheet in a grid to save paper — choose 2-up, 4-up, 6-up, 9-up or a custom layout.",
    path: "/pdf/n-up",
    status: "available",
    keywords: ["n-up", "nup", "pages per sheet", "grid", "layout", "print"],
  },
  {
    id: "pdf-flatten",
    name: "Flatten PDF",
    category: "pdf",
    icon: "🧱",
    shortDescription: "Flatten annotations and form fields.",
    description:
      "Burn annotations, comments and form fields into the page content so the PDF can no longer be edited.",
    path: "/pdf/flatten",
    status: "available",
    keywords: ["flatten", "annotations", "forms", "lock", "print"],
  },
  {
    id: "pdf-remove-annotations",
    name: "Remove Annotations",
    category: "pdf",
    icon: "🧹",
    shortDescription: "Strip comments from a PDF.",
    description:
      "Remove comments, highlights and other annotations from all or selected pages of a PDF.",
    path: "/pdf/remove-annotations",
    status: "available",
    keywords: ["remove", "annotations", "comments", "highlights", "clean"],
  },
  {
    id: "pdf-extract-images",
    name: "Extract PDF Images",
    category: "pdf",
    icon: "📦",
    shortDescription: "Pull embedded images out of a PDF.",
    description:
      "Extract every embedded image from a PDF and download them together in a ZIP archive.",
    path: "/pdf/extract-images",
    status: "available",
    keywords: ["extract", "images", "photos", "zip", "export"],
  },
  {
    id: "pdf-page-size",
    name: "PDF Page Size",
    category: "pdf",
    icon: "📃",
    shortDescription: "Resize PDF pages to A4, Letter and more.",
    description:
      "Convert PDF pages to a standard paper size such as A4, Letter or Legal, in portrait or landscape.",
    path: "/pdf/page-size",
    status: "available",
    keywords: ["page size", "a4", "letter", "legal", "orientation", "resize"],
  },

  // ----------------------- Utility tools -----------------------
  {
    id: "email-document",
    name: "Email a Document",
    category: "utility",
    icon: "✉️",
    shortDescription: "Send a file to any email address.",
    description:
      "Email a PDF, image or any other document to yourself or someone else. Add a subject and message and we'll deliver it as an attachment.",
    path: "/utility/email-document",
    status: "available",
    keywords: ["email", "send", "attach", "document", "share", "mail"],
  },

  // ----------------------- Excel tools -----------------------
  {
    id: "sheet-editor",
    name: "Spreadsheet Editor",
    category: "excel",
    icon: "📊",
    shortDescription: "Open, edit and save XLSX, XLS and CSV files.",
    description:
      "Open Excel workbooks (XLSX/XLS) and CSV files in your browser, edit cells in a live grid across multiple sheets, then download a fresh XLSX or CSV — no software required.",
    path: "/excel/sheets",
    status: "available",
    keywords: ["excel", "xlsx", "xls", "csv", "spreadsheet", "editor", "edit", "workbook", "sheet", "grid"],
  },
  {
    id: "sheet-convert",
    name: "Spreadsheet Converter",
    category: "excel",
    icon: "🔄",
    shortDescription: "Convert between XLSX, XLS and CSV.",
    description:
      "Convert spreadsheets between Excel (XLSX/XLS) and CSV formats quickly and privately.",
    path: "/excel/convert",
    status: "available",
    keywords: ["convert", "xlsx", "xls", "csv", "excel", "spreadsheet", "format"],
  },
  {
    id: "excel-to-pdf",
    name: "Excel to PDF",
    category: "excel",
    icon: "📄",
    shortDescription: "Turn spreadsheets into clean PDFs.",
    description:
      "Convert XLSX, XLS or CSV spreadsheets into a tidy PDF table — ideal for sharing, printing or attaching to a form.",
    path: "/excel/to-pdf",
    status: "available",
    keywords: ["excel", "xlsx", "xls", "csv", "pdf", "convert", "table", "print"],
  },
  {
    id: "excel-to-json",
    name: "Excel to JSON",
    category: "excel",
    icon: "🧩",
    shortDescription: "Convert spreadsheet rows to JSON.",
    description:
      "Convert XLSX, XLS or CSV data into clean JSON, using the first row as keys — perfect for apps, APIs and data work.",
    path: "/excel/to-json",
    status: "available",
    keywords: ["excel", "xlsx", "xls", "csv", "json", "convert", "data", "api"],
  },

  // ----------------------- Word tools -----------------------
  {
    id: "doc-editor",
    name: "Document Editor",
    category: "word",
    icon: "📝",
    shortDescription: "Open, edit and save Word DOCX files.",
    description:
      "Open a Word document (DOCX) and edit it with rich text formatting — headings, bold, italic, underline, lists — then download it back as DOCX, PDF, Markdown, HTML or plain text.",
    path: "/word/document",
    status: "available",
    keywords: ["word", "docx", "document", "editor", "rich text", "write", "edit", "text"],
  },
  {
    id: "doc-convert",
    name: "Document Converter",
    category: "word",
    icon: "🔁",
    shortDescription: "Convert between DOCX, HTML and text.",
    description:
      "Convert Word documents (DOCX) to HTML or plain text, and turn HTML or text into a Word document.",
    path: "/word/convert",
    status: "available",
    keywords: ["convert", "docx", "word", "html", "text", "document", "format"],
  },
  {
    id: "word-to-pdf",
    name: "Word to PDF",
    category: "word",
    icon: "📄",
    shortDescription: "Turn Word documents into PDFs.",
    description:
      "Convert a Word document (DOCX) into a clean, easy-to-share PDF.",
    path: "/word/to-pdf",
    status: "available",
    keywords: ["word", "docx", "pdf", "convert", "document"],
  },
  {
    id: "word-to-markdown",
    name: "Word to Markdown",
    category: "word",
    icon: "⬇️",
    shortDescription: "Convert DOCX to Markdown.",
    description:
      "Convert a Word document (DOCX) into Markdown — perfect for READMEs, documentation and static sites.",
    path: "/word/to-markdown",
    status: "available",
    keywords: ["word", "docx", "markdown", "md", "convert", "document", "text"],
  },

  // ----------------------- PDF tools (extended) -----------------------
  {
    id: "pdf-to-word",
    name: "PDF to Word",
    category: "pdf",
    icon: "📝",
    shortDescription: "Convert PDF text into an editable Word file.",
    description:
      "Turn the text of a PDF into an editable Word document (DOCX) you can open and change in Word or our Document Editor.",
    path: "/pdf/to-word",
    status: "available",
    keywords: ["pdf", "word", "docx", "convert", "editable", "text"],
  },
  {
    id: "pdf-to-excel",
    name: "PDF to Excel",
    category: "pdf",
    icon: "📊",
    shortDescription: "Extract PDF tables into a spreadsheet.",
    description:
      "Pull tables out of a PDF and turn them into an editable Excel spreadsheet (XLSX).",
    path: "/pdf/to-excel",
    status: "available",
    keywords: ["pdf", "excel", "xlsx", "table", "convert", "extract"],
  },
  {
    id: "pdf-header-footer",
    name: "Header & Footer",
    category: "pdf",
    icon: "🔖",
    shortDescription: "Add headers and footers to a PDF.",
    description:
      "Add custom header and footer text to your PDF, with page numbers and placeholders like {page} and {total}.",
    path: "/pdf/header-footer",
    status: "available",
    keywords: ["pdf", "header", "footer", "page number", "stamp", "text"],
  },
  {
    id: "pdf-bates",
    name: "Bates Numbering",
    category: "pdf",
    icon: "🔢",
    shortDescription: "Stamp sequential Bates numbers.",
    description:
      "Apply Bates numbering (prefix, suffix and a starting number) to every page — used for legal and official documents.",
    path: "/pdf/bates",
    status: "available",
    keywords: ["pdf", "bates", "number", "legal", "stamp", "page"],
  },
  {
    id: "pdf-compare",
    name: "Compare PDFs",
    category: "pdf",
    icon: "🔍",
    shortDescription: "Compare two PDFs and see what changed.",
    description:
      "Compare two PDF files and see which pages were added, removed or changed, with a readable text difference.",
    path: "/pdf/compare",
    status: "available",
    keywords: ["pdf", "compare", "diff", "difference", "check", "changed"],
  },
  {
    id: "pdf-repair",
    name: "Repair PDF",
    category: "pdf",
    icon: "🛠️",
    shortDescription: "Repair and clean up a damaged PDF.",
    description:
      "Rebuild a PDF to fix common problems and reduce its size — great for files that won't open, print or upload.",
    path: "/pdf/repair",
    status: "available",
    keywords: ["pdf", "repair", "fix", "damaged", "corrupt", "clean", "optimize"],
  },
  {
    id: "pdf-attachments",
    name: "PDF Attachments",
    category: "pdf",
    icon: "📎",
    shortDescription: "Add or extract files inside a PDF.",
    description:
      "Embed extra files inside a PDF, or list and extract files that were attached to it.",
    path: "/pdf/attachments",
    status: "available",
    keywords: ["pdf", "attachment", "embed", "extract", "file", "portfolio"],
  },
  {
    id: "pdf-bookmarks",
    name: "Edit PDF Bookmarks",
    category: "pdf",
    icon: "🔖",
    shortDescription: "Add or edit a PDF's bookmarks.",
    description:
      "Add, edit and organise the bookmark outline of a PDF so readers can jump between sections.",
    path: "/pdf/bookmarks",
    status: "available",
    keywords: ["pdf", "bookmark", "outline", "toc", "navigation"],
  },

  // ----------------------- Utility tools (text & data) -----------------------
  {
    id: "qr-code",
    name: "QR Code Generator",
    category: "utility",
    icon: "🔳",
    shortDescription: "Create a QR code from any text or link.",
    description:
      "Generate a QR code image from a link, text, phone number or Wi-Fi details. Download it as a PNG.",
    path: "/utility/qr-code",
    status: "available",
    keywords: ["qr", "code", "generator", "link", "url", "barcode"],
  },
  {
    id: "json-formatter",
    name: "JSON Formatter",
    category: "utility",
    icon: "🧾",
    shortDescription: "Format, validate and minify JSON.",
    description:
      "Paste JSON to pretty-print, minify or validate it instantly — everything runs in your browser.",
    path: "/utility/json",
    status: "available",
    keywords: ["json", "format", "beautify", "minify", "validate", "pretty"],
  },
  {
    id: "base64",
    name: "Base64 Encoder",
    category: "utility",
    icon: "🔐",
    shortDescription: "Encode or decode Base64 text.",
    description:
      "Encode plain text to Base64 or decode Base64 back to text, right in your browser.",
    path: "/utility/base64",
    status: "available",
    keywords: ["base64", "encode", "decode", "text", "convert"],
  },
  {
    id: "text-case",
    name: "Text Case Converter",
    category: "utility",
    icon: "🔤",
    shortDescription: "Change text case instantly.",
    description:
      "Convert text to UPPERCASE, lowercase, Title Case, Sentence case or camelCase in one click.",
    path: "/utility/text-case",
    status: "available",
    keywords: ["text", "case", "uppercase", "lowercase", "title", "camel", "convert"],
  },
  {
    id: "word-counter",
    name: "Word Counter",
    category: "utility",
    icon: "🔢",
    shortDescription: "Count words, characters and reading time.",
    description:
      "Count words, characters, sentences and paragraphs, and estimate reading time as you type.",
    path: "/utility/word-count",
    status: "available",
    keywords: ["word", "count", "character", "counter", "reading time", "text"],
  },

  // ----------------------- Calculators -----------------------
  {
    id: "income-tax",
    name: "Income Tax Calculator",
    category: "calculator",
    icon: "🧾",
    shortDescription: "Estimate your income tax for the new or old regime.",
    description:
      "Free income tax calculator for India. Compare the new and old tax regimes for FY 2025-26, apply the standard deduction and your deductions, and see the Section 87A rebate, surcharge, cess and your effective tax rate.",
    path: "/calculator/income-tax",
    status: "available",
    keywords: [
      "income tax",
      "tax calculator",
      "new regime",
      "old regime",
      "87a",
      "cess",
      "surcharge",
      "salary tax",
    ],
  },
  {
    id: "gst",
    name: "GST Calculator",
    category: "calculator",
    icon: "🧮",
    shortDescription: "Add or remove GST at any rate instantly.",
    description:
      "Free GST calculator. Add GST to a base amount or extract GST from an inclusive price at 0.25, 3, 5, 12, 18 or 28 percent, and split it into CGST and SGST.",
    path: "/calculator/gst",
    status: "available",
    keywords: ["gst", "tax", "cgst", "sgst", "igst", "inclusive", "exclusive", "18%"],
  },
  {
    id: "emi",
    name: "EMI Calculator",
    category: "calculator",
    icon: "🏦",
    shortDescription: "Work out loan EMIs, interest and total payable.",
    description:
      "Free EMI calculator for home, car, personal and education loans. Enter the loan amount, interest rate and tenure to see your monthly EMI, total interest and total repayment.",
    path: "/calculator/emi",
    status: "available",
    keywords: ["emi", "loan", "home loan", "car loan", "interest", "repayment", "calculator"],
  },
  {
    id: "sip",
    name: "SIP Calculator",
    category: "calculator",
    icon: "📈",
    shortDescription: "Project the future value of monthly SIP investments.",
    description:
      "Free SIP calculator for mutual funds. Enter your monthly investment, expected annual return and duration to project the maturity value, amount invested and estimated returns.",
    path: "/calculator/sip",
    status: "available",
    keywords: ["sip", "mutual fund", "investment", "returns", "compounding", "wealth", "calculator"],
  },
  {
    id: "fd",
    name: "FD Calculator",
    category: "calculator",
    icon: "💰",
    shortDescription: "Calculate fixed deposit maturity and interest.",
    description:
      "Free fixed deposit calculator. Enter your deposit, interest rate, term and compounding frequency to see the maturity amount and total interest earned.",
    path: "/calculator/fd",
    status: "available",
    keywords: ["fd", "fixed deposit", "interest", "maturity", "bank", "compounding", "calculator"],
  },
  {
    id: "interest",
    name: "Interest Calculator",
    category: "calculator",
    icon: "💹",
    shortDescription: "Compare simple and compound interest.",
    description:
      "Free simple and compound interest calculator. Enter a principal, annual rate and time period to see the interest and total amount under both methods.",
    path: "/calculator/interest",
    status: "available",
    keywords: ["interest", "simple interest", "compound interest", "principal", "rate", "calculator"],
  },
  {
    id: "hra",
    name: "HRA Calculator",
    category: "calculator",
    icon: "🏠",
    shortDescription: "Find your HRA exemption for the old tax regime.",
    description:
      "Free HRA exemption calculator. Enter your basic pay, DA, HRA and rent to compute the least of the three conditions and see your exempt and taxable HRA.",
    path: "/calculator/hra",
    status: "available",
    keywords: ["hra", "house rent allowance", "exemption", "rent", "tax", "old regime", "calculator"],
  },
  {
    id: "gratuity",
    name: "Gratuity Calculator",
    category: "calculator",
    icon: "🎁",
    shortDescription: "Estimate the gratuity payable on leaving a job.",
    description:
      "Free gratuity calculator. Enter your last drawn salary and years of service to estimate your gratuity under the Payment of Gratuity Act, including the ₹20 lakh cap.",
    path: "/calculator/gratuity",
    status: "available",
    keywords: ["gratuity", "retirement", "salary", "service", "20 lakh", "calculator"],
  },
  {
    id: "ppf",
    name: "PPF Calculator",
    category: "calculator",
    icon: "🪙",
    shortDescription: "Project your Public Provident Fund maturity value.",
    description:
      "Free PPF calculator. Enter your yearly contribution, tenure and interest rate to project the maturity value, total invested and interest earned on your Public Provident Fund.",
    path: "/calculator/ppf",
    status: "available",
    keywords: ["ppf", "public provident fund", "investment", "maturity", "tax free", "calculator"],
  },
  {
    id: "percentage",
    name: "Percentage Calculator",
    category: "calculator",
    icon: "📊",
    shortDescription: "Find percentages, proportions and percentage change.",
    description:
      "Free percentage calculator. Work out what X% of a number is, what percentage one number is of another, or the percentage increase or decrease between two values.",
    path: "/calculator/percentage",
    status: "available",
    keywords: ["percentage", "percent", "increase", "decrease", "change", "proportion", "calculator"],
  },
  {
    id: "discount",
    name: "Discount Calculator",
    category: "calculator",
    icon: "🏷️",
    shortDescription: "See the final price and your savings after a discount.",
    description:
      "Free discount calculator. Enter a marked price and discount percentage, optionally add tax, and see exactly what you pay and how much you save.",
    path: "/calculator/discount",
    status: "available",
    keywords: ["discount", "sale", "price", "savings", "offer", "gst", "calculator"],
  },
  {
    id: "age",
    name: "Age Calculator",
    category: "calculator",
    icon: "🎂",
    shortDescription: "Calculate exact age in years, months and days.",
    description:
      "Free age calculator. Enter a date of birth and a reference date to see the exact age in years, months and days, plus total months, weeks and days.",
    path: "/calculator/age",
    status: "available",
    keywords: ["age", "date of birth", "dob", "birthday", "years", "calculator"],
  },
  {
    id: "bmi",
    name: "BMI Calculator",
    category: "calculator",
    icon: "⚖️",
    shortDescription: "Check your body mass index and healthy weight range.",
    description:
      "Free BMI calculator. Enter your weight and height in centimetres or feet and inches to find your body mass index, weight category and healthy weight range.",
    path: "/calculator/bmi",
    status: "available",
    keywords: ["bmi", "body mass index", "weight", "height", "health", "fitness", "calculator"],
  },
];

export const IMAGE_TOOLS = TOOLS.filter((t) => t.category === "image");
export const PDF_TOOLS = TOOLS.filter((t) => t.category === "pdf");
export const EXCEL_TOOLS = TOOLS.filter((t) => t.category === "excel");
export const WORD_TOOLS = TOOLS.filter((t) => t.category === "word");
export const AI_TOOLS = TOOLS.filter((t) => t.category === "ai");
export const CALCULATOR_TOOLS = TOOLS.filter((t) => t.category === "calculator");
export const UTILITY_TOOLS = TOOLS.filter((t) => t.category === "utility");

export function getToolById(id: string): Tool | undefined {
  return TOOLS.find((t) => t.id === id);
}

/** Look up a tool by its route path (used to derive a tool id from an API path). */
export function getToolByPath(path: string): Tool | undefined {
  return TOOLS.find((t) => t.path === path);
}

export const MAX_UPLOAD_MB = 25;
export const MAX_FILES = 20;
export const ACCEPTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/bmp",
  "image/tiff",
];
export const ACCEPTED_PDF_TYPES = ["application/pdf"];
