import React, { useMemo, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ALGO_SCENARIOS } from '@menu-capture/shared';
import { completePage, deletePage, presignPage } from '../../../src/api/pages';
import { startParse } from '../../../src/api/parse';
import { fileSize, putFile } from '../../../src/capture/fileAccess';
import { API_BASE } from '../../../src/constants';
import { tError } from '../../../src/i18n';
import { useUploadQueue } from '../../../src/stores';
import type { PageEntry } from '../../../src/stores/uploadQueue';
import { runQueue } from '../../../src/upload/uploader';
import { Btn, COLORS, ErrorBanner } from '../../../src/ui';

export default function PagesScreen() {
  const { t } = useTranslation();
  const { menuId } = useLocalSearchParams<{ menuId: string }>();
  const queue = useUploadQueue();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scenario, setScenario] = useState<string>('normal');
  const [showEnhanced, setShowEnhanced] = useState<Record<string, boolean>>({});

  const pages = queue.pagesOf(menuId);
  const readyCount = pages.filter((p) => p.status === 'ready').length;
  const allCaptured = pages.every((p) => p.status === 'captured');
  const allReady = pages.length > 0 && readyCount === pages.length;

  const uploaderDeps = useMemo(
    () => ({
      store: useUploadQueue,
      presign: presignPage,
      putFile,
      complete: completePage,
      fileSize,
    }),
    [],
  );

  const onStartUpload = async () => {
    setBusy(true);
    setError(null);
    try {
      await runQueue(uploaderDeps, menuId);
    } catch (e) {
      setError(tError(e));
    } finally {
      setBusy(false);
    }
  };

  const onDelete = async (p: PageEntry) => {
    try {
      // 已在服务端占位的页走 B7 契约删除；纯本地页直接移除
      if (p.page_id && p.status !== 'captured') await deletePage(menuId, p.page_id);
      queue.removeLocal(p.local_id);
    } catch (e) {
      setError(tError(e));
    }
  };

  const onParse = async () => {
    setBusy(true);
    setError(null);
    try {
      const { task_id } = await startParse(menuId, {
        scenario: scenario === 'normal' ? undefined : scenario,
      });
      queue.setParse(menuId, { task_id, background: false });
      router.replace(`/menus/${menuId}/parsing`);
    } catch (e) {
      setError(tError(e));
    } finally {
      setBusy(false);
    }
  };

  const thumbSource = (p: PageEntry) =>
    p.status === 'ready' && showEnhanced[p.local_id] && p.enhanced_url
      ? { uri: `${API_BASE}${p.enhanced_url}` }
      : { uri: p.local_uri };

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('menu_capture.pages.title') }} />
      <ErrorBanner message={error} />
      <Text style={styles.summary}>
        {t('menu_capture.pages.ready_summary', { ready: readyCount, total: pages.length })}
      </Text>
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            { width: `${pages.length ? (readyCount / pages.length) * 100 : 0}%` },
          ]}
        />
      </View>

      <FlatList
        data={pages}
        keyExtractor={(p) => p.local_id}
        contentContainerStyle={{ paddingBottom: 140 }}
        ListEmptyComponent={<Text style={styles.emptyText}>{t('menu_capture.pages.empty')}</Text>}
        renderItem={({ item: p }) => (
          <View style={styles.row} testID={`page-row-${p.page_index}`}>
            <Image source={thumbSource(p)} style={styles.thumb} resizeMode="cover" />
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle}>
                P{p.page_index} · {t(`menu_capture.pages.status.${p.status}`)}
                {p.attempts > 0 && ` · ${t('menu_capture.pages.attempts', { n: p.attempts })}`}
              </Text>
              {p.status === 'quality_failed' && (
                <Text style={styles.failText}>{t('menu_capture.pages.quality_failed_reason')}</Text>
              )}
              {p.status === 'upload_failed' && (
                <Text style={styles.failText}>{t('menu_capture.pages.upload_failed_hint')}</Text>
              )}
              <View style={styles.rowActions}>
                {(p.status === 'quality_failed' || p.status === 'upload_failed' || p.status === 'ready') && (
                  <Btn
                    small
                    kind="ghost"
                    label={t('menu_capture.pages.retake')}
                    onPress={() => router.push(`/menus/${menuId}/capture?retake=${p.local_id}`)}
                  />
                )}
                {p.status === 'ready' && p.enhanced_url && (
                  <Btn
                    small
                    kind="ghost"
                    label={
                      showEnhanced[p.local_id]
                        ? t('menu_capture.pages.show_raw')
                        : t('menu_capture.pages.show_enhanced')
                    }
                    onPress={() =>
                      setShowEnhanced((s) => ({ ...s, [p.local_id]: !s[p.local_id] }))
                    }
                  />
                )}
                {allCaptured && (
                  <>
                    <Btn small kind="ghost" label={t('menu_capture.pages.move_up')} onPress={() => queue.move(menuId, p.local_id, -1)} />
                    <Btn small kind="ghost" label={t('menu_capture.pages.move_down')} onPress={() => queue.move(menuId, p.local_id, 1)} />
                  </>
                )}
                <Btn small kind="danger" label={t('menu_capture.common.delete')} onPress={() => void onDelete(p)} />
              </View>
            </View>
          </View>
        )}
      />

      <View style={styles.footer}>
        <View style={styles.scenarioRow}>
          <Text style={styles.scenarioLabel}>{t('menu_capture.pages.scenario_label')}:</Text>
          {ALGO_SCENARIOS.map((s) => (
            <Pressable key={s} onPress={() => setScenario(s)}>
              <Text style={[styles.scenarioItem, s === scenario && styles.scenarioActive]}>{s}</Text>
            </Pressable>
          ))}
        </View>
        {!allReady && (
          <Btn
            label={busy ? t('menu_capture.pages.uploading') : t('menu_capture.pages.start_upload')}
            disabled={busy || pages.length === 0 || pages.every((p) => p.status === 'ready')}
            onPress={() => void onStartUpload()}
          />
        )}
        {allReady ? (
          <Btn label={t('menu_capture.pages.start_parse')} disabled={busy} onPress={() => void onParse()} />
        ) : (
          <Text style={styles.parseHint}>{t('menu_capture.pages.parse_hint_not_ready')}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12 },
  summary: { color: COLORS.text, fontWeight: '600', marginBottom: 6 },
  progressTrack: { height: 6, backgroundColor: '#e5e5e5', borderRadius: 3, marginBottom: 10 },
  progressFill: { height: 6, backgroundColor: COLORS.ok, borderRadius: 3 },
  emptyText: { color: COLORS.sub, textAlign: 'center', marginTop: 48 },
  row: {
    flexDirection: 'row',
    backgroundColor: COLORS.card,
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    gap: 10,
  },
  thumb: { width: 64, height: 84, borderRadius: 6, backgroundColor: '#eee' },
  rowBody: { flex: 1 },
  rowTitle: { fontWeight: '600', color: COLORS.text, marginBottom: 4 },
  failText: { color: COLORS.danger, fontSize: 12, marginBottom: 4 },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  footer: { position: 'absolute', left: 12, right: 12, bottom: 16, gap: 8 },
  scenarioRow: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  scenarioLabel: { color: COLORS.sub, fontSize: 12 },
  scenarioItem: { color: COLORS.sub, fontSize: 12, padding: 4 },
  scenarioActive: { color: COLORS.primary, fontWeight: '700' },
  parseHint: { textAlign: 'center', color: COLORS.sub, fontSize: 12 },
});
