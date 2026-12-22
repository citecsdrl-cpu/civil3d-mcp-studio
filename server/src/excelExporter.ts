import ExcelJS from 'exceljs';
import type { TakeoffReportData } from './projectStore.js';

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF0F172A' },
};

const SUBHEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1E293B' },
};

const ACCENT_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE0F2FE' },
};

function styleHeaderRow(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF334155' } },
      bottom: { style: 'medium', color: { argb: 'FF0284C7' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });
  row.height = 24;
}

export async function buildTakeoffExcelBuffer(report: TakeoffReportData): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Civil 3D MCP Studio · CITEC PLUS';
  wb.created = new Date();

  // 1) 01_MOVIMIENTO_TIERRAS
  const wsEarth = wb.addWorksheet('01_MOVIMIENTO_TIERRAS');
  wsEarth.columns = [
    { header: 'Progresiva / Tramo', key: 'station', width: 22 },
    { header: 'Área Corte (m²)', key: 'cutAreaM2', width: 16 },
    { header: 'Área Relleno (m²)', key: 'fillAreaM2', width: 16 },
    { header: 'Vol. Corte (m³)', key: 'cutVolM3', width: 16 },
    { header: 'Vol. Relleno (m³)', key: 'fillVolM3', width: 16 },
    { header: 'Factor Abund./Comp.', key: 'shrinkFactor', width: 18 },
    { header: 'Relleno Ajustado (m³)', key: 'adjFill', width: 20 },
    { header: 'Neto (Relleno - Corte)', key: 'net', width: 20 },
    { header: 'Masa Acumulada (m³)', key: 'cum', width: 20 },
  ];
  const title1 = wsEarth.insertRow(1, [`MOVIMIENTO DE TIERRAS — ${report.dwgTitle || 'Dibujo Civil 3D'} (${report.units || 'm'})`]);
  wsEarth.mergeCells(1, 1, 1, 9);
  title1.getCell(1).font = { bold: true, size: 13, color: { argb: 'FF0F172A' } };
  title1.getCell(1).fill = ACCENT_FILL;
  title1.height = 26;
  styleHeaderRow(wsEarth.getRow(2));

  const startRow = 3;
  report.earthwork.forEach((row, i) => {
    const rIdx = startRow + i;
    const r = wsEarth.addRow({
      station: row.station,
      cutAreaM2: row.cutAreaM2,
      fillAreaM2: row.fillAreaM2,
      cutVolM3: row.cutVolM3,
      fillVolM3: row.fillVolM3,
      shrinkFactor: row.shrinkFactor || 1,
    });
    r.getCell(7).value = { formula: `E${rIdx}*F${rIdx}` };
    r.getCell(8).value = { formula: `G${rIdx}-D${rIdx}` };
    r.getCell(9).value = i === 0 ? { formula: `H${rIdx}` } : { formula: `I${rIdx - 1}+H${rIdx}` };
    for (let c = 2; c <= 9; c++) {
      r.getCell(c).numFmt = '#,##0.00';
    }
  });
  const endRow = Math.max(startRow, startRow + report.earthwork.length - 1);
  const totRow = wsEarth.addRow(['TOTALES']);
  totRow.font = { bold: true };
  totRow.fill = SUBHEADER_FILL;
  totRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = SUBHEADER_FILL;
  });
  if (report.earthwork.length > 0) {
    totRow.getCell(4).value = { formula: `SUM(D${startRow}:D${endRow})` };
    totRow.getCell(5).value = { formula: `SUM(E${startRow}:E${endRow})` };
    totRow.getCell(7).value = { formula: `SUM(G${startRow}:G${endRow})` };
    totRow.getCell(8).value = { formula: `SUM(H${startRow}:H${endRow})` };
    for (const c of [4, 5, 7, 8]) {
      totRow.getCell(c).numFmt = '#,##0.00';
    }
  }

  // 2) 02_ESTRUCTURA_PAVIMENTO
  const wsPav = wb.addWorksheet('02_ESTRUCTURA_PAVIMENTO');
  wsPav.columns = [
    { header: 'Corredor', key: 'corridor', width: 24 },
    { header: 'Capa / Paquete', key: 'layer', width: 26 },
    { header: 'Espesor (m)', key: 'thicknessM', width: 14 },
    { header: 'Área (m²)', key: 'areaM2', width: 16 },
    { header: 'Volumen (m³)', key: 'volumeM3', width: 16 },
    { header: 'Precio Unitario (USD)', key: 'unitPrice', width: 20 },
    { header: 'Subtotal (USD)', key: 'subtotal', width: 18 },
  ];
  styleHeaderRow(wsPav.getRow(1));
  report.pavement.forEach((p, idx) => {
    const rIdx = 2 + idx;
    const r = wsPav.addRow({
      corridor: p.corridor,
      layer: p.layer,
      thicknessM: p.thicknessM,
      areaM2: p.areaM2,
      volumeM3: p.volumeM3,
      unitPrice: 0,
    });
    r.getCell(7).value = { formula: `E${rIdx}*F${rIdx}` };
    r.getCell(3).numFmt = '0.000';
    r.getCell(4).numFmt = '#,##0.00';
    r.getCell(5).numFmt = '#,##0.00';
    r.getCell(6).numFmt = '$#,##0.00';
    r.getCell(7).numFmt = '$#,##0.00';
  });

  // 3) 03_ELEMENTOS_LINEALES
  const wsLin = wb.addWorksheet('03_ELEMENTOS_LINEALES');
  wsLin.columns = [
    { header: 'Categoría', key: 'category', width: 22 },
    { header: 'Nombre', key: 'name', width: 30 },
    { header: 'Cantidad', key: 'count', width: 12 },
    { header: 'Longitud (m)', key: 'lengthM', width: 16 },
    { header: 'Notas', key: 'notes', width: 42 },
  ];
  styleHeaderRow(wsLin.getRow(1));
  report.linearElements.forEach((item) => {
    const r = wsLin.addRow(item);
    r.getCell(4).numFmt = '#,##0.00';
  });

  // 4) 04_TRAZABILIDAD_DWG
  const wsTr = wb.addWorksheet('04_TRAZABILIDAD_DWG');
  wsTr.columns = [
    { header: 'Handle / ID', key: 'handle', width: 18 },
    { header: 'Tipo Civil 3D', key: 'objectType', width: 24 },
    { header: 'Nombre', key: 'name', width: 30 },
    { header: 'Capa', key: 'layer', width: 24 },
    { header: 'Detalle', key: 'details', width: 46 },
  ];
  styleHeaderRow(wsTr.getRow(1));
  report.traceability.forEach((t) => wsTr.addRow(t));
  wsTr.autoFilter = 'A1:E1';

  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}

export async function buildTableExcelBuffer(title: string, headers: string[], rows: string[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Civil 3D MCP Studio · CITEC PLUS';
  const ws = wb.addWorksheet((title || 'Tabla_Civil3D').slice(0, 31).replace(/[\\/?*[\]:]/g, '_'));
  ws.addRow(headers);
  styleHeaderRow(ws.getRow(1));
  rows.forEach((row) => {
    ws.addRow(
      row.map((val) => {
        const n = Number(String(val).replace(/,/g, '').trim());
        return val.trim() !== '' && Number.isFinite(n) && /^-?\d+(\.\d+)?$/.test(String(val).replace(/,/g, '').trim())
          ? n
          : val;
      })
    );
  });
  headers.forEach((h, i) => {
    ws.getColumn(i + 1).width = Math.max(14, Math.min(42, h.length + 8));
  });
  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}
