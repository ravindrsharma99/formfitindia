import { ImagesToPdfTool } from "../../components/tools/ImagesToPdfTool";
import { getToolById } from "../../constants/tools";

const TOOL = getToolById("jpg-to-pdf")!;

export function JpgToPdf() {
  return <ImagesToPdfTool tool={TOOL} dropLabel="Drag & drop JPG images here" />;
}
