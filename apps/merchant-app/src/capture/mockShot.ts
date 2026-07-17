import { Platform } from 'react-native';

// 演示/无相机环境（web 预览、模拟器）用的“模拟拍摄”：生成一张菜单样式占位图
// 仅演示用途，不进入真实拍摄链路
const TINY_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAgABgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=';

export async function mockShotUri(pageNo: number): Promise<string> {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 800;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#f7f2e7';
      ctx.fillRect(0, 0, 600, 800);
      ctx.fillStyle = '#3a2f1b';
      ctx.font = 'bold 40px sans-serif';
      ctx.fillText(`お品書き — P${pageNo}`, 40, 80);
      ctx.font = '26px sans-serif';
      const items = [
        ['枝豆', '¥380'],
        ['冷奴', '¥350'],
        ['鶏の唐揚げ S/M/L', '¥580/880/1180'],
        ['とんこつラーメン（豚骨拉面）', '¥880'],
        ['ほっけの開き', '時価'],
        ['生ビール 中ジョッキ', '¥580'],
      ];
      items.forEach(([name, price], i) => {
        const y = 160 + i * 60;
        ctx.fillText(name, 40, y);
        ctx.fillText(price, 430, y);
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(40, y + 14);
        ctx.lineTo(560, y + 14);
        ctx.strokeStyle = '#b8ab8d';
        ctx.stroke();
      });
      ctx.font = '20px sans-serif';
      ctx.fillText('※ 表示価格は税込みです', 40, 740);
    }
    return canvas.toDataURL('image/jpeg', 0.85);
  }
  return `data:image/jpeg;base64,${TINY_JPEG_BASE64}`;
}
