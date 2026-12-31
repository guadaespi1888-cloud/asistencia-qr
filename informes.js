/* Exportación de informes: CSV, Excel (.xlsx), PDF y paquetes .zip. Todo se arma en el dispositivo.
   Un informe es: {titulo, datos:[[etiqueta,valor]], cols:[...], filas:[[...]], pie:'', archivo:'nombre-sin-extensión', horizontal} */
const Informes=(()=>{
const num=v=>typeof v==='number'?String(v).replace('.',','):String(v??'');   // decimales con coma
const bytes=s=>new TextEncoder().encode(s);

function bajar(blob,nombre){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nombre;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
const limpio=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\w.-]+/g,'_').replace(/_+/g,'_').replace(/^_|_$/g,'');

/* ---- ZIP sin compresión ---- */
const T=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^(n>>>1):n>>>1;return n>>>0});
const crc=b=>{let c=-1;for(const x of b)c=T[(c^x)&255]^(c>>>8);return(c^-1)>>>0};
function zip(archivos){                       // [{nombre, datos:Uint8Array}]
  const partes=[],central=[];let pos=0;
  for(const {nombre,datos} of archivos){
    const n=bytes(nombre),c=crc(datos);
    const cab=(firma,extra)=>{
      const v=new DataView(new ArrayBuffer(firma===0x04034b50?30:46));let o=0;
      const w=x=>{v.setUint16(o,x,true);o+=2},d=x=>{v.setUint32(o,x,true);o+=4};
      d(firma);if(extra)w(20);w(20);w(0x0800);w(0);w(0);w(0x21);d(c);d(datos.length);d(datos.length);w(n.length);w(0);
      if(extra){w(0);w(0);w(0);d(0);d(pos)}
      return new Uint8Array(v.buffer);
    };
    central.push(cab(0x02014b50,true),n);
    const l=cab(0x04034b50);partes.push(l,n,datos);pos+=l.length+n.length+datos.length;
  }
  const tam=central.reduce((s,x)=>s+x.length,0),f=new DataView(new ArrayBuffer(22));
  f.setUint32(0,0x06054b50,true);f.setUint16(8,archivos.length,true);f.setUint16(10,archivos.length,true);f.setUint32(12,tam,true);f.setUint32(16,pos,true);
  return [...partes,...central,new Uint8Array(f.buffer)];
}

/* ---- CSV (con ; y BOM: Excel en español lo abre directo) ---- */
function csv(i){
  const c=v=>{v=num(v);if(/^[=+\-@\t\r]/.test(v)&&!/^-?\d+([.,]\d+)?%?$/.test(v))v="'"+v;return /[";\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const l=[[i.titulo],...i.datos,[],i.cols,...i.filas];if(i.pie)l.push([],[i.pie]);
  bajar(new Blob(['\ufeff'+l.map(f=>f.map(c).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),limpio(i.archivo)+'.csv');
}

/* ---- Excel ---- */
function xlsx(i){
  const x=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const col=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
  let r=0;
  const fila=(vals,est)=>{r++;return `<row r="${r}">`+vals.map((v,k)=>typeof v==='number'?`<c r="${col(k)}${r}" s="${est}"><v>${v}</v></c>`:v===''||v==null?`<c r="${col(k)}${r}" s="${est}"/>`:`<c r="${col(k)}${r}" s="${est}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`).join('')+'</row>'};
  let f=fila([i.titulo],1);i.datos.forEach(d=>f+=fila(d,0));r++;
  f+=fila(i.cols,2);const cabeza=r;i.filas.forEach(d=>f+=fila(d,3));
  if(i.pie){r++;f+=fila([i.pie],0)}
  const ancho=i.cols.map((c,k)=>Math.min(48,Math.max(k?6:24,...[c,...i.filas.map(q=>q[k])].map(v=>String(v??'').length+2))));
  const H='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n',M='http://schemas.openxmlformats.org/',S=M+'spreadsheetml/2006/main';
  const a={
    '[Content_Types].xml':`<Types xmlns="${M}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels':`<Relationships xmlns="${M}package/2006/relationships"><Relationship Id="rId1" Type="${M}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml':`<workbook xmlns="${S}" xmlns:r="${M}officeDocument/2006/relationships"><sheets><sheet name="Asistencia" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels':`<Relationships xmlns="${M}package/2006/relationships"><Relationship Id="rId1" Type="${M}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${M}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml':`<styleSheet xmlns="${S}"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="15"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF3B4FD8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFDFE3F0"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    'xl/worksheets/sheet1.xml':`<worksheet xmlns="${S}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="${cabeza}" topLeftCell="A${cabeza+1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${ancho.map((w,k)=>`<col min="${k+1}" max="${k+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${f}</sheetData><pageSetup paperSize="9" orientation="${i.horizontal?'landscape':'portrait'}" fitToWidth="1" fitToHeight="0"/></worksheet>`
  };
  bajar(new Blob(zip(Object.entries(a).map(([nombre,s])=>({nombre,datos:bytes(H+s)}))),{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),limpio(i.archivo)+'.xlsx');
}

/* ---- PDF (la biblioteca se carga recién cuando se usa) ---- */
const script=src=>new Promise((ok,mal)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>{s.remove();mal(new Error('No se pudo cargar un componente. Probá con conexión.'))};document.head.append(s)});
async function pdf(i){
  if(!window.jspdf)await script('lib/jspdf.umd.min.js');
  if(!window.jspdf.jsPDF.API.autoTable)await script('lib/jspdf.plugin.autotable.min.js');
  const d=new window.jspdf.jsPDF({orientation:i.horizontal?'landscape':'portrait',unit:'mm',format:'a4'});
  d.setFont('helvetica','bold').setFontSize(16).text(i.titulo,14,18);
  let y=26;d.setFontSize(10);
  i.datos.forEach(([k,v])=>{d.setFont('helvetica','bold').text(k+':',14,y);d.setFont('helvetica','normal').text(String(v),52,y);y+=5.5});
  d.autoTable({startY:y+2,head:[i.cols],body:i.filas.map(f=>f.map(num)),theme:'grid',
    styles:{font:'helvetica',fontSize:i.cols.length>12?7:9.5,cellPadding:i.cols.length>12?1.2:2,lineColor:[214,219,234]},headStyles:{fillColor:[59,79,216]},columnStyles:{0:{cellWidth:i.cols.length>12?45:'auto'}},
    didParseCell:c=>{if(i.sinColor||c.section!=='body'||!c.column.index)return;const t=c.cell.raw,k={Ausente:[150,35,28],A:[150,35,28],Tarde:[110,78,0],T:[110,78,0],Justificado:[44,63,158],J:[44,63,158]}[t];if(k){c.cell.styles.textColor=k;c.cell.styles.fontStyle='bold'}}});
  if(i.pie){let f=d.lastAutoTable.finalY+8;const l=d.setFontSize(9).setFont('helvetica','normal').splitTextToSize(i.pie,d.internal.pageSize.getWidth()-28);if(f+l.length*4.500>d.internal.pageSize.getHeight()-14){d.addPage();f=18}d.text(l,14,f)}
  const n=d.getNumberOfPages();for(let p=1;p<=n;p++){d.setPage(p).setFontSize(8).text(`Página ${p} de ${n}`,14,d.internal.pageSize.getHeight()-8)}
  bajar(d.output('blob'),limpio(i.archivo)+'.pdf');
}
return{csv,xlsx,pdf,zip,bajar,limpio,script};
})();
if(typeof module!=='undefined')module.exports=Informes;
