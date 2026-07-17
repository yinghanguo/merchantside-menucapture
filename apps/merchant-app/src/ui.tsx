import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MenuStatus } from '@menu-capture/shared';
import { useTranslation } from 'react-i18next';

export const COLORS = {
  primary: '#ff6633',
  bg: '#f6f6f6',
  card: '#ffffff',
  text: '#222222',
  sub: '#888888',
  danger: '#d0342c',
  ok: '#2e9e5b',
  warn: '#e6a23c',
};

const STATUS_COLOR: Record<MenuStatus, string> = {
  draft: COLORS.sub,
  parsing: COLORS.warn,
  pending_confirm: COLORS.primary,
  reviewing: COLORS.warn,
  live: COLORS.ok,
  rejected: COLORS.danger,
};

export function StatusChip({ status }: { status: MenuStatus }) {
  const { t } = useTranslation();
  // M4：未知状态兜底——不认识的状态显示原文灰底，不留空白
  const color = STATUS_COLOR[status] ?? COLORS.sub;
  return (
    <View style={[styles.chip, { backgroundColor: color }]}>
      <Text style={styles.chipText}>{t(`menu_capture.status.${status}`, { defaultValue: status })}</Text>
    </View>
  );
}

export function Btn({
  label,
  onPress,
  kind = 'primary',
  disabled,
  small,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  small?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        small && styles.btnSmall,
        kind === 'ghost' && styles.btnGhost,
        kind === 'danger' && styles.btnDanger,
        (disabled || pressed) && { opacity: 0.5 },
      ]}
    >
      <Text
        style={[
          styles.btnText,
          small && { fontSize: 12 },
          kind === 'ghost' && { color: COLORS.text },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.errorBanner}>
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  chipText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  btn: {
    backgroundColor: COLORS.primary,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  btnSmall: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 6 },
  btnGhost: { backgroundColor: '#eeeeee' },
  btnDanger: { backgroundColor: COLORS.danger },
  btnText: { color: '#fff', fontWeight: '600' },
  errorBanner: {
    backgroundColor: '#fdecea',
    borderRadius: 6,
    padding: 10,
    marginVertical: 8,
  },
  errorText: { color: COLORS.danger, fontSize: 13 },
});
