export interface ToolsetDefinition {
  id: string;
  label: string;
  description: string;
}

export const CIVIL3D_TOOLSETS: ToolsetDefinition[] = [
  { id: 'drawing', label: 'Dibujo y Auditoría', description: 'Información del .dwg, salud, validación y guardado.' },
  { id: 'surfaces', label: 'Superficies y Topografía', description: 'TIN desde puntos, breaklines, contornos, comparación y volúmenes.' },
  { id: 'cogo', label: 'Puntos COGO', description: 'Consulta de puntos, grupos y formatos de archivo (PENZD).' },
  { id: 'alignments', label: 'Alineamientos', description: 'Lectura, creación desde polilíneas y desfases.' },
  { id: 'profiles', label: 'Perfiles y Rasantes', description: 'Perfiles de terreno natural (EG) y perfiles ajustados/balanceados (FG).' },
  { id: 'corridors', label: 'Secciones y Corredores', description: 'Ensamblajes típicos, subensamblajes y corredores.' },
  { id: 'pipes', label: 'Redes de Tuberías', description: 'Lectura y edición de redes de gravedad.' },
  { id: 'quantity', label: 'Cantidades y Exportación', description: 'Cómputos, LandXML, estilos y catálogos del dibujo.' },
];

export function classifyToolToToolset(name: string, description = ''): string {
  const s = `${name} ${description}`.toLowerCase();
  if (s.includes('pipe') || s.includes('network') || s.includes('tuber')) return 'pipes';
  if (s.includes('corridor') || s.includes('assembly') || s.includes('subassembly') || s.includes('corredor') || s.includes('seccion')) return 'corridors';
  if (s.includes('profile') || s.includes('rasante') || s.includes('balanced')) return 'profiles';
  if (s.includes('alignment') || s.includes('polyline') || s.includes('alineamiento')) return 'alignments';
  if (s.includes('surface') || s.includes('cut.fill') || s.includes('cut_fill') || s.includes('breakline') || s.includes('boundary') || s.includes('superficie')) return 'surfaces';
  if (s.includes('cogo') || s.includes('point_file') || s.includes('point file')) return 'cogo';
  if (s.includes('quantity') || s.includes('landxml') || s.includes('style') || s.includes('catalog') || s.includes('takeoff')) return 'quantity';
  return 'drawing';
}
