const converters = new Map([
  [".pdf", async (buffer) => (await import("./pdf.js")).convertPdf(buffer)],
  [".docx", async (buffer) => (await import("./docx.js")).convertDocx(buffer)],
  [".pptx", async (buffer) => (await import("./pptx.js")).convertPptx(buffer)],
  [".xlsx", async (buffer) => (await import("./excel.js")).convertExcel(buffer)],
  [".xls", async (buffer) => (await import("./excel.js")).convertExcel(buffer)],
  [".html", async (buffer) => (await import("./html.js")).htmlToMarkdown(new TextDecoder().decode(buffer))],
  [".htm", async (buffer) => (await import("./html.js")).htmlToMarkdown(new TextDecoder().decode(buffer))],
  [".csv", async (buffer) => (await import("./csv.js")).convertCsv(new TextDecoder().decode(buffer))]
]);

export function getFileExtension(filename) {
  const dot = filename.lastIndexOf(".");
  return dot < 0 ? "" : filename.slice(dot).toLowerCase();
}

export async function convertFile(file) {
  const extension = getFileExtension(file.name);
  const converter = converters.get(extension);
  if (!converter) throw new Error("Unsupported format. Choose PDF, DOCX, PPTX, XLSX, XLS, HTML, or CSV.");
  if (file.size === 0) throw new Error("The selected file is empty.");

  return converter(await file.arrayBuffer());
}

export const supportedExtensions = [...converters.keys()];
