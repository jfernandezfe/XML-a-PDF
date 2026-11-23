const xmlInput = document.getElementById('xmlInput');
const xmlFileInput = document.getElementById('xmlFile');
const dropZone = document.getElementById('dropZone');
const fileNameLabel = document.getElementById('fileName');
const inputStatus = document.getElementById('inputStatus');
const errorMessage = document.getElementById('errorMessage');
const results = document.getElementById('results');
const invoiceContainer = document.getElementById('invoiceCards');
const resultSummary = document.getElementById('resultSummary');
const themeToggle = document.getElementById('themeToggle');
const themeIcon = document.getElementById('themeIcon');
const themeLabel = document.getElementById('themeLabel');
const themeColorMeta = document.querySelector('meta[name="theme-color"]');
let uploadedXmlTexts = null;

// Aplica el tema visual y, cuando se solicita, guarda la preferencia del usuario.
function applyTheme(theme, save = false) {
  const isDark = theme === 'dark';
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  themeToggle.setAttribute('aria-pressed', String(isDark));
  themeToggle.setAttribute('aria-label', isDark ? 'Activar modo claro' : 'Activar modo oscuro');
  themeIcon.textContent = isDark ? '☀' : '☾';
  themeLabel.textContent = isDark ? 'Modo claro' : 'Modo oscuro';
  themeColorMeta.setAttribute('content', isDark ? '#111827' : '#f4f6fb');
  if (save) {
    try {
      localStorage.setItem('xml-pdf-theme', isDark ? 'dark' : 'light');
    } catch {
      // La preferencia se aplica aunque el almacenamiento local no esté disponible.
    }
  }
}

let savedTheme = 'light';
try {
  savedTheme = localStorage.getItem('xml-pdf-theme') || 'light';
} catch {
  // Si el almacenamiento está bloqueado, se conserva el tema claro predeterminado.
}
applyTheme(savedTheme);
// Alterna entre el tema claro y el oscuro al pulsar el control de tema.
themeToggle.addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true);
});

// Crea un elemento HTML y configura opcionalmente su clase y texto.
function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== '') element.textContent = text;
  return element;
}

// Obtiene el nombre local de un nodo XML, sin prefijos de espacio de nombres.
function localName(element) {
  return (element.localName || element.nodeName || '').split(':').pop();
}

// Busca un hijo directo cuyo nombre local coincida con el indicado.
function directChild(parent, name) {
  if (!parent) return null;
  return Array.from(parent.children).find(child => localName(child) === name) || null;
}

// Devuelve el texto recortado de un hijo directo o una cadena vacía si no existe.
function childText(parent, name) {
  const child = directChild(parent, name);
  return child ? child.textContent.trim() : '';
}

// Convierte una cantidad a moneda chilena y conserva valores no numéricos.
function money(value) {
  const amount = Number(String(value || '').replace(/,/g, '').trim());
  if (!Number.isFinite(amount)) return value || '—';
  return '$' + new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(amount);
}

// Añade al listado de datos una pareja etiqueta-valor si el valor está disponible.
function field(parent, label, value) {
  if (!value) return;
  parent.appendChild(makeElement('dt', '', label));
  parent.appendChild(makeElement('dd', '', value));
}

// Construye y añade un grupo de información con sus etiquetas y valores.
function appendInfoGroup(parent, title, entries) {
  const group = makeElement('section', 'info-group');
  group.appendChild(makeElement('h4', '', title));
  const list = makeElement('dl', 'info-list');
  entries.forEach(([label, value]) => field(list, label, value));
  group.appendChild(list);
  parent.appendChild(group);
}

// Analiza el XML y obtiene sus documentos o comprobantes de recepción DTE.
function getInvoiceDocuments(xmlText) {
  const documentXml = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (documentXml.getElementsByTagName('parsererror').length) {
    throw new Error('El XML no tiene un formato válido. Revisa que hayas copiado el documento completo.');
  }

  const elements = Array.from(documentXml.getElementsByTagName('*'));
  const documents = elements.filter(element => localName(element) === 'Documento');
  if (documents.length) return documents;

  // RespuestaDTE contiene acuses resumidos, no los elementos <Documento> de la factura.
  const receptions = elements.filter(element => localName(element) === 'RecepcionDTE');
  if (receptions.length) return receptions;

  throw new Error('No encontramos documentos <Documento> ni comprobantes <RecepcionDTE>. Asegúrate de usar un XML de factura o una respuesta DTE.');
}

// Añade una línea de total; puede destacarse como total general.
function addTotal(parent, label, value, isGrandTotal = false) {
  if (!value && !isGrandTotal) return;
  const line = makeElement('div', isGrandTotal ? 'total-line grand-total' : 'total-line');
  line.appendChild(makeElement('span', '', label));
  line.appendChild(makeElement('strong', '', money(value)));
  parent.appendChild(line);
}

// Renderiza una tarjeta con la información de un comprobante de recepción DTE.
function renderReception(reception, index) {
  const type = childText(reception, 'TipoDTE') || 'DTE';
  const folio = childText(reception, 'Folio') || String(index + 1);
  const date = childText(reception, 'FchEmis') || '—';
  const total = childText(reception, 'MntTotal');
  const receptionCode = childText(reception, 'EstadoRecepDTE');
  const receptionGlosa = childText(reception, 'RecepDTEGlosa');
  const card = makeElement('article', 'invoice-card');
  const top = makeElement('div', 'invoice-top');
  const titleBlock = makeElement('div');
  titleBlock.appendChild(makeElement('p', 'invoice-kicker', `COMPROBANTE DE RECEPCIÓN DTE · TIPO ${type}`));
  titleBlock.appendChild(makeElement('h3', '', `Folio ${folio}`));
  titleBlock.appendChild(makeElement('p', 'invoice-date', `Emisión: ${date}`));
  top.appendChild(titleBlock);
  top.appendChild(makeElement('span', 'total-badge', money(total)));
  card.appendChild(top);

  const parties = makeElement('div', 'parties');
  appendInfoGroup(parties, 'Emisor', [['RUT', childText(reception, 'RUTEmisor')]]);
  appendInfoGroup(parties, 'Receptor', [
    ['RUT', childText(reception, 'RUTRecep')],
    ['Estado de recepción', [receptionCode, receptionGlosa].filter(Boolean).join(' · ')]
  ]);
  card.appendChild(parties);

  const totals = makeElement('div', 'totals');
  addTotal(totals, 'Total informado', total, true);
  card.appendChild(totals);
  invoiceContainer.appendChild(card);
}

// Convierte la fecha de emisión del XML a una marca de tiempo para ordenar documentos.
function documentDateValue(documentNode) {
  let date = childText(documentNode, 'FchEmis');
  if (localName(documentNode) !== 'RecepcionDTE') {
    const header = directChild(documentNode, 'Encabezado');
    const idDoc = directChild(header, 'IdDoc');
    date = childText(idDoc, 'FchEmis');
  }

  const isoDate = date.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const localDate = date.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  let year;
  let month;
  let day;

  if (isoDate) {
    [, year, month, day] = isoDate;
  } else if (localDate) {
    [, day, month, year] = localDate;
  } else {
    return Number.POSITIVE_INFINITY;
  }

  const timestamp = Date.UTC(Number(year), Number(month) - 1, Number(day));
  const parsed = new Date(timestamp);
  if (parsed.getUTCFullYear() !== Number(year) || parsed.getUTCMonth() !== Number(month) - 1 || parsed.getUTCDate() !== Number(day)) {
    return Number.POSITIVE_INFINITY;
  }
  return timestamp;
}

// Renderiza una factura o delega el renderizado si el nodo es una recepción DTE.
function renderInvoice(documentNode, index) {
  if (localName(documentNode) === 'RecepcionDTE') {
    renderReception(documentNode, index);
    return;
  }

  const header = directChild(documentNode, 'Encabezado');
  const idDoc = directChild(header, 'IdDoc');
  const issuer = directChild(header, 'Emisor');
  const receiver = directChild(header, 'Receptor');
  const totalsData = directChild(header, 'Totales');
  const type = childText(idDoc, 'TipoDTE') || 'DTE';
  const folio = childText(idDoc, 'Folio') || String(index + 1);
  const date = childText(idDoc, 'FchEmis') || '—';
  const total = childText(totalsData, 'MntTotal');
  const details = Array.from(documentNode.children).filter(node => localName(node) === 'Detalle');
  const card = makeElement('article', 'invoice-card');

  const top = makeElement('div', 'invoice-top');
  const titleBlock = makeElement('div');
  titleBlock.appendChild(makeElement('p', 'invoice-kicker', `DOCUMENTO TRIBUTARIO ELECTRÓNICO · TIPO ${type}`));
  titleBlock.appendChild(makeElement('h3', '', `Folio ${folio}`));
  titleBlock.appendChild(makeElement('p', 'invoice-date', `Emisión: ${date}`));
  top.appendChild(titleBlock);
  top.appendChild(makeElement('span', 'total-badge', money(total)));
  card.appendChild(top);

  const parties = makeElement('div', 'parties');
  appendInfoGroup(parties, 'Emisor', [
    ['RUT', childText(issuer, 'RUTEmisor')],
    ['Razón social', childText(issuer, 'RznSoc')],
    ['Giro', childText(issuer, 'GiroEmis')],
    ['Dirección', childText(issuer, 'DirOrigen')],
    ['Comuna / ciudad', [childText(issuer, 'CmnaOrigen'), childText(issuer, 'CiudadOrigen')].filter(Boolean).join(' · ')]
  ]);
  appendInfoGroup(parties, 'Receptor', [
    ['RUT', childText(receiver, 'RUTRecep')],
    ['Razón social', childText(receiver, 'RznSocRecep')],
    ['Giro', childText(receiver, 'GiroRecep')],
    ['Dirección', childText(receiver, 'DirRecep')],
    ['Comuna / ciudad', [childText(receiver, 'CmnaRecep'), childText(receiver, 'CiudadRecep')].filter(Boolean).join(' · ')]
  ]);
  card.appendChild(parties);

  const detailSection = makeElement('section', 'details-section');
  detailSection.appendChild(makeElement('h4', '', 'Detalle de productos y servicios'));
  const tableWrap = makeElement('div', 'table-wrap');
  const table = makeElement('table', 'detail-table');
  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  ['Ítem', 'Descripción', 'Cantidad', 'Precio', 'Monto'].forEach(label => headerRow.appendChild(makeElement('th', '', label)));
  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  details.forEach((detail, detailIndex) => {
    const row = document.createElement('tr');
    [
      childText(detail, 'NroLinDet') || String(detailIndex + 1),
      childText(detail, 'NmbItem') || childText(detail, 'DscItem') || '—',
      childText(detail, 'QtyItem') || '—',
      money(childText(detail, 'PrcItem')),
      money(childText(detail, 'MontoItem'))
    ].forEach((value, cellIndex) => {
      row.appendChild(makeElement('td', cellIndex === 4 ? 'amount-cell' : '', value));
    });
    tbody.appendChild(row);
  });
  if (!details.length) {
    const row = document.createElement('tr');
    row.appendChild(makeElement('td', '', 'No se encontraron líneas de detalle en este documento.'));
    row.firstChild.colSpan = 5;
    tbody.appendChild(row);
  }
  table.appendChild(tbody);
  tableWrap.appendChild(table);
  detailSection.appendChild(tableWrap);
  card.appendChild(detailSection);

  const totals = makeElement('div', 'totals');
  addTotal(totals, 'Neto', childText(totalsData, 'MntNeto'));
  addTotal(totals, 'Exento', childText(totalsData, 'MntExe'));
  addTotal(totals, 'IVA', childText(totalsData, 'IVA'));
  addTotal(totals, 'Total', total, true);
  card.appendChild(totals);
  invoiceContainer.appendChild(card);
}

// Muestra un mensaje de error en el área correspondiente de la interfaz.
function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = false;
}

// Actualiza el contenido XML, el nombre de archivo y el estado visible de entrada.
function setXmlText(text, fileName = '', sourceTexts = null) {
  xmlInput.value = text;
  uploadedXmlTexts = sourceTexts;
  fileNameLabel.textContent = fileName || 'Ningún archivo seleccionado';
  inputStatus.textContent = text.trim()
    ? sourceTexts && sourceTexts.length > 1
      ? `XML listos para convertir (${sourceTexts.length} archivos)`
      : 'XML listo para convertir'
    : 'Esperando contenido XML';
  errorMessage.hidden = true;
}

// Actualiza el estado de entrada cuando el usuario modifica o pega el XML.
xmlInput.addEventListener('input', () => {
  uploadedXmlTexts = null;
  fileNameLabel.textContent = 'Usando contenido pegado';
  inputStatus.textContent = xmlInput.value.trim() ? 'XML listo para convertir' : 'Esperando contenido XML';
  errorMessage.hidden = true;
});

// Limpia el contenido cargado y oculta los resultados mostrados.
document.getElementById('clearInput').addEventListener('click', () => {
  xmlInput.value = '';
  xmlFileInput.value = '';
  setXmlText('');
  results.hidden = true;
  invoiceContainer.replaceChildren();
});

// Valida y lee los archivos XML seleccionados o soltados en la zona de carga.
async function loadXmlFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  if (files.some(file => !file.name.toLowerCase().endsWith('.xml'))) {
    showError('Selecciona únicamente archivos con extensión .xml.');
    return;
  }

  try {
    const contents = await Promise.all(files.map(file => file.text()));
    const label = files.length === 1 ? files[0].name : `${files.length} archivos seleccionados`;
    setXmlText(contents.join('\n\n'), label, contents);
  } catch {
    showError('No se pudieron leer los archivos. Intenta seleccionarlos nuevamente.');
  }
}

// Procesa los archivos elegidos mediante el selector del sistema.
xmlFileInput.addEventListener('change', () => loadXmlFiles(xmlFileInput.files));

// Resalta la zona de carga mientras se arrastran archivos sobre ella.
['dragenter', 'dragover'].forEach(eventName => {
  dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    dropZone.classList.add('drag-over');
  });
});

// Quita el resaltado cuando el arrastre sale de la zona o termina en ella.
['dragleave', 'drop'].forEach(eventName => {
  dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    dropZone.classList.remove('drag-over');
  });
});

// Lee los archivos soltados en la zona de carga.
dropZone.addEventListener('drop', event => {
  xmlFileInput.value = '';
  loadXmlFiles(event.dataTransfer.files);
});

// Valida el contenido, ordena y muestra las facturas o comprobantes encontrados.
document.getElementById('generatePdf').addEventListener('click', () => {
  const xmlTexts = uploadedXmlTexts || [xmlInput.value.trim()];
  errorMessage.hidden = true;
  if (!xmlTexts.some(text => text.trim())) {
    showError('Pega el código XML o carga uno o varios archivos antes de generar los documentos.');
    return;
  }

  try {
    const documents = xmlTexts.flatMap(getInvoiceDocuments)
      .map((documentNode, index) => ({ documentNode, index, date: documentDateValue(documentNode) }))
      .sort((a, b) => a.date - b.date || a.index - b.index)
      .map(item => item.documentNode);
    invoiceContainer.replaceChildren();
    documents.forEach(renderInvoice);
    const isReception = documents.every(documentNode => localName(documentNode) === 'RecepcionDTE');
    const documentLabel = isReception
      ? (documents.length === 1 ? 'acuse de recepción DTE encontrado' : 'acuses de recepción DTE encontrados')
      : (documents.length === 1 ? 'documento encontrado' : 'documentos encontrados');
    resultSummary.textContent = `${documents.length} ${documentLabel} en el XML.`;
    results.hidden = false;
    results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    results.hidden = true;
    showError(error.message || 'No fue posible interpretar el XML. Revisa el contenido e inténtalo otra vez.');
  }
});

// Normaliza caracteres para que puedan representarse con las fuentes estándar del PDF.
function pdfText(value) {
  return String(value || '')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');
}

// Escapa caracteres especiales y codifica caracteres extendidos para un texto PDF.
function escapePdfText(value) {
  return Array.from(pdfText(value), character => {
    const code = character.charCodeAt(0);
    if (character === '\\' || character === '(' || character === ')') return `\\${character}`;
    if (code > 126) return `\\${code.toString(8).padStart(3, '0')}`;
    return character;
  }).join('');
}

// Divide un texto en líneas que no superen la longitud indicada.
function wrapPdfText(value, maxLength = 88) {
  const words = pdfText(value).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  words.forEach(word => {
    while (word.length > maxLength) {
      if (line) lines.push(line);
      lines.push(word.slice(0, maxLength));
      word = word.slice(maxLength);
      line = '';
    }
    if (line && `${line} ${word}`.length > maxLength) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  });
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

const PDF_WIDTH = 595;
const PDF_HEIGHT = 842;
const PDF_LEFT = 52;
const PDF_TABLE_WIDTH = 491;
const PDF_COL_WIDTHS = [36, 221, 60, 67, 107];
const PDF_COL_TITLES = ['Ítem', 'Descripción', 'Cantidad', 'Precio', 'Monto'];
const PDF_COLORS = {
  ink: [0.09, 0.15, 0.29],
  muted: [0.39, 0.45, 0.56],
  indigo: [0.29, 0.36, 0.72],
  pale: [0.93, 0.95, 1],
  page: [1, 1, 1],
  border: [0.88, 0.90, 0.94],
  white: [1, 1, 1],
  row: [1, 1, 1],
  green: [0.20, 0.48, 0.40]
};

// Serializa un color RGB como operandos decimales para los comandos PDF.
function pdfColor(color) {
  return color.map(value => value.toFixed(3)).join(' ');
}

// Añade comandos PDF para dibujar un rectángulo relleno desde coordenadas superiores.
function pdfRect(commands, x, top, width, height, color) {
  commands.push(`q ${pdfColor(color)} rg ${x} ${PDF_HEIGHT - top - height} ${width} ${height} re f Q`);
}

// Añade comandos PDF para dibujar el borde de un rectángulo.
function pdfBorder(commands, x, top, width, height, color, lineWidth = 0.8) {
  commands.push(`q ${pdfColor(color)} RG ${lineWidth} w ${x} ${PDF_HEIGHT - top - height} ${width} ${height} re S Q`);
}

// Añade comandos PDF para dibujar una línea horizontal.
function pdfRule(commands, x1, top, x2, color, lineWidth = 0.6) {
  commands.push(`q ${pdfColor(color)} RG ${lineWidth} w ${x1} ${PDF_HEIGHT - top} m ${x2} ${PDF_HEIGHT - top} l S Q`);
}

// Añade comandos PDF para dibujar texto con posición, tamaño, color y peso dados.
function pdfDrawText(commands, x, top, value, size = 9, color = PDF_COLORS.ink, bold = false) {
  const safe = escapePdfText(value);
  commands.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${pdfColor(color)} rg ${x} ${PDF_HEIGHT - top - size} Td (${safe}) Tj ET`);
}

// Dibuja texto alineado a la derecha estimando su ancho según cantidad de caracteres.
function pdfDrawRight(commands, right, top, value, size = 8, color = PDF_COLORS.ink, bold = false) {
  const safeValue = pdfText(value);
  const estimatedWidth = safeValue.length * size * 0.52;
  pdfDrawText(commands, right - estimatedWidth, top, safeValue, size, color, bold);
}

// Extrae de una tarjeta HTML los datos que se utilizarán al construir su PDF.
function readPdfInvoice(card) {
  const top = card.querySelector('.invoice-top');
  const groups = Array.from(card.querySelectorAll('.info-group')).map(group => {
    const terms = Array.from(group.querySelectorAll('dt'));
    const values = Array.from(group.querySelectorAll('dd'));
    return {
      title: group.querySelector('h4').textContent,
      entries: terms.map((term, index) => [term.textContent, values[index]?.textContent || ''])
    };
  });
  const rows = Array.from(card.querySelectorAll('.detail-table tbody tr')).map(row =>
    Array.from(row.querySelectorAll('td')).map(cell => cell.textContent.trim())
  );
  const totals = Array.from(card.querySelectorAll('.total-line')).map(line => ({
    label: line.querySelector('span').textContent,
    value: line.querySelector('strong').textContent,
    grand: line.classList.contains('grand-total')
  }));
  return {
    kicker: top.querySelector('.invoice-kicker').textContent,
    title: top.querySelector('h3').textContent,
    date: top.querySelector('.invoice-date').textContent,
    total: top.querySelector('.total-badge').textContent,
    groups,
    rows,
    totals
  };
}

// Crea los comandos iniciales de una página, incluida la cabecera y los datos de factura.
function pdfStartPage(invoice, continuation = false) {
  const commands = [];
  pdfRect(commands, 0, 0, PDF_WIDTH, PDF_HEIGHT, PDF_COLORS.white);
  pdfBorder(commands, 32, 30, 531, 782, PDF_COLORS.border);

  if (continuation) {
    pdfDrawText(commands, 55, 49, invoice.title, 15, PDF_COLORS.ink, true);
    pdfDrawText(commands, 55, 72, 'Detalle de productos y servicios · continuación', 8, PDF_COLORS.muted);
    pdfRule(commands, 55, 94, 540, PDF_COLORS.border);
    drawPdfTableHeader(commands, 108);
    return { commands, y: 135 };
  }

  pdfDrawText(commands, 55, 49, invoice.kicker, 7.5, PDF_COLORS.indigo, true);
  pdfDrawText(commands, 55, 67, invoice.title, 18, PDF_COLORS.ink, true);
  pdfDrawText(commands, 55, 94, invoice.date, 9, PDF_COLORS.muted);
  pdfRect(commands, 420, 83, 105, 39, PDF_COLORS.pale);
  pdfDrawText(commands, 430, 89, 'TOTAL', 7, PDF_COLORS.muted, true);
  pdfDrawText(commands, 430, 102, invoice.total, 10, PDF_COLORS.indigo, true);
  pdfRule(commands, 32, 141, 563, PDF_COLORS.border);

  const groupLayouts = invoice.groups.map(group => ({
    ...group,
    entryLines: group.entries.map(([label, value]) => ({
      label,
      lines: wrapPdfText(value || '—', 24)
    }))
  }));
  const linesPerGroup = Math.max(1, ...groupLayouts.map(group =>
    group.entryLines.reduce((count, entry) => count + entry.lines.length, 0)
  ));
  const groupTop = 155;
  const groupGap = 22;
  const groupWidth = (PDF_TABLE_WIDTH - groupGap) / 2;
  const groupHeight = 22 + linesPerGroup * 12;
  groupLayouts.forEach((group, index) => {
    const x = PDF_LEFT + index * (groupWidth + groupGap);
    pdfDrawText(commands, x, groupTop, group.title, 9, PDF_COLORS.ink, true);
    let lineTop = groupTop + 19;
    group.entryLines.forEach(entry => {
      pdfDrawText(commands, x, lineTop, `${entry.label}:`, 7, PDF_COLORS.muted);
      entry.lines.forEach((line, lineIndex) => {
        pdfDrawText(commands, x + 63, lineTop + lineIndex * 10, line, 7.5, PDF_COLORS.ink);
      });
      lineTop += Math.max(11, entry.lines.length * 10);
    });
  });
  const partiesBottom = groupTop + groupHeight + 8;
  pdfRule(commands, 32, partiesBottom, 563, PDF_COLORS.border);
  const headingTop = partiesBottom + 17;
  pdfDrawText(commands, PDF_LEFT, headingTop, 'Detalle de productos y servicios', 10, PDF_COLORS.ink, true);
  const tableTop = headingTop + 17;
  drawPdfTableHeader(commands, tableTop);
  return { commands, y: tableTop + 25 };
}

// Dibuja la cabecera de la tabla de productos en una página del PDF.
function drawPdfTableHeader(commands, top) {
  pdfRect(commands, PDF_LEFT, top, PDF_TABLE_WIDTH, 24, PDF_COLORS.pale);
  let x = PDF_LEFT;
  PDF_COL_TITLES.forEach((title, index) => {
    pdfDrawText(commands, x + 6, top + 7, title, 7.5, PDF_COLORS.indigo, true);
    x += PDF_COL_WIDTHS[index];
  });
}

// Dibuja una fila de productos y devuelve la altura que ocupa en la página.
function drawPdfTableRow(commands, row, top, rowIndex) {
  const values = [...row];
  while (values.length < 5) values.push('');
  const descriptionLines = wrapPdfText(values[1] || '—', 43);
  const rowHeight = Math.max(25, descriptionLines.length * 10 + 12);
  if (rowIndex % 2 === 1) pdfRect(commands, PDF_LEFT, top, PDF_TABLE_WIDTH, rowHeight, PDF_COLORS.row);
  pdfRule(commands, PDF_LEFT, top + rowHeight, PDF_LEFT + PDF_TABLE_WIDTH, PDF_COLORS.border, 0.5);

  const firstY = top + 7;
  pdfDrawText(commands, PDF_LEFT + 6, firstY, wrapPdfText(values[0], 5)[0] || '', 7.5, PDF_COLORS.muted);
  descriptionLines.forEach((line, index) => pdfDrawText(commands, PDF_LEFT + PDF_COL_WIDTHS[0] + 6, firstY + index * 10, line, 7.5, PDF_COLORS.ink));
  const qtyX = PDF_LEFT + PDF_COL_WIDTHS[0] + PDF_COL_WIDTHS[1];
  pdfDrawText(commands, qtyX + 6, firstY, wrapPdfText(values[2], 9)[0] || '', 7.5, PDF_COLORS.muted);
  const priceX = qtyX + PDF_COL_WIDTHS[2];
  pdfDrawRight(commands, priceX + PDF_COL_WIDTHS[3] - 6, firstY, values[3], 7.5, PDF_COLORS.muted);
  const amountX = priceX + PDF_COL_WIDTHS[3];
  pdfDrawRight(commands, amountX + PDF_COL_WIDTHS[4] - 6, firstY, values[4], 7.5, PDF_COLORS.ink, true);
  return rowHeight;
}

// Dibuja el resumen de impuestos y el total general en el PDF.
function drawPdfTotals(commands, totals, top) {
  const boxX = 322;
  const boxWidth = 221;
  let y = top;
  totals.forEach(total => {
    if (total.grand) {
      pdfRule(commands, boxX, y, boxX + boxWidth, PDF_COLORS.border, 0.8);
      pdfDrawText(commands, boxX, y + 10, total.label, 9, PDF_COLORS.ink, true);
      pdfDrawRight(commands, boxX + boxWidth, y + 10, total.value, 10, PDF_COLORS.ink, true);
      y += 30;
    } else {
      pdfDrawText(commands, boxX, y + 4, total.label, 8, PDF_COLORS.muted);
      pdfDrawRight(commands, boxX + boxWidth, y + 4, total.value, 8, PDF_COLORS.ink, true);
      y += 19;
    }
  });
}

// Genera el contenido de todas las páginas y lo empaqueta como un archivo PDF.
function createPdfBlob() {
  const pages = [];
  invoiceContainer.querySelectorAll('.invoice-card').forEach(card => {
    const invoice = readPdfInvoice(card);
    let current = pdfStartPage(invoice);
    let rowIndex = 0;
    invoice.rows.forEach(row => {
      const descriptionLines = wrapPdfText(row[1] || '—', 43);
      const rowHeight = Math.max(25, descriptionLines.length * 10 + 12);
      if (current.y + rowHeight > 748) {
        pages.push(current.commands);
        current = pdfStartPage(invoice, true);
      }
      current.y += drawPdfTableRow(current.commands, row, current.y, rowIndex);
      rowIndex += 1;
    });

    const totalsHeight = invoice.totals.reduce((height, total) => height + (total.grand ? 30 : 19), 0);
    if (current.y + 14 + totalsHeight > 785) {
      pages.push(current.commands);
      current = pdfStartPage(invoice, true);
    }
    drawPdfTotals(current.commands, invoice.totals, current.y + 14);
    pages.push(current.commands);
  });

  const objects = [];
  const addObject = content => {
    objects.push(content);
    return objects.length;
  };
  const catalogId = addObject('');
  const pagesId = addObject('');
  const regularFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const boldFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const pageIds = [];

  // Registra un objeto PDF y devuelve su identificador para las referencias internas.
  pages.forEach(commands => {
    const stream = commands.join('\n');
    const contentId = addObject(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObject(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PDF_WIDTH} ${PDF_HEIGHT}] /Resources << /Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  });

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach(offset => {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

// Genera el PDF, inicia su descarga y libera la URL temporal del archivo.
document.getElementById('downloadPdf').addEventListener('click', () => {
  const pdfUrl = URL.createObjectURL(createPdfBlob());
  const downloadLink = document.createElement('a');
  downloadLink.href = pdfUrl;
  downloadLink.download = 'documentos-xml-a-pdf.pdf';
  document.body.appendChild(downloadLink);
  downloadLink.click();
  downloadLink.remove();
  setTimeout(() => URL.revokeObjectURL(pdfUrl), 1000);
});
