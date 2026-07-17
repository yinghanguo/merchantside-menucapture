import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { DishItemDto, PriceType } from '@menu-capture/shared';
import { CATEGORY_STD, PRICE_TYPES } from '@menu-capture/shared';
import { COLORS } from '../ui';

export interface PriceDraft {
  amount: string; // 输入态为字符串，提交时转 number
  currency: string;
  spec: string;
  price_type: PriceType;
}

export interface DishFormValue {
  name_original: string;
  name_zh: string;
  name_en: string;
  description: string;
  category_std: string | null;
  prices: PriceDraft[];
}

export const emptyFormValue = (): DishFormValue => ({
  name_original: '',
  name_zh: '',
  name_en: '',
  description: '',
  category_std: null,
  prices: [{ amount: '', currency: 'JPY', spec: 'regular', price_type: 'fixed' }],
});

export const toFormValue = (d: DishItemDto): DishFormValue => ({
  name_original: d.name_original,
  name_zh: d.name_zh ?? '',
  name_en: d.name_en ?? '',
  description: d.description ?? '',
  category_std: d.category_std,
  prices: d.prices.length
    ? d.prices.map((p) => ({
        amount: p.amount == null ? '' : String(p.amount),
        currency: p.currency,
        spec: p.spec,
        price_type: p.price_type,
      }))
    : emptyFormValue().prices,
});

// 转 PATCH/POST body；空串转 null，价格按 price_type 规范化
export const toDishBody = (v: DishFormValue): Record<string, unknown> => ({
  name_original: v.name_original.trim(),
  name_zh: v.name_zh.trim() || null,
  name_en: v.name_en.trim() || null,
  description: v.description.trim() || null,
  category_std: v.category_std,
  prices: v.prices
    .filter((p) => p.price_type !== 'fixed' || p.amount.trim() !== '')
    .map((p) => ({
      amount: p.price_type === 'fixed' ? Number(p.amount) : null,
      currency: p.currency.trim().toUpperCase() || 'JPY',
      spec: p.spec.trim() || 'regular',
      price_type: p.price_type,
    })),
});

export function DishForm({
  value,
  onChange,
}: {
  value: DishFormValue;
  onChange(v: DishFormValue): void;
}) {
  const { t } = useTranslation();
  const set = (patch: Partial<DishFormValue>) => onChange({ ...value, ...patch });
  const setPrice = (i: number, patch: Partial<PriceDraft>) => {
    const prices = value.prices.map((p, j) => (j === i ? { ...p, ...patch } : p));
    set({ prices });
  };

  const field = (labelKey: string, key: 'name_original' | 'name_zh' | 'name_en' | 'description') => (
    <View style={styles.field}>
      <Text style={styles.label}>{t(labelKey)}</Text>
      <TextInput
        style={styles.input}
        value={value[key]}
        onChangeText={(text) => set({ [key]: text } as Partial<DishFormValue>)}
        testID={`dish-form-${key}`}
      />
    </View>
  );

  return (
    <ScrollView style={{ maxHeight: 420 }}>
      {field('menu_capture.confirm.field_name_original', 'name_original')}
      {field('menu_capture.confirm.field_name_zh', 'name_zh')}
      {field('menu_capture.confirm.field_name_en', 'name_en')}
      {field('menu_capture.confirm.field_desc', 'description')}

      <Text style={styles.label}>{t('menu_capture.confirm.field_category')}</Text>
      <View style={styles.chipsWrap}>
        {CATEGORY_STD.map((c) => (
          <Pressable
            key={c}
            onPress={() => set({ category_std: value.category_std === c ? null : c })}
            style={[styles.chip, value.category_std === c && styles.chipActive]}
          >
            <Text style={[styles.chipText, value.category_std === c && styles.chipTextActive]}>
              {c}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>{t('menu_capture.confirm.field_prices')}</Text>
      {value.prices.map((p, i) => (
        <View key={i} style={styles.priceRow}>
          <TextInput
            style={[styles.input, styles.priceInput]}
            placeholder={t('menu_capture.confirm.price_amount')}
            value={p.amount}
            keyboardType="numeric"
            editable={p.price_type === 'fixed'}
            onChangeText={(text) => setPrice(i, { amount: text.replace(/[^0-9.]/g, '') })}
          />
          <TextInput
            style={[styles.input, styles.currencyInput]}
            value={p.currency}
            maxLength={3}
            autoCapitalize="characters"
            onChangeText={(text) => setPrice(i, { currency: text })}
          />
          <TextInput
            style={[styles.input, styles.specInput]}
            placeholder={t('menu_capture.confirm.price_spec')}
            value={p.spec}
            onChangeText={(text) => setPrice(i, { spec: text })}
          />
          <Pressable
            style={styles.typeBtn}
            onPress={() => {
              const next =
                PRICE_TYPES[(PRICE_TYPES.indexOf(p.price_type) + 1) % PRICE_TYPES.length];
              setPrice(i, { price_type: next, amount: next === 'fixed' ? p.amount : '' });
            }}
          >
            <Text style={styles.typeText}>{t(`menu_capture.confirm.price_type_${p.price_type}`)}</Text>
          </Pressable>
          {value.prices.length > 1 && (
            <Pressable onPress={() => set({ prices: value.prices.filter((_, j) => j !== i) })}>
              <Text style={styles.removeText}>{t('menu_capture.confirm.remove')}</Text>
            </Pressable>
          )}
        </View>
      ))}
      <Pressable
        onPress={() =>
          set({
            prices: [
              ...value.prices,
              { amount: '', currency: value.prices[0]?.currency ?? 'JPY', spec: '', price_type: 'fixed' },
            ],
          })
        }
      >
        <Text style={styles.addPrice}>{t('menu_capture.confirm.add_price')}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: 10 },
  label: { color: COLORS.sub, fontSize: 12, marginBottom: 4, marginTop: 6 },
  input: {
    backgroundColor: '#f2f2f2',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: COLORS.text,
  },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  chip: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: '#f0f0f0',
  },
  chipActive: { backgroundColor: COLORS.primary },
  chipText: { fontSize: 12, color: COLORS.sub },
  chipTextActive: { color: '#fff', fontWeight: '600' },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  priceInput: { width: 90 },
  currencyInput: { width: 60 },
  specInput: { flex: 1 },
  typeBtn: { backgroundColor: '#eee', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 8 },
  typeText: { fontSize: 12, color: COLORS.text },
  removeText: { color: COLORS.danger, fontSize: 12, padding: 4 },
  addPrice: { color: COLORS.primary, fontSize: 13, paddingVertical: 6 },
});
