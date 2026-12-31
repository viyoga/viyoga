/* PDF page module — workbench front-end for a Stirling PDF engine.
   Registered through ViyogaPage so Swup swaps /pdf/ in instantly and every
   listener, timer, in-flight request and object URL is torn down on leave.

   Wire protocol (same-origin, gateway strips the /engine/stirling prefix):
     GET  {base}/api/v1/info/status         engine liveness + version
     POST {base}/api/v1/analysis/basic-info multipart fileInput -> {pageCount,pdfVersion,fileSize}
     POST {base}/api/v1{endpoint}           multipart fileInput (+ options) -> file blob
   Errors arrive as application/problem+json {detail} or Spring error JSON.
*/
(function () {
  'use strict';

  var DEFAULT_BASE = '/engine/stirling';
  var API = '/api/v1';
  var MAX_HISTORY = 12;

  var CATS = [
    { id: 'organize', label: 'Organize' },
    { id: 'edit', label: 'Edit' },
    { id: 'convert', label: 'Convert' },
    { id: 'optimize', label: 'Optimize' },
    { id: 'security', label: 'Security' }
  ];

  var EXT_GROUPS = {
    pdf: ['pdf'],
    image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tiff', 'tif', 'heic', 'heif'],
    office: ['doc', 'docx', 'odt', 'rtf', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp', 'txt', 'csv'],
    md: ['md', 'markdown']
  };
  var MIME_ACCEPT = {
    pdf: ['application/pdf'],
    image: ['image/*'],
    md: ['text/markdown']
  };
  var NOUN = {
    pdf: { one: 'PDF', many: 'PDFs' },
    image: { one: 'image', many: 'images' },
    office: { one: 'office file', many: 'office files' },
    md: { one: 'Markdown file', many: 'Markdown files' }
  };
  var PREVIEW_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'avif'];

  var FONT_OPTS = [['helvetica', 'Helvetica'], ['courier', 'Courier'], ['times', 'Times']];
  var MARGIN_OPTS = [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['x-large', 'Extra large']];
  var COLOR_OPTS = [['color', 'Colour'], ['greyscale', 'Greyscale'], ['blackwhite', 'Black & white']];

  /* ── tool registry ────────────────────────────────────────────────
     Each tool is data: endpoint, accepted files, required count, option
     fields and a fixed set of parameters. The workbench renders the form,
     validates required fields and posts multipart form data. */
  var TOOLS = [
    /* ── organize ── */
    {
      id: 'merge-pdfs', cat: 'organize', name: 'Merge PDFs', action: 'merge',
      desc: 'Combine several PDFs into one document, in the order you set.',
      endpoint: '/general/merge-pdfs', exts: EXT_GROUPS.pdf, min: 2, reorder: true,
      io: '2+ PDF → PDF', fixed: { removeCertSign: true },
      fields: [
        { key: 'sortType', type: 'select', label: 'file order', value: 'orderProvided', options: [['orderProvided', 'as added'], ['byFileName', 'by file name'], ['byDateModified', 'by modified date'], ['byPDFTitle', 'by PDF title']] },
        { key: 'generateBookmarks', type: 'toggle', label: 'bookmarks from filenames', value: false },
        { key: 'generateTocPage', type: 'toggle', label: 'add table of contents page', value: false }
      ]
    },
    {
      id: 'split-pages', cat: 'organize', name: 'Split by pages', action: 'split',
      desc: 'Start a new document at each page you list. Every piece comes back inside one zip archive.',
      endpoint: '/general/split-pages', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → zip of PDFs',
      fields: [
        { key: 'pageNumbers', type: 'text', label: 'split before pages', value: 'all', wide: true, placeholder: 'all', hint: 'each listed page starts a new file — all = one file per page', hintKey: true }
      ]
    },
    {
      id: 'split-by-size-or-count', cat: 'organize', name: 'Split by size or count', action: 'split',
      desc: 'Cut a long PDF into chunks by target file size, pages per file, or total number of files.',
      endpoint: '/general/split-by-size-or-count', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → zip of PDFs',
      fields: [
        { key: 'splitType', type: 'select', label: 'split by', value: '0', options: [['0', 'file size'], ['1', 'pages per file'], ['2', 'number of files']] },
        { key: 'splitValue', type: 'text', label: 'target', value: '10MB', placeholder: '10MB', hint: 'size: 10MB · pages: 5 · files: 3' }
      ]
    },
    {
      id: 'remove-pages', cat: 'organize', name: 'Remove pages', action: 'remove pages',
      desc: 'Delete the pages you list and keep the rest in their original order.',
      endpoint: '/general/remove-pages', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PDF',
      fields: [
        { key: 'pageNumbers', type: 'text', label: 'pages to remove', value: '', wide: true, placeholder: '1,3-4', req: true, reqMsg: 'enter which pages to remove, e.g. 1,3-4' }
      ]
    },
    {
      id: 'rearrange-pages', cat: 'organize', name: 'Extract & reorder', action: 'rearrange',
      desc: 'Keep only the pages you name, in the order you write them. “3,1,1” gives page 3, then page 1 twice.',
      endpoint: '/general/rearrange-pages', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PDF',
      fields: [
        { key: 'customMode', type: 'select', label: 'mode', value: 'CUSTOM', wide: true, options: [['CUSTOM', 'custom page order'], ['REVERSE_ORDER', 'reverse order'], ['DUPLEX_SORT', 'duplex sort'], ['BOOKLET_SORT', 'booklet sort'], ['SIDE_STITCH_BOOKLET_SORT', 'side-stitch booklet sort'], ['ODD_EVEN_SPLIT', 'odd / even split'], ['ODD_EVEN_MERGE', 'odd / even merge'], ['REMOVE_FIRST', 'remove first page'], ['REMOVE_LAST', 'remove last page'], ['REMOVE_FIRST_AND_LAST', 'remove first & last page'], ['DUPLICATE', 'duplicate pages']] },
        { key: 'pageNumbers', type: 'text', label: 'page order', value: '1', wide: true, placeholder: '3,1,2', reqWhen: { key: 'customMode', eq: 'CUSTOM' }, reqMsg: 'enter the page order, e.g. 3,1,2', hint: '1-based page numbers, ranges and repeats allowed', when: { key: 'customMode', eq: 'CUSTOM' } }
      ]
    },
    {
      id: 'rotate-pdf', cat: 'organize', name: 'Rotate', action: 'rotate',
      desc: 'Turn every page clockwise by a fixed angle.',
      endpoint: '/general/rotate-pdf', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PDF',
      fields: [
        { key: 'angle', type: 'select', label: 'angle', value: '90', wide: true, options: [['90', '90° clockwise'], ['180', '180°'], ['270', '90° counter-clockwise'], ['0', '0° — no change']] }
      ]
    },
    {
      id: 'booklet-imposition', cat: 'organize', name: 'Booklet imposition', action: 'impose',
      desc: 'Re-sequence pages for printing as a folded booklet — two pages per sheet, ready for duplex printing.',
      endpoint: '/general/booklet-imposition', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PDF',
      fixed: { pagesPerSheet: 2, duplexPass: 'BOTH' },
      fields: [
        { key: 'spineLocation', type: 'select', label: 'spine', value: 'LEFT', options: [['LEFT', 'Left'], ['RIGHT', 'Right']] },
        { key: 'addBorder', type: 'toggle', label: 'crop border', value: false },
        { key: 'addGutter', type: 'toggle', label: 'add gutter', value: false },
        { key: 'gutterSize', type: 'number', label: 'gutter size', value: 12, min: 0, max: 80, step: 1, when: { key: 'addGutter', eq: true } },
        { key: 'doubleSided', type: 'toggle', label: 'double-sided printing', value: false },
        { key: 'flipOnShortEdge', type: 'toggle', label: 'flip on short edge', value: false, when: { key: 'doubleSided', eq: true } }
      ]
    },

    /* ── edit ── */
    {
      id: 'add-page-numbers', cat: 'edit', name: 'Add page numbers', action: 'number pages',
      desc: 'Stamp page numbers anywhere on the page with your own text template.',
      endpoint: '/misc/add-page-numbers', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PDF',
      fixed: { pageNumbers: 'all' },
      fields: [
        { key: 'customText', type: 'text', label: 'text template', value: '{n} / {total}', wide: true, hint: '{n} = page number · {total} = page count · {filename} = file name' },
        { key: 'position', type: 'posgrid', label: 'position', value: '8' },
        { key: 'fontType', type: 'select', label: 'font', value: 'helvetica', options: FONT_OPTS },
        { key: 'pagesToNumber', type: 'text', label: 'pages to number', value: 'all', wide: true, placeholder: 'all or 1,3-5', hint: 'all, or a comma list with ranges' },
        { key: 'startingNumber', type: 'number', label: 'start at', value: 1, min: 0, step: 1 },
        { key: 'zeroPad', type: 'number', label: 'zero pad', value: 0, min: 0, max: 6, step: 1, hint: '2 turns 7 into 07' },
        { key: 'fontSize', type: 'number', label: 'font size', value: 12, min: 4, max: 200, step: 1 },
        { key: 'customMargin', type: 'select', label: 'margin', value: 'medium', options: MARGIN_OPTS },
        { key: 'fontColor', type: 'color', label: 'colour', value: '#000000' }
      ]
    },
    {
      id: 'add-watermark', cat: 'edit', name: 'Add watermark', action: 'watermark',
      desc: 'Tile a rotated text watermark across every page — a quiet stamp or a loud warning.',
      endpoint: '/security/add-watermark', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PDF',
      fixed: { watermarkType: 'text', convertPDFToImage: false, alphabet: 'roman', widthSpacer: 50, heightSpacer: 50 },
      fields: [
        { key: 'watermarkText', type: 'text', label: 'watermark text', value: 'DRAFT', wide: true, req: true, reqMsg: 'enter the watermark text' },
        { key: 'fontSize', type: 'number', label: 'font size', value: 48, min: 4, max: 300, step: 1 },
        { key: 'rotation', type: 'number', label: 'rotation (°)', value: 45, min: -180, max: 180, step: 5 },
        { key: 'opacity', type: 'number', label: 'opacity', value: 0.25, min: 0.05, max: 1, step: 0.05, hint: '0.05 – 1' },
        { key: 'customColor', type: 'color', label: 'colour', value: '#d3d3d3' }
      ]
    },
    {
      id: 'update-metadata', cat: 'edit', name: 'Edit metadata', action: 'save metadata',
      desc: 'Rewrite the title, author and keywords, or wipe the document’s metadata clean.',
      endpoint: '/misc/update-metadata', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PDF',
      fields: [
        { key: 'title', type: 'text', label: 'title', value: '', wide: true },
        { key: 'author', type: 'text', label: 'author', value: '' },
        { key: 'creator', type: 'text', label: 'creator', value: '' },
        { key: 'subject', type: 'text', label: 'subject', value: '', wide: true },
        { key: 'keywords', type: 'text', label: 'keywords', value: '', wide: true, placeholder: 'one, two, three' },
        { key: 'producer', type: 'text', label: 'producer', value: '' },
        { key: 'trapped', type: 'select', label: 'trapped', value: '', options: [['', 'leave unchanged'], ['True', 'True'], ['False', 'False'], ['Unknown', 'Unknown']] },
        { key: 'deleteAll', type: 'toggle', label: 'delete all existing metadata first', value: false, wide: true },
        { key: 'keepOmitted', type: 'toggle', label: 'keep fields left blank', value: true, wide: true, when: { key: 'deleteAll', eq: true } }
      ]
    },
    {
      id: 'auto-rotate-pdf', cat: 'edit', name: 'Auto-rotate', action: 'fix orientation',
      desc: 'Detect pages that are sideways or upside-down and turn them the right way up.',
      endpoint: '/misc/auto-rotate-pdf', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PDF',
      fixed: { dryRun: false },
      fields: [
        { key: 'detectionMode', type: 'select', label: 'detection', value: 'auto', options: [['auto', 'Automatic'], ['text', 'Text orientation'], ['osd', 'Optical script detection']] },
        { key: 'confidenceThreshold', type: 'number', label: 'confidence threshold', value: 14, min: 0, max: 100, step: 0.5, hint: 'lower = more eager to rotate' },
        { key: 'inferUndetected', type: 'toggle', label: 'infer orientation for pages it can’t read', value: true, wide: true }
      ]
    },
    {
      id: 'scale-pages', cat: 'edit', name: 'Resize pages', action: 'resize',
      desc: 'Scale every page, or move it onto a standard paper size.',
      endpoint: '/general/scale-pages', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PDF',
      fields: [
        { key: 'pageSize', type: 'select', label: 'page size', value: 'A4', options: [['A4', 'A4'], ['A3', 'A3'], ['A5', 'A5'], ['LETTER', 'US Letter'], ['LEGAL', 'US Legal'], ['A0', 'A0'], ['A1', 'A1'], ['A2', 'A2'], ['A6', 'A6'], ['KEEP', 'Keep original size']] },
        { key: 'orientation', type: 'select', label: 'orientation', value: 'PORTRAIT', options: [['PORTRAIT', 'Portrait'], ['LANDSCAPE', 'Landscape']] },
        { key: 'scaleFactor', type: 'number', label: 'scale factor', value: 1, min: 0.1, max: 5, step: 0.05, hint: '1 = 100 %' }
      ]
    },
    {
      id: 'crop', cat: 'edit', name: 'Crop pages', action: 'crop',
      desc: 'Trim margins with a custom crop box, or let the engine detect the content bounds automatically.',
      endpoint: '/general/crop', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PDF',
      fields: [
        { key: 'autoCrop', type: 'toggle', label: 'auto crop to page content', value: false, wide: true },
        { key: 'x', type: 'number', label: 'x', value: 0, min: 0, step: 1, when: { key: 'autoCrop', eq: false } },
        { key: 'y', type: 'number', label: 'y', value: 0, min: 0, step: 1, when: { key: 'autoCrop', eq: false } },
        { key: 'width', type: 'number', label: 'width', value: 400, min: 1, step: 1, when: { key: 'autoCrop', eq: false } },
        { key: 'height', type: 'number', label: 'height', value: 400, min: 1, step: 1, when: { key: 'autoCrop', eq: false } },
        { key: 'pageNumbers', type: 'text', label: 'pages', value: 'all', wide: true, placeholder: 'all or 1,3-5' },
        { key: 'removeDataOutsideCrop', type: 'toggle', label: 'discard content outside the crop', value: true, wide: true }
      ]
    },

    /* ── convert ── */
    {
      id: 'convert-pdf-image', cat: 'convert', name: 'PDF → image', action: 'convert to image',
      desc: 'Render pages as PNG, JPEG, WebP or GIF. Multiple pages arrive together in a zip archive.',
      endpoint: '/convert/pdf/img', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PNG · JPG · WebP · GIF',
      fields: [
        { key: 'imageFormat', type: 'select', label: 'image format', value: 'png', options: [['png', 'PNG'], ['jpeg', 'JPEG'], ['jpg', 'JPG'], ['webp', 'WebP'], ['gif', 'GIF']] },
        { key: 'singleOrMultiple', type: 'select', label: 'output', value: 'multiple', options: [['multiple', 'one image per page'], ['single', 'one tall image']] },
        { key: 'dpi', type: 'number', label: 'resolution (dpi)', value: 150, min: 36, max: 600, step: 1, hint: '150 is crisp · 300 is print quality' },
        { key: 'colorType', type: 'select', label: 'colours', value: 'color', options: COLOR_OPTS },
        { key: 'pageNumbers', type: 'text', label: 'pages', value: 'all', wide: true, placeholder: 'all or 1,3-5' },
        { key: 'includeAnnotations', type: 'toggle', label: 'include annotations', value: false, wide: true }
      ]
    },
    {
      id: 'convert-image-pdf', cat: 'convert', name: 'Images → PDF', action: 'make PDF',
      desc: 'Turn a set of images into one PDF, each image on its own page, in queue order.',
      endpoint: '/convert/img/pdf', exts: EXT_GROUPS.image, min: 1, reorder: true, io: 'PNG · JPG · WebP → PDF',
      fields: [
        { key: 'fitOption', type: 'select', label: 'fit', value: 'fitDocumentToPage', wide: true, options: [['fitDocumentToPage', 'fit document to page'], ['fitDocumentToImage', 'fit document to image'], ['fillPage', 'fill page'], ['maintainAspectRatio', 'maintain aspect ratio']] },
        { key: 'colorType', type: 'select', label: 'colours', value: 'color', options: COLOR_OPTS },
        { key: 'autoRotate', type: 'toggle', label: 'auto-rotate photos', value: false }
      ]
    },
    {
      id: 'convert-pdf-word', cat: 'convert', name: 'PDF → Word', action: 'convert to Word',
      desc: 'Convert a PDF into an editable Word or OpenDocument text file.',
      endpoint: '/convert/pdf/word', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → DOCX · ODT',
      fields: [
        { key: 'outputFormat', type: 'select', label: 'format', value: 'docx', wide: true, options: [['docx', 'Word document (.docx)'], ['odt', 'OpenDocument text (.odt)']] }
      ]
    },
    {
      id: 'convert-pdf-text', cat: 'convert', name: 'PDF → text', action: 'extract text',
      desc: 'Pull the document’s text out as plain text or rich text.',
      endpoint: '/convert/pdf/text', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → TXT · RTF',
      fields: [
        { key: 'outputFormat', type: 'select', label: 'format', value: 'txt', wide: true, options: [['txt', 'Plain text (.txt)'], ['rtf', 'Rich text (.rtf)']] }
      ]
    },
    {
      id: 'convert-file-pdf', cat: 'convert', name: 'Office → PDF', action: 'convert to PDF',
      desc: 'Convert one Word, Excel, PowerPoint or OpenDocument file to PDF.',
      endpoint: '/convert/file/pdf', exts: EXT_GROUPS.office, min: 1, max: 1, io: 'DOCX · XLSX · PPTX → PDF',
      fields: []
    },
    {
      id: 'convert-pdf-pdfa', cat: 'convert', name: 'PDF → PDF/A', action: 'archive as PDF/A',
      desc: 'Archive a PDF as PDF/A or PDF/X for long-term storage and print workflows.',
      endpoint: '/convert/pdf/pdfa', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PDF/A · PDF/X',
      fields: [
        { key: 'outputFormat', type: 'select', label: 'standard', value: 'pdfa-2', wide: true, options: [['pdfa-2', 'PDF/A-2'], ['pdfa-1', 'PDF/A-1'], ['pdfa-2b', 'PDF/A-2b'], ['pdfa-3', 'PDF/A-3'], ['pdfa-3b', 'PDF/A-3b'], ['pdfa', 'PDF/A (automatic)'], ['pdfx', 'PDF/X']] },
        { key: 'pdfUa', type: 'toggle', label: 'also tag as PDF/UA (accessible)', value: false },
        { key: 'strict', type: 'toggle', label: 'strict PDF/X validation', value: false }
      ]
    },
    {
      id: 'convert-markdown-pdf', cat: 'convert', name: 'Markdown → PDF', action: 'typeset Markdown',
      desc: 'Typeset a Markdown file as a clean, readable PDF document.',
      endpoint: '/convert/markdown/pdf', exts: EXT_GROUPS.md, min: 1, max: 1, io: 'MD → PDF',
      fields: []
    },
    {
      id: 'convert-pdf-epub', cat: 'convert', name: 'PDF → EPUB', action: 'convert to EPUB',
      desc: 'Reflow a PDF as an ebook for phones, tablets and e-readers.',
      endpoint: '/convert/pdf/epub', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → EPUB · AZW3',
      fields: [
        { key: 'outputFormat', type: 'select', label: 'format', value: 'EPUB', options: [['EPUB', 'EPUB'], ['AZW3', 'AZW3 (Kindle)']] },
        { key: 'targetDevice', type: 'select', label: 'device', value: 'TABLET_PHONE_IMAGES', options: [['TABLET_PHONE_IMAGES', 'Tablet / phone — images'], ['KINDLE_EINK_TEXT', 'Kindle e-ink — text']] },
        { key: 'detectChapters', type: 'toggle', label: 'detect chapters automatically', value: true, wide: true }
      ]
    },

    /* ── optimize ── */
    {
      id: 'compress-pdf', cat: 'optimize', name: 'Compress PDF', action: 'compress',
      desc: 'Shrink file size by optimising images, fonts and objects. Higher levels work harder.',
      endpoint: '/misc/compress-pdf', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → smaller PDF',
      fields: [
        { key: 'optimizeLevel', type: 'range', label: 'optimise level', value: 5, min: 1, max: 9, step: 1, hint: '1 = light touch · 9 = smallest file', wide: true },
        { key: 'grayscale', type: 'toggle', label: 'convert to grayscale', value: false },
        { key: 'linearize', type: 'toggle', label: 'linearize for fast web view', value: false },
        { key: 'normalize', type: 'toggle', label: 'normalise page content', value: false }
      ]
    },
    {
      id: 'repair', cat: 'optimize', name: 'Repair PDF', action: 'repair',
      desc: 'Rebuild a damaged or malformed PDF so it opens cleanly again.',
      endpoint: '/misc/repair', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → repaired PDF',
      fields: []
    },
    {
      id: 'remove-blanks', cat: 'optimize', name: 'Remove blank pages', action: 'drop blanks',
      desc: 'Drop pages that are blank or nearly blank — scanned separators, trailing pages, dud scans.',
      endpoint: '/misc/remove-blanks', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → PDF',
      fields: [
        { key: 'threshold', type: 'number', label: 'ink threshold', value: 10, min: 0, max: 100, step: 1, hint: 'how much ink still counts as blank' },
        { key: 'whitePercent', type: 'number', label: 'white pixel %', value: 99.9, min: 50, max: 100, step: 0.1, hint: 'page must be this white to drop' }
      ]
    },
    {
      id: 'flatten', cat: 'optimize', name: 'Flatten', action: 'flatten',
      desc: 'Freeze interactive form fields, or rasterise every page so nothing can be edited.',
      endpoint: '/misc/flatten', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → flat PDF',
      fields: [
        { key: 'flattenOnlyForms', type: 'select', label: 'what to flatten', value: 'true', wide: true, options: [['true', 'form fields only — text stays selectable'], ['false', 'every page — rasterise to images']] },
        { key: 'renderDpi', type: 'number', label: 'render dpi', value: 150, min: 72, max: 600, step: 1, when: { key: 'flattenOnlyForms', eq: 'false' }, hint: 'used when rasterising pages' }
      ]
    },

    /* ── security ── */
    {
      id: 'add-password', cat: 'security', name: 'Protect with password', action: 'protect',
      desc: 'Require a password to open the PDF and optionally block printing, copying or editing.',
      endpoint: '/security/add-password', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → locked PDF',
      fields: [
        { key: 'password', type: 'text', label: 'password', value: '', wide: true, req: true, reqMsg: 'set an opening password', placeholder: 'required to open the PDF' },
        { key: 'ownerPassword', type: 'text', label: 'owner password', value: '', wide: true, placeholder: 'optional — full control' },
        { key: 'keyLength', type: 'select', label: 'encryption', value: '256', wide: true, options: [['256', 'AES-256 (strongest)'], ['128', 'AES-128'], ['40', 'RC4-40 (legacy)']] },
        { key: 'preventPrinting', type: 'toggle', label: 'block printing', value: false },
        { key: 'preventExtractContent', type: 'toggle', label: 'block copying text & images', value: false },
        { key: 'preventModify', type: 'toggle', label: 'block editing', value: false },
        { key: 'preventModifyAnnotations', type: 'toggle', label: 'block annotations', value: false },
        { key: 'preventFillInForm', type: 'toggle', label: 'block form filling', value: false },
        { key: 'preventAssembly', type: 'toggle', label: 'block page assembly', value: false },
        { key: 'preventExtractForAccessibility', type: 'toggle', label: 'block screen-reader extraction', value: false },
        { key: 'preventPrintingFaithful', type: 'toggle', label: 'block faithful printing', value: false }
      ]
    },
    {
      id: 'remove-password', cat: 'security', name: 'Unlock PDF', action: 'unlock',
      desc: 'Remove password protection from a PDF you can already open.',
      endpoint: '/security/remove-password', exts: EXT_GROUPS.pdf, min: 1, io: 'locked PDF → open PDF',
      fields: [
        { key: 'password', type: 'text', label: 'current password', value: '', wide: true, req: true, reqMsg: 'enter the PDF’s current password' },
        { key: 'removeAll', type: 'toggle', label: 'also remove owner restrictions', value: true, wide: true, hint: 'off = remove only the opening password' }
      ]
    },
    {
      id: 'sanitize-pdf', cat: 'security', name: 'Sanitize', action: 'sanitize',
      desc: 'Strip scripts, embedded files, links, fonts or metadata before you share a document.',
      endpoint: '/security/sanitize-pdf', exts: EXT_GROUPS.pdf, min: 1, io: 'PDF → clean PDF',
      fields: [
        { key: 'removeJavaScript', type: 'toggle', label: 'remove JavaScript', value: true },
        { key: 'removeEmbeddedFiles', type: 'toggle', label: 'remove embedded files', value: true },
        { key: 'removeLinks', type: 'toggle', label: 'remove links', value: false },
        { key: 'removeMetadata', type: 'toggle', label: 'remove document metadata', value: false },
        { key: 'removeXMPMetadata', type: 'toggle', label: 'remove XMP metadata', value: false },
        { key: 'removeFonts', type: 'toggle', label: 'remove fonts', value: false }
      ]
    }
  ];

  (function numberTools() {
    for (var i = 0; i < TOOLS.length; i++) TOOLS[i].n = i + 1;
  })();

  function toolById(id) {
    for (var i = 0; i < TOOLS.length; i++) {
      if (TOOLS[i].id === id) return TOOLS[i];
    }
    return TOOLS[0];
  }
  function catLabel(id) {
    for (var i = 0; i < CATS.length; i++) {
      if (CATS[i].id === id) return CATS[i].label;
    }
    return id;
  }

  /* ── small utilities ─────────────────────────────────────────── */
  function list(x) { return Array.prototype.slice.call(x || []); }
  function extOf(name) {
    var base = String(name || '');
    var dot = base.lastIndexOf('.');
    if (dot <= 0 || dot === base.length - 1) return '';
    return base.slice(dot + 1).toLowerCase();
  }
  function baseName(name) {
    var base = String(name || '');
    var dot = base.lastIndexOf('.');
    return dot > 0 ? base.slice(0, dot) : base;
  }
  function stripExt(name) {
    var base = String(name || '');
    var slash = Math.max(base.lastIndexOf('/'), base.lastIndexOf('\\'));
    return slash >= 0 ? base.slice(slash + 1) : base;
  }
  function extBadge(ext) {
    var e = String(ext || '').replace(/[^a-z0-9]/gi, '');
    return (e || 'file').slice(0, 4).toUpperCase();
  }
  function fmtBytes(n) {
    if (!isFinite(n) || n < 0) return '0 B';
    if (n < 1024) return Math.round(n) + ' B';
    var u = ['KB', 'MB', 'GB'];
    var i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return (n >= 100 ? Math.round(n) : n.toFixed(1).replace(/\.0$/, '')) + ' ' + u[i];
  }
  function fmtElapsed(ms) {
    return ms < 1000 ? Math.max(1, Math.round(ms)) + 'ms' : (ms / 1000).toFixed(1) + 's';
  }
  function fmtClock(d) {
    function pad(n) { return n < 10 ? '0' + n : String(n); }
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function kindOfExt(ext) {
    var e = String(ext || '').toLowerCase();
    for (var k in EXT_GROUPS) {
      if (EXT_GROUPS[k].indexOf(e) !== -1) return k;
    }
    if (e === 'pdf') return 'pdf';
    return 'file';
  }
  function resultKind(ct, filename, isZip) {
    if (isZip) return 'zip';
    var ext = extOf(filename);
    if (ct.indexOf('pdf') !== -1 || ext === 'pdf') return 'pdf';
    if (ct.indexOf('image/') === 0 || PREVIEW_EXT.indexOf(ext) !== -1) return 'image';
    if (ct.indexOf('text/plain') === 0 || ext === 'txt' || ext === 'md' || ext === 'csv' || ext === 'json') return 'text';
    if (['epub', 'azw3', 'mobi'].indexOf(ext) !== -1) return 'ebook';
    if (['docx', 'odt', 'rtf', 'doc', 'xlsx', 'pptx'].indexOf(ext) !== -1) return 'doc';
    return 'file';
  }
  function kindLabel(kind, ext) {
    if (kind === 'pdf') return 'PDF';
    if (kind === 'image') return 'Image';
    if (kind === 'text') return 'Text';
    if (kind === 'zip') return 'Archive';
    if (kind === 'ebook') return 'Ebook';
    if (kind === 'doc') return String(ext || 'doc').toUpperCase();
    return 'File';
  }
  function extKind(ext) {
    var e = String(ext || '').toLowerCase();
    if (e === 'pdf') return 'pdf';
    if (PREVIEW_EXT.indexOf(e) !== -1) return 'image';
    if (['txt', 'md', 'csv', 'json'].indexOf(e) !== -1) return 'text';
    if (['zip', 'tar', 'gz', 'tgz'].indexOf(e) !== -1) return 'zip';
    if (['epub', 'azw3', 'mobi'].indexOf(e) !== -1) return 'ebook';
    if (['docx', 'doc', 'odt', 'rtf', 'xlsx', 'pptx'].indexOf(e) !== -1) return 'doc';
    return 'file';
  }

  function acceptAttr(tool) {
    var out = tool.exts.map(function (e) { return '.' + e; });
    if (tool.exts === EXT_GROUPS.pdf) out = out.concat(MIME_ACCEPT.pdf);
    else if (tool.exts === EXT_GROUPS.image) out = out.concat(MIME_ACCEPT.image);
    else if (tool.exts === EXT_GROUPS.md) out = out.concat(MIME_ACCEPT.md);
    return out.join(',');
  }
  function nounOf(tool) {
    var e = tool.exts;
    if (e === EXT_GROUPS.pdf) return NOUN.pdf;
    if (e === EXT_GROUPS.image) return NOUN.image;
    if (e === EXT_GROUPS.office) return NOUN.office;
    if (e === EXT_GROUPS.md) return NOUN.md;
    return { one: 'file', many: 'files' };
  }
  function acceptsFile(tool, file) {
    return tool.exts.indexOf(extOf(file.name)) !== -1;
  }
  function defaultsOf(tool) {
    var vals = {};
    (tool.fields || []).forEach(function (f) { vals[f.key] = f.value; });
    return vals;
  }
  function conditionMet(cond, vals) {
    if (!cond) return true;
    var v = vals[cond.key];
    if (Object.prototype.hasOwnProperty.call(cond, 'eq')) return String(v) === String(cond.eq);
    if (Object.prototype.hasOwnProperty.call(cond, 'neq')) return String(v) !== String(cond.neq);
    if (cond.in) return cond.in.map(String).indexOf(String(v)) !== -1;
    return true;
  }
  function fieldVisible(f, vals) {
    return !f.when || conditionMet(f.when, vals);
  }
  function isRequired(f, vals) {
    if (f.req) return true;
    if (f.reqWhen) return conditionMet(f.reqWhen, vals);
    return false;
  }
  function validateOptions(tool, vals) {
    var fields = tool.fields || [];
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      if (!fieldVisible(f, vals)) continue;
      if (!isRequired(f, vals) || f.type === 'toggle') continue;
      var v = vals[f.key];
      if (v === undefined || v === null || String(v).trim() === '') {
        return { key: f.key, message: f.reqMsg || ('enter ' + f.label) };
      }
      if (f.type === 'number') {
        var n = Number(v);
        if (!isFinite(n)) return { key: f.key, message: f.label + ' must be a number' };
        if (f.min !== undefined && n < f.min) return { key: f.key, message: f.label + ' must be at least ' + f.min };
        if (f.max !== undefined && n > f.max) return { key: f.key, message: f.label + ' must be at most ' + f.max };
      }
    }
    return null;
  }

  /* ── networking helpers ──────────────────────────────────────── */
  function readProblem(res) {
    return res.text().then(function (text) {
      var msg = '';
      try {
        var j = JSON.parse(text);
        msg = j.detail || j.message || j.error || j.title || '';
        if (typeof msg !== 'string') msg = JSON.stringify(msg);
      } catch (e) {
        msg = String(text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220);
      }
      var err = new Error(msg || ('engine returned ' + res.status));
      err.status = res.status;
      return Promise.reject(err);
    });
  }
  function formatError(err) {
    if (!err) return 'something went wrong';
    if (err.name === 'AbortError') return 'the request timed out';
    var msg = err.message || String(err);
    if (err.status === 502 || err.status === 503 || err.status === 504 || /failed to fetch|networkerror|load failed/i.test(msg)) {
      return 'cannot reach the Stirling PDF engine';
    }
    if (err.status === 413) return 'this file is too large for the engine';
    if (err.status === 403) return 'this operation is not enabled on the engine';
    if (err.status === 401) return 'the engine refused the request — check its security settings';
    if (/PDF File Corrupted/i.test(msg)) return 'couldn’t read the PDF — it may be damaged or password protected';
    if (/password/i.test(msg) && err.status === 400 && !/incorrect|wrong|invalid/i.test(msg)) return msg;
    return msg || 'the engine could not finish this operation';
  }
  function isNetworkFailure(err) {
    if (!err) return false;
    if (err.name === 'AbortError') return false;
    if (err.status === 502 || err.status === 503 || err.status === 504) return true;
    return err instanceof TypeError || /failed to fetch|networkerror|load failed|unreachable/i.test(err.message || '');
  }

  function filenameFromDisposition(disp) {
    if (!disp) return '';
    var star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(disp);
    if (star) {
      try { return decodeURIComponent(star[1].trim().replace(/^"|"$/g, '')); } catch (e) {}
    }
    var m = /filename\s*=\s*"([^"]+)"/i.exec(disp) || /filename\s*=\s*([^;]+)/i.exec(disp);
    return m ? m[1].trim().replace(/^"|"$/g, '') : '';
  }

  /* ZIP central directory reader — enough to list an archive's entries
     without inflating them. Falls back to null on anything unexpected. */
  function readZipEntries(buffer) {
    try {
      var u8 = new Uint8Array(buffer);
      var dv = new DataView(buffer);
      if (u8.length < 22) return null;
      var eocd = -1;
      var floor = Math.max(0, u8.length - 22 - 65535);
      for (var i = u8.length - 22; i >= floor; i--) {
        if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
      }
      if (eocd < 0) return null;
      var count = dv.getUint16(eocd + 10, true);
      var off = dv.getUint32(eocd + 16, true);
      var decoder = null;
      try { decoder = new TextDecoder('utf-8'); } catch (e) {}
      var entries = [];
      for (var n = 0; n < count && off + 46 <= u8.length; n++) {
        if (dv.getUint32(off, true) !== 0x02014b50) return null;
        var method = dv.getUint16(off + 10, true);
        var compSize = dv.getUint32(off + 20, true);
        var size = dv.getUint32(off + 24, true);
        var nameLen = dv.getUint16(off + 28, true);
        var extraLen = dv.getUint16(off + 30, true);
        var commentLen = dv.getUint16(off + 32, true);
        var nameBytes = u8.subarray(off + 46, off + 46 + nameLen);
        var name = '';
        if (decoder) name = decoder.decode(nameBytes);
        else for (var c = 0; c < nameBytes.length; c++) name += String.fromCharCode(nameBytes[c]);
        if (name && name.charAt(name.length - 1) !== '/') {
          entries.push({ name: name, size: size, method: method, compressed: compSize });
        }
        off += 46 + nameLen + extraLen + commentLen;
      }
      return entries;
    } catch (e) {
      return null;
    }
  }

  function init() {
    var root = document.getElementById('pdf-app');
    if (!root) return;
    var BASE = (root.getAttribute('data-engine-base') || DEFAULT_BASE).replace(/\/+$/, '');
    var API_BASE = BASE + API;
    var reduceMotion = false;
    try { reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

    var $ = function (id) { return document.getElementById(id); };
    var el = {
      app: root,
      engine: $('pdf-engine'), engineState: $('pdf-engine-state'),
      search: $('pdf-tool-search'), searchClear: $('pdf-search-clear'),
      cats: $('pdf-cats'), toolList: $('pdf-tool-list'), railEmpty: $('pdf-rail-empty'), railFoot: $('pdf-rail-foot'),
      work: $('pdf-work'), toolCat: $('pdf-tool-cat'), toolN: $('pdf-tool-n'),
      toolName: $('pdf-tool-name'), toolIo: $('pdf-tool-io'), toolDesc: $('pdf-tool-desc'),
      fileCount: $('pdf-file-count'),
      drop: $('pdf-drop'), input: $('pdf-input'), dropTitle: $('pdf-drop-title'), dropHint: $('pdf-drop-hint'),
      files: $('pdf-files'), empty: $('pdf-empty'), emptyHint: $('pdf-empty-hint'),
      opts: $('pdf-opts'), noopts: $('pdf-noopts'), resetOpts: $('pdf-reset-opts'),
      run: $('pdf-run'), runLabel: $('pdf-run-label'),
      busy: $('pdf-busy'), busyLabel: $('pdf-busy-label'), busyTime: $('pdf-busy-time'), bar: $('pdf-bar'),
      status: $('pdf-status'),
      result: $('pdf-result'), resultBody: $('pdf-result-body'), resultMeta: $('pdf-result-meta'),
      history: $('pdf-history'), historyList: $('pdf-history-list'), historyMeta: $('pdf-history-meta')
    };

    var initialId = '';
    try { initialId = decodeURIComponent((window.location.hash || '').replace(/^#/, '')); } catch (e) {}
    var knownIds = TOOLS.map(function (t) { return t.id; });
    if (knownIds.indexOf(initialId) === -1) initialId = TOOLS[0].id;

    var state = {
      alive: true,
      toolId: initialId,
      files: [],
      nextId: 1,
      cat: 'all',
      query: '',
      valuesByTool: {},
      values: null,
      online: null,
      busy: false,
      outputs: [],
      nextOutputId: 1,
      currentOutputId: null,
      status: { text: '', tone: '', source: '' },
      timer: 0,
      elapsed: 0
    };
    var controllers = new Set();

    /* ── DOM helpers ─────────────────────────────────────────────── */
    function mk(tag, cls, text) {
      var node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text !== undefined && text !== null) node.textContent = text;
      return node;
    }
    function svgIcon(paths, size) {
      var ns = 'http://www.w3.org/2000/svg';
      var svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('width', size || 14);
      svg.setAttribute('height', size || 14);
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.8');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      svg.innerHTML = paths;
      return svg;
    }
    var ICON_X = '<path d="M6 6l12 12M18 6L6 18"/>';
    var ICON_DL = '<path d="M12 4v11M7.5 11l4.5 4.5L16.5 11M5 19.5h14"/>';
    var ICON_OUT = '<path d="M9 5H5v14h14v-4M13 5h6v6M19 5l-8 8"/>';
    var ICON_UP = '<path d="M12 19V5M6 11l6-6 6 6"/>';
    var ICON_DOWN = '<path d="M12 5v14M6 13l6 6 6-6"/>';

    /* ── network ─────────────────────────────────────────────────── */
    function request(url, opts) {
      opts = opts || {};
      var ctrl = new AbortController();
      controllers.add(ctrl);
      var timer = 0;
      if (opts.timeout) timer = setTimeout(function () { ctrl.abort(); }, opts.timeout);
      var init = {
        method: opts.method || 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: ctrl.signal
      };
      if (opts.headers) init.headers = opts.headers;
      if (opts.body !== undefined) init.body = opts.body;
      return fetch(url, init).then(function (res) {
        clearTimeout(timer);
        controllers.delete(ctrl);
        return res;
      }, function (err) {
        clearTimeout(timer);
        controllers.delete(ctrl);
        throw err;
      });
    }
    function currentTool() { return toolById(state.toolId); }

    /* ── status / engine ─────────────────────────────────────────── */
    function setStatus(text, tone, source) {
      state.status = { text: text || '', tone: tone || '', source: source || '' };
      el.status.textContent = state.status.text;
      el.status.dataset.tone = state.status.tone;
    }
    function setEngine(ok, version) {
      state.online = ok;
      el.engine.dataset.state = ok === null ? 'checking' : ok ? 'online' : 'offline';
      if (ok === null) el.engineState.textContent = 'checking';
      else if (ok) el.engineState.textContent = version ? 'v' + version : 'online';
      else el.engineState.textContent = 'offline · retry';
      el.engine.title = ok === null ? 'Checking engine status' : ok ? 'Stirling PDF ' + (version || '') + ' — click to re-check' : 'Engine offline — click to retry';
      el.engine.setAttribute('aria-label', 'Stirling PDF engine ' + (ok === null ? 'checking' : ok ? 'online ' + (version || '') : 'offline, click to retry'));
      if (ok && version) el.railFoot.textContent = TOOLS.length + ' tools · engine v' + version;
      else if (ok === false) el.railFoot.textContent = TOOLS.length + ' tools · engine offline';
    }
    function probeEngine() {
      setEngine(null);
      return request(API_BASE + '/info/status', { timeout: 6000 }).then(function (res) {
        if (!res.ok) throw new Error('status ' + res.status);
        return res.json();
      }).then(function (j) {
        if (!state.alive) return false;
        var ok = !!(j && (j.status === 'UP' || /up/i.test(String(j.status || ''))));
        setEngine(ok, j && j.version);
        if (!ok) setStatus('the Stirling PDF engine is not ready yet — check the engine badge above', 'error', 'engine');
        else if (state.status.source === 'engine' || state.status.source === 'probe') setStatus('', '', '');
        updateRun();
        return ok;
      }).catch(function () {
        if (!state.alive) return false;
        setEngine(false);
        setStatus('cannot reach the Stirling PDF engine — start it, then click the engine badge to retry', 'error', 'engine');
        updateRun();
        return false;
      });
    }

    /* ── rail: categories + tools ────────────────────────────────── */
    function renderCats() {
      el.cats.textContent = '';
      var all = [{ id: 'all', label: 'All' }].concat(CATS);
      all.forEach(function (c) {
        var count = c.id === 'all' ? TOOLS.length : TOOLS.filter(function (t) { return t.cat === c.id; }).length;
        var b = mk('button', 'pdf-cat' + (state.cat === c.id ? ' is-active' : ''));
        b.type = 'button';
        b.dataset.cat = c.id;
        b.setAttribute('aria-pressed', state.cat === c.id ? 'true' : 'false');
        b.appendChild(mk('span', 'pdf-cat-name', c.label));
        b.appendChild(mk('span', 'pdf-cat-n', String(count)));
        el.cats.appendChild(b);
      });
    }
    function filteredTools() {
      var q = state.query.trim().toLowerCase();
      return TOOLS.filter(function (t) {
        if (state.cat !== 'all' && t.cat !== state.cat) return false;
        if (!q) return true;
        var hay = (t.name + ' ' + t.desc + ' ' + t.id + ' ' + t.action + ' ' + t.io + ' ' + catLabel(t.cat)).toLowerCase();
        return q.split(/\s+/).every(function (w) { return hay.indexOf(w) !== -1; });
      });
    }
    function makeToolButton(t) {
      var b = mk('button', 'pdf-tool-item' + (t.id === state.toolId ? ' is-active' : ''));
      b.type = 'button';
      b.dataset.tool = t.id;
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', t.id === state.toolId ? 'true' : 'false');
      b.appendChild(mk('span', 'pdf-tool-idx', (t.n < 10 ? '0' : '') + t.n));
      b.appendChild(mk('span', 'pdf-tool-label', t.name));
      b.appendChild(mk('span', 'pdf-tool-mark', '→'));
      return b;
    }
    function renderTools() {
      el.toolList.textContent = '';
      var found = filteredTools();
      var q = state.query.trim();
      if (!found.length) {
        el.railEmpty.hidden = false;
        return;
      }
      el.railEmpty.hidden = true;
      var grouped = state.cat === 'all' && !q;
      if (!grouped) {
        var flat = mk('div', 'pdf-tool-group');
        found.forEach(function (t) { flat.appendChild(makeToolButton(t)); });
        el.toolList.appendChild(flat);
        return;
      }
      CATS.forEach(function (c) {
        var items = found.filter(function (t) { return t.cat === c.id; });
        if (!items.length) return;
        var group = mk('div', 'pdf-tool-group');
        var label = mk('div', 'pdf-tool-groupname');
        label.appendChild(mk('span', '', c.label));
        label.appendChild(mk('span', 'pdf-tool-grouprule'));
        group.appendChild(label);
        items.forEach(function (t) { group.appendChild(makeToolButton(t)); });
        el.toolList.appendChild(group);
      });
    }
    function renderRail() {
      renderCats();
      renderTools();
    }
    function scrollActiveToolIntoView() {
      // only the mobile horizontal strip needs this
      if (window.innerWidth > 900) return;
      var active = el.toolList.querySelector('.pdf-tool-item.is-active');
      if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest', inline: 'center' });
    }

    /* ── header + dropzone copy ──────────────────────────────────── */
    function renderHeader() {
      var t = currentTool();
      el.toolCat.textContent = catLabel(t.cat);
      el.toolN.textContent = 'tool ' + (t.n < 10 ? '0' : '') + t.n + ' of ' + TOOLS.length;
      el.toolName.textContent = t.name;
      el.toolIo.textContent = t.io || '';
      el.toolDesc.textContent = t.desc || '';
    }
    function fileCountLabel() {
      var t = currentTool();
      var n = state.files.length;
      if (!n) return 'no files';
      var total = 0;
      state.files.forEach(function (f) { total += f.size; });
      var need = t.min || 1;
      var text = n + (n === 1 ? ' file' : ' files') + ' · ' + fmtBytes(total);
      if (n < need) text += ' · need ' + (need - n) + ' more';
      return text;
    }
    function renderDropCopy() {
      var t = currentTool();
      var noun = nounOf(t);
      var n = state.files.length;
      var need = t.min || 1;
      if (!n && need > 1) el.dropTitle.textContent = 'drop ' + need + '+ ' + noun.many + ' here';
      else if (!n) el.dropTitle.textContent = 'drop ' + noun.many + ' here';
      else if (t.max === 1) el.dropTitle.textContent = n ? 'replace file' : 'drop ' + noun.one + ' here';
      else if (t.reorder) el.dropTitle.textContent = 'add more ' + noun.many;
      else el.dropTitle.textContent = 'add more files';
      el.emptyHint.textContent = 'Accepts ' + t.exts.map(function (e) { return '.' + e; }).join(' ') +
        (t.max === 1 ? ' — one file' : need > 1 ? ' — at least ' + need + ' files' : '') + '.';
    }

    /* ── rail / tool switching ───────────────────────────────────── */
    function setTool(id, opts) {
      opts = opts || {};
      if (state.busy) return;
      var tool = toolById(id);
      if (!tool) return;
      var changed = tool.id !== state.toolId;
      state.toolId = tool.id;
      if (!state.valuesByTool[tool.id]) state.valuesByTool[tool.id] = defaultsOf(tool);
      state.values = state.valuesByTool[tool.id];
      state.currentOutputId = null;

      var removed = 0;
      if (changed || !opts.keepFiles) {
        var kept = [];
        state.files.forEach(function (f) {
          if (acceptsFile(tool, f) && !(tool.max === 1 && kept.length >= 1)) kept.push(f);
          else { removed++; revokeThumb(f); }
        });
        state.files = kept;
      }

      if (opts.updateHash !== false) {
        try {
          history.replaceState(null, '', window.location.pathname + window.location.search + '#' + tool.id);
        } catch (e) {}
      }
      renderHeader();
      renderOptions();
      renderRail();
      renderFiles();
      renderResult();
      renderHistory();
      renderDropCopy();
      if (removed) setStatus(plural(removed, 'file was', 'files were') + ' removed — not used by ' + tool.name, 'warn', 'action');
      else if (changed) setStatus('', '', '');
      updateRun();
      if (changed && !opts.fromHash) scrollActiveToolIntoView();
      if (changed && !opts.fromHash && window.innerWidth <= 900) {
        try { el.work.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }); } catch (e) {}
      }
    }

    /* ── options form ────────────────────────────────────────────── */
    function createControl(f, vals) {
      var value = vals[f.key];
      var wrap = mk('div', 'pdf-control');
      if (f.type === 'select') {
        var selWrap = mk('span', 'pdf-selectwrap');
        var sel = mk('select', 'pdf-select');
        sel.id = 'pdf-opt-' + f.key;
        (f.options || []).forEach(function (pair) {
          var o = mk('option', '', pair[1]);
          o.value = String(pair[0]);
          if (String(pair[0]) === String(value)) o.selected = true;
          sel.appendChild(o);
        });
        sel.addEventListener('change', function () {
          vals[f.key] = sel.value;
          onValueChange(f);
        });
        selWrap.appendChild(sel);
        wrap.appendChild(selWrap);
      } else if (f.type === 'toggle') {
        var lab = mk('label', 'pdf-toggle');
        var cb = mk('input', 'pdf-toggle-input');
        cb.type = 'checkbox';
        cb.id = 'pdf-opt-' + f.key;
        cb.checked = !!value;
        var track = mk('span', 'pdf-toggle-track');
        track.appendChild(mk('span', 'pdf-toggle-knob'));
        lab.appendChild(cb);
        lab.appendChild(track);
        lab.appendChild(mk('span', 'pdf-toggle-text', f.label));
        cb.addEventListener('change', function () {
          vals[f.key] = cb.checked;
          onValueChange(f);
        });
        wrap.appendChild(lab);
        return wrap;
      } else if (f.type === 'range') {
        var rw = mk('div', 'pdf-rangewrap');
        var range = mk('input', 'pdf-range');
        range.type = 'range';
        range.id = 'pdf-opt-' + f.key;
        range.min = String(f.min); range.max = String(f.max); range.step = String(f.step || 1);
        range.value = String(value);
        var out = mk('output', 'pdf-range-val', String(value));
        out.setAttribute('for', 'pdf-opt-' + f.key);
        function paintRange() {
          var min = Number(f.min), max = Number(f.max);
          var pct = max > min ? ((Number(range.value) - min) / (max - min)) * 100 : 0;
          range.style.setProperty('--fill', Math.max(0, Math.min(100, pct)) + '%');
          out.textContent = range.value;
        }
        range.addEventListener('input', function () {
          vals[f.key] = Number(range.value);
          paintRange();
          onValueChange(f);
        });
        rw.appendChild(range);
        rw.appendChild(out);
        wrap.appendChild(rw);
        paintRange();
      } else if (f.type === 'posgrid') {
        var grid = mk('div', 'pdf-posgrid');
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', f.label);
        var names = ['top left', 'top centre', 'top right', 'middle left', 'centre', 'middle right', 'bottom left', 'bottom centre', 'bottom right'];
        for (var p = 1; p <= 9; p++) {
          (function (pos) {
            var b = mk('button', 'pdf-pos' + (String(pos) === String(value) ? ' is-active' : ''));
            b.type = 'button';
            b.dataset.pos = String(pos);
            b.setAttribute('aria-label', names[pos - 1]);
            b.setAttribute('aria-pressed', String(pos) === String(value) ? 'true' : 'false');
            b.title = names[pos - 1];
            b.appendChild(mk('span', 'pdf-pos-dot'));
            b.addEventListener('click', function () {
              if (state.busy) return;
              vals[f.key] = String(pos);
              list(grid.querySelectorAll('.pdf-pos')).forEach(function (btn) {
                var on = btn.dataset.pos === String(pos);
                btn.classList.toggle('is-active', on);
                btn.setAttribute('aria-pressed', on ? 'true' : 'false');
              });
              onValueChange(f);
            });
            grid.appendChild(b);
          })(p);
        }
        wrap.appendChild(grid);
      } else if (f.type === 'color') {
        var cw = mk('div', 'pdf-colorwrap');
        var color = mk('input', 'pdf-color');
        color.type = 'color';
        color.id = 'pdf-opt-' + f.key;
        color.value = String(value || '#000000');
        var hex = mk('span', 'pdf-color-hex', String(value || '#000000').toUpperCase());
        color.addEventListener('input', function () {
          vals[f.key] = color.value;
          hex.textContent = String(color.value).toUpperCase();
          onValueChange(f);
        });
        cw.appendChild(color);
        cw.appendChild(hex);
        wrap.appendChild(cw);
      } else {
        var input = mk('input', 'pdf-input');
        input.type = f.type === 'number' ? 'number' : 'text';
        input.id = 'pdf-opt-' + f.key;
        if (f.type === 'number') {
          if (f.min !== undefined) input.min = String(f.min);
          if (f.max !== undefined) input.max = String(f.max);
          input.step = String(f.step !== undefined ? f.step : 1);
          input.inputMode = 'decimal';
        } else {
          input.type = 'text';
          input.spellcheck = false;
          input.autocomplete = 'off';
          input.autocapitalize = 'off';
        }
        if (f.placeholder) input.placeholder = f.placeholder;
        input.value = value === undefined || value === null ? '' : String(value);
        input.addEventListener('input', function () {
          vals[f.key] = f.type === 'number' ? input.value : input.value;
          onValueChange(f);
        });
        wrap.appendChild(input);
      }
      return wrap;
    }

    function renderOptions() {
      var t = currentTool();
      var vals = state.values;
      el.opts.textContent = '';
      var fields = t.fields || [];
      if (!fields.length) {
        el.opts.hidden = true;
        el.noopts.hidden = false;
        el.resetOpts.hidden = true;
        return;
      }
      el.opts.hidden = false;
      el.noopts.hidden = true;
      el.resetOpts.hidden = false;
      fields.forEach(function (f) {
        var row = mk('div', 'pdf-field pdf-field--' + f.type);
        row.dataset.key = f.key;
        if (f.wide || f.type === 'range' || f.type === 'posgrid') row.classList.add('pdf-field--wide');
        if (f.type !== 'toggle') {
          var lab = mk('label', 'pdf-field-label');
          if (f.type !== 'posgrid') lab.setAttribute('for', 'pdf-opt-' + f.key);
          lab.appendChild(mk('span', 'pdf-field-name', f.label));
          if (isRequired(f, vals)) lab.appendChild(mk('span', 'pdf-field-req', 'required'));
          row.appendChild(lab);
        }
        row.appendChild(createControl(f, vals));
        if (f.hint) row.appendChild(mk('p', 'pdf-field-hint', f.hint));
        el.opts.appendChild(row);
      });
      applyVisibility();
      setDisabled(el.opts, state.busy);
    }

    function applyVisibility() {
      var t = currentTool();
      var vals = state.values;
      list(el.opts.querySelectorAll('.pdf-field')).forEach(function (row) {
        var key = row.dataset.key;
        var f = null;
        (t.fields || []).some(function (x) { if (x.key === key) { f = x; return true; } return false; });
        if (!f) return;
        var visible = fieldVisible(f, vals);
        row.hidden = !visible;
        // keep the required tag in sync with conditional requirements
        var reqTag = row.querySelector('.pdf-field-req');
        if (reqTag) reqTag.hidden = !isRequired(f, vals);
      });
    }

    function onValueChange(f) {
      applyVisibility();
      if (state.status.tone === 'error' && state.status.source === 'validation') setStatus('', '', '');
      updateRun();
    }

    function resetOptions() {
      if (state.busy) return;
      var t = currentTool();
      state.valuesByTool[t.id] = defaultsOf(t);
      state.values = state.valuesByTool[t.id];
      renderOptions();
      if (state.status.tone === 'error' && state.status.source === 'validation') setStatus('', '', '');
      updateRun();
    }

    /* ── files ───────────────────────────────────────────────────── */
    function revokeThumb(f) {
      if (f && f.thumb) {
        try { URL.revokeObjectURL(f.thumb); } catch (e) {}
        f.thumb = null;
      }
    }
    function fileMetaText(f) {
      var bits = [fmtBytes(f.size)];
      if (extOf(f.name) === 'pdf') {
        if (f.info) bits.push(plural(f.info.pages, 'page', 'pages') + ' · PDF ' + f.info.version);
        else if (f.infoState === 'error') bits.push('could not read');
      }
      return bits.join(' · ');
    }
    function updateFileRow(f) {
      var li = el.files.querySelector('.pdf-file[data-id="' + f.id + '"]');
      if (!li) return;
      var meta = li.querySelector('.pdf-file-meta');
      if (meta) meta.textContent = fileMetaText(f);
    }
    function probeFile(f) {
      if (extOf(f.name) !== 'pdf') return;
      if (f.infoState === 'loading' || f.infoState === 'done') return;
      f.infoState = 'loading';
      var fd = new FormData();
      fd.append('fileInput', f.file, f.name);
      request(API_BASE + '/analysis/basic-info', { method: 'POST', body: fd, timeout: 20000 }).then(function (res) {
        if (!res.ok) throw new Error('info ' + res.status);
        return res.json();
      }).then(function (info) {
        if (!state.alive) return;
        f.info = { pages: info.pageCount, version: info.pdfVersion };
        f.infoState = 'done';
        updateFileRow(f);
      }).catch(function () {
        if (!state.alive) return;
        f.infoState = 'error';
        updateFileRow(f);
      });
    }
    function renderFiles() {
      var t = currentTool();
      el.files.textContent = '';
      var n = state.files.length;
      el.empty.hidden = n > 0;
      el.drop.classList.toggle('has-files', n > 0);
      state.files.forEach(function (f, i) {
        var li = mk('li', 'pdf-file');
        li.dataset.id = String(f.id);
        var kind = kindOfExt(extOf(f.name));
        if (f.thumb) {
          var thumbBox = mk('span', 'pdf-file-badge pdf-file-badge--img');
          var img = mk('img');
          img.src = f.thumb;
          img.alt = '';
          thumbBox.appendChild(img);
          li.appendChild(thumbBox);
        } else {
          var badge = mk('span', 'pdf-ext', extBadge(extOf(f.name)));
          badge.dataset.kind = kind;
          li.appendChild(badge);
        }
        var main = mk('div', 'pdf-file-main');
        var nm = mk('span', 'pdf-file-name', f.name);
        nm.title = f.name;
        var meta = mk('span', 'pdf-file-meta', fileMetaText(f));
        main.appendChild(nm);
        main.appendChild(meta);
        li.appendChild(main);
        if (t.reorder && n > 1) {
          var order = mk('div', 'pdf-file-order');
          var up = mk('button', 'pdf-iconbtn');
          up.type = 'button';
          up.title = 'Move up';
          up.setAttribute('aria-label', 'Move ' + f.name + ' up');
          up.disabled = i === 0 || state.busy;
          up.appendChild(svgIcon(ICON_UP, 13));
          up.addEventListener('click', function () { moveFile(f.id, -1); });
          var down = mk('button', 'pdf-iconbtn');
          down.type = 'button';
          down.title = 'Move down';
          down.setAttribute('aria-label', 'Move ' + f.name + ' down');
          down.disabled = i === n - 1 || state.busy;
          down.appendChild(svgIcon(ICON_DOWN, 13));
          down.addEventListener('click', function () { moveFile(f.id, 1); });
          order.appendChild(up);
          order.appendChild(down);
          li.appendChild(order);
        }
        var rm = mk('button', 'pdf-iconbtn pdf-fileremove');
        rm.type = 'button';
        rm.title = 'Remove';
        rm.setAttribute('aria-label', 'Remove ' + f.name);
        rm.disabled = state.busy;
        rm.appendChild(svgIcon(ICON_X, 14));
        rm.addEventListener('click', function () { removeFile(f.id); });
        li.appendChild(rm);
        el.files.appendChild(li);
      });
      renderDropCopy();
    }
    function moveFile(id, delta) {
      if (state.busy) return;
      var idx = -1;
      for (var i = 0; i < state.files.length; i++) if (state.files[i].id === id) { idx = i; break; }
      if (idx === -1) return;
      var to = idx + delta;
      if (to < 0 || to >= state.files.length) return;
      var tmp = state.files[idx];
      state.files[idx] = state.files[to];
      state.files[to] = tmp;
      renderFiles();
      // keep keyboard focus on the same move button where possible
      var row = el.files.querySelector('.pdf-file[data-id="' + id + '"]');
      if (row) {
        var btns = row.querySelectorAll('.pdf-file-order .pdf-iconbtn');
        if (btns.length === 2) {
          var target = delta < 0 ? btns[0] : btns[1];
          if (target && !target.disabled) target.focus();
        }
      }
    }
    function addFiles(fileList) {
      var tool = currentTool();
      if (state.busy) { setStatus('wait for the current operation to finish', 'warn', 'action'); return; }
      var incoming = list(fileList).filter(function (f) { return f && typeof f.name === 'string'; });
      if (!incoming.length) return;
      var accepted = [], rejected = [];
      incoming.forEach(function (f) { (acceptsFile(tool, f) ? accepted : rejected).push(f); });
      if (!accepted.length) {
        var noun = nounOf(tool);
        setStatus(tool.name + ' needs ' + noun.many + ' (' + tool.exts.map(function (e) { return '.' + e; }).join(', ') + ') — ignored ' + rejected.length + ' file' + (rejected.length === 1 ? '' : 's'), 'error', 'action');
        return;
      }
      var added = 0, replaced = 0, skipped = 0, trimmed = 0;
      if (tool.max === 1) {
        if (state.files.length) {
          state.files.forEach(revokeThumb);
          replaced = state.files.length;
          state.files = [];
        }
        var pick = accepted[accepted.length - 1];
        accepted = [pick];
        skipped = incoming.length - rejected.length - 1;
      }
      var limit = tool.max === 1 ? 1 : 60;
      accepted.forEach(function (file) {
        var dup = -1;
        for (var i = 0; i < state.files.length; i++) {
          var p = state.files[i];
          if (p.name === file.name && p.size === file.size && p.file.lastModified === file.lastModified) { dup = i; break; }
        }
        if (dup !== -1) { skipped++; return; }
        if (state.files.length >= limit) { trimmed++; return; }
        var rec = {
          id: state.nextId++,
          file: file,
          name: file.name,
          size: file.size || 0,
          info: null,
          infoState: '',
          thumb: null
        };
        if ((file.type || '').indexOf('image/') === 0) {
          try { rec.thumb = URL.createObjectURL(file); } catch (e) {}
        }
        state.files.push(rec);
        added++;
      });
      renderFiles();
      state.files.forEach(function (f) { if (extOf(f.name) === 'pdf') probeFile(f); });
      var msgs = [];
      if (added) msgs.push(plural(added, 'file', 'files') + ' added');
      if (replaced) msgs.push(plural(replaced, 'file', 'files') + ' replaced');
      if (skipped) msgs.push(plural(skipped, 'file', 'files') + ' already queued');
      if (trimmed) msgs.push(plural(trimmed, 'file', 'files') + ' over the queue limit');
      if (rejected.length) msgs.push(plural(rejected.length, 'file', 'files') + ' ignored — wrong type for ' + tool.name);
      if (!added && !replaced) {
        setStatus(msgs.join(' · ') || 'nothing added', rejected.length ? 'warn' : 'warn', 'action');
      } else if (rejected.length) {
        setStatus(msgs.join(' · '), 'warn', 'action');
      } else if (state.status.source === 'validation' || state.status.source === 'action') {
        setStatus('', '', '');
      }
      updateRun();
    }
    function removeFile(id) {
      if (state.busy) return;
      var idx = -1;
      for (var i = 0; i < state.files.length; i++) if (state.files[i].id === id) { idx = i; break; }
      if (idx === -1) return;
      revokeThumb(state.files[idx]);
      state.files.splice(idx, 1);
      if (state.status.source === 'validation') setStatus('', '', '');
      renderFiles();
      updateRun();
    }

    /* ── run state ───────────────────────────────────────────────── */
    function structuralReady() {
      var t = currentTool();
      if (!state.alive || state.busy || state.online === false) return false;
      if (state.online === null) return false;
      if (state.files.length < (t.min || 1)) return false;
      if (t.max && state.files.length > t.max) return false;
      return true;
    }
    function updateRun() {
      var t = currentTool();
      var ready = structuralReady();
      el.run.disabled = !ready;
      el.run.classList.toggle('is-ready', ready);
      el.run.setAttribute('aria-busy', state.busy ? 'true' : 'false');
      el.runLabel.textContent = state.busy ? 'working…' : 'run ' + t.action;
      el.fileCount.textContent = fileCountLabel();
      el.run.title = ready || state.busy ? '' : (state.online === false ? 'engine offline' : 'add the files this tool needs first');
    }
    function setDisabled(scope, disabled) {
      if (!scope) return;
      list(scope.querySelectorAll('input, select, button')).forEach(function (n) { n.disabled = disabled; });
    }
    function startTimer(started) {
      stopTimer();
      state.elapsed = 0;
      el.busyTime.textContent = '0.0s';
      state.timer = setInterval(function () {
        if (!state.alive) return;
        state.elapsed = performance.now() - started;
        el.busyTime.textContent = (state.elapsed / 1000).toFixed(1) + 's';
      }, 100);
    }
    function stopTimer() {
      if (state.timer) { clearInterval(state.timer); state.timer = 0; }
    }
    function setBusy(busy) {
      state.busy = busy;
      el.app.classList.toggle('is-busy', busy);
      el.input.disabled = busy;
      el.resetOpts.disabled = busy;
      setDisabled(el.opts, busy);
      list(el.files.querySelectorAll('button')).forEach(function (b) { b.disabled = busy; });
      list(el.toolList.querySelectorAll('.pdf-tool-item')).forEach(function (b) {
        b.setAttribute('aria-disabled', busy ? 'true' : 'false');
      });
      el.busy.hidden = !busy;
      if (!busy) stopTimer();
      updateRun();
    }

    /* ── building + running the request ──────────────────────────── */
    function buildForm(tool, files, vals) {
      var fd = new FormData();
      files.forEach(function (f) { fd.append('fileInput', f.file, f.name); });
      var fixed = tool.fixed || {};
      Object.keys(fixed).forEach(function (k) { fd.append(k, typeof fixed[k] === 'boolean' ? String(fixed[k]) : String(fixed[k])); });
      (tool.fields || []).forEach(function (f) {
        if (!fieldVisible(f, vals)) return;
        var v = vals[f.key];
        if (f.type === 'toggle') { fd.append(f.key, v ? 'true' : 'false'); return; }
        if (f.type === 'posgrid' || f.type === 'color' || f.type === 'number' || f.type === 'range') {
          fd.append(f.key, String(v).trim());
          return;
        }
        var text = v === undefined || v === null ? '' : String(v).trim();
        if (text !== '') fd.append(f.key, text);
      });
      return fd;
    }

    function focusField(key) {
      var row = el.opts.querySelector('.pdf-field[data-key="' + key + '"]');
      if (!row) return;
      var target = row.querySelector('input:not([type="range"]), select, button');
      if (target) {
        try { target.focus({ preventScroll: false }); } catch (e) { target.focus(); }
        if (target.scrollIntoView) target.scrollIntoView({ block: 'nearest' });
      }
    }

    function run() {
      if (state.busy || !state.alive) return;
      var tool = currentTool();
      if (state.online === false) { probeEngine(); return; }
      var need = tool.min || 1;
      if (state.files.length < need) {
        setStatus('add ' + (need - state.files.length) + ' more ' + nounOf(tool).many + ' to run ' + tool.name, 'error', 'validation');
        return;
      }
      var invalid = validateOptions(tool, state.values);
      if (invalid) {
        setStatus(invalid.message, 'error', 'validation');
        applyVisibility();
        focusField(invalid.key);
        return;
      }
      var started = performance.now();
      var fd = buildForm(tool, state.files, state.values);
      setBusy(true);
      setStatus('', '', '');
      el.busyLabel.textContent = 'running ' + tool.name.toLowerCase() + '…';
      startTimer(started);
      request(API_BASE + tool.endpoint, { method: 'POST', body: fd, timeout: 300000 }).then(function (res) {
        if (!res.ok) return readProblem(res);
        return res.blob().then(function (blob) { return { blob: blob, res: res }; });
      }).then(function (r) {
        if (!state.alive || !r) return null;
        var elapsed = performance.now() - started;
        return makeOutput(tool, r.blob, r.res, elapsed).then(function (out) {
          if (!state.alive) { URL.revokeObjectURL(out.url); return; }
          finishSuccess(tool, out, elapsed);
        });
      }).catch(function (err) {
        if (!state.alive) return;
        finishError(err);
      });
    }

    function makeOutput(tool, blob, res, elapsed) {
      var ct = (res.headers.get('content-type') || '').toLowerCase();
      var disp = res.headers.get('content-disposition') || '';
      var filename = filenameFromDisposition(disp);
      if (!filename) {
        var src = state.files[0] ? baseName(stripExt(state.files[0].name)) : 'output';
        var ext = ct.indexOf('pdf') !== -1 ? 'pdf' : 'bin';
        filename = src + '.' + ext;
      }
      filename = stripExt(filename);
      return blob.slice(0, 4).arrayBuffer().then(function (headBuf) {
        var head = new Uint8Array(headBuf);
        var zipMagic = head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05 || head[2] === 0x07);
        var zipType = !ct || ct === 'application/zip' || ct === 'application/x-zip-compressed' || ct === 'application/octet-stream';
        var outExt = extOf(filename);
        // OOXML, OpenDocument and EPUB files are zip containers too; listing
        // their internals as an "archive" would hide what the file really is.
        var containerExt = ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub', 'azw3', 'jar', 'apk'];
        var isZip = zipType && zipMagic && containerExt.indexOf(outExt) === -1;
        var kind = resultKind(ct, filename, isZip);
        var out = {
          id: state.nextOutputId++,
          toolId: tool.id,
          toolName: tool.name,
          filename: filename,
          ext: extOf(filename),
          size: blob.size,
          kind: kind,
          blob: blob,
          url: URL.createObjectURL(blob),
          elapsed: elapsed,
          createdAt: new Date(),
          entries: null,
          previewText: null
        };
        if (isZip) {
          return blob.arrayBuffer().then(function (buf) {
            out.entries = readZipEntries(buf);
            return out;
          });
        }
        if (kind === 'text' && blob.size < 300000) {
          return blob.text().then(function (text) {
            out.previewText = text;
            return out;
          }).catch(function () { return out; });
        }
        return out;
      });
    }

    function finishSuccess(tool, out, elapsed) {
      setBusy(false);
      state.outputs.unshift(out);
      while (state.outputs.length > MAX_HISTORY) {
        var old = state.outputs.pop();
        if (old && old.url) { try { URL.revokeObjectURL(old.url); } catch (e) {} }
      }
      state.currentOutputId = out.id;
      renderResult();
      renderHistory();
      var note;
      if (out.kind === 'zip') {
        note = 'done in ' + fmtElapsed(elapsed) + ' · archive ready' + (out.entries ? ' — ' + plural(out.entries.length, 'file', 'files') : '');
      } else {
        note = 'done in ' + fmtElapsed(elapsed) + ' · ' + out.filename + ' · ' + fmtBytes(out.size);
      }
      setStatus(note, 'ok', 'action');
      updateRun();
      if (el.result && !el.result.hidden) {
        var rect = el.result.getBoundingClientRect();
        if (rect.top > window.innerHeight - 140 || rect.top < 60) {
          try { el.result.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' }); } catch (e) {}
        }
      }
    }

    function finishError(err) {
      setBusy(false);
      var msg = formatError(err);
      if (isNetworkFailure(err)) {
        setEngine(false);
        msg = 'cannot reach the Stirling PDF engine — check that it is running, then click the engine badge to retry';
      }
      setStatus(msg, 'error', 'action');
      updateRun();
    }

    /* ── results ─────────────────────────────────────────────────── */
    function renderResult() {
      var out = null;
      for (var i = 0; i < state.outputs.length; i++) if (state.outputs[i].id === state.currentOutputId) { out = state.outputs[i]; break; }
      if (!out) {
        el.result.hidden = true;
        el.resultBody.textContent = '';
        return;
      }
      el.result.hidden = false;
      el.resultBody.textContent = '';
      el.resultMeta.textContent = out.toolName + ' · ' + fmtElapsed(out.elapsed) + ' · ' + fmtClock(out.createdAt);

      var card = mk('div', 'pdf-result-card');
      var badge = mk('span', 'pdf-ext pdf-result-badge', extBadge(out.ext));
      badge.dataset.kind = out.kind;
      card.appendChild(badge);

      var main = mk('div', 'pdf-result-main');
      var nm = mk('span', 'pdf-result-name', out.filename);
      nm.title = out.filename;
      main.appendChild(nm);
      var bits = [kindLabel(out.kind, out.ext), fmtBytes(out.size)];
      if (out.kind === 'zip' && out.entries) bits.push(plural(out.entries.length, 'file', 'files'));
      main.appendChild(mk('span', 'pdf-result-sub', bits.join(' · ')));
      card.appendChild(main);

      var actions = mk('div', 'pdf-result-actions');
      var open = mk('a', 'pdf-result-btn');
      open.href = out.url;
      open.target = '_blank';
      open.rel = 'noopener';
      open.title = 'Open in a new tab';
      open.appendChild(svgIcon(ICON_OUT, 14));
      open.appendChild(mk('span', '', 'open'));
      var dl = mk('a', 'pdf-result-btn pdf-result-btn--primary');
      dl.href = out.url;
      dl.setAttribute('download', out.filename);
      dl.title = 'Download ' + out.filename;
      dl.appendChild(svgIcon(ICON_DL, 14));
      dl.appendChild(mk('span', '', 'download'));
      actions.appendChild(open);
      actions.appendChild(dl);
      card.appendChild(actions);
      el.resultBody.appendChild(card);

      if (out.kind === 'pdf') {
        var frameWrap = mk('div', 'pdf-preview pdf-preview--pdf');
        var frame = mk('iframe', 'pdf-preview-frame');
        frame.src = out.url;
        frame.title = 'Preview of ' + out.filename;
        frame.setAttribute('loading', 'lazy');
        frameWrap.appendChild(frame);
        var cap = mk('div', 'pdf-preview-cap');
        cap.appendChild(mk('span', '', 'preview · rendered by your browser'));
        var openBig = mk('a', '', 'open full screen ↗');
        openBig.href = out.url;
        openBig.target = '_blank';
        openBig.rel = 'noopener';
        cap.appendChild(openBig);
        frameWrap.appendChild(cap);
        el.resultBody.appendChild(frameWrap);
      } else if (out.kind === 'image') {
        var imgWrap = mk('div', 'pdf-preview pdf-preview--img');
        var img = mk('img', 'pdf-preview-img');
        img.src = out.url;
        img.alt = 'Preview of ' + out.filename;
        imgWrap.appendChild(img);
        el.resultBody.appendChild(imgWrap);
      } else if (out.kind === 'text') {
        var pre = mk('pre', 'pdf-preview pdf-preview--text');
        var text = out.previewText !== null && out.previewText !== undefined ? out.previewText : '';
        var trimmed = text.replace(/^\s+/, '');
        if (trimmed.length > 5000) trimmed = trimmed.slice(0, 5000) + '\n…';
        pre.textContent = trimmed || '(no text could be extracted from this document)';
        if (!out.previewText) pre.dataset.empty = '1';
        el.resultBody.appendChild(pre);
      } else if (out.kind === 'zip') {
        var box = mk('div', 'pdf-zip');
        var zhead = mk('div', 'pdf-zip-head');
        zhead.appendChild(mk('span', '', 'archive contents'));
        zhead.appendChild(mk('span', 'pdf-zip-count', out.entries ? plural(out.entries.length, 'entry', 'entries') : 'contents unknown'));
        box.appendChild(zhead);
        if (out.entries && out.entries.length) {
          var ul = mk('ul', 'pdf-zip-list');
          out.entries.forEach(function (entry) {
            var li = mk('li', 'pdf-zip-row');
            var eext = extOf(entry.name);
            var eb = mk('span', 'pdf-ext pdf-zip-ext', extBadge(eext));
            eb.dataset.kind = extKind(eext);
            li.appendChild(eb);
            li.appendChild(mk('span', 'pdf-zip-name', entry.name));
            li.appendChild(mk('span', 'pdf-zip-size', fmtBytes(entry.size)));
            ul.appendChild(li);
          });
          box.appendChild(ul);
        } else {
          box.appendChild(mk('p', 'pdf-zip-note', 'The archive is ready to download. Its file list could not be read in the browser.'));
        }
        el.resultBody.appendChild(box);
      } else {
        var fileNote = mk('p', 'pdf-result-note', kindLabel(out.kind, out.ext) + ' output is ready — download it or open it in another tab.');
        el.resultBody.appendChild(fileNote);
      }
    }

    function renderHistory() {
      var has = state.outputs.length > 0;
      el.history.hidden = !has;
      if (!has) { el.historyList.textContent = ''; return; }
      el.historyMeta.textContent = plural(state.outputs.length, 'output', 'outputs') + ' · newest first';
      el.historyList.textContent = '';
      state.outputs.forEach(function (out) {
        var li = mk('li', 'pdf-hist-row');
        var b = mk('button', 'pdf-hist-item' + (out.id === state.currentOutputId ? ' is-active' : ''));
        b.type = 'button';
        b.dataset.out = String(out.id);
        b.setAttribute('aria-pressed', out.id === state.currentOutputId ? 'true' : 'false');
        var badge = mk('span', 'pdf-ext pdf-hist-ext', extBadge(out.ext));
        badge.dataset.kind = out.kind;
        b.appendChild(badge);
        var main = mk('span', 'pdf-hist-main');
        var nm = mk('span', 'pdf-hist-name', out.filename);
        nm.title = out.filename;
        main.appendChild(nm);
        main.appendChild(mk('span', 'pdf-hist-sub', out.toolName + ' · ' + fmtBytes(out.size) + ' · ' + fmtClock(out.createdAt)));
        b.appendChild(main);
        b.appendChild(mk('span', 'pdf-hist-pick', out.id === state.currentOutputId ? 'viewing' : 'view'));
        li.appendChild(b);
        el.historyList.appendChild(li);
      });
    }

    /* ── events ──────────────────────────────────────────────────── */
    function openPicker() {
      if (state.busy) return;
      var tool = currentTool();
      el.input.accept = acceptAttr(tool);
      el.input.multiple = tool.max !== 1;
      el.input.value = '';
      el.input.click();
    }
    function onDropClick(e) {
      if (e.target === el.input) return;
      if (state.busy) return;
      openPicker();
    }
    function onDropKey(e) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        openPicker();
      }
    }
    function onInputChange() {
      var picked = el.input.files;
      if (picked && picked.length) addFiles(picked);
      el.input.value = '';
    }
    function isFileDrag(e) {
      var dt = e.dataTransfer;
      if (!dt) return false;
      if (dt.types) {
        for (var i = 0; i < dt.types.length; i++) if (dt.types[i] === 'Files') return true;
      }
      return false;
    }
    function onDragEnter(e) {
      if (!isFileDrag(e) || state.busy) return;
      el.drop.classList.add('is-drag');
    }
    function onDragOver(e) {
      if (!isFileDrag(e) || state.busy) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      el.drop.classList.add('is-drag');
    }
    function onDragLeave(e) {
      if (e.relatedTarget && el.drop.contains(e.relatedTarget)) return;
      el.drop.classList.remove('is-drag');
    }
    function onDrop(e) {
      el.drop.classList.remove('is-drag');
      if (!isFileDrag(e) || state.busy) return;
      e.preventDefault();
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) addFiles(files);
    }
    function onWindowDragOver(e) {
      if (isFileDrag(e) && state.alive) e.preventDefault();
    }
    function onWindowDrop(e) {
      if (isFileDrag(e)) {
        var alreadyHandled = e.defaultPrevented;
        e.preventDefault();
        el.drop.classList.remove('is-drag');
        if (alreadyHandled) return;
        // A drop on the workbench itself should not silently vanish.
        if (state.alive && !state.busy && el.work.contains(e.target)) {
          var files = e.dataTransfer && e.dataTransfer.files;
          if (files && files.length) addFiles(files);
        }
      }
    }
    function onPaste(e) {
      if (state.busy || !state.alive) return;
      var target = e.target;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      var files = e.clipboardData && e.clipboardData.files;
      if (files && files.length) {
        e.preventDefault();
        addFiles(files);
      }
    }
    function onRunClick() { run(); }
    function onResetClick() { resetOptions(); }
    function onEngineClick() {
      if (state.busy) return;
      if (state.online === null) return;
      if (state.online === false) setStatus('checking engine…', '', 'probe');
      probeEngine();
    }
    function onSearchInput() {
      state.query = el.search.value || '';
      el.searchClear.hidden = !state.query;
      renderTools();
    }
    function onSearchClear() {
      state.query = '';
      el.search.value = '';
      el.searchClear.hidden = true;
      renderTools();
      el.search.focus();
    }
    function onSearchKeydown(e) {
      if (e.key === 'Escape') {
        if (el.search.value) { e.preventDefault(); onSearchClear(); }
        return;
      }
      if (e.key === 'Enter') {
        var found = filteredTools();
        if (found.length) { e.preventDefault(); setTool(found[0].id); }
        return;
      }
      if (e.key === 'ArrowDown') {
        var items = list(el.toolList.querySelectorAll('.pdf-tool-item'));
        if (items.length) { e.preventDefault(); items[0].focus(); }
      }
    }
    function onToolListKeydown(e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
      var active = document.activeElement;
      if (!active || !active.classList || !active.classList.contains('pdf-tool-item')) return;
      var items = list(el.toolList.querySelectorAll('.pdf-tool-item'));
      var idx = items.indexOf(active);
      var next = idx;
      if (e.key === 'ArrowDown') next = Math.min(items.length - 1, idx + 1);
      else if (e.key === 'ArrowUp') next = Math.max(0, idx - 1);
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = items.length - 1;
      if (items[next]) { e.preventDefault(); items[next].focus(); }
    }
    function onCatsClick(e) {
      var btn = e.target && e.target.closest ? e.target.closest('.pdf-cat') : null;
      if (!btn || state.busy) return;
      var cat = btn.dataset.cat;
      if (cat === state.cat) return;
      state.cat = cat;
      renderCats();
      renderTools();
      el.toolList.scrollTop = 0;
    }
    function onToolListClick(e) {
      var btn = e.target && e.target.closest ? e.target.closest('.pdf-tool-item') : null;
      if (!btn || state.busy) return;
      setTool(btn.dataset.tool);
    }
    function onOptsSubmit(e) {
      e.preventDefault();
      if (!state.busy) run();
    }
    function onHistoryClick(e) {
      var btn = e.target && e.target.closest ? e.target.closest('.pdf-hist-item') : null;
      if (!btn) return;
      var id = Number(btn.dataset.out);
      if (id === state.currentOutputId) return;
      state.currentOutputId = id;
      renderResult();
      renderHistory();
      if (!el.result.hidden) {
        try { el.result.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' }); } catch (err) {}
      }
    }
    function onGlobalKeydown(e) {
      if (!state.alive) return;
      var t = e.target;
      var typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (!state.busy) el.search.focus();
        return;
      }
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !state.busy) {
        e.preventDefault();
        run();
      }
    }
    function onHashChange() {
      if (state.busy) return;
      var id = '';
      try { id = decodeURIComponent((window.location.hash || '').replace(/^#/, '')); } catch (e) {}
      if (knownIds.indexOf(id) !== -1 && id !== state.toolId) setTool(id, { fromHash: true, updateHash: false, keepFiles: true });
    }

    /* ── wiring ──────────────────────────────────────────────────── */
    el.drop.addEventListener('click', onDropClick);
    el.drop.addEventListener('keydown', onDropKey);
    el.input.addEventListener('change', onInputChange);
    el.drop.addEventListener('dragenter', onDragEnter);
    el.drop.addEventListener('dragover', onDragOver);
    el.drop.addEventListener('dragleave', onDragLeave);
    el.drop.addEventListener('drop', onDrop);
    el.cats.addEventListener('click', onCatsClick);
    el.toolList.addEventListener('click', onToolListClick);
    el.toolList.addEventListener('keydown', onToolListKeydown);
    el.search.addEventListener('input', onSearchInput);
    el.search.addEventListener('keydown', onSearchKeydown);
    el.searchClear.addEventListener('click', onSearchClear);
    el.opts.addEventListener('submit', onOptsSubmit);
    el.resetOpts.addEventListener('click', onResetClick);
    el.run.addEventListener('click', onRunClick);
    el.engine.addEventListener('click', onEngineClick);
    el.historyList.addEventListener('click', onHistoryClick);
    window.addEventListener('dragover', onWindowDragOver);
    window.addEventListener('drop', onWindowDrop);
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onGlobalKeydown);
    window.addEventListener('hashchange', onHashChange);

    state.values = state.valuesByTool[state.toolId] || defaultsOf(currentTool());
    state.valuesByTool[state.toolId] = state.values;
    renderHeader();
    renderOptions();
    renderRail();
    renderFiles();
    renderDropCopy();
    renderResult();
    renderHistory();
    updateRun();
    probeEngine();

    stop = function destroy() {
      state.alive = false;
      state.busy = false;
      stopTimer();
      controllers.forEach(function (ctrl) { try { ctrl.abort(); } catch (e) {} });
      controllers.clear();
      state.files.forEach(revokeThumb);
      state.outputs.forEach(function (o) { if (o && o.url) { try { URL.revokeObjectURL(o.url); } catch (e) {} } });
      state.outputs = [];
      el.drop.removeEventListener('click', onDropClick);
      el.drop.removeEventListener('keydown', onDropKey);
      el.input.removeEventListener('change', onInputChange);
      el.drop.removeEventListener('dragenter', onDragEnter);
      el.drop.removeEventListener('dragover', onDragOver);
      el.drop.removeEventListener('dragleave', onDragLeave);
      el.drop.removeEventListener('drop', onDrop);
      el.cats.removeEventListener('click', onCatsClick);
      el.toolList.removeEventListener('click', onToolListClick);
      el.toolList.removeEventListener('keydown', onToolListKeydown);
      el.search.removeEventListener('input', onSearchInput);
      el.search.removeEventListener('keydown', onSearchKeydown);
      el.searchClear.removeEventListener('click', onSearchClear);
      el.opts.removeEventListener('submit', onOptsSubmit);
      el.resetOpts.removeEventListener('click', onResetClick);
      el.run.removeEventListener('click', onRunClick);
      el.engine.removeEventListener('click', onEngineClick);
      el.historyList.removeEventListener('click', onHistoryClick);
      window.removeEventListener('dragover', onWindowDragOver);
      window.removeEventListener('drop', onWindowDrop);
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onGlobalKeydown);
      window.removeEventListener('hashchange', onHashChange);
    };
  }

  var stop = null;

  function destroy() {
    if (stop) {
      try { stop(); } catch (e) {}
      stop = null;
    }
  }

  function boot() {
    destroy();
    init();
  }

  if (window.ViyogaPage) {
    window.ViyogaPage.register('pdf', { init: boot, destroy: destroy });
  } else {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  }
})();
