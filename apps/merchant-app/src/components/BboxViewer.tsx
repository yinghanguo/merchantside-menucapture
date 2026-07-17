import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { DishItemDto, MenuPageDto } from '@menu-capture/shared';
import { API_BASE } from '../constants';
import { COLORS } from '../ui';

// M3 图文联动：菜品行 ↔ 原图 bbox 双向高亮。bbox 为 0~1 相对坐标，
// 图片以 stretch 充满容器使百分比定位与坐标一一对应。
export function BboxViewer({
  pages,
  dishes,
  selectedId,
  activePageId,
  onSelectDish,
  onPageChange,
}: {
  pages: MenuPageDto[];
  dishes: DishItemDto[];
  selectedId: string | null;
  activePageId: string | null;
  onSelectDish(dishId: string): void;
  onPageChange(pageId: string): void;
}) {
  const { t } = useTranslation();
  const page = pages.find((p) => p.page_id === activePageId) ?? pages[0];
  if (!page) return null;

  const imageUrl = `${API_BASE}${page.enhanced_image_url ?? page.raw_image_url ?? ''}`;
  const overlays = dishes.filter((d) => !d.is_deleted && d.page_id === page.page_id && d.bbox);

  return (
    <View>
      {pages.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
          {pages.map((p) => (
            <Pressable
              key={p.page_id}
              onPress={() => onPageChange(p.page_id)}
              style={[styles.pageChip, p.page_id === page.page_id && styles.pageChipActive]}
            >
              <Text
                style={[
                  styles.pageChipText,
                  p.page_id === page.page_id && styles.pageChipTextActive,
                ]}
              >
                {t('menu_capture.confirm.page_n', { n: p.page_index })}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <View style={styles.canvas}>
        <Image source={{ uri: imageUrl }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
        {overlays.map((d) => {
          const b = d.bbox!;
          const selected = d.dish_id === selectedId;
          return (
            <Pressable
              key={d.dish_id}
              onPress={() => onSelectDish(d.dish_id)}
              testID={`bbox-${d.dish_id}`}
              style={[
                styles.bbox,
                {
                  left: `${b.x * 100}%`,
                  top: `${b.y * 100}%`,
                  width: `${b.w * 100}%`,
                  height: `${Math.max(b.h * 100, 3)}%`,
                },
                selected && styles.bboxSelected,
              ]}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chipsRow: { flexGrow: 0, marginBottom: 6 },
  pageChip: {
    backgroundColor: '#eee',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginRight: 6,
  },
  pageChipActive: { backgroundColor: COLORS.primary },
  pageChipText: { fontSize: 12, color: COLORS.sub },
  pageChipTextActive: { color: '#fff', fontWeight: '600' },
  canvas: {
    width: '100%',
    aspectRatio: 3 / 4,
    maxHeight: 300,
    alignSelf: 'center',
    backgroundColor: '#eee',
    borderRadius: 8,
    overflow: 'hidden',
  },
  bbox: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: 'rgba(255,102,51,0.45)',
    borderRadius: 2,
  },
  bboxSelected: {
    borderWidth: 2,
    borderColor: COLORS.primary,
    backgroundColor: 'rgba(255,102,51,0.18)',
  },
});
