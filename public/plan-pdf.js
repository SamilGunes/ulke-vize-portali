let pdfAssets;

async function loadPdfAssets() {
  if (!pdfAssets) {
    pdfAssets = Promise.all([
      import('/assets/pdf/jspdf.umd.min.js'),
      fetch('/assets/pdf/DejaVuSans.ttf').then(async response => {
        if (!response.ok) throw new Error('PDF yazı tipi yüklenemedi.');
        const bytes = new Uint8Array(await response.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 8192) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        }
        return btoa(binary);
      }),
    ]).then(([, font]) => ({ jsPDF: window.jspdf.jsPDF, font }))
      .catch(error => { pdfAssets = null; throw error; });
  }
  return pdfAssets;
}

function buildPlanPdf({ jsPDF, font }, days) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true, putOnlyUsedFonts: true });
  pdf.addFileToVFS('Plan.ttf', font);
  pdf.addFont('Plan.ttf', 'Plan', 'normal');
  pdf.setFont('Plan');
  pdf.setProperties({ title: 'Gezi planım', creator: 'Dünya Rehberi' });
  const left = 19, width = 172, bottom = 272;
  let y;

  function pageHeader(first) {
    pdf.setFillColor(17,32,52);
    pdf.rect(0,0,210,first ? 36 : 19,'F');
    pdf.setTextColor(123,240,218);
    pdf.setFontSize(10);
    pdf.text('Dünya Rehberi',left,12);
    if (first) {
      pdf.setTextColor(255,255,255);
      pdf.setFontSize(20);
      pdf.text('Gezi planım',left,27);
    }
    y = first ? 48 : 31;
  }
  function nextPage() { pdf.addPage(); pageHeader(false); }
  function dayHeader(label) {
    pdf.setFontSize(13); pdf.setTextColor(22,91,83);
    pdf.text(label,left,y);
    y += 9;
  }

  pageHeader(true);
  for (const day of days) {
    if (y + 25 > bottom) nextPage();
    dayHeader(day.label);
    day.items.forEach((item,index) => {
      pdf.setFontSize(11);
      const title = pdf.splitTextToSize((index + 1) + '. ' + item.title,width);
      pdf.setFontSize(9);
      const description = pdf.splitTextToSize(item.countryName + ' · ' + item.detail,width);
      if (y + (title.length + description.length) * 5 + 3 > bottom) {
        nextPage(); dayHeader(day.label + ' (devam)');
      }
      pdf.setTextColor(24,33,49); pdf.setFontSize(11);
      pdf.text(title,left,y); y += title.length * 5 + 1;
      pdf.setTextColor(77,88,106); pdf.setFontSize(9);
      pdf.text(description,left,y); y += description.length * 5 + 5;
    });
    y += 4;
  }
  const total = pdf.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    pdf.setPage(i); pdf.setFontSize(9); pdf.setTextColor(77,88,106);
    pdf.text(i + ' / ' + total,191,286,{ align:'right' });
  }
  return pdf;
}
