import { useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";

import { CategoryPage } from "./pages/tools/CategoryPage";
import { ToolsDirectory } from "./pages/tools/ToolsDirectory";
// Image tools
import { CompressImage } from "./pages/image/CompressImage";
import { ResizeImage } from "./pages/image/ResizeImage";
import { ImageToPdf } from "./pages/image/ImageToPdf";
import { PrintSheet } from "./pages/image/PrintSheet";
import { PassportPhoto } from "./pages/image/PassportPhoto";
import { ConvertImage } from "./pages/image/ConvertImage";
import { SignatureResize } from "./pages/image/SignatureResize";
import { CropImage } from "./pages/image/CropImage";
import { RotateImage } from "./pages/image/RotateImage";
import { DpiChanger } from "./pages/image/DpiChanger";
import { WatermarkImage } from "./pages/image/WatermarkImage";
import { EnhanceImage } from "./pages/image/EnhanceImage";

import { PdfEditor } from "./pages/pdf/PdfEditor";
import { MergePdf } from "./pages/pdf/MergePdf";
import { CompressPdf } from "./pages/pdf/CompressPdf";
import { SplitPdf } from "./pages/pdf/SplitPdf";
import { PdfToJpg } from "./pages/pdf/PdfToJpg";
import { JpgToPdf } from "./pages/pdf/JpgToPdf";
import { RotatePdf } from "./pages/pdf/RotatePdf";
import { ReorderPdf } from "./pages/pdf/ReorderPdf";
import { DeletePdfPages } from "./pages/pdf/DeletePdfPages";
import { AddPageNumbers } from "./pages/pdf/AddPageNumbers";
import { WatermarkPdf } from "./pages/pdf/WatermarkPdf";
import { ExtractPdfPages } from "./pages/pdf/ExtractPdfPages";
import { UnlockPdf } from "./pages/pdf/UnlockPdf";
import { ProtectPdf } from "./pages/pdf/ProtectPdf";
import { RedactPdf } from "./pages/pdf/RedactPdf";
import { ExtractTextPdf } from "./pages/pdf/ExtractTextPdf";
import { SignPdf } from "./pages/pdf/SignPdf";
import { PdfMetadata } from "./pages/pdf/PdfMetadata";
import { CropPdf } from "./pages/pdf/CropPdf";
import { AnnotatePdf } from "./pages/pdf/AnnotatePdf";
import { GrayscalePdf } from "./pages/pdf/GrayscalePdf";
import { NupPdf } from "./pages/pdf/NupPdf";
import { FlattenPdf } from "./pages/pdf/FlattenPdf";
import { RemoveAnnotationsPdf } from "./pages/pdf/RemoveAnnotationsPdf";
import { ExtractImagesPdf } from "./pages/pdf/ExtractImagesPdf";
import { PageSizePdf } from "./pages/pdf/PageSizePdf";
import { PdfToWord } from "./pages/pdf/PdfToWord";
import { PdfToExcel } from "./pages/pdf/PdfToExcel";
import { PdfHeaderFooter } from "./pages/pdf/PdfHeaderFooter";
import { PdfBates } from "./pages/pdf/PdfBates";
import { PdfCompare } from "./pages/pdf/PdfCompare";
import { PdfRepair } from "./pages/pdf/PdfRepair";
import { PdfAttachments } from "./pages/pdf/PdfAttachments";
import { PdfBookmarks } from "./pages/pdf/PdfBookmarks";

import { OcrTool } from "./pages/ai/OcrTool";
import { SummarizeTool } from "./pages/ai/SummarizeTool";
import { AskTool } from "./pages/ai/AskTool";
import { CaptionTool } from "./pages/ai/CaptionTool";
import { TranslateTool } from "./pages/ai/TranslateTool";
import { ClassifyTool } from "./pages/ai/ClassifyTool";
import { AuthPage } from "./pages/auth/AuthPage";
import { ForgotPassword } from "./pages/auth/ForgotPassword";
import { ResetPassword } from "./pages/auth/ResetPassword";
import { VerifyEmail } from "./pages/auth/VerifyEmail";
import { EmailDocument } from "./pages/utility/EmailDocument";
import { QrCodeGenerator } from "./pages/utility/QrCodeGenerator";
import { JsonFormatter } from "./pages/utility/JsonFormatter";
import { Base64Tool } from "./pages/utility/Base64Tool";
import { TextCaseConverter } from "./pages/utility/TextCaseConverter";
import { WordCounter } from "./pages/utility/WordCounter";
// Calculator tools
import { IncomeTaxCalculator } from "./pages/calculator/IncomeTax";
import { GstCalculator } from "./pages/calculator/Gst";
import { EmiCalculator } from "./pages/calculator/Emi";
import { SipCalculator } from "./pages/calculator/Sip";
import { FdCalculator } from "./pages/calculator/Fd";
import { InterestCalculator } from "./pages/calculator/Interest";
import { HraCalculator } from "./pages/calculator/Hra";
import { GratuityCalculator } from "./pages/calculator/Gratuity";
import { PpfCalculator } from "./pages/calculator/Ppf";
import { PercentageCalculator } from "./pages/calculator/Percentage";
import { DiscountCalculator } from "./pages/calculator/Discount";
import { AgeCalculator } from "./pages/calculator/Age";
import { BmiCalculator } from "./pages/calculator/Bmi";
// Excel tools
import { SpreadsheetEditor } from "./pages/excel/SpreadsheetEditor";
import { SpreadsheetConverter } from "./pages/excel/SpreadsheetConverter";
import { ExcelToPdf } from "./pages/excel/ExcelToPdf";
import { ExcelToJson } from "./pages/excel/ExcelToJson";
// Word tools
import { DocumentEditor } from "./pages/word/DocumentEditor";
import { DocumentConverter } from "./pages/word/DocumentConverter";
import { WordToPdf } from "./pages/word/WordToPdf";
import { WordToMarkdown } from "./pages/word/WordToMarkdown";
import { History } from "./pages/account/History";
import { Profile } from "./pages/account/Profile";
import { BackgroundJobs } from "./pages/jobs/BackgroundJobs";

import { Home } from "./pages/home/Home";
import { NotFound } from "./pages/NotFound";
import { Layout } from "./components/layout/Layout";
import { ToolRouteExtras } from "./components/tools/ToolRouteExtras";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <Layout>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/tools" element={<ToolsDirectory />} />
        <Route path="/image" element={<CategoryPage category="image" />} />
        <Route path="/pdf" element={<CategoryPage category="pdf" />} />
        <Route path="/excel" element={<CategoryPage category="excel" />} />
        <Route path="/word" element={<CategoryPage category="word" />} />
        <Route path="/ai" element={<CategoryPage category="ai" />} />
        <Route path="/calculator" element={<CategoryPage category="calculator" />} />
        <Route path="/utility" element={<CategoryPage category="utility" />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/history" element={<History />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/jobs" element={<BackgroundJobs />} />

        {/* ----------------------------- Image tools ----------------------------- */}
        <Route path="/image/compress" element={<CompressImage />} />
        <Route path="/image/resize" element={<ResizeImage />} />
        <Route path="/image/to-pdf" element={<ImageToPdf />} />
        <Route path="/image/print-sheet" element={<PrintSheet />} />
        <Route path="/image/passport-photo" element={<PassportPhoto />} />
        <Route path="/image/convert" element={<ConvertImage />} />
        <Route path="/image/signature-resize" element={<SignatureResize />} />
        <Route path="/image/crop" element={<CropImage />} />
        <Route path="/image/rotate" element={<RotateImage />} />
        <Route path="/image/dpi" element={<DpiChanger />} />
        <Route path="/image/watermark" element={<WatermarkImage />} />
        <Route path="/image/enhance" element={<EnhanceImage />} />

        {/* PDF tools */}
        <Route path="/pdf/editor" element={<PdfEditor />} />
        <Route path="/pdf/merge" element={<MergePdf />} />
        <Route path="/pdf/compress" element={<CompressPdf />} />
        <Route path="/pdf/split" element={<SplitPdf />} />
        <Route path="/pdf/to-jpg" element={<PdfToJpg />} />
        <Route path="/pdf/from-jpg" element={<JpgToPdf />} />
        <Route path="/pdf/rotate" element={<RotatePdf />} />
        <Route path="/pdf/reorder" element={<ReorderPdf />} />
        <Route path="/pdf/delete-pages" element={<DeletePdfPages />} />
        <Route path="/pdf/page-numbers" element={<AddPageNumbers />} />
        <Route path="/pdf/watermark" element={<WatermarkPdf />} />
        <Route path="/pdf/extract" element={<ExtractPdfPages />} />
        <Route path="/pdf/unlock" element={<UnlockPdf />} />
        <Route path="/pdf/protect" element={<ProtectPdf />} />
        <Route path="/pdf/redact" element={<RedactPdf />} />
        <Route path="/pdf/extract-text" element={<ExtractTextPdf />} />
        <Route path="/pdf/sign" element={<SignPdf />} />
        <Route path="/pdf/metadata" element={<PdfMetadata />} />
        <Route path="/pdf/crop" element={<CropPdf />} />
        <Route path="/pdf/annotate" element={<AnnotatePdf />} />
        <Route path="/pdf/grayscale" element={<GrayscalePdf />} />
        <Route path="/pdf/n-up" element={<NupPdf />} />
        <Route path="/pdf/flatten" element={<FlattenPdf />} />
        <Route path="/pdf/remove-annotations" element={<RemoveAnnotationsPdf />} />
        <Route path="/pdf/extract-images" element={<ExtractImagesPdf />} />
        <Route path="/pdf/page-size" element={<PageSizePdf />} />
        <Route path="/pdf/to-word" element={<PdfToWord />} />
        <Route path="/pdf/to-excel" element={<PdfToExcel />} />
        <Route path="/pdf/header-footer" element={<PdfHeaderFooter />} />
        <Route path="/pdf/bates" element={<PdfBates />} />
        <Route path="/pdf/compare" element={<PdfCompare />} />
        <Route path="/pdf/repair" element={<PdfRepair />} />
        <Route path="/pdf/attachments" element={<PdfAttachments />} />
        <Route path="/pdf/bookmarks" element={<PdfBookmarks />} />

        {/* AI tools */}
        <Route path="/ai/ocr" element={<OcrTool />} />
        <Route path="/ai/summarize" element={<SummarizeTool />} />
        <Route path="/ai/ask" element={<AskTool />} />
        <Route path="/ai/caption" element={<CaptionTool />} />
        <Route path="/ai/translate" element={<TranslateTool />} />
        <Route path="/ai/classify" element={<ClassifyTool />} />

        {/* Utility tools */}
        <Route path="/utility/email-document" element={<EmailDocument />} />
        <Route path="/utility/qr-code" element={<QrCodeGenerator />} />
        <Route path="/utility/json" element={<JsonFormatter />} />
        <Route path="/utility/base64" element={<Base64Tool />} />
        <Route path="/utility/text-case" element={<TextCaseConverter />} />
        <Route path="/utility/word-count" element={<WordCounter />} />

        {/* Calculator tools */}
        <Route path="/calculator/income-tax" element={<IncomeTaxCalculator />} />
        <Route path="/calculator/gst" element={<GstCalculator />} />
        <Route path="/calculator/emi" element={<EmiCalculator />} />
        <Route path="/calculator/sip" element={<SipCalculator />} />
        <Route path="/calculator/fd" element={<FdCalculator />} />
        <Route path="/calculator/interest" element={<InterestCalculator />} />
        <Route path="/calculator/hra" element={<HraCalculator />} />
        <Route path="/calculator/gratuity" element={<GratuityCalculator />} />
        <Route path="/calculator/ppf" element={<PpfCalculator />} />
        <Route path="/calculator/percentage" element={<PercentageCalculator />} />
        <Route path="/calculator/discount" element={<DiscountCalculator />} />
        <Route path="/calculator/age" element={<AgeCalculator />} />
        <Route path="/calculator/bmi" element={<BmiCalculator />} />

        {/* Excel tools */}
        <Route path="/excel/sheets" element={<SpreadsheetEditor />} />
        <Route path="/excel/convert" element={<SpreadsheetConverter />} />
        <Route path="/excel/to-pdf" element={<ExcelToPdf />} />
        <Route path="/excel/to-json" element={<ExcelToJson />} />

        {/* Word tools */}
        <Route path="/word/document" element={<DocumentEditor />} />
        <Route path="/word/convert" element={<DocumentConverter />} />
        <Route path="/word/to-pdf" element={<WordToPdf />} />
        <Route path="/word/to-markdown" element={<WordToMarkdown />} />

        <Route path="*" element={<NotFound />} />
      </Routes>
      <ToolRouteExtras />
    </Layout>
  );
}
