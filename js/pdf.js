const PDF = {
  page: { width: 210, height: 297, top: 18, bottom: 18, left: 16, right: 16 },
  orange: [203, 76, 47],
  grey: [127, 127, 127],
  black: [0, 0, 0],
  mm: 0.3528,
};

function setupFonts(doc) {
  const { regular, italic, title } = PDF_ASSETS.fonts;
  doc.addFileToVFS("Labrada-Regular.ttf", regular);
  doc.addFileToVFS("Labrada-Italic.ttf", italic);
  doc.addFileToVFS("PicNic.ttf", title);
  doc.addFont("Labrada-Regular.ttf", "Labrada", "normal");
  doc.addFont("Labrada-Italic.ttf", "Labrada", "italic");
  doc.addFont("PicNic.ttf", "PicNic", "normal");
}

function maskImage(name) {
  const svg = PDF_ASSETS.masks[name];
  const [, , w, h] = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  const height = 450;
  const width = Math.round((w / h) * height);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d").drawImage(img, 0, 0, width, height);
      resolve({ data: canvas.toDataURL("image/png"), ratio: w / h });
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}

function decodeHtml(s) {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
}

function richLines(doc, html, size, maxWidth) {
  const tokens = [];
  html.split(/(<em>|<\/em>)/).reduce((italic, part) => {
    if (part === "<em>") return true;
    if (part === "</em>") return false;
    for (const text of decodeHtml(part).split(/(\s+)/)) {
      if (text) tokens.push({ text: /^\s+$/.test(text) ? " " : text, italic });
    }
    return italic;
  }, false);

  const lines = [[]];
  let width = 0;
  for (const token of tokens) {
    doc.setFont("Labrada", token.italic ? "italic" : "normal").setFontSize(size);
    token.width = doc.getTextWidth(token.text);
    const line = lines[lines.length - 1];
    if (token.text === " " && !line.length) continue;
    if (token.text !== " " && width + token.width > maxWidth && line.length) {
      while (line.length && line[line.length - 1].text === " ") line.pop();
      lines.push([token]);
      width = token.width;
    } else {
      line.push(token);
      width += token.width;
    }
  }
  return lines;
}

async function makePdf(steps) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  setupFonts(doc);

  const { width, height, top, bottom, left, right } = PDF.page;
  const maxWidth = width - left - right;
  let y = top;

  const lineHeight = (size) => size * PDF.mm * 1.3;
  const ensure = (needed) => {
    if (y + needed > height - bottom) {
      doc.addPage();
      y = top;
    }
  };

  const write = (html, size, color, { x = left, w = maxWidth, italic = false } = {}) => {
    const lines = richLines(doc, italic ? `<em>${html}</em>` : html, size, w);
    doc.setTextColor(...color);
    for (const line of lines) {
      ensure(lineHeight(size));
      let cx = x;
      for (const token of line) {
        doc.setFont("Labrada", token.italic ? "italic" : "normal").setFontSize(size);
        doc.text(token.text, cx, y, { baseline: "top" });
        cx += token.width;
      }
      y += lineHeight(size);
    }
  };

  doc.setFont("PicNic", "normal").setFontSize(20).setTextColor(...PDF.black);
  doc.text("Hoki whakamuri kia anga whakamua", left, y, { baseline: "top" });
  y += 20;

  for (const step of steps) {
    const excerpt = EXCERPTS[step.quote.excerpt];
    ensure(30);
    write(capitalize(step.word), 11, PDF.orange, { italic: true });
    y += 1.5;
    write(escapeHtml(`“${step.quote.text}”`), 11, PDF.black);
    y += 0.5;
    write(escapeHtml(`${excerpt.author} [${excerpt.ref}], ${excerpt.pages}`), 7, PDF.grey);
    y += 7;
  }

  y += 3;
  ensure(20);
  write("The voices behind your path", 11, PDF.orange, { italic: true });
  y += 3;

  const refs = unique(steps.map((s) => EXCERPTS[s.quote.excerpt].ref)).sort((a, b) => a - b);
  for (const n of refs) {
    ensure(lineHeight(8) * 2);
    doc.setFont("Labrada", "normal").setFontSize(8).setTextColor(...PDF.black);
    doc.text(`[${n}]`, left, y, { baseline: "top" });
    write(REFERENCES[n - 1], 8, PDF.black, { x: left + 9, w: maxWidth - 9 });
    y += 2;
  }

  const chapters = unique(steps.map((s) => CHAPTER_OF[s.quote.excerpt]));
  const masks = await Promise.all(chapters.map((c) => maskImage(c.mask)));
  const maskHeight = 30;
  const gap = 6;
  y += 10;
  ensure(maskHeight);
  let x = left;
  for (const mask of masks) {
    const w = maskHeight * mask.ratio;
    if (x + w > width - right) {
      x = left;
      y += maskHeight + gap;
      ensure(maskHeight);
    }
    doc.addImage(mask.data, "PNG", x, y, w, maskHeight, undefined, "FAST");
    x += w + gap;
  }

  doc.save("hoki-whakamuri-kia-anga-whakamua.pdf");
}
