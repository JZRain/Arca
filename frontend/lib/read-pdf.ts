import { type PdfPageText, toPdfTextItem } from "@backend/domain/spell-pdf";

/**
 * The text of a PDF, page by page, read in the browser. PDF.js is loaded only
 * when someone actually picks a PDF, so no other page pays for it; and the file
 * itself never leaves the machine — only the spells found in it are sent.
 */
export async function readPdfText(
  file: File,
  onProgress?: (done: number, total: number) => void,
): Promise<PdfPageText[]> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
  const pages: PdfPageText[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const { width, height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    pages.push({
      width,
      height,
      items: content.items.flatMap((it) => {
        const item = toPdfTextItem(it as Parameters<typeof toPdfTextItem>[0]);
        return item ? [item] : [];
      }),
    });
    onProgress?.(p, pdf.numPages);
  }
  return pages;
}
