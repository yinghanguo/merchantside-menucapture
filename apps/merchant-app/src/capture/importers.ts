import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { MAX_MENU_PAGES } from '@menu-capture/shared';

// 相册多选导入（M1）
export async function pickAlbumImages(): Promise<string[]> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    quality: 0.7,
    selectionLimit: MAX_MENU_PAGES,
  });
  if (res.canceled) return [];
  return res.assets.map((a) => a.uri);
}

export interface PdfImportResult {
  uris: string[];
  truncated: boolean;
  unsupported?: boolean;
}

// PDF 逐页转图（B2：react-native-pdf-thumbnail，需 dev build；web/Expo Go 不可用）
export async function pickPdfPages(): Promise<PdfImportResult> {
  if (Platform.OS === 'web') return { uris: [], truncated: false, unsupported: true };
  const doc = await DocumentPicker.getDocumentAsync({ type: 'application/pdf' });
  if (doc.canceled || !doc.assets?.[0]) return { uris: [], truncated: false };
  let PdfThumbnail: {
    generateAllPages(uri: string, quality?: number): Promise<{ uri: string }[]>;
  };
  try {
    // 原生模块缺失（如 Expo Go）时优雅降级
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    PdfThumbnail = require('react-native-pdf-thumbnail').default;
  } catch {
    return { uris: [], truncated: false, unsupported: true };
  }
  const pages = await PdfThumbnail.generateAllPages(doc.assets[0].uri, 85);
  const truncated = pages.length > MAX_MENU_PAGES;
  return { uris: pages.slice(0, MAX_MENU_PAGES).map((p) => p.uri), truncated };
}
