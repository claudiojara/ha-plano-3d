// Renders docs/guia/guia.html to docs/guia/guia-salon-3d.pdf with headless Chromium.
// Usage (repo root): CHROME_PATH=... node docs/guia/build-pdf.mjs
// Refuses to write the PDF if any page's content runs into the footer band or a code block or table is cut at the
// side (pages and code blocks hide what overflows, so a cut would otherwise go unnoticed).
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage();
await page.goto("file://" + join(here, "guia.html"), { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.emulateMedia({ media: "print" });
const problems = await page.evaluate(() => {
  const mm = 96 / 25.4;
  const out = [];
  [...document.querySelectorAll(".page")].forEach((p, i) => {
    const n = i + 1;
    if (!p.classList.contains("cover")) {
      // content must end above the footer band (bottom 18 mm of each page)
      const limit = p.getBoundingClientRect().bottom - 18 * mm;
      const bottom = Math.max(...[...p.children].filter((c) => !c.classList.contains("run")).map((c) => c.getBoundingClientRect().bottom));
      if (bottom > limit + 0.5) out.push(`page ${n}: ${Math.round(bottom - limit)} px into the footer band`);
    }
    const right = p.getBoundingClientRect().right;
    for (const el of p.querySelectorAll("pre, table, figure, .card, .note, .prompt, p, li, td")) {
      if (el.scrollWidth > el.clientWidth + 1) out.push(`page ${n}: <${el.tagName.toLowerCase()}> cut at the side (${el.scrollWidth - el.clientWidth} px): ${el.textContent.trim().slice(0, 40)}`);
      if (el.getBoundingClientRect().right > right + 0.5) out.push(`page ${n}: <${el.tagName.toLowerCase()}> past the page edge`);
    }
    for (const img of p.querySelectorAll("img")) if (!img.complete || !img.naturalWidth) out.push(`page ${n}: image missing (${img.getAttribute("src")})`);
  });
  return { out, pages: document.querySelectorAll(".page").length };
});
if (problems.out.length) {
  console.error(problems.out.join("\n"));
  await browser.close();
  process.exit(1);
}
const out = join(here, "guia-salon-3d.pdf");
await page.pdf({ path: out, printBackground: true, preferCSSPageSize: true });
console.log(`pdf: ${out} (${problems.pages} pages in the HTML)`);
await browser.close();
