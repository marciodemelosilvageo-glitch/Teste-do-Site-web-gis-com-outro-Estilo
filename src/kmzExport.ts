import { zipSync, strToU8 } from 'fflate';
import { buildKmlDocument, downloadFile } from './utils';

export async function exportToKMZ(filename: string, rawFeatures: any[]): Promise<void> {
  if (!rawFeatures || rawFeatures.length === 0) {
    throw new Error('Sem feições para exportar em KMZ.');
  }

  const fullKML = buildKmlDocument(rawFeatures);

  const zipData = zipSync({
    'doc.kml': strToU8(fullKML)
  });

  downloadFile(filename, zipData, 'application/vnd.google-earth.kmz');
}
