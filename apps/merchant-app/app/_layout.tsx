import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import '../src/i18n';
import { bootstrapStores, useSession } from '../src/stores';
import { COLORS } from '../src/ui';

export default function RootLayout() {
  const lang = useSession((s) => s.lang);
  const { i18n } = useTranslation();

  useEffect(() => {
    bootstrapStores();
  }, []);

  useEffect(() => {
    void i18n.changeLanguage(lang);
  }, [lang, i18n]);

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerTintColor: COLORS.text,
          headerTitleStyle: { fontWeight: '600' },
          contentStyle: { backgroundColor: COLORS.bg },
        }}
      />
    </>
  );
}
