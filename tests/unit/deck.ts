// A small .pptx made in memory, shaped like the ones Google Slides exports: slides in deck
// order (not file order), title placeholders, text boxes, a table, speaker notes, links and pictures.
import { strToU8, zipSync, type Zippable } from 'fflate';

export interface FakeSlide { title?: string; body?: string[]; notes?: string[]; link?: string; image?: Uint8Array; table?: string[] }

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const para = (t: string, link = false) => `<a:p><a:pPr algn="l"/><a:r><a:rPr lang="en">${link ? '<a:hlinkClick r:id="rIdLink"/>' : ''}</a:rPr><a:t>${esc(t)}</a:t></a:r></a:p>`;
const shape = (ph: string, paras: string) => `<p:sp><p:nvSpPr><p:cNvPr id="2" name="s"/><p:cNvSpPr/><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:txBody><a:bodyPr/>${paras}</p:txBody></p:sp>`;
export const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

/** A deck whose slide files are numbered backwards, so deck order has to come from presentation.xml. */
export function fakeDeck(slides: FakeSlide[]): Uint8Array {
  const files: Zippable = {};
  const n = slides.length;
  const ids = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 10}"/>`).join('');
  files['ppt/presentation.xml'] = strToU8(`<?xml version="1.0"?><p:presentation ${NS}><p:sldIdLst>${ids}</p:sldIdLst></p:presentation>`);
  files['ppt/_rels/presentation.xml.rels'] = strToU8(`<?xml version="1.0"?><Relationships>${slides.map((_, i) =>
    `<Relationship Id="rId${i + 10}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${n - i}.xml"/>`).join('')}</Relationships>`);
  slides.forEach((s, i) => {
    const file = n - i;
    const rels: string[] = [];
    let tree = '';
    if (s.title !== undefined) tree += shape('<p:ph type="title"/>', para(s.title));
    if (s.body) tree += shape('<p:ph idx="1"/>', s.body.map((b, j) => para(b, !!s.link && j === 0)).join(''));
    if (s.table) tree += `<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tr>${s.table.map(c => `<a:tc><a:txBody>${para(c)}</a:txBody></a:tc>`).join('')}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    tree += shape('<p:ph type="sldNum"/>', para(String(file)));
    if (s.link) rels.push(`<Relationship Id="rIdLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(s.link)}" TargetMode="External"/>`);
    if (s.image) {
      files[`ppt/media/image${file}.png`] = s.image;
      files[`ppt/media/thumb${file}.png`] = s.image.slice(0, 9);
      rels.push(`<Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${file}.png"/>`);
      rels.push(`<Relationship Id="rIdThumb" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/thumb${file}.png"/>`);
      tree += '<p:pic><p:blipFill><a:blip r:embed="rIdThumb"/></p:blipFill></p:pic><p:pic><p:blipFill><a:blip r:embed="rIdImg"/></p:blipFill></p:pic>';
    }
    if (s.notes) {
      rels.push(`<Relationship Id="rIdNotes" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${file}.xml"/>`);
      files[`ppt/notesSlides/notesSlide${file}.xml`] = strToU8(`<p:notes ${NS}><p:cSld><p:spTree>${shape('<p:ph type="sldImg"/>', '')}${shape('<p:ph type="body" idx="1"/>', s.notes.map(t => para(t)).join(''))}${shape('<p:ph type="sldNum"/>', para('9'))}</p:spTree></p:cSld></p:notes>`);
    }
    files[`ppt/slides/slide${file}.xml`] = strToU8(`<?xml version="1.0"?><p:sld ${NS}><p:cSld><p:spTree>${tree}</p:spTree></p:cSld></p:sld>`);
    files[`ppt/slides/_rels/slide${file}.xml.rels`] = strToU8(`<?xml version="1.0"?><Relationships>${rels.join('')}</Relationships>`);
  });
  files['docProps/app.xml'] = strToU8('<Properties/>');
  return zipSync(files);
}
