import React, { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { MenuDetailDto } from '@menu-capture/shared';
import { getMenu } from '../../../src/api/menus';
import { tError } from '../../../src/i18n';
import { COLORS, ErrorBanner, StatusChip } from '../../../src/ui';

// Batch 3 交付完整确认与编辑页；本批为解析结果只读预览（承接 M2 完成态）
export default function ConfirmPlaceholderScreen() {
  const { t } = useTranslation();
  const { menuId } = useLocalSearchParams<{ menuId: string }>();
  const [menu, setMenu] = useState<MenuDetailDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getMenu(menuId)
        .then((m) => {
          setMenu(m);
          setError(null);
        })
        .catch((e) => setError(tError(e)));
    }, [menuId]),
  );

  const dishes = (menu?.dishes ?? []).filter((d) => !d.is_deleted);
  const needConfirm = dishes.filter((d) => d.confirm_status === 'need_confirm').length;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('menu_capture.confirm.title') }} />
      <ErrorBanner message={error} />
      {menu && (
        <View style={styles.head}>
          <View style={styles.headRow}>
            <Text style={styles.headLabel}>{t('menu_capture.confirm.status_label')}</Text>
            <StatusChip status={menu.status} />
          </View>
          {menu.status === 'rejected' && menu.reject_reason && (
            <Text style={styles.rejectText}>{t(menu.reject_reason)}</Text>
          )}
          <Text style={styles.meta}>
            {t('menu_capture.confirm.dish_count', { n: dishes.length })}
            {needConfirm > 0 &&
              ` · ${t('menu_capture.confirm.need_confirm_count', { n: needConfirm })}`}
          </Text>
          <Text style={styles.hint}>{t('menu_capture.confirm.batch3_hint')}</Text>
        </View>
      )}
      <FlatList
        data={dishes}
        keyExtractor={(d) => d.dish_id}
        renderItem={({ item: d }) => (
          <View style={styles.dishRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.dishName}>{d.name_original}</Text>
              {d.name_zh ? <Text style={styles.dishZh}>{d.name_zh}</Text> : null}
            </View>
            <Text style={styles.dishPrice}>
              {d.prices[0]?.amount != null
                ? `${d.prices[0].amount} ${d.prices[0].currency}`
                : (d.prices[0]?.price_type ?? '')}
            </Text>
            {d.confirm_status === 'need_confirm' && <View style={styles.dot} />}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12 },
  head: { backgroundColor: COLORS.card, borderRadius: 10, padding: 14, marginBottom: 10 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headLabel: { color: COLORS.sub },
  rejectText: { color: COLORS.danger, marginTop: 6 },
  meta: { color: COLORS.text, fontWeight: '600', marginTop: 8 },
  hint: { color: COLORS.sub, fontSize: 12, marginTop: 6, lineHeight: 18 },
  dishRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: 8,
    padding: 12,
    marginBottom: 6,
    gap: 8,
  },
  dishName: { color: COLORS.text, fontWeight: '500' },
  dishZh: { color: COLORS.sub, fontSize: 12, marginTop: 2 },
  dishPrice: { color: COLORS.text, fontWeight: '600' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.warn },
});
