import React, { useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useTranslation } from 'react-i18next';
import { MAX_MENU_PAGES } from '@menu-capture/shared';
import { persistLocalCopy } from '../../../src/capture/fileAccess';
import { pickAlbumImages, pickPdfPages } from '../../../src/capture/importers';
import { mockShotUri } from '../../../src/capture/mockShot';
import { CAMERA_CAPTURE_LIMIT } from '../../../src/constants';
import { useUploadQueue } from '../../../src/stores';
import type { PageSource } from '../../../src/stores/uploadQueue';
import { Btn, COLORS, ErrorBanner } from '../../../src/ui';

export default function CaptureScreen() {
  const { t } = useTranslation();
  const { menuId, retake } = useLocalSearchParams<{ menuId: string; retake?: string }>();
  const queue = useUploadQueue();
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [notice, setNotice] = useState<string | null>(null);

  const pages = queue.pagesOf(menuId);
  const cameraCount = queue.cameraCountOf(menuId);
  const retakeEntry = retake ? queue.entries[retake] : undefined;

  const addOne = async (sourceUri: string, source: PageSource): Promise<boolean> => {
    const localUri = await persistLocalCopy(menuId, sourceUri);
    if (retakeEntry) {
      queue.retake(retakeEntry.local_id, localUri, source);
      router.back();
      return true;
    }
    const r = queue.addPage(menuId, localUri, source);
    if (!r.ok) {
      setNotice(
        r.reason === 'camera_limit'
          ? t('menu_capture.capture.camera_limit_hit', { max: CAMERA_CAPTURE_LIMIT })
          : t('menu_capture.capture.page_limit_hit', { max: MAX_MENU_PAGES }),
      );
      return false;
    }
    setNotice(null);
    return true;
  };

  const onShoot = async () => {
    try {
      const photo = await cameraRef.current?.takePictureAsync({ quality: 0.7 });
      if (photo?.uri) await addOne(photo.uri, 'camera');
    } catch {
      setNotice(t('menu_capture.error.generic'));
    }
  };

  const onMockShoot = async () => {
    const uri = await mockShotUri(pages.length + 1);
    await addOne(uri, 'mock');
  };

  const onAlbum = async () => {
    const uris = await pickAlbumImages();
    for (const uri of uris) {
      if (!(await addOne(uri, 'album'))) break;
    }
  };

  const onPdf = async () => {
    const r = await pickPdfPages();
    if (r.unsupported) {
      setNotice(t('menu_capture.capture.pdf_native_only'));
      return;
    }
    if (r.truncated) setNotice(t('menu_capture.capture.pdf_truncated', { max: MAX_MENU_PAGES }));
    for (const uri of r.uris) {
      if (!(await addOne(uri, 'pdf'))) break;
    }
  };

  const nativeCamera = Platform.OS !== 'web';

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('menu_capture.capture.title') }} />
      {retakeEntry && (
        <Text style={styles.retakeHint}>
          {t('menu_capture.capture.retake_hint', { n: retakeEntry.page_index })}
        </Text>
      )}
      <ErrorBanner message={notice} />

      <View style={styles.preview}>
        {nativeCamera ? (
          permission?.granted ? (
            <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
          ) : (
            <View style={styles.permissionBox}>
              <Text style={styles.hintText}>{t('menu_capture.capture.camera_permission')}</Text>
              <Btn label={t('menu_capture.capture.grant')} onPress={() => void requestPermission()} />
            </View>
          )
        ) : (
          <View style={styles.permissionBox}>
            <Text style={styles.hintText}>{t('menu_capture.capture.web_camera_hint')}</Text>
          </View>
        )}
      </View>

      <Text style={styles.counter}>
        📷 {cameraCount}/{CAMERA_CAPTURE_LIMIT} · Σ {pages.length}/{MAX_MENU_PAGES}
      </Text>

      <View style={styles.actions}>
        {nativeCamera && permission?.granted && (
          <Btn label={t('menu_capture.capture.shoot')} onPress={() => void onShoot()} />
        )}
        <Btn label={t('menu_capture.capture.mock_shoot')} kind="ghost" onPress={() => void onMockShoot()} />
        <Btn label={t('menu_capture.capture.album')} kind="ghost" onPress={() => void onAlbum()} />
        <Btn label={t('menu_capture.capture.pdf')} kind="ghost" onPress={() => void onPdf()} />
      </View>
      <Btn
        label={t('menu_capture.capture.done_n', { n: pages.length })}
        disabled={pages.length === 0}
        onPress={() => router.replace(`/menus/${menuId}/pages`)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12, gap: 10 },
  retakeHint: { color: COLORS.warn, fontSize: 13 },
  preview: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#222',
    minHeight: 240,
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  hintText: { color: '#ddd', textAlign: 'center' },
  counter: { textAlign: 'center', color: COLORS.sub },
  actions: { flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' },
});
