import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { MenuListItemDto, SceneTag } from '@menu-capture/shared';
import { SCENE_TAGS } from '@menu-capture/shared';
import { createMenu, listMenus } from '../src/api/menus';
import { tError } from '../src/i18n';
import { LANGS, type Lang } from '../src/stores/session';
import { useSession, useUploadQueue } from '../src/stores';
import { Btn, COLORS, ErrorBanner, StatusChip } from '../src/ui';

export default function MenuListScreen() {
  const { t } = useTranslation();
  const { shopId, lang, switchShop, setLang } = useSession();
  const [menus, setMenus] = useState<MenuListItemDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showScene, setShowScene] = useState(false);

  const refresh = useCallback(() => {
    listMenus()
      .then((r) => {
        setMenus(r.menus);
        setError(null);
      })
      .catch((e) => setError(tError(e)));
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  // shopId 变化后刷新
  React.useEffect(() => {
    refresh();
  }, [shopId, refresh]);

  const onCreate = async (scene: SceneTag) => {
    setShowScene(false);
    try {
      const { menu_id } = await createMenu(scene);
      router.push(`/menus/${menu_id}/capture`);
    } catch (e) {
      setError(tError(e));
    }
  };

  const openMenu = (m: MenuListItemDto) => {
    const parseState = useUploadQueue.getState().parse[m.menu_id];
    if (m.status === 'draft') {
      const hasLocal = useUploadQueue.getState().pagesOf(m.menu_id).length > 0;
      router.push(`/menus/${m.menu_id}/${hasLocal ? 'pages' : 'capture'}`);
    } else if (m.status === 'parsing' && parseState?.task_id) {
      router.push(`/menus/${m.menu_id}/parsing`);
    } else {
      router.push(`/menus/${m.menu_id}/confirm`);
    }
  };

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('menu_capture.list.title') }} />
      <View style={styles.topBar}>
        <Pressable onPress={switchShop} style={styles.shopBtn} testID="shop-switcher">
          <Text style={styles.shopText}>
            {t('menu_capture.list.shop_label')}: {shopId}
          </Text>
        </Pressable>
        <View style={styles.langRow}>
          {LANGS.map((l: Lang) => (
            <Pressable key={l} onPress={() => setLang(l)} style={styles.langBtn}>
              <Text style={[styles.langText, l === lang && styles.langActive]}>{l}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <ErrorBanner message={error} />
      <FlatList
        data={menus}
        keyExtractor={(m) => m.menu_id}
        contentContainerStyle={{ paddingBottom: 96 }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t('menu_capture.list.empty_title')}</Text>
            <Text style={styles.emptyHint}>{t('menu_capture.list.empty_hint')}</Text>
            <View style={styles.sampleRow}>
              <View style={[styles.sampleCard, styles.sampleGood]}>
                <Text style={styles.sampleGoodTitle}>{t('menu_capture.list.sample_good_title')}</Text>
                <Text style={styles.sampleText}>{t('menu_capture.list.sample_good_1')}</Text>
                <Text style={styles.sampleText}>{t('menu_capture.list.sample_good_2')}</Text>
              </View>
              <View style={[styles.sampleCard, styles.sampleBad]}>
                <Text style={styles.sampleBadTitle}>{t('menu_capture.list.sample_bad_title')}</Text>
                <Text style={styles.sampleText}>{t('menu_capture.list.sample_bad_1')}</Text>
                <Text style={styles.sampleText}>{t('menu_capture.list.sample_bad_2')}</Text>
              </View>
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => openMenu(item)}>
            <View style={styles.cardHead}>
              <Text style={styles.sceneText}>{t(`menu_capture.scene.${item.scene_tag}`)}</Text>
              <StatusChip status={item.status} />
            </View>
            <Text style={styles.cardMeta}>
              {t('menu_capture.list.pages_n', { n: item.page_count })} ·{' '}
              {t('menu_capture.list.dishes_n', { n: item.dish_count })}
            </Text>
            {item.status === 'parsing' && (
              <Text style={styles.parsingHint}>{t('menu_capture.list.parse_in_progress')}</Text>
            )}
            {item.status === 'live' && item.live_at && (
              <Text style={styles.liveText}>
                {t('menu_capture.list.live_at', { date: item.live_at.slice(0, 10) })}
              </Text>
            )}
            {item.status === 'rejected' && (
              <Text style={styles.rejectText}>
                {item.reject_reason
                  ? `${t('menu_capture.list.reject_reason')}: ${t(item.reject_reason)} · `
                  : ''}
                {t('menu_capture.list.reedit')}
              </Text>
            )}
          </Pressable>
        )}
      />
      <View style={styles.footer}>
        {showScene ? (
          <View style={styles.sceneRow}>
            {SCENE_TAGS.map((s) => (
              <Btn key={s} small label={t(`menu_capture.scene.${s}`)} onPress={() => void onCreate(s)} />
            ))}
          </View>
        ) : (
          <Btn label={t('menu_capture.list.new_menu')} onPress={() => setShowScene(true)} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12 },
  topBar: { marginBottom: 8 },
  shopBtn: { paddingVertical: 6 },
  shopText: { color: COLORS.primary, fontWeight: '600' },
  langRow: { flexDirection: 'row', gap: 8 },
  langBtn: { paddingVertical: 2 },
  langText: { color: COLORS.sub, fontSize: 12 },
  langActive: { color: COLORS.primary, fontWeight: '700' },
  empty: { alignItems: 'center', marginTop: 64, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 17, fontWeight: '600', color: COLORS.text, marginBottom: 8 },
  emptyHint: { color: COLORS.sub, textAlign: 'center', lineHeight: 20 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  sceneText: { fontSize: 16, fontWeight: '600', color: COLORS.text },
  cardMeta: { color: COLORS.sub, fontSize: 13 },
  parsingHint: { color: COLORS.warn, fontSize: 13, marginTop: 4 },
  liveText: { color: COLORS.ok, fontSize: 13, marginTop: 4 },
  rejectText: { color: COLORS.danger, fontSize: 13, marginTop: 4 },
  sampleRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
  sampleCard: { borderRadius: 10, padding: 12, width: 150, borderWidth: 1 },
  sampleGood: { borderColor: COLORS.ok, backgroundColor: '#f0faf4' },
  sampleBad: { borderColor: COLORS.danger, backgroundColor: '#fdf1f0' },
  sampleGoodTitle: { color: COLORS.ok, fontWeight: '700', marginBottom: 6 },
  sampleBadTitle: { color: COLORS.danger, fontWeight: '700', marginBottom: 6 },
  sampleText: { color: COLORS.sub, fontSize: 12, lineHeight: 18 },
  footer: { position: 'absolute', left: 12, right: 12, bottom: 16 },
  sceneRow: { flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
});
