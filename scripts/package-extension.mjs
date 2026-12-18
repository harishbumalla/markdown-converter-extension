import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";

const root = path.resolve("dist");
const outputDirectory = path.resolve("release");
const outputFile = path.join(outputDirectory, "markdown-converter-extension.zip");
const archive = new JSZip();

async function addThirdPartyNotices() {
  const lock = JSON.parse(await readFile(path.resolve("package-lock.json"), "utf8"));
  const notices = [];
  const licenseFiles = ["LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING", "COPYING.md", "COPYING.txt"];
  for (const [packagePath, metadata] of Object.entries(lock.packages)) {
    if (!packagePath.startsWith("node_modules/")) continue;
    const packageDirectory = path.resolve(packagePath);
    let licenseText = "";
    for (const filename of licenseFiles) {
      try {
        licenseText = await readFile(path.join(packageDirectory, filename), "utf8");
        break;
      } catch {
        // Some packages publish license metadata without a separate license file.
      }
    }
    const name = metadata.name ?? packagePath.slice("node_modules/".length);
    notices.push(`## ${name}@${metadata.version}\n\nLicense: ${metadata.license ?? "See package metadata"}\n\n${licenseText.trim() || "License text was not packaged; refer to the indicated license from the package registry."}`);
  }
  await writeFile(path.join(root, "THIRD-PARTY-NOTICES.txt"), `${notices.join("\n\n---\n\n")}\n`, "utf8");
}

async function addDirectory(directory, prefix = "") {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolutePath = path.join(directory, entry.name);
    const relativePath = path.posix.join(prefix, entry.name);
    if (absolutePath === outputFile) continue;
    if (entry.isDirectory()) await addDirectory(absolutePath, relativePath);
    else archive.file(relativePath, await readFile(absolutePath));
  }
}

await addThirdPartyNotices();
await addDirectory(root);
await mkdir(outputDirectory, { recursive: true });
await writeFile(outputFile, await archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
console.log(`Created ${path.relative(process.cwd(), outputFile)}`);
