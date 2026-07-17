import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StateStorage } from 'zustand/middleware';
import { setShopIdProvider } from '../api/client';
import { createSessionStore } from './session';
import { createUploadQueueStore } from './uploadQueue';

const storage: StateStorage = {
  getItem: (name) => AsyncStorage.getItem(name),
  setItem: (name, value) => AsyncStorage.setItem(name, value),
  removeItem: (name) => AsyncStorage.removeItem(name),
};

export const useSession = createSessionStore(storage);
export const useUploadQueue = createUploadQueueStore(storage);

setShopIdProvider(() => useSession.getState().shopId);

// 启动恢复（M1/M2 验收：杀进程后队列与解析状态可恢复）
export function bootstrapStores(): void {
  useUploadQueue.getState().recoverInterrupted();
}
