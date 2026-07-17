import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { DishItemDto, MenuDetailDto } from '@menu-capture/shared';
import { getMenu, submitMenu } from '../../../src/api/menus';
import { addDish, MergeResult, patchDish, SplitResult } from '../../../src/api/dishes';
import {
  DishForm,
  DishFormValue,
  emptyFormValue,
  toDishBody,
  toFormValue,
} from '../../../src/components/DishForm';
import { BboxViewer } from '../../../src/components/BboxViewer';
import { ApiError } from '../../../src/api/client';
import { tError } from '../../../src/i18n';
import { Btn, COLORS, ErrorBanner, StatusChip } from '../../../src/ui';

interface UndoAction {
  run(): Promise<void>;
}

type Row =
  | { kind: 'header'; key: string; label: string; onPress?: () => void; hint?: string }
  | { kind: 'dish'; key: string; d: DishItemDto };

const EDITABLE_STATUSES = ['pending_confirm', 'rejected', 'draft'];

export default function ConfirmScreen() {
  const { t } = useTranslation();
  const { menuId } = useLocalSearchParams<{ menuId: string }>();
  const [menu, setMenu] = useState<MenuDetailDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [autoCollapsed, setAutoCollapsed] = useState(true);
  const [showRemoved, setShowRemoved] = useState(false);
  const [mergeMode, setMergeMode] = useState(false);
  const [mergePicks, setMergePicks] = useState<string[]>([]);
  const [editTarget, setEditTarget] = useState<DishItemDto | 'add' | null>(null);
  const [splitTarget, setSplitTarget] = useState<DishItemDto | null>(null);
  const [formValue, setFormValue] = useState<DishFormValue>(emptyFormValue());
  const [splitB, setSplitB] = useState<DishFormValue>(emptyFormValue());
  const [submitDialog, setSubmitDialog] = useState(false);
  const [busy, setBusy] = useState(false);

  // M3：合并/拆分/非菜品的本地撤销栈（提交前有效）
  const undoStack = useRef<UndoAction[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const listRef = useRef<FlatList<Row>>(null);

  const refresh = useCallback(async () => {
    try {
      const m = await getMenu(menuId);
      setMenu(m);
      setError(null);
      setActivePageId((cur) => cur ?? m.pages[0]?.page_id ?? null);
    } catch (e) {
      setError(tError(e));
    }
  }, [menuId]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  // 审核中自动轮询，机审出结果后界面自动更新
  useEffect(() => {
    if (menu?.status !== 'reviewing') return;
    const timer = setInterval(() => void refresh(), 2000);
    return () => clearInterval(timer);
  }, [menu?.status, refresh]);

  const dishes = menu?.dishes ?? [];
  const alive = dishes.filter((d) => !d.is_deleted);
  const needList = alive.filter((d) => d.confirm_status === 'need_confirm');
  const autoList = alive.filter((d) => d.confirm_status !== 'need_confirm');
  const removedList = dishes.filter((d) => d.is_deleted);
  const editable = EDITABLE_STATUSES.includes(menu?.status ?? '');

  const rows: Row[] = useMemo(() => {
    const r: Row[] = [];
    if (needList.length > 0) {
      r.push({
        kind: 'header',
        key: 'h-need',
        label: t('menu_capture.confirm.section_need', { n: needList.length }),
      });
      needList.forEach((d) => r.push({ kind: 'dish', key: d.dish_id, d }));
    }
    r.push({
      kind: 'header',
      key: 'h-auto',
      label: t('menu_capture.confirm.section_auto', { n: autoList.length }),
      onPress: () => setAutoCollapsed((v) => !v),
      hint: autoCollapsed ? t('menu_capture.confirm.expand') : t('menu_capture.confirm.collapse'),
    });
    if (!autoCollapsed) autoList.forEach((d) => r.push({ kind: 'dish', key: d.dish_id, d }));
    if (removedList.length > 0) {
      r.push({
        kind: 'header',
        key: 'h-removed',
        label: showRemoved
          ? t('menu_capture.confirm.hide_removed')
          : t('menu_capture.confirm.show_removed', { n: removedList.length }),
        onPress: () => setShowRemoved((v) => !v),
      });
      if (showRemoved) removedList.forEach((d) => r.push({ kind: 'dish', key: d.dish_id, d }));
    }
    return r;
  }, [needList, autoList, removedList, autoCollapsed, showRemoved, t]);

  const pushUndo = (action: UndoAction) => {
    undoStack.current.push(action);
    setUndoCount(undoStack.current.length);
  };

  const mutate = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(tError(e));
    } finally {
      setBusy(false);
    }
  };

  const selectDish = (dishId: string) => {
    setSelectedId(dishId);
    const d = dishes.find((x) => x.dish_id === dishId);
    if (d?.page_id) setActivePageId(d.page_id);
    const idx = rows.findIndex((r) => r.kind === 'dish' && r.d.dish_id === dishId);
    if (idx >= 0) {
      try {
        listRef.current?.scrollToIndex({ index: idx, viewPosition: 0.3 });
      } catch {
        // 尺寸未知时滚动尽力而为
      }
    }
  };

  const onConfirmItem = (d: DishItemDto) =>
    mutate(async () => {
      await patchDish(menuId, d.dish_id, { op: 'update', confirm_status: 'confirmed' });
    });

  const onNotDish = (d: DishItemDto) =>
    mutate(async () => {
      await patchDish(menuId, d.dish_id, { op: 'not_dish' });
      pushUndo({ run: async () => void (await patchDish(menuId, d.dish_id, { op: 'restore' })) });
    });

  const onRestore = (d: DishItemDto) =>
    mutate(async () => {
      await patchDish(menuId, d.dish_id, { op: 'restore' });
    });

  const onMergeDo = () =>
    mutate(async () => {
      if (mergePicks.length < 2) {
        setNotice(t('menu_capture.confirm.merge_need_two'));
        return;
      }
      const [main, ...rest] = mergePicks;
      await patchDish<MergeResult>(menuId, main, { op: 'merge', merge_with: rest });
      pushUndo({
        run: async () => {
          for (const id of rest) await patchDish(menuId, id, { op: 'restore' });
        },
      });
      setMergeMode(false);
      setMergePicks([]);
    });

  const onSaveEdit = () =>
    mutate(async () => {
      if (editTarget === 'add') {
        const created = await addDish(menuId, toDishBody(formValue));
        pushUndo({
          run: async () => void (await patchDish(menuId, created.dish_id, { op: 'not_dish' })),
        });
      } else if (editTarget) {
        await patchDish(menuId, editTarget.dish_id, { op: 'update', ...toDishBody(formValue) });
      }
      setEditTarget(null);
    });

  const onSaveSplit = () =>
    mutate(async () => {
      if (!splitTarget) return;
      const original = toDishBody(toFormValue(splitTarget));
      const result = await patchDish<SplitResult>(menuId, splitTarget.dish_id, {
        op: 'split',
        split_into: [toDishBody(formValue), toDishBody(splitB)],
      });
      const createdId = result.dishes[1].dish_id;
      pushUndo({
        run: async () => {
          await patchDish(menuId, createdId, { op: 'not_dish' });
          await patchDish(menuId, splitTarget.dish_id, { op: 'update', ...original });
        },
      });
      setSplitTarget(null);
    });

  const onUndo = () =>
    mutate(async () => {
      const action = undoStack.current.pop();
      setUndoCount(undoStack.current.length);
      if (action) await action.run();
    });

  const doSubmit = (skip: boolean) =>
    mutate(async () => {
      try {
        await submitMenu(menuId, skip);
        undoStack.current = [];
        setUndoCount(0);
        setSubmitDialog(false);
        setNotice(t('menu_capture.confirm.submitted'));
      } catch (e) {
        if (e instanceof ApiError && e.code === 40003) {
          setSubmitDialog(true);
          return;
        }
        throw e;
      }
    });

  const renderDish = (d: DishItemDto) => {
    const selected = d.dish_id === selectedId;
    const isMT =
      (d.name_zh || d.name_en) && d.translation_source && d.translation_source !== 'merchant_edit';
    const price = d.prices[0];
    return (
      <Pressable
        onPress={() => (mergeMode && !d.is_deleted ? toggleMergePick(d.dish_id) : selectDish(d.dish_id))}
        style={[styles.dishRow, selected && styles.dishRowSelected, d.is_deleted && styles.dishRowRemoved]}
        testID={`dish-row-${d.dish_id}`}
      >
        {mergeMode && !d.is_deleted && (
          <View style={[styles.checkbox, mergePicks.includes(d.dish_id) && styles.checkboxOn]}>
            {mergePicks.includes(d.dish_id) && (
              <Text style={styles.checkboxIdx}>{mergePicks.indexOf(d.dish_id) + 1}</Text>
            )}
          </View>
        )}
        <View style={{ flex: 1 }}>
          <View style={styles.nameRow}>
            <Text style={[styles.dishName, d.is_deleted && styles.strike]}>{d.name_original}</Text>
            {d.confirm_status === 'need_confirm' && <View style={styles.dot} />}
            {d.is_deleted && (
              <Text style={styles.removedBadge}>
                {d.merged_into
                  ? t('menu_capture.confirm.merged_badge')
                  : t('menu_capture.confirm.deleted_badge')}
              </Text>
            )}
          </View>
          {(d.name_zh || d.name_en) && (
            <View style={styles.nameRow}>
              <Text style={styles.dishSub}>{d.name_zh ?? d.name_en}</Text>
              {isMT && <Text style={styles.mtBadge}>{t('menu_capture.confirm.mt_badge')}</Text>}
            </View>
          )}
          {d.confidence && (
            <Text style={styles.confText}>
              {t('menu_capture.confirm.conf', { n: Math.round(d.confidence.overall * 100) })}
            </Text>
          )}
          {selected && editable && !mergeMode && !d.is_deleted && (
            <View style={styles.actionsRow}>
              {d.confirm_status === 'need_confirm' && (
                <Btn small label={t('menu_capture.confirm.confirm_item')} onPress={() => void onConfirmItem(d)} />
              )}
              <Btn
                small
                kind="ghost"
                label={t('menu_capture.confirm.edit')}
                onPress={() => {
                  setFormValue(toFormValue(d));
                  setEditTarget(d);
                }}
              />
              <Btn
                small
                kind="ghost"
                label={t('menu_capture.confirm.split')}
                onPress={() => {
                  setFormValue(toFormValue(d));
                  setSplitB({ ...emptyFormValue(), prices: toFormValue(d).prices });
                  setSplitTarget(d);
                }}
              />
              <Btn small kind="danger" label={t('menu_capture.confirm.not_dish')} onPress={() => void onNotDish(d)} />
            </View>
          )}
          {selected && editable && d.is_deleted && (
            <View style={styles.actionsRow}>
              <Btn small kind="ghost" label={t('menu_capture.confirm.restore')} onPress={() => void onRestore(d)} />
            </View>
          )}
        </View>
        <Text style={styles.priceText}>
          {price
            ? price.amount != null
              ? `${price.amount} ${price.currency}`
              : t(`menu_capture.confirm.price_type_${price.price_type}`)
            : ''}
        </Text>
      </Pressable>
    );
  };

  const toggleMergePick = (dishId: string) =>
    setMergePicks((picks) =>
      picks.includes(dishId) ? picks.filter((x) => x !== dishId) : [...picks, dishId],
    );

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('menu_capture.confirm.title') }} />
      <ErrorBanner message={error} />
      {notice && <Text style={styles.notice}>{notice}</Text>}

      {menu && (
        <>
          <View style={styles.statusRow}>
            <StatusChip status={menu.status} />
            <Text style={styles.metaText}>
              {t('menu_capture.confirm.dish_count', { n: alive.length })}
              {needList.length > 0 &&
                ` · ${t('menu_capture.confirm.need_confirm_count', { n: needList.length })}`}
            </Text>
          </View>
          {menu.status === 'reviewing' && (
            <Text style={styles.bannerWarn}>{t('menu_capture.confirm.read_only_reviewing')}</Text>
          )}
          {menu.status === 'live' && (
            <Text style={styles.bannerOk}>{t('menu_capture.confirm.read_only_live')}</Text>
          )}
          {menu.status === 'rejected' && (
            <Text style={styles.bannerDanger}>
              {menu.reject_reason ? `${t(menu.reject_reason)} · ` : ''}
              {t('menu_capture.confirm.rejected_editable')}
            </Text>
          )}

          <BboxViewer
            pages={menu.pages}
            dishes={dishes}
            selectedId={selectedId}
            activePageId={activePageId}
            onSelectDish={selectDish}
            onPageChange={setActivePageId}
          />

          {editable && (
            <View style={styles.toolbar}>
              <Btn
                small
                kind="ghost"
                disabled={undoCount === 0 || busy}
                label={`${t('menu_capture.confirm.undo')}${undoCount ? ` (${undoCount})` : ''}`}
                onPress={() => void onUndo()}
              />
              <Btn
                small
                kind={mergeMode ? 'danger' : 'ghost'}
                label={mergeMode ? t('menu_capture.confirm.merge_cancel') : t('menu_capture.confirm.merge_mode')}
                onPress={() => {
                  setMergeMode((v) => !v);
                  setMergePicks([]);
                }}
              />
              {mergeMode && (
                <Btn
                  small
                  disabled={mergePicks.length < 2 || busy}
                  label={t('menu_capture.confirm.merge_do', { n: mergePicks.length })}
                  onPress={() => void onMergeDo()}
                />
              )}
              <Btn
                small
                kind="ghost"
                label={t('menu_capture.confirm.add_dish')}
                onPress={() => {
                  setFormValue(emptyFormValue());
                  setEditTarget('add');
                }}
              />
            </View>
          )}

          <FlatList
            ref={listRef}
            data={rows}
            keyExtractor={(r) => r.key}
            contentContainerStyle={{ paddingBottom: 90 }}
            onScrollToIndexFailed={() => undefined}
            renderItem={({ item }) =>
              item.kind === 'header' ? (
                <Pressable onPress={item.onPress} style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{item.label}</Text>
                  {item.hint && <Text style={styles.sectionHint}>{item.hint}</Text>}
                </Pressable>
              ) : (
                renderDish(item.d)
              )
            }
          />

          {menu.status === 'pending_confirm' && (
            <View style={styles.footer}>
              <Btn
                label={t('menu_capture.confirm.submit')}
                disabled={busy}
                onPress={() => {
                  if (needList.length > 0) setSubmitDialog(true);
                  else void doSubmit(false);
                }}
              />
            </View>
          )}
        </>
      )}

      {/* 编辑 / 新增 */}
      <Modal visible={editTarget !== null} transparent animationType="fade">
        <View style={styles.modalWrap}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {editTarget === 'add'
                ? t('menu_capture.confirm.add_title')
                : t('menu_capture.confirm.edit_title')}
            </Text>
            <DishForm value={formValue} onChange={setFormValue} />
            <View style={styles.modalActions}>
              <Btn kind="ghost" label={t('menu_capture.common.cancel')} onPress={() => setEditTarget(null)} />
              <Btn
                label={t('menu_capture.confirm.save')}
                disabled={busy || !formValue.name_original.trim()}
                onPress={() => void onSaveEdit()}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* 拆分 */}
      <Modal visible={splitTarget !== null} transparent animationType="fade">
        <View style={styles.modalWrap}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('menu_capture.confirm.split_title')}</Text>
            <Text style={styles.splitLabel}>{t('menu_capture.confirm.split_a')}</Text>
            <DishForm value={formValue} onChange={setFormValue} />
            <Text style={styles.splitLabel}>{t('menu_capture.confirm.split_b')}</Text>
            <DishForm value={splitB} onChange={setSplitB} />
            <View style={styles.modalActions}>
              <Btn kind="ghost" label={t('menu_capture.common.cancel')} onPress={() => setSplitTarget(null)} />
              <Btn
                label={t('menu_capture.confirm.save')}
                disabled={busy || !formValue.name_original.trim() || !splitB.name_original.trim()}
                onPress={() => void onSaveSplit()}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* M3 提交拦截：仍有 N 项未确认 */}
      <Modal visible={submitDialog} transparent animationType="fade">
        <View style={styles.modalWrap}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {t('menu_capture.confirm.submit_blocked_title', { n: needList.length })}
            </Text>
            <Text style={styles.modalBody}>{t('menu_capture.confirm.submit_blocked_body')}</Text>
            <View style={styles.modalActions}>
              <Btn kind="ghost" label={t('menu_capture.common.cancel')} onPress={() => setSubmitDialog(false)} />
              <Btn
                label={t('menu_capture.confirm.submit_skip')}
                disabled={busy}
                onPress={() => void doSubmit(true)}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12 },
  notice: { color: COLORS.ok, marginBottom: 6, fontWeight: '600' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  metaText: { color: COLORS.text, fontWeight: '600' },
  bannerWarn: { color: COLORS.warn, marginBottom: 6 },
  bannerOk: { color: COLORS.ok, marginBottom: 6 },
  bannerDanger: { color: COLORS.danger, marginBottom: 6 },
  toolbar: { flexDirection: 'row', gap: 8, marginVertical: 8, flexWrap: 'wrap' },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 2,
  },
  sectionTitle: { fontWeight: '700', color: COLORS.text },
  sectionHint: { color: COLORS.primary, fontSize: 12 },
  dishRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: 8,
    padding: 10,
    marginBottom: 6,
    gap: 8,
  },
  dishRowSelected: { borderWidth: 2, borderColor: COLORS.primary },
  dishRowRemoved: { opacity: 0.55 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dishName: { color: COLORS.text, fontWeight: '600' },
  strike: { textDecorationLine: 'line-through' },
  dishSub: { color: COLORS.sub, fontSize: 12, marginTop: 2 },
  mtBadge: {
    fontSize: 10,
    color: COLORS.warn,
    borderWidth: 1,
    borderColor: COLORS.warn,
    borderRadius: 4,
    paddingHorizontal: 4,
    marginTop: 2,
  },
  removedBadge: { fontSize: 10, color: COLORS.sub },
  confText: { color: COLORS.sub, fontSize: 11, marginTop: 2 },
  actionsRow: { flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' },
  priceText: { color: COLORS.text, fontWeight: '600' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.warn },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: COLORS.sub,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { borderColor: COLORS.primary, backgroundColor: COLORS.primary },
  checkboxIdx: { color: '#fff', fontSize: 12, fontWeight: '700' },
  footer: { position: 'absolute', left: 12, right: 12, bottom: 16 },
  modalWrap: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
  },
  modalTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginBottom: 10 },
  modalBody: { color: COLORS.sub, marginBottom: 12 },
  splitLabel: { fontWeight: '600', color: COLORS.primary, marginTop: 8 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 },
});
