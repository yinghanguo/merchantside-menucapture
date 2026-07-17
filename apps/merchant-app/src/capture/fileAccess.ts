import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import { ApiError, putBinary } from '../api/client';

// 平台差异收敛于此：web 走 fetch/Blob，native 走 expo-file-system
export async function fileSize(localUri: string): Promise<number> {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(localUri)).blob();
    return blob.size;
  }
  const info = await FileSystem.getInfoAsync(localUri, { size: true });
  if (!info.exists) throw new ApiError(0, 'menu_capture.error.generic');
  return info.size ?? 0;
}

export async function putFile(url: string, localUri: string): Promise<void> {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(localUri)).blob();
    await putBinary(url, blob);
    return;
  }
  const res = await FileSystem.uploadAsync(url, localUri, {
    httpMethod: 'PUT',
    headers: { 'content-type': 'application/octet-stream' },
  });
  if (res.status < 200 || res.status >= 300) {
    throw new ApiError(res.status, 'menu_capture.error.network');
  }
}

// 拍摄/导入的图片立即持久化到 app 私有目录（M1 验收：断网/杀进程不丢）
export async function persistLocalCopy(menuId: string, sourceUri: string): Promise<string> {
  if (Platform.OS === 'web') return sourceUri; // web 用 dataURI，本身随 store 持久化
  const dir = `${FileSystem.documentDirectory}menu-${menuId}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
  const dest = `${dir}${Date.now()}-${Math.floor(Math.random() * 1e6)}.jpg`;
  await FileSystem.copyAsync({ from: sourceUri, to: dest });
  return dest;
}
