import { ImagesToPdfTool } from "../../components/tools/ImagesToPdfTool";
import { getToolById } from "../../constants/tools";

const TOOL = getToolById("image-to-pdf")!;

export function ImageToPdf() {
  return <ImagesToPdfTool tool={TOOL} />;
}
