import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { getParseResult, startParse } from '../../../src/api/parse';
import { tError } from '../../../src/i18n';
import { createParsePoller, type PollerState } from '../../../src/parse/poller';
import { useUploadQueue } from '../../../src/stores';
import { Btn, COLORS } from '../../../src/ui';

export default function ParsingScreen() {
  const { t } = useTranslation();
  const { menuId } = useLocalSearchParams<{ menuId: string }>();
  const queue = useUploadQueue();
  const taskId = queue.parse[menuId]?.task_id;
  const [state, setState] = useState<PollerState>({
    status: 'running',
    progress: 0,
    background: false,
  });
  const [error, setError] = useState<string | null>(null);

  const poller = useMemo(
    () =>
      createParsePoller({
        fetchResult: getParseResult,
        onUpdate: (s) => {
          setState(s);
          if (s.background) queue.setParse(menuId, { background: true });
        },
      }),
    [menuId], // queue.setParse 为稳定引用，无需入依赖
  );

  useEffect(() => {
    if (taskId) poller.start(menuId, taskId);
    return () => poller.stop();
  }, [menuId, taskId, poller]);

  const onRetry = async () => {
    try {
      const { task_id } = await startParse(menuId);
      queue.setParse(menuId, { task_id, background: false });
      setError(null);
      setState({ status: 'running', progress: 0, background: false });
      poller.start(menuId, task_id);
    } catch (e) {
      setError(tError(e));
    }
  };

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('menu_capture.parsing.title') }} />

      {(state.status === 'running' || state.status === 'error') &&
        (state.background ? (
          <View style={styles.center}>
            <Text style={styles.title}>{t('menu_capture.parsing.background_title')}</Text>
            <Text style={styles.hint}>{t('menu_capture.parsing.background_hint')}</Text>
            <Btn label={t('menu_capture.parsing.back_to_list')} onPress={() => router.dismissTo('/')} />
          </View>
        ) : (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.title}>{t('menu_capture.parsing.running')}</Text>
            <Text style={styles.progress}>{state.progress}%</Text>
          </View>
        ))}

      {state.status === 'failed' && (
        <View style={styles.center}>
          <Text style={[styles.title, { color: COLORS.danger }]}>
            {t('menu_capture.parsing.failed_title')}
          </Text>
          {state.error ? <Text style={styles.hint}>{state.error}</Text> : null}
          {error ? <Text style={styles.hint}>{error}</Text> : null}
          <Btn label={t('menu_capture.parsing.retry_all')} onPress={() => void onRetry()} />
          <Btn kind="ghost" label={t('menu_capture.parsing.back_to_list')} onPress={() => router.dismissTo('/')} />
        </View>
      )}

      {state.status === 'done' && (
        <View style={styles.center}>
          <Text style={[styles.title, { color: COLORS.ok }]}>
            {t('menu_capture.parsing.done_title')}
          </Text>
          <Text style={styles.hint}>
            {t('menu_capture.parsing.dishes_found', { n: state.dishCount ?? 0 })}
          </Text>
          <Btn
            label={t('menu_capture.parsing.go_confirm')}
            onPress={() => router.replace(`/menus/${menuId}/confirm`)}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  title: { fontSize: 18, fontWeight: '700', color: COLORS.text },
  hint: { color: COLORS.sub, textAlign: 'center', lineHeight: 20 },
  progress: { fontSize: 28, fontWeight: '700', color: COLORS.primary },
});
