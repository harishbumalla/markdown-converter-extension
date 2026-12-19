import { describe, expect, it } from "vitest";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as pdfjsLib from "pdfjs-dist/build/pdf.mjs";
import JSZip from "jszip";
import * as XLSX from "@e965/xlsx";
import { convertCsv } from "../src/js/converters/csv.js";
import { convertDocx } from "../src/js/converters/docx.js";
import { convertExcel } from "../src/js/converters/excel.js";
import { htmlToMarkdown } from "../src/js/converters/html.js";
import { convertPdf } from "../src/js/converters/pdf.js";
import { convertPptx } from "../src/js/converters/pptx.js";
import { convertFile } from "../src/js/converters/index.js";
import { ensurePromiseWithResolvers } from "../src/js/utils/promise.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(resolve("node_modules/pdfjs-dist/build/pdf.worker.mjs")).href;

describe("CSV conversion", () => {
  it("parses quoted commas and escapes Markdown table characters", () => {
    const markdown = convertCsv('Name,Note\nAda,"Hello, world"\nGrace,"x|y"');
    expect(markdown).toContain("| Name | Note |");
    expect(markdown).toContain("| Ada | Hello, world |");
    expect(markdown).toContain("x\\|y");
  });

  it("rejects empty CSV files", () => {
    expect(() => convertCsv("")).toThrow("empty");
  });

  it("does not add a blank table row for a final record separator", () => {
    expect(convertCsv("Name,Value\r\nAda,1\r\n")).toBe(convertCsv("Name,Value\r\nAda,1"));
    expect(convertCsv("Name\nAda\n\n")).toContain("|  |");
  });
});

describe("HTML conversion", () => {
  it("preserves headings, links, lists, and tables", () => {
    const markdown = htmlToMarkdown("<h1>Guide</h1><p><a href='https://example.com'>Link</a></p><ul><li>One</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>");
    expect(markdown).toContain("# Guide");
    expect(markdown).toContain("[Link](https://example.com)");
    expect(markdown).toMatch(/-\s+One/);
    expect(markdown).toContain("| A | B |");
  });

  it("rejects content-free HTML", () => {
    expect(() => htmlToMarkdown("<html><body> </body></html>")).toThrow("readable content");
  });
});

describe("Excel conversion", () => {
  it("creates a section and Markdown table for each worksheet", () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Name", "Value"], ["A", 2]]), "Summary");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Item"], ["B"]]), "Details");
    const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
    const markdown = convertExcel(buffer);
    expect(markdown).toContain("## Summary");
    expect(markdown).toContain("| Name | Value |");
    expect(markdown).toContain("## Details");
  });

  it("reads legacy XLS workbooks", () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Name"], ["Ada"]]), "People");
    const buffer = XLSX.write(workbook, { type: "array", bookType: "xls" });
    expect(convertExcel(buffer)).toContain("| Ada |");
  });
});

describe("DOCX conversion", () => {
  it("converts heading, paragraph, and hyperlink from a DOCX package", async () => {
    const zip = new JSZip();
    zip.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
    zip.file("_rels/.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
    zip.file("word/_rels/document.xml.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com" TargetMode="External"/></Relationships>`);
    zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Chapter</w:t></w:r></w:p><w:p><w:hyperlink r:id="rId2"><w:r><w:t>Reference</w:t></w:r></w:hyperlink></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Field</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Value</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>Count</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`);
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const markdown = await convertDocx(buffer);
    expect(markdown).toContain("# Chapter");
    expect(markdown).toContain("[Reference](https://example.com)");
    expect(markdown).toContain("| Field | Value |");
  });
});

describe("PPTX conversion", () => {
  it("follows slide order and converts slide text and tables", async () => {
    const zip = new JSZip();
    zip.file("ppt/presentation.xml", `<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="1" r:id="rId2"/><p:sldId id="2" r:id="rId1"/></p:sldIdLst></p:presentation>`);
    zip.file("ppt/_rels/presentation.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="slide" Target="slides/slide2.xml"/><Relationship Id="rId2" Type="slide" Target="slides/slide1.xml"/></Relationships>`);
    const slide = (title, text) => `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${title}</a:t></a:r></a:p></p:txBody></p:sp><p:sp><p:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp><p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:p><a:r><a:t>Column A</a:t></a:r></a:p></a:tc><a:tc><a:p><a:r><a:t>Column B</a:t></a:r></a:p></a:tc></a:tr><a:tr><a:tc><a:p><a:r><a:t>One</a:t></a:r></a:p></a:tc><a:tc><a:p><a:r><a:t>Two</a:t></a:r></a:p></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame></p:spTree></p:cSld></p:sld>`;
    zip.file("ppt/slides/slide1.xml", slide("First", "Alpha"));
    zip.file("ppt/slides/slide2.xml", slide("Second", "Beta"));
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const markdown = await convertPptx(buffer);
    expect(markdown.indexOf("First")).toBeLessThan(markdown.indexOf("Second"));
    expect(markdown).toContain("## Slide 1: First");
    expect(markdown).toContain("Alpha");
    expect(markdown).toContain("Beta");
    expect(markdown).toContain("| Column A | Column B |");
  });
});

describe("file dispatch", () => {
  it("rejects empty and unsupported files before conversion", async () => {
    const emptyFile = { name: "empty.csv", size: 0 };
    const unsupportedFile = { name: "notes.txt", size: 4, arrayBuffer: async () => new ArrayBuffer(4) };
    await expect(convertFile(emptyFile)).rejects.toThrow("empty");
    await expect(convertFile(unsupportedFile)).rejects.toThrow("Unsupported format");
  });
});

describe("Promise compatibility", () => {
  it("provides withResolvers for runtimes that do not implement it", async () => {
    class LegacyPromise extends Promise {}
    Object.defineProperty(LegacyPromise, "withResolvers", { configurable: true, value: undefined });
    ensurePromiseWithResolvers(LegacyPromise);

    const { promise, resolve, reject } = LegacyPromise.withResolvers();
    resolve("resolved");
    await expect(promise).resolves.toBe("resolved");

    const rejected = LegacyPromise.withResolvers();
    rejected.reject(new Error("rejected"));
    await expect(rejected.promise).rejects.toThrow("rejected");
  });
});

describe("PDF conversion", () => {
  function makePdf(contentStream = "") {
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
      `<< /Length ${new TextEncoder().encode(contentStream).length} >>\nstream\n${contentStream}\nendstream`
    ];
    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    for (let index = 0; index < objects.length; index += 1) {
      offsets.push(new TextEncoder().encode(pdf).length);
      pdf += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
    }
    const xrefOffset = new TextEncoder().encode(pdf).length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    return new TextEncoder().encode(pdf).buffer;
  }

  it("extracts page text in reading order", async () => {
    const pdf = makePdf("BT /F1 18 Tf 20 100 Td (PDF hello) Tj ET");
    const markdown = await convertPdf(pdf);
    expect(markdown).toContain("## Page 1");
    expect(markdown).toContain("PDF hello");
  });

  it("converts PDFs when Promise.withResolvers is unavailable", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(Promise, "withResolvers");
    Object.defineProperty(Promise, "withResolvers", { configurable: true, value: undefined });
    try {
      await expect(convertPdf(makePdf("BT /F1 18 Tf 20 100 Td (PDF hello) Tj ET"))).resolves.toContain("PDF hello");
    } finally {
      if (descriptor) Object.defineProperty(Promise, "withResolvers", descriptor);
      else delete Promise.withResolvers;
    }
  });

  it("clearly identifies a PDF with no extractable text", async () => {
    const markdown = await convertPdf(makePdf());
    expect(markdown).toContain("This PDF contains no extractable text");
  });
});
