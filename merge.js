'use strict';

// PDF work only, with no page access, so it can be tested on its own.
const PdfMerger = (() => {
  const { PDFDocument, EncryptedPDFError } = PDFLib;

  class PasswordNeeded extends Error {}

  async function open(bytes, password) {
    let doc;
    try {
      doc = await PDFDocument.load(bytes, { updateMetadata: false });
    } catch (error) {
      if (!(error instanceof EncryptedPDFError)) throw error;
      try {
        // Many locked files only restrict editing and open with an empty password.
        doc = await PDFDocument.load(bytes, { password: password || '', updateMetadata: false });
      } catch {
        throw new PasswordNeeded();
      }
    }
    if (doc.getPageCount() === 0) throw new Error('No pages');
    return doc;
  }

  // Form fields do not survive a page copy, so turn their values into page content first.
  function flattenForm(doc) {
    const form = doc.getForm();
    if (form.getFields().length > 0) form.flatten();
  }

  // A blank page is needed only between files, never after the last one.
  function needsBlank(pageCount, isLast) {
    return !isLast && pageCount % 2 === 1;
  }

  // sources: [{ name, bytes, password }]. Returns { bytes, formWarnings }.
  async function merge(sources, separateSheets) {
    const output = await PDFDocument.create();
    const formWarnings = [];
    for (const [index, source] of sources.entries()) {
      let doc = await open(source.bytes, source.password);
      try {
        flattenForm(doc);
      } catch {
        formWarnings.push(source.name);
        doc = await open(source.bytes, source.password);
      }
      const pages = await output.copyPages(doc, doc.getPageIndices());
      pages.forEach((page) => output.addPage(page));

      if (separateSheets && needsBlank(pages.length, index === sources.length - 1)) {
        const last = pages[pages.length - 1];
        const { width, height } = last.getSize();
        output.addPage([width, height]).setRotation(last.getRotation());
      }
    }
    return { bytes: await output.save(), formWarnings };
  }

  return { open, merge, needsBlank, PasswordNeeded };
})();
