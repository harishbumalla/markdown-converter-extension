import JSZip from "jszip";
import { normalizeMarkdown, parseXml, rowsToMarkdownTable } from "../utils/markdown.js";

const PRESENTATION_NS = "http://schemas.openxmlformats.org/presentationml/2006/main";
const DRAWING_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const RELATIONSHIPS_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
const OFFICE_REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function relationshipTarget(target) {
  const normalizedTarget = target.replace(/\\/g, "/");
  const parts = normalizedTarget.startsWith("/") ? [] : ["ppt"];
  for (const part of normalizedTarget.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== "." && part !== "") parts.push(part);
  }
  return parts.join("/");
}

function getShapeText(shape) {
  const paragraphs = Array.from(shape.getElementsByTagNameNS(DRAWING_NS, "p"));
  return paragraphs.map((paragraph) => {
    const text = Array.from(paragraph.getElementsByTagNameNS(DRAWING_NS, "t"))
      .map((node) => node.textContent ?? "")
      .join("");
    if (!text) return "";
    const properties = paragraph.getElementsByTagNameNS(DRAWING_NS, "pPr")[0];
    const bullet = properties?.getElementsByTagNameNS(DRAWING_NS, "buChar")[0]?.getAttribute("char");
    const autoNumber = properties?.getElementsByTagNameNS(DRAWING_NS, "buAutoNum")[0];
    const noBullet = properties?.getElementsByTagNameNS(DRAWING_NS, "buNone").length;
    const level = Math.min(Number(properties?.getAttribute("lvl") ?? 0), 5);
    if (noBullet) return text;
    if (bullet || autoNumber) return `${"  ".repeat(level)}${autoNumber ? "1." : `${bullet} `}${text}`;
    return text;
  }).filter(Boolean);
}

function getShapeTitle(shape) {
  const placeholders = shape.getElementsByTagNameNS(PRESENTATION_NS, "ph");
  return Array.from(placeholders).some((placeholder) =>
    ["title", "ctrTitle"].includes(placeholder.getAttribute("type"))
  );
}

function getTableRows(frame) {
  const table = frame.getElementsByTagNameNS(DRAWING_NS, "tbl")[0];
  if (!table) return [];
  return Array.from(table.getElementsByTagNameNS(DRAWING_NS, "tr")).map((row) =>
    Array.from(row.getElementsByTagNameNS(DRAWING_NS, "tc")).map((cell) =>
      Array.from(cell.getElementsByTagNameNS(DRAWING_NS, "p"))
        .map((paragraph) => Array.from(paragraph.getElementsByTagNameNS(DRAWING_NS, "t"))
          .map((text) => text.textContent ?? "").join(""))
        .filter(Boolean)
        .join("<br>")
    )
  );
}

async function orderedSlidePaths(zip) {
  const presentationFile = zip.file("ppt/presentation.xml");
  const relationshipsFile = zip.file("ppt/_rels/presentation.xml.rels");
  if (!presentationFile || !relationshipsFile) throw new Error("The PowerPoint file is missing its presentation structure.");

  const [presentationText, relationshipsText] = await Promise.all([
    presentationFile.async("text"),
    relationshipsFile.async("text")
  ]);
  const presentation = parseXml(presentationText, "PowerPoint presentation");
  const relationships = parseXml(relationshipsText, "PowerPoint relationships");
  const relationTargets = new Map(
    Array.from(relationships.getElementsByTagNameNS(RELATIONSHIPS_NS, "Relationship"))
      .map((relation) => [relation.getAttribute("Id"), relation.getAttribute("Target")])
  );
  const ids = Array.from(presentation.getElementsByTagNameNS(PRESENTATION_NS, "sldId"));
  const paths = ids.map((slide) => {
    const relationId = slide.getAttributeNS(OFFICE_REL_NS, "id");
    const target = relationTargets.get(relationId);
    if (!target) throw new Error("The PowerPoint slide order references a missing slide.");
    return relationshipTarget(target);
  });
  if (!paths.length) throw new Error("The PowerPoint presentation has no slides.");
  return paths;
}

export async function convertPptx(arrayBuffer) {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const paths = await orderedSlidePaths(zip);
  const slides = [];

  for (let index = 0; index < paths.length; index += 1) {
    const slideFile = zip.file(paths[index]);
    if (!slideFile) throw new Error(`Slide ${index + 1} is missing from the PowerPoint archive.`);
    const slide = parseXml(await slideFile.async("text"), `PowerPoint slide ${index + 1}`);
    const shapeTree = slide.getElementsByTagNameNS(PRESENTATION_NS, "spTree")[0];
    if (!shapeTree) throw new Error(`Slide ${index + 1} has no readable shape tree.`);

    const shapes = Array.from(shapeTree.children);
    const titleShape = shapes.find((shape) => shape.localName === "sp" && getShapeTitle(shape));
    const title = titleShape ? getShapeText(titleShape).join(" ").trim() : "";
    const blocks = [];
    for (const shape of shapes) {
      if (shape === titleShape) continue;
      if (shape.localName === "sp") {
        const paragraphs = getShapeText(shape);
        if (paragraphs.length) blocks.push(paragraphs.join("\n"));
      } else if (shape.localName === "graphicFrame") {
        const rows = getTableRows(shape);
        if (rows.length) blocks.push(rowsToMarkdownTable(rows));
      }
    }
    const heading = title ? `## Slide ${index + 1}: ${title}` : `## Slide ${index + 1}`;
    slides.push([heading, ...blocks].join("\n\n"));
  }

  return normalizeMarkdown(slides.join("\n\n"));
}
