import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Create a valid ZIP archive buffer from `{ name, data }[]` using Node's built-in zlib.
 */
function buildZipBuffer(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const rawBuf = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data, 'utf8');
    const compressed = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(files.length, 8);
  endRecord.writeUInt16LE(files.length, 10);
  endRecord.writeUInt32LE(centralBuf.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, endRecord]);
}

function escapeXml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Export `/docs/*.mdx` into a valid Word `.docx` document (`docs/DocKernel-Manual.docx`).
 * @param {string} rootDir
 */
export async function exportDocxManual(rootDir, options = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const docsDir = path.join(resolvedRoot, 'docs');
  const entries = await fs.readdir(docsDir, { withFileTypes: true });
  const mdFiles = entries.filter((e) => e.isFile() && /\.(md|mdx)$/i.test(e.name)).map((e) => e.name).sort();
  const diagramsByFile = options.diagramsByFile || {};
  const mediaFiles = [];
  const docRels = [];
  let mediaSeq = 1;

  const projectName = path.basename(resolvedRoot);
  const generatedAt = new Date().toISOString();
  let attestationDocs = [];
  try {
    const att = JSON.parse(await fs.readFile(path.join(docsDir, 'attestation.json'), 'utf8'));
    attestationDocs = att.docs || [];
  } catch {}

  const pXml = (text, { bold = false, size = 21, color = '0F172A', spaceAfter = 100, spaceBefore = 0, font = '', pageBreak = false, bookmarkId = null, bookmarkName = '' } = {}) => {
    const rPr = `<w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:color w:val="${color}"/>${font ? `<w:rFonts w:ascii="${font}" w:hAnsi="${font}"/>` : ''}</w:rPr>`;
    const pPr = `<w:pPr><w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}"/></w:pPr>`;
    const br = pageBreak ? '<w:r><w:br w:type="page"/></w:r>' : '';
    const bmStart = bookmarkId !== null ? `<w:bookmarkStart w:id="${bookmarkId}" w:name="${escapeXml(bookmarkName)}"/>` : '';
    const bmEnd = bookmarkId !== null ? `<w:bookmarkEnd w:id="${bookmarkId}"/>` : '';
    return `<w:p>${pPr}${bmStart}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>${bmEnd}${br}</w:p>`;
  };

  const linkPXml = (text, anchor) =>
    `<w:p><w:pPr><w:spacing w:before="40" w:after="80"/></w:pPr><w:hyperlink w:anchor="${escapeXml(anchor)}"><w:r><w:rPr><w:b/><w:sz w:val="22"/><w:color w:val="1D4ED8"/><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:hyperlink></w:p>`;

  const xmlParts = [];

  // 1. Cover / Title Page
  xmlParts.push(pXml('DOCKERNEL  •  OFFICIAL TECHNICAL MANUAL', { bold: true, size: 22, color: '4F46E5', spaceBefore: 600, spaceAfter: 200 }));
  xmlParts.push(pXml(projectName, { bold: true, size: 52, color: '0F172A', spaceAfter: 160 }));
  xmlParts.push(pXml('Code-grounded architecture, API reference, operations, installation, troubleshooting, security governance, quickstart SDKs, and cryptographic attestation manual.', { size: 24, color: '334155', spaceAfter: 480 }));
  xmlParts.push(pXml(`Documentation Chapters:  ${mdFiles.length} Verified Guides + Appendix A1`, { bold: true, size: 22, color: '0F172A', spaceAfter: 100 }));
  xmlParts.push(pXml(`Generated At (UTC):      ${generatedAt}`, { size: 21, color: '334155', spaceAfter: 100 }));
  xmlParts.push(pXml('Attestation Schema:      dockernel.attestation/v1 (SHA-256)', { size: 21, color: '334155', spaceAfter: 100 }));
  xmlParts.push(pXml('Security Policy:         Secret Exclusion Enforced (.env, .pem, .key)', { size: 21, color: '059669', spaceAfter: 400, pageBreak: true }));

  // 2. Clickable Table of Contents (Index)
  xmlParts.push(pXml('Table of Contents (Clickable Index)', { bold: true, size: 34, color: '0F172A', spaceAfter: 160, bookmarkId: 100, bookmarkName: 'toc_index' }));
  xmlParts.push(pXml('Click any chapter below in Word/LibreOffice to jump directly to its section:', { size: 20, color: '475569', spaceAfter: 200 }));

  const chapters = [];
  for (let i = 0; i < mdFiles.length; i++) {
    const fileName = mdFiles[i];
    const content = await fs.readFile(path.join(docsDir, fileName), 'utf8');
    const fmTitle = content.match(/^title:\s*"?([^"\r\n]+)"?/m)?.[1]?.trim();
    const h1Title = content.match(/^#\s+(.+)$/m)?.[1]?.trim();
    const title = fmTitle || h1Title || fileName;
    const anchor = `ch_${String(i + 1).padStart(2, '0')}`;
    chapters.push({ num: String(i + 1).padStart(2, '0'), fileName, title, anchor, content, bmId: i + 1 });
    xmlParts.push(linkPXml(`${String(i + 1).padStart(2, '0')}.  ${title}   (docs/${fileName})`, anchor));
  }
  xmlParts.push(linkPXml('A1.  References, Deliverables & Cryptographic Attestation   (docs/attestation.json)', 'appendix_a1'));
  xmlParts.push(pXml('', { pageBreak: true }));

  const inlineImageXml = (rId, idx, cx = 5486400, cy = 1828800) => `<w:p><w:pPr><w:spacing w:before="80" w:after="120"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${idx}" name="Diagram ${idx}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${idx}" name="diagram${idx}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;

  // 3. Chapters
  for (const ch of chapters) {
    xmlParts.push(pXml(`CHAPTER ${ch.num}  •  docs/${ch.fileName}`, { bold: true, size: 18, color: '4F46E5', spaceAfter: 80, bookmarkId: ch.bmId, bookmarkName: ch.anchor }));
    const stripped = ch.content.replace(/^---\s*\r?\n[\s\S]*?\r?\n---\s*\r?\n/, '');
    const fileDiagrams = Array.isArray(diagramsByFile[ch.fileName]) ? diagramsByFile[ch.fileName] : [];
    const buildDocxTable = (rows) => {
      if (!rows.length) return '';
      const trs = rows.map((cells, rIdx) => {
        const isHead = rIdx === 0;
        const shd = isHead ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF2FF"/>' : (rIdx % 2 === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/>' : '');
        const tcs = cells.map((cell) =>
          `<w:tc><w:tcPr>${shd}<w:tcMar><w:top w:w="90" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar></w:tcPr>${pXml(cell, { bold: isHead, size: 19, color: '0F172A', spaceAfter: 20 })}</w:tc>`
        ).join('');
        return `<w:tr>${tcs}</w:tr>`;
      }).join('');
      return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/></w:tblBorders></w:tblPr>${trs}</w:tbl>`;
    };

    let diagCursor = 0;
    let inMermaid = false;
    let inCodeBlock = false;
    let tableBuffer = [];
    const flushTable = () => {
      if (tableBuffer.length > 0) {
        xmlParts.push(buildDocxTable(tableBuffer));
        tableBuffer = [];
      }
    };

    for (const line of stripped.split(/\r?\n/)) {
      if (/^\s*<!--[\s\S]*?-->\s*$/.test(line)) continue;
      if (line.trim().startsWith('```mermaid')) {
        flushTable();
        inMermaid = true;
        continue;
      }
      if (inMermaid) {
        if (line.trim().startsWith('```')) {
          inMermaid = false;
          const pngBuf = fileDiagrams[diagCursor++];
          if (pngBuf) {
            const rId = `rIdImg${mediaSeq}`;
            const mediaName = `media/diagram${mediaSeq}.png`;
            mediaFiles.push({ name: `word/${mediaName}`, data: pngBuf });
            docRels.push(`<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${mediaName}"/>`);
            xmlParts.push(inlineImageXml(rId, mediaSeq));
            mediaSeq++;
          }
        }
        continue;
      }
      if (line.trim().startsWith('```')) {
        flushTable();
        inCodeBlock = !inCodeBlock;
        continue;
      }
      if (inCodeBlock) {
        xmlParts.push(`<w:p><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/><w:spacing w:before="20" w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="18"/><w:color w:val="0F172A"/></w:rPr><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`);
        continue;
      }
      if (/^\s*\|.+\|\s*$/.test(line)) {
        if (/^\s*\|[\s:-]+\|\s*$/.test(line)) continue;
        const cells = line.trim().slice(1, -1).split('|').map((c) => c.trim().replace(/\\\|/g, '|'));
        tableBuffer.push(cells);
        continue;
      }
      flushTable();
      if (line.startsWith('# ')) {
        xmlParts.push(pXml(line.slice(2), { bold: true, size: 32, color: '0F172A', spaceBefore: 120, spaceAfter: 140 }));
      } else if (line.startsWith('## ')) {
        xmlParts.push(pXml(line.slice(3), { bold: true, size: 25, color: '1E293B', spaceBefore: 180, spaceAfter: 100 }));
      } else if (line.startsWith('### ')) {
        xmlParts.push(pXml(line.slice(4), { bold: true, size: 22, color: '334155', spaceBefore: 120, spaceAfter: 80 }));
      } else if (line.startsWith('> ')) {
        const body = line.slice(2);
        const adm = body.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i);
        const kind = adm ? adm[1].toUpperCase() : '';
        const fill = (kind === 'WARNING' || kind === 'CAUTION') ? 'FEF2F2' : (kind === 'TIP' ? 'ECFDF5' : (kind === 'IMPORTANT' ? 'FFFBEB' : 'EEF2FF'));
        const border = (kind === 'WARNING' || kind === 'CAUTION') ? 'DC2626' : (kind === 'TIP' ? '059669' : (kind === 'IMPORTANT' ? 'D97706' : '4F46E5'));
        const textOut = adm ? `${kind}: ${adm[2] || ''}` : body;
        xmlParts.push(`<w:p><w:pPr><w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="${border}"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/><w:spacing w:before="80" w:after="80"/></w:pPr><w:r><w:rPr>${kind ? '<w:b/>' : ''}<w:sz w:val="20"/><w:color w:val="0F172A"/></w:rPr><w:t xml:space="preserve">${escapeXml(textOut)}</w:t></w:r></w:p>`);
      } else if (line.trim() === '') {
        xmlParts.push(pXml('', { spaceAfter: 60 }));
      } else {
        xmlParts.push(pXml(line, { size: 21, color: '1E293B', spaceAfter: 70 }));
      }
    }
    flushTable();
    xmlParts.push(linkPXml('↑ Back to Clickable Index', 'toc_index'));
    xmlParts.push(pXml('', { pageBreak: true }));
  }

  // 4. Appendix A1: References & Attestation
  xmlParts.push(pXml('APPENDIX A1  •  docs/attestation.json', { bold: true, size: 18, color: '4F46E5', spaceAfter: 80, bookmarkId: 999, bookmarkName: 'appendix_a1' }));
  xmlParts.push(pXml('References, Deliverables & Cryptographic Attestation', { bold: true, size: 32, color: '0F172A', spaceAfter: 160 }));
  xmlParts.push(pXml('Companion Deliverables:', { bold: true, size: 24, color: '1E293B', spaceAfter: 80 }));
  xmlParts.push(pXml('• AI Context Index: ./llms.txt  |  Full Bundle: ./llms-full.txt', { size: 21, spaceAfter: 60 }));
  xmlParts.push(pXml('• MCP Manifest: ./docs/mcp-manifest.json  |  HTML Portal: ./docs/export-portal.html', { size: 21, spaceAfter: 60 }));
  xmlParts.push(pXml('• PDF Manual: ./docs/DocKernel-Manual.pdf', { size: 21, spaceAfter: 140 }));
  if (attestationDocs.length) {
    xmlParts.push(pXml('SHA-256 Document Attestation Ledger:', { bold: true, size: 24, color: '1E293B', spaceAfter: 80 }));
    for (const d of attestationDocs) {
      xmlParts.push(pXml(`• ${d.file}  —  sha256: ${d.sha256}  (liveProofs: ${d.liveProofCount ?? 0})`, { size: 19, font: 'Consolas', color: '334155', spaceAfter: 50 }));
    }
  }
  xmlParts.push(linkPXml('↑ Back to Clickable Index', 'toc_index'));

  const bodyXml = xmlParts.join('');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${bodyXml}<w:sectPr/></w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${docRels.join('\n  ')}
</Relationships>`;

  const zipFiles = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: relsXml },
    { name: 'word/document.xml', data: documentXml },
    ...mediaFiles,
  ];
  if (docRels.length) {
    zipFiles.push({ name: 'word/_rels/document.xml.rels', data: docRelsXml });
  }
  const zipBuf = buildZipBuffer(zipFiles);

  const outPath = path.join(docsDir, 'DocKernel-Manual.docx');
  await fs.writeFile(outPath, zipBuf);
  return 'docs/DocKernel-Manual.docx';
}
